// lib/explorePins.js
//
// TEMPORARY (closed testing) -- Explore Pins, slice 1: a Nudge or a
// built-in "Tickle your senses" idea pinned in My quests shows on Today's
// every day, without being picked or planned again, and can be used many
// times a day.
//
// Storage (AsyncStorage, this phone only, keyed by user id like
// lib/exploreHome.js picks). Every read is cleaned; reads and writes never
// throw. Removed on sign-out and Delete Account by lib/exploreHome.js
// clearExploreLocal.
//   explore_pins_v1_<userId>  { items: [
//     { kind: 'nudge', id: 'tile:<tile_id>' | 'starter:<key>', earns, pinnedAt },
//     { kind: 'sense', id: 'starter:sense-<sense>-<n>', pinnedAt } ] }
//   Oldest pin first. Unknown kinds, bad ids and repeated ids are dropped
//   on read; `earns` exists only on kind 'nudge'. Later kinds (a pinned
//   Note, an own sense idea) can be added as new kinds with their own ids
//   without changing this shape; this build drops them on read.
//
// A use is never stored here: it is an ordinary placement for today
// (lib/rnrs.js addPlacement), so it counts exactly as a planned nudge does
// (one nudge moment, lib/exploreMoments.js), or, for a sense idea, only
// through its Try it quest. usesToday reads those placements back.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { STARTER_TILES } from './rnrs';
import { ideaByKey } from './exploreSenseIdeas';
import { nudgeIdentity } from './exploreHome';

export const PINS_KEY_PREFIX = 'explore_pins_v1_';
export const PIN_KINDS = ['nudge', 'sense'];

const TILE = 'tile:';
const STARTER = 'starter:';
const SENSE_STARTER = 'starter:sense-';
const SENSE_OWN_STARTER = 'starter:sense-own-';

const STARTER_LABELS = Object.fromEntries(STARTER_TILES.map((t) => [t.key, t.label]));

// Shown for a pinned own tile while the user's tiles haven't been read
// (never dropped on a failed read).
export const PIN_FALLBACK_LABEL = 'Your nudge';

export function emptyPins() {
  return { items: [] };
}

// True for an id this kind can have. nudge: 'tile:<id>' or a starter that
// is not a sense idea; sense: a built-in idea's 'starter:sense-<sense>-<n>'
// (own ideas, 'starter:sense-own-<sense>', are not pinnable yet).
function validId(kind, id) {
  if (typeof id !== 'string') return false;
  if (kind === 'nudge') {
    if (id.startsWith(TILE)) return id.length > TILE.length;
    return id.startsWith(STARTER) && id.length > STARTER.length && !id.startsWith(SENSE_STARTER);
  }
  if (kind === 'sense') {
    return id.startsWith(SENSE_STARTER) && !id.startsWith(SENSE_OWN_STARTER) && !!ideaByKey(id.slice(STARTER.length));
  }
  return false;
}

// Pure: any stored value -> { items }, cleaned as described above.
export function cleanPins(raw) {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [];
  const items = [];
  const ids = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object' || !PIN_KINDS.includes(item.kind)) continue;
    if (!validId(item.kind, item.id) || ids.has(item.id)) continue;
    ids.add(item.id);
    const pinnedAt = typeof item.pinnedAt === 'string' ? item.pinnedAt : null;
    items.push(item.kind === 'nudge'
      ? { kind: 'nudge', id: item.id, earns: item.earns === true, pinnedAt }
      : { kind: item.kind, id: item.id, pinnedAt });
  }
  return { items };
}

// The stored pins (cleaned), or no pins when nothing is stored or it
// can't be read. Never throws.
export async function loadPins(userId) {
  if (!userId) return emptyPins();
  try {
    const raw = await AsyncStorage.getItem(PINS_KEY_PREFIX + userId);
    if (raw == null) return emptyPins();
    return cleanPins(JSON.parse(raw));
  } catch {
    return emptyPins();
  }
}

// Returns true when saved. Never throws.
export async function savePins(userId, pins) {
  if (!userId) return false;
  try {
    await AsyncStorage.setItem(PINS_KEY_PREFIX + userId, JSON.stringify(cleanPins(pins)));
    return true;
  } catch {
    return false;
  }
}

// Never throws.
export async function clearPins(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.removeItem(PINS_KEY_PREFIX + userId);
  } catch {
    // Best-effort only.
  }
}

// What a today's placement would be pinned as: { kind, id }, or null when
// it can't be pinned (an own sense idea, or no identity).
export function pinTargetFor(placement) {
  const id = nudgeIdentity(placement);
  if (!id) return null;
  if (validId('nudge', id)) return { kind: 'nudge', id };
  if (validId('sense', id)) return { kind: 'sense', id };
  return null;
}

