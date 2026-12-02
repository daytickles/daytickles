// components/VibeProgressCircles.js
//
// TEMPORARY (closed testing) -- Explore Home, slice 1.
//
// One row of four floating circles, each with its icon and its label
// beneath: Grin, Give, Glow and Wildcard. A circle is
//   empty -- cream fill, border and icon in the Vibe colour
//   half  -- lower half in the Vibe colour (today's target reached)
//   full  -- all in the Vibe colour (this week's target reached)
// Wildcard has no target: empty or full only (always empty in slice 1).
// TEMP Explore Pssst!: Explore Home now shows a "Pssst!" circle in that
// fourth place. TEMP Explore Pssst! steps: it now shows a digit 0 to 2
// in a ring of the step colour on a flat tint (centreText), not the icon,
// and a tick at 3 or more (centreTick).
// Not tappable. Each circle is one element for screen readers, e.g.
// "Grin: today's target reached".
//
// Counts (Explore Home): an item with countToday and countWeek shows one
// small line under its label, "<today> · <week>", and its spoken label
// becomes "Grin: 2 today, 5 this week, today's target reached". An
// optional caption (e.g. "today · week") sits once under the whole row
// and is hidden from screen readers. Items without counts, and a row
// without a caption, look and read exactly as before.
//
// Columns are 52dp wide with 6dp between them, but may shrink when the
// row doesn't fit (a 360dp phone leaves ~200dp beside the ring); the
// labels then shrink to fit on one line instead of being cut off.
//
// Tap to log (Explore Home): an item with onLog becomes a button (the
// whole column, plus hitSlop 7 above/below and 3 at each side, which
// fills the 6dp gap without overlapping), says logLabel ("Log a Grin")
// with the usual spoken words as its value, and gets a small flat "+"
// on the circle's top-right corner. fill ({ id, from }) plays one sweep
// from the old state up to the current one (about 450ms, ease-out, core
// Animated, no native driver), only when "from" is lower; each new id
// plays once. Items without onLog / fill look and read exactly as before.

import { useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, Platform, TouchableOpacity, Animated, Easing,
} from 'react-native';
import Svg, { Path, Circle as SvgCircle } from 'react-native-svg';

const CIRCLE = 42;
const BORDER = 2;
const ICON = 18;
const EMPTY_FILL = '#EADFCB';
const ICON_ON_COLOUR = '#FFF8EC';
const LABEL = '#685F58';
// The fill sweep and the "+" mark.
const FILL_MS = 450;
const INNER = CIRCLE - BORDER * 2;
const PLUS = 16;
// TEMP Explore Pssst! steps: the tick at the target.
const TICK = 20;
const LOG_HIT_SLOP = { top: 7, bottom: 7, left: 3, right: 3 };
const STATE_LEVEL = { empty: 0, half: 1, full: 2 };

// 0 / 1 / 2 for empty / half / full (unknown = empty).
export function stateLevel(state) {
  return STATE_LEVEL[state] || 0;
}

const STATE_WORDS = {
  empty: 'not reached yet',
  half: "today's target reached",
  full: "this week's target reached",
};

// True when the item carries both counts (numbers, 0 included).
function hasCounts(item) {
  return Number.isFinite(item?.countToday) && Number.isFinite(item?.countWeek);
}

// The small line under a circle: "2 · 5".
export function countLine(today, week) {
  return `${today} · ${week}`;
}

// What a screen reader says for one circle.
export function spokenLabel(item) {
  if (item.a11yLabel) return item.a11yLabel;
  const words = STATE_WORDS[item.state] || STATE_WORDS.empty;
  if (hasCounts(item)) {
    return `${item.label}: ${item.countToday} today, ${item.countWeek} this week, ${words}`;
  }
  return `${item.label}: ${words}`;
}

