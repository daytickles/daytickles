// lib/rnrs.js
//
// Routines and Reminders (RnRs): tiles the user places on Morning,
// Afternoon or Evening of a day, then marks Done or Skip, or moves.
// One kind of tile -- the user decides whether it is a routine or a
// reminder. No notifications, times, repeats or tokens.
//
// Tables: rnr_tiles (the user's own tiles) and rnr_placements (a tile on
// a day, with slot and status), migration 0078. Starter tiles are not
// rows: a placement stores the starter's key, so the wording below can
// change without a migration. NEVER rename or reuse a shipped key.

import { supabase } from './supabase';

export const RNR_SLOTS = ['morning', 'afternoon', 'evening'];

export const RNR_SLOT_LABELS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

// slot is only the slot a starter is suggested under in the Add picker;
// any starter can be placed in any slot. 12 per slot since 2026-12-10
// (was 4); the picker shows a random few each time it opens
// (pickStarterIdeas). Keys are stored (rnr_placements.starter_key, 1-40
// characters, never starting with 'sense-'), so a key must never change
// or be reused; an older install shows a key it doesn't know as
// UNKNOWN_STARTER_LABEL.
export const STARTER_TILES = [
  { key: 'smile-two', label: 'Smile at 2 people this morning', slot: 'morning' },
  { key: 'good-morning', label: 'Say good morning like you mean it', slot: 'morning' },
  { key: 'stretch-breathe', label: 'Stretch and take 3 slow breaths', slot: 'morning' },
  { key: 'notice-good', label: 'Notice one thing that looks good today', slot: 'morning' },
  { key: 'open-curtains', label: 'Open the curtains and look at the sky', slot: 'morning' },
  { key: 'look-forward', label: 'Pick one thing to look forward to today', slot: 'morning' },
  { key: 'friendly-message', label: 'Send someone a friendly message', slot: 'morning' },
  { key: 'make-bed', label: 'Make your bed and call it a win', slot: 'morning' },
  { key: 'favourite-song', label: 'Play a song you love while you get ready', slot: 'morning' },
  { key: 'hold-door', label: 'Hold a door open for someone', slot: 'morning' },
  { key: 'slow-cuppa', label: 'Enjoy your first cuppa slowly', slot: 'morning' },
  { key: 'kind-word-mirror', label: 'Say one kind thing to yourself in the mirror', slot: 'morning' },
  { key: 'compliment', label: 'Pay a compliment', slot: 'afternoon' },
  { key: 'step-outside', label: 'Step outside for 5 minutes', slot: 'afternoon' },
  { key: 'thank-small', label: 'Thank someone for something small', slot: 'afternoon' },
  { key: 'well-done', label: "Tell yourself 'well done'", slot: 'afternoon' },
  { key: 'short-walk', label: 'Take a short walk without your phone', slot: 'afternoon' },
  { key: 'offer-hand', label: 'Offer a hand to someone who looks busy', slot: 'afternoon' },
  { key: 'look-far', label: 'Look out of a window at something far away', slot: 'afternoon' },
  { key: 'share-treat', label: 'Share a snack or a treat', slot: 'afternoon' },
  { key: 'tidy-spot', label: 'Tidy one small spot', slot: 'afternoon' },
  { key: 'ask-and-listen', label: 'Ask someone how their day is going, and listen', slot: 'afternoon' },
  { key: 'find-a-laugh', label: 'Find something that makes you laugh', slot: 'afternoon' },
  { key: 'try-new', label: 'Try one small new thing', slot: 'afternoon' },
  { key: 'one-smile', label: 'Name one thing that made you smile', slot: 'evening' },
  { key: 'glad-you', label: "Tell someone you're glad they're in your life", slot: 'evening' },
  { key: 'phone-down', label: 'Put the phone down for 10 minutes', slot: 'evening' },
  { key: 'kind-tomorrow', label: 'Do one small kind thing for tomorrow-you', slot: 'evening' },
  { key: 'three-good', label: 'Think of three good things from today', slot: 'evening' },
  { key: 'reach-out', label: 'Call or message someone you miss', slot: 'evening' },
  { key: 'read-pages', label: 'Read a few pages of something you enjoy', slot: 'evening' },
  { key: 'set-out-morning', label: 'Set out something nice for the morning', slot: 'evening' },
  { key: 'thank-yourself', label: 'Thank yourself for one thing you did today', slot: 'evening' },
  { key: 'wind-down', label: 'Start winding down a little earlier', slot: 'evening' },
  { key: 'evening-sky', label: 'Step outside and look at the evening sky', slot: 'evening' },
  { key: 'kind-note', label: 'Leave a kind note for someone to find', slot: 'evening' },
];

