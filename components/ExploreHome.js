// components/ExploreHome.js
//
// TEMPORARY (closed testing) -- Explore Home, slice 1 (board G4, Today's
// tab). Home (app/(tabs)/home.js) renders this instead of its own page
// only for a tester whose stored choice is Explore (lib/modeChoice.js
// useExploreMode). Everyone else never mounts it.
//
// Loads its own data (Home's loaders are gated by the Home cards
// switches): the user's own entries for the Vibe counts, today's Nudges &
// Notes (lib/useRnrDay.js) and the user's trackers with today's rating
// (lib/trackers.js). Reloads on every focus and on pull-down refresh.
//
// Slice 2: the "My quests" tab (components/ExploreMyQuests.js) and the
// picks it stores on this phone (lib/exploreHome.js). Today's list comes
// from buildTodayList. Goals with a weekly target can show as "Your goal
// step" cards: the tick opens the Vibe pop-up, and a pick logs a private,
// text-less Tickle tagged to the Goal (no token). Only one toast shows
// at a time here.
//
// Today's second row of tabs (components/ExploreTodayChips.js): Nudges /
// Goals / Trackers, each showing every item of that type
// (buildTodayGroups). No limit on how many show. In every group, items
// done today sit below the ones not done yet, each half in its old order
// (orderTodayGroups).
//
// The dice at the right end of the Today's / My quests / Explore row
// opens a Quick Quest (app/quick-quest.js).
//
// Step 3: the ring and the four circles count this week's MOMENTS
// (lib/exploreCalendarData.js loadMomentsRange, the same moments as the
// Explore Calendar), not Tickles. Only moments with a Vibe fill a Vibe
// (lib/exploreMoments.js momentsToVibeEntries); the fourth circle, Pssst!
// (TEMP Explore), shows 0 to 2: how many moments tagged Pssst! are saved
// today (pssstLevel), stepping red, orange, yellow, then a green tick at 3
// or more (pssstToday, uncapped, is spoken); a Quick Quest or
// Try it without the tick does not count there (it still counts as a light). The goal cards
// still use the user's entries + Nailed it! taps (loadEntries).
// No numbers or captions under the ring or the circles: the Vibe counts
// (today and this week, from the same vibeCounts) and the week's variety
// are in the list behind the ring's centre.
// The ring's centre shows five variety dots (lib/exploreMoments.js
// VARIETY_KINDS, called Quests on screen: which of them happened TODAY,
// varietyLitForDay), with one pulse when one lights for the first time
// today (dayPulseIndices), and opens components/ExploreVarietySheet.js
// when tapped.
//
// Step 4 (block 1): no New Tickle / Quick Tickle / dice row here. Home
// still passes renderNewTickleRow, homeEntriesKey and overlays (home.js is
// shared with Reflect & Record); this screen no longer reads them. The
// tester Test Ideas are the bottom bar's Test button
// (components/TestIdeasTab.js), not part of this screen.
//
// Rewards: while Tokens & Rewards is on, the Reward List and the balance
// are read with lib/tokens.js (on focus, refresh and after anything that
// can earn a token). A reward switched on in My quests shows under the
// Nudges & Notes chip after the Notes with "Use it": a confirm, then the
// existing redeem (once), a flat "Used <name>" toast, no Undo (there is no
// refund). A use counts toward nothing (no moment, light or chip number).
//
// Grin / Give / Glow are display names in this mode only; the stored
// values stay received / given / self (NATURE_LABELS is unchanged).
// Nothing here is ever shown as missed or overdue: unfinished items simply
// aren't on tomorrow's list.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, AccessibilityInfo, AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { C, withAlpha, NATURE_ORDER, NATURE_LABELS } from '../lib/theme';
import { showSaveFailed, showAlert } from '../lib/themedAlert';
import { localDateString, currentWeekStartISO, currentWeekStartDate, DEFAULT_WEEK_START_DAY } from '../lib/week';
import { loadMomentsRange } from '../lib/exploreCalendarData';
import {
  momentsToVibeEntries, pssstLevel, pssstToday, VARIETY_KINDS, varietyLit, varietyLitForDay, dayPulseIndices, varietyCentreLabel,
  allFiveLit, celebrateNow, reminderNow, REMINDER_GAP_MS, varietyCount,
} from '../lib/exploreMoments';
import { listRecentGoalLogs } from '../lib/goalLogs';
import { insertQuickTickle, forgetQuickTickle } from '../lib/quickTickle';
import { fetchTokenBalance, fetchWishlistItems, redeemWishlistItem } from '../lib/tokens';
import { removeUntouchedQuickNote, exploreUndoNote } from '../lib/exploreNudgeUntick';
import {
  loadPicks, savePicks, insertGoalStep, deleteGoalStep, buildTodayList, buildTodayGroups, goalActivity,
  orderTodayGroups, joinTodayGroups, todayItemDone, buildTodayNotes, buildTodayRewards, todayNudgesNotesSections,
} from '../lib/exploreHome';
import { useRnrDay } from '../lib/useRnrDay';
import { RNR_SLOTS, RNR_SLOT_LABELS, addPlacement, removePlacement, fetchMyTiles } from '../lib/rnrs';
import {
  loadPins, savePins, unpinItem, placementTargetFor, findOpenPlacement,
  slotForNow, buildShelfItems,
  ownIdOfPin, findOpenOwnPlacement, tickNote, noteReadToday,
} from '../lib/explorePins';
import {
  isSensePlacement, senseLabelFor, senseNameOfPlacement, senseIdeaParamFor, senseStarterKey, isDuplicatePlan,
  loadSensePlan, rememberSensePlan,
} from '../lib/exploreSensePlan';
import { listTrackers, listRatings, setRating, clearRating, ratingLabel } from '../lib/trackers';
import {
  VIBE_KEYS, EXPLORE_VIBE_LABELS, vibeCounts, vibeState, vibeFraction, hasNoTarget,
} from '../lib/vibeProgress';
import CornerNav from './CornerNav';
import WallpaperBackground from './WallpaperBackground';
import TrackerControl from './TrackerControl';
import QuickTicklePopover from './QuickTicklePopover';
import QuickTickleToast from './QuickTickleToast';
import NatureIcon from './NatureIcon';
import ExploreRing from './ExploreRing';
import HintCard from './HintCard';
import { TOURS } from '../lib/hints';
import ExploreVarietySheet from './ExploreVarietySheet';
import VibeProgressCircles, { stateLevel } from './VibeProgressCircles';
import ExploreMyQuests, { rewardCostText, rewardShortText } from './ExploreMyQuests';
import ExploreTodayChips, { DEFAULT_TODAY_CHIP, todayChipOrDefault } from './ExploreTodayChips';
import ExploreSenses from './ExploreSenses';
import { sensesTriedOn, loadOwnIdeas } from '../lib/exploreSenses';
import { fetchDayNotes, setNoteDone, addNote, deleteNote } from '../lib/rnrNotes';
import { EXPLORE_VIBE_COLOURS, EXPLORE_PSSST_STEP_COLOURS, EXPLORE_PSSST_STEP_TINTS } from '../lib/exploreVibeColours';

// Explore's own Vibe colours ("D"), shared with the Calendar and Your Week.
const VIBE_COLOURS = EXPLORE_VIBE_COLOURS;
const VIBE_ICONS = { received: 'grin', given: 'give', self: 'glow' };
// The old Wildcard circle's colour; the fourth circle is now Pssst!
// (EXPLORE_PSSST_STEP_COLOURS). Kept, unused, with the other Wildcard names.
const WILDCARD_COLOUR = '#7A4A5C';
// TEMP Explore Pssst! steps: the dark number on the Pssst! circle.
const PSSST_NUMBER = '#3D3630';
const TEXT = '#685F58';
const TAB_TEXT = '#5F5B52';
const TAB_SELECTED_TEXT = '#FFF8EC';
const TAB_TRACK = '#F3E8D6';
const CONTROL = '#756B63';
// The not-done tick and its circle outline.
const TICK_HINT = '#91877D';
const LIGHTER = '#A69A8D';

const TAP = 44;

// Same page frame as Home (app/(tabs)/home.js).
const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 20;
const CONTENT_BOTTOM_EXTRA = 8;

// The E&E Home tour's pointers (components/HintCard.js pointerX): an
// onLayout box, the ring's centre, and the last (Pssst!) circle's centre
// in VibeProgressCircles' centred row (columns up to 52dp, 6dp apart).
function layoutBox(e) {
  const { x, width } = e.nativeEvent.layout;
  return { x, width };
}
function ringCentre(box) {
  return box ? Math.round(box.x + box.width / 2) : undefined;
}
const CIRCLE_COLUMN = 52;
const CIRCLE_GAP = 6;
function lastCircleCentre(box, count) {
  if (!box || !count) return undefined;
  const col = Math.min(CIRCLE_COLUMN, (box.width - CIRCLE_GAP * (count - 1)) / count);
  const rowWidth = count * col + CIRCLE_GAP * (count - 1);
  return Math.round(box.x + (box.width - rowWidth) / 2 + (count - 1) * (col + CIRCLE_GAP) + col / 2);
}

const TABS = [
  { key: 'today', label: "Today's" },
  { key: 'quests', label: 'Quests' },
  // Shown as "Sense" (the key stays 'explore').
  { key: 'explore', label: 'Sense' },
];

// R&R's pill height (lib/buttonSize.js BUTTON_HEIGHT, copied so the
// shared file isn't touched): 30dp, and 7dp of hitSlop above and below
// for a 44dp tap.
const PILL_HEIGHT = 30;
const PILL_HIT_SLOP = { top: 7, bottom: 7 };

