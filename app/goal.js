import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { File } from 'expo-file-system';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { C, NATURE_LABELS, withAlpha } from '../lib/theme';
import { initPinBoardDb, getPhotosForEntries } from '../lib/pinBoardDb';
import { listGoalLogs } from '../lib/goalLogs';
import { isThisWeek, toLocalDateString, DEFAULT_WEEK_START_DAY } from '../lib/week';
import PhotoEnlargeModal from '../components/PhotoEnlargeModal';
import GoalTargetCircle from '../components/GoalTargetCircle';
import NailedItRow from '../components/NailedItRow';
import WallpaperBackground from '../components/WallpaperBackground';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, MC } from '../lib/exploreTheme';

function formatEntryDate(entryDate) {
  return new Date(`${entryDate}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// Gap below each post in the list: Tickle cards and Nailed it! posts.
const ENTRY_SPACING = 12;

// The Goal summary -- reached from a row in Home's "Your Goals" card.
// Same shape as the Multickle view (app/tale.js): header, status pill,
// count line, and a simple read-only list of the Tickles tagged to this
// Goal and its Nailed it! taps (components/NailedItRow.js), newest first. Read-only for the same reason tale.js gives:
// tagging/Ripple/Share/Delete all live on the Tickle Stash's EntryCards,
// and duplicating them here wasn't worth it. Goals are private (RLS on
// goals and on the user's own private entries), so unlike tale.js
// there's no author row or follow button -- it's always your own.
export default function Goal() {
  const { session, profile } = useAuth();
  const params = useLocalSearchParams();
  const goalId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [goal, setGoal] = useState(null);
  const [entries, setEntries] = useState([]);
  const [photoUris, setPhotoUris] = useState(new Map());
  const [loading, setLoading] = useState(true);
  // A failed load reads differently from a Goal that's really gone.
  const [loadError, setLoadError] = useState(false);
  const [enlargeUri, setEnlargeUri] = useState(null);
  // This Goal's "Nailed it!" taps (goal_logs rows, lib/goalLogs.js), newest
  // first; [] when there are none or the list failed to load.
  const [nailedLogs, setNailedLogs] = useState([]);

  const loadGoal = useCallback(async () => {
    // Nothing to load -- drop straight to the "isn't available" message
    // rather than leaving the spinner up forever.
    if (!session || !goalId) {
      setGoal(null);
      setLoading(false);
      return;
    }
    setLoading(true);

    const [goalRes, entriesRes, nailedRes] = await Promise.all([
      supabase
        .from('goals')
        .select('id, label, color, earns_tokens, achieved_at, weekly_target')
        .eq('id', goalId)
        .maybeSingle(),
      supabase
        .from('tickle_entries')
        .select('id, entry_date, created_at, text_content, tickle_nature, entry_kind, media_url, quick_note')
        .eq('user_id', session.user.id)
        .eq('goal_id', goalId)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false }),
      listGoalLogs(goalId),
    ]);
    setNailedLogs(nailedRes.error ? [] : nailedRes.data || []);

    const rows = entriesRes.error ? [] : entriesRes.data || [];
    if (goalRes.error) console.warn('Goal load failed', goalRes.error);
    setLoadError(!!goalRes.error);
    setGoal(goalRes.error ? null : goalRes.data);
    setEntries(rows);

    // Local-first photo resolution, same as tale.js / home.js: this
    // device's Pin Board file if it still exists, else the entry's own
    // public media_url (only set once a photo entry has been Rippled).
    const uris = new Map();
    if (rows.length) {
      await initPinBoardDb(session.user.id);
      const localPhotos = await getPhotosForEntries(session.user.id, rows.map((e) => e.id));
      for (const e of rows) {
        const local = localPhotos.get(e.id);
        if (local && new File(local.file_path).exists) uris.set(e.id, local.file_path);
        else if (e.media_url) uris.set(e.id, e.media_url);
      }
    }
    setPhotoUris(uris);

    setLoading(false);
  }, [session, goalId]);

  useFocusEffect(
    useCallback(() => {
      loadGoal();
    }, [loadGoal])
  );

  function renderEntry(e) {
    const isPhotoOnly = e.entry_kind === 'photo_only';
    const photoUri = photoUris.get(e.id);
    return (
      <View key={e.id} style={styles.entryCard}>
        <View style={styles.entryHeader}>
          <Text style={styles.entryNature}>{NATURE_LABELS[e.tickle_nature] || ''}</Text>
          <Text style={styles.entryDate}>{formatEntryDate(e.entry_date)}</Text>
        </View>
        {!!photoUri && (
          <TouchableOpacity activeOpacity={0.85} onPress={() => setEnlargeUri(photoUri)}>
            <Image
              source={{ uri: photoUri }}
              style={isPhotoOnly ? styles.entryPhotoSquare : styles.entryPhotoStrip}
            />
          </TouchableOpacity>
        )}
        {/* A Quick Note has no text: its nudge's words (quick_note) show instead. */}
        {!isPhotoOnly && !!(e.text_content || e.quick_note) && (
          <Text style={styles.entryText}>{e.text_content || e.quick_note}</Text>
        )}
      </View>
    );
  }

  // "N Tickles" stays Tickles only; Nailed it! taps aren't Tickles.
  const count = entries.length;
  const weekStartDay = profile?.week_start_day ?? DEFAULT_WEEK_START_DAY;
  // A tap's local calendar day ('YYYY-MM-DD'), the same kind of value as
  // a Tickle's entry_date, so both use the same week boundary.
  const logDate = (l) => toLocalDateString(new Date(l.created_at));
  // This week's share of the already-loaded entries and taps -- same
  // entry_date + week_start_day boundary as Home's Goal rows and Weekly
  // Summary. Taps count toward the weekly target too.
  const weekCount =
    entries.filter((e) => isThisWeek(e.entry_date, weekStartDay)).length +
    nailedLogs.filter((l) => isThisWeek(logDate(l), weekStartDay)).length;
  // Tickles and taps in one list, newest first: by date (a Tickle's
  // entry_date, a tap's local date), then by created_at, later first.
  const timeOf = (iso) => {
    const t = Date.parse(iso);
    return Number.isNaN(t) ? 0 : t;
  };
  const items = [
    ...entries.map((e) => ({ kind: 'entry', key: `e-${e.id}`, date: e.entry_date, at: timeOf(e.created_at), entry: e })),
    ...nailedLogs.map((l) => ({ kind: 'log', key: `n-${l.id}`, date: logDate(l), at: timeOf(l.created_at), log: l })),
  ].sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  // No circle for an achieved Goal -- it's finished, and a hollow circle
  // there would read as something left undone.
  const showTarget = !!goal?.weekly_target && !goal?.achieved_at;

  return (
    <WallpaperBackground>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.backLink}>‹ Back</Text>
        </TouchableOpacity>

        {loading && !goal && <ActivityIndicator color={MC.rust} style={styles.loader} />}

        {!loading && !goal && (
          <Text style={styles.emptyText}>
            {loadError ? "Couldn't load this Goal — please try again later." : "This Goal isn't available anymore."}
          </Text>
        )}

        {!!goal && (
          <>
            <View style={styles.titleRow}>
              <View style={[styles.goalDot, { backgroundColor: goal.color }]} />
              <Text style={styles.title}>{goal.label}</Text>
            </View>

            <View style={styles.statusRow}>
              <View style={[styles.statusPill, goal.achieved_at ? styles.statusPillAchieved : styles.statusPillActive]}>
                <Text style={[styles.statusPillText, goal.achieved_at && styles.statusPillTextAchieved]}>
                  {goal.achieved_at ? 'Achieved' : 'Active'}
                </Text>
              </View>
              <Text style={styles.statusMeta}>
                {count} Tickle{count === 1 ? '' : 's'}
              </Text>
              {/* Hidden when the Tokens master switch is off, same
                  "!== false" idiom as CornerNav's showTokens. */}
              {goal.earns_tokens && profile?.tokens_enabled !== false && (
                <MaterialCommunityIcons name="circle-multiple-outline" size={14} color={C.subtext} />
              )}
              {showTarget && (
                <View style={styles.targetGroup}>
                  <GoalTargetCircle count={weekCount} target={goal.weekly_target} />
                  <Text style={styles.statusMeta}>this week</Text>
                </View>
              )}
            </View>

            <View style={styles.listTopGap} />
            {items.map((item) => (item.kind === 'log'
              ? <NailedItRow key={item.key} log={item.log} spacing={ENTRY_SPACING} />
              : renderEntry(item.entry)))}

            {!loading && items.length === 0 && (
              <Text style={styles.emptyText}>
                No Tickles tagged yet — tap the empty circle on any Tickle in your Tickle Stash to tag it here.
              </Text>
            )}
          </>
        )}
      </ScrollView>

      <PhotoEnlargeModal uri={enlargeUri} onDismiss={() => setEnlargeUri(null)} />
    </WallpaperBackground>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  content: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  backLink: { fontSize: 16, color: C.rust, marginBottom: 16 },
  loader: { marginTop: 12 },
  emptyText: { color: C.subtext, textAlign: 'center', marginTop: 24 },

  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalDot: { width: 16, height: 16, borderRadius: 8 },
  title: { fontSize: 22, fontWeight: 'bold', color: C.rustDark, flexShrink: 1 },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  statusPill: { paddingVertical: 3, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1 },
  statusPillActive: { backgroundColor: C.sparkleBg, borderColor: C.amberDark },
  statusPillAchieved: { backgroundColor: withAlpha(C.teal, 0.14), borderColor: C.teal },
  statusPillText: { fontSize: 11, fontWeight: '700', color: C.sparkleText },
  statusPillTextAchieved: { color: C.tealText },
  statusMeta: { fontSize: 12, color: C.subtext },
  targetGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  listTopGap: { height: 18 },

  entryCard: { backgroundColor: C.card, borderRadius: 16, padding: 14, marginBottom: ENTRY_SPACING },
  entryHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8,
  },
  entryNature: { fontSize: 12, fontWeight: '700', color: C.rustDark, flexShrink: 1, marginRight: 8 },
  entryDate: { fontSize: 12, color: C.subtext },
  entryPhotoStrip: {
    width: '100%', height: 140, borderRadius: 12, marginBottom: 8, backgroundColor: C.border,
  },
  entryPhotoSquare: {
    width: '100%', aspectRatio: 1, borderRadius: 12, marginBottom: 8, backgroundColor: C.border,
  },
  entryText: { fontSize: 15, color: C.text, lineHeight: 20 },
}));
