// lib/exploreSenses.js
//
// TEMPORARY (closed testing) -- Explore "Tickle your senses": what is kept
// on this phone, and the pure shuffle that picks which ideas to show.
//
// Storage (AsyncStorage, this phone only, keyed by user id like
// lib/exploreHome.js picks). Every read is cleaned; reads and writes never
// throw. All four keys, and lib/exploreSensePlan.js's
// explore_sense_plan_v1_<userId>, are removed on sign-out and Delete
// Account by lib/exploreHome.js clearExploreLocal.
//   explore_senses_on_v1_<userId>    { on: ['see', ...] }  which senses are
//     switched on. No key (or unreadable) = never chosen = all five on.
//     All five off is allowed.
//   explore_own_ideas_v1_<userId>    { ideas: [{ id, sense, text, createdAt }] }
//     the person's own ideas, newest first, at most OWN_IDEA_MAX.
//   explore_senses_seen_v1_<userId>  { seen: [idea key or own id, ...] }
//     ideas already shown, oldest first, at most SEEN_MAX.
//   explore_sense_quest_text_v1_<userId>  { items: [{ id, text }] } the
//     words of each own idea saved with Try it, by its quick_quests row id
//     (that row stores only 'sense-own-<sense>'), newest first, at most
//     SENSE_QUEST_TEXT_MAX. Only for the Explore calendar's titles.
//
// Shuffle (pure, no storage, rng injectable): pickIdeas for a fresh set,
// refillIdeas after a sense switch changes. sensesTriedOn (pure) gives the
// senses with a Try it on one day, for the sense arcs on Explore's ring.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { SENSE_KEYS, SENSE_IDEAS } from './exploreSenseIdeas';

export const SENSES_ON_KEY_PREFIX = 'explore_senses_on_v1_';
export const OWN_IDEAS_KEY_PREFIX = 'explore_own_ideas_v1_';
export const SENSES_SEEN_KEY_PREFIX = 'explore_senses_seen_v1_';
// Planned sense ideas' own words by placement id (lib/exploreSensePlan.js).
export const SENSE_PLAN_KEY_PREFIX = 'explore_sense_plan_v1_';

export const OWN_IDEA_MAX = 20;
export const OWN_TEXT_MAX = 80;
export const SEEN_MAX = 200;

// The storage keys for one user (for clean-up and tests): the three
// above, then the planned ideas' map (lib/exploreSensePlan.js).
export function sensesStorageKeys(userId) {
  return [
    SENSES_ON_KEY_PREFIX + userId, OWN_IDEAS_KEY_PREFIX + userId, SENSES_SEEN_KEY_PREFIX + userId,
    SENSE_PLAN_KEY_PREFIX + userId,
  ];
}

async function readJson(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw == null) return { found: false, value: null };
    return { found: true, value: JSON.parse(raw) };
  } catch {
    return { found: false, value: null };
  }
}

async function writeJson(key, value) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// Senses switched on
// ---------------------------------------------------------------------

// Only the five keys, no duplicates, in SENSE_KEYS order.
export function cleanSensesOn(list) {
  const set = new Set(Array.isArray(list) ? list : []);
  return SENSE_KEYS.filter((k) => set.has(k));
}

// The switched-on senses. Never chosen, unreadable or a bad shape: all five.
export async function loadSensesOn(userId) {
  if (!userId) return [...SENSE_KEYS];
  const { found, value } = await readJson(SENSES_ON_KEY_PREFIX + userId);
  if (!found || !value || typeof value !== 'object' || !Array.isArray(value.on)) return [...SENSE_KEYS];
  return cleanSensesOn(value.on);
}

// Returns true when saved.
export async function saveSensesOn(userId, on) {
  if (!userId) return false;
  return writeJson(SENSES_ON_KEY_PREFIX + userId, { on: cleanSensesOn(on) });
}

// ---------------------------------------------------------------------
// Own ideas
// ---------------------------------------------------------------------

// Trimmed, inner whitespace collapsed to one space.
export function cleanIdeaText(text) {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
}

function sameIdea(a, sense, text) {
  return a.sense === sense && a.text.toLowerCase() === text.toLowerCase();
}

