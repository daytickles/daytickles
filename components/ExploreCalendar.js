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
// Step 2: tapping today or a past day opens its Day view
// (components/ExploreCalendarDay.js); the Results segment shows the
// month's Vibe split (components/ExploreCalendarResults.js). Read only:
// nothing here writes.
// Week: seven day rows (the week holding the open day, else today; same
// week start as the grid), each with that day's circle, rim and Vibe dots
// drawn by the same code as the grid (dayMarks). Tapping a row opens the
// same Day view. Uses the month's moments when the week sits inside the
// shown month, otherwise reads just those seven days (loadMomentsRange).
// Quest rim dots: a day with at least one of the five Quests
// (lib/exploreMoments.js questKindsByDate, from the same moments) gets
// five small dots on its circle's rim, top first then clockwise: filled
// gold = done that day, hollow = not. A day with all five also gets a
// thin gold ring through the dots and a flat 3dp gold band (30%) under
// them. The rim sits at the circle's radius + 3.5dp, or closer when the
// column is too narrow for that (questRim), so nothing reaches the next
// day. Days without a Quest look as before. Hidden from screen readers;
// the day's label says "3 of 5 Quests" / "all 5 Quests" instead.

import { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, useWindowDimensions, BackHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { useFocusEffect } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { C } from '../lib/theme';
import {
  localDateString, DEFAULT_WEEK_START_DAY, parseLocalDateString, toLocalDateString,
} from '../lib/week';
import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from '../lib/vibeProgress';
import {
  momentsByDate, brightnessLevel, monthStats, buildMonthWeeks, weekdayOrder, questKindsByDate, questDayLabel,
} from '../lib/exploreMoments';
import {
  loadMonthMoments, loadMonthTokens, loadNextReward, loadMomentsRange,
} from '../lib/exploreCalendarData';
import CornerNav from './CornerNav';
import HintCard, { HINT_SPACING } from './HintCard';
import WallpaperBackground from './WallpaperBackground';
import ExploreCalendarDay from './ExploreCalendarDay';
import ExploreCalendarResults from './ExploreCalendarResults';
import {
  VIBE_COLOURS, LIGHT_RAMP, DAY_TEXT, EMPTY_OUTLINE, DOT_OFF, TEXT, CONTROL, TAP,
} from './exploreCalendarStyle';
// No browns in E&E (lib/exploreTheme.js).
import { EXPLORE_GREY } from '../lib/exploreTheme';

// Explore Home's segmented pill colours.
const TAB_TEXT = '#5F5B52';
const TAB_SELECTED_TEXT = '#FFF8EC';
const TAB_TRACK = '#F3E8D6';

const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 20;
const CIRCLE_MAX = 38;
// The three Vibe dots under a day with moments (and in the legend).
const VIBE_DOT = 8;
const VIBE_DOT_GAP = 3;

// Quest rim dots (the same gold and hollow grey as Explore Home's dots).
const QUEST_GOLD = '#D99A12';
const QUEST_HOLLOW = '#B9AC99';
const RIM_LIT_R = 2.6;
const RIM_HOLLOW_R = 2.1;
const RIM_HOLLOW_STROKE = 1;
const RIM_GAP = 3.5;
const RIM_RING_STROKE = 0.8;
const HALO_WIDTH = 3;
const HALO_COLOUR = 'rgba(217,154,18,0.30)';
const RIM_DOTS = 5;
// Room kept between a side dot and the column edge (1dp between neighbours).
const RIM_SIDE_MARGIN = 0.5;

// The rim's geometry for one day circle: rim radius = circle radius +
// RIM_GAP, but never so far out that a side dot (72 degrees from the top)
// leaves its column (cellWidth wide), so neighbouring days' dots can't
// meet. box: the square drawing canvas, centred on the circle (offset is
// its left/top relative to the circle); dots: [x, y] centres in the box,
// top first then clockwise.
export function questRim(circleSize, cellWidth) {
  const circleR = circleSize / 2;
  const sideSin = Math.sin((360 / RIM_DOTS) * (Math.PI / 180));
  const fitR = (cellWidth / 2 - RIM_LIT_R - RIM_SIDE_MARGIN) / sideSin;
  const rimR = Math.min(circleR + RIM_GAP, fitR);
  const box = Math.ceil(2 * (rimR + Math.max(RIM_LIT_R, HALO_WIDTH / 2)) + 2);
  const c = box / 2;
  const dots = Array.from({ length: RIM_DOTS }, (_, i) => {
    const a = ((i * 360) / RIM_DOTS) * (Math.PI / 180);
    return [c + rimR * Math.sin(a), c - rimR * Math.cos(a)];
  });
  return { circleR, rimR, box, offset: (circleSize - box) / 2, dots };
}

// The rim drawing behind a day's circle: dots, plus ring + band when all
// five are lit. Decoration only: no touches, hidden from screen readers.
function QuestRim({ lit, rim }) {
  const all = lit.every(Boolean);
  const c = rim.box / 2;
  return (
    <View
      style={[styles.rim, { left: rim.offset, top: rim.offset, width: rim.box, height: rim.box }]}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Svg width={rim.box} height={rim.box}>
        {all && <Circle cx={c} cy={c} r={rim.rimR} fill="none" stroke={HALO_COLOUR} strokeWidth={HALO_WIDTH} />}
        {all && <Circle cx={c} cy={c} r={rim.rimR} fill="none" stroke={QUEST_GOLD} strokeWidth={RIM_RING_STROKE} />}
        {rim.dots.map(([x, y], i) => (lit[i] ? (
          <Circle key={i} cx={x} cy={y} r={RIM_LIT_R} fill={QUEST_GOLD} />
        ) : (
          <Circle key={i} cx={x} cy={y} r={RIM_HOLLOW_R} fill="none" stroke={QUEST_HOLLOW} strokeWidth={RIM_HOLLOW_STROKE} />
        )))}
      </Svg>
    </View>
  );
}

// --- Week tab helpers (local dates only, 'YYYY-MM-DD') ---

// dateStr moved by `days` whole local days (month / year roll over).
function addLocalDays(dateStr, days) {
  const d = parseLocalDateString(dateStr);
  return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

// The first day of the week holding dateStr, for a week start of 0-6
// (0 = Sunday), with the grid's own rule: weekdayOrder(weekStartDay)[0] is
// the first column, and a date sits (getDay() - start + 7) % 7 columns in.
export function weekStartFor(dateStr, weekStartDay = DEFAULT_WEEK_START_DAY) {
  const start = weekdayOrder(weekStartDay)[0];
  const back = (parseLocalDateString(dateStr).getDay() - start + 7) % 7;
  return addLocalDays(dateStr, -back);
}

// The seven dates of the week starting on startISO, in order.
export function weekDatesFrom(startISO) {
  return Array.from({ length: 7 }, (_, i) => addLocalDays(startISO, i));
}

// The week `delta` weeks away (exactly 7 days per step).
export function shiftWeek(startISO, delta) {
  return addLocalDays(startISO, 7 * delta);
}

// The week's heading, day first like the rest of the app: "23 – 29 Nov",
// "30 Nov – 6 Dec", with the year only outside `currentYear` ("28 Dec
// 2026 – 3 Jan 2027"). long: full month names and "to", for TalkBack.
export function weekRangeLabel(startISO, currentYear, long = false) {
  const s = parseLocalDateString(startISO);
  const e = parseLocalDateString(addLocalDays(startISO, 6));
  const month = (d) => d.toLocaleDateString('en-GB', { month: long ? 'long' : 'short' });
  const crossYear = s.getFullYear() !== e.getFullYear();
  const showYear = crossYear || e.getFullYear() !== currentYear;
  const sameMonth = !crossYear && s.getMonth() === e.getMonth();
  const left = sameMonth ? `${s.getDate()}` : `${s.getDate()} ${month(s)}${crossYear ? ` ${s.getFullYear()}` : ''}`;
  const right = `${e.getDate()} ${month(e)}${showYear ? ` ${e.getFullYear()}` : ''}`;
  return `${left}${long ? ' to ' : ' – '}${right}`;
}

// A week row's visible day: "Tue 24".
export function weekRowDayLabel(dateStr) {
  return parseLocalDateString(dateStr).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
}

// Indexed like Date.getDay() (0 = Sunday), rotated to the week start.
const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const EMPTY_DATA = { status: 'loading', byDate: {}, moments: [], tokens: null, tokensByDay: null };
const EMPTY_WEEK = { status: 'loading', start: null, byDate: {}, tokensByDay: null };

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
  // { status: 'loading' | 'loaded' | 'error', byDate, moments, tokens, tokensByDay }
  // moments: every loaded moment (the month plus the lookback days).
  const [data, setData] = useState(EMPTY_DATA);
  // The next reward for the Results tile, or null (none / unreadable).
  const [nextReward, setNextReward] = useState(null);
  // The Day view's date ('YYYY-MM-DD'), or null for the month grid.
  const [selectedDate, setSelectedDate] = useState(null);
  // Bumped per load; an answer from an older load is dropped.
  const requestRef = useRef(0);
  const scrollRef = useRef(null);

  const monthStart = isoDate(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const monthEnd = isoDate(viewYear, viewMonth, daysInMonth);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setData((prev) => ({ ...prev, status: prev.status === 'loaded' ? 'loaded' : 'loading' }));
    // The reward read is separate: its failure only hides its tile.
    loadNextReward().then((reward) => {
      if (request === requestRef.current) setNextReward(reward);
    });
    const [momentsResult, tokensResult] = await Promise.all([
      loadMonthMoments(userId, monthStart, monthEnd),
      loadMonthTokens(userId, monthStart, monthEnd),
    ]);
    if (request !== requestRef.current) return;
    if (momentsResult.error) {
      console.warn('ExploreCalendar: load failed', momentsResult.error?.code || momentsResult.error?.message);
      setData({ ...EMPTY_DATA, status: 'error' });
      return;
    }
    setData({
      status: 'loaded',
      byDate: momentsByDate(momentsResult.moments),
      moments: momentsResult.moments,
      // No token stat / line when token_events can't be read.
      tokens: tokensResult.error ? null : tokensResult.tokens,
      tokensByDay: tokensResult.error ? null : tokensResult.byDay,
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

  // Android back: while a Day view is open (and this screen is focused),
  // back returns to the month. Otherwise back is not intercepted.
  useFocusEffect(
    useCallback(() => {
      if (!selectedDate || (tab !== 'month' && tab !== 'week')) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setSelectedDate(null);
        return true;
      });
      return () => sub.remove();
    }, [selectedDate, tab])
  );

  // --- Week tab. The week's first day ('YYYY-MM-DD'); set when the Week
  // tab opens (the open day's week, else today's), kept while it stays.
  const [weekStart, setWeekStart] = useState(null);
  // The week's own read, only for a week not inside the shown month:
  // { status: 'loading' | 'loaded' | 'error', start, byDate, tokensByDay }.
  const [weekData, setWeekData] = useState(EMPTY_WEEK);
  const weekRequestRef = useRef(0);
  const weekDates = weekStart ? weekDatesFrom(weekStart) : [];
  const weekEnd = weekStart ? weekDates[6] : null;
  // Inside the shown month: the month's moments and tokens already cover
  // all seven days, so nothing more is read.
  const weekInMonth = !!weekStart && weekStart >= monthStart && weekEnd <= monthEnd;

  const loadWeek = useCallback(async () => {
    if (!weekStart) return;
    const request = ++weekRequestRef.current;
    setWeekData((prev) => (prev.start === weekStart && prev.status === 'loaded' ? prev : { ...EMPTY_WEEK, start: weekStart }));
    const [momentsResult, tokensResult] = await Promise.all([
      loadMomentsRange(userId, weekStart, weekEnd),
      loadMonthTokens(userId, weekStart, weekEnd),
    ]);
    if (request !== weekRequestRef.current) return;
    if (momentsResult.error) {
      console.warn('ExploreCalendar: week load failed', momentsResult.error?.code || momentsResult.error?.message);
      setWeekData({ ...EMPTY_WEEK, start: weekStart, status: 'error' });
      return;
    }
    setWeekData({
      status: 'loaded',
      start: weekStart,
      byDate: momentsByDate(momentsResult.moments),
      tokensByDay: tokensResult.error ? null : tokensResult.byDay,
    });
  }, [userId, weekStart, weekEnd]);

  // Reads only while the Week tab shows a week outside the shown month:
  // on focus, and when the week changes. Opening a day and coming back
  // doesn't read again.
  useFocusEffect(
    useCallback(() => {
      if (tab !== 'week' || !weekStart || weekInMonth) return undefined;
      loadWeek();
      return () => {
        weekRequestRef.current += 1;
      };
    }, [tab, weekStart, weekInMonth, loadWeek])
  );

  function goToWeek(delta) {
    weekRequestRef.current += 1;
    setSelectedDate(null);
    setWeekStart(shiftWeek(weekStart, delta));
  }

  function retryWeek() {
    setWeekData({ ...EMPTY_WEEK, start: weekStart });
    loadWeek();
  }

  function goToMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    requestRef.current += 1;
    setSelectedDate(null);
    setData({ ...EMPTY_DATA });
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  function changeTab(next) {
    // Opening Week: the week of the open day, else today's.
    if (next === 'week' && tab !== 'week') setWeekStart(weekStartFor(selectedDate || localDateString(0), weekStartDay));
    setSelectedDate(null);
    setTab(next);
  }

  function openDay(dateStr) {
    setSelectedDate(dateStr);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function retry() {
    setData({ ...EMPTY_DATA });
    load();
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
  // Quest rim dots: the real column is contentWidth / 7 wide (flex: 1).
  const rim = questRim(circleSize, contentWidth / 7);
  const questsByDate = questKindsByDate(data.byDate);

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

  // One day's drawing, shared by the grid and the Week rows so both show
  // exactly the same marks: mark = the lit circle (+ Quest rim), dots = the
  // three Vibe dots row, a11y = the spoken day, canOpen = today or past.
  function dayMarks(dateStr, byDate, questsMap) {
    const day = dayOfMonth(dateStr);
    const info = byDate[dateStr];
    const count = info?.count || 0;
    const level = brightnessLevel(count);
    const isToday = dateStr === todayStr;
    const vibes = info?.vibes || {};
    const quests = questsMap[dateStr] || null;
    const dayName = parseLocalDateString(dateStr).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long',
    });
    const a11y = [
      isToday ? `Today, ${dayName}` : dayName,
      count === 0 ? 'no moments' : `${count} ${count === 1 ? 'moment' : 'moments'}`,
      vibeList(vibes) || null,
      quests ? questDayLabel(quests) : null,
    ].filter(Boolean).join(', ');
    const circle = (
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
    );
    const mark = quests ? (
      <View style={{ width: circleSize, height: circleSize }}>
        <QuestRim lit={quests} rim={rim} />
        {circle}
      </View>
    ) : circle;
    // Grin, Give, Glow, only on a day with moments; a day without keeps
    // the same height so the rows stay even.
    const dots = (
      <View style={styles.vibeDots}>
        {count > 0 && VIBE_KEYS.map((k) => (
          <View key={k} style={[styles.vibeDot, { backgroundColor: vibes[k] ? VIBE_COLOURS[k] : DOT_OFF }]} />
        ))}
      </View>
    );
    // Today and past days open their Day view; future days don't.
    return { a11y, mark, dots, canOpen: dateStr <= todayStr };
  }

  function renderDay(dateStr, i) {
    if (dateStr === null) return <View key={`b${i}`} style={styles.dayCell} />;
    const { a11y, mark, dots, canOpen } = dayMarks(dateStr, data.byDate, questsByDate);
    const Cell = canOpen ? TouchableOpacity : View;
    const cellProps = canOpen
      ? {
        onPress: () => openDay(dateStr),
        activeOpacity: 0.7,
        accessibilityRole: 'button',
        accessibilityHint: 'Opens this day',
      }
      : {};
    return (
      <Cell
        key={dateStr}
        style={styles.dayCell}
        accessible
        accessibilityLabel={a11y}
        {...cellProps}
      >
        {mark}
        {dots}
      </Cell>
    );
  }

  // Loading / error, shared by Month, Day, Results and Week. null when
  // loaded. Week passes its own read's status and retry when it has one.
  function renderStatus(status = data.status, onRetry = retry) {
    if (status === 'loading') return <ActivityIndicator color={EXPLORE_GREY} style={styles.loader} />;
    if (status === 'error') {
      return (
        <View style={styles.errorBox}>
          <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>Couldn't load your calendar right now.</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={onRetry}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Try again"
          >
            <Text style={styles.retryText} maxFontSizeMultiplier={1.3}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return null;
  }

  function renderMonth() {
    const status = renderStatus();
    if (status) return status;
    if (selectedDate) {
      return (
        <ExploreCalendarDay
          dateStr={selectedDate}
          day={data.byDate[selectedDate]}
          tokens={tokensOn && data.tokensByDay ? (data.tokensByDay[selectedDate] || 0) : null}
          showYear={viewYear !== now.getFullYear()}
          onBack={() => setSelectedDate(null)}
        />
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

  // The Week tab's moments: the month's when the week sits inside the shown
  // month, otherwise the week's own read (loading until it is for this week).
  function weekSource() {
    if (weekInMonth) return { status: data.status, byDate: data.byDate, tokensByDay: data.tokensByDay, onRetry: retry };
    if (weekData.start !== weekStart) return { ...EMPTY_WEEK, onRetry: retryWeek };
    return { ...weekData, onRetry: retryWeek };
  }

  // The Week tab's header: the month header's arrows and text style, for
  // the week ("23 – 29 Nov").
  function renderWeekHeader() {
    return (
      <View style={styles.monthRow}>
        <TouchableOpacity
          style={styles.arrow}
          onPress={() => goToWeek(-1)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Previous week"
        >
          <Ionicons name="chevron-back" size={22} color={CONTROL} />
        </TouchableOpacity>
        <Text
          style={styles.monthName}
          maxFontSizeMultiplier={1.3}
          numberOfLines={2}
          accessibilityLabel={weekRangeLabel(weekStart, now.getFullYear(), true)}
        >
          {weekRangeLabel(weekStart, now.getFullYear())}
        </Text>
        <TouchableOpacity
          style={styles.arrow}
          onPress={() => goToWeek(1)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Next week"
        >
          <Ionicons name="chevron-forward" size={22} color={CONTROL} />
        </TouchableOpacity>
      </View>
    );
  }

  // Week: seven rows, one per day, each the grid's own marks for that day
  // (dayMarks). A row opens the same Day view as the grid; Back returns
  // to this week.
  function renderWeek() {
    const src = weekSource();
    const status = renderStatus(src.status, src.onRetry);
    if (status) return status;
    if (selectedDate) {
      return (
        <ExploreCalendarDay
          dateStr={selectedDate}
          day={src.byDate[selectedDate]}
          tokens={tokensOn && src.tokensByDay ? (src.tokensByDay[selectedDate] || 0) : null}
          showYear={parseLocalDateString(selectedDate).getFullYear() !== now.getFullYear()}
          onBack={() => setSelectedDate(null)}
        />
      );
    }
    const weekQuests = questKindsByDate(src.byDate);
    return (
      <View>
        {weekDates.map((dateStr) => {
          const { a11y, mark, dots, canOpen } = dayMarks(dateStr, src.byDate, weekQuests);
          const Row = canOpen ? TouchableOpacity : View;
          const rowProps = canOpen
            ? {
              onPress: () => openDay(dateStr),
              activeOpacity: 0.7,
              accessibilityRole: 'button',
              accessibilityHint: 'Opens this day',
            }
            : {};
          return (
            <Row
              key={dateStr}
              style={styles.weekDayRow}
              accessible
              accessibilityLabel={a11y}
              {...rowProps}
            >
              <Text style={styles.weekDayName} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                {weekRowDayLabel(dateStr)}
              </Text>
              {mark}
              <View style={styles.weekDayDots}>{dots}</View>
            </Row>
          );
        })}
      </View>
    );
  }

  function renderResults() {
    const status = renderStatus();
    if (status) return status;
    // Only this month's moments (the lookback days are for days in a row).
    const monthMoments = data.moments.filter((m) => m.localDate >= monthStart && m.localDate <= monthEnd);
    return (
      <ExploreCalendarResults
        title={isCurrentMonth ? `${monthName} so far` : monthName}
        monthLabel={isCurrentMonth ? 'this month' : `in ${monthName}`}
        moments={monthMoments}
        tokens={showTokens ? data.tokens : null}
        nextReward={tokensOn ? nextReward : null}
      />
    );
  }

  return (
    <WallpaperBackground>
      <ScrollView
        ref={scrollRef}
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
          <HintCard hintKey="calendar" userId={userId} mode="explore" style={HINT_SPACING} />

          {tab === 'week' && weekStart ? renderWeekHeader() : (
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
          )}

          <TabBar tab={tab} onChange={changeTab} />

          {tab === 'month' && renderMonth()}
          {tab === 'results' && renderResults()}
          {tab === 'week' && renderWeek()}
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
  // The Quest rim canvas, behind the circle and a little larger than it.
  rim: { position: 'absolute' },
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

  // Week tab: one full-width row per day, the whole row the tap target.
  // Day name (fixed width so the circles line up), the day's circle, its
  // Vibe dots. Flat: a 1dp line between rows, no shadow.
  weekDayRow: {
    flexDirection: 'row', alignItems: 'center', minHeight: TAP, paddingVertical: 8, gap: 14,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
  weekDayName: { width: 80, fontSize: 15, fontWeight: '600', color: DAY_TEXT },
  // The dots row has a 4dp top margin (for the grid); 4dp below centres it.
  weekDayDots: { flexShrink: 1, paddingBottom: 4 },

  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 16 },
  loader: { marginTop: 24 },
  errorBox: { alignItems: 'center' },
  retryButton: {
    minHeight: TAP, justifyContent: 'center', paddingHorizontal: 18, marginTop: 8,
    borderRadius: 22, borderWidth: 1.5, borderColor: CONTROL,
  },
  retryText: { fontSize: 14, fontWeight: '600', color: CONTROL },
});
