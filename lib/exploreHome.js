// lib/exploreHome.js
//
// TEMPORARY (closed testing) -- Explore Home, slice 2 (My quests).
//
// 1. Picks: what the tester switched on to show on Today, kept in
//    AsyncStorage on this phone only, keyed by user id (like
//    lib/quickQuests.js and lib/modeChoice.js). Every read and write is
//    best-effort and never throws. Cleared on sign-out and Delete Account
//    (app/(tabs)/settings.js clearLocalDeviceState).
//      { nudges: ['tile:<id>' | 'starter:<key>', ...],
//        trackers: ['<tracker id>', ...],
//        goals: ['<goal id>', ...],
//        notes: ['<rnr_notes id>', ...],
//        rewards: ['<wishlist_items id>', ...] }
//    A nudge is picked by its TILE (an own tile or a starter), not by a
//    placement, so a pick carries over to any day that tile is placed.
//    A Note (lib/rnrNotes.js) is picked by its own id; it shows only on
//    the day it is placed. Picks stored before Notes existed have no
//    `notes` list and read as none.
//    A Reward (the Reward List, wishlist_items) is picked by its id and
//    shows on Today's while Tokens & Rewards is on and the balance covers
//    its cost (buildTodayRewards). A Reward is never "done": it can be
//    used again as long as the tokens last.
//    Picks stored before Rewards existed have no `rewards` list and read
//    as none; rewards are never on by default (picksFromItems).
//    No key at all (null) means "never chosen": Today keeps the slice 1
//    default list.
//
// 2. Goal steps: a private, text-less Tickle tagged to a Goal (goal_id)
//    under the Vibe picked in the pop-up. Modelled on insertQuickTickle
//    (lib/quickTickle.js) plus goal_id. The goal-tag token trigger only
//    fires on UPDATE of goal_id (migration 0065), so this INSERT earns no
//    token, and there is no token code here.
//
// 3. buildTodayList: the pure rule for what Today's shows; buildTodayGroups
//    gives the same items by type, for Today's second row of tabs. No
//    limit on how many: every picked item that exists today shows.
//
// 4. orderTodayGroups / joinTodayGroups: within each group, items not
//    done today first, then done ones, each half in its own order
//    (todayItemDone is the same "done today" flag each card shows).
//    todayNudgesNotesSections: the Nudges & Notes chip in sections,
//    Pinned (all pinned, ticked last), Morning, Afternoon, Evening (not
//    done; Notes first in a slot), then Done (ticked Notes and nudges).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { localDateString, toLocalDateString, isThisWeek, DEFAULT_WEEK_START_DAY } from './week';

export const PICK_KINDS = ['nudges', 'trackers', 'goals'];

const PICKS_KEY_PREFIX = 'explore_today_picks_v1_';
const SLOT_ORDER = ['morning', 'afternoon', 'evening'];

// ---------------------------------------------------------------------
// Picks (AsyncStorage). Never throws.
// ---------------------------------------------------------------------

function cleanList(list) {
  return Array.isArray(list) ? [...new Set(list.filter((v) => typeof v === 'string' && v))] : [];
}

export function emptyPicks() {
  return { nudges: [], trackers: [], goals: [], notes: [], rewards: [] };
}

function cleanPicks(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    nudges: cleanList(v.nudges), trackers: cleanList(v.trackers), goals: cleanList(v.goals), notes: cleanList(v.notes),
    rewards: cleanList(v.rewards),
  };
}

// The stored picks, or null when nothing was ever stored (or it can't be
// read: then Today just shows the default list).
export async function loadPicks(userId) {
  if (!userId) return null;
  try {
    const raw = await AsyncStorage.getItem(PICKS_KEY_PREFIX + userId);
    if (raw == null) return null;
    return cleanPicks(JSON.parse(raw));
  } catch {
    return null;
  }
}

// Returns true when saved.
export async function savePicks(userId, picks) {
  if (!userId) return false;
  try {
    await AsyncStorage.setItem(PICKS_KEY_PREFIX + userId, JSON.stringify(cleanPicks(picks)));
    return true;
  } catch {
    return false;
  }
}