function TabBar({ tab, onChange }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {/* The visible track, drawn behind the segments: the row itself is
          44dp tall so the segments' hitSlop stays inside it (Android
          ignores hitSlop beyond the parent view). */}
      <View style={styles.tabsTrack} pointerEvents="none" importantForAccessibility="no" />
      {TABS.map((t) => {
        const selected = t.key === tab;
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.tab, selected && styles.tabSelected]}
            hitSlop={PILL_HIT_SLOP}
            onPress={() => onChange(t.key)}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={t.label}
          >
            <Text
              style={[styles.tabText, selected && styles.tabTextSelected]}
              maxFontSizeMultiplier={1.3}
              numberOfLines={1}
            >
              {t.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// The round tick on the right of a card. A button for nudges; for
// trackers only a mark (the rating controls below do the work).
function Tick({ done, onPress, a11yLabel }) {
  const mark = (
    <View style={[styles.tickCircle, done ? styles.tickCircleDone : styles.tickCircleTodo]}>
      {/* Not done yet: a grey tick, so it reads as something to tap. */}
      <Ionicons name="checkmark" size={18} color={done ? C.card : TICK_HINT} />
    </View>
  );
  if (!onPress) {
    return (
      <View style={styles.tickTarget} accessible={false} importantForAccessibility="no-hide-descendants">
        {mark}
      </View>
    );
  }
  return (
    <TouchableOpacity
      style={styles.tickTarget}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={a11yLabel}
    >
      {mark}
    </TouchableOpacity>
  );
}

function CardTop({ icon, kind, title, detail, tick }) {
  return (
    <View style={styles.cardTop}>
      <View style={styles.vibeTile} accessible={false}>
        <Ionicons name={icon} size={22} color={CONTROL} />
      </View>
      <View style={styles.cardText}>
        <Text style={styles.cardKind} maxFontSizeMultiplier={1.3}>{kind}</Text>
        <Text style={styles.cardTitle} maxFontSizeMultiplier={1.3}>{title}</Text>
        {!!detail && <Text style={styles.cardDetail} maxFontSizeMultiplier={1.3}>{detail}</Text>}
      </View>
      {tick}
    </View>
  );
}

// Today's Nudges & Notes chip: a flat labelled divider above each
// non-empty group ("Pinned", "Morning", "Afternoon", "Evening", "Done"). The label
// is a header for TalkBack and carries the slot (the nudge cards no longer
// show it); the pin icon and the hairline are hidden from TalkBack.
function TodayDivider({ label, pinned }) {
  return (
    <View style={styles.todayDivider}>
      {pinned && (
        <View style={styles.todayDividerIcon} accessible={false} importantForAccessibility="no-hide-descendants">
          <Ionicons name="pin-outline" size={16} color={TEXT} />
        </View>
      )}
      <Text style={styles.todayDividerText} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{label}</Text>
      <View style={styles.todayDividerLine} accessible={false} importantForAccessibility="no" />
    </View>
  );
}


// Longest single wait before the date is checked again (the timer is
// re-armed each time), so no timer is ever set for many hours at once.
const DATE_CHECK_MAX_MS = 10 * 60 * 1000;

// Re-renders the screen once when the local date changes (lib/week.js
// localDateString), even if nothing else happens: a timer aimed just past
// the next local midnight (at most DATE_CHECK_MAX_MS per wait), plus a
// check whenever the app comes back to the foreground (timers don't run
// in the background). The same date never re-renders. Cleared on unmount.
export function useLocalDateRefresh() {
  const [, setDate] = useState(() => localDateString(0));
  useEffect(() => {
    let timer = null;
    const check = () => {
      const now = localDateString(0);
      setDate((prev) => (prev === now ? prev : now));
    };
    const arm = () => {
      clearTimeout(timer);
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => {
        check();
        arm();
      }, Math.max(1000, Math.min(midnight.getTime() - now.getTime(), DATE_CHECK_MAX_MS)));
    };
    arm();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        check();
        arm();
      }
    });
    return () => {
      clearTimeout(timer);
      sub?.remove?.();
    };
  }, []);
}

// How long after Home comes into focus its moments answer may still
// decide the reminder (a later reload, e.g. after an Undo, never does).
const REMINDER_ANSWER_MS = 15 * 1000;

// The ring's reminder pulse when no Quest is lit today: asked for when
// Home comes into focus (decided once that focus's moments reload has
// answered, so never on loading, error or stale moments) and when the app
// comes back to the foreground while Home is focused. Today's Quests are
// counted at that moment with the current local date (lib/week.js
// localDateString), so just after midnight it sees the new, empty day.
// At most one per REMINDER_GAP_MS (lib/exploreMoments.js reminderNow);
// the last time is kept in memory only (counted from when one starts).
// onRemind sets the ring's pulse; onStop ends a reminder still playing:
// when Home loses focus, when the app leaves the foreground and when the
// list pop-up opens.
export function useReminderPulse({ loaded, moments, popupOpen, onRemind, onStop }) {
  const lastShownRef = useRef(null);
  // Date.now() of the focus waiting for its moments answer, or null.
  const askedAtRef = useRef(null);
  const focusedRef = useRef(false);
  const latestRef = useRef(null);
  latestRef.current = { loaded, moments, popupOpen, onRemind, onStop };

  const tryRemind = useCallback(() => {
    const s = latestRef.current;
    const now = Date.now();
    const litCount = varietyCount(varietyLitForDay(s.moments, localDateString(0)));
    if (!reminderNow({
      loaded: s.loaded, litCount, popupOpen: s.popupOpen, lastShownAt: lastShownRef.current, now, minGapMs: REMINDER_GAP_MS,
    })) return;
    lastShownRef.current = now;
    s.onRemind();
  }, []);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      askedAtRef.current = Date.now();
      return () => {
        focusedRef.current = false;
        latestRef.current.onStop?.();
        askedAtRef.current = null;
      };
    }, [])
  );

  // The moments have answered: the focus (if one is waiting) decides once.
  useEffect(() => {
    const askedAt = askedAtRef.current;
    if (askedAt == null || !loaded) return;
    askedAtRef.current = null;
    if (Date.now() - askedAt <= REMINDER_ANSWER_MS) tryRemind();
  }, [moments, loaded, tryRemind]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (focusedRef.current) tryRemind();
      } else {
        latestRef.current.onStop?.();
      }
    });
    return () => sub?.remove?.();
  }, [tryRemind]);

  // The list pop-up opening ends a reminder still playing.
  useEffect(() => {
    if (popupOpen) latestRef.current.onStop?.();
  }, [popupOpen]);
}

