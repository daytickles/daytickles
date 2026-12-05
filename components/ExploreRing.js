// components/ExploreRing.js
//
// TEMPORARY (closed testing) -- Explore Home, slice 1.
//
// Two rings of arcs (react-native-svg):
//   outer -- five senses (See, Hear, Smell, Taste, Touch). An arc is drawn
//            in its sense colour (flat) when `senses` has it on, else
//            unlit. Explore Home passes the senses with a Try it today.
//   inner -- the three Vibes. Grin is the BOTTOM arc (a smile), Give the
//            top-right one, Glow the top-left one (ARC_VIBE). Each arc fills from its
//            start, in the Vibe colour over a track, by that Vibe's
//            progress (lib/vibeProgress.js vibeFraction). 1 = target
//            reached. A vibe with `sweep` ({ id, from }) sweeps its arc
//            up from `from` once (SweepVibeArc); without it, as before.
//            A vibe with `noTarget` (no daily or weekly target) is drawn
//            the same way from its fraction (Explore Home: 1 once logged
//            this week) but is left out of the targets in the label.
// Centre: empty unless `variety` is given (5 booleans, VARIETY_KINDS
// order in lib/exploreMoments.js): then five dots on a circle of radius
// 15, clockwise from the top -- lit = filled gold, not yet = hollow.
// With onCentrePress the dots sit in a 48dp button (the hole is ~59dp).
// `pulse` ({ id, indices }) plays one soft gold ring on each listed dot
// when its id changes: native-driver Animated on plain Views, ~900ms,
// one shot, skipped while reduce motion is on, stopped on unmount.
//
// `joined` (all five Quests lit today): a thin flat gold ring (r 15, the
// dots' circle, stroke 1.0) joins the dots, drawn behind them. With
// `pulse` = { id, celebrate: true } and motion allowed, the ring comes in
// as a celebration instead (Celebration): all five dots pulse three times
// (700ms each), then the ring draws on round them (700ms), then it stays.
// Unmounting the celebration (the five drop to fewer, a new celebration,
// leaving) stops its animations. With reduce motion the ring just shows.
// Without `joined` nothing of this is drawn.
//
// `pulse` = { id, remind: true } (no Quest lit today, Explore Home asks
// now and then): all five hollow dots pulse again and again for 30s
// (RemindPulse: gold 65%, 3dp ring, 1x -> 2.2x and fading over 1100ms,
// then 400ms rest; 20 cycles, a bounded Animated.loop, native driver),
// then nothing. Not with reduce motion; gone at once (stopped) as soon
// as any dot is lit or another pulse arrives. Explore Home ends it when
// Home loses focus, the app leaves the foreground or the list opens (by
// sending a pulse with no flags).
//
// Screen readers: the arcs are one element ("Vibes this week: 1 of 3
// targets reached", counting only Vibes with a target; "Vibes this
// week: no targets set" when none has one; plus ". 2 of 5 senses tried
// today" only when `senses` is given) on an arcs-only wrapper; the centre button is a
// sibling above it with its own label, so both can be reached. Dots,
// pulses, the joining ring and its draw-on are hidden.
//
// No shadow and no background anywhere: the ring sits straight on the
// wallpaper, which shows through its hole. All arcs come from one shared
// arc list (TRACKS).

import { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Animated, Easing, AccessibilityInfo } from 'react-native';
import Svg, { G, Path, Circle } from 'react-native-svg';
import { vibeNames } from '../lib/exploreWeekRing';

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
// Which Vibe (index into `vibes`: 0 Grin, 1 Give, 2 Glow) each inner arc
// shows. Arcs run clockwise from the top: 0 top-right, 1 bottom, 2
// top-left. Grin on the bottom arc reads as a smile (2026-12-05).
export const ARC_VIBE = [1, 0, 2];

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
// The joining ring and the "all five" celebration.
const JOIN_STROKE = 1.0;
const JOIN_LENGTH = 2 * Math.PI * DOT_ORBIT;
export const CELEBRATION = { pulses: 3, pulseMs: 700, drawMs: 700 };
// The reminder pulse: 20 bounded cycles of a 1100ms pulse + 400ms rest
// = 30s. Its ring is 3dp (the shared pulse style stays 2dp).
export const REMIND_PULSE = {
  colour: 'rgba(217,154,18,0.65)', scale: 2.2, border: 3, ms: 1100, restMs: 400, cycles: 20,
};
REMIND_PULSE.cycleMs = REMIND_PULSE.ms + REMIND_PULSE.restMs;
REMIND_PULSE.totalMs = REMIND_PULSE.cycleMs * REMIND_PULSE.cycles;

