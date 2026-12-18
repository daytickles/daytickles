// lib/exploreCalendarData.js
//
// TEMPORARY (closed testing) -- Explore Calendar, step 1. The reads behind
// components/ExploreCalendar.js. Read only: nothing here writes.
//
// loadMonthMoments reads the six moment sources for a month, plus the
// LOOKBACK_DAYS before it (so "days in a row" can run back past the 1st),
// and turns them into moments (lib/exploreMoments.js buildMoments).
// loadMonthTokens adds up the tokens earned in a month from token_events.
// Both return { ..., error } and never throw.
//
// Column names are from the migrations: rnr_placements 0078 (+ rnr_tiles),
// tickle_entries 0001 (+ goal_id 0002, entry_kind 0055, quick_note and
// rnr_placement_id 0084), goal_logs 0083, tracker_ratings / trackers 0081
// (+ unit_plural 0085), quick_quests 0082 (+ pssst 0089), polaroid_share_events 0064,
// token_events 0065. Every table is own-rows only for select.
// Plain Quick Tickles (tickle_entries, entry_kind 0055) are the seventh
// source; pinned_entries 0086 and the phone's Pin Board links
// (lib/pinBoardDb.js) only remove rows from it.
//
// Dates: date columns (plan_date, entry_date, day) are local 'YYYY-MM-DD'
// already. Timestamp columns are filtered by the local midnights of the
// range, converted to instants, so a moment at 23:30 local lands on the
// right day.

import { supabase } from './supabase';
import { parseLocalDateString, toLocalDateString } from './week';
import { buildMoments } from './exploreMoments';
import { placementLabel } from './rnrs';
import { fetchTokenBalance, fetchWishlistItems } from './tokens';
import { loadSenseQuestTexts } from './exploreSenses';

export const LOOKBACK_DAYS = 40;
// Per source, per load. A month plus 40 days is far below this for one
// person; if a source ever hits it, the oldest days in the window may be
// missing some moments.
export const ROW_LIMIT = 1000;

