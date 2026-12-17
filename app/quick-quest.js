// app/quick-quest.js
//
// Quick Quest: a small thing to try, opened from Home's dice button. One
// screen with an internal step:
//   pick   -- how long, what kind, "Use this every time"
//   prompt -- the quest, with an optional countdown
//   count  -- the countdown running (nothing rings, nothing vibrates)
//   three  -- "Notice three things", three tick rows and an optional countdown
//   done   -- Save it (+1 token, given by the database trigger) or keep it
//   keep   -- write a line and keep it as a private Tickle
//   own    -- "Write your own quest": words, kind and time, then the prompt
//             step (2026-12-13); the words are never saved anywhere, unless
//             "Suggest it anonymously to the DayTickles team" is on (it replaced the
//             separate "Suggest a quest" step, lib/ideaSuggestions.js)
// Nothing is saved until Save it or Keep as a Tickle. A quest is saved at
// most once (questId), so a retried Keep never makes a second quest.
//
// TEMP Explore (testers in Explore mode only): "I've done it" / "I'm done"
// saves the quest at once (no Keep as a Tickle, no keep step), so the done
// screen just shows "Saved. +1 token." and closes. Time up still shows the
// done screen with Save it / Not now (time up doesn't mean it was done).
// The quest gets its kind's default Vibe (lib/exploreMoments.js). Every
// other mode, including 'unknown', is the code as before.
//
// TEMP Explore "Try it" (components/ExploreSenses.js only): opened with
// the route param senseIdea = an idea's key (a built-in key such as
// 'sense-see-3', or an own idea's id). The screen then skips the pick
// step and the "every time" choice and shows that idea (an own idea's
// words are read from this phone by its id, never taken from the route)
// with I've done it / Not now. I've done it saves one quick_quests row,
// kind 'notice', no minutes, prompt_key = the built-in key, or
// 'sense-own-<sense>' for an own idea (its id and words stay on the
// phone), then closes. No keep step. Not now saves nothing. Without
// senseIdea nothing here changes. For an own idea, its words are then kept
// on this phone by the new row's id (Explore calendar titles only).
//
// TEMP Explore planned ideas (lib/exploreSensePlan.js): opened from a
// planned "Tickle your senses" idea, the route also has sensePlacement =
// that rnr_placements id. I've done it then saves the quest exactly as
// above and afterwards marks the placement done (fire-and-forget; a
// failure leaves it planned, and it counts in nothing either way). An own
// idea no longer on this phone is read from the planned ideas' map by the
// placement id; with no words at all it shows "Tickle your senses" with
// its sense and still saves 'sense-own-<sense>'. Without sensePlacement
// nothing here changes.
//
// TEMP Explore Pssst! (testers in Explore mode only): a tick on the doing
// screens (sense, prompt, count, three, and the time-up done screen until
// the quest is saved) above the done button(s): "I did this after an
// Awareness cue" (components/ExplorePssstChip.js). It is kept across the
// steps of one quest, cleared by resetQuestState ("Another one", a new
// quest), and sent to saveQuickQuest as pssst: true only when ticked. Every
// other mode, including 'unknown', renders nothing new and saves exactly
// as before.
//
// The countdown works from an end timestamp, re-read every 250 ms and
// when the app comes back to the foreground, so it stays right after the
// phone sleeps. The clock's spoken label changes about every 10 seconds;
// nothing is announced while it runs.
//
// Data and prompts: lib/quickQuests.js. The "seen" list and the "Use this
// every time" choice are on this phone (AsyncStorage).

import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Switch,
  AppState, AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { localDateString } from '../lib/week';
import { C, NATURE_ORDER, NATURE_LABELS, VIBE_CARD_PALETTES } from '../lib/theme';
import WallpaperBackground from '../components/WallpaperBackground';
// App-wide button sizes (2026-12-05: pills here match Sense and the rest).
import {
  BUTTON_HEIGHT, BUTTON_HIT_SLOP, BUTTON_RADIUS, BUTTON_FONT_SIZE, BUTTON_PADDING_X,
  MAIN_BUTTON_HEIGHT, MAIN_BUTTON_RADIUS, MAIN_BUTTON_FONT_SIZE, MAIN_BUTTON_HIT_SLOP,
} from '../lib/buttonSize';
// TEMP Explore wording - remove before production.
import { useExploreMode } from '../lib/modeChoice';
import { EXPLORE_VIBE_LABELS } from '../lib/vibeProgress';
import { EXPLORE_VIBE_COLOURS } from '../lib/exploreVibeColours';
import HintCard from '../components/HintCard';
import ExplorePssstChip, { PSSST_LINE_REFLECT } from '../components/ExplorePssstChip';
import { ideaByKey, senseLabel, SENSE_KEYS } from '../lib/exploreSenseIdeas';
import { loadOwnIdeas } from '../lib/exploreSenseStore';
import { loadSensePlan, SENSE_FALLBACK_TITLE } from '../lib/exploreSensePlan';
import { setPlacementStatus, fetchPlacementOwnText } from '../lib/rnrs';
import {
  QUEST_KINDS, QUEST_TIMES, QUEST_TIME_ANY,
  pickQuest, pickNoticeThree, defaultVibeFor, kindLabel,
  loadSeen, saveSeen, loadEveryTime, saveEveryTime, clearEveryTime,
  saveQuickQuest, linkQuestToEntry, notifyPssstSaved,
} from '../lib/quickQuests';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, MC } from '../lib/exploreTheme';
import { sendQuestSuggestion, SUGGEST_TEXT_MAX } from '../lib/ideaSuggestions';
import { showAlert } from '../lib/themedAlert';
import { takeLibraryIdea, questChoiceOpen } from '../lib/libraryTaster';
import TasterLine from '../components/TasterLine';

const DUSK = '#425762';
const CREAM = '#FFF8EC';
const CARD = '#FFFDF7';
const MUTED = '#6B675E';
// The muted Vibe colours (Made me smile / Paying forward / For me).
const VIBE_FILL = VIBE_CARD_PALETTES.muted.colors;

