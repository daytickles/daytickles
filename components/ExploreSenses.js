// components/ExploreSenses.js
//
// TEMPORARY (closed testing) -- Explore Home's third tab, "Tickle your
// senses" (design G6b). Shown by components/ExploreHome.js only while the
// Explore tab is chosen, for testers in Explore mode.
//
// Five sense switches (See, Hear, Smell, Taste, Touch) and up to five
// ideas for the senses that are on (built-in ideas from
// lib/exploreSenseIdeas.js plus the person's own ideas), picked by
// lib/exploreSenses.js pickIdeas / refillIdeas. A new five every time the
// tab opens (mount) and every time Home comes back into focus while this
// tab is showing; "Show different ideas" gives another five; a switch
// keeps the ideas of the senses still on and fills the gap.
//
// Own ideas: "+ Add your own idea" opens an inline form (pick one sense,
// write up to 80 characters, Save / Cancel). A saved idea shows first,
// tagged "Yours" (its sense is switched on if it was off). Each own idea
// has "Remove", which asks "Remove this idea?" in its own row (Remove /
// Keep). Built-in ideas can't be removed.
//
// The switches, the person's own ideas and the "seen" list are kept on
// this phone only (lib/exploreSenses.js). Reads never throw; writes are
// fire-and-forget, in tap order, and a failed write changes nothing on
// screen. No animation.
//
// "Try it": a pill on every idea row (built-in and own) that opens
// app/quick-quest.js with only the idea's key (senseIdea); that screen
// reads an own idea's words from this phone itself, so they never go in
// the route or to the server.
//
// "Nudge" (only with the optional onPlanIdea), now "Later": a pill under
// "Try it" on every idea row. Since 2026-12-10 it asks nothing: the parent
// saves the idea to Quests > Sense, and the "When would you like to try
// this?" chooser (PlanChooser, exported) opens when it is switched on
// there.
//
// scrollRef (optional): Home's ScrollView. The app runs edge-to-edge, so
// Android doesn't resize the window for the keyboard, and the form is the
// last thing in that ScrollView (only the tab bar's height of room under
// it), so it could never scroll above the keyboard. While the form is
// open and the keyboard is up, a spacer as tall as the keyboard goes
// under the form. Then Home's ScrollView is scrolled to its END
// (scrollToEnd, no animation): the form is the last thing in its
// content, so that puts the form just above the keyboard, with the
// spacer and the tab bar's padding under it. The spacer goes in the moment
// the field is focused (an assumed height until the real keyboard height
// arrives), and each reveal scrolls to the end on the next frame and
// again at REVEAL_DELAYS_MS, so a late layout (keyboard animation, New
// Architecture layout passes) is always followed by one more scroll. A
// reveal runs on focus, when the real keyboard height arrives, when the
// spacer lays out, when the form changes size and on typing; each new one
// replaces the pending set. A measurement after the last scroll only keeps the
// field at least SAFE_TOP from the top of the screen; if any measurement
// is missing it just doesn't adjust (it never blocks the scroll). The
// spacer and any pending scroll go when the keyboard hides, the field
// loses focus, the form closes or the tab unmounts.

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Keyboard, Dimensions, Modal, Switch } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { SENSE_KEYS, senseLabel } from '../lib/exploreSenseIdeas';
import { loadSeen, saveSeen, pickIdeas, refillIdeas, OWN_IDEA_MAX, OWN_TEXT_MAX } from '../lib/exploreSenses';
// Senses on + own ideas live on the server (0095, 2026-12-18).
import { loadSensesOn, saveSensesOn, loadOwnIdeas, addOwnIdea, removeOwnIdea } from '../lib/exploreSenseStore';
import HintCard, { HINT_SPACING } from './HintCard';
// "Suggest it" is a switch in the add form (2026-12-18), no longer a link
// under each own idea.
import { suggestIdea } from '../lib/ideaSuggestions';
import { showAlert } from '../lib/themedAlert';
import { useAuth } from '../contexts/AuthContext';
import { takeLibraryIdea, canTakeLibraryIdea } from '../lib/libraryTaster';
import TasterLine from './TasterLine';

// Explore Home's text and control colours; the "on" fill is the same as
// the selected Today's / My quests / Explore tab.
const TEXT = '#685F58';
const CONTROL = '#756B63';
const ON_TEXT = '#FFF8EC';
const LINE = '#EADFCB';
const TAG_BG = '#F3E8D6';
// The "Nudge" chooser's slots: lib/rnrs.js RNR_SLOTS and RNR_SLOT_LABELS,
// written out so this tab imports nothing new.
const PLAN_SLOTS = [
  { key: 'morning', label: 'Morning' },
  { key: 'afternoon', label: 'Afternoon' },
  { key: 'evening', label: 'Evening' },
];

