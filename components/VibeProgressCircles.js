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
// Not tappable. Each circle is one element for screen readers, e.g.
// "Grin: today's target reached".
//
// Columns are 52dp wide with 6dp between them, but may shrink when the
// row doesn't fit (a 360dp phone leaves ~200dp beside the ring); the
// labels then shrink to fit on one line instead of being cut off.

import { View, Text, StyleSheet, Platform } from 'react-native';
import Svg, { Path, Circle as SvgCircle } from 'react-native-svg';

const CIRCLE = 42;
const BORDER = 2;
const ICON = 18;
const EMPTY_FILL = '#EADFCB';
const ICON_ON_COLOUR = '#FFF8EC';
const LABEL = '#685F58';

const STATE_WORDS = {
  empty: 'not reached yet',
  half: "today's target reached",
  full: "this week's target reached",
};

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
    </Svg>
  );
}

function ProgressCircle({ item }) {
  const { label, color, state, icon } = item;
  const filled = state === 'full';
  const iconColor = state === 'empty' ? color : ICON_ON_COLOUR;
  return (
    <View
      style={styles.column}
      accessible
      accessibilityLabel={`${label}: ${STATE_WORDS[state] || STATE_WORDS.empty}`}
    >
      <View style={styles.shadow}>
        <View style={[styles.circle, { borderColor: color, backgroundColor: filled ? color : EMPTY_FILL }]}>
          {state === 'half' && <View style={[styles.half, { backgroundColor: color }]} />}
          <Icon name={icon} color={iconColor} />
        </View>
      </View>
      <Text
        style={styles.label}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </View>
  );
}

// items: [{ key, label, color, icon: 'grin'|'give'|'glow'|'wildcard',
// state: 'empty' | 'half' | 'full' }]
export default function VibeProgressCircles({ items, style }) {
  return (
    <View style={[styles.row, style]}>
      {items.map((item) => <ProgressCircle key={item.key} item={item} />)}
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
  label: { marginTop: 6, fontSize: 11.5, fontWeight: '700', color: LABEL, textAlign: 'center', alignSelf: 'stretch' },
});
