// components/ExploreCalendar.js
//
// TEMPORARY (closed testing) -- Explore Calendar, step 1: the Month view
// (mockup B1). app/(tabs)/calendar.js renders this instead of its own
// screen only for a tester whose stored choice is Explore
// (lib/modeChoice.js useExploreMode). Everyone else never mounts it.
//
// Every day is a circle lit by how many moments it had (every moment is
// 1 light, all equal; lib/exploreMoments.js brightnessLevel), with three
// small dots for the Vibes it touched (Grin, Give, Glow). Under the grid:
// a legend and this month's bright days, days in a row and tokens earned.
// Days can't be tapped yet (step 2 adds the Day view). Week and Results
// say "Coming soon" for now. Read only: nothing here writes.

import { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { C, VIBE_CARD_PALETTES } from '../lib/theme';
import { localDateString, DEFAULT_WEEK_START_DAY } from '../lib/week';
import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from '../lib/vibeProgress';
import {
  momentsByDate, brightnessLevel, monthStats, buildMonthWeeks, weekdayOrder,
} from '../lib/exploreMoments';
import { loadMonthMoments, loadMonthTokens } from '../lib/exploreCalendarData';
import CornerNav from './CornerNav';
import WallpaperBackground from './WallpaperBackground';

// The same muted Vibe colours as Explore Home's ring and circles.
const VIBE_COLOURS = VIBE_CARD_PALETTES.muted.colors;
// Brightness levels 1-5, dim to bright.
const LIGHT_RAMP = ['#F1E4C6', '#F0DC9E', '#EBC96A', '#E4B43C', '#D99A12'];
// Day numbers and today's ring: the Calendar title's dark brown, which
// keeps at least 5.9:1 on every level of the ramp.
const DAY_TEXT = C.rustDark;
const EMPTY_OUTLINE = '#B9AC99';
const DOT_OFF = '#E3D8C6';
// Explore Home's text and segmented pill colours.
const TEXT = '#685F58';
const CONTROL = '#756B63';
const TAB_TEXT = '#5F5B52';
const TAB_SELECTED_TEXT = '#FFF8EC';
const TAB_TRACK = '#F3E8D6';

const TAP = 44;
const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 20;
const CIRCLE_MAX = 38;
// The three Vibe dots under a day with moments (and in the legend).
const VIBE_DOT = 8;
const VIBE_DOT_GAP = 3;

// Indexed like Date.getDay() (0 = Sunday), rotated to the week start.
const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const TABS = [
  { key: 'month', label: 'Month' },
  { key: 'week', label: 'Week' },
  { key: 'results', label: 'Results' },
];

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoDate(year, month, day) {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

// 'YYYY-MM-DD' -> day of the month as a number.
function dayOfMonth(dateStr) {
  return Number(dateStr.slice(8, 10));
}

function vibeList(vibes) {
  const names = VIBE_KEYS.filter((k) => vibes?.[k]).map((k) => EXPLORE_VIBE_LABELS[k]);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function TabBar({ tab, onChange }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {TABS.map((t) => {
        const selected = t.key === tab;
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.tab, selected && styles.tabSelected]}
            hitSlop={{ top: 3, bottom: 3 }}
            onPress={() => onChange(t.key)}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={t.label}
          >
            <Text style={[styles.tabText, selected && styles.tabTextSelected]} maxFontSizeMultiplier={1.3}>
              {t.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default function ExploreCalendar({ userId, weekStartDay = DEFAULT_WEEK_START_DAY }) {
  const { profile } = useAuth();
  const tabBarHeight = useBottomTabBarHeight();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [tab, setTab] = useState('month');
  // { status: 'loading' | 'loaded' | 'error', byDate, tokens }
  const [data, setData] = useState({ status: 'loading', byDate: {}, tokens: null });
  // Bumped per load; an answer from an older load is dropped.
  const requestRef = useRef(0);

  const monthStart = isoDate(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const monthEnd = isoDate(viewYear, viewMonth, daysInMonth);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setData((prev) => ({ ...prev, status: prev.status === 'loaded' ? 'loaded' : 'loading' }));
    const [momentsResult, tokensResult] = await Promise.all([
      loadMonthMoments(userId, monthStart, monthEnd),
      loadMonthTokens(userId, monthStart, monthEnd),
    ]);
    if (request !== requestRef.current) return;
    if (momentsResult.error) {
      console.warn('ExploreCalendar: load failed', momentsResult.error?.code || momentsResult.error?.message);
      setData({ status: 'error', byDate: {}, tokens: null });
      return;
    }
    setData({
      status: 'loaded',
      byDate: momentsByDate(momentsResult.moments),
      // No token stat when token_events can't be read.
      tokens: tokensResult.error ? null : tokensResult.tokens,
    });
  }, [userId, monthStart, monthEnd]);

  // Runs on focus (a nudge may have just been ticked) and whenever the
  // month changes while focused (load changes with it).
  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        // Leaving: drop any answer still on its way.
        requestRef.current += 1;
      };
    }, [load])
  );

  function goToMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    requestRef.current += 1;
    setData({ status: 'loading', byDate: {}, tokens: null });
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  // --- Grid: explicit weeks of exactly 7 cells (lib/exploreMoments.js
  // buildMonthWeeks), each week its own row of 7 equal flex: 1 cells, and
  // the header the same 7 cells from the same rotation. No wrapping, so
  // rounding can never push a 7th cell onto the next line.
  const weekdayLabels = weekdayOrder(weekStartDay).map((d) => WEEKDAY_LABELS[d]);
  const weeks = buildMonthWeeks(viewYear, viewMonth, weekStartDay);
  // Seven columns across the content width; the circle fits inside one.
  const contentWidth = Math.min(windowWidth, CONTENT_MAX_WIDTH + SIDE_PADDING * 2) - SIDE_PADDING * 2;
  const columnWidth = Math.floor(contentWidth / 7);
  const circleSize = Math.max(24, Math.min(CIRCLE_MAX, columnWidth - 6));

  const todayStr = localDateString(0);
  const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();
  const monthName = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-GB', {
    month: 'long',
    ...(viewYear === now.getFullYear() ? {} : { year: 'numeric' }),
  });

  // Days in a row: up to today in this month; up to the month's last day
  // for a past month; none for a future month.
  let rowEnd = null;
  if (isCurrentMonth) rowEnd = todayStr;
  else if (monthEnd < todayStr) rowEnd = monthEnd;
  const stats = monthStats(data.byDate, monthStart, rowEnd);
  const tokensOn = profile?.tokens_enabled !== false;
  const showTokens = tokensOn && data.tokens != null;

  function renderDay(dateStr, i) {
    if (dateStr === null) return <View key={`b${i}`} style={styles.dayCell} />;
    const day = dayOfMonth(dateStr);
    const info = data.byDate[dateStr];
    const count = info?.count || 0;
    const level = brightnessLevel(count);
    const isToday = dateStr === todayStr;
    const vibes = info?.vibes || {};
    const dayName = new Date(viewYear, viewMonth, day).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long',
    });
    const a11y = [
      isToday ? `Today, ${dayName}` : dayName,
      count === 0 ? 'no moments' : `${count} ${count === 1 ? 'moment' : 'moments'}`,
      vibeList(vibes) || null,
    ].filter(Boolean).join(', ');
    return (
      <View
        key={dateStr}
        style={styles.dayCell}
        accessible
        accessibilityLabel={a11y}
      >
        <View
          style={[
            styles.circle,
            { width: circleSize, height: circleSize, borderRadius: circleSize / 2 },
            level === 0 ? styles.circleEmpty : { backgroundColor: LIGHT_RAMP[level - 1] },
            isToday && styles.circleToday,
          ]}
        >
          <Text style={styles.dayNumber} maxFontSizeMultiplier={1.3} numberOfLines={1}>{day}</Text>
        </View>
        {/* Grin, Give, Glow, only on a day with moments; a day without
            keeps the same height so the rows stay even. */}
        <View style={styles.vibeDots}>
          {count > 0 && VIBE_KEYS.map((k) => (
            <View key={k} style={[styles.vibeDot, { backgroundColor: vibes[k] ? VIBE_COLOURS[k] : DOT_OFF }]} />
          ))}
        </View>
      </View>
    );
  }

  function renderMonth() {
    if (data.status === 'loading') return <ActivityIndicator color={C.rust} style={styles.loader} />;
    if (data.status === 'error') {
      return (
        <View style={styles.errorBox}>
          <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>Couldn't load your calendar right now.</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setData({ status: 'loading', byDate: {}, tokens: null });
              load();
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Try again"
          >
            <Text style={styles.retryText} maxFontSizeMultiplier={1.3}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <>
        <View style={styles.weekRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {weekdayLabels.map((label, i) => (
            <View key={i} style={styles.weekdayCell}>
              <Text style={styles.weekdayLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
            </View>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={styles.weekRow}>
            {week.map((dateStr, i) => renderDay(dateStr, w * 7 + i))}
          </View>
        ))}

        {/* Legend: Dim -> Bright, and the three Vibe dots. */}
        <View style={styles.legend} accessible accessibilityLabel="Dim to bright: more moments, more light. Dots: Grin, Give, Glow.">
          <View style={styles.legendGroup}>
            <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>Dim</Text>
            {LIGHT_RAMP.map((colour) => (
              <View key={colour} style={[styles.legendSwatch, { backgroundColor: colour }]} />
            ))}
            <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>Bright</Text>
          </View>
          <View style={styles.legendGroup}>
            {VIBE_KEYS.map((k) => (
              <View key={k} style={styles.legendVibe}>
                <View style={[styles.vibeDot, { backgroundColor: VIBE_COLOURS[k] }]} />
                <Text style={styles.legendText} maxFontSizeMultiplier={1.3}>{EXPLORE_VIBE_LABELS[k]}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.statCard}>
          <Stat value={stats.brightDays} label="bright days" />
          <Stat value={rowEnd ? stats.daysInRow : '–'} label="days in a row" />
          {showTokens && <Stat value={data.tokens} label="tokens earned" />}
        </View>
      </>
    );
  }

  return (
    <WallpaperBackground>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: 40 + tabBarHeight },
        ]}
      >
        <View style={styles.contentInner}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">Calendar</Text>
            <CornerNav style={styles.cornerNavInline} />
          </View>

          <View style={styles.monthRow}>
            <TouchableOpacity
              style={styles.arrow}
              onPress={() => goToMonth(-1)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <Ionicons name="chevron-back" size={22} color={CONTROL} />
            </TouchableOpacity>
            <Text style={styles.monthName} maxFontSizeMultiplier={1.3} numberOfLines={1}>{monthName}</Text>
            <TouchableOpacity
              style={styles.arrow}
              onPress={() => goToMonth(1)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <Ionicons name="chevron-forward" size={22} color={CONTROL} />
            </TouchableOpacity>
          </View>

          <TabBar tab={tab} onChange={setTab} />

          {tab === 'month' ? renderMonth() : <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>Coming soon</Text>}
        </View>
      </ScrollView>
    </WallpaperBackground>
  );
}

function Stat({ value, label }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value === '–' ? 'none' : value} ${label}`}>
      <Text style={styles.statValue} maxFontSizeMultiplier={1.3}>{value}</Text>
      <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SIDE_PADDING, alignItems: 'center' },
  contentInner: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  // Same as Explore Home's title row.
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cornerNavInline: { marginBottom: 0 },
  title: { fontSize: 20, fontWeight: 'bold', color: TEXT, flexShrink: 1 },

  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 4 },
  arrow: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' },
  monthName: { fontSize: 16, fontWeight: '700', color: TEXT, textAlign: 'center', minWidth: 96, flexShrink: 1 },

  // Same segmented pill as Explore Home (components/ExploreHome.js).
  tabs: {
    flexDirection: 'row', marginTop: 8, marginBottom: 12,
    padding: 3, borderRadius: 22, backgroundColor: TAB_TRACK, gap: 4,
  },
  tab: {
    flex: 1, minHeight: 38, borderRadius: 19, paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
  },
  tabSelected: { backgroundColor: CONTROL },
  tabText: { fontSize: 14, fontWeight: '700', color: TAB_TEXT, textAlign: 'center' },
  tabTextSelected: { color: TAB_SELECTED_TEXT },

  // One row per week (and the header): 7 equal flex: 1 cells, no wrapping.
  weekRow: { flexDirection: 'row' },
  weekdayCell: { flex: 1, alignItems: 'center', marginBottom: 4 },
  weekdayLabel: { fontSize: 12, fontWeight: '600', color: CONTROL, textAlign: 'center' },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  circle: { alignItems: 'center', justifyContent: 'center' },
  circleEmpty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: EMPTY_OUTLINE },
  circleToday: { borderWidth: 2, borderStyle: 'solid', borderColor: DAY_TEXT },
  dayNumber: { fontSize: 13, fontWeight: '700', color: DAY_TEXT },
  // Always VIBE_DOT tall, dots or not, so every row has the same height.
  vibeDots: { flexDirection: 'row', gap: VIBE_DOT_GAP, marginTop: 4, height: VIBE_DOT },
  vibeDot: { width: VIBE_DOT, height: VIBE_DOT, borderRadius: VIBE_DOT / 2 },

  legend: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    rowGap: 8, columnGap: 12, marginTop: 12,
  },
  legendGroup: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendSwatch: { width: 12, height: 12, borderRadius: 6 },
  legendVibe: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 4 },
  legendText: { fontSize: 12, color: CONTROL },

  statCard: {
    flexDirection: 'row', marginTop: 16, paddingVertical: 14, paddingHorizontal: 8,
    backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border,
  },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '700', color: DAY_TEXT },
  statLabel: { fontSize: 12, color: CONTROL, marginTop: 2, textAlign: 'center' },

  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 16 },
  loader: { marginTop: 24 },
  errorBox: { alignItems: 'center' },
  retryButton: {
    minHeight: TAP, justifyContent: 'center', paddingHorizontal: 18, marginTop: 8,
    borderRadius: 22, borderWidth: 1.5, borderColor: CONTROL,
  },
  retryText: { fontSize: 14, fontWeight: '600', color: CONTROL },
});
