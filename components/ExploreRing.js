// components/ExploreRing.js
//
// TEMPORARY (closed testing) -- Explore Home, slice 1.
//
// Two rings of arcs (react-native-svg):
//   outer -- five senses (See, Hear, Smell, Taste, Touch). Senses aren't
//            recorded yet, so every arc is drawn unlit. The sense colours
//            are kept here for later.
//   inner -- the three Vibes (Grin, Give, Glow). Each arc fills from its
//            start, in the Vibe colour over a track, by that Vibe's
//            progress (lib/vibeProgress.js vibeFraction). 1 = target
//            reached.
// Centre: "n/3" over "Vibes", n = targets reached. One element for
// screen readers ("Vibes this week: 1 of 3 targets reached").
//
// No shadow and no background anywhere: the ring sits straight on the
// wallpaper, which shows through its hole. All arcs come from one shared
// arc list (TRACKS).

import { View, Text, StyleSheet } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

export const EXPLORE_SENSES = [
  { key: 'see', label: 'See', color: '#5E8FB0' },
  { key: 'hear', label: 'Hear', color: '#8C78B8' },
  { key: 'smell', label: 'Smell', color: '#7CA05A' },
  { key: 'taste', label: 'Taste', color: '#D98A3D' },
  { key: 'touch', label: 'Touch', color: '#C9607A' },
];

// The ring's size and its drawing canvas: 112 x 112, centre (56, 56).
const SIZE = 112;
const CX = SIZE / 2;
const CY = SIZE / 2;

const STROKE = 9;
const OUTER_R = 50;
const INNER_R = 34;
const SENSE_UNLIT = '#E3D6BF';
const VIBE_TRACK = '#E8DCC8';
const CENTRE_TEXT = '#5F5B52';
const VIBE_COUNT = 3;

// The gap you see between arcs, in degrees. Round caps reach half a stroke
// past each end of a path, so the path itself leaves the visible gap plus
// one stroke width's worth of angle.
const OUTER_GAP = 12;
const INNER_GAP = 16;

function capDegrees(r) {
  return (STROKE / r) * (180 / Math.PI);
}

function point(r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)];
}

// An arc from startDeg to endDeg, clockwise, 0 = top.
function arcPath(r, startDeg, endDeg) {
  const [x1, y1] = point(r, startDeg);
  const [x2, y2] = point(r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// [start, end] of each arc's path, the first one starting at the top.
function arcs(count, r, visibleGap) {
  const span = 360 / count;
  const half = (visibleGap + capDegrees(r)) / 2;
  return Array.from({ length: count }, (_, i) => [i * span + half, (i + 1) * span - half]);
}

// THE shared arc list: every track arc, outer then inner. The Vibe
// progress fill uses the same start/end angles. Fixed geometry, worked
// out once.
const TRACKS = [
  ...arcs(EXPLORE_SENSES.length, OUTER_R, OUTER_GAP).map(([start, end], i) => ({
    key: `sense-${EXPLORE_SENSES[i].key}`, ring: 'outer', index: i, r: OUTER_R, start, end,
    d: arcPath(OUTER_R, start, end),
  })),
  ...arcs(VIBE_COUNT, INNER_R, INNER_GAP).map(([start, end], i) => ({
    key: `vibe-${i}`, ring: 'inner', index: i, r: INNER_R, start, end,
    d: arcPath(INNER_R, start, end),
  })),
];

const capProps = { strokeLinecap: 'round', fill: 'none' };

// vibes: [{ key, color, fraction (0..1) }] in Grin, Give, Glow order.
// senses: { see: bool, ... } -- all false for now.
export default function ExploreRing({ vibes, senses = {} }) {
  const reached = vibes.filter((v) => v.fraction >= 1).length;

  return (
    <View
      style={styles.box}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Vibes this week: ${reached} of ${vibes.length} targets reached`}
    >
      <Svg width={SIZE} height={SIZE}>
        {TRACKS.map((t) => {
          if (t.ring === 'outer') {
            const sense = EXPLORE_SENSES[t.index];
            return (
              <Path
                key={t.key}
                d={t.d}
                stroke={senses[sense.key] ? sense.color : SENSE_UNLIT}
                strokeWidth={STROKE}
                {...capProps}
              />
            );
          }
          const v = vibes[t.index];
          const fraction = Math.max(0, Math.min(1, v?.fraction || 0));
          return (
            <G key={t.key}>
              <Path d={t.d} stroke={VIBE_TRACK} strokeWidth={STROKE} {...capProps} />
              {fraction > 0 && (
                <Path
                  d={arcPath(t.r, t.start, t.start + (t.end - t.start) * fraction)}
                  stroke={v.color}
                  strokeWidth={STROKE}
                  {...capProps}
                />
              )}
            </G>
          );
        })}
      </Svg>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <View style={styles.centre}>
          <Text style={styles.count} maxFontSizeMultiplier={1.3}>{`${reached}/${vibes.length}`}</Text>
          <Text style={styles.caption} maxFontSizeMultiplier={1.3}>Vibes</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Transparent 112 x 112 box: no background, no shadow.
  box: { width: SIZE, height: SIZE, flexShrink: 0 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 22, lineHeight: 24, fontWeight: '700', color: CENTRE_TEXT },
  caption: { fontSize: 10.5, color: CENTRE_TEXT },
});
