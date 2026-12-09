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
// "Add Note" (under the chips) opens Explore's Note screen (app/explore-note.js)
// for a new private Note; a written, private Tickle's row opens it with its
// entryId. Every other row is view only (Quick Tickles, Quick Notes, goal
// steps, photo-only and public Tickles, quests, Polaroids). Each row
// starts with the 10dp colour dot (components/ExploreDot.js). Flat: no
// shadow, no glow, no animation (so nothing for Reduce motion to cut).
//
// Photos (local only, lib/exploreStashPhotos.js): after the two reads, the
// Tickles' photo links on this phone are read, so a row whose photo file is
// here has its 56dp box from its first frame (right of the text); the small
// thumbnails then fill in one at a time, newest first. The box is its own
// "Open photo" button: the full local file in components/PhotoEnlargeModal.js
// (shown only while open). A row with no photo is drawn exactly as before.
// A Polaroid row gets the same box when the photo it sent is still here
// (lib/exploreStashPhotos.js resolvePolaroidPhotos; shares made before the
// link was kept have none).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, TouchableOpacity, Image } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localDateString } from '../lib/week';
import { loadMomentsRange } from '../lib/exploreCalendarData';
import { loadOwnEntries } from '../lib/stashEntries';
import {
  STASH_FILTERS, filterLabel, momentRange, buildRows, filterRows, groupByDay, rowLabel, photoOrder,
  polaroidEventIds, polaroidRowKey, photoKey, photoKeys,
} from '../lib/exploreStash';
import { resolveStashPhotos, resolvePolaroidPhotos, fillThumbs } from '../lib/exploreStashPhotos';
import ExploreDot, { rowSubtitle } from './ExploreDot';
import CornerNav from './CornerNav';
import HintCard, { HINT_SPACING } from './HintCard';
import WallpaperBackground from './WallpaperBackground';
import PhotoEnlargeModal from './PhotoEnlargeModal';
import { VIBE_COLOURS, TEXT, CONTROL, TAP, DOT_OFF } from './exploreCalendarStyle';
// No browns in E&E (lib/exploreTheme.js).
import { EXPLORE_GREY } from '../lib/exploreTheme';

const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 16;
// Chip colours: a picked chip is filled (cream text), the others are
// outlined (text in the chip's colour) and lighter in weight, so the
// pick never rests on colour alone.
const CHIP_FILL = '#FFFDF7';
const CHIP_TEXT_ON = '#FFF8EC';
const CHIP_COLOURS = { all: TEXT, ...VIBE_COLOURS };
export const THUMB = 56;

export const TITLE = 'Tickle Stash';
export const EMPTY_LINE = 'Nothing here.';
export const LOAD_ERROR_LINE = "Couldn't load your Stash. Pull down to try again.";
export const OPEN_PHOTO_LABEL = 'Open photo';

function openEntry(entryId) {
  router.push({ pathname: '/explore-note', params: { entryId } });
}

function addNote() {
  router.push('/explore-note');
}

