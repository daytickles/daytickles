// components/ExploreWeek.js
//
// TEMPORARY (closed testing) -- Explore "Rhythm" as a radial week
// timeline (slices S1 + S2). Shown by app/(tabs)/weekly-summary.js only for
// testers in Explore mode (lib/modeChoice.js useExploreMode); everyone else
// keeps that screen.
//
// Read only. One moments read, the same as Explore Home's ring
// (components/ExploreHome.js loadWeekMoments): loadMomentsRange(userId,
// currentWeekStartDate(weekStartDay), today), on focus and pull to
// refresh. lib/exploreWeekRing.js turns the moments into 21 slices (seven
// days x morning / afternoon / evening, the week's first day at the top,
// clockwise) of twelve bands (outer to inner: Polaroids, See, Hear, Smell,
// Taste, Touch, Quests, Pssst!, Quick Tickles, Nudges, Trackers, Goal steps). Each moment lights
// one band of one slice, so the centre total equals Home's ring count and
// the Calendar's for the same days. TEMP Explore Pssst!: a moment tagged
// Pssst! also lights the thin Pssst! band of its slice, flat
// EXPLORE_PSSST_COLOUR; that band adds no light.
//
// A lit cell is one flat arc: the Polaroid band in the Polaroid red
// (lib/exploreVibeColours.js EXPLORE_POLAROID_COLOUR), a sense band in that sense's own colour (as on
// Home's ring, ExploreRing EXPLORE_SENSES), any other band in its most
// frequent Vibe (grey for none); a thin cream notch per extra moment (up to
// 3). TEMP: in those Vibe bands each segment between the notches takes its
// own moment's Vibe (or its group's, past 4 moments; segmentVibes). Each detail row starts with a 10dp colour dot (components/ExploreDot.js,
// the same colour rule as the cells); a Try it row names its sense and a
// tracker row starts "Tracker ·" (ExploreDot rowSubtitle). Days still to come
// have no outline; past and current empty slots a faint one. Tapping a
// wedge (anywhere in it, worked out from the tap's angle and radius)
// outlines it in gold and lists its moments below the ring; tapping it
// again, or the centre, clears it. A legend, and a written slice list for
// screen readers (the ring itself is one element with a summary). Flat: no
// shadow, no glow, no animation.
//
// TEMP Explore Rhythm week arrows: the Calendar Week tab's arrows step back
// and forward a week at a time (offset weeks from the current one). A past
// week reads its own seven days (start..weekEnd) and is drawn whole, with no
// day still to come; Next is off on the current week and "Back to this
// week" jumps there. Nothing is stored: every week is rebuilt from the
// same reads, so a past week shows what exists now.
//
// TEMP Explore Rhythm weeks strip: under the ring, a row of STRIP_WEEKS small
// rings (the block of weeks holding the shown one, lib/exploreWeekRing.js
// stripOffsets), each the same drawing scaled down (scaledRingLayout), with
// its first day under it. Tapping one shows that week above; the shown one
// has a gold outline. One read for the whole block. No numbers and no
// up / down marks between weeks: the weeks are compared by their shape.

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, Pressable, TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import HintCard from './HintCard';
import { useAuth } from '../contexts/AuthContext';
import { earlierWeeksLocked } from '../lib/freemiumCaps';
import { showAlert } from '../lib/themedAlert';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../lib/theme';
import { currentWeekStartDate, localDateString, DEFAULT_WEEK_START_DAY } from '../lib/week';
import { loadMomentsRange } from '../lib/exploreCalendarData';
import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from '../lib/vibeProgress';
import {
  SLOTS, RING_MAX, buildWeekRing, sliceDetail, ringSummary, sliceList, ringLayout,
  wedgeAngles, dayAngle, dayLetter, cellPath, radialPath, hitTest, DAYS, SLICES, isSenseBand, segmentVibes,
  weekEnd, weekWhen, scaledRingLayout, stripOffsets, weekShortLabel, lightsText, STRIP_WEEKS, BANDS,
} from '../lib/exploreWeekRing';
import ExploreDot, { senseColour, vibeColour, rowSubtitle } from './ExploreDot';
import CornerNav from './CornerNav';
import WallpaperBackground from './WallpaperBackground';
import { weekRangeLabel, shiftWeek } from './ExploreCalendar';
import {
  VIBE_COLOURS, NO_VIBE_ICON, EMPTY_OUTLINE, DOT_OFF, LIGHT_RAMP, TEXT, CONTROL, TAP,
} from './exploreCalendarStyle';
import { EXPLORE_POLAROID_COLOUR, EXPLORE_PSSST_COLOUR } from '../lib/exploreVibeColours';
// No browns in E&E (lib/exploreTheme.js).
import { EXPLORE_GREY } from '../lib/exploreTheme';

