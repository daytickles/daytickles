// lib/explorePins.js
//
// TEMPORARY (closed testing) -- Explore Pins, slice 1: a Nudge or a
// built-in "Tickle your senses" idea pinned in My quests shows on Today's
// every day, without being picked or planned again, and can be used many
// times a day. Slice 2: a Note (My quests) and the person's own sense
// ideas (Tickle your senses tab) can be pinned too.
//
// Storage (AsyncStorage, this phone only, keyed by user id like
// lib/exploreHome.js picks). Every read is cleaned; reads and writes never
// throw. Removed on sign-out and Delete Account by lib/exploreHome.js
// clearExploreLocal.
//   explore_pins_v1_<userId>  { items: [
//     { kind: 'nudge', id: 'tile:<tile_id>' | 'starter:<key>', earns, pinnedAt },
//     { kind: 'sense', id: 'starter:sense-<sense>-<n>', pinnedAt } ] }
//   Oldest pin first. Unknown kinds, bad ids and repeated ids are dropped
//   on read; `earns` exists only on kind 'nudge'.
//
// Slice 2 (same key, same shape; slice 1 data loads unchanged):
//   { kind: 'sense', id: 'own:<own idea id>', pinnedAt }  one of the
//     person's own sense ideas (lib/exploreSenses.js, 'own-...' ids). Its
//     words are read live from the own ideas on this phone; a removed idea
//     shows no card (the pin stays stored, like an unknown starter).
//   { kind: 'note', id: 'note:<rnr_notes id>', text, pinnedAt }  a Note:
//     a COPY of its words (trimmed, at most NOTE_COPY_MAX), so it keeps
//     showing after the Note itself is deleted or its day has passed.
//   noteTicks: { date: 'YYYY-MM-DD' (local), ids: [pinned Note ids] }
//     the Notes marked read today. Only kept while it has ids; a read
//     with `today` drops another day's ticks. A Note tick counts toward
//     nothing: nothing else reads it and nothing is written anywhere else.
//
// Slice 3 (Pinned N&N's, same key and shape; older pins load unchanged):
// a pin is made with "Pin" on a Nudges & Notes card and is no longer a
// card on Today's by itself. It is listed on Quests ("Pinned N&N's") with
// a switch for TODAY: on puts an ordinary placement (or, for a Note, an
// ordinary Note with the pin's words) on today in the pin's part of the
// day; off takes today's not-done ones away again (a done one locks it
// on). Every item may carry `slot` ('morning' | 'afternoon' | 'evening',
// the part of the day it was pinned from; missing = the time of day when
// switched on). Unpin on Quests or on Nudges & Notes. See buildShelfItems.
//
// Dated pins (TEMP Explore, 2026-12-17; same key and shape, older pins
// load unchanged): a nudge or Note added from Nudges & Notes for a future
// day carries `date` ('YYYY-MM-DD', local). It is listed there under
// "Coming up" and is not on Quests until that day (isPinDue); from then on
// it is an ordinary pin (switch off until switched on; it stays on Quests
// after its day, like any pin).
//
// A use is never stored here: it is an ordinary placement for today
// (lib/rnrs.js addPlacement), so it counts exactly as a planned nudge does
// (one nudge moment, lib/exploreMoments.js), or, for a sense idea, only
// through its Try it quest. usesToday reads those placements back.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { STARTER_TILES, RNR_SLOTS, PERMANENT_NUDGES, isPermanentKey } from './rnrs';
import { ideaByKey } from './exploreSenseIdeas';
import { nudgeIdentity } from './exploreHome';

export const PINS_KEY_PREFIX = 'explore_pins_v1_';
export const PIN_KINDS = ['nudge', 'sense', 'note'];

// A pinned Note's copied words: at most this many characters (the Note's
// own limit, lib/rnrNotes.js NOTE_MAX).
export const NOTE_COPY_MAX = 200;

const TILE = 'tile:';
const STARTER = 'starter:';
const SENSE_STARTER = 'starter:sense-';
const SENSE_OWN_STARTER = 'starter:sense-own-';
const OWN = 'own:';
const NOTE = 'note:';
// What an own idea's placement stores (lib/exploreSensePlan.js).
const OWN_PLACEMENT_PREFIX = 'sense-own-';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const STARTER_LABELS = Object.fromEntries([...STARTER_TILES, ...PERMANENT_NUDGES].map((t) => [t.key, t.label]));

