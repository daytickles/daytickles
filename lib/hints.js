// lib/hints.js
//
// One-time hint cards (components/HintCard.js) and the Home tours: the
// list of hints, which ones this user has seen (on this phone only), and
// the in-memory rules that decide which one may show right now.
//
// Each hint: version, modes it shows in ('reflect' | 'explore'), title,
// and body (one string, or { reflect, explore } when the words differ by
// mode). Bump `version` when a hint is reworded and it shows again to
// everyone who saw the old one. Words as signed off 2026-12-18
// (hint_list_draft.md).
//
// A tour (TOURS) is a list of hint keys shown one after another on one
// screen ("1 of 4", Next), the first time that screen opens in its mode.
//
// Rules (all in memory, reset by an app restart):
//   - "Got it" stores the hint's (or tour's) version: AsyncStorage
//     hints_seen_v1_<userId>, a JSON map key -> version. A tour is stored
//     as 'tour:<key>'.
//   - "Show again" hides it for the rest of this screen visit only.
//   - One per screen visit: the first hint (or tour) to show on a screen
//     claims the visit; the others wait for a later visit. A visit ends
//     when the screen loses focus (HintCard tells us) or a screen opened
//     afresh has a new route key.
//   - Paused while the welcome is open (setHintsPaused).
// Every read and write is best-effort and never throws; a failed read
// shows nothing (never a hint that may already be done).
//
// In the account too (2026-12-18, migration 0096 hints_seen): the first
// read in each app session also reads the server's map (waiting at most
// SERVER_WAIT_MS) and merges the two, keeping the higher version of each
// key. When the phone had something the server didn't (the first time,
// or a "Got it" made offline), the merged map is sent up. Every "Got it"
// is sent up too, after the phone write. No server (offline, or 0096 not
// applied yet): exactly as before, phone only. "Replay hints" empties
// both. Only hint keys and version numbers are stored.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const KEY_PREFIX = 'hints_seen_v1_';
const TABLE = 'hints_seen';
// How long the first read of an app session waits for the server.
export const SERVER_WAIT_MS = 2500;