// One reminder cycle as 0 -> 1 over cycleMs: the pulse eases out over the
// first ms (sampled ease-out quad), then rests invisible. Kept in one
// native timing so the whole loop runs on the native driver.
function remindCurve(to) {
  const end = REMIND_PULSE.ms / REMIND_PULSE.cycleMs;
  const steps = [0, 0.25, 0.5, 0.75, 1];
  const inputRange = [...steps.map((t) => t * end), 1];
  const ease = (t) => 1 - (1 - t) * (1 - t);
  const value = (t) => (to === 'scale' ? 1 + (REMIND_PULSE.scale - 1) * ease(t) : 1 - ease(t));
  const outputRange = [...steps.map(value), value(1)];
  return { inputRange, outputRange };
}
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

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

// Everything here is decoration: no touches, hidden from screen readers.
const DECOR_PROPS = {
  pointerEvents: 'none',
  accessible: false,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
};

// The steady joining ring, behind the dots.
function JoinRing() {
  return (
    <View style={StyleSheet.absoluteFill} {...DECOR_PROPS}>
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={CX} cy={CY} r={DOT_ORBIT} fill="none" stroke={DOT_GOLD} strokeWidth={JOIN_STROKE} />
      </Svg>
    </View>
  );
}

// Pulse opacity / scale for a value running 0 -> pulses: each whole step
// is one pulse (full -> gone, 1x -> 2x).
function sawtooth(from, to) {
  const input = [0];
  const output = [from];
  for (let i = 1; i <= CELEBRATION.pulses; i++) {
    input.push(i);
    output.push(to);
    if (i < CELEBRATION.pulses) {
      input.push(i + 0.0001);
      output.push(from);
    }
  }
  return { inputRange: input, outputRange: output };
}

// One shot: three pulses on all five dots (native driver), then the ring
// draws on from the top, clockwise (strokeDashoffset, JS-driven), then the
// steady ring. Nothing loops; the cleanup stops whatever is running.
function Celebration() {
  const [phase, setPhase] = useState('pulse');
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const drawAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let alive = true;
    let draw = null;
    const pulses = Animated.sequence(Array.from({ length: CELEBRATION.pulses }, (_, i) => Animated.timing(pulseAnim, {
      toValue: i + 1, duration: CELEBRATION.pulseMs, easing: Easing.out(Easing.quad), useNativeDriver: true,
    })));
    pulses.start(({ finished }) => {
      if (!alive || !finished) return;
      setPhase('draw');
      draw = Animated.timing(drawAnim, {
        toValue: 1, duration: CELEBRATION.drawMs, easing: Easing.inOut(Easing.quad), useNativeDriver: false,
      });
      draw.start(({ finished: drawn }) => { if (alive && drawn) setPhase('done'); });
    });
    return () => {
      alive = false;
      pulses.stop();
      if (draw) draw.stop();
    };
  }, [pulseAnim, drawAnim]);

  if (phase === 'done') return <JoinRing />;
  if (phase === 'draw') {
    return (
      <View style={StyleSheet.absoluteFill} {...DECOR_PROPS}>
        <Svg width={SIZE} height={SIZE}>
          <AnimatedCircle
            cx={CX}
            cy={CY}
            r={DOT_ORBIT}
            fill="none"
            stroke={DOT_GOLD}
            strokeWidth={JOIN_STROKE}
            strokeDasharray={[JOIN_LENGTH, JOIN_LENGTH]}
            strokeDashoffset={drawAnim.interpolate({ inputRange: [0, 1], outputRange: [JOIN_LENGTH, 0] })}
            rotation={-90}
            origin={`${CX}, ${CY}`}
          />
        </Svg>
      </View>
    );
  }
  const opacity = pulseAnim.interpolate(sawtooth(1, 0));
  const scale = pulseAnim.interpolate(sawtooth(1, 2));
  return (
    <View style={StyleSheet.absoluteFill} {...DECOR_PROPS}>
      {Array.from({ length: DOT_COUNT }, (_, i) => {
        const [dx, dy] = dotOffset(i);
        return (
          <Animated.View
            key={i}
            style={[
              styles.pulse,
              { left: CX + dx - PULSE_SIZE / 2, top: CY + dy - PULSE_SIZE / 2, opacity, transform: [{ scale }] },
            ]}
          />
        );
      })}
    </View>
  );
}