const stroke = { fill: 'none', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

// The board's icons, 24x24 viewBox drawn at 18dp.
function Icon({ name, color }) {
  const s = { ...stroke, stroke: color };
  return (
    <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
      {name === 'grin' && (
        <>
          <SvgCircle cx={12} cy={12} r={8.5} {...s} />
          <Path d="M8.5 14c1 1.6 2.2 2.3 3.5 2.3s2.5-.7 3.5-2.3" {...s} />
          <SvgCircle cx={9} cy={9.5} r={0.6} {...s} fill={color} />
          <SvgCircle cx={15} cy={9.5} r={0.6} {...s} fill={color} />
        </>
      )}
      {name === 'give' && (
        <Path d="M12 19s-7-4.4-7-9.6A4 4 0 0 1 12 7a4 4 0 0 1 7 2.4C19 14.6 12 19 12 19z" {...s} />
      )}
      {name === 'glow' && (
        <>
          <Path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" {...s} />
          <Path d="M16 9.5h1.5a2.2 2.2 0 0 1 0 4.5H16" {...s} />
        </>
      )}
      {name === 'wildcard' && (
        <>
          <Path d="M11 4l1.6 4.4L17 10l-4.4 1.6L11 16l-1.6-4.4L5 10l4.4-1.6z" {...s} />
          <Path d="M18 15v4M16 17h4" {...s} />
        </>
      )}
      {/* TEMP Explore Pssst!: a flat "!" -- a short rounded bar over a dot. */}
      {name === 'pssst' && (
        <>
          <Path d="M12 5v8.5" {...s} />
          <SvgCircle cx={12} cy={18.2} r={0.9} {...s} fill={color} />
        </>
      )}
    </Svg>
  );
}

// One sweep from level "from" up to "to" (0 / 1 / 2 = empty / half /
// full): a flat Vibe-colour fill rising from the bottom of the circle.
// Mounted once per sweep id (keyed by the caller); stopped on unmount.
function FillSweep({ color, from, to }) {
  const anim = useRef(new Animated.Value(from)).current;
  useEffect(() => {
    const run = Animated.timing(anim, {
      toValue: to, duration: FILL_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    run.start();
    return () => run.stop();
    // One sweep per mount (the caller keys it by the sweep id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const height = anim.interpolate({ inputRange: [0, 2], outputRange: [0, INNER] });
  return <Animated.View style={[styles.fill, { backgroundColor: color, height }]} />;
}

// The small flat "+" on a loggable circle. Decoration only.
function PlusMark({ color }) {
  return (
    <View
      style={[styles.plus, { backgroundColor: color }]}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Svg width={8} height={8} viewBox="0 0 8 8">
        <Path d="M4 1v6M1 4h6" stroke={ICON_ON_COLOUR} strokeWidth={1.8} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

// TEMP Explore Pssst! steps: a circle with centreText (one digit) shows a
// ring in its colour around a flat tint, with the digit in centreColour
// instead of an icon. No fill, no sweep. With centreTick, a flat check
// mark (20dp, round caps, in centreColour) takes the digit's place.
function SteppedInner({ item }) {
  return (
    <View style={[styles.circle, { borderColor: item.color, backgroundColor: item.tint || EMPTY_FILL }]}>
      {item.centreTick === true ? (
        <Svg width={TICK} height={TICK} viewBox="0 0 24 24">
          <Path d="M5 12.5l4.5 4.5L19 7.5" {...stroke} strokeWidth={2.6} stroke={item.centreColour || LABEL} />
        </Svg>
      ) : (
        <Text
          style={[styles.centre, item.centreColour ? { color: item.centreColour } : null]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {item.centreText}
        </Text>
      )}
    </View>
  );
}

function ProgressCircle({ item }) {
  const { label, color, state, icon } = item;
  const filled = state === 'full';
  const iconColor = state === 'empty' ? color : ICON_ON_COLOUR;
  // A sweep only when it rises (from below the state now).
  const sweep = item.fill && stateLevel(item.fill.from) < stateLevel(state) ? item.fill : null;
  const inner = typeof item.centreText === 'string' || item.centreTick === true ? <SteppedInner item={item} /> : (
    <View style={[styles.circle, { borderColor: color, backgroundColor: filled && !sweep ? color : EMPTY_FILL }]}>
      {sweep
        ? <FillSweep key={sweep.id} color={color} from={stateLevel(sweep.from)} to={stateLevel(state)} />
        : state === 'half' && <View style={[styles.half, { backgroundColor: color }]} />}
      <Icon name={icon} color={iconColor} />
    </View>
  );
  const loggable = typeof item.onLog === 'function';
  const Column = loggable ? TouchableOpacity : View;
  const columnProps = loggable
    ? {
      onPress: item.onLog,
      activeOpacity: 0.7,
      hitSlop: LOG_HIT_SLOP,
      accessibilityRole: 'button',
      accessibilityLabel: item.logLabel || `Log a ${label}`,
      accessibilityValue: { text: spokenLabel(item) },
    }
    : { accessibilityLabel: spokenLabel(item) };
  return (
    <Column
      style={styles.column}
      accessible
      {...columnProps}
    >
      {loggable ? (
        <View style={styles.shadow}>
          {inner}
          <PlusMark color={color} />
        </View>
      ) : (
        <View style={styles.shadow}>{inner}</View>
      )}
      <Text
        style={styles.label}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
      {hasCounts(item) && (
        <Text
          style={styles.small}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={1.3}
        >
          {countLine(item.countToday, item.countWeek)}
        </Text>
      )}
    </Column>
  );
}

// items: [{ key, label, color, icon: 'grin'|'give'|'glow'|'wildcard'|'pssst',
// state: 'empty' | 'half' | 'full', a11yLabel? (replaces the spoken
// "<label>: <state words>", e.g. for Wildcard, which has no target),
// countToday? + countWeek? (numbers: the "<today> · <week>" line),
// onLog? + logLabel? (tap to log, with the "+" mark), fill? ({ id, from }:
// one sweep up to state), centreText? + tint? + centreColour? (TEMP Explore
// Pssst! steps: one digit inside a ring of colour on a flat tint, in place
// of the icon; items without centreText look and read exactly as before),
// centreTick? (true: a flat tick in centreColour instead of the digit) }]
// caption?: one small line under the whole row, hidden from screen
// readers.
export default function VibeProgressCircles({ items, style, caption }) {
  const circles = items.map((item) => <ProgressCircle key={item.key} item={item} />);
  if (!caption) {
    return <View style={[styles.row, style]}>{circles}</View>;
  }
  return (
    <View style={style}>
      <View style={styles.row}>{circles}</View>
      <Text
        style={[styles.small, styles.caption]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        accessible={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
      >
        {caption}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  column: { flexBasis: 52, flexShrink: 1, maxWidth: 52, minWidth: CIRCLE, alignItems: 'center' },
  // Floating shadow, about 0 4 10 rgba(74,31,16,0.28).
  shadow: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    backgroundColor: EMPTY_FILL,
    ...Platform.select({
      ios: { shadowColor: '#4A1F10', shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      default: { elevation: 6, shadowColor: '#4A1F10' },
    }),
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    borderWidth: BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  half: { position: 'absolute', left: 0, right: 0, bottom: 0, height: (CIRCLE - BORDER * 2) / 2 },
  // The sweep: from the bottom, full width, height animated 0 -> INNER.
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  // Flat "+" in the circle box's top-right corner (outside the round
  // circle itself, inside its 42dp box), cream ring to set it apart.
  plus: {
    position: 'absolute', top: 0, right: 0, width: PLUS, height: PLUS, borderRadius: PLUS / 2,
    borderWidth: 1.5, borderColor: EMPTY_FILL, alignItems: 'center', justifyContent: 'center',
  },
  label: { marginTop: 6, fontSize: 11.5, fontWeight: '700', color: LABEL, textAlign: 'center', alignSelf: 'stretch' },
  // The count line and the caption: 11sp, 14dp lines, label colour.
  small: { marginTop: 2, fontSize: 11, lineHeight: 14, color: LABEL, textAlign: 'center', alignSelf: 'stretch' },
  caption: { marginTop: 4 },
  // TEMP Explore Pssst! steps: one bold digit, centred in the 38dp inside.
  centre: { fontSize: 18, fontWeight: '700', color: LABEL, textAlign: 'center', includeFontPadding: false },
});
