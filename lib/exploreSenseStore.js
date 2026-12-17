// lib/exploreSenseStore.js
//
// TEMPORARY (closed testing) -- E&E Sense on the server (2026-12-18,
// migration 0095): which senses are switched on (explore_sense_settings)
// and the person's own ideas (explore_own_ideas). Same functions and
// answers as the phone-only ones in lib/exploreSenses.js, which callers
// used before; those stay for the one-time upload and for tests.
//
// One-time upload: the first time either is read or written for a user
// on this phone, whatever the phone still holds (explore_senses_on_v1_ /
// explore_own_ideas_v1_) is sent up, then removed, and
// explore_sense_moved_v1_<userId> = '1' is kept. The server wins where it
// already has something: a senses row made on another phone is kept; own
// ideas are added up to the 20 (same text and sense, or same id, skipped).
// Until the upload has worked (offline, say) reads and writes stay on the
// phone, exactly as before, and the upload is tried again next time.
//
// After a good read or write the answer is kept on the phone
// (explore_sense_cache_v1_<userId> { on, ideas }) and used only when the
// server can't be reached. Both keys are removed on sign-out and Delete
// Account (lib/exploreHome.js clearExploreLocal).
//
// Nothing here throws.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { SENSE_KEYS } from './exploreSenseIdeas';
import {
  SENSES_ON_KEY_PREFIX, OWN_IDEAS_KEY_PREFIX, OWN_IDEA_MAX, OWN_TEXT_MAX,
  cleanSensesOn, cleanIdeaText, cleanOwnIdeas,
  loadSensesOn as loadSensesOnLocal, saveSensesOn as saveSensesOnLocal,
  loadOwnIdeas as loadOwnIdeasLocal, addOwnIdea as addOwnIdeaLocal, removeOwnIdea as removeOwnIdeaLocal,
} from './exploreSenses';

export const SENSE_MOVED_KEY_PREFIX = 'explore_sense_moved_v1_';
export const SENSE_CACHE_KEY_PREFIX = 'explore_sense_cache_v1_';

const SETTINGS = 'explore_sense_settings';
const IDEAS = 'explore_own_ideas';

// ---------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------

// A server row -> the phone's idea shape.
export function ideaFromRow(row) {
  return row && typeof row === 'object'
    ? { id: row.id, sense: row.sense, text: row.idea_text, createdAt: row.created_at }
    : null;
}

// The phone's own ideas that should go up: not already on the server (by
// id, or same sense and text, any case), oldest first so the newest are
// the ones left out when there's no room; at most `room`.
export function ideasToUpload(local, server, room) {
  const have = cleanOwnIdeas(server);
  const ids = new Set(have.map((o) => o.id));
  const same = (a) => have.some((o) => o.sense === a.sense && o.text.toLowerCase() === a.text.toLowerCase());
  const fresh = cleanOwnIdeas(local).filter((o) => /^own-[a-z0-9]{1,40}$/.test(o.id) && !ids.has(o.id) && !same(o));
  return fresh.reverse().slice(0, Math.max(0, room));
}

function newOwnId(now, rng) {
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += Math.floor(rng() * 36).toString(36);
  return `own-${now.toString(36)}${suffix}`;
}

// ---------------------------------------------------------------------
// Phone cache
// ---------------------------------------------------------------------