// TEMP Explore (2026-12-17): the permanent N&N's. Not starter ideas (never
// in the Add picker), but their placements use these starter keys, so
// every list shows their words. daily: E&E Home puts it on today, in the
// morning, once each day (lib/explorePermanent.js). All three are rows on
// Quests > Pinned N&N's that can't be taken off; their switch works for
// today like any pin. Never rename these keys (stored on placements).
export const PERMANENT_NUDGES = [
  { key: 'perm-smile', label: 'Find a reason to smile', slot: 'morning', daily: true },
  { key: 'perm-nice-self', label: 'Do something nice for yourself', slot: 'morning', daily: true },
  { key: 'perm-pay-forward', label: 'Pay forward, do something nice', slot: null, daily: false },
];
const PERMANENT_PREFIX = 'perm-';
export function isPermanentKey(key) {
  return typeof key === 'string' && key.startsWith(PERMANENT_PREFIX);
}

// How many ideas the Add picker shows for a slot at a time.
export const STARTER_IDEAS_SHOWN = 4;

// Pure: a random `count` of the slot's starter ideas, in random order
// (a fresh pick each call; the Add picker calls it each time it opens).
// rand: () => [0, 1), Math.random by default (tests pass their own).
export function pickStarterIdeas(slot, count = STARTER_IDEAS_SHOWN, rand = Math.random) {
  const pool = STARTER_TILES.filter((t) => t.slot === slot);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(0, count));
}

export const RNR_TILE_MAX_LENGTH = 80;

// Shown for a starter key this build doesn't know (e.g. one added in a
// later version, seen on an older install).
const UNKNOWN_STARTER_LABEL = 'A small thing for today';

const STARTER_BY_KEY = Object.fromEntries([...STARTER_TILES, ...PERMANENT_NUDGES].map((t) => [t.key, t]));

// own_text (0095, 2026-12-18): an own sense idea's words, only on
// 'sense-own-<sense>' rows; null on every other row.
const PLACEMENT_SELECT =
  'id, plan_date, slot, tile_id, starter_key, status, position, done_at, created_at, earns_tokens, own_text, rnr_tiles(label)';

// TEMP Explore (testers only): a "Tickle your senses" idea planned from
// Explore (components/ExploreSenses.js Nudge) is a starter placement whose
// starter_key is the idea key ('sense-<sense>-<n>') or 'sense-own-<sense>'.
// No shipped starter key starts with 'sense-'. Such a placement counts in
// nothing: its Try it quest (quick_quests) is the only record that counts.
// So the two counting reads below leave sense rows out, and R&R lists hide
// them (lib/useRnrDay.js includeSense). With no sense rows both give
// exactly what they gave before.
const SENSE_STARTER_PREFIX = 'sense-';

export function isSensePlacement(p) {
  return typeof p?.starter_key === 'string' && p.starter_key.startsWith(SENSE_STARTER_PREFIX);
}

// NULL-safe "not a sense row" for a query: own-tile rows have starter_key
// NULL, and NULL NOT LIKE ... is not true, so a plain not-like would drop
// them. In PostgREST's or=() syntax `*` is the like wildcard.
export const NOT_SENSE_FILTER = 'starter_key.is.null,starter_key.not.like.sense-*';