export const HINTS = {
  // --- Both modes ---------------------------------------------------------
  'pssst-tick': {
    version: 2,
    modes: ['reflect', 'explore'],
    title: 'Pssst!',
    body: {
      reflect: 'Tick this if this is in response to a Pssst!. Then tap Save it: it counts on the Pssst! pill on Home.',
      explore: 'Tick this if a Pssst! brought you here. It counts on the Pssst! circle on Home and in Rhythm.',
    },
  },
  'tickle-pics': {
    version: 2,
    modes: ['reflect', 'explore'],
    title: 'Tickle Pics',
    body: 'All your photos and Polaroids live here. Tap any one to open it, or pinch to zoom in.',
  },
  'calendar': {
    version: 2,
    modes: ['reflect', 'explore'],
    title: 'Your Calendar',
    body: "Each day shows what you've saved. Tap a day to see the details.",
  },
  'stash': {
    version: 2,
    modes: ['reflect', 'explore'],
    title: 'Tickle Stash',
    body: {
      reflect: 'All your saved Tickles in one place. Visit Ripple to see Tickles shared with you.',
      explore: "Every quest you've saved, newest first. Tap Add Note to add a more personal entry.",
    },
  },
  'nudges-notes': {
    version: 2,
    modes: ['reflect', 'explore'],
    title: 'Nudges & Notes',
    body: {
      reflect: "Plan small things for the morning, afternoon or evening. Tap Done when you've completed one.",
      explore: 'Plan small things for the morning, afternoon or evening. Tap Quest on one to keep it on your Quests tab; Un Quest takes it off.',
    },
  },

  // --- R&R Home tour --------------------------------------------------------
  'home-r-new-tickle': {
    version: 2,
    modes: ['reflect'],
    title: 'New Tickle',
    body: 'Capture something that made your day. Add a Vibe and/or Ripple it if you like.',
  },
  'home-r-quick-tickle': {
    version: 2,
    modes: ['reflect'],
    title: 'Quick Tickle',
    body: 'In a hurry? Tap here to log a Vibe in one tap. No words needed!',
  },
  'home-r-dice': {
    version: 1,
    modes: ['reflect'],
    title: 'The dice',
    body: 'A Quick Quest: one small thing to try when you have a minute.',
  },
  'home-r-pssst': {
    version: 2,
    modes: ['reflect'],
    title: 'Pssst!',
    body: 'Turns from red to green as you do Quick Quests in response to Pssst! cues. Tap it to see how.',
  },

  // --- R&R, other ---------------------------------------------------------
  'home-r-cards': {
    version: 2,
    modes: ['reflect'],
    title: 'Your cards',
    body: 'Swipe through your cards: Nudges & Notes, Goals, Day Dots and more. Choose which cards to display in Settings.',
  },
  'your-week': {
    version: 1,
    modes: ['reflect'],
    title: 'Your Week',
    body: 'A look back at your week: your Vibes, dots and what you did.',
  },

  // --- E&E Home tour --------------------------------------------------------
  'home-e-ring': {
    version: 2,
    modes: ['explore'],
    title: 'Your Donut',
    body: 'The outer ring lights up when you complete a "sense" experience, while the inner ring lights up when your chosen quests are tagged with a Vibe (Grin, Give or Glow)...',
  },
  'home-e-dots': {
    version: 2,
    modes: ['explore'],
    title: 'The five dots',
    body: 'A dot lights up for each type of activity you complete today: a Nudge, Goal, Tracker, Quick Quest or Polaroid sent. Tap the donut to discover more.',
  },
  'home-e-pssst': {
    version: 2,
    modes: ['explore'],
    title: 'Pssst!',
    body: 'Respond to a Pssst! awareness cue by completing a "Quick Quest" or "Sense" experience and tagging it accordingly. The indicator gradually changes from red to green as you complete more.',
  },

  // Added 2026-12-18: the fourth step, pointing at the middle Vibe circle.
  'home-e-vibe-dots': {
    version: 1,
    modes: ['explore'],
    title: 'The Vibe dots',
    body: 'Set your Daily and Weekly Vibe targets in Settings. The indicator fills halfway when you reach your daily target and completely when you achieve your weekly target.',
  },

  // --- E&E, other -----------------------------------------------------------
  'todays-list': {
    version: 2,
    modes: ['explore'],
    title: "Today's list",
    body: 'Your nudges, notes, goals and trackers for today. As you complete activities, they automatically move to the bottom of the list.',
  },
  'quests-tab': {
    version: 2,
    modes: ['explore'],
    title: 'Your Quests',
    body: "Plan ahead by adding quests you'd like to do. Flip the switch to add them to today's list, or tap the X to remove them from your Quests.",
  },
  // The first open of E&E starts on Quests with this (lib/exploreFirstOpen.js);
  // the Home tour and the Quests hint wait until it's done (waitFor).
  'quests-quick-start': {
    version: 1,
    modes: ['explore'],
    title: 'Quick start',
    body: "1. Add ideas from Nudges & Notes and Sense to your Daily Quest Planner by tapping N&N or Sense.\n2. Once you've finished, return to Quests and switch on the ones you'd like to add to your Day.",
  },
  'sense-now-later': {
    // 3: Later is now Quest (2026-12-10). 4: reworded (2026-12-18).
    version: 4,
    modes: ['explore'],
    title: 'Now or Quest',
    body: 'Tap "Now" to try it straight away, or "Quest" to save it under Quests, in Sense, then switch it on in Quests to add it to your day.',
  },
  'rhythm-rings': {
    version: 2,
    modes: ['explore'],
    title: 'Reading the rings',
    body: 'Each wedge represents a morning, afternoon or evening of the day. Each ring represents a different type of Quest and lights up when achieved. See the colour legend below for details. Polaroids are on the outer ring and Goals on the inner ring. Tap any wedge for more detail.',
  },
  'rhythm-weeks': {
    version: 2,
    modes: ['explore'],
    title: 'Other weeks',
    body: 'Use the arrows to navigate back through previous weeks, or simply tap an earlier ring to view it.',
  },
};

export const TOURS = {
  'home-reflect': {
    // 2: steps reworded (2026-12-18).
    version: 2,
    steps: ['home-r-new-tickle', 'home-r-quick-tickle', 'home-r-dice', 'home-r-pssst'],
  },
  'home-explore': {
    // 2: steps reworded + The Vibe dots added (2026-12-18).
    version: 2,
    steps: ['home-e-ring', 'home-e-dots', 'home-e-pssst', 'home-e-vibe-dots'],
  },
};

