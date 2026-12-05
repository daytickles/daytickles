// lib/hints.js
//
// One-time hint cards (components/HintCard.js): the list of hints and
// which ones this user has seen, on this phone only.
//
// Each hint: key, version, modes it shows in ('reflect' | 'explore'),
// title, and body (one string, or { reflect, explore } when the words
// differ by mode). Bump `version` when a hint is reworded and it shows
// again to everyone who saw the old one.
//
// "Got it" stores the hint's version (AsyncStorage hints_seen_v1_<userId>,
// a JSON map key -> version). "Show again" stores nothing: the card hides
// for the rest of this visit to the screen (snoozeHint, in memory) and
// shows the next time the screen opens. Settings' "Replay hints" clears
// the stored map. Every read and write is best-effort and never throws;
// a failed read shows nothing (never a hint that may already be done).
//
// Nothing here goes to the server.

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PREFIX = 'hints_seen_v1_';

export const HINTS = {
  'rhythm-rings': {
    version: 1,
    modes: ['explore'],
    title: 'Reading the rings',
    body: 'Each wedge is a morning, afternoon or evening of your week. Each ring is a kind of moment: Polaroids and senses on the outside, Goal steps in the middle. A lit segment means you saved something then. Tap a wedge to see what it was.',
  },
  'pssst-tick': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Pssst!',
    body: {
      reflect: 'Tick this if you did it after hearing a Pssst!. Then tap Save it: it counts on the Pssst! pill on Home.',
      explore: 'Tick this if an Awareness cue sent you here. It counts on the Pssst! circle on Home and in Rhythm.',
    },
  },
};

// Pure: the hint's words for this mode, or null when it doesn't show in
// this mode (or there is no such hint).
export function hintFor(key, mode) {
  const hint = HINTS[key];
  if (!hint || !hint.modes.includes(mode)) return null;
  const body = typeof hint.body === 'string' ? hint.body : hint.body?.[mode];
  if (!body) return null;
  return { key, version: hint.version, title: hint.title, body };
}

// Pure: should a hint with this version show, given the stored map?
export function isHintDue(seenMap, key, version) {
  const seen = seenMap && Number(seenMap[key]);
  return !(Number.isFinite(seen) && seen >= version);
}

// This app session's copy of each user's map, so a card doesn't flash
// in before the read lands on every screen visit.
const seenCache = new Map();

// { map, error }. Never throws.
export async function loadSeenHints(userId) {
  if (!userId) return { map: {}, error: null };
  if (seenCache.has(userId)) return { map: seenCache.get(userId), error: null };
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + userId);
    const parsed = raw ? JSON.parse(raw) : {};
    const map = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    seenCache.set(userId, map);
    return { map, error: null };
  } catch (error) {
    return { map: null, error };
  }
}

export function cachedSeenHints(userId) {
  return userId ? seenCache.get(userId) || null : null;
}

// "Got it": this version of the hint is done for this user on this phone.
export async function markHintSeen(userId, key, version) {
  if (!userId) return;
  const map = { ...(seenCache.get(userId) || {}), [key]: version };
  seenCache.set(userId, map);
  try {
    await AsyncStorage.setItem(KEY_PREFIX + userId, JSON.stringify(map));
  } catch {
    // Best-effort: it may show again after the app restarts.
  }
}

// Settings "Replay hints": every hint shows again.
export async function resetHints(userId) {
  if (!userId) return false;
  seenCache.set(userId, {});
  snoozed.clear();
  try {
    await AsyncStorage.removeItem(KEY_PREFIX + userId);
    return true;
  } catch {
    return false;
  }
}

// "Show again": hidden for the rest of this screen visit. Kept with the
// screen's route key, so a screen opened afresh (a new key, e.g. Quick
// Quest) shows it again; a tab, whose key stays the same, is let go by
// HintCard when it loses focus. Any app restart clears it too.
const snoozed = new Map();
export function snoozeHint(key, routeKey) { snoozed.set(key, routeKey ?? null); }
export function unsnoozeHint(key) { snoozed.delete(key); }
export function isHintSnoozed(key, routeKey) {
  return snoozed.has(key) && snoozed.get(key) === (routeKey ?? null);
}