const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 16;
// Room around the ring for the day letters (each side).
const LETTER_MARGIN = 14;
// The gold selected outline: the Calendar's brightest light.
const SELECTED = LIGHT_RAMP[LIGHT_RAMP.length - 1];
const MAX_NOTCHES = 3;

export const LOAD_ERROR_LINE = "Couldn't load your rhythm. Pull down to try again.";
export const TAP_HINT_LINE = 'Tap a slice of the ring to see what was in it.';
export const EMPTY_SLICE_LINE = 'Nothing here.';
export const BAND_ORDER_LINE = 'The rings in the order above, from the outside in. The Pssst! ring lights when you tick Pssst! It adds no light.';
// The legend names every ring, in ring order (lib/exploreWeekRing.js BANDS).
export const LEGEND_LABELS = {
  polaroid: 'Polaroid', see: 'See', hear: 'Hear', smell: 'Smell', taste: 'Taste', touch: 'Touch',
  quests: 'Quick Quest', pssst: 'Pssst!', quick: 'Quick Tickle', nudges: 'Nudge', trackers: 'Tracker', goals: 'Goal',
};
// Rows of 6, 3 and 3, so no ring sits alone on a line.
export const LEGEND_ROWS = [BANDS.slice(0, 6), BANDS.slice(6, 9), BANDS.slice(9)];
// The key under the rings for the striped (Vibe-coloured) ones.
export const VIBE_KEY_LABEL = 'Vibe colours:';

// A ring's own colour, or null for a ring in the Vibe colours.
function ringColour(band) {
  if (band === 'polaroid') return EXPLORE_POLAROID_COLOUR;
  if (band === 'pssst') return EXPLORE_PSSST_COLOUR;
  if (isSenseBand(band)) return senseColour(band) || NO_VIBE_ICON;
  return null;
}

// Grin, Give and Glow side by side: a ring that takes the Vibe colours.
function StripedSwatch() {
  return (
    <View style={[styles.swatch, styles.swatchStriped]}>
      {VIBE_KEYS.map((k) => <View key={k} style={[styles.stripe, { backgroundColor: VIBE_COLOURS[k] }]} />)}
    </View>
  );
}

function legendSwatch(band) {
  const colour = ringColour(band);
  return colour ? <View style={[styles.swatch, { backgroundColor: colour }]} /> : <StripedSwatch />;
}

// The legend's one spoken label, in the same order.
export function legendA11y() {
  const names = BANDS.map((b) => LEGEND_LABELS[b]);
  const vibeRings = BANDS.filter((b) => !ringColour(b)).map((b) => LEGEND_LABELS[b]);
  const vibes = `${VIBE_KEYS.map((k) => EXPLORE_VIBE_LABELS[k]).join(', ')}, and grey for no Vibe`;
  return `Rings from the outside in: ${names.join(', ')}. ${vibeRings.join(', ')} use the Vibe colours: ${vibes}; the others have their own colour. The Pssst! ring lights when you tick Pssst! It adds no light.`;
}
export const BACK_TO_THIS_WEEK = 'Back to this week';
export const STRIP_HEADING = 'Recent weeks';
export const EARLIER_LOCKED_TITLE = 'Earlier weeks';
export const EARLIER_LOCKED_LINE = 'With the gentle limits, Rhythm shows this week. All your earlier weeks are still in your Calendar.';
// Gap between the strip's small rings.
const STRIP_GAP = 8;
const STRIP_MAX = 56;

// A lit cell's fill: the Polaroid band in the Polaroid red; a sense band in its sense's own colour, whatever the
// Vibe (components/ExploreRing.js EXPLORE_SENSES, as on Home's ring); any
// other band in its Vibe colour, grey with no Vibe. The same lookups as
// the row dots (components/ExploreDot.js dotColour), so ring and rows
// cannot drift.
export function cellFill(band, vibe) {
  if (band === 'polaroid') return EXPLORE_POLAROID_COLOUR;
  // TEMP Explore Pssst!: flat Pssst! red, whatever the Vibe.
  if (band === 'pssst') return EXPLORE_PSSST_COLOUR;
  if (isSenseBand(band)) return senseColour(band) || NO_VIBE_ICON;
  return vibeColour(vibe);
}