export const tourSeenKey = (tourKey) => `tour:${tourKey}`;

// Pure: the hint's words for this mode, or null when it doesn't show in
// this mode (or there is no such hint).
export function hintFor(key, mode) {
  const hint = HINTS[key];
  if (!hint || !hint.modes.includes(mode)) return null;
  const body = typeof hint.body === 'string' ? hint.body : hint.body?.[mode];
  if (!body) return null;
  return { key, version: hint.version, title: hint.title, body };
}

// Pure: should something with this version show, given the stored map?
export function isHintDue(seenMap, key, version) {
  const seen = seenMap && Number(seenMap[key]);
  return !(Number.isFinite(seen) && seen >= version);
}

// Pure: may this card show now? `owner` is what claims the visit (the
// hint key, or 'tour:<key>'); `seenKey`/`version` what "Got it" stores.
// claimOwner: who holds this visit (null = nobody yet).
// waitFor (optional): hint keys that must be done first; while one of
// them (in this mode) is still due, this card waits.
export function hintMayShow({ hint, seen, seenKey, version, snoozed, paused, claimOwner, owner, stepMatches = true, waitFor = null, mode = null }) {
  if (!hint || !seen || snoozed || paused || !stepMatches) return false;
  if (!isHintDue(seen, seenKey, version)) return false;
  if (Array.isArray(waitFor) && waitFor.some((k) => {
    const first = hintFor(k, mode);
    return first && isHintDue(seen, k, first.version);
  })) return false;
  return claimOwner == null || claimOwner === owner;
}

// --- A tiny store, so every card re-checks when something changes --------
let storeVersion = 0;
const listeners = new Set();
function bump() {
  storeVersion += 1;
  listeners.forEach((fn) => {
    try { fn(); } catch { /* never let one card break another */ }
  });
}
export function subscribeHints(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function getHintsVersion() {
  return storeVersion;
}

// --- Seen (stored) ---------------------------------------------------------
// This app session's copy of each user's map, so a card doesn't flash in
// before the read lands on every screen visit.
const seenCache = new Map();

// Pure: a stored value -> { key: positive whole version }; anything else {}.
export function cleanSeenMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k && k.length <= 80 && Number.isInteger(v) && v > 0) out[k] = v;
  }
  return out;
}

// Pure: both maps in one, the higher version of each key. changed: true
// when b (the server's) lacks something a has, so the result must go up.
export function mergeSeenMaps(a, b) {
  const local = cleanSeenMap(a);
  const merged = cleanSeenMap(b);
  let changed = false;
  for (const [k, v] of Object.entries(local)) {
    if (!(merged[k] >= v)) { merged[k] = v; changed = true; }
  }
  return { map: merged, changed };
}

// The server's map, or null (offline, not signed in, 0096 not applied,
// slower than SERVER_WAIT_MS). Never throws.
async function readServerSeen(userId) {
  try {
    const read = supabase.from(TABLE).select('seen').eq('user_id', userId).maybeSingle();
    const timeout = new Promise((resolve) => setTimeout(() => resolve({ timedOut: true }), SERVER_WAIT_MS));
    const res = await Promise.race([read, timeout]);
    if (!res || res.timedOut) return null;
    if (res.error) {
      console.warn('hints: reading from the account failed', res.error.code || res.error.message);
      return null;
    }
    return cleanSeenMap(res.data?.seen);
  } catch {
    return null;
  }
}

// Sends this map up, one write at a time per user, newest map last.
// Best-effort: a failed write is tried again by the next session's merge.
const serverQueue = new Map();
function writeServerSeen(userId, map) {
  const prev = serverQueue.get(userId) || Promise.resolve();
  const next = prev.then(async () => {
    try {
      const { error } = await supabase.from(TABLE).upsert({ user_id: userId, seen: map, updated_at: new Date().toISOString() });
      if (error) console.warn('hints: saving to the account failed', error.code || error.message);
    } catch (error) {
      console.warn('hints: saving to the account failed', error?.message || error);
    }
  });
  serverQueue.set(userId, next);
  return next;
}

