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
// Centre: empty unless `variety` is given (5 booleans, VARIETY_KINDS
// order in lib/exploreMoments.js): then five dots on a circle of radius
// 15, clockwise from the top -- lit = filled gold, not yet = hollow.
// With onCentrePress the dots sit in a 48dp button (the hole is ~59dp).
// `pulse` ({ id, indices }) plays one soft gold ring on each listed dot
// when its id changes: native-driver Animated on plain Views, ~900ms,
// one shot, skipped while reduce motion is on, stopped on unmount.
//
// Screen readers: the arcs are one element ("Vibes this week: 1 of 3
// targets reached") on an arcs-only wrapper; the centre button is a
// sibling above it with its own label, so both can be reached. Dots and
// pulses are hidden.
//
// No shadow and no background anywhere: the ring sits straight on the
// wallpaper, which shows through its hole. All arcs come from one shared
// arc list (TRACKS).

import { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Animated, Easing, AccessibilityInfo } from 'react-native';
import Svg, { G, Path, Circle } from 'react-native-svg';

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

// --- Variety dots (the centre) ---
const DOT_COUNT = 5;
const DOT_ORBIT = 15;
const DOT_GOLD = '#D99A12';
const DOT_LIT_R = 5.5;
const DOT_HOLLOW = '#B9AC99';
const DOT_HOLLOW_R = 4.6;
const DOT_HOLLOW_STROKE = 1.6;
// The centre's touch target and dot canvas, centred in the 112 box.
const CENTRE = 48;
const PULSE_SIZE = DOT_LIT_R * 2;
const PULSE_BORDER = 2;
const PULSE_COLOUR = 'rgba(217,154,18,0.35)';
const PULSE_MS = 900;

// Dot i's centre relative to the ring's centre, 0 = top, clockwise.
function dotOffset(i) {
  const rad = ((i * 360) / DOT_COUNT) * (Math.PI / 180);
  return [DOT_ORBIT * Math.sin(rad), -DOT_ORBIT * Math.cos(rad)];
}

function Dots({ variety }) {
  const c = CENTRE / 2;
  return (
    <Svg width={CENTRE} height={CENTRE}>
      {variety.map((lit, i) => {
        const [dx, dy] = dotOffset(i);
        return lit ? (
          <Circle key={i} cx={c + dx} cy={c + dy} r={DOT_LIT_R} fill={DOT_GOLD} />
        ) : (
          <Circle
            key={i}
            cx={c + dx}
            cy={c + dy}
            r={DOT_HOLLOW_R}
            fill="none"
            stroke={DOT_HOLLOW}
            strokeWidth={DOT_HOLLOW_STROKE}
          />
        );
      })}
    </Svg>
  );
}

// True until the setting is known, so nothing pulses before then.
function useReduceMotion() {
  const ref = useRef(true);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => { if (alive) ref.current = !!on; })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { ref.current = !!on; });
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return ref;
}

// vibes: [{ key, color, fraction (0..1) }] in Grin, Give, Glow order.
// senses: { see: bool, ... } -- all false for now.
// variety: 5 booleans or absent; pulse: { id, indices } or null;
// onCentrePress + centreLabel: the centre button.
export default function ExploreRing({ vibes, senses = {}, variety, pulse, onCentrePress, centreLabel }) {
  const reached = vibes.filter((v) => v.fraction >= 1).length;
  const reduceMotionRef = useReduceMotion();
  // [{ key, index, anim }] of the pulses now playing.
  const [pulsing, setPulsing] = useState([]);
  const pulseId = pulse?.id;

  useEffect(() => {
    const indices = pulse?.indices || [];
    if (pulseId == null || !indices.length || reduceMotionRef.current) return undefined;
    const items = indices.map((index) => ({ key: `${pulseId}-${index}`, index, anim: new Animated.Value(0) }));
    setPulsing(items);
    const run = Animated.parallel(items.map((p) => Animated.timing(p.anim, {
      toValue: 1, duration: PULSE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true,
    })));
    run.start(({ finished }) => { if (finished) setPulsing([]); });
    return () => run.stop();
    // Only a new pulse id starts a pulse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulseId]);

  const hasDots = Array.isArray(variety);

  return (
    <View style={styles.box}>
      <View
        style={StyleSheet.absoluteFill}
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
      </View>
      {hasDots && (onCentrePress ? (
        <TouchableOpacity
          style={styles.centre}
          onPress={onCentrePress}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={centreLabel}
        >
          <Dots variety={variety} />
        </TouchableOpacity>
      ) : (
        <View style={styles.centre} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
          <Dots variety={variety} />
        </View>
      ))}
      {pulsing.length > 0 && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          {pulsing.map((p) => {
            const [dx, dy] = dotOffset(p.index);
            return (
              <Animated.View
                key={p.key}
                style={[
                  styles.pulse,
                  {
                    left: CX + dx - PULSE_SIZE / 2,
                    top: CY + dy - PULSE_SIZE / 2,
                    opacity: p.anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                    transform: [{ scale: p.anim.interpolate({ inputRange: [0, 1], outputRange: [1, 2] }) }],
                  },
                ]}
              />
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Transparent 112 x 112 box: no background, no shadow.
  box: { width: SIZE, height: SIZE, flexShrink: 0 },
  centre: {
    position: 'absolute', left: CX - CENTRE / 2, top: CY - CENTRE / 2,
    width: CENTRE, height: CENTRE, borderRadius: CENTRE / 2,
    alignItems: 'center', justifyContent: 'center',
  },
  // A gold ring, no fill, no blur, no shadow.
  pulse: {
    position: 'absolute', width: PULSE_SIZE, height: PULSE_SIZE, borderRadius: PULSE_SIZE / 2,
    borderWidth: PULSE_BORDER, borderColor: PULSE_COLOUR,
  },
});
