// lib/exploreSensePlan.js
//
// TEMPORARY (closed testing) -- Explore "Tickle your senses": an idea
// planned for today with the "Nudge" pill (components/ExploreSenses.js).
//
// A planned idea is an ordinary rnr_placements row (lib/rnrs.js
// addPlacement): tile_id null, starter_key = the built-in idea's key
// ('sense-see-3') or 'sense-own-<sense>' for an own idea, so only the
// sense of an own idea reaches the server, never its words. It counts in
// nothing (lib/rnrs.js isSensePlacement); ticking it opens Try it
// (app/quick-quest.js), whose quest is the one thing that counts.
//
// An own idea's id and words stay on this phone, by placement id:
//   explore_sense_plan_v1_<userId>  { items: [{ placementId, ownId, sense, text }] }
//   newest first, at most SENSE_PLAN_MAX, text cut to OWN_TEXT_MAX. Reads
//   are cleaned and never throw; writes never throw. Removed on sign-out
//   and Delete Account (lib/exploreHome.js clearExploreLocal).
// Another phone (or after sign-out) has no words: the idea shows as
// "Tickle your senses" with its sense.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { SENSE_KEYS, ideaByKey, senseLabel } from './exploreSenseIdeas';
import { cleanIdeaText, OWN_TEXT_MAX, SENSE_PLAN_KEY_PREFIX } from './exploreSenses';
import { isSensePlacement } from './rnrs';

export { isSensePlacement, SENSE_PLAN_KEY_PREFIX };

export const SENSE_PLAN_MAX = 200;
export const SENSE_FALLBACK_TITLE = 'Tickle your senses';
const OWN_PREFIX = 'sense-own-';

// True for a planned own idea ('sense-own-<sense>').
export function isOwnSensePlacement(p) {
  return isSensePlacement(p) && p.starter_key.startsWith(OWN_PREFIX);
}

// The starter_key an idea is planned with: the built-in key, or
// 'sense-own-<sense>' for an own idea (its words go on the row as
// own_text, 0095).
export function senseStarterKey(idea) {
  if (!idea) return null;
  if (idea.own) return SENSE_KEYS.includes(idea.sense) ? `${OWN_PREFIX}${idea.sense}` : null;
  return ideaByKey(idea.key) ? idea.key : null;
}

// The sense key ('see', ...) of a sense placement, or null (not a sense
// placement, or an unknown key).
export function senseOfPlacement(p) {
  if (!isSensePlacement(p)) return null;
  if (isOwnSensePlacement(p)) {
    const sense = p.starter_key.slice(OWN_PREFIX.length);
    return SENSE_KEYS.includes(sense) ? sense : null;
  }
  return ideaByKey(p.starter_key)?.sense || null;
}

// "See", "Hear", ... for a sense placement, or null.
export function senseNameOfPlacement(p) {
  return senseLabel(senseOfPlacement(p));
}

// The words a planned idea shows: a built-in idea's text; an own idea's
// words from planMap (by placement id: the server's own_text, else this
// phone's older map; see planMapWithServerWords) when there; otherwise,
// and for an unknown sense key, "Tickle your senses". Any other placement:
// its own label, unchanged.
export function senseLabelFor(placement, planMap = {}) {
  if (!isSensePlacement(placement)) return placement?.label ?? '';
  if (isOwnSensePlacement(placement)) {
    const entry = planMap && placement.id ? planMap[placement.id] : null;
    return (entry && typeof entry.text === 'string' && entry.text) || SENSE_FALLBACK_TITLE;
  }
  return ideaByKey(placement.starter_key)?.text || SENSE_FALLBACK_TITLE;
}

// My quests' row name: a built-in idea's words; all own ideas of one sense
// share one row, "Your own <Sense> ideas". Any other placement: its label.
export function myQuestsNameFor(placement) {
  if (!isSensePlacement(placement)) return placement?.label ?? '';
  if (isOwnSensePlacement(placement)) {
    const name = senseNameOfPlacement(placement);
    return name ? `Your own ${name} ideas` : SENSE_FALLBACK_TITLE;
  }
  return senseLabelFor(placement);
}

// What Try it (app/quick-quest.js senseIdea) is opened with: the built-in
// key, or the own idea's id from this phone, else the placement's
// 'sense-own-<sense>' (the screen then falls back to the map or to
// "Tickle your senses").
export function senseIdeaParamFor(placement, planMap = {}) {
  if (!isSensePlacement(placement)) return null;
  if (isOwnSensePlacement(placement)) {
    const ownId = planMap && placement.id ? planMap[placement.id]?.ownId : null;
    return typeof ownId === 'string' && ownId ? ownId : placement.starter_key;
  }
  return placement.starter_key;
}

