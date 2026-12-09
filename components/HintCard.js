// components/HintCard.js
//
// A one-time hint card (lib/hints.js): sits in the page next to what it
// explains, with a small pointer at it -- never floating over the screen,
// so it never covers a button. Place it just BEFORE the thing it explains
// where possible, so TalkBack reads the hint first (pointer="down").
//
// Shows only when: the hint exists for `mode` ('reflect' | 'explore'; not
// while the mode is still 'unknown'), it isn't marked "Got it" for
// `userId` on this phone, it isn't "Show again"-ed in this screen visit,
// hints aren't paused (the welcome is open), and no other hint or tour
// already has this screen visit (one per visit). Re-checked whenever any
// of that changes (lib/hints.js store) and on focus.
//
//   Got it      -- hidden for good (until reworded or Replay hints).
//   Show again  -- hidden now; shows again the next time the screen opens.
//
// With `tourKey` (lib/hints.js TOURS) the card is one step of that tour:
// it shows only while the tour is on its step, labelled "n of N", with
// Next (not on the last step). Got it ends the whole tour for good; Show
// again ends it for this visit (it starts from step 1 next time).
//
// Props: hintKey, tourKey, userId, mode, pointer ('up' | 'down', default
// 'down'), pointerAlign ('center' | 'left' | 'right'), pointerX (dp from
// the card's left edge; wins over pointerAlign), style.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, AccessibilityInfo } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';
import {
  TOURS, tourSeenKey, hintFor, hintMayShow, loadSeenHints, cachedSeenHints, markHintSeen,
  snoozeHint, isHintSnoozed, visitOwner, claimVisit, endVisit, hintsPaused,
  tourStepIndex, nextTourStep, resetTourStep, subscribeHints, getHintsVersion,
} from '../lib/hints';
import { BUTTON_HEIGHT, BUTTON_HIT_SLOP, BUTTON_RADIUS, BUTTON_FONT_SIZE, BUTTON_PADDING_X } from '../lib/buttonSize';

const CARD = '#FFFDF7';
const EDGE = '#3D3630';
const LABEL = '#6B645B';
const TITLE = '#3D3630';
const BODY = '#5F5B52';
const DARK = '#3D3630';
const CREAM = '#FFF8EC';
const POINTER = 14;

// The usual gap above a hint card in a page.
export const HINT_SPACING = { marginTop: 12 };

// The focused route's key in this screen's navigator: this screen's own
// key while it is focused. null if it can't be read.
function focusedRouteKey(navigation) {
  try {
    const state = navigation?.getState?.();
    return state?.routes?.[state.index]?.key ?? null;
  } catch {
    return null;
  }
}