// R&R's pill height (lib/buttonSize.js BUTTON_HEIGHT and BUTTON_HIT_SLOP,
// copied so the shared file isn't touched): 30dp, and 7dp of hitSlop above
// and below for a 44dp tap. Every pill row keeps 7dp of room round it so
// that slop stays inside its parent (Android ignores hitSlop beyond the
// parent view).
const PILL_HEIGHT = 30;
const PILL_HIT_SLOP = { top: 7, bottom: 7 };
const FONT_CAP = 1.3;

// The counter is read out only near the limit.
const COUNTER_LIVE_FROM = 70;
// The "<n> of 20 ideas" line shows from this many own ideas.
const OWN_NEAR_FULL = 18;
// The field is never left higher than this from the top of the screen
// (the status bar sits there, edge-to-edge).
const SAFE_TOP = 48;
// After the first scroll on the next frame, scroll to the end again at
// these times (ms), so whichever layout comes last is caught.
export const REVEAL_DELAYS_MS = [100, 250, 450, 700];
// Until the real keyboard height is known: assume a keyboard this share of
// the window height (put in place the moment the field is focused).
const FALLBACK_SHARE = 0.45;
// A measurement that hasn't answered by then counts as missing.
const MEASURE_TIMEOUT_MS = 200;

// After scrolling to the end: the y to scroll back to so the field's top
// is at least `safeTop` from the top of the screen, or null when it
// already is (or a number is missing). formContentY is the form's y
// inside the ScrollView's content; the others are window y (dp).
export function fieldTopCorrection({ formContentY, formTopWin, fieldTopWin, scrollTopWin, safeTop = SAFE_TOP }) {
  if (![formContentY, formTopWin, fieldTopWin, scrollTopWin].every(Number.isFinite)) return null;
  const short = scrollTopWin + safeTop - fieldTopWin;
  if (!(short > 0.5)) return null;
  const current = formContentY - (formTopWin - scrollTopWin);
  return Math.max(0, current - short);
}

// A measurement as a promise that always settles: null when the node or
// the method is missing, it fails, or it doesn't answer in time (under the
// New Architecture, measureLayout given a number instead of a view just
// returns without calling back).
function settle(start) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => finish(null), MEASURE_TIMEOUT_MS);
    try { start(finish); } catch { finish(null); }
  });
}
const measureWin = (node) => settle((finish) => {
  if (!node || typeof node.measureInWindow !== 'function') { finish(null); return; }
  node.measureInWindow((x, y, w, h) => finish(Number.isFinite(y) ? { y, h } : null));
});
const measureIn = (node, inner) => settle((finish) => {
  if (!node || !inner || typeof inner === 'number' || typeof node.measureLayout !== 'function') { finish(null); return; }
  node.measureLayout(inner, (x, y) => finish(Number.isFinite(y) ? y : null), () => finish(null));
});

const MESSAGES = {
  duplicate: 'You already have that one.',
  full: `You have ${OWN_IDEA_MAX} ideas of your own. Remove one to add another.`,
  storage: "That couldn't be saved. Please try again.",
  sense: 'Pick a sense and write your idea.',
  empty: 'Pick a sense and write your idea.',
  long: 'Pick a sense and write your idea.',
};

function SenseChip({ sense, on, onPress, role = 'switch' }) {
  const label = senseLabel(sense);
  return (
    <TouchableOpacity
      style={[styles.chip, on ? styles.chipOn : styles.chipOff]}
      hitSlop={PILL_HIT_SLOP}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole={role}
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]} maxFontSizeMultiplier={FONT_CAP} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// An R&R pill: outline by default, filled when `filled`.
function Pill({ label, a11yLabel, onPress, filled = false, disabled = false }) {
  return (
    <TouchableOpacity
      style={[styles.pill, filled && styles.pillFilled, disabled && styles.pillDisabled]}
      hitSlop={PILL_HIT_SLOP}
      onPress={disabled ? undefined : onPress}
      activeOpacity={disabled ? 1 : 0.7}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel || label}
      accessibilityState={{ disabled }}
    >
      <Text style={[styles.pillText, filled && styles.pillTextFilled]} maxFontSizeMultiplier={FONT_CAP}>{label}</Text>
    </TouchableOpacity>
  );
}

// How many ideas show (lib/exploreSenses.js pickIdeas' default count).
const IDEAS_SHOWN = 5;

// A sense just switched ON with none of its ideas showing, and the list
// already full: the last row of the sense with the most rows makes room,
// so refillIdeas (which prefers a sense with nothing shown) puts one of
// the new sense's ideas in. Every other row stays where it is. Otherwise
// the list is passed on unchanged.
function makeRoomFor(sense, wasOn, ideas) {
  if (wasOn || ideas.length < IDEAS_SHOWN || ideas.some((i) => i.sense === sense)) return ideas;
  const perSense = {};
  ideas.forEach((i) => { perSense[i.sense] = (perSense[i.sense] || 0) + 1; });
  const most = Math.max(...Object.values(perSense));
  let drop = -1;
  ideas.forEach((i, n) => { if (perSense[i.sense] === most) drop = n; });
  return ideas.filter((_, n) => n !== drop);
}

