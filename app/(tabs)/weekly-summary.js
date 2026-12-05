import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Image } from 'react-native';
import { File } from 'expo-file-system';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { C, accentFor, SAVED_ENTRY_DOT_SIZE, textOn, withAlpha, darken, lighten, NATURE_ORDER, NATURE_LABELS, natureCountLabel, VIBE_COLORS, vibeIconColor, AWARD_TYPES, awardLabelFor } from '../../lib/theme';
import { currentWeekStartDate, currentWeekStartISO, currentWeekDates, localDateString, toLocalDateString, DEFAULT_WEEK_START_DAY } from '../../lib/week';
import { listGoalLogsBetween } from '../../lib/goalLogs';
import { initPinBoardDb, getPinnedPhotoCountSince, getPhotoShareCountSince, getPhotosForEntries } from '../../lib/pinBoardDb';
// TEMP Explore wording - remove before production.
import { useExploreMode } from '../../lib/modeChoice';
import { EXPLORE_VIBE_LABELS } from '../../lib/vibeProgress';
import { flagEmoji } from '../../lib/country';
import WallpaperBackground from '../../components/WallpaperBackground';
import CornerNav from '../../components/CornerNav';
// TEMP Explore "Your Week" (testers in Explore mode only) - remove before production.
import ExploreWeek from '../../components/ExploreWeek';
import HintCard, { HINT_SPACING } from '../../components/HintCard';
import NatureIcon from '../../components/NatureIcon';
import GoalTargetCircle from '../../components/GoalTargetCircle';
import AwardBadges from '../../components/AwardBadges';
import AwardHand from '../../components/AwardHand';
import { fetchAwardedEntryTypes } from '../../lib/awards';
import { countDoneSince } from '../../lib/rnrs';

// Same relative progression as the Day Dot sizes (14/18/22/26dp on the
// old My Day picker), scaled down for this row-of-7's tighter,
// smaller context -- not meant to be pixel-precise, just enough spread
// that a small pick reads visibly smaller than a large one at a glance.
const DAY_DOTS_SIZES = [9, 12, 15, 18];

// "Most liked" below is a distinct concept from the calendar-week stats
// above it -- a trailing window from today, not tied to week_start_day,
// same shape as Home's own 14-day pinned card (PINNED_WINDOW_DAYS)
// just scoped to 7 instead. Its heading says "last 7 days", not "this
// week", for that reason.
const TRAILING_WINDOW_DAYS = 7;
// The margin either side of the week for the Nailed it! taps query.
const DAY_MS = 24 * 60 * 60 * 1000;

// Bubble grid sizing -- a filled bubble's diameter scales between these
// two values based on that cell's count relative to the grid's single
// largest cell (so relative sizing is meaningful across the whole
// week x vibe grid, not just within one row or one day). A genuine
// zero gets its own small fixed grey dot (BUBBLE_EMPTY) instead of a
// tiny/invisible bubble -- deliberately smaller than any filled
// bubble and never vibe-colored, so "present but empty" reads as
// visually distinct from an unrendered cell.
const BUBBLE_MIN = 12;
const BUBBLE_MAX = 26;
const BUBBLE_EMPTY = 6;

function bubbleDiameter(count, maxCellCount) {
  return BUBBLE_MIN + (count / maxCellCount) * (BUBBLE_MAX - BUBBLE_MIN);
}

function formatWeekRange(weekStartDate) {
  // No 'Z'/timeZone override, unlike entry_date's display formatter --
  // weekStartDate is already a local calendar-date string computed on
  // this device, so it should be read back as local, not re-interpreted
  // through UTC.
  const start = new Date(`${weekStartDate}T00:00:00`);
  const end = new Date();
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}

// Same no-'Z' local-date convention as formatWeekRange -- date is
// already a local 'YYYY-MM-DD' string, read back as local.
function weekdayLabel(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
}

