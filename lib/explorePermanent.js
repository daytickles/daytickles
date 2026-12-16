// lib/explorePermanent.js
//
// TEMP Explore (2026-12-17): the daily permanent N&N's ("Find a reason to
// smile", "Do something nice for yourself"; lib/rnrs.js PERMANENT_NUDGES
// with daily: true). Once each local day, E&E Home puts each one on today
// in the morning as an ordinary placement, unless today already has one
// (planned, done or skipped). It then ticks, moves to the bottom when done
// and counts exactly like any planned nudge. Switching it off on Quests
// removes today's copy; it is not put back until the next day, because the
// day is remembered on this phone once everything was added.
//   explore_permanent_day_v1_<userId>  'YYYY-MM-DD' (local)
// Removed on sign-out by lib/exploreHome.js clearExploreLocal.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PERMANENT_NUDGES, fetchDayPlacements, addPlacement } from './rnrs';

export const PERMANENT_DAY_KEY_PREFIX = 'explore_permanent_day_v1_';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Pure: the daily permanent keys today still needs, given today's
// placements (any status counts as there).
export function missingDailyKeys(placements) {
  const have = new Set((placements || []).map((p) => p && p.starter_key).filter(Boolean));
  return PERMANENT_NUDGES.filter((p) => p.daily && !have.has(p.key)).map((p) => p.key);
}

// Puts the missing daily permanent N&N's on `today` (local 'YYYY-MM-DD')
// once per day. Returns true when something was added (reload the day).
// Never throws; on any failure the day isn't remembered, so the next open
// tries again.
export async function ensurePermanentToday(userId, today) {
  if (!userId || !DATE_RE.test(today || '')) return false;
  const key = PERMANENT_DAY_KEY_PREFIX + userId;
  try {
    if ((await AsyncStorage.getItem(key)) === today) return false;
    const { data, error } = await fetchDayPlacements(userId, today);
    if (error) return false;
    const missing = missingDailyKeys(data);
    let added = false;
    let failed = false;
    for (const starterKey of missing) {
      const res = await addPlacement(userId, { planDate: today, slot: 'morning', starterKey, earnsTokens: false });
      if (res.error) failed = true;
      else added = true;
    }
    if (!failed) await AsyncStorage.setItem(key, today);
    return added;
  } catch {
    return false;
  }
}
