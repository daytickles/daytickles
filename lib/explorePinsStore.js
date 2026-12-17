// lib/explorePinsStore.js
//
// TEMPORARY (closed testing) -- E&E Quests pins on the server (2026-12-18,
// migration 0095, table explore_pins): Pinned N&N's and Sense ideas,
// including dated ones waiting under Coming up. Same loadPins / savePins
// answers as the phone-only ones in lib/explorePins.js (which keeps the
// pure pin logic and the old storage functions, used here for the upload
// and by tests).
//
// One row per pin: pin_id, kind, slot, pin_date (a dated pin's day), earns
// (nudges only), note_text (a pinned Note's copy of its words), ticked_on
// (the local day a pinned Note was ticked; only today's ticks count, like
// noteTicks on the phone), pinned_at.
//
// One-time upload: the first load or save for a user on this phone sends
// up whatever explore_pins_v1_<userId> still holds (pins the server
// already has are left as they are), then removes it and keeps
// explore_pins_moved_v1_<userId> = '1'. Until that has worked (offline,
// say) pins stay on the phone exactly as before and the upload is tried
// again next time.
//
// After a good load or save the pins are kept on the phone
// (explore_pins_cache_v1_<userId>) and used only when the server can't be
// reached. Saves run one at a time per user, in order. Both keys are
// removed on sign-out and Delete Account (lib/exploreHome.js
// clearExploreLocal). Nothing here throws.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import {
  PINS_KEY_PREFIX, cleanPins, emptyPins,
  loadPins as loadPinsLocal, savePins as savePinsLocal,
} from './explorePins';

export const PINS_MOVED_KEY_PREFIX = 'explore_pins_moved_v1_';
export const PINS_CACHE_KEY_PREFIX = 'explore_pins_cache_v1_';

const TABLE = 'explore_pins';
const COLUMNS = 'pin_id, kind, slot, pin_date, earns, note_text, ticked_on, pinned_at';

// ---------------------------------------------------------------------
// Pure (exported for tests)
// ---------------------------------------------------------------------

// Pins (any shape) -> table rows for userId. A pinned Note ticked on
// noteTicks.date gets that date in ticked_on.
export function rowsFromPins(userId, pins, now = new Date()) {
  const clean = cleanPins(pins);
  const ticks = clean.noteTicks || null;
  const ticked = new Set(ticks ? ticks.ids : []);
  const fallbackAt = now.toISOString();
  return clean.items.map((i) => ({
    user_id: userId,
    pin_id: i.id,
    kind: i.kind,
    slot: i.slot || null,
    pin_date: i.date || null,
    earns: i.kind === 'nudge' && i.earns === true,
    note_text: i.kind === 'note' ? i.text : null,
    ticked_on: i.kind === 'note' && ticked.has(i.id) ? ticks.date : null,
    pinned_at: i.pinnedAt || fallbackAt,
  }));
}

// Table rows -> pins (cleaned), oldest pin first. today (optional): only
// that day's Note ticks; without it, the latest day that has any.
export function pinsFromRows(rows, today = null) {
  const list = (Array.isArray(rows) ? rows : [])
    .filter((r) => r && typeof r === 'object')
    .sort((a, b) => (String(a.pinned_at) < String(b.pinned_at) ? -1 : String(a.pinned_at) > String(b.pinned_at) ? 1 : 0));
  const items = list.map((r) => ({
    kind: r.kind,
    id: r.pin_id,
    pinnedAt: r.pinned_at || null,
    ...(r.slot ? { slot: r.slot } : {}),
    ...(r.pin_date ? { date: String(r.pin_date).slice(0, 10) } : {}),
    ...(r.kind === 'nudge' ? { earns: r.earns === true } : {}),
    ...(r.kind === 'note' ? { text: r.note_text } : {}),
  }));
  const tickDays = list.filter((r) => r.kind === 'note' && r.ticked_on).map((r) => String(r.ticked_on).slice(0, 10));
  const day = today || tickDays.sort().pop() || null;
  const ids = day ? list.filter((r) => r.kind === 'note' && r.ticked_on && String(r.ticked_on).slice(0, 10) === day).map((r) => r.pin_id) : [];
  return cleanPins(ids.length ? { items, noteTicks: { date: day, ids } } : { items }, { today });
}