// Pure: the pins with one more at the end (or unchanged when that id is
// already pinned or not valid). earns is kept only for a nudge.
export function pinItem(pins, { kind, id, earns = false }, now = new Date()) {
  const current = cleanPins(pins);
  if (!validId(kind, id) || current.items.some((i) => i.id === id)) return current;
  const pinnedAt = now instanceof Date && !Number.isNaN(now.getTime()) ? now.toISOString() : null;
  const item = kind === 'nudge' ? { kind, id, earns: earns === true, pinnedAt } : { kind, id, pinnedAt };
  return { items: [...current.items, item] };
}

// Pure: the pins without that id.
export function unpinItem(pins, id) {
  const current = cleanPins(pins);
  return { items: current.items.filter((i) => i.id !== id) };
}

// Pure: the pinned ids as a Set.
export function pinnedIdSet(pins) {
  return new Set(cleanPins(pins).items.map((i) => i.id));
}

// What a new placement for this pin is made with: { starterKey, tileId }.
export function placementTargetFor(pin) {
  const id = pin?.id || '';
  if (id.startsWith(TILE)) return { starterKey: null, tileId: id.slice(TILE.length) };
  if (id.startsWith(STARTER)) return { starterKey: id.slice(STARTER.length), tileId: null };
  return { starterKey: null, tileId: null };
}

// Pure: today's OPEN placement for this identity (same local date, status
// 'planned'), first in the given order, or null. Never a done or skipped
// one, never another day's.
export function findOpenPlacement(placements, today, id) {
  if (!today || !id) return null;
  return (placements || []).find((p) => p && p.plan_date === today && p.status === 'planned'
    && nudgeIdentity(p) === id) || null;
}

// Pure: how many placements for this identity are done today.
export function usesToday(placements, today, id) {
  if (!today || !id) return 0;
  return (placements || []).filter((p) => p && p.plan_date === today && p.status === 'done'
    && nudgeIdentity(p) === id).length;
}

// Pure: the slot a new use goes in, by the local time: before 12:00
// morning, before 17:00 afternoon, else evening.
export function slotForNow(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const h = d.getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

// The card's detail line: "Any time", and "Any time · <n> today" once used.
export function pinDetail(uses) {
  return uses > 0 ? `Any time · ${uses} today` : 'Any time';
}

// Pure: Today's pinned cards, in pin order.
//   pins: the stored pins; placements: today's placements (useRnrDay);
//   myTiles: the user's own tiles (lib/rnrs.js fetchMyTiles: not archived)
//     after a good read, or null before one / after a failed read;
//   today: local 'YYYY-MM-DD'.
// Labels: a starter's words (STARTER_TILES), an own tile's label from
// myTiles (so a rename follows), a built-in sense idea's words. An own
// tile missing from myTiles (archived or deleted) drops out ONLY when
// myTiles was read; before that (or after a failed read) it shows
// PIN_FALLBACK_LABEL. A starter key this build doesn't know shows no card
// (it stays stored). Sense pins are already checked by cleanPins.
// Each item: { type: 'pin', id: 'pin-<pin id>', pin, label, uses, detail }.
export function buildPinnedItems(pins, placements, myTiles, today) {
  const tilesRead = Array.isArray(myTiles);
  const tileLabels = new Map(tilesRead ? myTiles.filter((t) => t && t.id).map((t) => [t.id, t.label || '']) : []);
  const out = [];
  for (const pin of cleanPins(pins).items) {
    let label = null;
    if (pin.kind === 'sense') {
      label = ideaByKey(pin.id.slice(STARTER.length))?.text || null;
    } else if (pin.id.startsWith(TILE)) {
      const tileId = pin.id.slice(TILE.length);
      if (tilesRead) {
        if (!tileLabels.has(tileId)) continue;
        label = tileLabels.get(tileId);
      } else {
        label = PIN_FALLBACK_LABEL;
      }
    } else {
      label = STARTER_LABELS[pin.id.slice(STARTER.length)] || null;
    }
    // An unknown starter key (e.g. from a later build): no card, but the
    // pin stays stored.
    if (!label) continue;
    const uses = usesToday(placements, today, pin.id);
    out.push({ type: 'pin', id: `pin-${pin.id}`, pin, label, uses, detail: pinDetail(uses) });
  }
  return out;
}

// Pure: Today's nudge items without the ones whose identity is pinned
// (those show only through their pinned card, so a use never shows twice).
export function withoutPinned(nudgeItems, pinnedIds) {
  const ids = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds || []);
  if (ids.size === 0) return nudgeItems || [];
  return (nudgeItems || []).filter((item) => !ids.has(nudgeIdentity(item?.placement)));
}

// Pure: Today's groups (lib/exploreHome.js buildTodayGroups) with the
// pinned identities taken out of the Nudges; goals and trackers as given.
// With no pins the groups come back unchanged (the same object).
export function dropPinnedNudges(groups, pinnedIds) {
  const ids = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds || []);
  if (!groups || ids.size === 0) return groups;
  return { ...groups, nudges: withoutPinned(groups.nudges, ids) };
}