// Same limit as New Tickle (app/create.js).
const NOTE_MAX_LEN = 500;
const CONFIRM_MS = 1200;
const TICK_MS = 250;
const DEFAULT_MAX_MINUTES = 2;
const NOTICE_THREE_KIND = 'notice_three';
const NOTICE_THREE_MINUTES = 2;
const THREE_ROWS = ['First thing', 'Second thing', 'Third thing'];
// "Write your own quest" (2026-12-13): the words are only on screen for
// this quest; the saved row is the kind and minutes with no prompt_key.
// Same limit as a suggestion, so any own quest can be sent to the team.
const OWN_QUEST_MAX = SUGGEST_TEXT_MAX;
const OWN_DEFAULT_MINUTES = 2;

const TIME_CHIPS = [
  ...QUEST_TIMES.map((m) => ({ value: m, label: `${m} min` })),
  { value: QUEST_TIME_ANY, label: 'Any' },
];
const KIND_CHIPS = [
  { key: 'any', label: 'Anything', hint: 'Any of the five kinds.' },
  ...QUEST_KINDS,
];

function questKindLabel(kind) {
  return kind === NOTICE_THREE_KIND ? 'Notice three things' : kindLabel(kind) || '';
}

// "a Notice", "an Explore". notice_three is suggested as a Notice.
function withArticle(kind) {
  const label = kind === NOTICE_THREE_KIND ? 'Notice' : kindLabel(kind) || '';
  return /^[AEIOU]/.test(label) ? `an ${label}` : `a ${label}`;
}