// Pure: a stored value ({ ideas: [...] } or a plain array) -> valid ideas,
// newest first, no duplicate ids or same-sense texts, at most OWN_IDEA_MAX.
// An entry with a bad id, sense, text (empty or over OWN_TEXT_MAX after
// cleaning) or createdAt is dropped.
export function cleanOwnIdeas(raw) {
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' && Array.isArray(raw.ideas) ? raw.ideas : []);
  const valid = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { id, sense, createdAt } = item;
    const text = cleanIdeaText(item.text);
    if (typeof id !== 'string' || !id) continue;
    if (!SENSE_KEYS.includes(sense)) continue;
    if (!text || text.length > OWN_TEXT_MAX) continue;
    if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) continue;
    valid.push({ id, sense, text, createdAt, at: Date.parse(createdAt) });
  }
  // Newest first; equal times keep their stored order.
  valid.sort((a, b) => b.at - a.at);
  const out = [];
  const ids = new Set();
  for (const v of valid) {
    if (ids.has(v.id) || out.some((o) => sameIdea(o, v.sense, v.text))) continue;
    ids.add(v.id);
    out.push({ id: v.id, sense: v.sense, text: v.text, createdAt: v.createdAt });
    if (out.length === OWN_IDEA_MAX) break;
  }
  return out;
}

export async function loadOwnIdeas(userId) {
  if (!userId) return [];
  const { value } = await readJson(OWN_IDEAS_KEY_PREFIX + userId);
  return cleanOwnIdeas(value);
}

function newOwnId(now, rng) {
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += Math.floor(rng() * 36).toString(36);
  return `own-${now.toString(36)}${suffix}`;
}

// Adds one own idea (newest first). Returns { ok, ideas, reason? } with
// reason 'sense' (not one of the five), 'empty', 'long' (over
// OWN_TEXT_MAX after cleaning; nothing is cut), 'duplicate' (same text,
// any case, same sense), 'full' (OWN_IDEA_MAX already) or 'storage'
// (could not save; ideas is then the list as it was). Never throws.
// now / rng only for tests.
export async function addOwnIdea(userId, { sense, text } = {}, { now = Date.now(), rng = Math.random } = {}) {
  const current = await loadOwnIdeas(userId);
  if (!userId) return { ok: false, ideas: current, reason: 'storage' };
  if (!SENSE_KEYS.includes(sense)) return { ok: false, ideas: current, reason: 'sense' };
  const clean = cleanIdeaText(text);
  if (!clean) return { ok: false, ideas: current, reason: 'empty' };
  if (clean.length > OWN_TEXT_MAX) return { ok: false, ideas: current, reason: 'long' };
  if (current.some((o) => sameIdea(o, sense, clean))) return { ok: false, ideas: current, reason: 'duplicate' };
  if (current.length >= OWN_IDEA_MAX) return { ok: false, ideas: current, reason: 'full' };
  const idea = { id: newOwnId(now, rng), sense, text: clean, createdAt: new Date(now).toISOString() };
  const next = [idea, ...current];
  const saved = await writeJson(OWN_IDEAS_KEY_PREFIX + userId, { ideas: next });
  if (!saved) return { ok: false, ideas: current, reason: 'storage' };
  return { ok: true, ideas: next };
}

// Removes one own idea by id; returns the ideas now kept (unchanged if
// the write fails or the id is unknown).
export async function removeOwnIdea(userId, id) {
  const current = await loadOwnIdeas(userId);
  if (!userId || !current.some((o) => o.id === id)) return current;
  const next = current.filter((o) => o.id !== id);
  const saved = await writeJson(OWN_IDEAS_KEY_PREFIX + userId, { ideas: next });
  return saved ? next : current;
}

// ---------------------------------------------------------------------
// Seen ideas
// ---------------------------------------------------------------------

// Strings only, no duplicates (a repeat keeps its latest place), the last
// SEEN_MAX (oldest dropped).
export function cleanSeen(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const v of list) {
    if (typeof v !== 'string' || !v) continue;
    const at = out.indexOf(v);
    if (at !== -1) out.splice(at, 1);
    out.push(v);
  }
  return out.slice(-SEEN_MAX);
}

export async function loadSeen(userId) {
  if (!userId) return [];
  const { value } = await readJson(SENSES_SEEN_KEY_PREFIX + userId);
  return value && typeof value === 'object' ? cleanSeen(value.seen) : [];
}

// Returns true when saved.
export async function saveSeen(userId, seen) {
  if (!userId) return false;
  return writeJson(SENSES_SEEN_KEY_PREFIX + userId, { seen: cleanSeen(seen) });
}