// Shown for a pinned own tile while the user's tiles haven't been read
// (never dropped on a failed read).
export const PIN_FALLBACK_LABEL = 'Your nudge';

export function emptyPins() {
  return { items: [] };
}

// True for an id this kind can have. nudge: 'tile:<id>' or a starter that
// is not a sense idea; sense: a built-in idea's 'starter:sense-<sense>-<n>'
// or an own idea's 'own:<id>' (the shared 'starter:sense-own-<sense>' is
// never a pin); note: 'note:<id>'.
function validId(kind, id) {
  if (typeof id !== 'string') return false;
  if (kind === 'nudge') {
    if (id.startsWith(TILE)) return id.length > TILE.length;
    // The permanent N&N's (lib/rnrs.js PERMANENT_NUDGES) are never pins:
    // they are always on Quests already, so they get no Pin button.
    return id.startsWith(STARTER) && id.length > STARTER.length && !id.startsWith(SENSE_STARTER)
      && !isPermanentKey(id.slice(STARTER.length));
  }
  if (kind === 'sense') {
    if (id.startsWith(OWN)) return /^own:\S+$/.test(id);
    return id.startsWith(SENSE_STARTER) && !id.startsWith(SENSE_OWN_STARTER) && !!ideaByKey(id.slice(STARTER.length));
  }
  if (kind === 'note') return /^note:\S+$/.test(id);
  return false;
}

// A pinned Note's copy of its words: trimmed, at most NOTE_COPY_MAX ('' when
// there are none).
export function noteCopy(text) {
  return typeof text === 'string' ? text.trim().slice(0, NOTE_COPY_MAX).trim() : '';
}

// Pure: any stored value -> { items } (plus noteTicks while it has ids),
// cleaned as described above. options.today (local 'YYYY-MM-DD'): ticks of
// any other day are dropped.
export function cleanPins(raw, { today = null } = {}) {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [];
  const items = [];
  const ids = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object' || !PIN_KINDS.includes(item.kind)) continue;
    if (!validId(item.kind, item.id) || ids.has(item.id)) continue;
    const pinnedAt = typeof item.pinnedAt === 'string' ? item.pinnedAt : null;
    // Slice 3: the part of the day, only when it is one of the three.
    const slotPart = RNR_SLOTS.includes(item.slot) ? { slot: item.slot } : {};
    // Dated pins: the day it reaches Quests (nudges, Notes and, since
    // 2026-12-17 too, sense ideas).
    const datePart = typeof item.date === 'string' && DATE_RE.test(item.date) ? { date: item.date } : {};
    if (item.kind === 'note') {
      const text = noteCopy(item.text);
      if (!text) continue;
      ids.add(item.id);
      items.push({ kind: 'note', id: item.id, text, pinnedAt, ...slotPart, ...datePart });
      continue;
    }
    ids.add(item.id);
    items.push(item.kind === 'nudge'
      ? { kind: 'nudge', id: item.id, earns: item.earns === true, pinnedAt, ...slotPart, ...datePart }
      : { kind: item.kind, id: item.id, pinnedAt, ...slotPart, ...datePart });
  }
  const out = { items };
  const t = raw && typeof raw === 'object' ? raw.noteTicks : null;
  if (t && typeof t === 'object' && typeof t.date === 'string' && DATE_RE.test(t.date) && Array.isArray(t.ids)
    && (!today || t.date === today)) {
    const noteIds = new Set(items.filter((i) => i.kind === 'note').map((i) => i.id));
    const tickIds = [...new Set(t.ids.filter((id) => noteIds.has(id)))];
    if (tickIds.length > 0) out.noteTicks = { date: t.date, ids: tickIds };
  }
  return out;
}