// The device's short time ("7:40 am"), or '' with no time
// (ExploreCalendarDay.js timeLabel).
function timeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// The paths of one ring: per band a faint track of its past / current
// slots, the lit cells, the notches and the day separators.
// layoutFn: ringLayout (the big ring) or scaledRingLayout (the strip).
export function ringPaths(ring, size, layoutFn = ringLayout) {
  const layout = layoutFn(size);
  const c = size / 2;
  const tracks = [];
  const cells = [];
  let notches = '';
  for (const band of layout.bands) {
    let track = '';
    for (const slice of ring.slices) {
      const [a1, a2] = wedgeAngles(slice.index);
      const cell = slice.cells[band.key];
      if (cell && cell.count > 0) {
        const extra = Math.min(MAX_NOTCHES, cell.count - 1);
        // TEMP Explore Rhythm: each segment (between the notches) in its own
        // moments' Vibe (lib/exploreWeekRing.js segmentVibes). One colour for
        // the whole cell -> the single cell path as before.
        const fills = segmentVibes(cell.moments, extra + 1).map((v) => cellFill(band.key, v));
        if (fills.every((x) => x === fills[0])) {
          cells.push({
            key: `${slice.index}-${band.key}`,
            d: cellPath(band.r1, band.r2, a1, a2, c, c),
            fill: fills[0],
          });
        } else {
          fills.forEach((fill, k) => {
            cells.push({
              key: `${slice.index}-${band.key}-${k}`,
              d: cellPath(band.r1, band.r2, a1 + ((a2 - a1) * k) / (extra + 1), a1 + ((a2 - a1) * (k + 1)) / (extra + 1), c, c),
              fill,
            });
          });
        }
        for (let k = 1; k <= extra; k++) {
          notches += radialPath(band.r1, band.r2, a1 + ((a2 - a1) * k) / (extra + 1), c, c);
        }
      } else if (!slice.future) {
        track += cellPath(band.r1, band.r2, a1, a2, c, c);
      }
    }
    if (track) tracks.push({ key: band.key, d: track });
  }
  let separators = '';
  for (let day = 0; day < DAYS; day++) {
    separators += radialPath(layout.hole, layout.outer, day * (360 / DAYS), c, c);
  }
  return { layout, tracks, cells, notches, separators };
}

function MomentRow({ m }) {
  const time = timeLabel(m.at);
  const subtitle = rowSubtitle(m);
  return (
    <View style={styles.row} accessible accessibilityLabel={[time, m.title, subtitle].filter(Boolean).join(', ')}>
      <Text style={styles.time} maxFontSizeMultiplier={1.3} numberOfLines={1}>{time}</Text>
      <ExploreDot moment={m} style={styles.dot} />
      <View style={styles.card}>
        <Text style={styles.cardTitle} maxFontSizeMultiplier={1.3}>{m.title}</Text>
        {!!subtitle && <Text style={styles.cardSubtitle} maxFontSizeMultiplier={1.3}>{subtitle}</Text>}
      </View>
    </View>
  );
}

// TEMP Explore Rhythm weeks strip: one small ring, the big ring's drawing
// scaled down (no notches, thinner lines).
function MiniRing({ ring, size }) {
  const p = ringPaths(ring, size, scaledRingLayout);
  return (
    <Svg width={size} height={size}>
      {p.tracks.map((t) => <Path key={`t-${t.key}`} d={t.d} fill={DOT_OFF} />)}
      {p.cells.map((cell) => <Path key={cell.key} d={cell.d} fill={cell.fill} />)}
      <Path d={p.separators} stroke={EMPTY_OUTLINE} strokeWidth={0.5} />
    </Svg>
  );
}