// The five dots pulse for 30s (REMIND_PULSE.cycles bounded cycles), then
// nothing. Unmounting it (a dot lights, another pulse, Home ending it,
// leaving) stops it at once.
function RemindPulse() {
  const [done, setDone] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let alive = true;
    const run = Animated.loop(
      Animated.timing(anim, {
        toValue: 1, duration: REMIND_PULSE.cycleMs, easing: Easing.linear, useNativeDriver: true,
      }),
      { iterations: REMIND_PULSE.cycles, resetBeforeIteration: true },
    );
    run.start(({ finished }) => { if (alive && finished) setDone(true); });
    return () => {
      alive = false;
      run.stop();
    };
  }, [anim]);
  if (done) return null;
  const opacity = anim.interpolate(remindCurve('opacity'));
  const scale = anim.interpolate(remindCurve('scale'));
  return (
    <View style={StyleSheet.absoluteFill} {...DECOR_PROPS}>
      {Array.from({ length: DOT_COUNT }, (_, i) => {
        const [dx, dy] = dotOffset(i);
        return (
          <Animated.View
            key={i}
            style={[
              styles.pulse,
              {
                left: CX + dx - PULSE_SIZE / 2,
                top: CY + dy - PULSE_SIZE / 2,
                borderColor: REMIND_PULSE.colour,
                borderWidth: REMIND_PULSE.border,
                opacity,
                transform: [{ scale }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

// True until the setting is known, so nothing pulses before then.
// A Vibe's inner arc sweeping up from `from` to `to` (fractions, 0..1)
// after a log on Explore Home: ~450ms, ease-out, core Animated driving the
// SVG path (no native driver), flat, one shot per mount (keyed by the
// sweep id). Stopped on unmount; no state set after it.
const SWEEP_MS = 450;
function SweepVibeArc({ track, color, from, to }) {
  const [shown, setShown] = useState(from);
  useEffect(() => {
    const anim = new Animated.Value(from);
    const sub = anim.addListener(({ value }) => setShown(value));
    const run = Animated.timing(anim, {
      toValue: to, duration: SWEEP_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    run.start();
    return () => {
      anim.removeListener(sub);
      run.stop();
    };
    // One sweep per mount (keyed by the sweep id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (shown <= 0) return null;
  return (
    <Path
      d={arcPath(track.r, track.start, track.start + (track.end - track.start) * shown)}
      stroke={color}
      strokeWidth={STROKE}
      {...capProps}
    />
  );
}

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

// vibes: [{ key, color, fraction (0..1), noTarget? }] in Grin, Give, Glow order.
// senses (optional): { see: bool, ... } -- the sense arcs to light; absent
// = all unlit and no senses part in the label.
// variety: 5 booleans or absent; pulse: { id, indices } (single pulses)
// or { id, celebrate: true } or { id, remind: true } or null; joined:
// the joining ring (default false); onCentrePress + centreLabel: the
// centre button.
export default function ExploreRing({ vibes, senses: sensesProp, variety, pulse, joined = false, onCentrePress, centreLabel }) {
  const senses = sensesProp || {};
  // Only Vibes with a target count here: a noTarget arc is "logged this
  // week", never "target reached".
  const withTarget = vibes.filter((v) => !v.noTarget);
  const reached = withTarget.filter((v) => v.fraction >= 1).length;
  // The Vibes whose target is reached, by name (Grin, Give, Glow order).
  const reachedNames = vibeNames(withTarget.filter((v) => v.fraction >= 1).map((v) => v.key));
  const vibesLabel = withTarget.length
    ? `Vibes this week: ${reached} of ${withTarget.length} targets reached${reachedNames ? `: ${reachedNames}` : ''}`
    : 'Vibes this week: no targets set';
  const sensesTried = EXPLORE_SENSES.filter((s) => senses[s.key]).length;
  const sensesLabel = sensesProp ? `. ${sensesTried} of ${EXPLORE_SENSES.length} senses tried today` : '';
  const reduceMotionRef = useReduceMotion();
  // [{ key, index, anim }] of the pulses now playing.
  const [pulsing, setPulsing] = useState([]);
  const pulseId = pulse?.id;

  useEffect(() => {
    const indices = pulse?.indices || [];
    if (pulseId == null || !indices.length || reduceMotionRef.current) {
      // A celebration (or nothing) instead: no single pulse left showing.
      setPulsing((p) => (p.length ? [] : p));
      return undefined;
    }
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
  const celebrating = !!pulse?.celebrate && !reduceMotionRef.current;
  // The reminder only while every dot is still hollow.
  const reminding = hasDots && !!pulse?.remind && !variety.some(Boolean) && !reduceMotionRef.current;

  return (
    <View style={styles.box}>
      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${vibesLabel}${sensesLabel}`}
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
            const v = vibes[ARC_VIBE[t.index]];
            const fraction = Math.max(0, Math.min(1, v?.fraction || 0));
            // Optional sweep ({ id, from }) after a log: only upwards.
            const sweepFrom = v?.sweep ? Math.max(0, Math.min(1, v.sweep.from || 0)) : null;
            return (
              <G key={t.key}>
                <Path d={t.d} stroke={VIBE_TRACK} strokeWidth={STROKE} {...capProps} />
                {sweepFrom != null && sweepFrom < fraction ? (
                  <SweepVibeArc key={v.sweep.id} track={t} color={v.color} from={sweepFrom} to={fraction} />
                ) : fraction > 0 && (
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
      {hasDots && joined && (celebrating ? <Celebration key={`celebrate-${pulse.id}`} /> : <JoinRing />)}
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
      {reminding && <RemindPulse key={`remind-${pulse.id}`} />}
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