// The stored pins (cleaned), or no pins when nothing is stored or it
// can't be read. Never throws. today (optional, local 'YYYY-MM-DD'): Note
// ticks of any other day are dropped.
export async function loadPins(userId, today = null) {
  if (!userId) return emptyPins();
  try {
    const raw = await AsyncStorage.getItem(PINS_KEY_PREFIX + userId);
    if (raw == null) return emptyPins();
    return cleanPins(JSON.parse(raw), { today });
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
// already pinned or not valid). earns is kept only for a nudge; a Note
// keeps a copy of `text` (noteCopy) and needs some words. Today's Note
// ticks are kept.
// slot (optional, slice 3): the part of the day it was pinned from.
export function pinItem(pins, { kind, id, earns = false, text = '', slot = null, date = null }, now = new Date()) {
  const current = cleanPins(pins);
  if (!validId(kind, id) || current.items.some((i) => i.id === id)) return current;
  const pinnedAt = now instanceof Date && !Number.isNaN(now.getTime()) ? now.toISOString() : null;
  const slotPart = RNR_SLOTS.includes(slot) ? { slot } : {};
  const datePart = typeof date === 'string' && DATE_RE.test(date) ? { date } : {};
  let item;
  if (kind === 'nudge') item = { kind, id, earns: earns === true, pinnedAt, ...slotPart, ...datePart };
  else if (kind === 'note') {
    const copy = noteCopy(text);
    if (!copy) return current;
    // Slice 3: one pin per words (a Note switched on from a pin is a new
    // row with the same words, and must not become a second pin).
    if (current.items.some((i) => i.kind === 'note' && i.text === copy)) return current;
    item = { kind, id, text: copy, pinnedAt, ...slotPart, ...datePart };
  } else item = { kind, id, pinnedAt, ...slotPart, ...datePart };
  return { ...current, items: [...current.items, item] };
}

// Pure: the pins without that id (and without its Note tick).
export function unpinItem(pins, id) {
  const current = cleanPins(pins);
  return cleanPins({ ...current, items: current.items.filter((i) => i.id !== id) });
}

// Pure: true when this pinned Note was marked read on `today`.
export function noteReadToday(pins, id, today) {
  const t = cleanPins(pins).noteTicks;
  return !!today && !!t && t.date === today && t.ids.includes(id);
}

// Pure: the pins with this pinned Note marked read today (once a day;
// another day's ticks are replaced). Unchanged when it isn't a pinned Note.
export function tickNote(pins, id, today) {
  const current = cleanPins(pins);
  if (!today || !DATE_RE.test(today) || !current.items.some((i) => i.kind === 'note' && i.id === id)) return current;
  const t = current.noteTicks && current.noteTicks.date === today ? current.noteTicks.ids : [];
  if (t.includes(id)) return current;
  return { ...current, noteTicks: { date: today, ids: [...t, id] } };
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

// An own sense idea's pin id: 'own:<own idea id>'; and back (null when it
// isn't one).
export function ownPinId(ownId) {
  return `${OWN}${ownId}`;
}
export function ownIdOfPin(pinId) {
  return typeof pinId === 'string' && pinId.startsWith(OWN) && pinId.length > OWN.length ? pinId.slice(OWN.length) : null;
}

// A Note's pin id: 'note:<rnr_notes id>'.
export function notePinId(noteId) {
  return `${NOTE}${noteId}`;
}

// True for an own idea's placement planned for this own idea: starter_key
// 'sense-own-<sense>' and this phone's plan map naming that own idea id
// (lib/exploreSensePlan.js, by placement id).
function isOwnPlacementFor(p, ownId, planMap) {
  return typeof p?.starter_key === 'string' && p.starter_key.startsWith(OWN_PLACEMENT_PREFIX)
    && !!planMap && planMap[p.id]?.ownId === ownId;
}

// Pure: today's OPEN placement for this own idea (see isOwnPlacementFor),
// first in the given order, or null. Never done, skipped or another day's.
export function findOpenOwnPlacement(placements, today, ownId, planMap = {}) {
  if (!today || !ownId) return null;
  return (placements || []).find((p) => p && p.plan_date === today && p.status === 'planned'
    && isOwnPlacementFor(p, ownId, planMap)) || null;
}

// Pure: how many placements for this own idea are done today.
export function ownUsesToday(placements, today, ownId, planMap = {}) {
  if (!today || !ownId) return 0;
  return (placements || []).filter((p) => p && p.plan_date === today && p.status === 'done'
    && isOwnPlacementFor(p, ownId, planMap)).length;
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
// Slice 2, options { ownIdeas, planMap }:
//   ownIdeas: the person's own sense ideas (lib/exploreSenses.js
//     loadOwnIdeas: { id, sense, text }) after a read, or null before one.
//     An own idea's pin shows its words live; a removed idea (or before
//     the read) shows no card, and the pin stays stored.
//   planMap: own ideas' placements on this phone (lib/exploreSensePlan.js),
//     for an own idea's "<n> today".
//   A pinned Note shows its copied words; its item has `read` (marked read
//   today) instead of uses (always 0) and an empty detail. Pinned Notes
//   come after every other pin.
export function buildPinnedItems(pins, placements, myTiles, today, { ownIdeas = null, planMap = {} } = {}) {
  const tilesRead = Array.isArray(myTiles);
  const tileLabels = new Map(tilesRead ? myTiles.filter((t) => t && t.id).map((t) => [t.id, t.label || '']) : []);
  const cleaned = cleanPins(pins);
  const out = [];
  const notes = [];
  for (const pin of cleaned.items) {
    let label = null;
    if (pin.kind === 'note') {
      notes.push({ type: 'pin', id: `pin-${pin.id}`, pin, label: pin.text, uses: 0, detail: '', read: noteReadToday(cleaned, pin.id, today) });
      continue;
    } else if (pin.kind === 'sense' && pin.id.startsWith(OWN)) {
      const ownId = ownIdOfPin(pin.id);
      const idea = Array.isArray(ownIdeas) ? ownIdeas.find((o) => o && o.id === ownId) : null;
      if (!idea || !idea.text) continue;
      const uses = ownUsesToday(placements, today, ownId, planMap);
      out.push({ type: 'pin', id: `pin-${pin.id}`, pin, label: idea.text, uses, detail: pinDetail(uses) });
      continue;
    } else if (pin.kind === 'sense') {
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
  return [...out, ...notes];
}

// Pure: Today's nudge items without the ones whose identity is pinned
// (those show only through their pinned card, so a use never shows twice).
// planMap (optional, slice 2): an own idea's placement is pinned when its
// own idea is ('own:<id>', by the plan map).
export function withoutPinned(nudgeItems, pinnedIds, planMap = {}) {
  const ids = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds || []);
  if (ids.size === 0) return nudgeItems || [];
  return (nudgeItems || []).filter((item) => {
    const p = item?.placement;
    if (ids.has(nudgeIdentity(p))) return false;
    const ownId = typeof p?.starter_key === 'string' && p.starter_key.startsWith(OWN_PLACEMENT_PREFIX) && planMap
      ? planMap[p.id]?.ownId : null;
    return !(ownId && ids.has(ownPinId(ownId)));
  });
}

// Pure: Today's groups (lib/exploreHome.js buildTodayGroups) with the
// pinned identities taken out of the Nudges; goals and trackers as given.
// With no pins the groups come back unchanged (the same object).
export function dropPinnedNudges(groups, pinnedIds, planMap = {}) {
  const ids = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds || []);
  if (!groups || ids.size === 0) return groups;
  return { ...groups, nudges: withoutPinned(groups.nudges, ids, planMap) };
}

// Pure (slice 2): Today's switched-on Note items (lib/exploreHome.js
// buildTodayNotes) without the pinned ones (they show through their pinned
// card, so a Note never shows twice).
export function withoutPinnedNotes(noteItems, pinnedIds) {
  const ids = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds || []);
  if (ids.size === 0) return noteItems || [];
  return (noteItems || []).filter((item) => !ids.has(notePinId(item?.note?.id)));
}

// --- Slice 3: Pinned N&N's ----------------------------------------------

// Quests > Sense (2026-12-10): sense ideas saved with "Later" are pins of
// kind 'sense' (built-in 'starter:sense-...' or own 'own:<id>'), listed on
// Quests' Sense tab instead of N&N's, never on the Nudges & Notes page.
// Their switch asks the part of the day each time (a stored slot is not
// used for them). Older sense pins (made with "Quest" on a Nudges & Notes
// card) simply show there too.
export function isSensePin(pin) {
  return !!pin && pin.kind === 'sense';
}

// Pure: "Later" on a Sense idea ({ key, own }; own ideas by their own id).
// Returns { pins, result }: result 'added' (pins has it at the end, no
// slot), 'duplicate' (already on the list; pins unchanged) or 'failed'
// (not a valid idea; pins unchanged).
// date (optional, 2026-12-17): a future 'YYYY-MM-DD' -> Coming up until then.
export function addSenseLater(pins, idea, now = new Date(), { date = null } = {}) {
  const current = cleanPins(pins);
  if (!idea || typeof idea.key !== 'string' || !idea.key) return { pins: current, result: 'failed' };
  const id = idea.own ? ownPinId(idea.key) : `${STARTER}${idea.key}`;
  if (current.items.some((i) => i.id === id)) return { pins: current, result: 'duplicate' };
  const next = pinItem(current, { kind: 'sense', id, date }, now);
  return next.items.length > current.items.length ? { pins: next, result: 'added' } : { pins: current, result: 'failed' };
}

// Pure: E&E's Add picker on Nudges & Notes (2026-12-10): a new Nudge goes
// to Quests > N&N's (off), not on today. choice: { starterKey } or
// { tileId }; slot: the part of the day it was added under; earns: its
// token choice. Returns { pins, result }: 'added', 'duplicate' (already on
// Quests; pins unchanged) or 'failed' (not a nudge; pins unchanged).
export function addNudgeToQuests(pins, choice, { slot = null, earns = false, date = null } = {}, now = new Date()) {
  const current = cleanPins(pins);
  const id = choice?.tileId ? `${TILE}${choice.tileId}` : choice?.starterKey ? `${STARTER}${choice.starterKey}` : null;
  if (!id || !validId('nudge', id)) return { pins: current, result: 'failed' };
  if (current.items.some((i) => i.id === id)) return { pins: current, result: 'duplicate' };
  const next = pinItem(current, { kind: 'nudge', id, earns: earns === true, slot, date }, now);
  return next.items.length > current.items.length ? { pins: next, result: 'added' } : { pins: current, result: 'failed' };
}

// Shown for a pinned own sense idea whose words can't be found (not read
// yet, or the idea was removed), so the pin can still be unpinned.
export const PIN_IDEA_FALLBACK_LABEL = 'Your idea';

// Pure: a pin's words, or null when its source is unknown (a removed own
// idea or archived own tile, an unknown starter). Same rules as
// buildPinnedItems; an own tile before the tiles are read shows
// PIN_FALLBACK_LABEL.
export function pinLabelFor(pin, { myTiles = null, ownIdeas = null } = {}) {
  if (!pin || typeof pin.id !== 'string') return null;
  if (pin.kind === 'note') return pin.text || null;
  if (pin.kind === 'sense' && pin.id.startsWith(OWN)) {
    const ownId = ownIdOfPin(pin.id);
    const idea = Array.isArray(ownIdeas) ? ownIdeas.find((o) => o && o.id === ownId) : null;
    return idea?.text || null;
  }
  if (pin.kind === 'sense') return ideaByKey(pin.id.slice(STARTER.length))?.text || null;
  if (pin.id.startsWith(TILE)) {
    if (!Array.isArray(myTiles)) return PIN_FALLBACK_LABEL;
    const tile = myTiles.find((t) => t && t.id === pin.id.slice(TILE.length));
    return tile ? (tile.label || null) : null;
  }
  return STARTER_LABELS[pin.id.slice(STARTER.length)] || null;
}

// What a Nudges & Notes placement would be pinned as: { kind, id }, or
// null. An own sense idea's placement pins its own idea ('own:<id>', by
// this phone's plan map); everything else as pinTargetFor.
export function pinTargetForPlacement(placement, planMap = {}) {
  const sk = placement?.starter_key;
  if (typeof sk === 'string' && sk.startsWith(OWN_PLACEMENT_PREFIX)) {
    const ownId = planMap && placement.id ? planMap[placement.id]?.ownId : null;
    return typeof ownId === 'string' && ownId ? { kind: 'sense', id: ownPinId(ownId) } : null;
  }
  return pinTargetFor(placement);
}

// Pure: true when this placement's nudge (or own idea) is pinned.
export function isPlacementPinned(pins, placement, planMap = {}) {
  const target = pinTargetForPlacement(placement, planMap);
  return !!target && pinnedIdSet(pins).has(target.id);
}

// Pure: the pinned Note with these words, or null. A Note is pinned by its
// words, so a Note switched on from a pin (a new row) shows as pinned too.
export function pinForNote(pins, note) {
  const copy = noteCopy(note?.note_text);
  if (!copy) return null;
  return cleanPins(pins).items.find((i) => i.kind === 'note' && i.text === copy) || null;
}

// Pure: today's not-skipped placements (or, for a Note pin, today's Notes
// with the same words) that come from this pin. Each: { done, placement }
// or { done, note }.
export function pinCopiesToday(pin, { placements = [], notes = [], today = null, planMap = {} } = {}) {
  if (!pin || !today) return [];
  if (pin.kind === 'note') {
    return (notes || [])
      .filter((n) => n && n.plan_date === today && noteCopy(n.note_text) === pin.text)
      .map((n) => ({ done: !!n.done_at, note: n }));
  }
  const ownId = ownIdOfPin(pin.id);
  return (placements || [])
    .filter((p) => p && p.plan_date === today && p.status !== 'skipped'
      && (ownId ? isOwnPlacementFor(p, ownId, planMap) : nudgeIdentity(p) === pin.id))
    .map((p) => ({ done: p.status === 'done', placement: p }));
}

// "Fri 20 Dec" for a local 'YYYY-MM-DD' ('' when it isn't one).
export function shortDayLabel(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

// Pure: true when a pin is on Quests by now: it has no date, no today was
// given, or its date is today or earlier.
export function isPinDue(pin, today) {
  if (!pin || !pin.date || !today) return true;
  return pin.date <= today;
}

// Pure: "Coming up" (dated pins not due yet), soonest first. Each:
// { id, pin, label, date, slot }. kinds: which pin kinds (Nudges & Notes:
// nudge + note; Quests > Sense: sense).
export function buildComingUp(pins, { myTiles = null, ownIdeas = null, today = null, kinds = ['nudge', 'note'] } = {}) {
  if (!today) return [];
  return cleanPins(pins).items
    .filter((pin) => kinds.includes(pin.kind) && pin.date && pin.date > today)
    .map((pin) => ({
      id: `soon-${pin.id}`,
      pin,
      label: pinLabelFor(pin, { myTiles, ownIdeas }) || (pin.kind === 'sense' ? PIN_IDEA_FALLBACK_LABEL : PIN_FALLBACK_LABEL),
      date: pin.date,
      slot: pin.slot || null,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Pure: Quests' "Pinned N&N's" rows (and Nudges & Notes' Pinned section),
// in pin order, Notes after the rest. Each:
//   { id: 'shelf-<pin id>', pin, label, known, slot, on, locked, copies }
//   label: the words (a fallback when unknown, so it can be unpinned);
//   known: false when the source is gone (no switch then);
//   slot: the pin's part of the day or null;
//   on: something from this pin is on today (planned or done);
//   locked: one of today's is done (the switch stays on).
// permanent (TEMP Explore, 2026-12-17): when true, the permanent N&N's
// (lib/rnrs.js PERMANENT_NUDGES) come first, each with pin.permanent and
// pin.daily (no Unpin; same switch for today).
// Dated pins whose day hasn't come yet (isPinDue with today) are left out.
export function buildShelfItems(pins, { placements = [], notes = [], myTiles = null, ownIdeas = null, planMap = {}, today = null, permanent = false } = {}) {
  const permPins = permanent
    ? PERMANENT_NUDGES.map((p) => ({ kind: 'nudge', id: `${STARTER}${p.key}`, slot: p.slot, permanent: true, daily: p.daily }))
    : [];
  const due = cleanPins(pins).items.filter((pin) => isPinDue(pin, today));
  const rows = [...permPins, ...due].map((pin) => {
    const label = pinLabelFor(pin, { myTiles, ownIdeas });
    const copies = pinCopiesToday(pin, { placements, notes, today, planMap });
    return {
      id: `shelf-${pin.id}`,
      pin,
      label: label || (pin.kind === 'sense' ? PIN_IDEA_FALLBACK_LABEL : PIN_FALLBACK_LABEL),
      known: !!label,
      slot: pin.slot || null,
      on: copies.length > 0,
      locked: copies.some((c) => c.done),
      copies,
    };
  });
  return [...rows.filter((r) => r.pin.kind !== 'note'), ...rows.filter((r) => r.pin.kind === 'note')];
}