async function readCache(userId) {
  try {
    const raw = await AsyncStorage.getItem(SENSE_CACHE_KEY_PREFIX + userId);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

async function writeCache(userId, patch) {
  try {
    const cur = await readCache(userId);
    await AsyncStorage.setItem(SENSE_CACHE_KEY_PREFIX + userId, JSON.stringify({ ...cur, ...patch }));
  } catch {
    // Best-effort only.
  }
}

// ---------------------------------------------------------------------
// Server reads (never throw): { value, error }
// ---------------------------------------------------------------------

async function fetchSensesOn(userId) {
  try {
    const { data, error } = await supabase.from(SETTINGS).select('senses_on').eq('user_id', userId).maybeSingle();
    if (error) return { value: null, error };
    return { value: data ? cleanSensesOn(data.senses_on) : null, error: null };
  } catch (e) {
    return { value: null, error: e };
  }
}

async function fetchOwnIdeas(userId) {
  try {
    const { data, error } = await supabase
      .from(IDEAS)
      .select('id, sense, idea_text, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) return { value: null, error };
    return { value: cleanOwnIdeas((data || []).map(ideaFromRow)), error: null };
  } catch (e) {
    return { value: null, error: e };
  }
}

// ---------------------------------------------------------------------
// One-time upload
// ---------------------------------------------------------------------

const uploads = new Map();

async function uploadNow(userId) {
  try {
    if ((await AsyncStorage.getItem(SENSE_MOVED_KEY_PREFIX + userId)) === '1') return true;
    const hasOn = (await AsyncStorage.getItem(SENSES_ON_KEY_PREFIX + userId)) != null;
    if (hasOn) {
      const on = await loadSensesOnLocal(userId);
      // Kept if the server already has a row (another phone chose).
      const { error } = await supabase
        .from(SETTINGS)
        .upsert({ user_id: userId, senses_on: on }, { onConflict: 'user_id', ignoreDuplicates: true });
      if (error) return false;
    }
    const local = await loadOwnIdeasLocal(userId);
    if (local.length) {
      const server = await fetchOwnIdeas(userId);
      if (server.error) return false;
      const rows = ideasToUpload(local, server.value, OWN_IDEA_MAX - server.value.length).map((o) => ({
        user_id: userId, id: o.id, sense: o.sense, idea_text: o.text, created_at: o.createdAt,
      }));
      if (rows.length) {
        const { error } = await supabase.from(IDEAS).upsert(rows, { onConflict: 'user_id,id', ignoreDuplicates: true });
        if (error) return false;
      }
    }
    await AsyncStorage.setItem(SENSE_MOVED_KEY_PREFIX + userId, '1');
    await AsyncStorage.multiRemove([SENSES_ON_KEY_PREFIX + userId, OWN_IDEAS_KEY_PREFIX + userId]);
    return true;
  } catch {
    return false;
  }
}

// true once this phone's Sense data is on the server (or there was none).
// One upload at a time per user; a failed one is tried again next call.
export function ensureSenseUploaded(userId) {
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
// Senses switched on (same answers as lib/exploreSenses.js)
// ---------------------------------------------------------------------

// Never chosen: all five. Server not reachable: the last answer kept on
// this phone, else all five.
export async function loadSensesOn(userId) {
  if (!userId) return [...SENSE_KEYS];
  if (!(await ensureSenseUploaded(userId))) return loadSensesOnLocal(userId);
  const { value, error } = await fetchSensesOn(userId);
  if (error) {
    const cache = await readCache(userId);
    return Array.isArray(cache.on) ? cleanSensesOn(cache.on) : [...SENSE_KEYS];
  }
  const on = value || [...SENSE_KEYS];
  writeCache(userId, { on });
  return on;
}

// Returns true when saved.
export async function saveSensesOn(userId, on) {
  if (!userId) return false;
  if (!(await ensureSenseUploaded(userId))) return saveSensesOnLocal(userId, on);
  const clean = cleanSensesOn(on);
  try {
    const { error } = await supabase
      .from(SETTINGS)
      .upsert({ user_id: userId, senses_on: clean, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) return false;
    writeCache(userId, { on: clean });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// Own ideas (same answers as lib/exploreSenses.js)
// ---------------------------------------------------------------------

// Newest first. Server not reachable: the last list kept on this phone.
export async function loadOwnIdeas(userId) {
  if (!userId) return [];
  if (!(await ensureSenseUploaded(userId))) return loadOwnIdeasLocal(userId);
  const { value, error } = await fetchOwnIdeas(userId);
  if (error) {
    const cache = await readCache(userId);
    return cleanOwnIdeas(cache.ideas);
  }
  writeCache(userId, { ideas: value });
  return value;
}

// { ok, ideas, reason? }: reason 'sense' | 'empty' | 'long' | 'duplicate'
// | 'full' | 'storage' (couldn't save; ideas as they were).
export async function addOwnIdea(userId, { sense, text } = {}, { now = Date.now(), rng = Math.random } = {}) {
  if (!userId) return { ok: false, ideas: [], reason: 'storage' };
  if (!(await ensureSenseUploaded(userId))) return addOwnIdeaLocal(userId, { sense, text }, { now, rng });
  const { value, error } = await fetchOwnIdeas(userId);
  const current = error ? cleanOwnIdeas((await readCache(userId)).ideas) : value;
  if (error) return { ok: false, ideas: current, reason: 'storage' };
  if (!SENSE_KEYS.includes(sense)) return { ok: false, ideas: current, reason: 'sense' };
  const clean = cleanIdeaText(text);
  if (!clean) return { ok: false, ideas: current, reason: 'empty' };
  if (clean.length > OWN_TEXT_MAX) return { ok: false, ideas: current, reason: 'long' };
  if (current.some((o) => o.sense === sense && o.text.toLowerCase() === clean.toLowerCase())) {
    return { ok: false, ideas: current, reason: 'duplicate' };
  }
  if (current.length >= OWN_IDEA_MAX) return { ok: false, ideas: current, reason: 'full' };
  const idea = { id: newOwnId(now, rng), sense, text: clean, createdAt: new Date(now).toISOString() };
  try {
    const { error: insertError } = await supabase.from(IDEAS).insert({
      user_id: userId, id: idea.id, sense, idea_text: clean, created_at: idea.createdAt,
    });
    if (insertError) {
      // The server's 20 cap (another phone added some meanwhile).
      const full = insertError.code === '23514' && /at most 20/.test(insertError.message || '');
      return { ok: false, ideas: current, reason: full ? 'full' : 'storage' };
    }
  } catch {
    return { ok: false, ideas: current, reason: 'storage' };
  }
  const next = [idea, ...current];
  writeCache(userId, { ideas: next });
  return { ok: true, ideas: next };
}

// Removes one own idea by id; returns the ideas now kept (unchanged if it
// can't be removed or the id is unknown).
export async function removeOwnIdea(userId, id) {
  if (!userId) return [];
  if (!(await ensureSenseUploaded(userId))) return removeOwnIdeaLocal(userId, id);
  const current = await loadOwnIdeas(userId);
  if (!current.some((o) => o.id === id)) return current;
  try {
    const { error } = await supabase.from(IDEAS).delete().eq('user_id', userId).eq('id', id);
    if (error) return current;
  } catch {
    return current;
  }
  const next = current.filter((o) => o.id !== id);
  writeCache(userId, { ideas: next });
  return next;
}