// The label a placement shows: its own tile's label (archived or not),
// or the starter's.
export function placementLabel(p) {
  if (p.tile_id) return p.rnr_tiles?.label || UNKNOWN_STARTER_LABEL;
  return STARTER_BY_KEY[p.starter_key]?.label || UNKNOWN_STARTER_LABEL;
}

function withLabel(p) {
  return { ...p, label: placementLabel(p) };
}

// One day's placements (planDate is a local 'YYYY-MM-DD'), each with a
// `label`, in slot then position then created order.
export async function fetchDayPlacements(userId, planDate) {
  const { data, error } = await supabase
    .from('rnr_placements')
    .select(PLACEMENT_SELECT)
    .eq('user_id', userId)
    .eq('plan_date', planDate)
    .order('position', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });
  if (error) return { data: null, error };
  return { data: (data || []).map(withLabel), error: null };
}

// Done placements from startDate to endDate (local 'YYYY-MM-DD', both
// included), each with a `label` -- the Calendar's month record. Read
// only. Ordered by plan_date, then slot (Morning, Afternoon, Evening),
// then position and created order. Slot is sorted here, not in the
// query, because the column sorts alphabetically.
export async function fetchDonePlacementsInRange(userId, startDate, endDate) {
  const { data, error } = await supabase
    .from('rnr_placements')
    .select(PLACEMENT_SELECT)
    .eq('user_id', userId)
    .eq('status', 'done')
    .gte('plan_date', startDate)
    .lte('plan_date', endDate)
    .order('plan_date', { ascending: true })
    .order('position', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });
  if (error) return { data: null, error };
  const slotIndex = (s) => RNR_SLOTS.indexOf(s);
  // TEMP Explore: sense rows are left out (see isSensePlacement).
  const sorted = (data || []).filter((p) => !isSensePlacement(p)).sort((a, b) => {
    if (a.plan_date !== b.plan_date) return a.plan_date < b.plan_date ? -1 : 1;
    return slotIndex(a.slot) - slotIndex(b.slot);
  });
  return { data: sorted.map(withLabel), error: null };
}

// Done tiles last, everything else (planned and skipped) first, each part
// keeping the order it came in (position, then created_at, from the
// query). A partition, not a sort, so it is stable by construction; since
// the screens group by slot afterwards, this puts Done last within each
// of Morning, Afternoon and Evening. Returns a new array.
export function sortDoneLast(placements) {
  const list = placements || [];
  return [
    ...list.filter((p) => p.status !== 'done'),
    ...list.filter((p) => p.status === 'done'),
  ];
}

// Places a starter (starterKey) or one of the user's own tiles (tileId)
// on a day. Goes to the end of its slot. earnsTokens: whether a Quick
// Note logged from this placement earns +1 token (migration 0084).
// ownText (optional, 0095): an own sense idea's words, kept only on a
// 'sense-own-<sense>' row (cut to 80).
export async function addPlacement(userId, {
  planDate, slot, starterKey = null, tileId = null, position = null, earnsTokens = false, ownText = null,
}) {
  const ownWords = !tileId && typeof starterKey === 'string' && starterKey.startsWith('sense-own-')
    && typeof ownText === 'string' && ownText.trim() ? ownText.trim().slice(0, 80) : null;
  const { data, error } = await supabase
    .from('rnr_placements')
    .insert({
      user_id: userId,
      plan_date: planDate,
      slot,
      starter_key: tileId ? null : starterKey,
      tile_id: tileId || null,
      position,
      earns_tokens: !!earnsTokens,
      ...(ownWords ? { own_text: ownWords } : {}),
    })
    .select(PLACEMENT_SELECT)
    .single();
  if (error) return { data: null, error };
  return { data: withLabel(data), error: null };
}