// The "Tickle your senses" keys (lib/exploreSenses.js SENSES_ON_KEY_PREFIX,
// OWN_IDEAS_KEY_PREFIX, SENSES_SEEN_KEY_PREFIX, SENSE_QUEST_TEXT_KEY_PREFIX,
// SENSE_PLAN_KEY_PREFIX), written out here so this file doesn't import
// that module.
const SENSES_KEY_PREFIXES = [
  'explore_senses_on_v1_', 'explore_own_ideas_v1_', 'explore_senses_seen_v1_', 'explore_sense_quest_text_v1_',
  'explore_sense_plan_v1_',
];

// The pins key (lib/explorePins.js PINS_KEY_PREFIX), written out here
// because that module imports this one.
const PINS_KEY_PREFIX = 'explore_pins_v1_';

// ---------------------------------------------------------------------
// What Today's shows of the Rewards (2026-12-10), chosen on the Rewards
// tab and kept on this phone: explore_rewards_show_v1_<userId> = one of
//   'rewards' -- the switched-on rewards the balance covers, each with
//                "Use it" (buildTodayRewards);
//   'card'    -- one "Rewards ready" card while any reward is affordable,
//                opening the Rewards tab (the default);
//   'none'    -- nothing (the Rewards tab's counter is enough).
// Reads and writes never throw; a bad or missing value reads as 'card'.
// ---------------------------------------------------------------------
export const REWARDS_SHOW_KEY_PREFIX = 'explore_rewards_show_v1_';
export const REWARDS_SHOW_OPTIONS = ['rewards', 'card', 'none'];
export const DEFAULT_REWARDS_SHOW = 'card';

export function cleanRewardsShow(v) {
  return REWARDS_SHOW_OPTIONS.includes(v) ? v : DEFAULT_REWARDS_SHOW;
}

export async function loadRewardsShow(userId) {
  if (!userId) return DEFAULT_REWARDS_SHOW;
  try {
    return cleanRewardsShow(await AsyncStorage.getItem(REWARDS_SHOW_KEY_PREFIX + userId));
  } catch {
    return DEFAULT_REWARDS_SHOW;
  }
}

// Returns true when saved.
export async function saveRewardsShow(userId, value) {
  if (!userId) return false;
  try {
    await AsyncStorage.setItem(REWARDS_SHOW_KEY_PREFIX + userId, cleanRewardsShow(value));
    return true;
  } catch {
    return false;
  }
}

// Removes this user's Explore data from the phone (sign-out, Delete
// Account): the picks, the five senses keys, the pins and the Rewards
// choice. Each removal is best-effort on its own.
export async function clearExploreLocal(userId) {
  if (!userId) return;
  for (const prefix of [PICKS_KEY_PREFIX, ...SENSES_KEY_PREFIXES, PINS_KEY_PREFIX, REWARDS_SHOW_KEY_PREFIX]) {
    try {
      await AsyncStorage.removeItem(prefix + userId);
    } catch {
      // Best-effort only.
    }
  }
}

// ---------------------------------------------------------------------
// Goal steps (database). Both return { data, error } and never throw.
// ---------------------------------------------------------------------

// Logs one goal step for today: private, no text, tagged to goalId, in
// the Vibe `nature`. data is { id, tickle_nature, entry_date, goal_id }.
export async function insertGoalStep(userId, goalId, nature) {
  try {
    return await supabase
      .from('tickle_entries')
      .insert({
        user_id: userId,
        entry_date: localDateString(),
        entry_kind: 'text',
        text_content: null,
        tickle_nature: nature,
        visibility: 'private',
        goal_id: goalId,
      })
      .select('id, tickle_nature, entry_date, goal_id')
      .single();
  } catch (error) {
    return { data: null, error };
  }
}