// photo: { filePath, thumbUri } when this row's photo file is on the phone.
function Row({ row, photo, onOpenPhoto }) {
  const body = (
    <>
      <ExploreDot moment={row.dot} style={styles.dot} />
      <View style={styles.card}>
        <Text style={styles.cardTitle} maxFontSizeMultiplier={1.3} numberOfLines={2}>{row.title}</Text>
        {!!row.subtitle && <Text style={styles.cardSubtitle} maxFontSizeMultiplier={1.3}>{row.subtitle}</Text>}
      </View>
    </>
  );
  if (photo) return <PhotoRow row={row} photo={photo} body={body} onOpenPhoto={onOpenPhoto} />;
  if (row.kind === 'note' && row.editable) {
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

// A row with its photo: the text part (an editable Note's still opens it;
// any other row's does nothing) and, to its right, the 56dp thumbnail button.
// Siblings, not nested, so each is its own target.
function PhotoRow({ row, photo, body, onOpenPhoto }) {
  const text = row.kind === 'note' && row.editable ? (
    <TouchableOpacity
      style={[styles.row, styles.rowText]}
      onPress={() => openEntry(row.entryId)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={rowLabel(row)}
      accessibilityHint="Opens it to edit"
    >
      {body}
    </TouchableOpacity>
  ) : (
    <View style={[styles.row, styles.rowText]} accessible accessibilityLabel={rowLabel(row)}>
      {body}
    </View>
  );
  return (
    <View style={styles.photoRow}>
      {text}
      <TouchableOpacity
        style={styles.thumbButton}
        onPress={() => onOpenPhoto(photo.filePath)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={OPEN_PHOTO_LABEL}
      >
        {!!photo.thumbUri && <Image source={{ uri: photo.thumbUri }} style={styles.thumb} resizeMode="cover" resizeMethod="resize" />}
      </TouchableOpacity>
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
  // Map<entryId, { photoId, filePath, thumbUri }> (lib/exploreStashPhotos.js).
  const [photos, setPhotos] = useState(() => new Map());
  // The full local file shown in the viewer, or null.
  const [enlargeUri, setEnlargeUri] = useState(null);
  // A late answer from an older read is dropped.
  const requestRef = useRef(0);
  // Leaving the screen for good stops the thumbnail queue.
  useEffect(() => () => {
    requestRef.current += 1;
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    const request = ++requestRef.current;
    const today = localDateString(0);
    const { from, to } = momentRange(today);
    const [own, moments] = await Promise.all([loadOwnEntries(userId), loadMomentsRange(userId, from, to)]);
    if (request !== requestRef.current) return;
    if (own.error || moments.error) {
      setStash((s) => ({ ...s, status: 'error', today }));
      return;
    }
    const entries = own.entries || [];
    const order = photoOrder(buildRows(entries, []));
    const found = await resolveStashPhotos(userId, order);
    if (request !== requestRef.current) return;
    // Polaroid rows: the photo each one sent, when it is still on the phone.
    // None found -> the photo map and the thumbnail order are as before.
    const allRows = buildRows(entries, moments.moments || []);
    const eventIds = polaroidEventIds(allRows);
    const sent = eventIds.length ? await resolvePolaroidPhotos(userId, eventIds) : new Map();
    if (request !== requestRef.current) return;
    for (const [eventId, p] of sent) found.set(polaroidRowKey(eventId), p);
    const thumbOrder = sent.size ? photoKeys(allRows) : order;
    setPhotos(found);
    setStash({ status: 'loaded', entries, moments: moments.moments || [], today });
    // Not awaited: the list (and a pull-to-refresh spinner) does not wait for
    // thumbnails. fillThumbs never throws.
    fillThumbs({
      userId,
      order: thumbOrder,
      photos: found,
      cancelled: () => request !== requestRef.current,
      onThumb: (id, uri) => setPhotos((prev) => {
        const p = prev.get(id);
        if (!p) return prev;
        const next = new Map(prev);
        next.set(id, { ...p, thumbUri: uri });
        return next;
      }),
    });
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={EXPLORE_GREY} colors={[EXPLORE_GREY]} />}
      >
        <View style={styles.contentInner}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{TITLE}</Text>
            <CornerNav style={styles.cornerNavInline} />
          </View>
          <HintCard hintKey="stash" userId={userId} mode="explore" pointerAlign="left" style={HINT_SPACING} />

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

          <TouchableOpacity
            style={styles.addNote}
            onPress={addNote}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Add Note"
          >
            <Text style={styles.addNoteText} maxFontSizeMultiplier={1.3}>Add Note</Text>
          </TouchableOpacity>

          {stash.status === 'loading' && <ActivityIndicator color={EXPLORE_GREY} style={styles.loader} />}
          {stash.status === 'error' && <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>{LOAD_ERROR_LINE}</Text>}

          {loaded && (groups.length === 0 ? (
            <Text style={styles.quiet} maxFontSizeMultiplier={1.3}>{EMPTY_LINE}</Text>
          ) : groups.map((g) => (
            <View key={g.date} style={styles.group}>
              <Text style={styles.dayHeading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{g.heading}</Text>
              {g.rows.map((r) => <Row key={r.key} row={r} photo={photoKey(r) != null ? photos.get(photoKey(r)) : undefined} onOpenPhoto={setEnlargeUri} />)}
            </View>
          )))}
        </View>
      </ScrollView>
      {!!enlargeUri && <PhotoEnlargeModal uri={enlargeUri} onDismiss={() => setEnlargeUri(null)} />}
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
  // "Add Note": full width, flat, filled in the title colour.
  addNote: { minHeight: TAP, borderRadius: TAP / 2, backgroundColor: TEXT, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingHorizontal: 16 },
  addNoteText: { fontSize: 16, fontWeight: '700', color: CHIP_TEXT_ON },
  group: { marginTop: 16 },
  dayHeading: { fontSize: 16, fontWeight: '700', color: TEXT, marginBottom: 8 },
  // Rhythm's row look (dot, title / subtitle), without the time.
  row: { flexDirection: 'row', alignItems: 'flex-start', minHeight: TAP, marginBottom: 8 },
  // The 10dp dot on the title's first line, 10dp before the text.
  dot: { marginTop: 5, marginRight: 10 },
  card: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: TEXT },
  cardSubtitle: { fontSize: 13, color: CONTROL, marginTop: 2 },
  // A row with a photo: the text part (the row look, flexible) and the
  // 56dp thumbnail button to its right. Flat: no shadow, no tilt.
  photoRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  rowText: { flex: 1, marginBottom: 0 },
  thumbButton: { width: THUMB, height: THUMB, borderRadius: 4, marginLeft: 10, overflow: 'hidden', backgroundColor: DOT_OFF },
  thumb: { width: THUMB, height: THUMB, borderRadius: 4 },
  quiet: { fontSize: 14, color: TEXT, textAlign: 'center', marginTop: 16 },
  loader: { marginTop: 24 },
});