function addDays(dateStr, days) {
  const d = parseLocalDateString(dateStr);
  return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

// The instant of a local date's midnight.
function localMidnightIso(dateStr) {
  return parseLocalDateString(dateStr).toISOString();
}

// startDate..endDate (local 'YYYY-MM-DD', both included) as instants:
// [start midnight, the midnight after endDate).
function instantRange(startDate, endDate) {
  return { from: localMidnightIso(startDate), to: localMidnightIso(addDays(endDate, 1)) };
}

// Entry ids linked to a Pin Board photo on this phone (lib/pinBoardDb.js,
// local SQLite, never on the server). Required here, not at the top, so
// the SQLite module loads only when a Quick Tickle needs the check.
// Best-effort: no Pin Board yet, or any failure, = no links.
async function linkedPhotoEntryIds(userId) {
  try {
    // eslint-disable-next-line global-require
    const { getAllLinkedEntryIds } = require('./pinBoardDb');
    const ids = await getAllLinkedEntryIds(userId);
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function firstError(results) {
  return results.find((r) => r && r.error)?.error || null;
}

// Moments for monthStartISO..monthEndISO (local dates), plus LOOKBACK_DAYS
// before. Returns { moments, rangeStart, error }.
export async function loadMonthMoments(userId, monthStartISO, monthEndISO) {
  if (!userId) return { moments: [], rangeStart: monthStartISO, error: new Error('Not signed in') };
  const rangeStart = addDays(monthStartISO, -LOOKBACK_DAYS);
  const { moments, error } = await readMoments(userId, rangeStart, monthEndISO);
  return { moments, rangeStart, error };
}

// Moments for fromISO..toISO (local dates, both included) only - no
// lookback (Explore Home's ring and circles: this week so far). Same six
// sources and rules as loadMonthMoments. Returns { moments, error }.
export async function loadMomentsRange(userId, fromISO, toISO) {
  if (!userId) return { moments: [], error: new Error('Not signed in') };
  return readMoments(userId, fromISO, toISO);
}

// The six reads + the kept-Tickle read for startISO..endISO (local dates,
// both included), turned into moments. Shared by both loaders above.
// Returns { moments, error }; never throws.
async function readMoments(userId, startISO, endISO) {
  // Kept as the original names so the query block is the same code.
  const rangeStart = startISO;
  const monthEndISO = endISO;
  const { from, to } = instantRange(rangeStart, monthEndISO);
  try {
    const results = await Promise.all([
      supabase
        .from('rnr_placements')
        .select('id, plan_date, slot, tile_id, starter_key, status, done_at, created_at, rnr_tiles(label)')
        .eq('user_id', userId)
        .eq('status', 'done')
        .gte('plan_date', rangeStart)
        .lte('plan_date', monthEndISO)
        .limit(ROW_LIMIT),
      supabase
        .from('tickle_entries')
        .select('id, entry_date, created_at, tickle_nature, quick_note, rnr_placement_id')
        .eq('user_id', userId)
        .not('quick_note', 'is', null)
        .gte('entry_date', rangeStart)
        .lte('entry_date', monthEndISO)
        .limit(ROW_LIMIT),
      supabase
        .from('tickle_entries')
        .select('id, entry_date, created_at, tickle_nature, goal_id, entry_kind, text_content, quick_note, goals(label)')
        .eq('user_id', userId)
        .not('goal_id', 'is', null)
        .is('text_content', null)
        .is('quick_note', null)
        .eq('entry_kind', 'text')
        .gte('entry_date', rangeStart)
        .lte('entry_date', monthEndISO)
        .limit(ROW_LIMIT),
      supabase
        .from('goal_logs')
        .select('id, goal_id, created_at, goals(label)')
        .eq('user_id', userId)
        .gte('created_at', from)
        .lt('created_at', to)
        .limit(ROW_LIMIT),
      supabase
        .from('tracker_ratings')
        .select('id, tracker_id, day, value, created_at, updated_at, trackers(name, method, unit, unit_plural)')
        .eq('user_id', userId)
        .gte('day', rangeStart)
        .lte('day', monthEndISO)
        .limit(ROW_LIMIT),
      supabase
        .from('quick_quests')
        .select('id, created_at, kind, prompt_key, kept_entry_id, pssst, own_text')
        .eq('user_id', userId)
        .gte('created_at', from)
        .lt('created_at', to)
        .limit(ROW_LIMIT),
      supabase
        .from('polaroid_share_events')
        .select('id, caption, created_at')
        .eq('user_id', userId)
        .gte('created_at', from)
        .lt('created_at', to)
        .limit(ROW_LIMIT),
      // Plain Quick Tickles (lib/exploreMoments.js isPlainQuickTickle):
      // text-less written Tickles with no goal, Quick Note, placement or
      // photo. entry_date is a local date already.
      supabase
        .from('tickle_entries')
        .select('id, entry_date, created_at, tickle_nature, entry_kind, text_content, goal_id, quick_note, rnr_placement_id, media_url, local_photo_filename')
        .eq('user_id', userId)
        .eq('entry_kind', 'text')
        .is('text_content', null)
        .is('goal_id', null)
        .is('quick_note', null)
        .is('rnr_placement_id', null)
        .is('media_url', null)
        .is('local_photo_filename', null)
        .gte('entry_date', rangeStart)
        .lte('entry_date', monthEndISO)
        .limit(ROW_LIMIT),
    ]);
    const error = firstError(results);
    if (error) return { moments: [], error };
    const [placements, quickNotes, goalStepEntries, goalLogs, ratings, quests, polaroids, quickRows] = results.map((r) => r.data || []);

    // The kept Tickles' Vibes, for the quests that were kept.
    const keptIds = [...new Set(quests.map((q) => q.kept_entry_id).filter(Boolean))];
    let keptEntries = [];
    if (keptIds.length > 0) {
      const kept = await supabase.from('tickle_entries').select('id, tickle_nature').in('id', keptIds);
      if (kept.error) return { moments: [], error: kept.error };
      keptEntries = kept.data || [];
    }

    // Own ideas' Try it words: own_text on the row (0095), else, for
    // quests saved before 2026-12-18, this phone's copy,
    // read once per read and only when an own Try it is in the range.
    // Never throws; missing or unreadable = {} (the title falls back).
    const hasOwnTry = quests.some((q) => typeof q.prompt_key === 'string' && q.prompt_key.startsWith('sense-own-'));
    const senseTexts = hasOwnTry ? await loadSenseQuestTexts(userId) : {};
    // 0095 (2026-12-18): words kept on the quest row win (any phone).
    for (const q of quests) {
      if (q && typeof q.own_text === 'string' && q.own_text) senseTexts[q.id] = q.own_text;
    }

    // Plain Quick Tickles that are pinned (pinned_entries) or linked to a
    // Pin Board photo on this phone are left out. Both reads only run when
    // there is a Quick Tickle in the range.
    let quickTickles = quickRows;
    if (quickRows.length > 0) {
      const ids = quickRows.map((e) => e.id);
      const pinned = await supabase.from('pinned_entries').select('entry_id').in('entry_id', ids);
      if (pinned.error) return { moments: [], error: pinned.error };
      const drop = new Set((pinned.data || []).map((p) => p.entry_id));
      for (const id of await linkedPhotoEntryIds(userId)) drop.add(id);
      quickTickles = quickRows.filter((e) => !drop.has(e.id));
    }

    const moments = buildMoments({
      placements: placements.map((p) => ({ ...p, label: placementLabel(p) })),
      quickNotes,
      goalStepEntries,
      goalLogs,
      ratings,
      quests,
      keptEntries,
      polaroids,
      senseTexts,
      quickTickles,
    });
    return { moments, error: null };
  } catch (error) {
    return { moments: [], error };
  }
}

// Tokens earned (positive token_events.delta) between two local dates,
// both included. Spent tokens (Reward List, negative delta) don't count.
// Returns { tokens, byDay, error }: tokens = the month's total; byDay =
// { [local 'YYYY-MM-DD']: total that day } (days with none are absent).
// On failure tokens is null and byDay is {}.
export async function loadMonthTokens(userId, monthStartISO, monthEndISO) {
  if (!userId) return { tokens: null, byDay: {}, error: new Error('Not signed in') };
  const { from, to } = instantRange(monthStartISO, monthEndISO);
  try {
    const { data, error } = await supabase
      .from('token_events')
      .select('delta, created_at')
      .eq('user_id', userId)
      .gt('delta', 0)
      .gte('created_at', from)
      .lt('created_at', to)
      .limit(ROW_LIMIT);
    if (error) return { tokens: null, byDay: {}, error };
    let tokens = 0;
    const byDay = {};
    for (const row of data || []) {
      const delta = Number(row.delta) || 0;
      tokens += delta;
      const day = row.created_at ? toLocalDateString(new Date(row.created_at)) : null;
      if (day) byDay[day] = (byDay[day] || 0) + delta;
    }
    return { tokens, byDay, error: null };
  } catch (error) {
    return { tokens: null, byDay: {}, error };
  }
}

// The next reward on the Reward List: the cheapest item that costs more
// than the token balance now (items stay on the list after redeeming).
// Uses lib/tokens.js fetchTokenBalance (get_token_balance) and
// fetchWishlistItems (sorted by cost), as the Reward List screen does.
// Returns { remaining, label } or null (no rewards, all within reach, or
// any failure - the caller then just doesn't show the tile).
export async function loadNextReward() {
  try {
    const [balance, items] = await Promise.all([fetchTokenBalance(), fetchWishlistItems()]);
    const next = (items || []).find((item) => Number(item.cost) > balance);
    if (!next) return null;
    return { remaining: Number(next.cost) - balance, label: next.label };
  } catch {
    return null;
  }
}
