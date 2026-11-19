// lib/vibeProgress.js
//
// Pure helpers (no React) for how far each Vibe has got today and this
// week against the user's own Vibe targets. TEMPORARY home: written for
// the Explore Home (components/ExploreHome.js, slice 1).
//
// The logic is a copy of app/(tabs)/home.js (the vibe*Counts pass and
// isVibeLit / isVibeLitWeekly, around lines 1125-1163). home.js still uses
// its own copy; keep the two in step until it is switched over.
//
// Targets: profiles.daily_goal_<vibe> (migration 0033) and
// profiles.weekly_goal_<vibe> (migration 0053). null or 0 = no target set,
// which never counts as reached. Keys stay the stored tickle_nature values
// received / given / self.

import { isThisWeek, localDateString, DEFAULT_WEEK_START_DAY } from './week';

export const VIBE_KEYS = ['received', 'given', 'self'];

// Explore-only display names for the three Vibes. Labels only: stored
// values, NATURE_LABELS (lib/theme.js) and the database don't change.
export const EXPLORE_VIBE_LABELS = { received: 'Grin', given: 'Give', self: 'Glow' };

// { today: { received, given, self }, week: { ... } } from the user's own
// entries (entry_date is a local 'YYYY-MM-DD'). Other natures (Jot) are
// left out, as on Home.
export function vibeCounts(entries, weekStartDay = DEFAULT_WEEK_START_DAY, today = localDateString(0)) {
  const counts = {
    today: { received: 0, given: 0, self: 0 },
    week: { received: 0, given: 0, self: 0 },
  };
  for (const e of entries || []) {
    const nature = e?.tickle_nature;
    if (!nature || !(nature in counts.week)) continue;
    if (isThisWeek(e.entry_date, weekStartDay)) counts.week[nature]++;
    if (e.entry_date === today) counts.today[nature]++;
  }
  return counts;
}

export function dailyTarget(key, profile) {
  return profile?.[`daily_goal_${key}`] || null;
}

export function weeklyTarget(key, profile) {
  return profile?.[`weekly_goal_${key}`] || null;
}

// Same as home.js isVibeLit: today's count against the daily target.
export function isMetToday(key, profile, counts) {
  const target = dailyTarget(key, profile);
  if (!target) return false;
  return counts.today[key] >= target;
}

// Same as home.js isVibeLitWeekly: this week's count against the weekly
// target.
export function isMetThisWeek(key, profile, counts) {
  const target = weeklyTarget(key, profile);
  if (!target) return false;
  return counts.week[key] >= target;
}

// True when the Vibe has neither a daily nor a weekly target, so it can
// never fill.
export function hasNoTarget(key, profile) {
  return !dailyTarget(key, profile) && !weeklyTarget(key, profile);
}

// 'full' (this week's target reached) wins over 'half' (today's target
// reached); otherwise 'empty'. counts may be passed in to avoid
// recounting; otherwise it is worked out from entries.
export function vibeState(key, profile, entries, counts = null) {
  const c = counts || vibeCounts(entries, profile?.week_start_day ?? DEFAULT_WEEK_START_DAY);
  if (isMetThisWeek(key, profile, c)) return 'full';
  if (isMetToday(key, profile, c)) return 'half';
  return 'empty';
}

// The smallest share of an arc drawn once there is at least one Tickle,
// so a little progress is always visible.
export const MIN_VISIBLE_FRACTION = 0.12;

// How far a Vibe has got, 0..1, for the ring's inner arcs: against the
// weekly target when one is set, otherwise against the daily target,
// otherwise 0. A count above 0 is never shown as less than
// MIN_VISIBLE_FRACTION. 1 = target reached.
export function vibeFraction(key, profile, entries, counts = null) {
  const c = counts || vibeCounts(entries, profile?.week_start_day ?? DEFAULT_WEEK_START_DAY);
  const weekly = weeklyTarget(key, profile);
  const daily = dailyTarget(key, profile);
  let count = 0;
  let target = 0;
  if (weekly) {
    count = c.week[key];
    target = weekly;
  } else if (daily) {
    count = c.today[key];
    target = daily;
  }
  if (!target || count <= 0) return 0;
  const fraction = Math.min(1, count / target);
  return Math.max(fraction, MIN_VISIBLE_FRACTION);
}
