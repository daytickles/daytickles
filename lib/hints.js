// lib/hints.js
//
// One-time hint cards (components/HintCard.js) and the Home tours: the
// list of hints, which ones this user has seen (on this phone only), and
// the in-memory rules that decide which one may show right now.
//
// Each hint: version, modes it shows in ('reflect' | 'explore'), title,
// and body (one string, or { reflect, explore } when the words differ by
// mode). Bump `version` when a hint is reworded and it shows again to
// everyone who saw the old one. The words are a draft for sign-off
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
// Nothing here goes to the server.

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PREFIX = 'hints_seen_v1_';

export const HINTS = {
  // --- Both modes ---------------------------------------------------------
  'pssst-tick': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Pssst!',
    body: {
      reflect: 'Tick this if you did it after hearing a Pssst!. Then tap Save it: it counts on the Pssst! pill on Home.',
      explore: 'Tick this if an Awareness cue sent you here. It counts on the Pssst! circle on Home and in Rhythm.',
    },
  },
  'quick-quest-pick': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Your Quick Quest',
    body: 'Pick how long you have and what kind of thing to try. You get one small idea to do now.',
  },
  'tickle-pics': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Tickle Pics',
    body: 'Your photos and Polaroids live here. Tap one to open it; pinch to zoom.',
  },
  'calendar': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Your Calendar',
    body: 'Each day shows what you saved. Tap a day to see it.',
  },
  'stash': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Tickle Stash',
    body: {
      reflect: "Every Tickle you've saved. Use the tabs to see yours, ones you follow, and Blogbits.",
      explore: "Every moment you've saved, newest first. Tap one to open it.",
    },
  },
  'nudges-notes': {
    version: 1,
    modes: ['reflect', 'explore'],
    title: 'Nudges & Notes',
    body: {
      reflect: "Plan small things for the morning, afternoon or evening. Tap Done when you've done one.",
      explore: 'Plan small things for the morning, afternoon or evening. Tap Quest on one to keep it on your Quests tab; Un Quest takes it off.',
    },
  },

  // --- R&R Home tour --------------------------------------------------------
  'home-r-new-tickle': {
    version: 1,
    modes: ['reflect'],
    title: 'New Tickle',
    body: 'Write about something that made your day. Add a photo or a Vibe if you like.',
  },
  'home-r-quick-tickle': {
    version: 1,
    modes: ['reflect'],
    title: 'Quick Tickle',
    body: 'In a hurry? Tap here to log a Vibe in one tap, no words needed.',
  },
  'home-r-dice': {
    version: 1,
    modes: ['reflect'],
    title: 'The dice',
    body: 'A Quick Quest: one small thing to try when you have a minute.',
  },
  'home-r-pssst': {
    version: 1,
    modes: ['reflect'],
    title: 'Pssst!',
    body: 'Turns from red to green as you do Quick Quests after hearing a Pssst!. Tap it to see how.',
  },

  // --- R&R, other ---------------------------------------------------------
  'home-r-cards': {
    version: 1,
    modes: ['reflect'],
    title: 'Your cards',
    body: 'Swipe through your cards: Nudges & Notes, Goals, Day Dots and more. Pick which ones show in Settings.',
  },
  'your-week': {
    version: 1,
    modes: ['reflect'],
    title: 'Your Week',
    body: 'A look back at your week: your Vibes, dots and what you did.',
  },

  // --- E&E Home tour --------------------------------------------------------
  'home-e-ring': {
    version: 1,
    modes: ['explore'],
    title: 'Your Donut',
    body: 'The outer ring lights up as you experience each sense. The inner ring when your quests are tagged as a Vibe (Grin, Give, Glow)...',
  },
  'home-e-dots': {
    version: 1,
    modes: ['explore'],
    title: 'The five dots',
    body: 'One dot for each kind of thing you do today: a nudge, a goal, a tracker, a Quick Quest, a Polaroid sent. Light all five for a "full-house" gold ring. Tap the donut for more information.',
  },
  'home-e-pssst': {
    version: 1,
    modes: ['explore'],
    title: 'Pssst!',
    body: 'Respond to a Pssst! awareness cue by doing a Quick Quest or Sense and tag it as such. It goes from red to green as you do more.',
  },

  // --- E&E, other -----------------------------------------------------------
  'todays-list': {
    version: 1,
    modes: ['explore'],
    title: "Today's list",
    body: 'Everything planned for today, in one list. Done ones move to the bottom.',
  },
  'quests-tab': {
    version: 1,
    modes: ['explore'],
    title: 'Your Quests',
    body: 'Things you keep coming back to. Turn a switch on to add it to today; tap the x to take it off Quests.',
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
    // 3: Later is now Quest (2026-12-10).
    version: 3,
    modes: ['explore'],
    title: 'Now or Quest',
    body: 'Tap Now to try an idea straight away, or Quest to keep it in Quests, under Sense. Switch it on there to add it to today.',
  },
  'rhythm-rings': {
    version: 1,
    modes: ['explore'],
    title: 'Reading the rings',
    body: 'Each wedge is a morning, afternoon or evening of your week. Each ring is a kind of moment: Polaroids and senses on the outside, Goal steps in the middle. A lit segment means you saved something then. Tap a wedge to see what it was.',
  },
  'rhythm-weeks': {
    version: 1,
    modes: ['explore'],
    title: 'Other weeks',
    body: 'Use the arrows, or tap a small ring, to look at an earlier week.',
  },
};

export const TOURS = {
  'home-reflect': {
    version: 1,
    steps: ['home-r-new-tickle', 'home-r-quick-tickle', 'home-r-dice', 'home-r-pssst'],
  },
  'home-explore': {
    version: 1,
    steps: ['home-e-ring', 'home-e-dots', 'home-e-pssst'],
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
    return true;
  } catch {
    return false;
  }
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