function IdeaContent({ idea, label }) {
  return (
    <>
      <View style={styles.rowHead}>
        <Text style={styles.rowSense} maxFontSizeMultiplier={FONT_CAP}>{label}</Text>
        {idea.own && (
          <View style={styles.tag}>
            <Text style={styles.tagText} maxFontSizeMultiplier={FONT_CAP}>Yours</Text>
          </View>
        )}
      </View>
      <Text style={styles.rowText} maxFontSizeMultiplier={FONT_CAP}>{idea.text}</Text>
    </>
  );
}

// A built-in idea is its text (one element) plus a "Try it" pill. An own
// idea is its text plus "Try it" and "Remove"; while confirming, the row
// asks "Remove this idea?".
// The pills read "Now" (Try it) and "Quest" (was "Later", before that "Nudge").
// onNudge (optional): adds a "Later" pill under "Now", the pills then in
// one column (Try it, Nudge, and Remove on own rows), 14dp apart so their
// 7dp slops never overlap. Without it the row is exactly as before.
function IdeaRow({ idea, confirming, onTry, onAskRemove, onRemove, onKeep, onNudge, rr = false }) {
  const label = senseLabel(idea.sense);
  // "<Sense>. <text>", plus "Yours" for an own idea (no doubled full stop
  // when the person's text already ends with one).
  const ownEnd = /[.!?]$/.test(idea.text) ? ' Yours' : '. Yours';
  const a11y = idea.own ? `${label}. ${idea.text}${ownEnd}` : `${label}. ${idea.text}`;
  const tryPill = <Pill label="Now" a11yLabel={`Now: try ${idea.text}`} onPress={onTry} />;
  // R&R (app/senses.js): "Nudge" adds the idea to today's Nudges.
  const nudgePill = !onNudge ? null : rr
    ? <Pill label="Nudge" a11yLabel={`Nudge: add ${idea.text} to today's Nudges`} onPress={onNudge} />
    : <Pill label="Quest" a11yLabel={`Quest: save ${idea.text} to Quests, under Sense`} onPress={onNudge} />;
  if (!idea.own) {
    return (
      <View style={[styles.row, styles.ownRow]}>
        <View style={styles.ownContent} accessible accessibilityLabel={a11y}>
          <IdeaContent idea={idea} label={label} />
        </View>
        {nudgePill ? (
          <View style={styles.pillCol}>
            {tryPill}
            {nudgePill}
          </View>
        ) : tryPill}
      </View>
    );
  }
  if (confirming) {
    return (
      <View style={[styles.row, styles.ownRow]}>
        <Text style={styles.confirmText} maxFontSizeMultiplier={FONT_CAP}>Remove this idea?</Text>
        <View style={styles.pillRow}>
          <Pill label="Remove" a11yLabel={`Remove: ${idea.text}`} onPress={onRemove} filled />
          <Pill label="Keep" onPress={onKeep} />
        </View>
      </View>
    );
  }
  if (nudgePill) {
    return (
      <View style={[styles.row, styles.ownRow]}>
        <View style={styles.ownContent}>
          <View accessible accessibilityLabel={a11y}>
            <IdeaContent idea={idea} label={label} />
          </View>
        </View>
        <View style={styles.pillCol}>
          {tryPill}
          {nudgePill}
          <Pill label="Remove" a11yLabel={`Remove: ${idea.text}`} onPress={onAskRemove} />
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.row, styles.ownRow]}>
      <View style={styles.ownContent}>
        <View accessible accessibilityLabel={a11y}>
          <IdeaContent idea={idea} label={label} />
        </View>
      </View>
      <View style={styles.rowPills}>
        {tryPill}
        <Pill label="Remove" a11yLabel={`Remove: ${idea.text}`} onPress={onAskRemove} />
      </View>
    </View>
  );
}