// An own sense idea's words on one placement (0095), or null when there
// are none or it can't be read. Never throws.
export async function fetchPlacementOwnText(placementId) {
  if (!placementId) return null;
  try {
    const { data, error } = await supabase.from('rnr_placements').select('own_text').eq('id', placementId).maybeSingle();
    return !error && data && typeof data.own_text === 'string' && data.own_text ? data.own_text : null;
  } catch {
    return null;
  }
}

// status is 'done', 'skipped' or 'planned' (planned = undo).
export async function setPlacementStatus(placementId, status) {
  const { error } = await supabase
    .from('rnr_placements')
    .update({ status, done_at: status === 'done' ? new Date().toISOString() : null })
    .eq('id', placementId);
  return { error };
}

// Turns "earn a token" on or off for one placed nudge. The database
// awards at most once per placement, when its Quick Note is logged.
export async function setPlacementEarns(placementId, on) {
  const { error } = await supabase
    .from('rnr_placements')
    .update({ earns_tokens: !!on })
    .eq('id', placementId);
  return { error };
}

// The id of the Quick Note Tickle already logged for this placement, or
// null (none, or the read failed). Never throws.
export async function findLoggedNoteId(placementId) {
  if (!placementId) return null;
  try {
    const { data, error } = await supabase
      .from('tickle_entries')
      .select('id')
      .eq('rnr_placement_id', placementId)
      .limit(1);
    if (error) return null;
    return data?.[0]?.id ?? null;
  } catch {
    return null;
  }
}

// Moves a placement to another slot and/or day. Status stays as it is.
export async function movePlacement(placementId, { slot, planDate, position = null }) {
  const patch = { position };
  if (slot) patch.slot = slot;
  if (planDate) patch.plan_date = planDate;
  const { error } = await supabase.from('rnr_placements').update(patch).eq('id', placementId);
  return { error };
}

// Removes a placement from its day. Not used by the screens yet.
export async function removePlacement(placementId) {
  const { error } = await supabase.from('rnr_placements').delete().eq('id', placementId);
  return { error };
}

// The user's own tiles that aren't archived, oldest first.
export async function fetchMyTiles(userId) {
  const { data, error } = await supabase
    .from('rnr_tiles')
    .select('id, label, created_at')
    .eq('user_id', userId)
    .is('archived_at', null)
    .order('created_at', { ascending: true });
  return { data: data || [], error };
}

function cleanLabel(label) {
  return (label || '').trim().replace(/\s+/g, ' ').slice(0, RNR_TILE_MAX_LENGTH);
}

export async function createTile(userId, label) {
  const clean = cleanLabel(label);
  if (!clean) return { data: null, error: new Error('empty') };
  const { data, error } = await supabase
    .from('rnr_tiles')
    .insert({ user_id: userId, label: clean })
    .select('id, label, created_at')
    .single();
  return { data, error };
}

// Renaming changes the label everywhere the tile is placed, past days
// included.
export async function renameTile(tileId, label) {
  const clean = cleanLabel(label);
  if (!clean) return { error: new Error('empty') };
  const { error } = await supabase.from('rnr_tiles').update({ label: clean }).eq('id', tileId);
  return { error };
}

// "Delete" in the app: hides the tile from My tiles. Its placements stay
// (with their label), so past Done counts don't change.
export async function archiveTile(tileId) {
  const { error } = await supabase
    .from('rnr_tiles')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', tileId);
  return { error };
}

// Done placements from weekStartDate (local 'YYYY-MM-DD') onwards.
// Returns the Supabase response ({ count, error }), so it can sit in a
// Promise.all. TEMP Explore: sense rows are not counted (NOT_SENSE_FILTER).
export function countDoneSince(userId, weekStartDate) {
  return supabase
    .from('rnr_placements')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'done')
    .gte('plan_date', weekStartDate)
    .or(NOT_SENSE_FILTER);
}