function clockText(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// The clock's spoken label, rounded up to the next 10 seconds so it only
// changes about every 10 seconds.
function spokenRemaining(totalSeconds) {
  const rounded = Math.ceil(totalSeconds / 10) * 10;
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  const parts = [];
  if (m > 0) parts.push(m === 1 ? '1 minute' : `${m} minutes`);
  if (s > 0 || m === 0) parts.push(`${s} seconds`);
  return `Countdown, about ${parts.join(' ')} left`;
}

// TEMP Explore "Try it": the idea for a senseIdea key as a quest prompt
// { key, text, minutes: null, sense }, or null when it isn't found (an own
// idea removed meanwhile). key is what is saved as prompt_key: the
// built-in key, or 'sense-own-<sense>' for an own idea. Never throws.
async function resolveSenseIdea(userId, ideaKey, placementId = null) {
  const builtIn = ideaByKey(ideaKey);
  if (builtIn) return { key: builtIn.key, text: builtIn.text, minutes: null, sense: builtIn.sense };
  if (typeof ideaKey === 'string' && ideaKey.startsWith('own-')) {
    const own = (await loadOwnIdeas(userId)).find((o) => o.id === ideaKey);
    if (own) return { key: `sense-own-${own.sense}`, text: own.text, minutes: null, sense: own.sense };
  }
  // Without a planned placement: as before (not found).
  if (!placementId) return null;
  return resolvePlannedOwnIdea(userId, ideaKey, placementId);
}

// TEMP Explore planned own idea (no longer in the own ideas): its words
// from the planned ideas' map, else "Tickle your senses" with the sense
// of 'sense-own-<sense>' (fallback: its words are not kept for the
// calendar). null when neither is known. Never throws.
async function resolvePlannedOwnIdea(userId, ideaKey, placementId) {
  const entry = (await loadSensePlan(userId))[placementId];
  if (entry && SENSE_KEYS.includes(entry.sense)) {
    return { key: `sense-own-${entry.sense}`, text: entry.text, minutes: null, sense: entry.sense };
  }
  const sense = typeof ideaKey === 'string' && ideaKey.startsWith('sense-own-') ? ideaKey.slice('sense-own-'.length) : null;
  if (!SENSE_KEYS.includes(sense)) return null;
  // 0095: the words kept on the placement itself (any phone).
  const serverText = await fetchPlacementOwnText(placementId);
  if (serverText) return { key: `sense-own-${sense}`, text: serverText, minutes: null, sense };
  return { key: `sense-own-${sense}`, text: SENSE_FALLBACK_TITLE, minutes: null, sense, fallback: true };
}

function PrimaryButton({ title, onPress, disabled, tokenPill }) {
  return (
    <TouchableOpacity
      style={[styles.primaryButton, disabled && styles.buttonDisabled]}
      hitSlop={MAIN_BUTTON_HIT_SLOP}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={tokenPill ? `${title}, plus 1 token` : title}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Text style={styles.primaryButtonText}>{title}</Text>
      {tokenPill && (
        <View style={styles.tokenPill}>
          <Text style={styles.tokenPillText}>+1 token</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

function OutlineButton({ title, onPress, disabled }) {
  return (
    <TouchableOpacity
      style={[styles.outlineButton, disabled && styles.buttonDisabled]}
      hitSlop={BUTTON_HIT_SLOP}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
    >
      <Text style={styles.outlineButtonText}>{title}</Text>
    </TouchableOpacity>
  );
}

function QuietButton({ title, onPress, disabled, link }) {
  return (
    <TouchableOpacity
      style={styles.quietButton}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Text style={[styles.quietButtonText, link && styles.linkText, disabled && styles.quietDisabled]}>{title}</Text>
    </TouchableOpacity>
  );
}

function Chip({ label, selected, onPress, fill }) {
  return (
    <TouchableOpacity
      style={[styles.chip, fill && styles.chipFill, selected && styles.chipSelected]}
      hitSlop={BUTTON_HIT_SLOP}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function Tag({ text }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{text}</Text>
    </View>
  );
}

export default function QuickQuest() {
  const { session, profile } = useAuth();
  const userId = session?.user?.id;
  // TEMP Explore wording: Grin / Give / Glow for testers in Explore only;
  // NATURE_LABELS otherwise, including while the mode is 'unknown'.
  const exploreMode = useExploreMode(userId);
  const vibeFill = exploreMode === 'explore' ? EXPLORE_VIBE_COLOURS : VIBE_FILL;
  const vibeLabels = exploreMode === 'explore' ? EXPLORE_VIBE_LABELS : NATURE_LABELS;
  const params = useLocalSearchParams();
  const changeParam = Array.isArray(params.change) ? params.change[0] : params.change;
  // TEMP Explore "Try it" (see the top of this file); undefined otherwise.
  const senseIdeaParam = Array.isArray(params.senseIdea) ? params.senseIdea[0] : params.senseIdea;
  // TEMP Explore planned idea: its rnr_placements id; undefined otherwise.
  const sensePlacementParam = Array.isArray(params.sensePlacement) ? params.sensePlacement[0] : params.sensePlacement;
  const insets = useSafeAreaInsets();
  // Same "!== false" idiom as Home: unknown counts as on.
  const tokensOn = profile?.tokens_enabled !== false;

  const [ready, setReady] = useState(false);
  const [step, setStep] = useState('pick');
  // "Write your own quest" (2026-12-13): words, kind, minutes, and
  // "Suggest it anonymously to the DayTickles team" (was "Suggest a quest").
  const [ownSuggest, setOwnSuggest] = useState(false);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [ownText, setOwnText] = useState('');
  const [ownKind, setOwnKind] = useState('notice');
  const [ownMinutes, setOwnMinutes] = useState(OWN_DEFAULT_MINUTES);
  // The coffee taster (lib/libraryTaster.js): each quest shown counts
  // once (a quest seen before is yours). Choosing time and kind comes
  // with a coffee or full use; otherwise every quest is a surprise.
  const [tasterKey, setTasterKey] = useState(0);
  const takingRef = useRef(false);
  const choiceOpen = questChoiceOpen(profile);
  const pickKind = choiceOpen ? kind : 'any';
  const pickMinutes = choiceOpen ? maxMinutes : QUEST_TIME_ANY;

  // true when this quest may be shown (and it's now counted).
  async function takeQuest(prompt) {
    if (!prompt) return false;
    if (takingRef.current) return false;
    takingRef.current = true;
    try {
      const ok = await takeLibraryIdea(profile, `quest:${prompt.key || prompt.text}`);
      if (ok) setTasterKey((k) => k + 1);
      return ok;
    } finally {
      takingRef.current = false;
    }
  }
  const [kind, setKind] = useState('any');
  const [maxMinutes, setMaxMinutes] = useState(DEFAULT_MAX_MINUTES);
  const [everyTime, setEveryTime] = useState(false);
  const [message, setMessage] = useState('');
  // The quest on screen: a QUEST_PROMPTS or NOTICE_THREE item, and its
  // kind (a QUEST_KINDS key or 'notice_three').
  const [prompt, setPrompt] = useState(null);
  const [questKind, setQuestKind] = useState(null);
  // Countdown: end time (ms) while running, else null.
  const [endAt, setEndAt] = useState(null);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [timeUp, setTimeUp] = useState(false);
  const [checks, setChecks] = useState([false, false, false]);
  // Saved quest id (once saved, never saved again), busy while saving or
  // while the confirmation shows.
  const [questId, setQuestId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [note, setNote] = useState('');
  const [vibe, setVibe] = useState(null);
  // TEMP Explore Pssst!: the tick (always declared, so the hook order is the
  // same in every mode; only Explore can set it).
  const [pssst, setPssst] = useState(false);

  const seenRef = useRef([]);
  const confirmTimer = useRef(null);
  const started = useRef(false);
  // TEMP Explore: set by the first one-tap Done, so a fast double tap
  // can't start a second save before the busy state lands.
  const exploreDoneRef = useRef(false);

  function rememberSeen(next) {
    seenRef.current = next;
    if (userId) saveSeen(userId, next);
  }

  function resetQuestState() {
    setEndAt(null);
    setTimeUp(false);
    setChecks([false, false, false]);
    setQuestId(null);
    setNote('');
    setMessage('');
    setPssst(false);
  }

  function showQuest(nextPrompt, nextKind) {
    resetQuestState();
    setPrompt(nextPrompt);
    setQuestKind(nextKind);
    setVibe(defaultVibeFor(nextKind));
  }

  // Mount: the seen list and any saved "every time" choice. With a saved
  // choice (and not opened to change it), straight to a quest.
  useEffect(() => {
    if (!userId || started.current) return;
    started.current = true;
    (async () => {
      // TEMP Explore "Try it": straight to the idea; the seen list and the
      // "every time" choice are not read or changed.
      if (senseIdeaParam) {
        const idea = await resolveSenseIdea(userId, senseIdeaParam, sensePlacementParam || null);
        if (idea) {
          setPrompt(idea);
          setQuestKind('notice');
        }
        setStep('sense');
        setReady(true);
        return;
      }
      const [seen, saved] = await Promise.all([loadSeen(userId), loadEveryTime(userId)]);
      seenRef.current = seen;
      if (saved) {
        setKind(saved.kind);
        setMaxMinutes(saved.maxMinutes);
        setEveryTime(true);
        if (changeParam !== '1') {
          const open = questChoiceOpen(profile);
          const result = pickQuest({ kind: open ? saved.kind : 'any', maxMinutes: open ? saved.maxMinutes : QUEST_TIME_ANY, seen });
          if (result.prompt && await takeQuest(result.prompt)) {
            rememberSeen(result.seen);
            showQuest(result.prompt, result.prompt.kind);
            setStep('prompt');
          }
        }
      }
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
  }, []);

  // The countdown. Re-reads the end time on a 250 ms interval and when
  // the app returns to the foreground; at 0 it stops and shows "Time is up".
  useEffect(() => {
    if (!endAt) return undefined;
    let intervalId = null;
    function tick() {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0) {
        if (intervalId) clearInterval(intervalId);
        intervalId = null;
        setEndAt(null);
        setTimeUp(true);
        setStep('done');
      }
    }
    tick();
    intervalId = setInterval(tick, TICK_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      if (intervalId) clearInterval(intervalId);
      sub.remove();
    };
  }, [endAt]);

  function startCountdown(minutes) {
    const seconds = minutes * 60;
    setTotalSeconds(seconds);
    setRemainingSeconds(seconds);
    setTimeUp(false);
    setEndAt(Date.now() + seconds * 1000);
  }

  function stopCountdown() {
    setEndAt(null);
  }

  function leave() {
    stopCountdown();
    router.back();
  }

  // 2026-12-10: from Notice three things (and, 2026-12-13, Write your own
  // quest), the X goes back to the Quick Quest choices, not out of it.
  const closeToPick = step === 'three' || step === 'own';
  function handleClose() {
    if (!closeToPick) { leave(); return; }
    stopCountdown();
    setMessage('');
    setStep('pick');
  }

  function saveChoice() {
    if (!userId) return;
    if (everyTime) saveEveryTime(userId, { kind, maxMinutes });
    else clearEveryTime(userId);
  }

  async function handleGiveQuest() {
    saveChoice();
    const result = pickQuest({ kind: pickKind, maxMinutes: pickMinutes, seen: seenRef.current });
    if (!result.prompt) {
      setMessage('Nothing fits that yet. Try a longer time.');
      return;
    }
    if (!(await takeQuest(result.prompt))) return;
    rememberSeen(result.seen);
    showQuest(result.prompt, result.prompt.kind);
    setStep('prompt');
  }

  async function handleNoticeThree() {
    saveChoice();
    const result = pickNoticeThree({ seen: seenRef.current });
    if (!result.prompt) return;
    if (!(await takeQuest(result.prompt))) return;
    rememberSeen(result.seen);
    showQuest(result.prompt, NOTICE_THREE_KIND);
    setStep('three');
  }

  // Own quests are free (no taster count) and never in the seen list.
  // With "Also send it" on, the words and kind go to the team first
  // (without a name); the quest starts whether or not that worked.
  async function handleStartOwn() {
    const text = ownText.trim().replace(/\s+/g, ' ');
    if (!text || suggestBusy) return;
    if (ownSuggest) {
      setSuggestBusy(true);
      const res = await sendQuestSuggestion(userId, { text, questKind: ownKind });
      setSuggestBusy(false);
      if (res.ok) {
        setOwnSuggest(false);
        showAlert('Thanks!', 'Your quest is on its way to the DayTickles team. Now give it a go.');
      } else {
        showAlert("Couldn't send it", 'Your quest is ready to try. Please check your connection and send it another time.');
      }
    }
    showQuest({ key: null, text, minutes: ownMinutes, own: true }, ownKind);
    setStep('prompt');
  }

  async function handleAnother() {
    if (questKind === NOTICE_THREE_KIND) {
      const result = pickNoticeThree({ seen: seenRef.current });
      if (!result.prompt) return;
      if (!(await takeQuest(result.prompt))) return;
      stopCountdown();
      rememberSeen(result.seen);
      showQuest(result.prompt, NOTICE_THREE_KIND);
      setStep('three');
      return;
    }
    const result = pickQuest({ kind: pickKind, maxMinutes: pickMinutes, seen: seenRef.current });
    if (!result.prompt) return;
    if (!(await takeQuest(result.prompt))) return;
    stopCountdown();
    rememberSeen(result.seen);
    showQuest(result.prompt, result.prompt.kind);
    setStep('prompt');
  }

  function handleDone() {
    if (exploreMode === 'explore') {
      if (exploreDoneRef.current) return;
      exploreDoneRef.current = true;
    }
    stopCountdown();
    setTimeUp(false);
    setMessage('');
    setStep('done');
    // TEMP Explore: save in the same tap. On failure the done screen shows
    // the error with Save it (retry) and Not now.
    if (exploreMode === 'explore') handleSave();
  }

  function handleChange() {
    stopCountdown();
    setMessage('');
    setStep('pick');
  }

  function toggleCheck(i) {
    setChecks((prev) => prev.map((c, j) => (j === i ? !c : c)));
  }

  function confirmAndLeave(text) {
    setConfirmText(text);
    AccessibilityInfo.announceForAccessibility(text);
    confirmTimer.current = setTimeout(() => router.back(), CONFIRM_MS);
  }

  function showError(text) {
    setMessage(text);
    AccessibilityInfo.announceForAccessibility(text);
  }

  // Saves this quest once; returns its id, or null on failure.
  async function ensureQuestSaved() {
    if (questId) return questId;
    const { data, error } = await saveQuickQuest(userId, {
      kind: questKind,
      minutes: prompt?.minutes ?? null,
      promptKey: questKind === NOTICE_THREE_KIND ? null : prompt?.key ?? null,
      // An own sense idea's words go on the row (0095), for the Calendar.
      ownText: typeof prompt?.key === 'string' && prompt.key.startsWith('sense-own-') && !prompt.fallback ? prompt.text : null,
      // Pssst! in Explore and (2026-12-05) R&R; never while 'unknown'.
      ...((exploreMode === 'explore' || exploreMode === 'reflect') && pssst === true ? { pssst: true } : {}),
    });
    if (error || !data?.id) {
      console.warn('quick-quest: save failed', error?.code || error?.message || error);
      return null;
    }
    setQuestId(data.id);
    if ((exploreMode === 'explore' || exploreMode === 'reflect') && pssst === true) notifyPssstSaved();
    return data.id;
  }

  async function handleSave() {
    if (busy || !userId) return;
    setBusy(true);
    setMessage('');
    const id = await ensureQuestSaved();
    if (!id) {
      setBusy(false);
      showError("Couldn't save. Please try again.");
      return;
    }
    confirmAndLeave(tokensOn ? 'Saved. +1 token.' : 'Saved.');
  }

  // TEMP Explore "Try it": one save (the +1 token comes from the trigger),
  // then the confirmation and back. exploreDoneRef stops a fast double
  // tap; after a failed save it is let go so the button can be tried again.
  // The same steps as handleSave (unchanged), written out here so the new
  // row's id is at hand. An own idea's words are saved on the quest row
  // itself (own_text, 0095) for the Explore calendar's title.
  async function handleSenseDone() {
    if (exploreDoneRef.current || busy || !userId || !prompt) return;
    exploreDoneRef.current = true;
    setBusy(true);
    setMessage('');
    const id = await ensureQuestSaved();
    if (!id) {
      setBusy(false);
      showError("Couldn't save. Please try again.");
      exploreDoneRef.current = false;
      return;
    }
    // TEMP Explore planned idea: now that the quest is saved, the planned
    // item shows done. Fire-and-forget: a failure leaves it planned.
    if (sensePlacementParam) {
      setPlacementStatus(sensePlacementParam, 'done')
        .then(({ error }) => { if (error) console.warn('quick-quest: planned idea not marked done', error?.code || error?.message); })
        .catch(() => {});
    }
    confirmAndLeave(tokensOn ? 'Saved. +1 token.' : 'Saved.');
  }

  async function handleKeep() {
    const text = note.trim();
    if (busy || !userId || !text) return;
    setBusy(true);
    setMessage('');

    const id = await ensureQuestSaved();
    if (!id) {
      setBusy(false);
      showError("Couldn't save. Please try again.");
      return;
    }

    // A private Tickle with the same fields Quick Tickle uses
    // (lib/quickTickle.js insertQuickTickle), plus the note and the Vibe
    // (or none).
    const { data, error } = await supabase
      .from('tickle_entries')
      .insert({
        user_id: userId,
        entry_date: localDateString(),
        text_content: text,
        tickle_nature: vibe,
        visibility: 'private',
      })
      .select('id')
      .single();
    if (error || !data?.id) {
      console.warn('quick-quest: keep failed', error?.code || error?.message || error);
      setBusy(false);
      showError("Couldn't keep it as a Tickle. Your quest is saved. Please try again.");
      return;
    }

    // Best-effort: the Tickle and the token are saved either way.
    await linkQuestToEntry(id, data.id);

    confirmAndLeave(tokensOn ? 'Kept as a Tickle. +1 token.' : 'Kept as a Tickle.');
  }

  const kindChip = KIND_CHIPS.find((k) => k.key === kind) || KIND_CHIPS[0];
  // 2026-12-10: the "You will get one small thing to try" line is gone; the
  // box now shows only while "Use this every time" is on.
  const noteText = everyTime
    ? 'Saved on this phone. Next time the dice goes straight to a quest like this. Change it in Settings, Look and feel.'
    : '';

  const counting = !!endAt;
  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, 1 - remainingSeconds / totalSeconds)) : 0;

  function renderClock() {
    return (
      <View style={styles.clockBlock}>
        <View accessible accessibilityRole="timer" accessibilityLabel={spokenRemaining(remainingSeconds)}>
          <Text style={styles.clock}>{clockText(remainingSeconds)}</Text>
        </View>
        <View style={styles.progressTrack} importantForAccessibility="no-hide-descendants" accessible={false}>
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
      </View>
    );
  }

  function renderMessage() {
    if (!message) return null;
    return <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>;
  }

  function renderConfirm() {
    if (!confirmText) return null;
    return (
      <View style={styles.confirm}>
        <Ionicons name="checkmark-circle" size={20} color={CREAM} />
        <Text style={styles.confirmText}>{confirmText}</Text>
      </View>
    );
  }

  // TEMP Explore Pssst!: the tick above the done button(s); nothing in any
  // other mode. Not changeable while saving.
  // R&R (2026-12-05): the same tick, "I did this after hearing a Pssst!";
  // it fills R&R Home's Pssst! pill (components/ReflectPssstPill.js).
  function renderPssst() {
    if (exploreMode !== 'explore' && exploreMode !== 'reflect') return null;
    return (
      <>
        {/* One-time hint (components/HintCard.js), just above the tick. */}
        <HintCard
          hintKey="pssst-tick"
          userId={userId}
          mode={exploreMode}
          pointer="down"
          pointerAlign="left"
          style={styles.pssstHint}
        />
        <ExplorePssstChip
          checked={pssst}
          onToggle={() => setPssst((v) => !v)}
          disabled={busy}
          {...(exploreMode === 'reflect' ? { line: PSSST_LINE_REFLECT } : {})}
        />
      </>
    );
  }

  function renderPick() {
    return (
      <>
        <Text style={styles.title} accessibilityRole="header">Quick Quest</Text>
        <Text style={styles.lead}>A small thing to try. No score. Save it for a token, or keep it as a Tickle.</Text>

        <TasterLine profile={profile} refreshKey={tasterKey} />

        {choiceOpen ? (<>
        <Text style={styles.groupLabel} accessibilityRole="header">How long have you got?</Text>
        {/* 2026-12-10: the five time pills share one row. */}
        <View style={[styles.chipRow, styles.timeRow]}>
          {TIME_CHIPS.map((c) => (
            <Chip
              key={c.value}
              label={c.label}
              selected={maxMinutes === c.value}
              onPress={() => { setMaxMinutes(c.value); setMessage(''); }}
              fill
            />
          ))}
        </View>

        <Text style={styles.groupLabel} accessibilityRole="header">What kind?</Text>
        <View style={styles.chipRow}>
          {KIND_CHIPS.map((c) => (
            <Chip
              key={c.key}
              label={c.label}
              selected={kind === c.key}
              onPress={() => { setKind(c.key); setMessage(''); }}
            />
          ))}
        </View>
        <Text style={styles.hint}>{kindChip.hint}</Text>
        </>) : (
          <Text style={styles.hint}>Each quest is a surprise. With a coffee you can choose how long and what kind.</Text>
        )}

        <TouchableOpacity
          style={styles.switchRow}
          onPress={() => setEveryTime((v) => !v)}
          activeOpacity={0.8}
          accessibilityRole="switch"
          accessibilityLabel="Use this every time"
          accessibilityHint="The dice button goes straight to a quest."
          accessibilityState={{ checked: everyTime }}
        >
          <View style={styles.switchText}>
            <Text style={styles.switchLabel}>Use this every time</Text>
            <Text style={styles.switchSub}>The dice button goes straight to a quest.</Text>
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <Switch
              value={everyTime}
              onValueChange={setEveryTime}
              trackColor={{ false: C.border, true: DUSK }}
              thumbColor={CARD}
            />
          </View>
        </TouchableOpacity>

        {!!noteText && (
          <View style={styles.noteBox}>
            <Text style={styles.noteBoxText}>{noteText}</Text>
          </View>
        )}

        {renderMessage()}

        <View style={styles.buttons}>
          <PrimaryButton title="Give me a quest" onPress={handleGiveQuest} />
          <Text style={styles.orText}>or</Text>
          <OutlineButton title="Notice three things (2 min)" onPress={handleNoticeThree} />
          <OutlineButton title="Write your own quest" onPress={() => { setMessage(''); setStep('own'); }} />
        </View>
      </>
    );
  }

  // "Write your own quest": your words, its kind and time, then Start.
  function renderOwn() {
    const canStart = ownText.trim().length > 0;
    return (
      <>
        <Text style={styles.title} accessibilityRole="header">Write your own quest</Text>
        <Text style={styles.lead}>Something small you want to try. Only that you did it is saved, never your words, unless you send it to the team below.</Text>

        <Text style={styles.groupLabel} importantForAccessibility="no">Your quest</Text>
        <TextInput
          style={styles.input}
          value={ownText}
          onChangeText={(t) => setOwnText(t.slice(0, OWN_QUEST_MAX))}
          maxLength={OWN_QUEST_MAX}
          multiline
          textAlignVertical="top"
          placeholder="Step outside and look up for a minute."
          placeholderTextColor={MUTED}
          accessibilityLabel="Your quest"
          editable={!suggestBusy}
        />
        <Text style={styles.counter}>{ownText.length}/{OWN_QUEST_MAX}</Text>

        <Text style={styles.groupLabel} accessibilityRole="header">What kind?</Text>
        <View style={styles.chipRow}>
          {QUEST_KINDS.map((c) => (
            <Chip key={c.key} label={c.label} selected={ownKind === c.key} onPress={() => setOwnKind(c.key)} />
          ))}
        </View>

        <Text style={styles.groupLabel} accessibilityRole="header">How long?</Text>
        <View style={[styles.chipRow, styles.timeRow]}>
          {QUEST_TIMES.map((m) => (
            <Chip key={m} label={`${m} min`} selected={ownMinutes === m} onPress={() => setOwnMinutes(m)} fill />
          ))}
        </View>

        <TouchableOpacity
          style={styles.switchRow}
          onPress={() => setOwnSuggest((v) => !v)}
          disabled={suggestBusy}
          activeOpacity={0.8}
          accessibilityRole="switch"
          accessibilityLabel="Suggest it anonymously to the DayTickles team"
          accessibilityHint="If it is awesome, we might add it to the quests everyone gets."
          accessibilityState={{ checked: ownSuggest, disabled: suggestBusy }}
        >
          <View style={styles.switchText}>
            <Text style={styles.switchLabel}>Suggest it anonymously to the DayTickles team</Text>
            <Text style={styles.switchSub}>If it is awesome, we might add it to the quests everyone gets.</Text>
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <Switch
              value={ownSuggest}
              onValueChange={setOwnSuggest}
              disabled={suggestBusy}
              trackColor={{ false: C.border, true: DUSK }}
              thumbColor={CARD}
            />
          </View>
        </TouchableOpacity>

        <View style={styles.buttons}>
          <PrimaryButton title="Start my quest" onPress={handleStartOwn} disabled={!canStart || suggestBusy} />
          <QuietButton title="Back" onPress={() => setStep('pick')} disabled={suggestBusy} />
        </View>
        {suggestBusy && <ActivityIndicator color={DUSK} style={styles.spinner} />}
      </>
    );
  }

  function renderPrompt() {
    const minutes = prompt?.minutes ?? 1;
    return (
      <>
        <Tag text={`${questKindLabel(questKind)} · about ${minutes} min${prompt?.own ? ' · Yours' : ''}`} />
        <Text style={styles.promptText}>{prompt?.text}</Text>
        <Text style={styles.lead}>Take your time. You can start the countdown, or just do it and come back.</Text>
        {renderPssst()}
        <View style={styles.buttons}>
          <PrimaryButton title={`Start ${minutes} minute countdown`} onPress={() => { startCountdown(minutes); setStep('count'); }} />
          {!prompt?.own && <OutlineButton title="Another one" onPress={handleAnother} />}
          <QuietButton title="I've done it" onPress={handleDone} />
          <QuietButton title="Not now" onPress={leave} />
          <QuietButton title={prompt?.own ? 'Back to Quick Quest' : 'Change time or kind'} onPress={handleChange} link />
        </View>
      </>
    );
  }

  function renderCount() {
    return (
      <>
        {renderClock()}
        <Text style={styles.promptText}>{prompt?.text}</Text>
        {renderPssst()}
        <View style={styles.buttons}>
          <PrimaryButton title="I'm done" onPress={handleDone} />
          {!prompt?.own && <OutlineButton title="Another one" onPress={handleAnother} />}
        </View>
        <Text style={styles.quietLine}>Nothing rings. When the time is up you will see a quiet message here.</Text>
      </>
    );
  }

  function renderThree() {
    return (
      <>
        <Tag text={`Notice three things · ${NOTICE_THREE_MINUTES} min`} />
        <Text style={styles.promptText} accessibilityRole="header">{prompt?.text}</Text>
        {counting && renderClock()}
        <View style={styles.threeRows}>
          {THREE_ROWS.map((label, i) => (
            <TouchableOpacity
              key={label}
              style={styles.threeRow}
              onPress={() => toggleCheck(i)}
              activeOpacity={0.8}
              accessibilityRole="checkbox"
              accessibilityLabel={label}
              accessibilityState={{ checked: checks[i] }}
            >
              <View style={[styles.checkCircle, checks[i] && styles.checkCircleOn]}>
                {checks[i] && <Ionicons name="checkmark" size={18} color={CREAM} />}
              </View>
              <Text style={styles.threeRowText}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.buttons}>
          {!counting && (
            <PrimaryButton
              title={`Start ${NOTICE_THREE_MINUTES} minute countdown`}
              onPress={() => startCountdown(NOTICE_THREE_MINUTES)}
            />
          )}
          <OutlineButton title="Another one" onPress={handleAnother} />
          <QuietButton title="Not now" onPress={leave} />
        </View>
        {counting && (
          <Text style={styles.quietLine}>Nothing rings. When the time is up you will see a quiet message here.</Text>
        )}
        {renderPssst()}
        {/* At the bottom: the main button while the countdown runs,
            outlined beside "Start ... countdown" before it does. */}
        <View style={styles.buttons}>
          {counting
            ? <PrimaryButton title="I'm done" onPress={handleDone} />
            : <OutlineButton title="I'm done" onPress={handleDone} />}
        </View>
      </>
    );
  }

  function renderDone() {
    return (
      <>
        <Text style={styles.title} accessibilityRole="header">{timeUp ? 'Time is up' : 'Nicely done'}</Text>
        <View style={styles.card}>
          <Text style={styles.cardKind}>{questKindLabel(questKind).toUpperCase()}</Text>
          <Text style={styles.cardText}>{prompt?.text}</Text>
        </View>
        {exploreMode !== 'explore' && (
          <Text style={styles.lead}>Nicely done. Save it, or write a line and keep it as a Tickle.</Text>
        )}
        {exploreMode === 'explore' && timeUp && (
          <Text style={styles.lead}>Save it if you did it, or leave it for now.</Text>
        )}
        {timeUp && !questId ? renderPssst() : null}
        {renderMessage()}
        {renderConfirm()}
        <View style={styles.buttons}>
          <PrimaryButton title="Save it" onPress={handleSave} disabled={busy} tokenPill={tokensOn} />
          {exploreMode !== 'explore' && (
            <OutlineButton title="Keep as a Tickle" onPress={() => { setMessage(''); setStep('keep'); }} disabled={busy} />
          )}
          <QuietButton title="Not now" onPress={leave} disabled={busy} />
        </View>
        {tokensOn && exploreMode !== 'explore' && <Text style={styles.smallNote}>Saving takes one tap. You get the token either way.</Text>}
        {busy && !confirmText && <ActivityIndicator color={DUSK} style={styles.spinner} />}
      </>
    );
  }

  function renderKeep() {
    const suggested = defaultVibeFor(questKind);
    let vibeLine;
    if (!vibe) vibeLine = 'No Vibe. That is fine, the Tickle is kept without one.';
    else if (vibe === suggested) vibeLine = `Suggested for ${withArticle(questKind)}. Tap it again to clear, or pick another.`;
    else vibeLine = 'Tap it again to clear.';
    const canKeep = note.trim().length > 0;
    return (
      <>
        <Text style={styles.title} accessibilityRole="header">Keep as a Tickle</Text>
        <View style={styles.card}>
          <Text style={styles.cardKind}>{questKindLabel(questKind).toUpperCase()}</Text>
          <Text style={styles.cardText}>{prompt?.text}</Text>
        </View>

        <Text style={styles.groupLabel} importantForAccessibility="no">What did you notice?</Text>
        <TextInput
          style={styles.input}
          value={note}
          onChangeText={(t) => setNote(t.slice(0, NOTE_MAX_LEN))}
          maxLength={NOTE_MAX_LEN}
          multiline
          textAlignVertical="top"
          placeholder="A line is plenty."
          placeholderTextColor={MUTED}
          accessibilityLabel="What did you notice?"
          editable={!busy}
        />
        <Text style={styles.counter}>{note.length}/{NOTE_MAX_LEN}</Text>

        <Text style={styles.groupLabel} accessibilityRole="header">Vibe (optional)</Text>
        <View style={styles.vibeRow}>
          {NATURE_ORDER.map((key) => {
            const selected = vibe === key;
            const color = vibeFill[key];
            return (
              <TouchableOpacity
                key={key}
                style={[styles.vibeButton, { borderColor: color }, selected && { backgroundColor: color }]}
                hitSlop={BUTTON_HIT_SLOP}
                onPress={() => setVibe(selected ? null : key)}
                activeOpacity={0.8}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={vibeLabels[key]}
                accessibilityState={{ selected, disabled: busy }}
              >
                <Text style={[styles.vibeButtonText, { color: selected ? CREAM : color }]}>{vibeLabels[key]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.hint}>{vibeLine}</Text>

        {renderMessage()}
        {renderConfirm()}
        <View style={styles.buttons}>
          <PrimaryButton title="Keep as a Tickle" onPress={handleKeep} disabled={busy || !canKeep} tokenPill={tokensOn} />
          <QuietButton title="Back" onPress={() => { setMessage(''); setStep('done'); }} disabled={busy} />
        </View>
        {busy && !confirmText && <ActivityIndicator color={DUSK} style={styles.spinner} />}
      </>
    );
  }

  // TEMP Explore "Try it": the idea, its sense, I've done it / Not now.
  function renderSense() {
    if (!prompt) {
      return (
        <>
          <Text style={styles.title} accessibilityRole="header">Tickle your senses</Text>
          <Text style={styles.lead}>That idea isn&apos;t on this phone any more.</Text>
          <View style={styles.buttons}>
            <QuietButton title="Not now" onPress={leave} />
          </View>
        </>
      );
    }
    return (
      <>
        <Tag text={`${senseLabel(prompt.sense) || 'Senses'} · Tickle your senses`} />
        <Text style={styles.promptText}>{prompt.text}</Text>
        <Text style={styles.lead}>Take your time. Come back when you&apos;ve tried it.</Text>
        {renderPssst()}
        {renderMessage()}
        {renderConfirm()}
        <View style={styles.buttons}>
          <PrimaryButton title="I've done it" onPress={handleSenseDone} disabled={busy} tokenPill={tokensOn} />
          <QuietButton title="Not now" onPress={leave} disabled={busy} />
        </View>
        {busy && !confirmText && <ActivityIndicator color={DUSK} style={styles.spinner} />}
      </>
    );
  }

  let body = null;
  if (!ready) body = <ActivityIndicator color={DUSK} style={styles.spinner} />;
  else if (step === 'pick') body = renderPick();
  else if (step === 'prompt') body = renderPrompt();
  else if (step === 'count') body = renderCount();
  else if (step === 'three') body = renderThree();
  else if (step === 'done') body = renderDone();
  else if (step === 'keep') body = renderKeep();
  else if (step === 'sense') body = renderSense();
  else if (step === 'own') body = renderOwn();

  return (
    <WallpaperBackground>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
        >
          <TouchableOpacity
            style={styles.closeButton}
            onPress={handleClose}
            disabled={busy || suggestBusy}
            accessibilityRole="button"
            accessibilityLabel={closeToPick ? 'Back to Quick Quest' : 'Close Quick Quest'}
          >
            <Ionicons name="close" size={26} color={MC.rustDark} />
          </TouchableOpacity>
          {body}
        </ScrollView>
      </KeyboardAvoidingView>
    </WallpaperBackground>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  // The Pssst! hint: the tick's own 16dp top gap stays, so the card sits
  // close above it with the pointer reaching down.
  pssstHint: { marginTop: 16, marginBottom: -2 },
  container: { flex: 1 },
  content: { paddingHorizontal: 20 },
  closeButton: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    marginLeft: -10, marginBottom: 4,
  },
  spinner: { marginTop: 16 },

  title: { fontSize: 24, fontWeight: '700', color: C.rustDark, marginBottom: 8 },
  lead: { fontSize: 15, lineHeight: 21, color: C.subtext, marginTop: 4, marginBottom: 12 },
  groupLabel: { fontSize: 15, fontWeight: '700', color: C.rustDark, marginTop: 16, marginBottom: 8 },
  hint: { fontSize: 13, lineHeight: 18, color: C.subtext, marginTop: 8 },

  // Pills (lib/buttonSize.js): 30dp, 7dp of slop above and below, so rows
  // sit 14dp apart and keep 7dp of room above and below.
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 14, paddingVertical: 7 },
  chip: {
    minHeight: BUTTON_HEIGHT, paddingHorizontal: BUTTON_PADDING_X, borderRadius: BUTTON_RADIUS, borderWidth: 1,
    borderColor: C.border, backgroundColor: CARD, alignItems: 'center', justifyContent: 'center',
  },
  chipSelected: { backgroundColor: DUSK, borderColor: DUSK },
  // One row of equal pills (the time pills).
  timeRow: { flexWrap: 'nowrap' },
  chipFill: { flex: 1, paddingHorizontal: 4 },
  chipText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '600', color: C.rustDark },
  chipTextSelected: { color: CREAM },

  switchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, marginTop: 20,
    paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: C.border,
    backgroundColor: CARD,
  },
  switchText: { flex: 1 },
  switchLabel: { fontSize: 15, fontWeight: '600', color: C.rustDark },
  switchSub: { fontSize: 13, color: C.subtext, marginTop: 2 },

  noteBox: {
    marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: 'rgba(66,87,98,0.08)',
  },
  noteBoxText: { fontSize: 13, lineHeight: 19, color: MUTED },

  message: { fontSize: 14, color: C.error, marginTop: 12 },
  confirm: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12,
    paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: DUSK,
  },
  confirmText: { fontSize: 15, fontWeight: '600', color: CREAM, flexShrink: 1 },

  // 14dp apart, so the pills' 7dp slop never overlaps.
  buttons: { marginTop: 20, gap: 14 },
  // The screen's main action: lib/buttonSize.js MAIN (40dp).
  primaryButton: {
    minHeight: MAIN_BUTTON_HEIGHT, borderRadius: MAIN_BUTTON_RADIUS, backgroundColor: DUSK,
    paddingHorizontal: BUTTON_PADDING_X, paddingVertical: 4,
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  primaryButtonText: { fontSize: MAIN_BUTTON_FONT_SIZE, fontWeight: '600', color: CREAM, textAlign: 'center' },
  tokenPill: {
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(255,248,236,0.22)',
  },
  tokenPillText: { fontSize: 12, fontWeight: '700', color: CREAM },
  outlineButton: {
    minHeight: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: DUSK, backgroundColor: CARD,
    paddingHorizontal: BUTTON_PADDING_X, paddingVertical: 4, alignItems: 'center', justifyContent: 'center',
  },
  // The small "or" between Give me a quest and Notice three things.
  orText: { fontSize: 13, color: MUTED, textAlign: 'center', marginVertical: -6 },
  outlineButtonText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '600', color: DUSK, textAlign: 'center' },
  buttonDisabled: { opacity: 0.45 },
  quietButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  quietButtonText: { fontSize: 15, fontWeight: '600', color: DUSK, textAlign: 'center' },
  linkText: { textDecorationLine: 'underline' },
  quietDisabled: { opacity: 0.45 },
  quietLine: { fontSize: 13, lineHeight: 18, color: MUTED, marginTop: 16, textAlign: 'center' },
  smallNote: { fontSize: 13, color: MUTED, marginTop: 8, textAlign: 'center' },

  tag: {
    alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14,
    backgroundColor: DUSK, marginTop: 4,
  },
  tagText: { fontSize: 13, fontWeight: '700', color: CREAM },
  promptText: { fontSize: 24, lineHeight: 31, fontWeight: '700', color: C.rustDark, marginTop: 16 },

  clockBlock: { marginTop: 16 },
  clock: {
    fontSize: 56, fontWeight: '700', color: C.rustDark, fontVariant: ['tabular-nums'], textAlign: 'center',
  },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: C.border, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: 4, backgroundColor: DUSK },

  threeRows: { marginTop: 16, gap: 8 },
  threeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14,
    paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: CARD,
  },
  checkCircle: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: DUSK,
    alignItems: 'center', justifyContent: 'center',
  },
  checkCircleOn: { backgroundColor: DUSK },
  threeRowText: { fontSize: 16, color: C.rustDark, flexShrink: 1 },

  card: {
    marginTop: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: CARD,
  },
  cardKind: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: MUTED },
  cardText: { fontSize: 17, lineHeight: 23, color: C.rustDark, marginTop: 6 },

  input: {
    borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, minHeight: 110, fontSize: 16,
    backgroundColor: CARD, color: C.text,
  },
  counter: { alignSelf: 'flex-end', color: C.subtext, fontSize: 12, marginTop: 4 },

  vibeRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 14, paddingVertical: 7 },
  vibeButton: {
    minHeight: BUTTON_HEIGHT, paddingHorizontal: 12, borderRadius: BUTTON_RADIUS, borderWidth: 1, backgroundColor: CARD,
    alignItems: 'center', justifyContent: 'center', flexGrow: 1,
  },
  vibeButtonText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '700', textAlign: 'center' },
}));
