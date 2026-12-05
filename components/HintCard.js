// components/HintCard.js
//
// A one-time hint card (lib/hints.js): sits in the page next to what it
// explains, with a small pointer at it -- never floating over the screen,
// so it never covers a button. Place it just BEFORE the thing it explains
// where possible, so TalkBack reads the hint first (pointer="down").
//
// Shows only when: the hint exists for `mode` ('reflect' | 'explore'; not
// while the mode is still 'unknown'), this version isn't marked "Got it"
// for `userId` on this phone, and it isn't snoozed by "Show again" in
// this screen visit. Re-checked each time the screen is focused, so
// Settings' "Replay hints" brings it back on the next visit.
//
//   Got it      -- hidden for good (until the hint is reworded/replayed).
//   Show again  -- hidden now; shows again the next time the screen opens.
//
// Props: hintKey, userId, mode, pointer ('up' | 'down', default 'down'),
// pointerAlign ('center' | 'left' | 'right', default 'center'), style.

import { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';
import {
  hintFor, isHintDue, loadSeenHints, cachedSeenHints, markHintSeen,
  snoozeHint, unsnoozeHint, isHintSnoozed,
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

// The focused route's key in this screen's navigator: this screen's own
// key while it is focused (when the card checks and when "Show again" is
// tapped). null if it can't be read.
function focusedRouteKey(navigation) {
  try {
    const state = navigation?.getState?.();
    return state?.routes?.[state.index]?.key ?? null;
  } catch {
    return null;
  }
}

// Pure: should it show right now? `seen` is the stored map (null = not
// read yet / failed: never show).
export function hintShows({ hint, seen, snoozed }) {
  if (!hint || !seen || snoozed) return false;
  return isHintDue(seen, hint.key, hint.version);
}

export default function HintCard({ hintKey, userId, mode, pointer = 'down', pointerAlign = 'center', style }) {
  const hint = mode === 'reflect' || mode === 'explore' ? hintFor(hintKey, mode) : null;
  const [seen, setSeen] = useState(() => cachedSeenHints(userId));
  const navigation = useNavigation();
  const [snoozed, setSnoozed] = useState(() => isHintSnoozed(hintKey, focusedRouteKey(navigation)));

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setSnoozed(isHintSnoozed(hintKey, focusedRouteKey(navigation)));
      const cached = cachedSeenHints(userId);
      if (cached) setSeen(cached);
      else {
        loadSeenHints(userId).then(({ map }) => {
          if (live) setSeen(map);
        });
      }
      return () => { live = false; };
    }, [userId, hintKey, navigation])
  );

  // "Show again" lasts until the screen loses focus (not on unmount: a
  // screen can swap one card for another of the same hint as it moves on).
  useEffect(() => {
    const off = navigation?.addListener?.('blur', () => unsnoozeHint(hintKey));
    return () => { if (typeof off === 'function') off(); };
  }, [navigation, hintKey]);

  if (!hintShows({ hint, seen, snoozed })) return null;

  function gotIt() {
    markHintSeen(userId, hint.key, hint.version);
    setSeen({ ...(seen || {}), [hint.key]: hint.version });
  }

  function showAgain() {
    snoozeHint(hint.key, focusedRouteKey(navigation));
    setSnoozed(true);
  }

  const alignStyle = pointerAlign === 'left' ? styles.pointerLeft
    : pointerAlign === 'right' ? styles.pointerRight : styles.pointerCenter;

  return (
    <View style={[styles.wrap, pointer === 'up' ? styles.wrapUp : styles.wrapDown, style]}>
      <View style={styles.card}>
        <View accessible accessibilityLabel={`Hint. ${hint.title}. ${hint.body}`}>
          <Text style={styles.label} maxFontSizeMultiplier={1.3}>HINT</Text>
          <Text style={styles.title} maxFontSizeMultiplier={1.3}>{hint.title}</Text>
          <Text style={styles.body} maxFontSizeMultiplier={1.3}>{hint.body}</Text>
        </View>
        <View style={styles.buttons}>
          <TouchableOpacity
            onPress={showAgain}
            hitSlop={BUTTON_HIT_SLOP}
            style={styles.again}
            accessibilityRole="button"
            accessibilityLabel={`Show again: ${hint.title} hint, next time`}
          >
            <Text style={styles.againText} maxFontSizeMultiplier={1.3}>Show again</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={gotIt}
            hitSlop={BUTTON_HIT_SLOP}
            style={styles.got}
            accessibilityRole="button"
            accessibilityLabel={`Got it: hide the ${hint.title} hint`}
          >
            <Text style={styles.gotText} maxFontSizeMultiplier={1.3}>Got it</Text>
          </TouchableOpacity>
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
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 12 },
  again: {
    minHeight: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: DARK,
    paddingHorizontal: BUTTON_PADDING_X, alignItems: 'center', justifyContent: 'center',
  },
  againText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '600', color: DARK },
  got: {
    minHeight: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS, backgroundColor: DARK,
    paddingHorizontal: BUTTON_PADDING_X, alignItems: 'center', justifyContent: 'center',
  },
  gotText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '700', color: CREAM },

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