// ---------------------------------------------------------------------
// Shuffle (pure)
// ---------------------------------------------------------------------

function randomIndex(n, rng) {
  return Math.min(n - 1, Math.floor(rng() * n));
}

function shuffled(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, rng);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function builtInItems(sense) {
  return (SENSE_IDEAS[sense] || []).map((idea) => ({ key: idea.key, sense, text: idea.text, own: false }));
}

function ownItems(own, onSet) {
  return cleanOwnIdeas(own).filter((o) => onSet.has(o.sense)).map((o) => ({ key: o.id, sense: o.sense, text: o.text, own: true }));
}

// The shared picking rule. Picks up to `need` items not in `exclude`:
// up to `ownSlots` own ideas (unseen ones first), then built-in ideas
// round-robin over the on senses (shuffled; `prefer` senses first in the
// first round), one unseen idea per sense per round; when no unseen
// built-in idea is left, `seen` is cleared (this call's picks stay out)
// and picking carries on. Short of built-in ideas, more own ideas fill
// in. Returns { picked, seen } (seen = old or cleared list + picks).
function pickCore({ onKeys, own, seen, rng, need, ownSlots, exclude, prefer = [] }) {
  const onSet = new Set(onKeys);
  const excluded = new Set(exclude);
  let seenSet = new Set(seen);
  let reset = false;
  const picked = [];
  const pickedSet = new Set();
  const take = (item) => { picked.push(item); pickedSet.add(item.key); };
  const free = (item) => !excluded.has(item.key) && !pickedSet.has(item.key);

  const ownPool = ownItems(own, onSet).filter(free);
  const ownUnseen = shuffled(ownPool.filter((o) => !seenSet.has(o.key)), rng);
  const ownSeen = shuffled(ownPool.filter((o) => seenSet.has(o.key)), rng);
  for (const o of [...ownUnseen, ...ownSeen].slice(0, Math.max(0, Math.min(ownSlots, need)))) take(o);

  const pool = Object.fromEntries(onKeys.map((s) => [s, builtInItems(s)]));
  const preferred = shuffled(onKeys.filter((s) => prefer.includes(s)), rng);
  const others = shuffled(onKeys.filter((s) => !prefer.includes(s)), rng);
  let order = [...preferred, ...others];
  while (picked.length < need) {
    let added = false;
    for (const sense of order) {
      if (picked.length >= need) break;
      const candidates = pool[sense].filter((i) => free(i) && !seenSet.has(i.key));
      if (!candidates.length) continue;
      take(candidates[randomIndex(candidates.length, rng)]);
      added = true;
    }
    order = shuffled(onKeys, rng);
    if (added) continue;
    const anyLeft = onKeys.some((s) => pool[s].some(free));
    if (!anyLeft || reset) break;
    // Everything still free has been seen: start a new round of "seen".
    seenSet = new Set(pickedSet);
    reset = true;
  }
  // Not enough built-in ideas: more own ideas fill in.
  for (const o of [...ownUnseen, ...ownSeen]) {
    if (picked.length >= need) break;
    if (!pickedSet.has(o.key)) take(o);
  }

  // After a reset the cleared list still holds what stays on screen
  // (exclude: the ideas a refill keeps).
  const base = reset ? [...exclude] : [...seen];
  return { picked, seen: [...base, ...picked.map((p) => p.key)] };
}

// A fresh set of ideas: up to `count`, at most `maxOwn` own ideas (more
// only when built-in ideas run short), the rest spread over the on
// senses, no repeats until every eligible idea has been seen, shuffled.
// No sense on: [] and the same seen. Returns { ideas, seen }.
export function pickIdeas({ on, own = [], seen = [], rng = Math.random, count = 5, maxOwn = 2 } = {}) {
  const onKeys = cleanSensesOn(on);
  const prevSeen = cleanSeen(seen);
  if (!onKeys.length || count <= 0) return { ideas: [], seen: prevSeen };
  const { picked, seen: nextSeen } = pickCore({
    onKeys, own, seen: prevSeen, rng, need: count, ownSlots: maxOwn, exclude: [],
  });
  return { ideas: shuffled(picked, rng), seen: cleanSeen(nextSeen) };
}