export default function WeeklySummary() {
  const { session, profile } = useAuth();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  // TEMP Explore wording: Grin / Give / Glow for testers in Explore only;
  // NATURE_LABELS otherwise, including while the mode is 'unknown'.
  const exploreMode = useExploreMode(session?.user?.id);
  const vibeLabels = exploreMode === 'explore' ? EXPLORE_VIBE_LABELS : NATURE_LABELS;
  const accent = accentFor(profile?.accent_theme);
  const weekStartDay = profile?.week_start_day ?? DEFAULT_WEEK_START_DAY;

  const [loading, setLoading] = useState(true);
  // Any cloud query failing: the sections still render (failed ones fall
  // back to zeros), with one line saying the numbers may be incomplete.
  const [loadError, setLoadError] = useState(false);
  const [weekEntries, setWeekEntries] = useState([]);
  const [mostLiked, setMostLiked] = useState(null);
  // The winner's photo, if it has one: its local Tickle Pics file when that
  // still exists on this device, else its Rippled copy (media_url). Same
  // order as Home's resolveLinkedPhotoUris. null = no thumbnail.
  const [mostLikedPhotoUri, setMostLikedPhotoUri] = useState(null);
  // Distinct High Five types the winner has received (awarded_entries).
  const [mostLikedAwardTypes, setMostLikedAwardTypes] = useState([]);
  const [goals, setGoals] = useState([]);
  // This week's Nailed it! taps ({ goal_id, created_at }) for the Goals
  // section; [] when there are none or the query failed (quietly).
  const [weekGoalLogs, setWeekGoalLogs] = useState([]);
  // "Given" reads straight from awards (RLS already lets the giver read
  // their own rows). "Received" can't -- awards RLS is private to the
  // giver, so there's no policy letting a recipient query it directly --
  // sourced from notifications instead, which already stores award_type
  // per-row and already allows the recipient to read their own rows.
  const [awardsGiven, setAwardsGiven] = useState([]);
  const [awardsReceived, setAwardsReceived] = useState([]);
  const [likesGiven, setLikesGiven] = useState(0);
  const [newFollowers, setNewFollowers] = useState(0);
  const [thoughtOfYouSends, setThoughtOfYouSends] = useState(0);
  const [madeMeSmileSends, setMadeMeSmileSends] = useState(0);
  const [photoCount, setPhotoCount] = useState(0);
  const [weeklySharesTotal, setWeeklySharesTotal] = useState(0);
  // 'YYYY-MM-DD' -> dot_index (0-3), one entry per day THIS week with an
  // answered (never skipped -- see the query below) Day Dots row. Skipped
  // rows are excluded at the query level, not just hidden in the render,
  // so a skip really does carry no visible trace anywhere in the app.
  // dot_index can legitimately be 0, so existence checks below use `in` /
  // `!== undefined`, never a truthiness check on the value itself.
  const [dayDotsPicks, setDayDotsPicks] = useState({});
  // Routines and Reminders tiles marked Done this week. Only done ones are
  // ever counted; skipped or not-done tiles carry no trace here.
  const [rnrsDone, setRnrsDone] = useState(0);

  const weekStartDate = currentWeekStartDate(weekStartDay);

  const loadSummary = useCallback(async () => {
    if (!session) return;
    setLoading(true);

    const weekStartISO = currentWeekStartISO(weekStartDay);
    const trailingCutoff = localDateString(TRAILING_WINDOW_DAYS - 1);

    await initPinBoardDb(session.user.id);

    const [
      weekEntriesResult,
      trailingEntriesResult,
      goalsResult,
      awardsGivenResult,
      awardsReceivedResult,
      likesGivenResult,
      followersResult,
      thoughtOfYouSharesResult,
      madeMeSmileSharesResult,
      thoughtOfYouPhotoShares,
      madeMeSmilePhotoShares,
      pinnedPhotoCount,
      weeklyTickleSharesResult,
      weeklyPhotoShareEventsResult,
      dayDotsResult,
      rnrsDoneResult,
      goalLogsResult,
    ] = await Promise.all([
      supabase
        .from('tickle_entries')
        .select('id, entry_date, text_content, like_count, tickle_nature, goal_id')
        .eq('user_id', session.user.id)
        .gte('entry_date', weekStartDate),
      supabase
        .from('tickle_entries')
        // entry_kind: a photo-only winner has no text, see mostLikedText.
        // media_url: the Rippled photo copy, for the thumbnail.
        .select('id, text_content, like_count, tickle_nature, entry_kind, media_url')
        .eq('user_id', session.user.id)
        .gte('entry_date', trailingCutoff),
      supabase.from('goals').select('*').order('created_at', { ascending: false }),
      supabase
        .from('awards')
        .select('id, award_type, created_at, tickle_entries(text_content)')
        .eq('user_id', session.user.id)
        .gte('created_at', weekStartISO),
      supabase
        .from('notifications')
        .select(
          'id, award_type, created_at, tickle_entries(text_content), profiles!notifications_actor_id_fkey(username, avatar_emoji, country)'
        )
        .eq('recipient_id', session.user.id)
        .eq('type', 'award')
        .gte('created_at', weekStartISO),
      supabase
        .from('likes')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', session.user.id)
        .gte('created_at', weekStartISO),
      supabase
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('followee_id', session.user.id)
        .gte('created_at', weekStartISO),
      supabase
        .from('tickle_shares')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', session.user.id)
        .eq('caption', 'thought_of_you')
        .gte('created_at', weekStartISO),
      supabase
        .from('tickle_shares')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', session.user.id)
        .eq('caption', 'made_me_smile')
        .gte('created_at', weekStartISO),
      getPhotoShareCountSince(session.user.id, weekStartISO, 'thought_of_you'),
      getPhotoShareCountSince(session.user.id, weekStartISO, 'made_me_smile'),
      getPinnedPhotoCountSince(session.user.id, weekStartDate),
      // All-captions weekly total for the new Shares stat card -- same
      // combined definition as Home's all-time Shares pill (tickle_shares
      // + photo_share_events, both cloud), just with a week filter added.
      // Deliberately NOT lib/pinBoardDb.js's local-only photo_shares
      // table (already used above for the caption-specific Connection
      // sentences) -- that's device-local and wouldn't survive a
      // reinstall or a second device, same correctness reasoning Home's
      // pill already established.
      supabase
        .from('tickle_shares')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', session.user.id)
        .gte('created_at', weekStartISO),
      supabase
        .from('photo_share_events')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', session.user.id)
        .gte('shared_at', weekStartISO),
      supabase
        .from('day_dots')
        .select('prompt_date, dot_index')
        .eq('user_id', session.user.id)
        .eq('status', 'answered')
        .gte('prompt_date', weekStartDate),
      countDoneSince(session.user.id, weekStartDate),
      // Nailed it! taps: 24 hours either side of [week start, now]; each
      // tap's local date is filtered below, like entry_date.
      listGoalLogsBetween(
        new Date(Date.parse(weekStartISO) - DAY_MS).toISOString(),
        new Date(Date.now() + DAY_MS).toISOString(),
      ),
    ]);

    const failed = [
      weekEntriesResult,
      trailingEntriesResult,
      goalsResult,
      awardsGivenResult,
      awardsReceivedResult,
      likesGivenResult,
      followersResult,
      thoughtOfYouSharesResult,
      madeMeSmileSharesResult,
      weeklyTickleSharesResult,
      weeklyPhotoShareEventsResult,
      dayDotsResult,
      rnrsDoneResult,
    ].filter((r) => r?.error);
    if (failed.length) console.warn('Weekly Summary: some queries failed', failed.map((r) => r.error));
    setLoadError(failed.length > 0);

    if (!weekEntriesResult.error) setWeekEntries(weekEntriesResult.data || []);

    // Not in `failed` above: a failed tap load just shows no taps, without
    // the "may be incomplete" line. The same comparison as the week's
    // entries (entry_date >= weekStartDate), on each tap's local date.
    setWeekGoalLogs(
      goalLogsResult?.error
        ? []
        : (goalLogsResult?.data || []).filter((l) => toLocalDateString(new Date(l.created_at)) >= weekStartDate)
    );

    if (!trailingEntriesResult.error) {
      // Same rule as Home's own pinned/spotlightEntries logic
      // (app/(tabs)/home.js) -- My Day (day_journal) entries are eligible
      // here now, same as any other Tickle. An entry with 0 likes is
      // still never a meaningful "most liked" pick (this app's existing
      // no-gap-shaming pattern, e.g. Day Dots' own unanswered-day
      // handling).
      const best = (trailingEntriesResult.data || [])
        .filter((e) => e.like_count > 0)
        .reduce((b, e) => (!b || e.like_count > b.like_count ? e : b), null);
      setMostLiked(best);

      let photoUri = null;
      if (best) {
        try {
          const local = (await getPhotosForEntries(session.user.id, [best.id])).get(best.id);
          photoUri = local && new File(local.file_path).exists ? local.file_path : best.media_url || null;
        } catch {
          photoUri = best.media_url || null;
        }
      }
      setMostLikedPhotoUri(photoUri);

      // High Five types on the winner, for the badge on its likes line.
      // Not part of `failed` above: a failed read just shows no badge.
      let awardTypes = [];
      if (best) {
        try {
          awardTypes = (await fetchAwardedEntryTypes([best.id])).get(best.id) || [];
        } catch {
          awardTypes = [];
        }
      }
      setMostLikedAwardTypes(awardTypes);
    }

    if (!goalsResult.error) setGoals(goalsResult.data || []);
    if (!awardsGivenResult.error) setAwardsGiven(awardsGivenResult.data || []);
    if (!awardsReceivedResult.error) setAwardsReceived(awardsReceivedResult.data || []);
    if (!likesGivenResult.error) setLikesGiven(likesGivenResult.count || 0);
    if (!followersResult.error) setNewFollowers(followersResult.count || 0);

    const cloudThoughtOfYou = thoughtOfYouSharesResult.error ? 0 : (thoughtOfYouSharesResult.count || 0);
    setThoughtOfYouSends(cloudThoughtOfYou + (thoughtOfYouPhotoShares || 0));

    const cloudMadeMeSmile = madeMeSmileSharesResult.error ? 0 : (madeMeSmileSharesResult.count || 0);
    setMadeMeSmileSends(cloudMadeMeSmile + (madeMeSmilePhotoShares || 0));

    setPhotoCount(pinnedPhotoCount || 0);

    const weeklyTickleShares = weeklyTickleSharesResult.error ? 0 : (weeklyTickleSharesResult.count || 0);
    const weeklyPhotoShareEvents = weeklyPhotoShareEventsResult.error ? 0 : (weeklyPhotoShareEventsResult.count || 0);
    setWeeklySharesTotal(weeklyTickleShares + weeklyPhotoShareEvents);

    if (!dayDotsResult.error) {
      setDayDotsPicks(Object.fromEntries((dayDotsResult.data || []).map((row) => [row.prompt_date, row.dot_index])));
    }

    if (!rnrsDoneResult.error) setRnrsDone(rnrsDoneResult.count || 0);

    setLoading(false);
  }, [session, weekStartDay, weekStartDate]);

  useFocusEffect(
    useCallback(() => {
      loadSummary();
    }, [loadSummary])
  );

  // TEMP Explore "Your Week" - remove before production. After every hook
  // above, so the hook order never changes (as app/(tabs)/calendar.js does).
  // 'unknown': a spinner while the choice is read; 'explore': the Explore
  // page (components/ExploreWeek.js); anything else carries on to the
  // screen below, unchanged.
  if (exploreMode === 'unknown') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }
  if (exploreMode === 'explore') {
    return <ExploreWeek userId={session?.user?.id} weekStartDay={weekStartDay} />;
  }

  const weeklyTickles = weekEntries.length;

  // Skip High Fives of a type this build doesn't know (one added by a
  // newer build) rather than crashing on AWARD_TYPES[...].color.
  const knownAwardsReceived = awardsReceived.filter((n) => AWARD_TYPES[n.award_type]);
  const knownAwardsGiven = awardsGiven.filter((a) => AWARD_TYPES[a.award_type]);

  // Same formula as VibeCard's own corner dot -- also the exact formula
  // Home's old (pre-redesign) streak-card sunburst used, tinted from
  // the user's accent color rather than a fixed vibe color. One shared
  // value since all three cards below share the same accent fill.
  const weeklyStatDotColor = withAlpha(lighten(accent.card, 0.5), 0.4);

  // Per-day-per-vibe breakdown for the rhythm chart -- weekEntries is
  // already scoped to this week (see loadSummary's query), so this is
  // just a client-side grouping pass, same reuse-what's-already-loaded
  // shape as Home's own vibe-card counts. Day order follows the
  // person's own week_start_day (Settings > "Week starts on"), not a
  // hardcoded Mon-Sun layout, matching every other "this week" concept
  // in the app.
  const weekDates = currentWeekDates(weekStartDay);
  const dayTotals = Object.fromEntries(weekDates.map((d) => [d, { received: 0, given: 0, self: 0 }]));
  // Only the three Vibes have a row in this grid -- a My Day entry would
  // otherwise create a stray NaN `day_journal` key on its day.
  for (const e of weekEntries) {
    if (NATURE_ORDER.includes(e.tickle_nature) && dayTotals[e.entry_date]) {
      dayTotals[e.entry_date][e.tickle_nature]++;
    }
  }
  const natureCounts = weekDates.reduce(
    (totals, d) => ({
      received: totals.received + dayTotals[d].received,
      given: totals.given + dayTotals[d].given,
      self: totals.self + dayTotals[d].self,
    }),
    { received: 0, given: 0, self: 0 }
  );
  // My Day isn't a Vibe row (NATURE_ORDER stays the three Vibes), but it
  // does count in the Tickles total above -- this note under the pills
  // explains the difference, and keeps the section on a My-Day-only week.
  const myDayCount = weekEntries.filter((e) => e.tickle_nature === 'day_journal').length;
  const hasVibes = natureCounts.received > 0 || natureCounts.given > 0 || natureCounts.self > 0 || myDayCount > 0;

  // Single largest cell across the whole grid (all 7 days x 3 vibes) --
  // avoids a div-by-zero on a vibe-free week. daily_total_goal isn't
  // read here: the bubble grid doesn't visualize the goal line (still
  // configurable in Settings, just not shown on this view for now).
  const maxCellCount = Math.max(1, ...weekDates.flatMap((d) => NATURE_ORDER.map((key) => dayTotals[d][key])));

  const activeGoals = goals.filter((g) => !g.achieved_at);
  const achievedThisWeek = goals.filter((g) => g.achieved_at && g.achieved_at >= currentWeekStartISO(weekStartDay));
  // Only Goals with at least one Tickle or Nailed it! tap this week -- a 0
  // is never listed. A Goal with a weekly target (goals.weekly_target,
  // migration 0072) gets the same GoalTargetCircle as Home/goal.js, same
  // week boundary; the circle and "reached" count Tickles + taps, as on
  // Home and the Goal screen. tickles and taps are kept apart for the
  // sentence, so taps are never called Tickles. Target-reached Goals sort
  // first (stable, so the rest keep their order).
  const goalProgress = activeGoals
    .map((goal) => {
      const tickles = weekEntries.filter((e) => e.goal_id === goal.id).length;
      const taps = weekGoalLogs.filter((l) => l.goal_id === goal.id).length;
      const count = tickles + taps;
      const target = goal.weekly_target;
      return { goal, count, tickles, taps, target, reached: !!target && count >= target };
    })
    .filter(({ count }) => count > 0)
    .sort((a, b) => Number(b.reached) - Number(a.reached));

  // A photo-only Tickle has no text, so it shows its Vibe's name instead
  // of an empty line (no thumbnail here, same as Home's text fallback).
  const mostLikedText =
    mostLiked?.entry_kind === 'photo_only'
      ? vibeLabels[mostLiked.tickle_nature] || 'Photo Tickle'
      : mostLiked?.text_content;

  const hasConnection = likesGiven > 0 || newFollowers > 0 || thoughtOfYouSends > 0 || madeMeSmileSends > 0;
  const hasDayDots = weekDates.some((d) => dayDotsPicks[d] !== undefined);

  return (
    <WallpaperBackground>
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: styles.content.paddingBottom + tabBarHeight },
        ]}
      >
        <View style={styles.titleRow}>
          <Text style={styles.title}>Your Week</Text>
          <CornerNav style={styles.cornerNavInline} />
        </View>
        <Text style={styles.weekRange}>{formatWeekRange(weekStartDate)}</Text>
        <HintCard hintKey="your-week" userId={session?.user?.id} mode={exploreMode} style={HINT_SPACING} />
        {!loading && loadError && (
          <Text style={styles.loadErrorText}>Some of this week's numbers couldn't load — please try again later.</Text>
        )}

        {loading ? (
          <ActivityIndicator color={C.rust} style={styles.loader} />
        ) : (
          <>
            <View style={styles.weeklyStatsRow}>
              <View style={[styles.weeklyStatCard, { backgroundColor: accent.card }]}>
                <View style={[styles.weeklyStatDot, { backgroundColor: weeklyStatDotColor }]} />
                <Text style={[styles.weeklyStatNumber, { color: textOn(accent.card) }]}>{weeklyTickles}</Text>
                <Text style={[styles.weeklyStatLabel, { color: textOn(accent.card) }]}>Tickles</Text>
              </View>
              <View style={[styles.weeklyStatCard, { backgroundColor: accent.card }]}>
                <View style={[styles.weeklyStatDot, { backgroundColor: weeklyStatDotColor }]} />
                <Text style={[styles.weeklyStatNumber, { color: textOn(accent.card) }]}>{likesGiven}</Text>
                {/* Deliberately not shortened to "Likes" -- dropping
                    "given" would lose the given/received distinction
                    the app is careful about elsewhere (e.g. Home's own
                    received/given/self vibes). Left to wrap to 2 lines
                    at this card width instead. */}
                <Text style={[styles.weeklyStatLabel, { color: textOn(accent.card) }]}>Likes given</Text>
              </View>
              <View style={[styles.weeklyStatCard, { backgroundColor: accent.card }]}>
                <View style={[styles.weeklyStatDot, { backgroundColor: weeklyStatDotColor }]} />
                <Text style={[styles.weeklyStatNumber, { color: textOn(accent.card) }]}>{weeklySharesTotal}</Text>
                <Text style={[styles.weeklyStatLabel, { color: textOn(accent.card) }]}>Shares</Text>
              </View>
            </View>

            {mostLiked && (
              <>
                <Text style={[styles.sectionLabel, styles.pinnedSectionLabel]}>Most liked, last 7 days</Text>
                <TouchableOpacity
                  style={styles.entryCard}
                  activeOpacity={0.8}
                  onPress={() =>
                    router.push({ pathname: '/feed', params: { tab: 'mine', highlightEntry: mostLiked.id } })
                  }
                >
                  <View style={styles.entryRow}>
                    <View
                      style={[
                        styles.vibeIconSlot,
                        {
                          width: SAVED_ENTRY_DOT_SIZE,
                          height: SAVED_ENTRY_DOT_SIZE,
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                      ]}
                    >
                      {!!VIBE_COLORS[mostLiked.tickle_nature] && (
                        <NatureIcon
                          nature={mostLiked.tickle_nature}
                          size={SAVED_ENTRY_DOT_SIZE}
                          color={vibeIconColor(mostLiked.tickle_nature)}
                        />
                      )}
                      {/* A Jot (day_journal) can win this pick now that it's
                          no longer excluded above -- the same deliberately-
                          not-a-Vibe quill as EntryCard.js/home.js, through
                          NatureIcon. */}
                      {mostLiked.tickle_nature === 'day_journal' && (
                        <NatureIcon nature="day_journal" size={SAVED_ENTRY_DOT_SIZE} color={C.rust} />
                      )}
                    </View>
                    <View style={styles.entryBody}>
                      <Text style={styles.entryText} numberOfLines={2}>{mostLikedText}</Text>
                      <View style={styles.entryLikesRow}>
                        <Text style={styles.entryLikes}>
                          {mostLiked.like_count} {mostLiked.like_count === 1 ? 'like' : 'likes'}
                        </Text>
                        {/* Each icon is its own touchable, so tapping it
                            shows its label without opening the Tickle. */}
                        <AwardBadges types={mostLikedAwardTypes} tooltipAlign="left" style={styles.mostLikedBadges} />
                      </View>
                    </View>
                    {/* A file or link that won't load just drops the
                        thumbnail, leaving today's text-only card. */}
                    {!!mostLikedPhotoUri && (
                      <Image
                        source={{ uri: mostLikedPhotoUri }}
                        style={styles.mostLikedThumb}
                        onError={() => setMostLikedPhotoUri(null)}
                      />
                    )}
                  </View>
                </TouchableOpacity>
              </>
            )}

            {hasVibes && (
              <>
                <Text style={styles.sectionLabel}>Weekly Vibes</Text>
                <View style={styles.rhythmTotalsRow}>
                  {NATURE_ORDER.map((key) => (
                    <View
                      key={key}
                      style={[
                        styles.rhythmTotalPill,
                        { backgroundColor: withAlpha(VIBE_COLORS[key], 0.14), borderColor: VIBE_COLORS[key] },
                      ]}
                    >
                      <NatureIcon nature={key} size={13} color={darken(VIBE_COLORS[key], 0.3)} />
                      <Text style={styles.rhythmTotalText}>{natureCounts[key]}</Text>
                    </View>
                  ))}
                </View>
                {myDayCount > 0 && (
                  <View
                    style={styles.myDayNoteRow}
                    accessible
                    accessibilityLabel={`${myDayCount} ${natureCountLabel('day_journal', myDayCount)} this week, not counted in the three Vibes above`}
                  >
                    <NatureIcon nature="day_journal" size={13} color={vibeIconColor('day_journal')} />
                    <Text style={styles.myDayNoteText}>+ {myDayCount} {natureCountLabel('day_journal', myDayCount)}</Text>
                  </View>
                )}
                <View style={styles.rhythmGridWrap}>
                  <View style={styles.rhythmHeaderRow}>
                    <View style={styles.rhythmRowLabelSpacer} />
                    {weekDates.map((date) => (
                      <Text key={date} style={styles.rhythmDayLabel}>{weekdayLabel(date)}</Text>
                    ))}
                  </View>
                  {NATURE_ORDER.map((key) => (
                    <View key={key} style={styles.rhythmGridRow}>
                      <View style={styles.rhythmRowLabel}>
                        <NatureIcon nature={key} size={16} color={vibeIconColor(key)} />
                      </View>
                      {weekDates.map((date) => {
                        const count = dayTotals[date][key];
                        const size = bubbleDiameter(count, maxCellCount);
                        return (
                          <View key={date} style={styles.rhythmDayCell}>
                            {count > 0 ? (
                              <View
                                style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: VIBE_COLORS[key] }}
                              />
                            ) : (
                              <View style={styles.rhythmEmptyDot} />
                            )}
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
                <View style={styles.rhythmLegendRow}>
                  {NATURE_ORDER.map((key) => (
                    <View key={key} style={styles.rhythmLegendItem}>
                      <View style={[styles.rhythmLegendDot, { backgroundColor: VIBE_COLORS[key] }]} />
                      <Text style={styles.rhythmLegendText}>{vibeLabels[key]}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {hasDayDots && (
              <>
                <Text style={styles.sectionLabel}>Day Dots</Text>
                <View style={styles.dayDotsGridWrap}>
                  <View style={styles.dayDotsRow}>
                    {weekDates.map((date) => {
                      const dotIndex = dayDotsPicks[date];
                      const size = dotIndex !== undefined ? DAY_DOTS_SIZES[dotIndex] : null;
                      return (
                        <View key={date} style={styles.dayDotsCell}>
                          {size !== null ? (
                            <View
                              style={[
                                styles.dayDotsDot,
                                {
                                  width: size, height: size, borderRadius: size / 2,
                                  backgroundColor: withAlpha(accent.card, 0.22), borderColor: darken(accent.card, 0.15),
                                },
                              ]}
                            />
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                  <View style={styles.dayDotsLabelRow}>
                    {weekDates.map((date) => (
                      <Text key={date} style={styles.dayDotsDayLabel}>{weekdayLabel(date)}</Text>
                    ))}
                  </View>
                </View>
              </>
            )}

            {rnrsDone > 0 && (
              <>
                <Text style={styles.sectionLabel}>Nudges & Notes</Text>
                <View style={styles.rnrsCard}>
                  <Text style={styles.rnrsCardText}>
                    You did {rnrsDone} {rnrsDone === 1 ? 'Nudge or Note' : 'Nudges & Notes'} this week.
                  </Text>
                </View>
              </>
            )}

            {hasConnection && (
              <>
                <Text style={styles.sectionLabel}>Connection</Text>
                {likesGiven > 0 && (
                  <View style={styles.connectionCard}>
                    <View style={styles.connectionDot} />
                    <Text style={styles.connectionCardText}>
                      You gave {likesGiven} {likesGiven === 1 ? 'like' : 'likes'} this week.
                    </Text>
                  </View>
                )}
                {newFollowers > 0 && (
                  <View style={styles.connectionCard}>
                    <View style={styles.connectionDot} />
                    <Text style={styles.connectionCardText}>
                      You gained {newFollowers} new {newFollowers === 1 ? 'follower' : 'followers'} this week.
                    </Text>
                  </View>
                )}
                {thoughtOfYouSends > 0 && (
                  <View style={styles.connectionCard}>
                    <View style={styles.connectionDot} />
                    <Text style={styles.connectionCardText}>
                      You thought of someone {thoughtOfYouSends} {thoughtOfYouSends === 1 ? 'time' : 'times'}.
                    </Text>
                  </View>
                )}
                {madeMeSmileSends > 0 && (
                  <View style={styles.connectionCard}>
                    <View style={styles.connectionDot} />
                    <Text style={styles.connectionCardText}>
                      You shared your smile {madeMeSmileSends} {madeMeSmileSends === 1 ? 'time' : 'times'}.
                    </Text>
                  </View>
                )}
              </>
            )}

            {(achievedThisWeek.length > 0 || goalProgress.length > 0) && (
              <>
                <Text style={styles.sectionLabel}>Goals</Text>
                {achievedThisWeek.map((g) => (
                  <View
                    key={g.id}
                    style={[styles.goalCard, { backgroundColor: withAlpha(g.color, 0.14), borderColor: g.color }]}
                  >
                    <View style={[styles.goalDot, { backgroundColor: g.color }]} />
                    <Text style={styles.goalText}>🎉 Achieved "{g.label}" this week</Text>
                  </View>
                ))}
                {goalProgress.map(({ goal, count, tickles: tickleCount, taps, target, reached }) => {
                  const tickles = tickleCount === 1 ? 'tickle' : 'tickles';
                  // With no taps, the same sentences as before. count <
                  // target only when target >= 2, so "tickles" is always
                  // right in the "N of T" form.
                  let sentence;
                  if (taps === 0) {
                    sentence = !target
                      ? `${count} ${tickles} toward "${goal.label}"`
                      : reached
                        ? `Weekly target reached for "${goal.label}" (${count} ${tickles})`
                        : `${count} of ${target} tickles toward "${goal.label}"`;
                  } else {
                    // With taps, Tickles and taps are named separately; the
                    // "N of T" total has no noun, since it mixes both.
                    const tapText = `${taps} Nailed it! ${taps === 1 ? 'tap' : 'taps'}`;
                    const breakdown = tickleCount > 0 ? `${tickleCount} ${tickles}, ${tapText}` : tapText;
                    sentence = !target
                      ? (tickleCount > 0
                        ? `${tickleCount} ${tickles} and ${tapText} toward "${goal.label}"`
                        : `${tapText} toward "${goal.label}"`)
                      : reached
                        ? `Weekly target reached for "${goal.label}" (${breakdown})`
                        : `${count} of ${target} toward "${goal.label}" (${breakdown})`;
                  }
                  return (
                    // With a target, the circle is accessible={false} and
                    // the card speaks the whole sentence -- same pattern as
                    // Home's Goal pill.
                    <View
                      key={goal.id}
                      style={[styles.goalCard, { backgroundColor: withAlpha(goal.color, 0.14), borderColor: goal.color }]}
                      accessible={!!target}
                      accessibilityLabel={target ? sentence : undefined}
                    >
                      {target ? (
                        <GoalTargetCircle count={count} target={target} size={20} accessible={false} />
                      ) : (
                        <View style={[styles.goalDot, { backgroundColor: goal.color }]} />
                      )}
                      <Text style={styles.goalText}>{sentence}</Text>
                    </View>
                  );
                })}
              </>
            )}

            {(knownAwardsReceived.length > 0 || knownAwardsGiven.length > 0) && (
              <>
                <Text style={styles.sectionLabel}>High Fives</Text>
                {knownAwardsReceived.map((n) => {
                  const award = AWARD_TYPES[n.award_type];
                  const label = awardLabelFor(n.award_type);
                  const flag = n.profiles?.country ? ` ${flagEmoji(n.profiles.country)}` : '';
                  const actorName = n.profiles?.username ? `${n.profiles.username}${flag}` : 'Someone';
                  return (
                    <View
                      key={n.id}
                      style={[styles.awardCard, { backgroundColor: withAlpha(award.color, 0.14), borderColor: award.color }]}
                    >
                      <AwardHand size={16} color={award.color} />
                      <Text style={styles.awardText} numberOfLines={2}>
                        {actorName} high-fived you: "{label}"
                        {n.tickle_entries?.text_content ? `\n${n.tickle_entries.text_content}` : ''}
                      </Text>
                    </View>
                  );
                })}
                {knownAwardsGiven.map((a) => {
                  const award = AWARD_TYPES[a.award_type];
                  const label = awardLabelFor(a.award_type);
                  return (
                    <View
                      key={a.id}
                      style={[styles.awardCard, { backgroundColor: withAlpha(award.color, 0.14), borderColor: award.color }]}
                    >
                      <AwardHand size={16} color={award.color} />
                      <Text style={styles.awardText} numberOfLines={2}>
                        You high-fived: "{label}"
                        {a.tickle_entries?.text_content ? `\n${a.tickle_entries.text_content}` : ''}
                      </Text>
                    </View>
                  );
                })}
              </>
            )}

            {photoCount > 0 && (
              <>
                <Text style={styles.sectionLabel}>Tickle Pics</Text>
                <View style={styles.pinBoardCard}>
                  <Text style={styles.pinBoardCardText}>
                    You added {photoCount} {photoCount === 1 ? 'photo' : 'photos'} to your Tickle Pics this week.
                  </Text>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  // Same title row as the Calendar's: the title (wraps to a second line
  // if it doesn't fit) and the CornerNav icons on the right. No bottom
  // margin: the week range under it keeps the gap the title had.
  titleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  // Cancels CornerNav's own marginBottom inside titleRow (as on Calendar).
  cornerNavInline: { marginBottom: 0 },
  title: { fontSize: 22, fontWeight: 'bold', color: C.rustDark, flexShrink: 1 },
  weekRange: { fontSize: 13, color: C.subtext, marginTop: 2, marginBottom: 20 },
  loader: { marginTop: 40 },
  loadErrorText: { fontSize: 13, color: C.error, marginTop: -12, marginBottom: 16 },

  weeklyStatsRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  // Card shape and corner-dot sizing both reused from VibeCard as-is
  // (borderRadius 18 + overflow hidden; 112px dot at -36/-36) -- Home's
  // and this screen's content padding are both 20, so the two screens'
  // 3-column cards land at very similar widths and the proportions
  // carry over without new math. Number/label live INSIDE the card
  // here (unlike VibeCard's external label below it) since there's
  // only one number per card, not three stacked ones needing the room.
  weeklyStatCard: {
    flex: 1, borderRadius: 18, overflow: 'hidden',
    paddingVertical: 14, alignItems: 'center',
  },
  weeklyStatDot: {
    position: 'absolute', top: -36, right: -36,
    width: 112, height: 112, borderRadius: 56,
  },
  weeklyStatNumber: { fontSize: 24, fontWeight: 'bold' },
  weeklyStatLabel: { fontSize: 12, marginTop: 2, textAlign: 'center' },

  sectionLabel: { fontSize: 14, fontWeight: '600', color: C.subtext, marginTop: 8, marginBottom: 8 },

  entryCard: {
    backgroundColor: withAlpha(C.amberDark, 0.16), borderWidth: 1.5, borderColor: C.amberDark,
    borderRadius: 16, padding: 14, marginBottom: 16,
  },
  pinnedSectionLabel: { color: C.sparkleText },
  entryRow: { flexDirection: 'row', alignItems: 'flex-start' },
  vibeIconSlot: { marginRight: 12, marginTop: 4 },
  entryBody: { flex: 1 },
  entryText: { fontSize: 15, color: C.text, lineHeight: 20 },
  entryLikesRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  entryLikes: { fontSize: 12, color: C.tealText, fontWeight: '600' },
  mostLikedBadges: { marginLeft: 8 },
  mostLikedThumb: { width: 48, height: 48, borderRadius: 8, marginLeft: 12, backgroundColor: C.border },

  // Small color-coded pill per vibe -- pill shape (borderRadius 999,
  // same as Home's stat pills) but the light-wash + border treatment
  // (withAlpha(color, 0.14) bg, border in that same color) already
  // established on this screen's own goalCard/awardCard/connectionCard,
  // not a solid fill. Icon is darkened (not the vibe's raw full-
  // saturation color, unlike awardCard's icon) -- at this small a size,
  // a lighter vibe color (e.g. the amber vibe) read as barely visible
  // against its own 14%-alpha wash; darkening keeps the per-vibe color
  // identity while restoring contrast. Number stays fixed C.text like
  // goalText/awardText, not derived from the vibe color.
  rhythmTotalsRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 14 },
  rhythmTotalPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 999, borderWidth: 1, paddingVertical: 5, paddingHorizontal: 12,
  },
  rhythmTotalText: { fontSize: 13, fontWeight: '700', color: C.text },
  // Pulled up under rhythmTotalsRow (its marginBottom is 14) so the note
  // reads as part of the totals, not a section of its own.
  myDayNoteRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    marginTop: -6, marginBottom: 14,
  },
  myDayNoteText: { fontSize: 12, color: C.subtext },

  rhythmGridWrap: {
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    paddingVertical: 12, paddingHorizontal: 10, marginBottom: 6,
  },
  rhythmHeaderRow: { flexDirection: 'row', marginBottom: 10 },
  // Matches rhythmRowLabel's width below so the day-label header lines
  // up with the bubble columns, not shifted by the row-icon column.
  rhythmRowLabelSpacer: { width: 24 },
  rhythmDayLabel: { flex: 1, fontSize: 11, color: C.subtext, textAlign: 'center' },
  rhythmGridRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  rhythmRowLabel: { width: 24, alignItems: 'center' },
  rhythmDayCell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rhythmEmptyDot: { width: BUBBLE_EMPTY, height: BUBBLE_EMPTY, borderRadius: BUBBLE_EMPTY / 2, backgroundColor: C.border },

  rhythmLegendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginBottom: 16 },
  rhythmLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rhythmLegendDot: { width: 8, height: 8, borderRadius: 4 },
  rhythmLegendText: { fontSize: 11, color: C.subtext },

  // Deliberately not the rhythm chart's rhythmEmptyDot for an
  // unanswered day -- that grey dot already means "present but zero
  // count" elsewhere on this screen; a day with no Day Dots row is a
  // different thing (no data point at all), so it renders as plain
  // empty space instead of borrowing a dot that means something else.
  dayDotsGridWrap: {
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    paddingVertical: 12, paddingHorizontal: 10, marginBottom: 16,
  },
  dayDotsRow: { flexDirection: 'row', marginBottom: 8 },
  dayDotsCell: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 24 },
  dayDotsDot: { borderWidth: 1.5 },
  dayDotsLabelRow: { flexDirection: 'row' },
  dayDotsDayLabel: { flex: 1, fontSize: 11, color: C.subtext, textAlign: 'center' },

  goalCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12,
    marginBottom: 8,
  },
  goalDot: { width: 10, height: 10, borderRadius: 5 },
  goalText: { flex: 1, fontSize: 14, color: C.text },

  awardCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12,
    marginBottom: 8,
  },
  awardText: { flex: 1, fontSize: 14, color: C.text },

  connectionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: withAlpha(C.teal, 0.14), borderWidth: 1, borderColor: C.teal,
    borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12,
    marginBottom: 8,
  },
  connectionDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.teal },
  connectionCardText: { flex: 1, fontSize: 14, color: C.tealText, lineHeight: 20 },

  // Matches the light-wash + solid-border treatment already established
  // on this screen's other section cards (entryCard/goalCard/awardCard/
  // connectionCard, see rhythmTotalPill's own comment above) -- was a
  // hardcoded solid C.sparkleBg fill, the one card on this screen not
  // built from withAlpha(borderColor, ...). Same 0.16 alpha as entryCard
  // specifically, since both share C.amberDark as their accent.
  pinBoardCard: {
    backgroundColor: withAlpha(C.amberDark, 0.16), borderWidth: 1, borderColor: C.amberDark,
    borderRadius: 16, padding: 14, marginBottom: 16,
  },
  pinBoardCardText: { fontSize: 14, color: C.sparkleText, lineHeight: 20 },
  // pinBoardCard's light-wash + solid-border card, in teal.
  rnrsCard: {
    backgroundColor: withAlpha(C.teal, 0.16), borderWidth: 1, borderColor: C.teal,
    borderRadius: 16, padding: 14, marginBottom: 16,
  },
  rnrsCardText: { fontSize: 14, color: C.tealText, lineHeight: 20 },
});
