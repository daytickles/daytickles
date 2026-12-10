// lib/libraryTaster.js
//
// The coffee taster (payments_subscriptions_spec_v3.md, "What a coffee
// adds", 2026-12-11). Ideas from DayTickles' own lists -- the Nudge
// ideas in the Add picker (both modes), the built-in Sense ideas (E&E)
// and Quick Quest's quests (both modes) -- are unlimited during full use
// and with a coffee (an active paid plan). After full use, without a
// coffee, there are TASTER_PER_WEEK of them a week, one shared pool,
// back on the week's first day (lib/freemiumCaps.js 'libraryIdeas',
// counted in feature_usage like the other weekly caps).
//
// An idea you've used once stays yours: its key is kept on this phone
// (AsyncStorage library_taken_v1_<userId>, { keys: [...] }, keys
// 'nudge:<starter key>', 'sense:<idea key>', 'quest:<prompt key>') and
// using it again never counts. That keeps an R&R routine of starter
// Nudges working day after day. Ideas used during full use are kept too.
// Cleared at sign-out (lib/exploreHome.js clearExploreLocal).
//
// Your own ideas, Nudges, Notes and quests never count.
//
// TASTER_LIVE: only in the dev build until a coffee can be bought
// (billing isn't built yet), so no one meets a limit they can't lift.
// When billing ships, set it to true.

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  checkAndConsumeWeeklyCap, weeklyCapStatus, planStatus, planDateText,
  INVITE_NUDGE_LINE, weekResetDayName,
} from './freemiumCaps';
import { showAlert } from './themedAlert';
import { router } from 'expo-router';

export const TASTER_PER_WEEK = 4;
export const TASTER_FEATURE = 'libraryIdeas';
export const TAKEN_KEY_PREFIX = 'library_taken_v1_';
const TAKEN_MAX = 500;

let live = typeof __DEV__ !== 'undefined' && !!__DEV__;
export function tasterLive() {
  return live;
}
// Tests only.
export function setTasterLiveForTests(value) {
  live = !!value;
}

export async function loadTaken(userId) {
  if (!userId) return new Set();
  try {
    const raw = await AsyncStorage.getItem(TAKEN_KEY_PREFIX + userId);
    const keys = raw ? JSON.parse(raw)?.keys : [];
    return new Set(Array.isArray(keys) ? keys.filter((k) => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

async function markTaken(userId, key) {
  const set = await loadTaken(userId);
  if (set.has(key)) return;
  set.add(key);
  try {
    await AsyncStorage.setItem(TAKEN_KEY_PREFIX + userId, JSON.stringify({ keys: [...set].slice(-TAKEN_MAX) }));
  } catch {
    // Best-effort: at worst the idea counts again next time.
  }
}

// The link to the coffee page (app/coffee.js), in the line and the note.
export const COFFEE_LINK_TEXT = 'One coffee sets you free.';
export function openCoffee() {
  router.push('/coffee');
}

function showUsed(profile, onCoffee) {
  const { title, message } = tasterUsedMessage(profile);
  showAlert(title, message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Buy a coffee', onPress: () => (onCoffee || openCoffee)() },
  ]);
}

// The words when this week's taster ideas are used.
export function tasterUsedMessage(profile) {
  return {
    title: "This week's taster ideas are used",
    message: `You've used your ${TASTER_PER_WEEK} taster ideas from our lists this week. They're back on ${weekResetDayName(profile)}.\n\n${COFFEE_LINK_TEXT} Your own ideas are always free: add one any time.\n\n${INVITE_NUDGE_LINE}`,
  };
}

// May this library idea be used? true: go ahead (and it's now counted,
// if it had to be). false: the week's taster is used (the person has
// been told). Never throws; a failed read lets it through.
// ideaKey: 'nudge:<key>' | 'sense:<key>' | 'quest:<key>'.
// onCoffee: what "Buy a coffee" does (default: open the coffee page); a
// screen inside a Modal closes itself first.
export async function takeLibraryIdea(profile, ideaKey, { now = new Date(), alert = true, onCoffee = null } = {}) {
  if (!live || !profile?.id || typeof ideaKey !== 'string' || !ideaKey) return true;
  const taken = await loadTaken(profile.id);
  if (taken.has(ideaKey)) return true;
  try {
    const block = await checkAndConsumeWeeklyCap(profile, TASTER_FEATURE, now);
    if (block.blocked) {
      if (alert) showUsed(profile, onCoffee);
      return false;
    }
  } catch (err) {
    console.warn('libraryTaster: count failed', err);
  }
  await markTaken(profile.id, ideaKey);
  return true;
}

// Check only, nothing counted: for a use that may turn out not to
// happen (Sense "Quest" on an idea already on Quests). Shows the
// message when used up. Never throws.
export async function canTakeLibraryIdea(profile, ideaKey, { now = new Date(), onCoffee = null } = {}) {
  if (!live || !profile?.id || typeof ideaKey !== 'string' || !ideaKey) return true;
  const taken = await loadTaken(profile.id);
  if (taken.has(ideaKey)) return true;
  try {
    const st = await weeklyCapStatus(profile, TASTER_FEATURE, now);
    if (!st.unlimited && st.count >= st.cap) {
      showUsed(profile, onCoffee);
      return false;
    }
  } catch (err) {
    console.warn('libraryTaster: check failed', err);
  }
  return true;
}

// Where the person stands, for the small line by each idea list:
//   null                                 nothing to say (paid, not live, unknown)
//   { kind: 'full', endsAt }             unlimited until full use ends
//   { kind: 'limited', left, cap, resetDay }
export async function tasterStatus(profile, now = new Date()) {
  if (!live || !profile?.id) return null;
  const plan = planStatus(profile, now);
  if (plan.kind === 'paid') return null;
  if (plan.kind === 'full') return plan.endsAt ? { kind: 'full', endsAt: plan.endsAt } : null;
  try {
    const st = await weeklyCapStatus(profile, TASTER_FEATURE, now);
    if (st.unlimited) return null;
    return { kind: 'limited', left: Math.max(0, st.cap - st.count), cap: st.cap, resetDay: weekResetDayName(profile) };
  } catch {
    return null;
  }
}

// Pure: the line's words, or null.
export function tasterLineText(status) {
  if (!status) return null;
  if (status.kind === 'full') {
    return `☕ Ideas from our lists are unlimited until ${planDateText(status.endsAt)}, then ${TASTER_PER_WEEK} a week. Your own ideas are always free.`;
  }
  if (status.left > 0) {
    return `☕ ${status.left} of ${status.cap} taster ideas left this week. Your own ideas are always free.`;
  }
  return `☕ This week's taster ideas are used. Back on ${status.resetDay}. Your own ideas are always free.`;
}

// Pure: whether the line carries "One coffee sets you free." (only once
// the taster applies; not during full use).
export function tasterShowsCoffeeLink(status) {
  return !!status && status.kind === 'limited';
}

// Pure: Quick Quest's time and kind choice comes with a coffee (or full
// use). false only when the taster applies.
export function questChoiceOpen(profile, now = new Date()) {
  if (!live || !profile) return true;
  return planStatus(profile, now).kind !== 'limited';
}
