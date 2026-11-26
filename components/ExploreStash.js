// components/ExploreStash.js
//
// TEMPORARY (closed testing) -- Explore's "Tickle Stash" (slice S1). Shown
// by app/(tabs)/feed.js only for testers in Explore mode
// (lib/modeChoice.js useExploreMode); everyone else keeps that screen.
//
// One list, newest first, grouped by day, under one row of Vibe filter
// chips (All, Grin, Give, Glow). No tabs. Two reads per load, on focus and
// pull to refresh: the user's own Tickles (lib/stashEntries.js
// loadOwnEntries, the Stash's Mine read: all of them, no paging) and the
// last 60 days of moments (lib/exploreCalendarData.js loadMomentsRange),
// of which only quests and Polaroids are listed. lib/exploreStash.js
// builds, filters and groups the rows.
//
// A written Tickle opens the edit screen (/create with its entryId, the
// same push as EntryCard's Edit); every other row is view only. Each row
// starts with the 10dp colour dot (components/ExploreDot.js). Flat: no
// shadow, no glow, no animation (so nothing for Reduce motion to cut).

import { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, TouchableOpacity } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../lib/theme';
import { localDateString } from '../lib/week';
import { loadMomentsRange } from '../lib/exploreCalendarData';
import { loadOwnEntries } from '../lib/stashEntries';
import {
  STASH_FILTERS, filterLabel, momentRange, buildRows, filterRows, groupByDay, rowLabel,
} from '../lib/exploreStash';
import ExploreDot, { rowSubtitle } from './ExploreDot';
import CornerNav from './CornerNav';
import WallpaperBackground from './WallpaperBackground';
import { VIBE_COLOURS, TEXT, CONTROL, TAP } from './exploreCalendarStyle';

const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 16;
// Chip colours: a picked chip is filled (cream text), the others are
// outlined (text in the chip's colour) and lighter in weight, so the
// pick never rests on colour alone.
const CHIP_FILL = '#FFFDF7';
const CHIP_TEXT_ON = '#FFF8EC';
const CHIP_COLOURS = { all: TEXT, ...VIBE_COLOURS };

export const TITLE = 'Tickle Stash';
export const EMPTY_LINE = 'Nothing here.';
export const LOAD_ERROR_LINE = "Couldn't load your Stash. Pull down to try again.";

function openEntry(entryId) {
  router.push({ pathname: '/create', params: { entryId } });
}

function Row({ row }) {
  const body = (
    <>
      <ExploreDot moment={row.dot} style={styles.dot} />
      <View style={styles.card}>
        <Text style={styles.cardTitle} maxFontSizeMultiplier={1.3} numberOfLines={2}>{row.title}</Text>
        {!!row.subtitle && <Text style={styles.cardSubtitle} maxFontSizeMultiplier={1.3}>{row.subtitle}</Text>}
      </View>
    </>
  );
  if (row.kind === 'note') {
    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => openEntry(row.entryId)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={rowLabel(row)}
        accessibilityHint="Opens it to edit"
      >
        {body}
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.row} accessible accessibilityLabel={rowLabel(row)}>
      {body}
    </View>
  );
}

// userId: the signed-in user.
export default function ExploreStash({ userId }) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  // { status: 'loading' | 'loaded' | 'error', entries, moments, today }
  const [stash, setStash] = useState({ status: 'loading', entries: [], moments: [], today: null });
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);
  // A late answer from an older read is dropped.
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const request = ++requestRef.current;
    const today = localDateString(0);
    const { from, to } = momentRange(today);
    const [own, moments] = await Promise.all([loadOwnEntries(userId), loadMomentsRange(userId, from, to)]);
    if (request !== requestRef.current) return;
    if (own.error || moments.error) setStash((s) => ({ ...s, status: 'error', today }));
    else setStash({ status: 'loaded', entries: own.entries || [], moments: moments.moments || [], today });
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  const loaded = stash.status === 'loaded';
  const rows = useMemo(() => (loaded ? buildRows(stash.entries, stash.moments, rowSubtitle) : []), [loaded, stash.entries, stash.moments]);
  const groups = useMemo(() => groupByDay(filterRows(rows, filter), stash.today || localDateString(0)), [rows, filter, stash.today]);

  return (
    <WallpaperBackground>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 40 + tabBarHeight }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={C.rust} colors={[C.rust]} />}
      >
        <View style={styles.contentInner}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{TITLE}</Text>
            <CornerNav style={styles.cornerNavInline} />
          </View>

          <View style={styles.chips} accessibilityRole="radiogroup">
            {STASH_FILTERS.map((key) => {
              const on = filter === key;
              const colour = CHIP_COLOURS[key];
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.chip, { borderColor: colour, backgroundColor: on ? colour : CHIP_FILL }]}
                  onPress={() => setFilter(key)}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on, checked: on }}
                  accessibilityLabel={filterLabel(key)}
                >
                  <Text style={[styles.chipText, { color: on ? CHIP_TEXT_ON : colour }, on && styles.chipTextOn]} maxFontSizeMultiplier={1.3}>
                    {filterLabel(key)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {stash.status === 'loading' && <ActivityIndicator color={C.rust} style={styles.loader} />}
          {stash.status === 'error' && <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>{LOAD_ERROR_LINE}</Text>}

          {loaded && (groups.length === 0 ? (
            <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>{EMPTY_LINE}</Text>
          ) : groups.map((g) => (
            <View key={g.date} style={styles.group}>
              <Text style={styles.dayHeading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{g.heading}</Text>
              {g.rows.map((r) => <Row key={r.key} row={r} />)}
            </View>
          )))}
        </View>
      </ScrollView>
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SIDE_PADDING, alignItems: 'center' },
  contentInner: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  // Same as Rhythm's / Explore Home's title row.
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cornerNavInline: { marginBottom: 0 },
  title: { fontSize: 20, fontWeight: 'bold', color: TEXT, flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { minHeight: TAP, minWidth: TAP, paddingHorizontal: 14, borderRadius: TAP / 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '500' },
  chipTextOn: { fontWeight: '700' },
  group: { marginTop: 16 },
  dayHeading: { fontSize: 16, fontWeight: '700', color: TEXT, marginBottom: 8 },
  // Rhythm's row look (dot, title / subtitle), without the time.
  row: { flexDirection: 'row', alignItems: 'flex-start', minHeight: TAP, marginBottom: 8 },
  // The 10dp dot on the title's first line, 10dp before the text.
  dot: { marginTop: 5, marginRight: 10 },
  card: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: TEXT },
  cardSubtitle: { fontSize: 13, color: CONTROL, marginTop: 2 },
  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 16 },
  loader: { marginTop: 24 },
});