// Deletes one goal step by id (the toast's Undo), same as Home's Quick
// Tickle Undo.
export async function deleteGoalStep(entryId) {
  try {
    return await supabase.from('tickle_entries').delete().eq('id', entryId);
  } catch (error) {
    return { data: null, error };
  }
}

// ---------------------------------------------------------------------
// Pure helpers.
// ---------------------------------------------------------------------

// A placement's tile identity: 'tile:<id>' or 'starter:<key>'.
export function nudgeIdentity(placement) {
  if (placement?.tile_id) return `tile:${placement.tile_id}`;
  if (placement?.starter_key) return `starter:${placement.starter_key}`;
  return null;
}

// A planned "Tickle your senses" idea (lib/rnrs.js isSensePlacement:
// starter_key 'sense-...'); an own idea's is 'sense-own-<sense>'.
const SENSE_OWN_STARTER_PREFIX = 'sense-own-';

// What a placement is switched on (picked) by: its tile identity
// (nudgeIdentity), except an own sense idea, which is picked per idea as
// 'own:<own idea id>' (the same id its pin has), found through this phone's
// plan map (lib/exploreSensePlan.js, by placement id). An own idea's
// placement the plan map doesn't know: null (it can't be picked or shown).
// Picks stored before this held one shared 'starter:sense-own-<sense>' for
// all own ideas of a sense; nothing matches that any more, so those own
// ideas start off (the old entry stays stored, unused).
export function pickIdentity(placement, planMap = {}) {
  if (typeof placement?.starter_key === 'string' && placement.starter_key.startsWith(SENSE_OWN_STARTER_PREFIX)) {
    const ownId = planMap && placement.id ? planMap[placement.id]?.ownId : null;
    return typeof ownId === 'string' && ownId ? `own:${ownId}` : null;
  }
  return nudgeIdentity(placement);
}

// Today's placements that can show (not skipped).
function showablePlacements(placements) {
  return (placements || []).filter((p) => p && p.status !== 'skipped' && nudgeIdentity(p));
}

// One row per tile identity for My quests (a tile placed twice shows
// once), skipped placements left out, in the order given.
// planMap (optional): rows are keyed by pickIdentity instead, so each own
// sense idea is its own row ('own:<id>'); an own idea's placement the plan
// map doesn't know has no row. Without it, exactly as before.
export function uniqueNudgeRows(placements, planMap) {
  const seen = new Set();
  const rows = [];
  for (const p of showablePlacements(placements)) {
    const key = planMap === undefined ? nudgeIdentity(p) : pickIdentity(p, planMap);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({ key, placement: p });
  }
  return rows;
}

// Goals that can be a goal step: active, with a weekly target.
export function stepGoals(goals) {
  return (goals || []).filter((g) => g && !g.achieved_at && g.weekly_target);
}

// Newest first, by created_at.
function newestFirst(goals) {
  return [...goals].sort((a, b) => (String(b.created_at || '') > String(a.created_at || '') ? 1 : -1));
}

// Slot order (morning -> evening), done last; otherwise the given order.
function sortNudges(placements) {
  return placements
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const doneA = a.p.status === 'done' ? 1 : 0;
      const doneB = b.p.status === 'done' ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
      const slotA = SLOT_ORDER.indexOf(a.p.slot);
      const slotB = SLOT_ORDER.indexOf(b.p.slot);
      if (slotA !== slotB) return slotA - slotB;
      return a.i - b.i;
    })
    .map(({ p }) => p);
}