// { map, error }. Never throws.
export async function loadSeenHints(userId) {
  if (!userId) return { map: {}, error: null };
  if (seenCache.has(userId)) return { map: seenCache.get(userId), error: null };
  let local;
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + userId);
    local = cleanSeenMap(raw ? JSON.parse(raw) : {});
  } catch (error) {
    return { map: null, error };
  }
  const server = await readServerSeen(userId);
  if (seenCache.has(userId)) return { map: seenCache.get(userId), error: null };
  if (!server) {
    seenCache.set(userId, local);
    return { map: local, error: null };
  }
  const { map, changed } = mergeSeenMaps(local, server);
  seenCache.set(userId, map);
  if (changed) writeServerSeen(userId, map);
  if (Object.keys(map).length !== Object.keys(local).length || Object.keys(map).some((k) => map[k] !== local[k])) {
    AsyncStorage.setItem(KEY_PREFIX + userId, JSON.stringify(map)).catch(() => {});
  }
  return { map, error: null };
}

export function cachedSeenHints(userId) {
  return userId ? seenCache.get(userId) || null : null;
}

// "Got it": this version is done for this user on this phone.
export async function markHintSeen(userId, key, version) {
  if (!userId) return;
  const map = { ...(seenCache.get(userId) || {}), [key]: version };
  seenCache.set(userId, map);
  bump();
  try {
    await AsyncStorage.setItem(KEY_PREFIX + userId, JSON.stringify(map));
  } catch {
    // Best-effort: it may show again after the app restarts.
  }
  writeServerSeen(userId, map);
}

// Settings "Replay hints": every hint and tour shows again.
export async function resetHints(userId) {
  if (!userId) return false;
  seenCache.set(userId, {});
  snoozed.clear();
  claims.clear();
  tourSteps.clear();
  bump();
  try {
    await AsyncStorage.removeItem(KEY_PREFIX + userId);
  } catch {
    return false;
  }
  // The account's copy too, or the next merge would bring them back.
  // Offline: the phone is reset and true is still returned; the server's
  // map comes back at the next app start (the hints stay closed).
  await writeServerSeen(userId, {});
  return true;
}

// --- "Show again" (this visit only) --------------------------------------
// Kept with the screen's route key, so a screen opened afresh (a new key,
// e.g. Quick Quest) shows it again; a tab, whose key stays the same, is
// let go when it loses focus (endVisit).
const snoozed = new Map();
export function snoozeHint(key, routeKey) {
  snoozed.set(key, routeKey ?? null);
  bump();
}
export function isHintSnoozed(key, routeKey) {
  return snoozed.has(key) && snoozed.get(key) === (routeKey ?? null);
}

// --- One per screen visit ----------------------------------------------
const claims = new Map();
export function visitOwner(routeKey) {
  return claims.get(routeKey ?? null) ?? null;
}
// True when `owner` holds (or now takes) this visit.
export function claimVisit(routeKey, owner) {
  const k = routeKey ?? null;
  const held = claims.get(k);
  if (held != null && held !== owner) return false;
  if (held == null) {
    claims.set(k, owner);
    bump();
  }
  return true;
}
// The screen lost focus: its visit is over. Frees its claim and every
// "Show again" made during it; a tour started there begins again at step
// 1 next time.
export function endVisit(routeKey) {
  const k = routeKey ?? null;
  let changed = claims.delete(k);
  snoozed.forEach((rk, key) => {
    if (rk === k) {
      snoozed.delete(key);
      changed = true;
    }
  });
  tourSteps.forEach((step, tourKey) => {
    if (step.routeKey === k) {
      tourSteps.delete(tourKey);
      changed = true;
    }
  });
  if (changed) bump();
}

// --- Paused (the welcome is open) ----------------------------------------
let paused = false;
export function setHintsPaused(value) {
  if (paused === !!value) return;
  paused = !!value;
  bump();
}
export function hintsPaused() {
  return paused;
}

// --- Tours ---------------------------------------------------------------
// tourKey -> { index, routeKey } while a tour is under way.
const tourSteps = new Map();
export function tourStepIndex(tourKey) {
  return tourSteps.get(tourKey)?.index ?? 0;
}
export function nextTourStep(tourKey, routeKey) {
  const steps = TOURS[tourKey]?.steps || [];
  const index = Math.min(tourStepIndex(tourKey) + 1, Math.max(steps.length - 1, 0));
  tourSteps.set(tourKey, { index, routeKey: routeKey ?? null });
  bump();
}
export function resetTourStep(tourKey) {
  if (tourSteps.delete(tourKey)) bump();
}
