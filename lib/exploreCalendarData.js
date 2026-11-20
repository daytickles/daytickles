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
// (+ unit_plural 0085), quick_quests 0082, polaroid_share_events 0064,
// token_events 0065. Every table is own-rows only for select.
//
// Dates: date columns (plan_date, entry_date, day) are local 'YYYY-MM-DD'
// already. Timestamp columns are filtered by the local midnights of the
// range, converted to instants, so a moment at 23:30 local lands on the
// right day.

import { supabase } from './supabase';
import { parseLocalDateString, toLocalDateString } from './week';
import { buildMoments } from './exploreMoments';
import { placementLabel } from './rnrs';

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

function firstError(results) {
  return results.find((r) => r && r.error)?.error || null;
}

// Moments for monthStartISO..monthEndISO (local dates), plus LOOKBACK_DAYS
// before. Returns { moments, rangeStart, error }.
export async function loadMonthMoments(userId, monthStartISO, monthEndISO) {
  if (!userId) return { moments: [], rangeStart: monthStartISO, error: new Error('Not signed in') };
  const rangeStart = addDays(monthStartISO, -LOOKBACK_DAYS);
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
        .select('id, created_at, kind, prompt_key, kept_entry_id')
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
    ]);
    const error = firstError(results);
    if (error) return { moments: [], rangeStart, error };
    const [placements, quickNotes, goalStepEntries, goalLogs, ratings, quests, polaroids] = results.map((r) => r.data || []);

    // The kept Tickles' Vibes, for the quests that were kept.
    const keptIds = [...new Set(quests.map((q) => q.kept_entry_id).filter(Boolean))];
    let keptEntries = [];
    if (keptIds.length > 0) {
      const kept = await supabase.from('tickle_entries').select('id, tickle_nature').in('id', keptIds);
      if (kept.error) return { moments: [], rangeStart, error: kept.error };
      keptEntries = kept.data || [];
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
    });
    return { moments, rangeStart, error: null };
  } catch (error) {
    return { moments: [], rangeStart, error };
  }
}

// Tokens earned (positive token_events.delta) between two local dates,
// both included. Spent tokens (Reward List, negative delta) don't count.
// Returns { tokens, error }.
export async function loadMonthTokens(userId, monthStartISO, monthEndISO) {
  if (!userId) return { tokens: null, error: new Error('Not signed in') };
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
    if (error) return { tokens: null, error };
    return { tokens: (data || []).reduce((sum, row) => sum + (Number(row.delta) || 0), 0), error: null };
  } catch (error) {
    return { tokens: null, error };
  }
}