// After a sense switch: the current ideas whose sense is still on stay
// (same order; own ideas only while they still exist), the others go,
// and new picks fill up to `count` by the same rules (an on sense with
// nothing shown is preferred, so a sense just switched on gets one).
// Returns { ideas, seen }.
export function refillIdeas({ current = [], on, own = [], seen = [], rng = Math.random, count = 5, maxOwn = 2 } = {}) {
  const onKeys = cleanSensesOn(on);
  const prevSeen = cleanSeen(seen);
  if (!onKeys.length || count <= 0) return { ideas: [], seen: prevSeen };
  const onSet = new Set(onKeys);
  const ownIds = new Set(cleanOwnIdeas(own).map((o) => o.id));
  const kept = (Array.isArray(current) ? current : [])
    .filter((i) => i && onSet.has(i.sense) && (!i.own || ownIds.has(i.key)))
    .slice(0, count);
  const need = count - kept.length;
  if (need <= 0) return { ideas: kept, seen: prevSeen };
  const shownSenses = new Set(kept.map((i) => i.sense));
  const keptOwn = kept.filter((i) => i.own).length;
  const { picked, seen: nextSeen } = pickCore({
    onKeys,
    own,
    seen: prevSeen,
    rng,
    need,
    ownSlots: Math.max(0, maxOwn - keptOwn),
    exclude: kept.map((i) => i.key),
    prefer: onKeys.filter((s) => !shownSenses.has(s)),
  });
  return { ideas: [...kept, ...shuffled(picked, rng)], seen: cleanSeen(nextSeen) };
}

// ---------------------------------------------------------------------
// Try it: senses tried on a day (pure), and own ideas' words by quest id
// ---------------------------------------------------------------------

// The senses with a Try it among the moments dated dayKey (local
// 'YYYY-MM-DD'): a Set of SENSE_KEYS. Only quest moments with a sense
// (lib/exploreMoments.js) count; any number of Try its on one sense is
// that one sense.
export function sensesTriedOn(moments, dayKey) {
  const out = new Set();
  for (const m of Array.isArray(moments) ? moments : []) {
    if (m && m.kind === 'quest' && m.localDate === dayKey && SENSE_KEYS.includes(m.sense)) out.add(m.sense);
  }
  return out;
}

export const SENSE_QUEST_TEXT_KEY_PREFIX = 'explore_sense_quest_text_v1_';
export const SENSE_QUEST_TEXT_MAX = 200;

// Pure: a stored value -> [{ id, text }], newest first, no duplicate ids,
// text cleaned and cut to OWN_TEXT_MAX, at most SENSE_QUEST_TEXT_MAX.
function cleanSenseQuestTexts(raw) {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [];
  const out = [];
  const ids = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { id } = item;
    const text = cleanIdeaText(item.text).slice(0, OWN_TEXT_MAX);
    if (typeof id !== 'string' || !id || !text || ids.has(id)) continue;
    ids.add(id);
    out.push({ id, text });
    if (out.length === SENSE_QUEST_TEXT_MAX) break;
  }
  return out;
}

// { [quest id]: words } for this user; {} when none, unreadable or no user.
export async function loadSenseQuestTexts(userId) {
  if (!userId) return {};
  const { value } = await readJson(SENSE_QUEST_TEXT_KEY_PREFIX + userId);
  const map = {};
  for (const { id, text } of cleanSenseQuestTexts(value)) map[id] = text;
  return map;
}

// Keeps an own idea's words (cut to OWN_TEXT_MAX) for the quest row
// questId, newest first, the newest SENSE_QUEST_TEXT_MAX kept. Returns
// true when saved; never throws.
// No longer called by the app (slice 4, 2026-12-18: quick_quests.own_text).
// Kept so older test suites still load; loadSenseQuestTexts still reads
// the phone's words for quests saved before then.
export async function rememberSenseQuestText(userId, questId, text) {
  const clean = cleanIdeaText(text).slice(0, OWN_TEXT_MAX);
  if (!userId || typeof questId !== 'string' || !questId || !clean) return false;
  const { value } = await readJson(SENSE_QUEST_TEXT_KEY_PREFIX + userId);
  const rest = cleanSenseQuestTexts(value).filter((i) => i.id !== questId);
  const items = [{ id: questId, text: clean }, ...rest].slice(0, SENSE_QUEST_TEXT_MAX);
  return writeJson(SENSE_QUEST_TEXT_KEY_PREFIX + userId, { items });
}