// Pure (0095, 2026-12-18): the plan map with the words kept on the server
// (own_text on each own idea's placement) added in, so own ideas show
// their words on any phone. phoneMap: loadSensePlan (older placements,
// this phone only); placements: rows read with own_text; ownIdeas: the
// own ideas, to find the idea a placement came from (same sense and
// words, any case). The server's words win; the phone's ownId is kept.
export function planMapWithServerWords(phoneMap = {}, placements = [], ownIdeas = null) {
  const out = { ...(phoneMap || {}) };
  for (const p of placements || []) {
    if (!p || !p.id || !isOwnSensePlacement(p)) continue;
    const text = cleanIdeaText(p.own_text).slice(0, OWN_TEXT_MAX);
    if (!text) continue;
    const sense = p.starter_key.slice(OWN_PREFIX.length);
    if (!SENSE_KEYS.includes(sense)) continue;
    const idea = (Array.isArray(ownIdeas) ? ownIdeas : [])
      .find((o) => o && o.sense === sense && typeof o.text === 'string' && o.text.toLowerCase() === text.toLowerCase());
    const ownId = out[p.id]?.ownId || idea?.id || null;
    out[p.id] = { ...(ownId ? { ownId } : {}), sense, text };
  }
  return out;
}

// Pure: true when this idea is already planned (not skipped) in this slot
// today. Built-in: same starter_key. Own: same own id in planMap (two
// different own ideas of one sense are both kept).
export function isDuplicatePlan({ placements = [], planMap = {}, idea, slot, today }) {
  const key = senseStarterKey(idea);
  if (!key) return false;
  return (placements || []).some((p) => {
    if (!p || p.status === 'skipped' || p.plan_date !== today || p.slot !== slot || p.starter_key !== key) return false;
    if (!idea.own) return true;
    return planMap?.[p.id]?.ownId === idea.key;
  });
}

// Pure: a stored value -> [{ placementId, ownId, sense, text }], newest
// first, no duplicate placement ids, at most SENSE_PLAN_MAX.
function cleanSensePlan(raw) {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [];
  const out = [];
  const ids = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { placementId, ownId, sense } = item;
    const text = cleanIdeaText(item.text).slice(0, OWN_TEXT_MAX);
    if (typeof placementId !== 'string' || !placementId || ids.has(placementId)) continue;
    if (typeof ownId !== 'string' || !ownId || !SENSE_KEYS.includes(sense) || !text) continue;
    ids.add(placementId);
    out.push({ placementId, ownId, sense, text });
    if (out.length === SENSE_PLAN_MAX) break;
  }
  return out;
}

async function readItems(userId) {
  try {
    const raw = await AsyncStorage.getItem(SENSE_PLAN_KEY_PREFIX + userId);
    return raw == null ? [] : cleanSensePlan(JSON.parse(raw));
  } catch {
    return [];
  }
}

// { [placementId]: { ownId, sense, text } } for this user; {} when none,
// unreadable or no user.
export async function loadSensePlan(userId) {
  if (!userId) return {};
  const map = {};
  for (const { placementId, ownId, sense, text } of await readItems(userId)) map[placementId] = { ownId, sense, text };
  return map;
}

// Keeps an own idea's id and words for a placement, newest first, the
// newest SENSE_PLAN_MAX kept. Returns true when saved; never throws.
// No longer called by the app (slice 4, 2026-12-18: the words go on the
// row). Kept so older test suites still load; loadSensePlan still reads
// the phone's map for placements made before then.
export async function rememberSensePlan(userId, { placementId, ownId, sense, text } = {}) {
  const clean = cleanIdeaText(text).slice(0, OWN_TEXT_MAX);
  if (!userId || typeof placementId !== 'string' || !placementId) return false;
  if (typeof ownId !== 'string' || !ownId || !SENSE_KEYS.includes(sense) || !clean) return false;
  const rest = (await readItems(userId)).filter((i) => i.placementId !== placementId);
  const items = [{ placementId, ownId, sense, text: clean }, ...rest].slice(0, SENSE_PLAN_MAX);
  try {
    await AsyncStorage.setItem(SENSE_PLAN_KEY_PREFIX + userId, JSON.stringify({ items }));
    return true;
  } catch {
    return false;
  }
}