// TEMP Explore "Nudge": when to try this idea today. Modelled on
// components/RnrMoveChooser.js: a transparent Modal (its own window on
// Android), the idea's words under the title, three equal outline pills
// and Cancel. The dimmed area, Cancel and Android Back close it and add
// nothing. Flat: no shadow.
export function PlanChooser({ idea, onPick, onClose }) {
  const visible = !!idea;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.planBackdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
        />
        {visible && (
          <View style={styles.planSheet}>
            <Text style={styles.planTitle} accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>
              When would you like to try this?
            </Text>
            <Text style={styles.planSubtitle} numberOfLines={3} maxFontSizeMultiplier={FONT_CAP}>{idea.text}</Text>
            <View style={styles.planOptions}>
              {PLAN_SLOTS.map((slot) => (
                <TouchableOpacity
                  key={slot.key}
                  style={styles.planOption}
                  hitSlop={PILL_HIT_SLOP}
                  onPress={() => onPick(slot.key)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={slot.label}
                >
                  <Text style={styles.pillText} maxFontSizeMultiplier={FONT_CAP}>{slot.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={styles.planCancel}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.planCancelText} maxFontSizeMultiplier={FONT_CAP}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

// Opens the Quick Quest screen for this idea; only the key goes in the route.
function openIdea(idea) {
  router.push({ pathname: '/quick-quest', params: { senseIdea: idea.key } });
}

// rr (optional, 2026-12-13): R&R's full Sense page (app/senses.js). The
// second pill reads "Nudge" (today's Nudges, via onPlanIdea) and the E&E
// "Now or Quest" hint is not shown.
//
// onPlanIdea (optional, TEMP Explore "Later"): (idea) -> Promise of
// 'added' | 'duplicate' | 'failed'. The parent (components/ExploreHome.js)
// saves it and shows the toast. Without it there is no Nudge pill and the
// tab is exactly as before.
export default function ExploreSenses({ userId, scrollRef, onPlanIdea, rr = false }) {
  // null until this user's data has loaded; then { on, own, seen, ideas }.
  const [data, setData] = useState(null);
  const dataRef = useRef(null);
  dataRef.current = data;
  // Bumped per load; a late answer from an older load (or another user)
  // is dropped.
  const loadIdRef = useRef(0);
  // The mount pick already covers the first focus.
  const skipFocusRef = useRef(true);
  // Writes run one after another, in tap order.
  const writesRef = useRef(Promise.resolve());

  function queueWrite(write) {
    writesRef.current = writesRef.current.then(write).catch(() => {});
  }

  // Only while the field is focused, the keyboard is up and the form is
  // open (and Home's ScrollView was passed in).
  function canReveal() {
    return !!scrollRef?.current && !!keyboardRef.current && inputFocusedRef.current && formOpenRef.current;
  }

  function clearReveal() {
    const t = revealTimersRef.current;
    if (t.frame != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(t.frame);
    (t.timers || []).forEach((id) => clearTimeout(id));
    revealTimersRef.current = { frame: null, timers: [] };
  }

  function scrollFormToEnd() {
    if (!canReveal()) return;
    scrollRef.current.scrollToEnd?.({ animated: false });
  }

  // Keeps the field at least SAFE_TOP from the top after scrolling to the
  // end (a very tall form at a large font). Missing measurements: no change.
  async function keepFieldOnScreen() {
    if (!canReveal()) return;
    const scroll = scrollRef.current;
    const inner = typeof scroll.getInnerViewRef === 'function' ? scroll.getInnerViewRef() : null;
    const [scrollWin, formWin, fieldWin, formContentY] = await Promise.all([
      measureWin(scroll), measureWin(formRef.current), measureWin(inputRef.current), measureIn(formRef.current, inner),
    ]);
    if (!canReveal() || !scrollWin || !formWin || !fieldWin || formContentY == null) return;
    const y = fieldTopCorrection({ formContentY, formTopWin: formWin.y, fieldTopWin: fieldWin.y, scrollTopWin: scrollWin.y });
    if (y != null) scroll.scrollTo({ y, animated: false });
  }

  // Scrolls Home's ScrollView to the end on the next frame and again at
  // each of REVEAL_DELAYS_MS; the field guard runs once after the last.
  // Any earlier pending set is replaced (never more than one set).
  function revealField() {
    clearReveal();
    if (!canReveal()) return;
    const frame = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(() => { revealTimersRef.current.frame = null; scrollFormToEnd(); })
      : null;
    const last = REVEAL_DELAYS_MS.length - 1;
    const timers = REVEAL_DELAYS_MS.map((ms, i) => setTimeout(() => {
      scrollFormToEnd();
      if (i === last) keepFieldOnScreen();
    }, ms));
    revealTimersRef.current = { frame, timers };
  }

  useEffect(() => {
    const loadId = ++loadIdRef.current;
    setData(null);
    if (!userId) return undefined;
    (async () => {
      // E&E (2026-12-18): every sense starts off each time Sense opens, so
      // there is less on the screen and the person picks; nothing about it
      // is saved. R&R keeps the senses it was left with.
      const [savedOn, own, seen] = await Promise.all([rr ? loadSensesOn(userId) : Promise.resolve([]), loadOwnIdeas(userId), loadSeen(userId)]);
      const on = rr ? savedOn : [];
      if (loadId !== loadIdRef.current) return;
      const pick = pickIdeas({ on, own, seen });
      setData({ on, own, seen: pick.seen, ideas: pick.ideas });
      queueWrite(() => saveSeen(userId, pick.seen));
    })();
    return () => {
      // Unmounting or another user: ignore this load's answer.
      loadIdRef.current += 1;
    };
  }, [userId, rr]);

  // A fresh five each time Home comes back into focus on this tab (not
  // the first focus, which the mount pick covers).
  useFocusEffect(
    useCallback(() => {
      if (skipFocusRef.current) {
        skipFocusRef.current = false;
        return;
      }
      const d = dataRef.current;
      if (!d || !userId) return;
      // E&E: back to all senses off (see the load above).
      const on = rr ? d.on : [];
      const pick = pickIdeas({ on, own: d.own, seen: d.seen });
      setData({ ...d, on, seen: pick.seen, ideas: pick.ideas });
      queueWrite(() => saveSeen(userId, pick.seen));
    }, [userId, rr])
  );

  // Own ideas (Block 3), after the hooks above so their order is unchanged.
  // The add form: null (closed) or { sense, text, message, busy, suggest }.
  const [form, setForm] = useState(null);
  // The own idea asking "Remove this idea?", or null.
  const [confirmId, setConfirmId] = useState(null);
  // The coffee taster (lib/libraryTaster.js): built-in ideas count once
  // each (Now or Quest); own ideas never do.
  const { profile } = useAuth();
  const [tasterKey, setTasterKey] = useState(0);
  const takingRef = useRef(false);

  async function tryIdea(idea) {
    if (idea.own) { openIdea(idea); return; }
    if (takingRef.current) return;
    takingRef.current = true;
    const ok = await takeLibraryIdea(profile, `sense:${idea.key}`);
    takingRef.current = false;
    if (!ok) return;
    setTasterKey((k) => k + 1);
    openIdea(idea);
  }
  const inputRef = useRef(null);
  const inputFocusedRef = useRef(false);

  // Another user: no form or question left open.
  useEffect(() => {
    setForm(null);
    setConfirmId(null);
  }, [userId]);

  // The keyboard's size and top edge, kept while it is up (the spacer
  // under the form uses the height; its onLayout then reveals the form).
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const end = e?.endCoordinates || {};
      // A real keyboard replaces an assumed one (set at focus, see below).
      const kb = Number.isFinite(end.height) && end.height > 0 ? { height: end.height, screenY: end.screenY } : null;
      keyboardRef.current = kb;
      setKeyboard(kb);
      // The real height is in: scroll again (replaces any pending set).
      if (kb && inputFocusedRef.current) revealField();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardRef.current = null;
      clearReveal();
      setKeyboard(null);
    });
    return () => {
      show?.remove?.();
      hide?.remove?.();
    };
  }, []);

  // While the keyboard is up: { height, screenY } (dp), else null.
  const [keyboard, setKeyboard] = useState(null);
  const keyboardRef = useRef(null);
  // The form's outer View, measured to keep the field on screen.
  const formRef = useRef(null);
  // Pending scrolls { frame, timers: [...] }, and whether the form is open
  // (for the handlers that run later).
  const revealTimersRef = useRef({ frame: null, timers: [] });
  const formOpenRef = useRef(false);
  formOpenRef.current = !!form;
  // Leaving the tab: no scroll left pending.
  useEffect(() => () => clearReveal(), []);

  // "Later" (2026-12-10): no question here any more; the parent saves the
  // idea to Quests > Sense (its own in-flight guard stops a double tap) and
  // shows the toast. The part of the day is asked when it is switched on
  // there (PlanChooser, used by components/ExploreHome.js).
  function saveForLater(idea) {
    setConfirmId(null);
    if (!idea || !onPlanIdea) return;
    if (idea.own) { Promise.resolve(onPlanIdea(idea)).catch(() => {}); return; }
    // Built-in idea: check the taster first; count it only once it's
    // really on Quests (not when it was there already).
    (async () => {
      if (takingRef.current) return;
      takingRef.current = true;
      try {
        if (!(await canTakeLibraryIdea(profile, `sense:${idea.key}`))) return;
        const res = await onPlanIdea(idea);
        if (res === 'added') {
          await takeLibraryIdea(profile, `sense:${idea.key}`, { alert: false });
          setTasterKey((k) => k + 1);
        }
      } catch {
        // The parent shows its own messages.
      } finally {
        takingRef.current = false;
      }
    })();
  }


  function showDifferent() {
    const d = dataRef.current;
    if (!d || !userId) return;
    const pick = pickIdeas({ on: d.on, own: d.own, seen: d.seen });
    setConfirmId(null);
    setData({ ...d, seen: pick.seen, ideas: pick.ideas });
    queueWrite(() => saveSeen(userId, pick.seen));
  }

  function toggleSense(sense) {
    const d = dataRef.current;
    if (!d || !userId) return;
    const isOn = d.on.includes(sense);
    const on = SENSE_KEYS.filter((k) => (k === sense ? !isOn : d.on.includes(k)));
    const next = refillIdeas({ current: makeRoomFor(sense, isOn, d.ideas), on, own: d.own, seen: d.seen });
    setData({ ...d, on, seen: next.seen, ideas: next.ideas });
    if (rr) queueWrite(() => saveSensesOn(userId, on));
    queueWrite(() => saveSeen(userId, next.seen));
  }

  // --- The add form ---------------------------------------------------
  function openForm() {
    setConfirmId(null);
    setForm({ sense: null, text: '', message: null, busy: false, suggest: false });
  }

  function closeForm() {
    inputFocusedRef.current = false;
    formOpenRef.current = false;
    clearReveal();
    clearAssumedKeyboard();
    Keyboard.dismiss();
    setForm(null);
  }

  // An assumed keyboard (never a real one) goes on blur and when the form closes.
  function clearAssumedKeyboard() {
    if (keyboardRef.current?.assumed) {
      keyboardRef.current = null;
      setKeyboard(null);
    }
  }

  // The field was just focused and no keyboard height is known yet: put an
  // assumed one (FALLBACK_SHARE of the window height) in place at once, so
  // the spacer is there before the keyboard opens. The real keyboardDidShow
  // height replaces it.
  function assumeKeyboard() {
    if (keyboardRef.current) return;
    const windowHeight = Dimensions.get('window')?.height || 0;
    const kb = { height: Math.round(windowHeight * FALLBACK_SHARE), screenY: null, assumed: true };
    keyboardRef.current = kb;
    setKeyboard(kb);
  }

  async function saveIdea() {
    const f = form;
    if (!f || f.busy || !userId || !f.sense || !f.text.trim()) return;
    setForm({ ...f, busy: true, message: null });
    const res = await addOwnIdea(userId, { sense: f.sense, text: f.text });
    const d = dataRef.current;
    if (!res.ok || !d) {
      setForm((cur) => (cur ? { ...cur, busy: false, message: MESSAGES[res.reason] || MESSAGES.storage } : cur));
      return;
    }
    const idea = res.ideas[0];
    const item = { key: idea.id, sense: idea.sense, text: idea.text, own: true };
    const wasOn = d.on.includes(idea.sense);
    const on = wasOn ? d.on : SENSE_KEYS.filter((k) => k === idea.sense || d.on.includes(k));
    const ideas = [item, ...d.ideas.filter((i) => i.key !== item.key)].slice(0, IDEAS_SHOWN);
    const seen = [...d.seen, item.key];
    setData({ ...d, on, own: res.ideas, seen, ideas });
    if (!wasOn && rr) queueWrite(() => saveSensesOn(userId, on));
    queueWrite(() => saveSeen(userId, seen));
    closeForm();
    // "Suggest it anonymously" was on: send it now (the idea is saved
    // either way).
    if (f.suggest) {
      const sent = await suggestIdea(userId, { kind: 'sense', sense: idea.sense, text: idea.text, id: idea.id });
      if (sent.ok) showAlert('Thanks!', 'Your idea is saved, and on its way to the DayTickles team.');
      else showAlert("Couldn't send it", 'Your idea is saved. Please check your connection; it was not sent to the team.');
    }
  }

  // --- Removing an own idea -------------------------------------------
  async function removeIdea(id) {
    const d = dataRef.current;
    if (!d || !userId) return;
    setConfirmId(null);
    const own = await removeOwnIdea(userId, id);
    if (own.some((o) => o.id === id)) return; // not removed (write failed): the row stays
    const now = dataRef.current || d;
    const next = refillIdeas({ current: now.ideas.filter((i) => i.key !== id), on: now.on, own, seen: now.seen });
    setData({ ...now, own, seen: next.seen, ideas: next.ideas });
    queueWrite(() => saveSeen(userId, next.seen));
  }

  const ready = !!userId && !!data;
  const anyOn = ready && data.on.length > 0;
  const ownCount = ready ? data.own.length : 0;
  const canSave = !!form && !!form.sense && form.text.trim().length > 0 && !form.busy;
  const length = form ? form.text.length : 0;

  const body = (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>Tickle your senses</Text>

      {ready && (
        <>
          <View style={styles.chips}>
            {SENSE_KEYS.map((sense) => (
              <SenseChip key={sense} sense={sense} on={data.on.includes(sense)} onPress={() => toggleSense(sense)} />
            ))}
          </View>

          <Text style={styles.section} accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>Ideas for you</Text>
          {anyOn && !rr && <HintCard hintKey="sense-now-later" userId={userId} mode="explore" style={HINT_SPACING} />}
          {anyOn && <TasterLine profile={profile} refreshKey={tasterKey} />}

          {anyOn ? (
            <>
              <View style={styles.rows}>
                {data.ideas.map((idea, i) => (
                  <Fragment key={idea.key}>
                    {i > 0 && <View style={styles.separator} />}
                    <IdeaRow
                      idea={idea}
                      confirming={confirmId === idea.key}
                      onTry={() => tryIdea(idea)}
                      onAskRemove={() => setConfirmId(idea.key)}
                      onRemove={() => removeIdea(idea.key)}
                      onKeep={() => setConfirmId(null)}
                      onNudge={onPlanIdea ? () => saveForLater(idea) : undefined}
                      rr={rr}
                    />
                  </Fragment>
                ))}
              </View>
              <TouchableOpacity
                style={styles.moreButton}
                hitSlop={PILL_HIT_SLOP}
                onPress={showDifferent}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Show different ideas"
              >
                <Text style={styles.moreText} maxFontSizeMultiplier={FONT_CAP}>Show different ideas</Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.empty} maxFontSizeMultiplier={FONT_CAP}>Switch on a sense above to see ideas.</Text>
          )}

          {form ? (
            <View ref={formRef} style={styles.form} onLayout={() => { if (keyboardRef.current) revealField(); }}>
              <Text style={styles.formLabel} maxFontSizeMultiplier={FONT_CAP}>Your idea</Text>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {SENSE_KEYS.map((sense) => (
                  <SenseChip
                    key={sense}
                    sense={sense}
                    role="radio"
                    on={form.sense === sense}
                    onPress={() => setForm({ ...form, sense, message: null })}
                  />
                ))}
              </View>
              <TextInput
                ref={inputRef}
                style={styles.input}
                value={form.text}
                onChangeText={(text) => {
                  setForm({ ...form, text, message: null });
                  // The keyboard may have grown (suggestion bar): scroll again (one pending scroll at a time).
                  if (keyboardRef.current) revealField();
                }}
                maxLength={OWN_TEXT_MAX}
                multiline
                numberOfLines={3}
                blurOnSubmit
                returnKeyType="done"
                accessibilityLabel="Your idea"
                maxFontSizeMultiplier={FONT_CAP}
                // Opening the form focuses the box, so the keyboard comes up and
                // onFocus below puts the spacer in and scrolls the form into view.
                autoFocus
                onFocus={() => {
                  inputFocusedRef.current = true;
                  assumeKeyboard();
                  revealField();
                }}
                onBlur={() => {
                  inputFocusedRef.current = false;
                  clearReveal();
                  clearAssumedKeyboard();
                }}
              />
              <Text
                style={styles.counter}
                maxFontSizeMultiplier={FONT_CAP}
                accessibilityLiveRegion={length >= COUNTER_LIVE_FROM ? 'polite' : 'none'}
              >
                {`${length} / ${OWN_TEXT_MAX}`}
              </Text>
              {/* 2026-12-18: same switch as Quick Quest's own quest. */}
              <TouchableOpacity
                style={styles.switchRow}
                onPress={() => setForm({ ...form, suggest: !form.suggest })}
                disabled={form.busy}
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityLabel="Suggest it anonymously to the DayTickles team"
                accessibilityHint="If it is awesome, we might add it to the ideas everyone sees."
                accessibilityState={{ checked: !!form.suggest, disabled: !!form.busy }}
              >
                <View style={styles.switchText}>
                  <Text style={styles.switchLabel} maxFontSizeMultiplier={FONT_CAP}>Suggest it anonymously to the DayTickles team</Text>
                  <Text style={styles.switchSub} maxFontSizeMultiplier={FONT_CAP}>If it is awesome, we might add it to the ideas everyone sees.</Text>
                </View>
                <View accessible={false} importantForAccessibility="no-hide-descendants">
                  <Switch
                    value={!!form.suggest}
                    onValueChange={(v) => setForm({ ...form, suggest: v })}
                    disabled={form.busy}
                    trackColor={{ false: LINE, true: CONTROL }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </TouchableOpacity>
              {ownCount >= OWN_NEAR_FULL && (
                <Text style={styles.quietLine} maxFontSizeMultiplier={FONT_CAP}>{`${ownCount} of ${OWN_IDEA_MAX} ideas`}</Text>
              )}
              <View style={styles.pillRow}>
                <Pill label="Save" onPress={saveIdea} filled disabled={!canSave} />
                <Pill label="Cancel" onPress={closeForm} />
              </View>
              {!!form.message && <Text style={styles.message} maxFontSizeMultiplier={FONT_CAP}>{form.message}</Text>}
            </View>
          ) : (
            <View style={styles.addWrap}>
              <Pill label="+ Add your own idea" onPress={openForm} />
            </View>
          )}
          {/* Room to scroll the form above the keyboard (see scrollRef). */}
          {!!form && !!keyboard && (
            <View
              style={{ height: keyboard.height }}
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              onLayout={revealField}
            />
          )}
        </>
      )}
    </View>
  );
  return body;
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  // Same as My quests' heading and intro (components/ExploreMyQuests.js).
  heading: { fontSize: 13, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6 },

  // Wraps onto as many lines as needed; never scrolls sideways. 6dp
  // between chips; 7dp above and below (their touch area; 12dp to the
  // intro as before) and 14dp between wrapped lines, so no two chips'
  // touch areas overlap.
  chips: {
    flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 14,
    paddingVertical: 7, marginTop: 5,
  },
  // On = filled, off = outline (no tick); the state is also announced.
  chip: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 10, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  },
  chipOn: { backgroundColor: CONTROL, borderColor: CONTROL },
  chipOff: { backgroundColor: 'transparent', borderColor: CONTROL },
  chipText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  chipTextOn: { color: ON_TEXT },

  section: {
    fontSize: 12.5, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6,
    marginTop: 11, marginBottom: 2,
  },
  rows: {},
  row: { paddingVertical: 10 },
  // A clear line between ideas (2026-12-10; was a faint hairline under
  // every row), none above the first or below the last.
  separator: { height: 1, backgroundColor: 'rgba(117, 107, 99, 0.28)' },
  // Idea rows: the text and the pills (Try it, and Remove on own rows)
  // side by side (the 10dp row padding holds the pills' 7dp slop); they
  // wrap at narrow widths and large text sizes, 14dp apart.
  ownRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 14 },
  ownContent: { flex: 1, minWidth: 160 },
  rowPills: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 14 },
  rowHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  rowSense: { fontSize: 12, fontWeight: '700', color: CONTROL },
  tag: { backgroundColor: TAG_BG, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { fontSize: 12, fontWeight: '700', color: CONTROL },
  rowText: { fontSize: 15, color: TEXT, marginTop: 2 },
  confirmText: { flex: 1, minWidth: 140, fontSize: 15, fontWeight: '700', color: TEXT },

  // R&R's pill button: 30dp, 7dp slop above (inside the 14dp gap) and
  // below (inside the 7dp bottom margin).
  moreButton: {
    minHeight: PILL_HEIGHT, alignSelf: 'center', marginTop: 14, marginBottom: 7, paddingHorizontal: 18,
    borderRadius: PILL_HEIGHT / 2, borderWidth: 1, borderColor: CONTROL,
    alignItems: 'center', justifyContent: 'center',
  },
  moreText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  empty: { fontSize: 14, color: TEXT, marginTop: 10 },

  // R&R pills (same family as "Show different ideas").
  pill: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 16, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    borderColor: CONTROL, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center',
  },
  pillFilled: { backgroundColor: CONTROL },
  pillDisabled: { opacity: 0.45 },
  pillText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  pillTextFilled: { color: ON_TEXT },
  // TEMP Explore "Nudge": the row's pills in one column (Try it, Nudge,
  // Remove), all as wide as the widest, 14dp apart (7dp slop each side);
  // the top and bottom slops stay inside the row's 10dp padding.
  pillCol: { flexDirection: 'column', alignItems: 'stretch', rowGap: 14 },
  // The "when?" chooser: RnrMoveChooser's dim and centred card, Explore's
  // colours (the card is components/ExploreVarietySheet.js PANEL_FILL),
  // flat (no shadow or elevation).
  planBackdrop: {
    flex: 1, backgroundColor: 'rgba(44,44,42,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  planSheet: {
    width: 320, maxWidth: '100%', backgroundColor: '#FFFDF7', borderRadius: 22, borderWidth: 1, borderColor: LINE,
    paddingTop: 16, paddingHorizontal: 16, paddingBottom: 8,
  },
  planTitle: { fontSize: 16, fontWeight: '700', color: TEXT },
  planSubtitle: { fontSize: 14, color: TEXT, marginTop: 4 },
  // Three equal outline pills, one per line, 14dp apart (7dp slop each
  // side), 7dp of room above the first and below the last.
  planOptions: { flexDirection: 'column', alignItems: 'stretch', rowGap: 14, paddingVertical: 7, marginTop: 7 },
  planOption: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 16, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    borderColor: CONTROL, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center',
  },
  planCancel: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  planCancelText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  // A row of pills with 7dp above and below for their slop.
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 14, paddingVertical: 7 },
  // "+ Add your own idea": centred under "Show different ideas", 7dp of
  // room above (with that button's 7dp below: 14dp apart) and below.
  addWrap: { alignItems: 'center', paddingVertical: 7 },

  form: { marginTop: 7, paddingTop: 7 },
  formLabel: { fontSize: 15, fontWeight: '700', color: TEXT },
  input: {
    marginTop: 4, minHeight: 44, maxHeight: 96, borderWidth: 1, borderColor: CONTROL, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: TEXT, textAlignVertical: 'top',
  },
  counter: { alignSelf: 'flex-end', fontSize: 12, color: CONTROL, marginTop: 4 },
  // "Suggest it anonymously" switch row (2026-12-18).
  switchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, marginTop: 8,
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: LINE,
  },
  switchText: { flex: 1 },
  switchLabel: { fontSize: 14, fontWeight: '700', color: TEXT },
  switchSub: { fontSize: 13, color: CONTROL, marginTop: 2 },
  quietLine: { fontSize: 13, color: CONTROL, marginTop: 6 },
  message: { fontSize: 14, color: TEXT, marginTop: 2 },
});