export default function HintCard({
  hintKey, tourKey, userId, mode, pointer = 'down', pointerAlign = 'center', pointerX, style, waitFor,
}) {
  // Re-render on any store change (seen, snooze, claims, pause, tours).
  useSyncExternalStore(subscribeHints, getHintsVersion);
  const navigation = useNavigation();
  const routeKeyRef = useRef(focusedRouteKey(navigation));
  const [, setLoaded] = useState(0);

  useFocusEffect(
    useCallback(() => {
      routeKeyRef.current = focusedRouteKey(navigation);
      let live = true;
      setLoaded((n) => n + 1);
      if (!cachedSeenHints(userId)) {
        loadSeenHints(userId).then(() => { if (live) setLoaded((n) => n + 1); });
      }
      return () => { live = false; };
    }, [userId, navigation])
  );

  // The screen lost focus: its visit is over (not on unmount: a screen
  // can swap one card for another as it moves on).
  useEffect(() => {
    const off = navigation?.addListener?.('blur', () => endVisit(routeKeyRef.current));
    return () => { if (typeof off === 'function') off(); };
  }, [navigation]);

  const routeKey = routeKeyRef.current;
  const hint = mode === 'reflect' || mode === 'explore' ? hintFor(hintKey, mode) : null;
  const tour = tourKey ? TOURS[tourKey] : null;
  const stepIndex = tour ? tour.steps.indexOf(hintKey) : -1;
  const owner = tour ? tourSeenKey(tourKey) : hintKey;
  const version = tour ? tour.version : hint?.version;
  const candidate = hintMayShow({
    hint,
    seen: cachedSeenHints(userId),
    seenKey: owner,
    version,
    snoozed: isHintSnoozed(owner, routeKey),
    paused: hintsPaused(),
    claimOwner: visitOwner(routeKey),
    owner,
    stepMatches: !tour || (stepIndex >= 0 && tourStepIndex(tourKey) === stepIndex),
    waitFor,
    mode,
  });

  // Take this screen visit (one hint per visit).
  useEffect(() => {
    if (candidate) claimVisit(routeKey, owner);
  }, [candidate, routeKey, owner]);

  const shows = candidate && visitOwner(routeKey) === owner;

  // A tour moving on to a later step (often elsewhere on the screen): say it.
  const hintTitle = hint?.title;
  const hintBody = hint?.body;
  const stepCount = tour?.steps.length || 0;
  useEffect(() => {
    if (shows && stepCount && stepIndex > 0) {
      AccessibilityInfo.announceForAccessibility(`Hint ${stepIndex + 1} of ${stepCount}. ${hintTitle}. ${hintBody}`);
    }
  }, [shows, stepCount, stepIndex, hintTitle, hintBody]);

  if (!shows) return null;

  const lastStep = !tour || stepIndex === tour.steps.length - 1;

  function gotIt() {
    markHintSeen(userId, owner, version);
    if (tour) resetTourStep(tourKey);
  }

  function showAgain() {
    snoozeHint(owner, routeKey);
    if (tour) resetTourStep(tourKey);
  }

  function next() {
    nextTourStep(tourKey, routeKey);
  }

  const label = tour ? `HINT · ${stepIndex + 1} OF ${tour.steps.length}` : 'HINT';
  const alignStyle = Number.isFinite(pointerX)
    ? { left: Math.max(16, pointerX - POINTER / 2) }
    : pointerAlign === 'left' ? styles.pointerLeft
      : pointerAlign === 'right' ? styles.pointerRight : styles.pointerCenter;
  const what = tour ? 'tour' : `${hint.title} hint`;

  return (
    <View style={[styles.wrap, pointer === 'up' ? styles.wrapUp : styles.wrapDown, style]}>
      <View style={styles.card}>
        <View
          accessible
          accessibilityLabel={`${tour ? `Hint ${stepIndex + 1} of ${tour.steps.length}` : 'Hint'}. ${hint.title}. ${hint.body}`}
        >
          <Text style={styles.label} maxFontSizeMultiplier={1.3}>{label}</Text>
          <Text style={styles.title} maxFontSizeMultiplier={1.3}>{hint.title}</Text>
          <Text style={styles.body} maxFontSizeMultiplier={1.3}>{hint.body}</Text>
        </View>
        <View style={styles.buttons}>
          <TouchableOpacity
            onPress={showAgain}
            hitSlop={BUTTON_HIT_SLOP}
            style={styles.outline}
            accessibilityRole="button"
            accessibilityLabel={`Show again: the ${what}, next time`}
          >
            <Text style={styles.outlineText} maxFontSizeMultiplier={1.3}>Show again</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={gotIt}
            hitSlop={BUTTON_HIT_SLOP}
            style={lastStep ? styles.filled : styles.outline}
            accessibilityRole="button"
            accessibilityLabel={`Got it: hide the ${what}`}
          >
            <Text style={lastStep ? styles.filledText : styles.outlineText} maxFontSizeMultiplier={1.3}>Got it</Text>
          </TouchableOpacity>
          {!lastStep && (
            <TouchableOpacity
              onPress={next}
              hitSlop={BUTTON_HIT_SLOP}
              style={styles.filled}
              accessibilityRole="button"
              accessibilityLabel={`Next hint, ${stepIndex + 2} of ${tour.steps.length}`}
            >
              <Text style={styles.filledText} maxFontSizeMultiplier={1.3}>Next</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      {/* The pointer: a turned square drawn over the card's edge, with
          only its two outward sides edged, so it reads as one shape. */}
      <View
        style={[styles.pointer, pointer === 'up' ? styles.pointerUp : styles.pointerDown, alignStyle]}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Room for the pointer on its side.
  wrap: { alignSelf: 'stretch' },
  wrapUp: { marginTop: POINTER / 2 + 2 },
  wrapDown: { marginBottom: POINTER / 2 + 2 },
  card: {
    backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: EDGE,
    paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12,
  },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: LABEL },
  title: { fontSize: 16, fontWeight: '700', color: TITLE, marginTop: 2 },
  body: { fontSize: 14, lineHeight: 20, color: BODY, marginTop: 4 },
  // Wraps under itself with very large text rather than running off.
  buttons: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center',
    gap: 10, marginTop: 12,
  },
  outline: {
    minHeight: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: DARK,
    paddingHorizontal: BUTTON_PADDING_X, alignItems: 'center', justifyContent: 'center',
  },
  outlineText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '600', color: DARK },
  filled: {
    minHeight: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS, backgroundColor: DARK,
    paddingHorizontal: BUTTON_PADDING_X, alignItems: 'center', justifyContent: 'center',
  },
  filledText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '700', color: CREAM },

  pointer: {
    position: 'absolute', width: POINTER, height: POINTER, backgroundColor: CARD,
    borderColor: EDGE, transform: [{ rotate: '45deg' }],
  },
  pointerUp: { top: -POINTER / 2 + 0.5, borderTopWidth: 1, borderLeftWidth: 1 },
  pointerDown: { bottom: -POINTER / 2 + 0.5, borderBottomWidth: 1, borderRightWidth: 1 },
  pointerCenter: { left: '50%', marginLeft: -POINTER / 2 },
  pointerLeft: { left: 28 },
  pointerRight: { right: 28 },
});