// ---------------------------------------------------------------------
// Phone cache
// ---------------------------------------------------------------------

async function readCache(userId, today) {
  try {
    const raw = await AsyncStorage.getItem(PINS_CACHE_KEY_PREFIX + userId);
    return raw ? cleanPins(JSON.parse(raw), { today }) : emptyPins();
  } catch {
    return emptyPins();
  }
}

async function writeCache(userId, pins) {
  try {
    await AsyncStorage.setItem(PINS_CACHE_KEY_PREFIX + userId, JSON.stringify(cleanPins(pins)));
  } catch {
    // Best-effort only.
  }
}

// ---------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------

async function fetchRows(userId) {
  try {
    const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq('user_id', userId);
    if (error) return { rows: null, error };
    return { rows: data || [], error: null };
  } catch (e) {
    return { rows: null, error: e };
  }
}

const uploads = new Map();

async function uploadNow(userId) {
  try {
    if ((await AsyncStorage.getItem(PINS_MOVED_KEY_PREFIX + userId)) === '1') return true;
    if ((await AsyncStorage.getItem(PINS_KEY_PREFIX + userId)) != null) {
      const local = await loadPinsLocal(userId);
      const rows = rowsFromPins(userId, local);
      if (rows.length) {
        // Pins the server already has (another phone) stay as they are.
        const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'user_id,pin_id', ignoreDuplicates: true });
        if (error) return false;
      }
    }
    await AsyncStorage.setItem(PINS_MOVED_KEY_PREFIX + userId, '1');
    await AsyncStorage.removeItem(PINS_KEY_PREFIX + userId);
    return true;
  } catch {
    return false;
  }
}

// true once this phone's pins are on the server (or there were none).
export function ensurePinsUploaded(userId) {
  if (!userId) return Promise.resolve(false);
  if (!uploads.has(userId)) {
    const p = uploadNow(userId).then((ok) => {
      if (!ok) uploads.delete(userId);
      return ok;
    });
    uploads.set(userId, p);
  }
  return uploads.get(userId);
}

// ---------------------------------------------------------------------
// The same answers as lib/explorePins.js loadPins / savePins
// ---------------------------------------------------------------------

// The pins (cleaned). Server not reachable: the last pins kept on this
// phone. today (optional, local 'YYYY-MM-DD'): other days' Note ticks are
// dropped.
export async function loadPins(userId, today = null) {
  if (!userId) return emptyPins();
  if (!(await ensurePinsUploaded(userId))) return loadPinsLocal(userId, today);
  const { rows, error } = await fetchRows(userId);
  if (error) return readCache(userId, today);
  const pins = pinsFromRows(rows, today);
  writeCache(userId, pins);
  return pins;
}

const saveQueues = new Map();

async function saveNow(userId, pins) {
  if (!(await ensurePinsUploaded(userId))) return savePinsLocal(userId, pins);
  const rows = rowsFromPins(userId, pins);
  const keep = new Set(rows.map((r) => r.pin_id));
  try {
    const { rows: current, error: readError } = await fetchRows(userId);
    if (readError) return false;
    if (rows.length) {
      const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'user_id,pin_id' });
      if (error) return false;
    }
    const gone = current.map((r) => r.pin_id).filter((id) => !keep.has(id));
    if (gone.length) {
      const { error } = await supabase.from(TABLE).delete().eq('user_id', userId).in('pin_id', gone);
      if (error) return false;
    }
  } catch {
    return false;
  }
  writeCache(userId, pins);
  return true;
}

// Returns true when saved. Saves for one user run in the order made.
export function savePins(userId, pins) {
  if (!userId) return Promise.resolve(false);
  const prev = saveQueues.get(userId) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => saveNow(userId, pins));
  saveQueues.set(userId, next);
  return next;
}
