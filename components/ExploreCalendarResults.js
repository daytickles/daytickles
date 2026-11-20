// components/ExploreCalendarResults.js
//
// TEMPORARY (closed testing) -- Explore Calendar, step 2: the Results
// segment (mockup B3) for the month chosen with the header arrows. Read
// only: it uses the month's moments already loaded by
// components/ExploreCalendar.js (plus the next-reward read done there).
//
// A donut of the month's moments that have a Vibe (Grin / Give / Glow),
// the total of ALL moments in the middle, a legend with whole-number
// percentages that add to 100, a line for moments without a Vibe, a
// balance sentence (lib/exploreMoments.js balanceMessage, no guilt) and
// stat tiles. Every moment is 1 light; no points.
//
//   title      -- "November so far" / "October" / "October 2025"
//   monthLabel -- "this month" or "in October", for the centre and the
//                 empty line
//   moments    -- this month's moments only
//   tokens     -- tokens earned this month, or null to hide the tile
//   nextReward -- { remaining, label } or null to hide the tile

import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { C } from '../lib/theme';
import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from '../lib/vibeProgress';
import { vibeSplit, noVibeLine, balanceMessage } from '../lib/exploreMoments';
import { VIBE_COLOURS, DAY_TEXT, TEXT, CONTROL } from './exploreCalendarStyle';

const SIZE = 168;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = 66;
const STROKE = 16;
// Visible gap between segments, in degrees (flat ends, so no cap allowance).
const GAP = 3;
const TRACK = '#E8DCC8';

function point(deg) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [CX + R * Math.cos(rad), CY + R * Math.sin(rad)];
}

// An arc from startDeg to endDeg, clockwise, 0 = top.
function arcPath(startDeg, endDeg) {
  const [x1, y1] = point(startDeg);
  const [x2, y2] = point(endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// Segments in Grin, Give, Glow order, sized by the exact counts.
function segments(split) {
  const present = VIBE_KEYS.filter((k) => split.counts[k] > 0);
  if (present.length === 0) return [];
  if (present.length === 1) return [{ key: present[0], full: true }];
  let at = 0;
  return present.map((k) => {
    const span = (split.counts[k] / split.vibeTotal) * 360;
    const seg = { key: k, start: at + GAP / 2, end: at + span - GAP / 2 };
    at += span;
    return seg;
  });
}

function Tile({ value, label }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.tileValue} maxFontSizeMultiplier={1.3}>{value}</Text>
      <Text style={styles.tileLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
    </View>
  );
}

export default function ExploreCalendarResults({ title, monthLabel = 'this month', moments, tokens = null, nextReward = null }) {
  const split = vibeSplit(moments);
  const polaroids = (moments || []).filter((m) => m.kind === 'polaroid').length;
  const segs = segments(split);
  const noVibe = noVibeLine(split);
  const donutLabel = split.vibeTotal > 0
    ? `${split.total} ${split.total === 1 ? 'moment' : 'moments'} ${monthLabel}. `
      + VIBE_KEYS.map((k) => `${EXPLORE_VIBE_LABELS[k]} ${split.percents[k]} percent`).join(', ')
    : `${split.total} ${split.total === 1 ? 'moment' : 'moments'} ${monthLabel}, none with a Vibe`;

  return (
    <View>
      <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{title}</Text>

      <View style={styles.donutBox} accessible accessibilityRole="image" accessibilityLabel={donutLabel}>
        <Svg width={SIZE} height={SIZE}>
          {segs.length === 0 && (
            <Circle cx={CX} cy={CY} r={R} stroke={TRACK} strokeWidth={STROKE} fill="none" />
          )}
          {segs.map((s) => (s.full ? (
            <Circle key={s.key} cx={CX} cy={CY} r={R} stroke={VIBE_COLOURS[s.key]} strokeWidth={STROKE} fill="none" />
          ) : (
            <Path
              key={s.key}
              d={arcPath(s.start, s.end)}
              stroke={VIBE_COLOURS[s.key]}
              strokeWidth={STROKE}
              strokeLinecap="butt"
              fill="none"
            />
          )))}
        </Svg>
        <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          <View style={styles.centre}>
            <Text style={styles.centreCount} maxFontSizeMultiplier={1.3}>{split.total}</Text>
            <Text style={styles.centreLabel} maxFontSizeMultiplier={1.3}>{`moments ${monthLabel}`}</Text>
          </View>
        </View>
      </View>

      {split.total === 0 ? (
        <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>
          {monthLabel === 'this month' ? 'No moments yet this month.' : `No moments ${monthLabel}.`}
        </Text>
      ) : (
        <>
          {split.vibeTotal > 0 && (
            <View style={styles.legend}>
              {VIBE_KEYS.map((k) => (
                <View
                  key={k}
                  style={styles.legendItem}
                  accessible
                  accessibilityLabel={`${EXPLORE_VIBE_LABELS[k]} ${split.percents[k]} percent, ${split.counts[k]} ${split.counts[k] === 1 ? 'moment' : 'moments'}`}
                >
                  <View style={[styles.legendDot, { backgroundColor: VIBE_COLOURS[k] }]} />
                  <Text style={styles.legendName} maxFontSizeMultiplier={1.3}>{EXPLORE_VIBE_LABELS[k]}</Text>
                  <Text style={styles.legendPercent} maxFontSizeMultiplier={1.3}>{`${split.percents[k]}%`}</Text>
                </View>
              ))}
            </View>
          )}
          {!!noVibe && <Text style={styles.noVibe} maxFontSizeMultiplier={1.3}>{noVibe}</Text>}

          <View style={styles.balanceCard}>
            <Text style={styles.balanceText} maxFontSizeMultiplier={1.3}>{balanceMessage(split)}</Text>
          </View>
        </>
      )}

      <View style={styles.tiles}>
        {tokens != null && <Tile value={tokens} label="tokens earned" />}
        <Tile value={polaroids} label="Polaroids sent" />
        {!!nextReward && (
          <Tile
            value={nextReward.remaining}
            label={`more ${nextReward.remaining === 1 ? 'token' : 'tokens'} to ${nextReward.label}`}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', color: TEXT, marginTop: 4 },
  donutBox: { width: SIZE, height: SIZE, alignSelf: 'center', marginTop: 12 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: STROKE + 8 },
  centreCount: { fontSize: 30, fontWeight: '700', color: DAY_TEXT },
  centreLabel: { fontSize: 12, color: CONTROL, textAlign: 'center' },

  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18, rowGap: 6, marginTop: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendName: { fontSize: 14, fontWeight: '600', color: TEXT },
  legendPercent: { fontSize: 14, color: CONTROL },
  noVibe: { fontSize: 13, color: CONTROL, textAlign: 'center', marginTop: 8 },

  balanceCard: {
    marginTop: 14, paddingVertical: 12, paddingHorizontal: 14,
    backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border,
  },
  balanceText: { fontSize: 14, lineHeight: 20, color: TEXT },

  tiles: { flexDirection: 'row', gap: 8, marginTop: 12 },
  tile: {
    flex: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 6,
    backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border,
  },
  tileValue: { fontSize: 22, fontWeight: '700', color: DAY_TEXT },
  tileLabel: { fontSize: 12, color: CONTROL, marginTop: 2, textAlign: 'center' },

  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 12 },
});