// userId: the signed-in user. weekStartDay: profiles.week_start_day (0-6).
export default function ExploreWeek({ userId, weekStartDay = DEFAULT_WEEK_START_DAY }) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const { width } = useWindowDimensions();
  // { status: 'loading' | 'loaded' | 'error', start, today, moments }
  const [week, setWeek] = useState({ status: 'loading', start: null, today: null, moments: [] });
  const [refreshing, setRefreshing] = useState(false);
  // The selected slice: { dayIndex, slot } or null (kept across refresh).
  const [selected, setSelected] = useState(null);
  // Weeks from the current one: 0 = this week, -1 = last week, ... (never > 0).
  const [offset, setOffset] = useState(0);
  // Gentle limits (lib/freemiumCaps.js): this week only, no strip.
  const { profile } = useAuth();
  const locked = earlierWeeksLocked(profile);
  // A late answer from an older read is dropped.
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const request = ++requestRef.current;
    const start = shiftWeek(currentWeekStartDate(weekStartDay), offset);
    const today = localDateString(0);
    // This week: up to today. A past week: its own seven days.
    const end = offset === 0 ? today : weekEnd(start);
    const { moments, error } = await loadMomentsRange(userId, start, end);
    if (request !== requestRef.current) return;
    if (error) setWeek((w) => ({ ...w, status: 'error', start, today }));
    else setWeek({ status: 'loaded', start, today, moments: moments || [] });
  }, [userId, weekStartDay, offset]);

  // The strip: its oldest week (an offset); the block changes only when the
  // shown week leaves it. { status, first, today, moments } for that block.
  const stripFirst = stripOffsets(offset)[0];
  const [strip, setStrip] = useState({ status: 'loading', first: null, today: null, moments: [] });
  const stripRequestRef = useRef(0);

  const loadStrip = useCallback(async () => {
    if (!userId) return;
    const request = ++stripRequestRef.current;
    const current = currentWeekStartDate(weekStartDay);
    const today = localDateString(0);
    const last = stripFirst + STRIP_WEEKS - 1;
    const from = shiftWeek(current, stripFirst);
    const to = last === 0 ? today : weekEnd(shiftWeek(current, last));
    const { moments, error } = await loadMomentsRange(userId, from, to);
    if (request !== stripRequestRef.current) return;
    setStrip({ status: error ? 'error' : 'loaded', first: stripFirst, today, moments: error ? [] : moments || [] });
  }, [userId, weekStartDay, stripFirst]);

  // Step a week back (-1) or forward (+1), never past this week; to = 0 jumps
  // back to this week. The old week's ring and selection go at once.
  function goToWeek(next) {
    const to = Math.min(0, next);
    if (to === offset) return;
    requestRef.current += 1;
    setSelected(null);
    setWeek({ status: 'loading', start: shiftWeek(currentWeekStartDate(weekStartDay), to), today: null, moments: [] });
    setOffset(to);
  }

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  // Its own effect, so stepping within the strip's block doesn't read it again.
  useFocusEffect(
    useCallback(() => {
      loadStrip();
    }, [loadStrip])
  );

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([load(), loadStrip()]);
    } finally {
      setRefreshing(false);
    }
  }

  const start = week.start || currentWeekStartDate(weekStartDay);
  const today = week.today || localDateString(0);
  const loaded = week.status === 'loaded';
  const ring = useMemo(() => buildWeekRing(loaded ? week.moments : [], start, today), [loaded, week.moments, start, today]);
  const contentWidth = Math.min(CONTENT_MAX_WIDTH, width - 2 * SIDE_PADDING);
  const size = Math.max(160, Math.min(contentWidth - 2 * LETTER_MARGIN, RING_MAX));
  const paths = useMemo(() => ringPaths(ring, size), [ring, size]);

  // The strip's rings, oldest first (null until its block is read).
  const currentStart = currentWeekStartDate(weekStartDay);
  const stripWeeks = useMemo(() => {
    if (strip.status !== 'loaded' || strip.first !== stripFirst) return null;
    return stripOffsets(offset).map((o) => {
      const s = shiftWeek(currentStart, o);
      return { offset: o, start: s, ring: buildWeekRing(strip.moments, s, strip.today) };
    });
  }, [strip, stripFirst, offset, currentStart]);
  const stripCell = (contentWidth - (STRIP_WEEKS - 1) * STRIP_GAP) / STRIP_WEEKS;
  // Room for the 2dp outline on each side.
  const miniSize = Math.max(24, Math.floor(Math.min(STRIP_MAX, stripCell - 6)));

  const selectedIndex = selected ? selected.dayIndex * SLOTS.length + SLOTS.indexOf(selected.slot) : -1;
  const detail = selected ? sliceDetail(ring, selected.dayIndex, selected.slot) : null;
  const year = new Date().getFullYear();

  function selectIndex(index) {
    const next = { dayIndex: Math.floor(index / SLOTS.length), slot: SLOTS[index % SLOTS.length] };
    setSelected((cur) => (cur && cur.dayIndex === next.dayIndex && cur.slot === next.slot ? null : next));
  }

  function handleRingPress(e) {
    const hit = hitTest(e.nativeEvent.locationX, e.nativeEvent.locationY, size);
    if (!hit) return;
    if (hit.centre) {
      setSelected(null);
      return;
    }
    if (hit.sliceIndex >= 0 && hit.sliceIndex < SLICES) selectIndex(hit.sliceIndex);
  }

  const c = size / 2;
  const box = size + 2 * LETTER_MARGIN;
  let selectedPath = null;
  if (selectedIndex >= 0) {
    const [a1, a2] = wedgeAngles(selectedIndex);
    selectedPath = cellPath(paths.layout.hole, paths.layout.outer - 1, a1, a2, c, c);
  }

  return (
    <WallpaperBackground>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 40 + tabBarHeight }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={EXPLORE_GREY} colors={[EXPLORE_GREY]} />}
      >
        <View style={styles.contentInner}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">Rhythm</Text>
            <CornerNav style={styles.cornerNavInline} />
          </View>
          <View style={styles.weekRow}>
            <TouchableOpacity
              style={styles.arrow}
              onPress={locked ? () => showAlert(EARLIER_LOCKED_TITLE, EARLIER_LOCKED_LINE) : () => goToWeek(offset - 1)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={locked ? 'Previous week, locked: see why' : 'Previous week'}
            >
              <Ionicons name={locked ? 'lock-closed-outline' : 'chevron-back'} size={locked ? 18 : 22} color={CONTROL} />
            </TouchableOpacity>
            <Text
              style={styles.range}
              maxFontSizeMultiplier={1.3}
              numberOfLines={2}
              accessibilityLabel={weekRangeLabel(start, year, true)}
            >
              {weekRangeLabel(start, year)}
            </Text>
            <TouchableOpacity
              style={[styles.arrow, offset === 0 && styles.arrowOff]}
              onPress={offset === 0 ? undefined : () => goToWeek(offset + 1)}
              activeOpacity={offset === 0 ? 1 : 0.7}
              accessibilityRole="button"
              accessibilityLabel="Next week"
              accessibilityState={{ disabled: offset === 0 }}
            >
              <Ionicons name="chevron-forward" size={22} color={CONTROL} />
            </TouchableOpacity>
          </View>
          {offset < 0 && !locked && (
            <TouchableOpacity
              style={styles.backLink}
              onPress={() => goToWeek(0)}
              activeOpacity={0.7}
              accessibilityRole="link"
              accessibilityLabel={BACK_TO_THIS_WEEK}
            >
              <Text style={styles.backLinkText} maxFontSizeMultiplier={1.3}>{BACK_TO_THIS_WEEK}</Text>
            </TouchableOpacity>
          )}

          {week.status === 'loading' && <ActivityIndicator color={EXPLORE_GREY} style={styles.loader} />}
          {week.status === 'error' && <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>{LOAD_ERROR_LINE}</Text>}

          {loaded && (
            <>
              {/* One-time hint (components/HintCard.js), before the ring so
                  TalkBack reads it first, pointing down at it. */}
              <HintCard hintKey="rhythm-rings" userId={userId} mode="explore" pointer="down" style={styles.hint} />
              <View style={[styles.ringBox, { width: box, height: box }]}>
                {ring.dates.map((date, i) => {
                  const a = (dayAngle(i) * Math.PI) / 180;
                  const r = c + LETTER_MARGIN / 2;
                  return (
                    <Text
                      key={date}
                      style={[styles.letter, { left: box / 2 + r * Math.sin(a) - 8, top: box / 2 - r * Math.cos(a) - 9 }]}
                      maxFontSizeMultiplier={1.3}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      {dayLetter(date)}
                    </Text>
                  );
                })}
                <Pressable
                  onPress={handleRingPress}
                  style={[styles.ring, { width: size, height: size, left: LETTER_MARGIN, top: LETTER_MARGIN }]}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={ringSummary(ring, weekWhen(offset))}
                >
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
                    <Svg width={size} height={size}>
                      {paths.tracks.map((t) => (
                        <Path key={`t-${t.key}`} d={t.d} fill={DOT_OFF} stroke={EMPTY_OUTLINE} strokeWidth={0.5} />
                      ))}
                      {paths.cells.map((cell) => <Path key={cell.key} d={cell.d} fill={cell.fill} />)}
                      {!!paths.notches && <Path d={paths.notches} stroke={C.card} strokeWidth={1} />}
                      <Path d={paths.separators} stroke={EMPTY_OUTLINE} strokeWidth={1} />
                      {!!selectedPath && <Path d={selectedPath} fill="none" stroke={SELECTED} strokeWidth={2} />}
                    </Svg>
                  </View>
                  <View style={[styles.centre, { width: paths.layout.hole * 2, height: paths.layout.hole * 2, left: c - paths.layout.hole, top: c - paths.layout.hole }]} pointerEvents="none">
                    <Text style={styles.total} maxFontSizeMultiplier={1.3}>{ring.total}</Text>
                    <Text style={styles.totalLabel} maxFontSizeMultiplier={1.3}>{ring.total === 1 ? 'light' : 'lights'}</Text>
                  </View>
                </Pressable>
              </View>

              {/* One-time hint for the week strip (a later visit than the rings hint). */}
              {!locked && <HintCard hintKey="rhythm-weeks" userId={userId} mode="explore" style={styles.hint} />}
              {strip.status !== 'error' && !locked && (
                <View style={styles.strip}>
                  <Text style={styles.stripHeading} maxFontSizeMultiplier={1.3}>{STRIP_HEADING}</Text>
                  {stripWeeks ? (
                    <View style={[styles.stripRow, { gap: STRIP_GAP }]}>
                      {stripWeeks.map((w) => {
                        const shown = w.offset === offset;
                        return (
                          <TouchableOpacity
                            key={w.start}
                            style={[styles.stripItem, { width: stripCell }]}
                            onPress={() => goToWeek(w.offset)}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                            accessibilityState={{ selected: shown }}
                            accessibilityLabel={`${w.offset === 0 ? 'This week' : 'Week of'} ${weekRangeLabel(w.start, year, true)}, ${lightsText(w.ring.total)}`}
                          >
                            <View
                              style={[styles.miniBox, { width: miniSize + 4, height: miniSize + 4, borderRadius: (miniSize + 4) / 2 }, shown && styles.miniShown]}
                              accessibilityElementsHidden
                              importantForAccessibility="no-hide-descendants"
                            >
                              <MiniRing ring={w.ring} size={miniSize} />
                            </View>
                            <Text style={[styles.stripLabel, shown && styles.stripLabelShown]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                              {weekShortLabel(w.start)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : (
                    <ActivityIndicator color={EXPLORE_GREY} style={styles.stripLoader} />
                  )}
                </View>
              )}

              {/* Every ring by name, in ring order outside in (BANDS): 6 + 3 + 3 per row, then the Vibe colours key. */}
              <View style={styles.legend} accessible accessibilityLabel={legendA11y()}>
                {LEGEND_ROWS.map((row) => (
                  <View key={row[0]} style={styles.legendRow}>
                    {row.map((band) => (
                      <View key={band} style={styles.legendItem}>
                        {legendSwatch(band)}
                        <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>{LEGEND_LABELS[band]}</Text>
                      </View>
                    ))}
                  </View>
                ))}
                <View style={styles.legendRow}>
                  <Text style={[styles.legendText, styles.legendKeyLabel]} maxFontSizeMultiplier={1.3}>{VIBE_KEY_LABEL}</Text>
                  {VIBE_KEYS.map((k) => (
                    <View key={k} style={styles.legendItem}>
                      <View style={[styles.swatch, { backgroundColor: VIBE_COLOURS[k] }]} />
                      <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>{EXPLORE_VIBE_LABELS[k]}</Text>
                    </View>
                  ))}
                  <View style={styles.legendItem}>
                    <View style={[styles.swatch, { backgroundColor: NO_VIBE_ICON }]} />
                    <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>No Vibe</Text>
                  </View>
                </View>
                <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>{BAND_ORDER_LINE}</Text>
              </View>

              <View style={styles.detail}>
                {detail ? (
                  <>
                    <Text style={styles.detailHeading} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3}>{detail.heading}</Text>
                    {detail.moments.length === 0 ? (
                      <Text style={styles.quietLeft} maxFontSizeMultiplier={1.3}>{EMPTY_SLICE_LINE}</Text>
                    ) : detail.moments.map((m) => <MomentRow key={m.id} m={m} />)}
                  </>
                ) : (
                  <Text style={styles.quietLeft} maxFontSizeMultiplier={1.3}>{TAP_HINT_LINE}</Text>
                )}
              </View>

              <View style={styles.list}>
                {sliceList(ring, offset < 0).map((item) => (item.type === 'slice' ? (
                  <TouchableOpacity
                    key={item.key}
                    style={styles.listButton}
                    onPress={() => selectIndex(item.dayIndex * SLOTS.length + SLOTS.indexOf(item.slot))}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={item.text}
                    accessibilityHint="Shows it above"
                  >
                    <Text style={styles.listText} maxFontSizeMultiplier={1.3}>{item.text}</Text>
                  </TouchableOpacity>
                ) : (
                  <Text key={item.key} style={styles.listEmpty} maxFontSizeMultiplier={1.3}>{item.text}</Text>
                )))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  // The Rhythm hint, above the ring.
  hint: { marginTop: 12 },
  container: { flex: 1 },
  content: { padding: SIDE_PADDING, alignItems: 'center' },
  contentInner: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  // Same as Explore Home's / the Calendar's title row.
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cornerNavInline: { marginBottom: 0 },
  title: { fontSize: 20, fontWeight: 'bold', color: TEXT, flexShrink: 1 },
  // The Calendar Week tab's header (ExploreCalendar.js monthRow / arrow /
  // monthName), centred: arrows either side of the week's range text.
  weekRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  arrow: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.3 },
  range: { fontSize: 16, fontWeight: '700', color: TEXT, textAlign: 'center', minWidth: 96, flexShrink: 1 },
  backLink: { alignSelf: 'center', minHeight: TAP, justifyContent: 'center', paddingHorizontal: 8 },
  backLinkText: { fontSize: 14, color: TEXT, textDecorationLine: 'underline' },
  ringBox: { alignSelf: 'center', marginTop: 12 },
  // TEMP Explore Rhythm weeks strip. Flat: a gold outline on the shown week only.
  strip: { marginTop: 16 },
  stripHeading: { fontSize: 13, fontWeight: '700', color: CONTROL, marginBottom: 6 },
  stripRow: { flexDirection: 'row', justifyContent: 'center' },
  stripItem: { alignItems: 'center', minHeight: TAP },
  miniBox: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  miniShown: { borderColor: SELECTED },
  stripLabel: { fontSize: 11, color: CONTROL, marginTop: 2 },
  stripLabelShown: { color: TEXT, fontWeight: '700' },
  stripLoader: { marginVertical: 12 },
  ring: { position: 'absolute' },
  letter: { position: 'absolute', width: 16, textAlign: 'center', fontSize: 12, fontWeight: '700', color: CONTROL },
  centre: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  total: { fontSize: 22, fontWeight: 'bold', color: TEXT },
  totalLabel: { fontSize: 12, color: CONTROL },
  legend: { marginTop: 12, gap: 6 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  swatchStriped: { flexDirection: 'row', overflow: 'hidden' },
  stripe: { flex: 1 },
  // "Vibe colours:" in bold: a key, not one of the rings.
  legendKeyLabel: { fontWeight: '700' },
  legendText: { fontSize: 12, color: CONTROL },
  detail: { marginTop: 16 },
  detailHeading: { fontSize: 16, fontWeight: '700', color: TEXT, marginBottom: 8 },
  // ExploreCalendarDay's row look (time, Vibe icon, title / subtitle).
  row: { flexDirection: 'row', alignItems: 'flex-start', minHeight: TAP, marginBottom: 8 },
  time: { width: 64, fontSize: 13, color: CONTROL, paddingTop: 6 },
  // The 10dp dot on the title's first line, 10dp before the text (My quests' gap).
  dot: { marginTop: 5, marginRight: 10 },
  card: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: TEXT },
  cardSubtitle: { fontSize: 13, color: CONTROL, marginTop: 2 },
  list: { marginTop: 16 },
  listButton: { minHeight: TAP, justifyContent: 'center' },
  listText: { fontSize: 14, color: TEXT, textDecorationLine: 'underline' },
  listEmpty: { fontSize: 14, color: CONTROL, minHeight: TAP, textAlignVertical: 'center', paddingVertical: 12 },
  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 16 },
  quietLeft: { fontSize: 14, color: TEXT },
  loader: { marginTop: 24 },
});