function byOrder(trackers) {
  return [...trackers].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

const nudgeItem = (p) => ({ type: 'nudge', id: `n-${p.id}`, placement: p });
const trackerItem = (t) => ({ type: 'tracker', id: `t-${t.id}`, tracker: t });
const goalItem = (g) => ({ type: 'goal', id: `g-${g.id}`, goal: g });

// What Today's shows.
//   placements: today's placements (as useRnrDay gives them, done last)
//   trackers:   the user's trackers
//   goals:      the user's Goals (any; only active ones with a weekly
//               target can show)
//   picks:      the stored picks, or null when never chosen
// Returns { items, emptyByChoice }. emptyByChoice is true only when picks
// are stored and all five lists (nudges, trackers, goals, notes, rewards)
// are empty.
// Notes are not in `items`: see buildTodayNotes.
//   picks null: slice 1 default -- placed nudges (not skipped, in the
//     given order; planned "Tickle your senses" ideas left out: they show
//     only once switched on) then trackers, no goal steps.
//   picks set: picked nudges placed today (slot order, done last), then
//     picked goal steps (newest first), then picked trackers (sort_order).
//     Picks that don't exist today are skipped quietly. A nudge is picked
//     by pickIdentity (an own sense idea per idea, by planMap).
// No limit on how many.
export function buildTodayList({ placements = [], trackers = [], goals = [], picks = null, planMap = {} } = {}) {
  const groups = buildTodayGroups({ placements, trackers, goals, picks, planMap });
  const items = joinTodayGroups(groups);
  // Slice 3 (Pinned N&N's): planned nudges always show, so "empty by
  // choice" is only nothing planned and no tracker, goal or reward picked.
  if (picks && items.length === 0) {
    const p = cleanPicks(picks);
    if (p.trackers.length === 0 && p.goals.length === 0 && p.rewards.length === 0) {
      return { items: [], emptyByChoice: true };
    }
  }
  return { items, emptyByChoice: false };
}

// Today's items by type, by the same rules as buildTodayList (Today's
// second row of tabs: Nudges / Goals / Trackers). Same inputs. Returns
// { nudges, goals, trackers }, lists of the same items buildTodayList
// returns; buildTodayList is these three joined in that order.
//   picks null: placed nudges (not skipped, in the given order) and all
//     trackers (in the given order); no goal steps. Planned "Tickle your
//     senses" ideas are not in this default: they are off until switched
//     on (or pinned).
//   picks set: picked nudges placed today (slot order, done last),
//     picked goal steps (newest first), picked trackers (sort_order).
//     Picks that don't exist today are skipped quietly; nothing picked
//     gives three empty lists. A nudge is picked by pickIdentity (an own
//     sense idea per idea, through planMap).
//   Slice 3 (Pinned N&N's): EVERY placement planned for today shows
//     (not skipped, slot order, done last), picked or not, planned
//     "Tickle your senses" ideas too; nudge picks are no longer read.
//     planMap is kept in the arguments for callers.
// eslint-disable-next-line no-unused-vars
export function buildTodayGroups({ placements = [], trackers = [], goals = [], picks = null, planMap = {} } = {}) {
  const nudges = sortNudges(showablePlacements(placements)).map(nudgeItem);
  if (!picks) {
    return {
      nudges,
      goals: [],
      trackers: (trackers || []).map(trackerItem),
    };
  }
  const p = cleanPicks(picks);
  const goalSet = new Set(p.goals);
  const trackerSet = new Set(p.trackers);
  return {
    nudges,
    goals: newestFirst(stepGoals(goals).filter((g) => goalSet.has(g.id))).map(goalItem),
    trackers: byOrder((trackers || []).filter((t) => trackerSet.has(t.id))).map(trackerItem),
  };
}

// The three groups joined in Today's order: nudges, goal steps, trackers.
export function joinTodayGroups(groups) {
  return [...(groups?.nudges || []), ...(groups?.goals || []), ...(groups?.trackers || [])];
}

// Whether a Today's item is done today, by the same flag its card shows:
//   nudge:   placement status 'done'
//   goal:    doneToday (goalActivity: a goal step or Nailed it! today)
//   tracker: rated today (trackerValues has a value that isn't null)
// flags: { goalsDoneToday: Set, trackerValues: Map }.
export function todayItemDone(item, { goalsDoneToday, trackerValues } = {}) {
  if (!item) return false;
  if (item.type === 'nudge') return item.placement?.status === 'done';
  if (item.type === 'goal') return !!goalsDoneToday?.has(item.goal?.id);
  if (item.type === 'tracker') return (trackerValues?.get(item.tracker?.id) ?? null) != null;
  if (item.type === 'note') return !!item.note?.done_at;
  return false;
}

// Today's switched-on Notes for the Nudges & Notes chip (shown after the
// Nudges). notes: the Notes read for `today` (lib/rnrNotes.js
// fetchDayNotes, already in slot order); picks: the stored picks or null.
// Only Notes whose id is picked AND that are in today's list (planned for
// `today`) show, so a picked Note that was deleted or moved to another
// day just drops out. Never chosen (picks null) shows none. Not done
// first, then done, each half in the given order. A Note counts toward
// nothing: it is never in buildTodayGroups / buildTodayList, a chip count,
// or anything that reads moments.
// Slice 3 (Pinned N&N's): EVERY Note planned for today shows, picked or
// not; picks are no longer read (kept in the arguments for callers).
// eslint-disable-next-line no-unused-vars
export function buildTodayNotes({ notes = [], picks = null, today = null } = {}) {
  const items = (Array.isArray(notes) ? notes : [])
    .filter((n) => n && typeof n.id === 'string' && (!today || n.plan_date === today))
    .map((n) => ({ type: 'note', id: `note-${n.id}`, note: n }));
  return doneLast(items, (item) => !!item.note.done_at);
}

// Today's switched-on Rewards for the Nudges & Notes chip (shown after the
// Notes). picks: the stored picks or null; rewards: the Reward List as
// read (lib/tokens.js fetchWishlistItems, cost order); balance: the token
// balance; tokensOn: profiles.tokens_enabled !== false. Only ids that are
// picked AND still on the list show, in the list's order, and only while
// tokens are on (otherwise none; the picks are kept). Each item: { type
// 'reward', id, reward: { id, label, cost, icon }, affordable, short }
// with short = cost - balance when that is above 0, else 0. A Reward
// counts toward nothing: never in buildTodayGroups / buildTodayList, a
// chip count, or anything that reads moments.
// Picked Rewards the balance covers; one out of reach is left out.
export function buildTodayRewards(picks, rewards, balance, tokensOn) {
  if (!picks || !tokensOn) return [];
  const picked = new Set(cleanPicks(picks).rewards);
  const have = Number.isFinite(balance) ? balance : 0;
  return (Array.isArray(rewards) ? rewards : [])
    .filter((r) => r && typeof r.id === 'string' && picked.has(r.id) && have >= (Number(r.cost) || 0))
    .map((r) => ({
      type: 'reward',
      id: `reward-${r.id}`,
      reward: { id: r.id, label: r.label || '', cost: Number(r.cost) || 0, icon: r.icon || null },
    }));
}

// What Today's Nudges & Notes chip shows of the Rewards, by the choice
// (cleanRewardsShow): 'rewards' -> buildTodayRewards; 'card' -> one item
// { type: 'rewardsReady', id: 'rewards-ready', count } while tokens are on
// and the balance covers at least one reward on the list (count = how
// many); 'none' -> nothing.
export function buildTodayRewardsShown(show, picks, rewards, balance, tokensOn) {
  const mode = cleanRewardsShow(show);
  if (!tokensOn || mode === 'none') return [];
  if (mode === 'rewards') return buildTodayRewards(picks, rewards, balance, tokensOn);
  const have = Number.isFinite(balance) ? balance : 0;
  const count = (Array.isArray(rewards) ? rewards : []).filter((r) => r && have >= (Number(r.cost) || 0)).length;
  return count > 0 ? [{ type: 'rewardsReady', id: 'rewards-ready', count }] : [];
}

// Not done first, then done; each half keeps the order it came in.
export function doneLast(items, isDone) {
  const list = items || [];
  const open = [];
  const done = [];
  for (const item of list) (isDone(item) ? done : open).push(item);
  return [...open, ...done];
}

// doneLast inside each group; the groups never mix.
export function orderTodayGroups(groups, isDone) {
  return {
    nudges: doneLast(groups?.nudges, isDone),
    goals: doneLast(groups?.goals, isDone),
    trackers: doneLast(groups?.trackers, isDone),
  };
}

// Whether a pinned card counts as ticked today: a pinned Note once read
// today, a pinned nudge or sense idea once used today.
function pinnedDoneToday(item) {
  return item?.pin?.kind === 'note' ? !!item.read : (item?.uses || 0) > 0;
}

// Today's Nudges & Notes chip in display sections, each shown under its
// own divider: [{ key, items }] with key 'pinned', 'morning',
// 'afternoon', 'evening', null or 'done', non-empty sections only, in
// that order.
//   pinned: every pinned card, ticked or not: not ticked today first,
//     then ticked (doneLast with pinnedDoneToday), each in its own order.
//   morning / afternoon / evening: that slot's Notes not done, then its
//     nudges not done, each in the order they came in. A Note goes by its
//     own slot, a nudge by its placement's slot.
//   null: an item whose slot is none of the three (can't be saved: 0078
//     and 0088 check slot in the three), not done, kept rather than
//     dropped, with no divider.
//   done: the ticked Notes and nudges (never a pinned card), in the same
//     order: morning, afternoon, evening, then null; Notes before nudges
//     inside a slot.
// isDone: the "done today" flag each Note and nudge card shows
// (todayItemDone); pinned cards use pinnedDoneToday. The Rewards are not
// in here: they come after all of this. Nothing is changed in the input.
export function todayNudgesNotesSections({ pinned = [], nudges = [], notes = [] } = {}, isDone) {
  const keys = [...SLOT_ORDER, null];
  const open = new Map(keys.map((k) => [k, []]));
  const done = new Map(keys.map((k) => [k, []]));
  const slotOf = (item) => (item?.type === 'note' ? item.note?.slot : item?.placement?.slot);
  for (const item of [...(notes || []), ...(nudges || [])]) {
    const slot = SLOT_ORDER.includes(slotOf(item)) ? slotOf(item) : null;
    (isDone(item) ? done : open).get(slot).push(item);
  }
  return [
    { key: 'pinned', items: doneLast(pinned, pinnedDoneToday) },
    ...keys.map((k) => ({ key: k, items: open.get(k) })),
    { key: 'done', items: keys.flatMap((k) => done.get(k)) },
  ].filter((s) => s.items.length > 0);
}

// The picks that match a list built with picks null (the default), so
// My quests' switches show what Today's shows before the first change.
export function picksFromItems(items) {
  const picks = emptyPicks();
  for (const item of items || []) {
    if (item.type === 'nudge') {
      const key = nudgeIdentity(item.placement);
      if (key && !picks.nudges.includes(key)) picks.nudges.push(key);
    } else if (item.type === 'tracker') {
      picks.trackers.push(item.tracker.id);
    } else if (item.type === 'goal') {
      picks.goals.push(item.goal.id);
    } else if (item.type === 'note') {
      picks.notes.push(item.note.id);
    }
  }
  return picks;
}

// This week's count per Goal and the Goals with something today, from
// the user's own entries ({ goal_id, entry_date }) and Nailed it! taps
// ({ goal_id, created_at }). Same rule as Home's goalWeekCounts: entries
// with goal_id by entry_date this week, plus taps by their local date.
export function goalActivity(entries, logs, weekStartDay = DEFAULT_WEEK_START_DAY, today = localDateString(0)) {
  const weekCounts = new Map();
  const doneToday = new Set();
  const add = (goalId) => weekCounts.set(goalId, (weekCounts.get(goalId) || 0) + 1);
  for (const e of entries || []) {
    if (!e?.goal_id) continue;
    if (isThisWeek(e.entry_date, weekStartDay)) add(e.goal_id);
    if (e.entry_date === today) doneToday.add(e.goal_id);
  }
  for (const l of logs || []) {
    if (!l?.goal_id || !l.created_at) continue;
    const date = toLocalDateString(new Date(l.created_at));
    if (isThisWeek(date, weekStartDay)) add(l.goal_id);
    if (date === today) doneToday.add(l.goal_id);
  }
  return { weekCounts, doneToday };
}