export default function ExploreHome() {
  const { session, profile, refreshProfile } = useAuth();
  const userId = session?.user?.id;
  // The E&E Home tour points at the ring and at the Pssst! circle: the
  // ring column's and the circles' place in the top row (dp, from its
  // left edge).
  const [ringBox, setRingBox] = useState(null);
  const [circlesBox, setCirclesBox] = useState(null);
  const tabBarHeight = useBottomTabBarHeight();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const [tab, setTab] = useState('today');
  // Today's second row of tabs; back to Nudges each time Home mounts.
  const [todayChip, setTodayChip] = useState(DEFAULT_TODAY_CHIP);
  const shownChip = todayChipOrDefault(todayChip);
  const [refreshing, setRefreshing] = useState(false);
  const tokensOn = profile?.tokens_enabled !== false;

  // --- Own entries, for the goal cards (done today, week counts) --------
  const [entries, setEntries] = useState([]);
  const [entriesError, setEntriesError] = useState(false);
  const loadEntries = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('tickle_entries')
      .select('id, tickle_nature, entry_date, goal_id')
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false });
    setEntriesError(!!error);
    if (!error) setEntries(data || []);
  }, [userId]);

  // --- Today's Nudges & Notes (same hook as the Nudges & Notes screens) --
  const today = localDateString(0);
  // includeSense: planned "Tickle your senses" ideas are listed here too.
  const day = useRnrDay(userId, today, !!userId, EXPLORE_VIBE_LABELS, true);
  const reloadDay = day.reload;
  const dismissNote = day.dismissNote;

  // --- Trackers with today's rating -------------------------------------
  const [trackers, setTrackers] = useState([]);
  const [trackerValues, setTrackerValues] = useState(new Map());
  const [trackersState, setTrackersState] = useState('loading');
  const valuesRef = useRef(trackerValues);
  valuesRef.current = trackerValues;
  // Per tracker: { busy, pending: { value } | null, confirmed } -- the same
  // one-write-at-a-time queue as app/trackers.js, for today only.
  const writes = useRef(new Map());

  const loadTrackers = useCallback(async () => {
    if (!userId) return;
    const day0 = localDateString(0);
    const { trackers: list, error } = await listTrackers(userId);
    if (error) {
      setTrackersState('error');
      return;
    }
    const { ratings, error: ratingsError } = await listRatings(userId, list.map((t) => t.id), day0);
    if (ratingsError) {
      setTrackersState('error');
      return;
    }
    const next = new Map(list.map((t) => [t.id, ratings.get(t.id)?.get(day0) ?? null]));
    // A tracker with a write still on its way keeps what's on screen.
    for (const [id, w] of writes.current) {
      if (w.busy || w.pending) next.set(id, valuesRef.current.get(id) ?? null);
      else writes.current.delete(id);
    }
    setTrackers(list);
    setTrackerValues(next);
    setTrackersState('loaded');
  }, [userId]);

  async function drain(trackerId, dayString, w) {
    w.busy = true;
    while (w.pending) {
      const { value } = w.pending;
      w.pending = null;
      const error = value == null
        ? await clearRating(trackerId, dayString)
        : await setRating(userId, trackerId, dayString, value);
      if (error) {
        w.pending = null;
        setTrackerValues((prev) => new Map(prev).set(trackerId, w.confirmed));
        // Same message the trackers page shows on a failed save.
        showSaveFailed();
        break;
      }
      w.confirmed = value;
    }
    w.busy = false;
  }

  function rate(tracker, value) {
    if (!userId) return;
    const dayString = localDateString(0);
    let w = writes.current.get(tracker.id);
    if (!w) {
      const current = valuesRef.current.get(tracker.id);
      w = { busy: false, pending: null, confirmed: current == null ? null : current };
      writes.current.set(tracker.id, w);
    }
    setTrackerValues((prev) => new Map(prev).set(tracker.id, value));
    w.pending = { value };
    if (!w.busy) drain(tracker.id, dayString, w);
  }

  // --- Picks (My quests), on this phone ---------------------------------
  // undefined until read; then null (never chosen) or the picks object.
  const [picks, setPicks] = useState(undefined);
  const loadPicksNow = useCallback(async () => {
    if (!userId) return;
    setPicks(await loadPicks(userId));
  }, [userId]);

  function changePicks(next) {
    setPicks(next);
    savePicks(userId, next);
  }

  // --- Goals and this week's Nailed it! taps ----------------------------
  // Active Goals only (achieved ones never show), newest first.
  const [goals, setGoals] = useState([]);
  const [goalsState, setGoalsState] = useState('loading');
  const loadGoals = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('goals')
      .select('id, label, weekly_target, achieved_at, created_at')
      .eq('user_id', userId)
      .is('achieved_at', null)
      .order('created_at', { ascending: false });
    if (error) {
      setGoalsState('error');
      return;
    }
    setGoals(data || []);
    setGoalsState('loaded');
  }, [userId]);

  // From a day before the week starts, as Home's loadGoalWeekLogs;
  // goalActivity decides by each tap's local date.
  const weekStartDay = profile?.week_start_day ?? DEFAULT_WEEK_START_DAY;
  const [goalLogs, setGoalLogs] = useState([]);
  const loadGoalLogs = useCallback(async () => {
    if (!userId) return;
    const weekStart = Date.parse(currentWeekStartISO(weekStartDay));
    const since = new Date(weekStart - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await listRecentGoalLogs(since);
    if (!error) setGoalLogs(data || []);
  }, [userId, weekStartDay]);

  // --- This week's moments, for the ring and the circles ---------------
  // From the start of this week (the user's week start) through today.
  // 'loading' until the first answer; a failed reload keeps the last good
  // moments ('error' only when there never was one). An older answer
  // than the latest request is dropped.
  const [weekMoments, setWeekMoments] = useState([]);
  const [momentsState, setMomentsState] = useState('loading');
  const momentsRequestRef = useRef(0);
  const loadWeekMoments = useCallback(async () => {
    if (!userId) return;
    const request = ++momentsRequestRef.current;
    const { moments, error } = await loadMomentsRange(userId, currentWeekStartDate(weekStartDay), localDateString(0));
    if (request !== momentsRequestRef.current) return;
    if (error) {
      console.warn('ExploreHome: moments load failed', error?.code || error?.message);
      setMomentsState((prev) => (prev === 'loaded' ? 'loaded' : 'error'));
      return;
    }
    // Which read these moments came from (tap-to-log's sweep waits for
    // the read that follows its log; the ref is declared with that code).
    loadedMomentsRequestRef.current = request;
    setWeekMoments(moments);
    setMomentsState('loaded');
  }, [userId, weekStartDay]);

  // --- Variety dots: which of the five Quests happened TODAY -----------
  // From this week's moments dated today (the same `today` this screen
  // recomputes on every render), so a render after midnight shows them
  // hollow again. All hollow until the moments have loaded. One lighting
  // up after the first good load (not on it) gets one pulse; a reload with
  // no change, one going dark (Undo) and the midnight reset get none
  // (lib/exploreMoments.js dayPulseIndices). varietyWeek (the whole
  // week, null until loaded) is for the list's weekly line.
  // All five lit today: the ring's joining ring. When the fifth lights
  // here (celebrateNow: fewer than five -> five, same date, after the
  // first good load) the ring plays its celebration INSTEAD of the single
  // pulse ({ id, celebrate: true }). Until the effect has started it, the
  // joining ring is held back (celebratePending), so it never shows
  // before the celebration's draw step.
  const varietyNow = momentsState === 'loaded' ? varietyLitForDay(weekMoments, today) : VARIETY_KINDS.map(() => false);
  const varietyWeek = momentsState === 'loaded' ? varietyLit(weekMoments) : null;
  // { date, lit } of the last day array seen.
  const prevLitRef = useRef(null);
  const varietyInitRef = useRef(false);
  const [varietyPulse, setVarietyPulse] = useState(null);
  const [varietyOpen, setVarietyOpen] = useState(false);
  useEffect(() => {
    if (momentsState !== 'loaded') return;
    const next = { date: today, lit: varietyLitForDay(weekMoments, today) };
    const celebrate = celebrateNow(prevLitRef.current, next, varietyInitRef.current);
    const indices = dayPulseIndices(prevLitRef.current, next, varietyInitRef.current);
    prevLitRef.current = next;
    varietyInitRef.current = true;
    if (celebrate) setVarietyPulse((p) => ({ id: (p?.id || 0) + 1, celebrate: true }));
    else if (indices.length) setVarietyPulse((p) => ({ id: (p?.id || 0) + 1, indices }));
  }, [momentsState, weekMoments, today]);
  const celebratePending = momentsState === 'loaded'
    && celebrateNow(prevLitRef.current, { date: today, lit: varietyNow }, varietyInitRef.current);
  const varietyJoined = momentsState === 'loaded' && allFiveLit(varietyNow) && !celebratePending;

  // --- Goal steps: the Vibe pop-up and its toast ------------------------
  const [goalVibeFor, setGoalVibeFor] = useState(null);
  const [goalSaving, setGoalSaving] = useState(false);
  // { id, label } of the step just logged, or null.
  const [goalToast, setGoalToast] = useState(null);
  const clearNoteToast = day.clearNoteToast;

  // --- Loading ----------------------------------------------------------
  useFocusEffect(
    useCallback(() => {
      loadEntries();
      reloadDay();
      loadTrackers();
      loadPicksNow();
      loadGoals();
      loadGoalLogs();
      loadWeekMoments();
      // Today's Notes (declared below with its own state; not a dep: it
      // reads only userId, which loadEntries already follows, and refs).
      loadTodayNotes();
      // Planned sense ideas' own words (same reasoning as loadTodayNotes).
      loadSensePlanNow();
      // Rewards and the balance (same reasoning; tokens off reads nothing).
      loadRewardsNow();
      // Pins and the own tiles their labels come from (same reasoning).
      loadPinsNow();
      loadMyTilesNow();
      // Own sense ideas, for pinned own ideas' words (same reasoning).
      loadOwnIdeasNow();
      // Leaving Home: no pop-up or toast left open.
      return () => {
        dismissNote();
        setGoalVibeFor(null);
        setGoalToast(null);
        setPlanToast(null);
        setRewardToast(null);
        // Tap to log: no toast or sweep left over on return.
        setQuickToast(null);
        pendingSweepRef.current = null;
        setVibeSweep(null);
      };
    }, [loadEntries, reloadDay, loadTrackers, loadPicksNow, loadGoals, loadGoalLogs, loadWeekMoments, dismissNote])
  );

  // A Quick Note toast replaces a goal-step toast. The last one seen is
  // kept for its Undo (nudgeUndo), in case the hook's own copy is gone.
  const lastNoteRef = useRef(null);
  useEffect(() => {
    if (day.noteToast) {
      setGoalToast(null);
      setPlanToast(null);
      setQuickToast(null);
      setRewardToast(null);
      lastNoteRef.current = { id: day.noteToast.id, placementId: day.noteToast.placementId };
    }
  }, [day.noteToast]);

  // Past midnight with Home left open: one re-render on the new date, so
  // `today`, the dots, the joining ring and the today numbers move on.
  useLocalDateRefresh();

  // No Quest lit today: now and then the hollow dots pulse for 30s
  // ({ id, remind: true }). A lit Quest's single pulse replaces it.
  useReminderPulse({
    loaded: momentsState === 'loaded',
    moments: weekMoments,
    popupOpen: varietyOpen,
    onRemind: () => setVarietyPulse((p) => ({ id: (p?.id || 0) + 1, remind: true })),
    // A pulse with no flags: the ring drops the reminder (nothing else
    // plays). Only a reminder is ever replaced; any other pulse is kept.
    onStop: () => setVarietyPulse((p) => (p?.remind ? { id: p.id + 1 } : p)),
  });

  // --- Today's Notes (lib/rnrNotes.js) -----------------------------------
  // After every other hook, so their order is unchanged. { date, notes }
  // for the day they were read for, or null before the first answer. A
  // Note counts toward nothing: it is only listed (My quests) and ticked
  // (Today's, Nudges & Notes chip), never in moments, the ring, circles,
  // dots, chip counts or the calendar. A failed read shows no Notes.
  const [dayNotes, setDayNotes] = useState(null);
  const notesRequestRef = useRef(0);
  // Note ids with a tick on its way (no double tap).
  const noteBusyRef = useRef(new Set());

  // --- Planned "Tickle your senses" ideas (lib/exploreSensePlan.js) -----
  // After every other hook, so their order is unchanged. planMap: own
  // ideas' id and words by placement id, from this phone ({} until read).
  // planBusyRef: a Nudge save on its way (no double insert). planToast:
  // { id, label } for "Added to <slot> today.", or null.
  const [planMap, setPlanMap] = useState({});
  const planBusyRef = useRef(false);
  const [planToast, setPlanToast] = useState(null);

  // --- Tap to log on Grin / Give / Glow ---------------------------------
  // After every other hook, so their order is unchanged. A tap on a Vibe
  // circle logs one plain Quick Tickle (lib/quickTickle.js, private, today,
  // no text, no token); it is a moment (lib/exploreMoments.js
  // quick_tickle), so the moments reload moves the circle and the ring.
  // quickToast: { id, label } for "Logged to Grin" (Undo, no Tickle it),
  // or null. quickBusyRef: a log on its way (a double tap logs once).
  // pendingSweepRef: { key, fromState, fromFraction, request } before a
  // log, waiting for the moments read that follows it (request).
  // vibeSweep: { id, key, fromState, fromFraction } while a RISE from that
  // log is shown; any later read, Undo or leaving Home clears it, so
  // nothing else ever animates. With reduce motion no sweep is set.
  const [quickToast, setQuickToast] = useState(null);
  const quickBusyRef = useRef(false);
  const pendingSweepRef = useRef(null);
  const loadedMomentsRequestRef = useRef(0);
  const [vibeSweep, setVibeSweep] = useState(null);
  const mountedRef = useRef(true);
  useEffect(() => () => {
    mountedRef.current = false;
  }, []);
  useEffect(() => {
    const pending = pendingSweepRef.current;
    if (pending && loadedMomentsRequestRef.current < pending.request) return;
    pendingSweepRef.current = null;
    if (!pending) {
      setVibeSweep(null);
      return;
    }
    const entriesNow = momentsToVibeEntries(weekMoments);
    const countsNow = vibeCounts(entriesNow, weekStartDay, localDateString(0));
    const stateNow = vibeState(pending.key, profile, entriesNow, countsNow);
    const rose = stateLevel(stateNow) > stateLevel(pending.fromState);
    setVibeSweep(rose ? {
      id: pending.request, key: pending.key, fromState: pending.fromState, fromFraction: pending.fromFraction,
    } : null);
    // Only a new moments answer decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekMoments]);

  // --- Rewards (the Reward List) on Today's ------------------------------
  // After every other hook, so their order is unchanged. Only while Tokens
  // & Rewards is on. rewardsData: { state: 'idle' | 'loaded', items (the
  // Reward List, cost order, or null before the first answer), balance,
  // using (id of the reward being used, or null) }. rewardRef: { busy (a
  // use on its way: every "Use it" waits), request (stale answers are
  // dropped), tokensOn (the latest value, for loads started from the
  // focus effect) }. rewardToast: { id, label, message } for "Used <name>"
  // / "Not enough tokens right now.", or null. A use counts toward
  // nothing: no moment, light, ring, circle, calendar or chip number.
  const [rewardsData, setRewardsData] = useState({ state: 'idle', items: null, balance: 0, using: null });
  const rewardRef = useRef({ busy: false, request: 0, tokensOn: true });
  const [rewardToast, setRewardToast] = useState(null);
  rewardRef.current.tokensOn = tokensOn;

  // --- Pins (lib/explorePins.js), on this phone --------------------------
  // After every other hook, so their order is unchanged. pins: null until
  // read, then { items }. myTiles: the user's own tiles after a good read
  // (labels follow a rename; an archived tile's pin drops), null before
  // one or after a failed read (nothing is dropped then). pinBusyRef: pin
  // ids with a use on its way (two quick taps make one placement).
  // pinsRef: the latest pins, for the earn alert's buttons.
  const [pins, setPins] = useState(null);
  const [myTiles, setMyTiles] = useState(null);
  const pinBusyRef = useRef(new Set());
  const pinsRef = useRef(null);
  pinsRef.current = pins;

  // --- Pins, slice 2: own sense ideas ------------------------------------
  // After every other hook, so their order is unchanged. ownIdeas: the
  // person's own sense ideas (lib/exploreSenses.js loadOwnIdeas), null
  // until read; a pinned own idea shows their live words. They change on
  // the Tickle your senses tab, so they are read again whenever the tab
  // changes (and on focus / pull to refresh).
  const [ownIdeas, setOwnIdeas] = useState(null);
  useEffect(() => {
    loadOwnIdeasNow();
    // Only a tab change or another user reads them again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, userId]);

  // The balance and the Reward List in one go (lib/tokens.js, as R&R
  // Home and the Reward List read them). Tokens off: nothing is read. A
  // failure keeps what was there (Rewards are optional; no error line).
  async function loadRewardsNow() {
    if (!userId || !rewardRef.current.tokensOn) return;
    const request = ++rewardRef.current.request;
    try {
      const [balance, items] = await Promise.all([fetchTokenBalance(), fetchWishlistItems()]);
      if (request !== rewardRef.current.request || !mountedRef.current) return;
      setRewardsData((prev) => ({ ...prev, state: 'loaded', items: Array.isArray(items) ? items : [], balance }));
    } catch (err) {
      console.warn('ExploreHome: rewards load failed', err?.code || err?.message);
    }
  }

  // "Use it": the same confirm as the Reward List's redeem, in Explore's
  // words. Nothing while another use is on its way.
  function confirmUseReward(item) {
    if (rewardRef.current.busy) return;
    const { label, cost } = item.reward;
    showAlert(
      `Use "${label}"?`,
      `This uses ${rewardCostText(cost)}. It stays on your list.`,
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Use', onPress: () => spendReward(item.reward) },
      ]
    );
  }

  // Spends the reward's tokens with the existing redeem (lib/tokens.js
  // redeemWishlistItem, once). No Undo: there is no refund.
  async function spendReward(reward) {
    if (rewardRef.current.busy || !rewardRef.current.tokensOn) return;
    rewardRef.current.busy = true;
    setRewardsData((prev) => ({ ...prev, using: reward.id }));
    let result = null;
    let failed = false;
    try {
      result = await redeemWishlistItem(reward.id);
    } catch (err) {
      console.warn('ExploreHome: reward use failed', err?.code || err?.message);
      failed = true;
    }
    rewardRef.current.busy = false;
    if (!mountedRef.current) return;
    setRewardsData((prev) => ({
      ...prev,
      using: null,
      balance: result?.redeemed && Number.isFinite(result.balance) ? result.balance : prev.balance,
    }));
    if (failed) {
      showSaveFailed();
      return;
    }
    if (result?.redeemed || result?.reason === 'insufficient_balance') {
      // Only one toast at a time: this one replaces the others.
      clearNoteToast();
      setGoalToast(null);
      setPlanToast(null);
      setQuickToast(null);
      setRewardToast({
        id: `${Date.now()}`,
        label: reward.label,
        message: result.redeemed ? `Used ${reward.label}` : 'Not enough tokens right now.',
      });
    }
    loadRewardsNow();
  }

  // label (optional): the toast's name, e.g. the Quick Vibe row's
  // "Made me smile"; the circles leave it out (Grin / Give / Glow).
  async function logVibe(key, label) {
    if (!userId || quickBusyRef.current) return;
    quickBusyRef.current = true;
    // The circle and arc before this log (for the sweep's start).
    const entriesBefore = momentsToVibeEntries(weekMoments);
    const countsBefore = vibeCounts(entriesBefore, weekStartDay, localDateString(0));
    const fromState = vibeState(key, profile, entriesBefore, countsBefore);
    const fromFraction = vibeFraction(key, profile, entriesBefore, countsBefore);
    const canSweep = momentsState === 'loaded';
    const [{ data, error }, reduceMotion] = await Promise.all([
      insertQuickTickle(userId, key, 'id, tickle_nature'),
      Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.()).then((on) => !!on, () => false),
    ]);
    quickBusyRef.current = false;
    if (!mountedRef.current) return;
    if (error || !data) {
      console.warn('ExploreHome: Quick Tickle failed', error?.code || error?.message);
      showSaveFailed();
      return;
    }
    // Only one toast at a time: this one replaces the others.
    clearNoteToast();
    setGoalToast(null);
    setPlanToast(null);
    setRewardToast(null);
    setQuickToast({ id: data.id, label: label || EXPLORE_VIBE_LABELS[key] });
    pendingSweepRef.current = canSweep && !reduceMotion
      ? { key, fromState, fromFraction, request: momentsRequestRef.current + 1 }
      : null;
    loadWeekMoments();
  }

  // Undo: deletes just that row by id, as Home's Quick Tickle Undo does,
  // and drops back with no sweep.
  async function quickUndo() {
    const toast = quickToast;
    if (!toast) return;
    setQuickToast(null);
    pendingSweepRef.current = null;
    setVibeSweep(null);
    const { error } = await supabase.from('tickle_entries').delete().eq('id', toast.id);
    if (!mountedRef.current) return;
    if (error) {
      showSaveFailed();
    } else {
      AccessibilityInfo.announceForAccessibility('Removed');
      forgetQuickTickle(toast.id);
    }
    loadWeekMoments();
  }

  async function loadSensePlanNow() {
    if (!userId) return;
    setPlanMap(await loadSensePlan(userId));
  }

  // Only one toast at a time: this one replaces the others.
  function showPlanToast(slot) {
    clearNoteToast();
    setGoalToast(null);
    setQuickToast(null);
    setRewardToast(null);
    setPlanToast({ id: `${Date.now()}`, label: RNR_SLOT_LABELS[slot] });
  }

  // The "Nudge" pill's slot pick (components/ExploreSenses.js onPlanIdea):
  // puts the idea on TODAY in that slot as an ordinary placement
  // (addPlacement, the same steps as useRnrDay's add, but keeping the new
  // row so its id is at hand), starter_key = the idea key or
  // 'sense-own-<sense>', earns_tokens false. Already there (same slot,
  // not skipped): adds nothing, same toast. An own idea's id and words go
  // in this phone's map by the new placement id (fire-and-forget).
  // The idea is NOT switched on: it is listed in My quests' Nudges, off,
  // until the person switches it on (or pins it); only then is it on
  // Today's.
  // Returns 'added' | 'duplicate' | 'failed'.
  async function planIdea(idea, slot) {
    const starterKey = senseStarterKey(idea);
    if (!userId || !starterKey || !RNR_SLOTS.includes(slot) || planBusyRef.current) return 'failed';
    planBusyRef.current = true;
    try {
      const planDate = localDateString(0);
      if (isDuplicatePlan({ placements: day.placements, planMap, idea, slot, today: planDate })) {
        showPlanToast(slot);
        return 'duplicate';
      }
      const { data, error } = await addPlacement(userId, { planDate, slot, starterKey });
      if (error || !data) {
        console.warn('ExploreHome: planning an idea failed', error?.code || error?.message);
        showSaveFailed();
        return 'failed';
      }
      day.setPlacements((prev) => [...prev, data]);
      if (idea.own) {
        if (data.id) {
          const entry = { ownId: idea.key, sense: idea.sense, text: idea.text };
          setPlanMap((m) => ({ ...m, [data.id]: entry }));
          rememberSensePlan(userId, { placementId: data.id, ...entry }).catch(() => {});
        } else {
          console.warn('ExploreHome: planned own idea has no placement id; its words are not kept');
        }
      }
      showPlanToast(slot);
      return 'added';
    } finally {
      planBusyRef.current = false;
    }
  }

  // Ticking a planned idea: today's, not done yet -> Try it
  // (app/quick-quest.js), which saves the quest (the one thing that
  // counts) and then marks it done. Done: locked. Another day: nothing.
  function senseTick(p) {
    if (p.status !== 'planned' || p.plan_date !== localDateString(0)) return;
    router.push({
      pathname: '/quick-quest',
      params: { senseIdea: senseIdeaParamFor(p, planMap), sensePlacement: p.id },
    });
  }

  // Reads today's Notes. An answer older than the latest request is
  // dropped; it is kept with the date it was read for, so a late answer
  // for another day never shows today. A failed read: no Notes, no error.
  async function loadTodayNotes() {
    if (!userId) return;
    const date = localDateString(0);
    const request = ++notesRequestRef.current;
    const { notes, error } = await fetchDayNotes(userId, date);
    if (request !== notesRequestRef.current) return;
    setDayNotes({ date, notes: error || !Array.isArray(notes) ? [] : notes });
  }

  // The round tick on a Note: setNoteDone only (no Vibe, Quick Note,
  // toast, Undo or token). On success the row updates (a done Note moves
  // to the end); on failure it stays as it was.
  async function noteTick(note) {
    if (!note?.id || noteBusyRef.current.has(note.id)) return;
    noteBusyRef.current.add(note.id);
    const done = !note.done_at;
    const { error } = await setNoteDone(note.id, done);
    noteBusyRef.current.delete(note.id);
    if (error) return;
    const doneAt = done ? new Date().toISOString() : null;
    setDayNotes((cur) => (cur
      ? { ...cur, notes: cur.notes.map((n) => (n.id === note.id ? { ...n, done_at: doneAt } : n)) }
      : cur));
  }

  // --- Pins ---------------------------------------------------------------
  async function loadPinsNow() {
    if (!userId) return;
    const next = await loadPins(userId, localDateString(0));
    if (mountedRef.current) setPins(next);
  }

  // The own sense ideas (never throws; a failed read gives none, so a
  // pinned own idea just shows no card).
  async function loadOwnIdeasNow() {
    if (!userId) return;
    const list = await loadOwnIdeas(userId);
    if (mountedRef.current) setOwnIdeas(Array.isArray(list) ? list : []);
  }

  // Slice 2: a pinned Note's "Read": marks it read for today on this phone
  // only, once a day. It counts toward nothing (no moment, ring, circle,
  // calendar, chip, token, placement or server write).
  function handleNoteRead(pin) {
    if (!userId || !pin?.id || pinsRef.current === null) return;
    const todayNow = localDateString(0);
    if (noteReadToday(pinsRef.current, pin.id, todayNow)) return;
    const next = tickNote(pinsRef.current, pin.id, todayNow);
    setPins(next);
    savePins(userId, next);
  }

  // The user's own tiles (lib/rnrs.js, not archived). A failed read keeps
  // what was there, so no pin is dropped because of it.
  async function loadMyTilesNow() {
    if (!userId) return;
    try {
      const { data, error } = await fetchMyTiles(userId);
      if (!error && Array.isArray(data) && mountedRef.current) setMyTiles(data);
    } catch {
      // Keep what was there.
    }
  }

  // "Unpin": only this phone's list changes; nothing on the server.
  function handleUnpin(pinId) {
    if (!userId || pinsRef.current === null) return;
    const next = unpinItem(pinsRef.current, pinId);
    setPins(next);
    savePins(userId, next);
  }

  // Slice 3 (Pinned N&N's): a Quests switch, for TODAY only.
  //   On: today gets an ordinary copy in the pin's part of the day (else
  //     the part of the day it is now): a placement for a nudge or sense
  //     idea (a nudge earns only when tokens are on and the pin earns; an
  //     own idea goes in this phone's plan map, as planIdea does), or a
  //     Note with the pin's words. It then shows on Today's and on Nudges &
  //     Notes like anything planned, and drops off at midnight if unused.
  //   Off: today's copies are removed, unless one is done (locked on).
  async function handleShelfToggle(item) {
    const pin = item?.pin;
    if (!userId || !pin?.id || item.locked || pinBusyRef.current.has(pin.id)) return;
    pinBusyRef.current.add(pin.id);
    try {
      const todayNow = localDateString(0);
      if (item.on) {
        for (const c of item.copies) {
          if (c.done) continue;
          const { error } = c.note ? await deleteNote(c.note.id) : await removePlacement(c.placement.id);
          if (error) {
            showSaveFailed();
            break;
          }
          if (c.placement) day.setPlacements((prev) => prev.filter((p) => p.id !== c.placement.id));
        }
        if (pin.kind === 'note') loadTodayNotes();
        return;
      }
      const slot = pin.slot || slotForNow(new Date());
      if (pin.kind === 'note') {
        const res = await addNote({ userId, planDate: todayNow, slot, text: pin.text });
        if (!res?.ok) showSaveFailed();
        loadTodayNotes();
        return;
      }
      const ownId = ownIdOfPin(pin.id);
      let target;
      let entry = null;
      if (ownId) {
        const idea = (ownIdeas || []).find((o) => o && o.id === ownId);
        if (!idea) return;
        target = { starterKey: `sense-own-${idea.sense}`, tileId: null };
        entry = { ownId, sense: idea.sense, text: idea.text };
      } else {
        target = placementTargetFor(pin);
      }
      const earnsTokens = pin.kind === 'nudge' && tokensOn && pin.earns === true;
      const { data, error } = await addPlacement(userId, { planDate: todayNow, slot, ...target, earnsTokens });
      if (error || !data) {
        console.warn('ExploreHome: switching a pin on failed', error?.code || error?.message);
        showSaveFailed();
        return;
      }
      day.setPlacements((prev) => [...prev, data]);
      if (entry && data.id) {
        setPlanMap((m) => ({ ...m, [data.id]: entry }));
        rememberSensePlan(userId, { placementId: data.id, ...entry }).catch(() => {});
      }
    } finally {
      pinBusyRef.current.delete(pin.id);
    }
  }

  // A pinned card's "Done" / "Again". Today is read at the tap. Today's
  // open placement for this pin is used when there is one; otherwise a new
  // one is added for today in the slot for the time of day (a nudge earns
  // only when tokens are on and the pin was set to earn; a sense idea
  // never). Then the existing steps: a nudge opens the Vibe pop-up
  // (lib/useRnrDay.js requestDone, unchanged); a sense idea opens Try it
  // with sensePlacement, as the planned idea's tick does. Not planIdea /
  // isDuplicatePlan: a done sense idea must not block the next use.
  async function runPin(pin) {
    if (!userId || !pin?.id || pinBusyRef.current.has(pin.id)) return;
    pinBusyRef.current.add(pin.id);
    try {
      const todayNow = localDateString(0);
      // Slice 2: an own sense idea (see runOwnPin).
      if (ownIdOfPin(pin.id)) {
        await runOwnPin(pin, todayNow);
        return;
      }
      let row = findOpenPlacement(day.placements, todayNow, pin.id);
      if (!row) {
        const { starterKey, tileId } = placementTargetFor(pin);
        const earnsTokens = pin.kind === 'nudge' && tokensOn && pin.earns === true;
        const { data, error } = await addPlacement(userId, {
          planDate: todayNow, slot: slotForNow(new Date()), starterKey, tileId, earnsTokens,
        });
        if (error || !data) {
          console.warn('ExploreHome: using a pin failed', error?.code || error?.message);
          showSaveFailed();
          return;
        }
        day.setPlacements((prev) => [...prev, data]);
        row = data;
      }
      if (pin.kind === 'sense') {
        router.push({
          pathname: '/quick-quest',
          params: { senseIdea: senseIdeaParamFor(row, planMap), sensePlacement: row.id },
        });
        return;
      }
      await day.requestDone(row);
      loadWeekMoments();
      loadRewardsNow();
    } finally {
      pinBusyRef.current.delete(pin.id);
    }
  }

  // Slice 2: a pinned own sense idea. Today's open placement for THIS own
  // idea (plan map) is used when there is one; otherwise a new one is added
  // the way the Nudge pill's planIdea does it: starter_key
  // 'sense-own-<sense>', earns_tokens false, and the own idea's id and
  // words in this phone's plan map by the new placement id. Then Try it
  // with sensePlacement. Called inside runPin's busy guard.
  async function runOwnPin(pin, todayNow) {
    const ownId = ownIdOfPin(pin.id);
    const idea = (ownIdeas || []).find((o) => o && o.id === ownId);
    if (!idea) return;
    let row = findOpenOwnPlacement(day.placements, todayNow, ownId, planMap);
    if (!row) {
      const { data, error } = await addPlacement(userId, {
        planDate: todayNow, slot: slotForNow(new Date()), starterKey: `sense-own-${idea.sense}`, tileId: null, earnsTokens: false,
      });
      if (error || !data) {
        console.warn('ExploreHome: using a pin failed', error?.code || error?.message);
        showSaveFailed();
        return;
      }
      day.setPlacements((prev) => [...prev, data]);
      if (data.id) {
        const entry = { ownId, sense: idea.sense, text: idea.text };
        setPlanMap((m) => ({ ...m, [data.id]: entry }));
        rememberSensePlan(userId, { placementId: data.id, ...entry }).catch(() => {});
      }
      row = data;
    }
    router.push({ pathname: '/quick-quest', params: { senseIdea: ownId, sensePlacement: row.id } });
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        refreshProfile(), loadEntries(), reloadDay(), loadTrackers(), loadPicksNow(), loadGoals(), loadGoalLogs(),
        loadWeekMoments(), loadTodayNotes(), loadSensePlanNow(), loadRewardsNow(), loadPinsNow(), loadMyTilesNow(),
        loadOwnIdeasNow(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  // A Vibe picked for a goal step: log it, then the toast (Undo / Tickle
  // it). Closing the pop-up logs nothing. No token.
  async function handleGoalVibe(nature) {
    const goal = goalVibeFor;
    if (!goal || goalSaving || !userId) return;
    setGoalSaving(true);
    setGoalVibeFor(null);
    const { data, error } = await insertGoalStep(userId, goal.id, nature);
    setGoalSaving(false);
    if (error || !data) {
      console.warn('ExploreHome: goal step failed', error);
      showSaveFailed();
      return;
    }
    clearNoteToast();
    setPlanToast(null);
    setQuickToast(null);
    setRewardToast(null);
    setGoalToast({ id: data.id, label: EXPLORE_VIBE_LABELS[nature] });
    loadEntries();
    loadWeekMoments();
    loadRewardsNow();
  }

  async function handleGoalUndo() {
    const toast = goalToast;
    if (!toast) return;
    setGoalToast(null);
    const { error } = await deleteGoalStep(toast.id);
    if (error) {
      showSaveFailed();
    } else {
      AccessibilityInfo.announceForAccessibility('Removed');
    }
    loadEntries();
    loadWeekMoments();
    loadRewardsNow();
  }

  // The nudge actions (lib/useRnrDay.js), each followed by a moments
  // reload once its writes are done, so the ring moves with them.
  // Un-ticking a done nudge also removes its Quick Note while that is
  // still the untouched one the tick made (lib/exploreNudgeUntick.js; the
  // same delete as the toast's Undo). A changed note is kept; a failure
  // keeps it too, quietly (the un-tick still stands).
  async function nudgeTick(p, done) {
    // A planned "Tickle your senses" idea: Try it, never the Vibe pop-up.
    if (isSensePlacement(p)) {
      senseTick(p);
      return;
    }
    if (done) {
      await day.setStatus(p, 'planned');
      const { deleted, error } = await removeUntouchedQuickNote(userId, p.id);
      if (error) console.warn('ExploreHome: Quick Note removal failed', error?.code || error?.message);
      if (deleted.length && day.noteToast?.placementId === p.id) day.clearNoteToast();
    } else {
      await day.requestDone(p);
    }
    loadWeekMoments();
    // A done nudge can earn a token: the rewards and balance follow.
    loadRewardsNow();
  }
  async function nudgePickVibe(nature) {
    await day.pickVibe(nature);
    loadWeekMoments();
    loadRewardsNow();
  }
  async function nudgeJustMarkDone() {
    await day.justMarkDone();
    loadWeekMoments();
    loadRewardsNow();
  }
  // The Quick Note toast's Undo: the existing undoNote, then the same
  // guarded removal by placement id as the card's tick, so the note is
  // gone however the delete went (lib/exploreNudgeUntick.js
  // exploreUndoNote).
  async function nudgeUndo() {
    const shown = day.noteToast;
    const lastNote = lastNoteRef.current;
    lastNoteRef.current = null;
    const { error } = await exploreUndoNote(day, userId, shown, lastNote);
    if (error) console.warn('ExploreHome: Quick Note undo clean-up failed', error?.code || error?.message);
    loadWeekMoments();
    loadRewardsNow();
  }

  // --- Vibes ------------------------------------------------------------
  // From this week's moments that have a Vibe (not Tickles), through the
  // unchanged lib/vibeProgress.js counting.
  const vibeEntries = momentsToVibeEntries(weekMoments);
  const counts = vibeCounts(vibeEntries, profile?.week_start_day ?? DEFAULT_WEEK_START_DAY, today);
  const ringVibes = VIBE_KEYS.map((key) => ({
    key, color: VIBE_COLOURS[key], fraction: vibeFraction(key, profile, vibeEntries, counts),
    // A Vibe with no target (daily and weekly both Off) still shows what was
    // logged: its whole arc once it has a moment this week, else the track.
    // noTarget keeps it out of the ring's "targets reached" label. Its
    // circle stays empty (vibeState: nothing to reach).
    ...(profile && hasNoTarget(key, profile) ? { fraction: counts.week[key] > 0 ? 1 : 0, noTarget: true } : {}),
    // Tap to log: the arc sweeps up with its circle (a rise only).
    ...(vibeSweep?.key === key ? { sweep: { id: vibeSweep.id, from: vibeSweep.fromFraction } } : {}),
  }));
  // TEMP Explore Pssst! steps: the fourth circle shows 0 to 3, the moments
  // tagged Pssst! saved today (the same `today` as the Vibe circles, so it
  // resets at local midnight with them). Fixed target 3. pssstN is the
  // uncapped count (spoken); the level (colour, tint) stays at 3 above it.
  const pssstN = pssstToday(weekMoments, today);
  const pssst = pssstLevel(weekMoments, today);
  // Sense arcs: the senses with a Try it TODAY (lib/exploreSenses.js
  // sensesTriedOn on this week's moments, the same `today`), so they reset
  // at midnight; all unlit until the moments have loaded. The focus
  // reload (loadWeekMoments) brings in a Try it saved just now.
  const ringSenses = Object.fromEntries(
    [...(momentsState === 'loaded' ? sensesTriedOn(weekMoments, today) : [])].map((s) => [s, true]),
  );
  // The same counts for the list's Vibes block (Today / This week).
  const varietyVibes = VIBE_KEYS.map((key) => ({
    key, label: EXPLORE_VIBE_LABELS[key], today: counts.today[key], week: counts.week[key],
  }));
  const circleItems = [
    ...VIBE_KEYS.map((key) => ({
      key,
      label: EXPLORE_VIBE_LABELS[key],
      color: VIBE_COLOURS[key],
      icon: VIBE_ICONS[key],
      state: vibeState(key, profile, vibeEntries, counts),
      // No tap to log and no "+" (removed 2026-12-05): the Quick Vibe row
      // under "Quick Tickle" does that now. A log there still sweeps this
      // circle up (fill).
      ...(vibeSweep?.key === key ? { fill: { id: vibeSweep.id, from: vibeSweep.fromState } } : {}),
    })),
    {
      key: 'wildcard',
      label: 'Pssst!',
      color: EXPLORE_PSSST_STEP_COLOURS[pssst],
      icon: 'pssst',
      state: 'empty',
      // A tick at the target (3 or more), the digit below it.
      ...(pssst === 3 ? { centreTick: true } : { centreText: String(pssst) }),
      tint: EXPLORE_PSSST_STEP_TINTS[pssst],
      centreColour: PSSST_NUMBER,
      a11yLabel: pssstN < 3 ? `Pssst!: ${pssstN} of 3 today` : `Pssst!: ${pssstN} today, target reached`,
    },
  ];

  // --- Quick Note (Done on a nudge), as in components/RnrsPopup.js -------
  const notePlacement = day.vibeFor?.placement;
  const noteTokenPill = tokensOn && !!notePlacement?.earns_tokens && !day.vibeFor?.alreadyEarned;
  const noteToastMessage = day.noteToast && tokensOn && day.noteToast.earned
    ? `Logged to ${day.noteToast.label}. +1 token`
    : undefined;

  // --- Today's list -----------------------------------------------------
  // lib/exploreHome.js buildTodayList: with no picks stored, slice 1's
  // default (placed nudges, then trackers); with picks, the picked nudges,
  // goal steps and trackers. No limit on how many.
  const loadedTrackers = trackersState === 'loaded' ? trackers : [];
  const loadedGoals = goalsState === 'loaded' ? goals : [];
  const { weekCounts: goalWeekCounts, doneToday: goalsDoneToday } = goalActivity(entries, goalLogs, weekStartDay, today);
  // Own sense ideas are picked per idea through the plan map; an entry whose
  // own idea has been removed (once the own ideas are read) is left out, so
  // that idea has no My quests row and never shows on Today's.
  const livePlanMap = Array.isArray(ownIdeas)
    ? Object.fromEntries(Object.entries(planMap).filter(([, e]) => ownIdeas.some((o) => o && o.id === e?.ownId)))
    : planMap;
  const defaultToday = buildTodayList({
    placements: day.placements, trackers: loadedTrackers, goals: loadedGoals, picks: null, planMap: livePlanMap,
  });
  const { emptyByChoice } = buildTodayList({
    placements: day.placements, trackers: loadedTrackers, goals: loadedGoals, picks: picks || null, planMap: livePlanMap,
  });
  // The same items by type, for the Nudges / Goals / Trackers chips
  // (lib/exploreHome.js buildTodayGroups, same rules as above). Inside
  // each group, done-today items go to the bottom (orderTodayGroups, by
  // the same done flag each card shows). todayItems (the groups joined)
  // is My quests' "on today" count.
  const isTodayItemDone = (item) => todayItemDone(item, { goalsDoneToday, trackerValues });
  // Slice 3 (Pinned N&N's): pins are no longer cards on Today's. Every
  // nudge and Note planned for today shows as an ordinary card; a pin
  // shows on Today's only through what its Quests switch put on today
  // (an ordinary placement or Note). pinnedItems stays [] here.
  const pinnedItems = [];
  const todayGroups = orderTodayGroups(buildTodayGroups({
    placements: day.placements, trackers: loadedTrackers, goals: loadedGoals, picks: picks || null, planMap: livePlanMap,
  }), isTodayItemDone);
  const todayItems = joinTodayGroups(todayGroups);
  // Today's Notes (only the ones read for `today`), shown under the
  // Nudges & Notes chip with the Nudges. Not in chipCounts.
  const todayNotes = dayNotes && dayNotes.date === today ? dayNotes.notes : [];
  const noteItems = buildTodayNotes({ notes: todayNotes, picks: picks || null, today });
  // Quests' "Pinned N&N's" rows (lib/explorePins.js buildShelfItems).
  const shelfItems = pins
    ? buildShelfItems(pins, { placements: day.placements, notes: todayNotes, myTiles, ownIdeas, planMap, today })
    : null;
  // Today's switched-on Rewards (after the Notes, same chip), only while
  // tokens are on and the list has loaded. Not in chipCounts.
  const rewardItems = buildTodayRewards(picks || null, rewardsData.items || [], rewardsData.balance, tokensOn);
  const chipCounts = {
    nudges: todayGroups.nudges.length,
    goals: todayGroups.goals.length,
    trackers: todayGroups.trackers.length,
  };
  const todayLoading = picks === undefined
    || (day.loading && day.placements.length === 0) || trackersState === 'loading' || goalsState === 'loading';
  const todayError = day.loadError || trackersState === 'error' || goalsState === 'error';

  function renderGoal(item) {
    const g = item.goal;
    const done = goalsDoneToday.has(g.id);
    const detail = `Weekly target ${g.weekly_target} · ${goalWeekCounts.get(g.id) || 0} so far`;
    return (
      <View
        key={item.id}
        style={styles.card}
        accessible={done}
        accessibilityLabel={done ? `${g.label}, done today` : undefined}
      >
        <CardTop
          icon="flag-outline"
          kind="Your goal step"
          title={g.label}
          detail={detail}
          tick={(
            <Tick
              done={done}
              onPress={done ? undefined : () => {
                setGoalToast(null);
                setGoalVibeFor(g);
              }}
              a11yLabel={`Log a step for ${g.label}`}
            />
          )}
        />
      </View>
    );
  }

  // A planned "Tickle your senses" idea: its words and sense (its slot is
  // the divider above it). The tick opens Try it; once done it is only a
  // mark (locked).
  function renderSenseNudge(item) {
    const p = item.placement;
    const done = p.status === 'done';
    const title = senseLabelFor(p, planMap);
    const senseName = senseNameOfPlacement(p);
    const detail = senseName || undefined;
    return (
      <View
        key={item.id}
        style={styles.card}
        accessible={done}
        accessibilityLabel={done ? `${title}, done today` : undefined}
      >
        <CardTop
          icon="checkmark-circle-outline"
          kind="Tickle your senses"
          title={title}
          detail={detail}
          tick={(
            <Tick
              done={done}
              onPress={done ? undefined : () => nudgeTick(p, done)}
              a11yLabel={`Try it: ${title}`}
            />
          )}
        />
      </View>
    );
  }

  function renderNudge(item) {
    const p = item.placement;
    if (isSensePlacement(p)) return renderSenseNudge(item);
    const done = p.status === 'done';
    const label = p.label || '';
    return (
      <View key={item.id} style={styles.card}>
        <CardTop
          icon="checkmark-circle-outline"
          kind="Your nudge"
          title={label}
          tick={(
            <Tick
              done={done}
              onPress={() => nudgeTick(p, done)}
              a11yLabel={done ? `Done: ${label}. Tap to undo` : `Done: ${label}`}
            />
          )}
        />
      </View>
    );
  }

  function renderTracker(item) {
    const t = item.tracker;
    const value = trackerValues.get(t.id) ?? null;
    const rated = value != null;
    return (
      <View key={item.id} style={styles.card}>
        <CardTop
          icon="analytics-outline"
          kind="Your tracker"
          title={t.name}
          detail={rated ? ratingLabel(t, value) : 'Not rated yet'}
          tick={<Tick done={rated} />}
        />
        <View style={styles.trackerControl}>
          <TrackerControl tracker={t} value={value} onChange={(v) => rate(t, v)} color={CONTROL} compact />
        </View>
      </View>
    );
  }

  // A Note: words and slot (left out under a slot divider), the same round
  // tick as a nudge.
  function renderNote(item) {
    const n = item.note;
    const done = !!n.done_at;
    const words = n.note_text || '';
    return (
      <View key={item.id} style={[styles.card, styles.noteCard]}>
        <CardTop
          icon="document-text-outline"
          kind="Your Note"
          title={words}
          detail={item.underSlot ? null : RNR_SLOT_LABELS[n.slot]}
          tick={(
            <Tick
              done={done}
              onPress={() => noteTick(n)}
              a11yLabel={done ? `Mark Note not done: ${words}` : `Mark Note done: ${words}`}
            />
          )}
        />
      </View>
    );
  }

  // A Reward: its icon, name and cost, and a "Use it" pill (R&R pill:
  // 30dp, 7dp slop above and below, radius 15). Out of reach: the pill is
  // off and the detail says how many more tokens. Every pill waits while
  // a use is on its way.
  function renderReward(item) {
    const r = item.reward;
    const costText = rewardCostText(r.cost);
    const detail = item.affordable ? costText : rewardShortText(item.short);
    const disabled = !item.affordable || !!rewardsData.using;
    return (
      <View key={item.id} style={styles.card}>
        <CardTop
          icon={r.icon || 'gift-outline'}
          kind="Reward"
          title={r.label}
          detail={detail}
          tick={(
            <View style={styles.useWrap}>
              <TouchableOpacity
                style={[styles.usePill, disabled && styles.usePillDisabled]}
                hitSlop={PILL_HIT_SLOP}
                onPress={disabled ? undefined : () => confirmUseReward(item)}
                activeOpacity={disabled ? 1 : 0.7}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                accessibilityLabel={item.affordable ? `Use ${r.label}, ${costText}` : `Use ${r.label}, ${costText}, ${detail}`}
              >
                <Text style={styles.usePillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>Use it</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    );
  }

  // A pinned nudge or sense idea: its words, "Any time" (and "<n> today"
  // once used), a small filled tick once used today, and a "Done" pill
  // that reads "Again" after the first use (R&R pill: 30dp, 7dp slop
  // above and below, radius 15).
  function renderPinned(item) {
    const { pin, label, uses, detail } = item;
    const again = uses > 0;
    return (
      <View key={item.id} style={styles.card}>
        <CardTop
          icon="pin-outline"
          kind={pin.kind === 'sense' ? 'Pinned · Tickle your senses' : 'Pinned nudge'}
          title={label}
          detail={detail}
          tick={(
            <View style={styles.pinUseRow}>
              {again && (
                <View style={styles.pinDoneMark} accessible={false} importantForAccessibility="no-hide-descendants">
                  <Ionicons name="checkmark" size={12} color={C.card} />
                </View>
              )}
              <View style={styles.useWrap}>
                <TouchableOpacity
                  style={styles.usePill}
                  hitSlop={PILL_HIT_SLOP}
                  onPress={() => runPin(pin)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={again ? `Use ${label} again` : `Use ${label}`}
                >
                  <Text style={styles.usePillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                    {again ? 'Again' : 'Done'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      </View>
    );
  }

  // Slice 2: a pinned Note, in the Note card's dotted style: its copied
  // words and a "Read" pill (R&R pill) that marks it read for today, once a
  // day; then it reads "Read today" and does nothing. Counts toward nothing.
  function renderPinnedNote(item) {
    const { pin, label, read } = item;
    return (
      <View key={item.id} style={[styles.card, styles.noteCard]}>
        <CardTop
          icon="pin-outline"
          kind="Pinned Note"
          title={label}
          tick={(
            <View style={styles.useWrap}>
              <TouchableOpacity
                style={[styles.usePill, read && styles.usePillDisabled]}
                hitSlop={PILL_HIT_SLOP}
                onPress={read ? undefined : () => handleNoteRead(pin)}
                activeOpacity={read ? 1 : 0.7}
                accessibilityRole="button"
                accessibilityState={{ disabled: !!read }}
                accessibilityLabel={read ? `Read today: ${label}` : `Mark as read today: ${label}`}
              >
                <Text style={styles.usePillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                  {read ? 'Read today' : 'Read'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    );
  }

  function renderItem(item) {
    if (item.type === 'divider') return <TodayDivider key={item.id} label={item.label} pinned={item.pinned} />;
    if (item.type === 'pin' && item.pin.kind === 'note') return renderPinnedNote(item);
    if (item.type === 'pin') return renderPinned(item);
    if (item.type === 'reward') return renderReward(item);
    if (item.type === 'note') return renderNote(item);
    if (item.type === 'nudge') return renderNudge(item);
    if (item.type === 'goal') return renderGoal(item);
    return renderTracker(item);
  }

  // One type chip (Nudges / Goals / Trackers): all of that type, same cards.
  function renderTodayGroup(items) {
    if (items.length === 0) {
      if (todayLoading) return <ActivityIndicator color={C.rust} style={styles.loader} />;
      if (todayError) {
        return <Text style={styles.quiet}>Couldn't load today's things right now. Pull down to try again.</Text>;
      }
      // Nudges & Notes (slice 3): everything planned for today shows, so
      // the way in is Nudges & Notes (or a pinned one switched on in My
      // quests). Other chips: nothing picked at all in My quests gets the
      // old All view's words, otherwise this chip's own line.
      const nudgesChip = shownChip === 'nudges';
      return (
        <View style={styles.chipEmpty}>
          <Text style={styles.quiet}>
            {nudgesChip
              ? 'Nothing planned for today. Plan one in Nudges & Notes, or switch one on in Quests.'
              : emptyByChoice
                ? 'Nothing picked for Today. Choose what shows in Quests.'
                : 'Nothing here for today. Choose what shows in Quests.'}
          </Text>
          <TouchableOpacity
            style={styles.chipEmptyLink}
            onPress={() => (nudgesChip ? router.navigate('/rnrs') : setTab('quests'))}
            activeOpacity={0.7}
            accessibilityRole="link"
            accessibilityLabel={nudgesChip ? 'Open Nudges & Notes' : 'Open Quests'}
          >
            <Text style={styles.targetLinkText} maxFontSizeMultiplier={1.3}>
              {nudgesChip ? 'Open Nudges & Notes' : 'Open Quests'}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.list}>
        {items.map(renderItem)}
        {todayError && (
          <Text style={styles.quiet}>Some of today's things couldn't load. Pull down to try again.</Text>
        )}
      </View>
    );
  }

  function renderTodayTab() {
    // Nudges & Notes: every pinned card (ticked ones last), then Morning,
    // Afternoon, Evening (each slot's Notes, then its nudges, not ticked),
    // then Done (ticked Notes and nudges, same order), then the switched-on
    // Rewards. A divider sits above each non-empty section; none for an
    // empty one or the Rewards.
    if (shownChip === 'nudges') {
      const sections = [];
      const sorted = todayNudgesNotesSections({ pinned: pinnedItems, nudges: todayGroups.nudges, notes: noteItems }, isTodayItemDone);
      for (const s of sorted) {
        if (s.key === 'pinned') sections.push({ type: 'divider', id: 'divider-pinned', label: 'Pinned', pinned: true });
        else if (s.key === 'done') sections.push({ type: 'divider', id: 'divider-done', label: 'Done' });
        else if (s.key) sections.push({ type: 'divider', id: `divider-${s.key}`, label: RNR_SLOT_LABELS[s.key] });
        // Under a Morning / Afternoon / Evening divider a Note leaves out its
        // slot word (the divider says it); in Done it keeps it.
        const underSlot = !!RNR_SLOT_LABELS[s.key];
        sections.push(...(underSlot ? s.items.map((it) => (it.type === 'note' ? { ...it, underSlot: true } : it)) : s.items));
      }
      return renderTodayGroup([...sections, ...rewardItems]);
    }
    return renderTodayGroup(todayGroups[shownChip]);
  }

  return (
    <WallpaperBackground>
      <ScrollView
        style={styles.container}
        ref={scrollRef}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[C.rust]} tintColor={C.rust} />
        }
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: CONTENT_BOTTOM_EXTRA + tabBarHeight },
        ]}
      >
        <View style={styles.contentInner}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>DayTickles</Text>
            <CornerNav style={styles.cornerNavInline} />
          </View>

          {/* The E&E Home tour (components/HintCard.js, lib/hints.js
              TOURS['home-explore']): steps 1-3 above the ring and circles,
              step 4 above the Quick Tickle row. Only the current step shows. */}
          {TOURS['home-explore'].steps.slice(0, 3).map((key) => (
            <HintCard
              key={key}
              hintKey={key}
              tourKey="home-explore"
              userId={userId}
              mode="explore"
              pointer="down"
              pointerX={key === 'home-e-pssst' ? lastCircleCentre(circlesBox, circleItems.length) : ringCentre(ringBox)}
              style={styles.homeHint}
            />
          ))}
          <View style={styles.topArea}>
            <View style={styles.ringColumn} onLayout={(e) => setRingBox(layoutBox(e))}>
              <ExploreRing
                vibes={ringVibes}
                senses={ringSenses}
                variety={varietyNow}
                pulse={varietyPulse}
                joined={varietyJoined}
                onCentrePress={() => setVarietyOpen(true)}
                centreLabel={varietyCentreLabel(varietyNow)}
              />
            </View>
            <View style={styles.circles} onLayout={(e) => setCirclesBox(layoutBox(e))}>
              <VibeProgressCircles items={circleItems} />
            </View>
          </View>

          {entriesError && (
            <Text style={styles.quiet}>Couldn't load your Tickles — please try again later.</Text>
          )}
          {/* The ring and circles' moments never loaded (a later failure
              keeps the last good ones, with no line). */}
          {momentsState === 'error' && (
            <Text style={styles.quiet}>Couldn't load your moments — please try again later.</Text>
          )}

          <View style={styles.tabRow}>
            <TabBar tab={tab} onChange={setTab} />
            {/* The dice: a Quick Quest. */}
            <TouchableOpacity
              style={styles.dice}
              onPress={() => router.push('/quick-quest')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Quick Quest: a small thing to try"
            >
              {/* R&R's 30dp round dice as a flat outline circle, in a
                  44 x 44 touch area. */}
              <View style={styles.diceCircle}>
                <Ionicons name="dice-outline" size={16} color={CONTROL} />
              </View>
            </TouchableOpacity>
          </View>

          {tab === 'today' && (
            <>
              {/* "Quick Tickle" (was "Tickle your day"): the same heading look as Quests' "Tickle your Zest" and Sense's "Tickle your senses". */}
              <Text style={styles.todayHeading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Quick Tickle</Text>
              <HintCard
                hintKey="home-e-quick-tickle"
                tourKey="home-explore"
                userId={userId}
                mode="explore"
                pointer="down"
                style={styles.quickVibeHint}
              />
              {/* Quick Vibe row: three permanent buttons, one tap logs a Quick
                  Tickle with that Vibe (logVibe; the circles no longer log).
                  Above the chips, so on every chip; not in the chip counts. */}
              <View style={styles.quickVibeRow}>
                {NATURE_ORDER.map((key) => (
                  <TouchableOpacity
                    key={key}
                    style={styles.quickVibePill}
                    onPress={() => logVibe(key, NATURE_LABELS[key])}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`Log ${NATURE_LABELS[key]}. A quick Tickle, no writing.`}
                  >
                    <View style={[styles.quickVibeDot, { backgroundColor: VIBE_COLOURS[key] }]}>
                      <NatureIcon nature={key} size={15} color="#FFFFFF" />
                    </View>
                    <Text
                      style={[styles.quickVibeText, { color: VIBE_COLOURS[key] }]}
                      numberOfLines={2}
                      maxFontSizeMultiplier={1.3}
                    >
                      {NATURE_LABELS[key]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {/* One-time hint for Today's list (a later visit than the tour). */}
              <HintCard hintKey="todays-list" userId={userId} mode="explore" pointerAlign="left" style={styles.todaysHint} />
              <ExploreTodayChips selected={shownChip} onSelect={setTodayChip} counts={chipCounts} />
            </>
          )}

          {tab === 'today' && renderTodayTab()}
          {tab === 'quests' && (
            <ExploreMyQuests
              trackers={trackers}
              trackersState={trackersState}
              goals={loadedGoals}
              goalsState={goalsState}
              weekCounts={goalWeekCounts}
              picks={picks || null}
              defaultItems={defaultToday.items}
              onChangePicks={changePicks}
              rewardsOn={tokensOn}
              rewards={rewardsData.items}
              balance={rewardsData.balance}
              shelf={shelfItems}
              onToggleShelf={handleShelfToggle}
              onUnpin={handleUnpin}
            />
          )}
          {tab === 'explore' && <ExploreSenses userId={userId} scrollRef={scrollRef} onPlanIdea={planIdea} />}
        </View>
      </ScrollView>

      {/* Explore toasts: the message and Undo only (no Tickle it). */}
      <QuickTickleToast
        toast={day.noteToast}
        message={noteToastMessage}
        onUndo={nudgeUndo}
        onTimeout={day.clearNoteToast}
        style={[styles.noteToast, { bottom: tabBarHeight + 12 }]}
      />

      <QuickTicklePopover
        visible={!!day.vibeFor}
        anchor={day.vibeFor?.anchor || null}
        onPick={nudgePickVibe}
        onClose={day.closeVibe}
        saving={day.noteSaving}
        title={notePlacement?.label || ''}
        helper="Done. Pick a Vibe to keep it. No writing needed."
        closeLabel="Close"
        tokenPill={noteTokenPill}
        extraRow={{ label: 'Just mark done', onPress: nudgeJustMarkDone }}
        vibeLabels={EXPLORE_VIBE_LABELS}
        vibeColours={VIBE_COLOURS}
      />

      {/* Goal step: pick a Vibe to log it. No token pill, no extra row. */}
      <QuickTickleToast
        toast={goalToast}
        onUndo={handleGoalUndo}
        onTimeout={() => setGoalToast(null)}
        style={[styles.noteToast, { bottom: tabBarHeight + 12 }]}
      />
      {/* A sense idea planned with "Nudge": the message only (no Undo, no
          Tickle it), flat. */}
      <QuickTickleToast
        toast={planToast}
        message={planToast ? `Added to ${planToast.label} today.` : undefined}
        onTimeout={() => setPlanToast(null)}
        style={[styles.noteToast, styles.planToast, { bottom: tabBarHeight + 12 }]}
      />
      {/* A Vibe circle tapped: "Logged to Grin" with Undo, no Tickle it,
          flat. */}
      <QuickTickleToast
        toast={quickToast}
        onUndo={quickUndo}
        onTimeout={() => setQuickToast(null)}
        style={[styles.noteToast, styles.quickLogToast, { bottom: tabBarHeight + 12 }]}
      />
      {/* A Reward used: "Used <name>" (or "Not enough tokens right now."),
          no Undo (there is no refund), no Tickle it, flat. */}
      <QuickTickleToast
        toast={rewardToast}
        message={rewardToast ? rewardToast.message : undefined}
        onTimeout={() => setRewardToast(null)}
        style={[styles.noteToast, styles.planToast, { bottom: tabBarHeight + 12 }]}
      />

      <QuickTicklePopover
        visible={!!goalVibeFor}
        anchor={null}
        onPick={handleGoalVibe}
        onClose={() => setGoalVibeFor(null)}
        saving={goalSaving}
        title={goalVibeFor?.label || ''}
        helper="Pick a Vibe to log this step. No writing needed."
        closeLabel="Close"
        vibeLabels={EXPLORE_VIBE_LABELS}
        vibeColours={VIBE_COLOURS}
      />

      <ExploreVarietySheet
        visible={varietyOpen}
        lit={varietyNow}
        weekLit={varietyWeek}
        vibes={varietyVibes}
        ready={momentsState === 'loaded'}
        senses={ringSenses}
        onClose={() => setVarietyOpen(false)}
      />
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  // Hint cards: the tour above the top row, its last step under the
  // "Quick Tickle" heading (which pulls the row up by 10), Today's above
  // the chips.
  homeHint: { marginTop: 12 },
  quickVibeHint: { marginTop: 18, marginBottom: -8 },
  todaysHint: { marginTop: 12 },
  container: { flex: 1 },
  content: { padding: SIDE_PADDING, paddingBottom: CONTENT_BOTTOM_EXTRA, alignItems: 'center' },
  contentInner: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  // Same as Home's titleRow / title / cornerNavInline.
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cornerNavInline: { marginBottom: 0 },
  // Home's title, in this mode's text colour.
  title: { fontSize: 20, fontWeight: 'bold', color: TEXT, flexShrink: 1 },

  // Room above and below for the ring's and circles' shadows.
  topArea: { flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingVertical: 4 },
  // The ring (112dp).
  ringColumn: { alignItems: 'center', flexShrink: 0 },
  circles: { flex: 1, marginLeft: 8 },
  targetLinkText: { fontSize: 13, color: CONTROL, textDecorationLine: 'underline' },

  // The tabs' pill fills the row; the dice (44 x 44 touch, 30dp circle)
  // sits at its right end.
  tabRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, marginBottom: 12, gap: 4 },
  // ExploreMyQuests / ExploreSenses heading look: uppercase, 13, bold.
  // The chips row starts with 14dp of touch room above its chips
  // (ExploreTodayChips SLOP_ABOVE); -10 leaves the same 4dp the other two
  // tabs have between their heading and what follows.
  todayHeading: { fontSize: 13, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 12, marginBottom: -10 },
  // Quick Vibe row: the heading's -10 bottom margin + 18 = 8dp above;
  // the chips row's own 14dp touch room below. Each pill 44dp (grows with
  // large text), three to a row, names wrap to two lines.
  quickVibeRow: { flexDirection: 'row', gap: 6, marginTop: 18 },
  quickVibePill: {
    flex: 1, minWidth: 0, minHeight: TAP, borderRadius: TAP / 2, backgroundColor: C.card,
    borderWidth: 1, borderColor: C.border, flexDirection: 'row', alignItems: 'center',
    paddingLeft: 5, paddingRight: 8, paddingVertical: 4, gap: 5,
  },
  quickVibeDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  quickVibeText: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: '700', lineHeight: 14 },
  dice: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  diceCircle: {
    width: PILL_HEIGHT, height: PILL_HEIGHT, borderRadius: PILL_HEIGHT / 2,
    borderWidth: 1, borderColor: CONTROL, alignItems: 'center', justifyContent: 'center',
  },
  // Segmented pill at R&R's pill height: segments 30dp, the visible track
  // 36dp (3dp round them, tabsTrack), the row 44dp so each segment's 7dp
  // hitSlop gives a 44dp tap. Each segment is as wide as its label plus
  // the same padding, and the room left over is shared out evenly
  // (flexGrow, not equal widths), so "My quests" stays on one line beside
  // the dice at 360dp / font 1.3.
  tabs: {
    flex: 1, flexDirection: 'row',
    paddingHorizontal: 3, paddingVertical: 7, gap: 4,
  },
  tabsTrack: {
    position: 'absolute', left: 0, right: 0, top: 4, bottom: 4,
    borderRadius: 18, backgroundColor: TAB_TRACK,
  },
  tab: {
    flexGrow: 1, minHeight: PILL_HEIGHT, borderRadius: PILL_HEIGHT / 2, paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
  },
  tabSelected: { backgroundColor: CONTROL },
  tabText: { fontSize: 14, fontWeight: '700', color: TAB_TEXT, textAlign: 'center' },
  tabTextSelected: { color: TAB_SELECTED_TEXT },

  list: { gap: 10, marginTop: 12 },
  // The list's 10dp gap + 4 = 14dp above a divider; 10 - 2 = 8dp below.
  todayDivider: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: -2, marginHorizontal: 4 },
  todayDividerIcon: { marginRight: 4 },
  todayDividerText: { fontSize: 14, fontWeight: '500', color: TEXT },
  todayDividerLine: { flex: 1, height: 1, backgroundColor: '#E3D6BF', marginLeft: 8 },
  card: {
    backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border,
    paddingVertical: 10, paddingLeft: 12, paddingRight: 4,
  },
  // Today's Notes only (renderNote): square corners and a dotted border,
  // over the shared card (same fill and padding). 2dp in TICK_HINT (the
  // round tick's outline), 3.52:1 on the card, 3.20:1 on the page.
  noteCard: { borderRadius: 0, borderStyle: 'dotted', borderWidth: 2, borderColor: TICK_HINT },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  vibeTile: {
    width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: withAlpha(LIGHTER, 0.22), marginRight: 10, flexShrink: 0,
  },
  cardText: { flex: 1 },
  cardKind: { fontSize: 12, fontWeight: '600', color: CONTROL },
  cardTitle: { fontSize: 15, fontWeight: '700', color: TEXT, marginTop: 1 },
  cardDetail: { fontSize: 13, color: CONTROL, marginTop: 2 },
  tickTarget: { width: TAP + 4, minHeight: TAP + 4, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  tickCircle: {
    width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: CONTROL,
    alignItems: 'center', justifyContent: 'center',
  },
  tickCircleDone: { backgroundColor: CONTROL },
  tickCircleTodo: { borderColor: TICK_HINT },
  // No right padding: the Words pills need the full card width to share one row.
  trackerControl: { marginTop: 8, paddingRight: 0 },

  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 16 },
  loader: { marginTop: 16 },
  chipEmpty: { alignItems: 'center' },
  chipEmptyLink: { minHeight: TAP, minWidth: TAP, justifyContent: 'center', paddingHorizontal: 8 },
  noteToast: { position: 'absolute', left: SIDE_PADDING, right: SIDE_PADDING },
  // The Nudge toast has no button: 44dp tall all the same, even padding,
  // and flat (no shadow or elevation).
  planToast: { minHeight: 44, paddingRight: 16, shadowOpacity: 0, elevation: 0 },
  // Tap-to-log toast: the shared toast, flat.
  quickLogToast: { shadowOpacity: 0, elevation: 0 },
  // Reward card's "Use it": the R&R pill (30dp, radius 15, outlined), its
  // 7dp slop above and below kept inside the card's 10dp padding.
  useWrap: { marginLeft: 8, marginRight: 8, flexShrink: 0 },
  usePill: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 16, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    borderColor: CONTROL, alignItems: 'center', justifyContent: 'center',
  },
  usePillDisabled: { opacity: 0.45 },
  usePillText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  // Pins: the small filled tick (used today) beside the Done / Again pill.
  pinUseRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  pinDoneMark: {
    width: 18, height: 18, borderRadius: 9, backgroundColor: CONTROL, alignItems: 'center', justifyContent: 'center',
  },
});
