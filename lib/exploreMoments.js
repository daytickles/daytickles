// lib/exploreMoments.js
//
// TEMPORARY (closed testing) -- Explore Calendar, step 1. Turns the rows
// Explore already writes into "moments": one per thing the user did, each
// worth exactly 1 light, all equal. No points anywhere.
//
// Pure: no React, no network. (Some helpers it reuses live in modules
// that also import the Supabase client or AsyncStorage; nothing here
// calls them.) lib/exploreCalendarData.js does the reads.
//
// Moment kinds and where each comes from:
//   nudge     rnr_placements with status 'done' (date plan_date, time
//             done_at, else created_at). Its Quick Note (tickle_entries
//             with quick_note, linked by rnr_placement_id) is the SAME
//             moment and gives the Vibe. A Quick Note whose placement is
//             not in the list (not done, or not loaded) is one nudge
//             moment on its entry_date. A planned "Tickle your senses"
//             idea (starter_key 'sense-...', lib/rnrs.js
//             isSensePlacement) is never a moment.
//   goal_step tickle_entries with goal_id, no text, no quick_note
//             (lib/exploreHome.js insertGoalStep). Vibe = tickle_nature.
//   goal_log  goal_logs (Nailed it!). No Vibe.
//   tracker   tracker_ratings, one per tracker per day (time updated_at).
//             No Vibe.
//   quest     quick_quests. Vibe = the kept Tickle's Vibe when kept and it
//             has one, else defaultVibeFor(kind). The kept Tickle is not
//             a moment of its own. sense = the sense of a Try it
//             ('sense-<sense>-<n>' built-in key or 'sense-own-<sense>'),
//             null for every other quest. pssst: true only when the row
//             is tagged Pssst! (TEMP Explore, 0089); left out otherwise,
//             so an untagged quest is exactly as before. No light of its own.
//   polaroid  polaroid_share_events. Caption made_me_smile -> received,
//             thought_of_you -> given.
//   quick_tickle  a plain Quick Tickle (lib/quickTickle.js insertQuickTickle
//             without a Quick Note): tickle_entries with entry_kind 'text',
//             no text, no goal_id, no quick_note, no rnr_placement_id, no
//             media_url, no local_photo_filename (isPlainQuickTickle). A row
//             kept from a Quick Quest (keptEntries), pinned or linked to a
//             Pin Board photo is left out (lib/exploreCalendarData.js drops
//             the pinned / photo-linked ids before this), so one action is
//             never two moments. Vibe = tickle_nature. Not one of the five
//             Quests (VARIETY_KINDS), so it lights no variety dot.
//
// Vibe keys stay received / given / self; shown names are Grin / Give /
// Glow (EXPLORE_VIBE_LABELS).

import { toLocalDateString, parseLocalDateString } from './week';
import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from './vibeProgress';
import { placementLabel, RNR_SLOT_LABELS, isSensePlacement } from './rnrs';
import { ratingLabel } from './trackers';
import { defaultVibeFor, kindLabel, QUEST_PROMPTS } from './quickQuests';
import { ideaByKey, SENSE_KEYS } from './exploreSenseIdeas';

export const MOMENT_KINDS = ['nudge', 'goal_step', 'goal_log', 'tracker', 'quest', 'polaroid', 'quick_tickle'];

const POLAROID_VIBES = { made_me_smile: 'received', thought_of_you: 'given' };
// The two Polaroid captions as printed on the card (lib/sharing.js
// SHARE_CAPTIONS), copied so this file doesn't pull in the share code.
const POLAROID_CAPTIONS = {
  made_me_smile: 'This made me smile today',
  thought_of_you: 'I saw this and thought of you',
};
const PROMPT_BY_KEY = Object.fromEntries(QUEST_PROMPTS.map((p) => [p.key, p.text]));

// A "Try it" from Tickle your senses (app/quick-quest.js senseIdea): a
// built-in idea's key ('sense-see-3') shows its words; an own idea
// ('sense-own-<sense>', its words stay on the phone) or an unknown
// sense key shows "Tickle your senses". null for any other key.
function senseQuestTitle(key) {
  if (typeof key !== 'string' || !key.startsWith('sense-')) return null;
  return ideaByKey(key)?.text || 'Tickle your senses';
}

const OWN_SENSE_PREFIX = 'sense-own-';

// The sense of a Try it's prompt_key: a built-in idea's sense, or <sense>
// of 'sense-own-<sense>'; null for anything else (an unknown sense key too).
function questSense(key) {
  if (typeof key !== 'string' || !key.startsWith('sense-')) return null;
  if (key.startsWith(OWN_SENSE_PREFIX)) {
    const sense = key.slice(OWN_SENSE_PREFIX.length);
    return SENSE_KEYS.includes(sense) ? sense : null;
  }
  return ideaByKey(key)?.sense || null;
}

function vibeOrNull(value) {
  return VIBE_KEYS.includes(value) ? value : null;
}

// The local date of a timestamp, or null when it can't be read.
function localDateOf(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : toLocalDateString(d);
}

function join(parts) {
  return parts.filter(Boolean).join(' · ');
}

function vibeName(vibe) {
  return vibe ? EXPLORE_VIBE_LABELS[vibe] : null;
}

// A plain Quick Tickle row: text-less written Tickle with nothing else
// attached that already makes (or is) another moment -- no goal (goal
// step), no quick_note / rnr_placement_id (Quick Note, counted through its
// nudge), no photo (media_url, local_photo_filename, or a non-text
// entry_kind such as 'photo_only').
export function isPlainQuickTickle(e) {
  return !!e && !!e.id && !!e.entry_date
    && (e.entry_kind == null || e.entry_kind === 'text')
    && !e.text_content && !e.goal_id && !e.quick_note && !e.rnr_placement_id
    && !e.media_url && !e.local_photo_filename;
}

// Every input is a list of rows as lib/exploreCalendarData.js reads them;
// any can be missing. Returns moments in no particular order.
export function buildMoments({
  placements = [],
  quickNotes = [],
  goalStepEntries = [],
  goalLogs = [],
  ratings = [],
  quests = [],
  keptEntries = [],
  polaroids = [],
  // Plain Quick Tickles (tickle_entries rows; see isPlainQuickTickle).
  quickTickles = [],
  // Optional: { [quick_quests id]: an own idea's words } read from this
  // phone (lib/exploreSenses.js loadSenseQuestTexts). Titles only.
  senseTexts = {},
} = {}) {
  const moments = [];

  // --- Nudges (+ their Quick Notes) ------------------------------------
  const notesByPlacement = new Map();
  for (const n of quickNotes || []) {
    if (n?.rnr_placement_id && !notesByPlacement.has(n.rnr_placement_id)) {
      notesByPlacement.set(n.rnr_placement_id, n);
    }
  }
  const usedNotes = new Set();
  for (const p of placements || []) {
    // A planned "Tickle your senses" idea counts in nothing (its Try it
    // quest is the moment). A Quick Note on it, if one ever existed, is
    // dropped with it rather than becoming a moment of its own.
    if (p && isSensePlacement(p)) {
      const senseNote = notesByPlacement.get(p.id);
      if (senseNote) usedNotes.add(senseNote.id);
      continue;
    }
    if (!p || p.status !== 'done' || !p.plan_date) continue;
    const note = notesByPlacement.get(p.id);
    if (note) usedNotes.add(note.id);
    const vibe = vibeOrNull(note?.tickle_nature);
    moments.push({
      id: `nudge-${p.id}`,
      kind: 'nudge',
      at: p.done_at || p.created_at || null,
      localDate: p.plan_date,
      title: p.label || placementLabel(p),
      subtitle: join(['Nudge done', RNR_SLOT_LABELS[p.slot], vibeName(vibe)]),
      vibe,
    });
  }
  for (const n of quickNotes || []) {
    if (!n || usedNotes.has(n.id) || !n.entry_date) continue;
    const vibe = vibeOrNull(n.tickle_nature);
    moments.push({
      id: `note-${n.id}`,
      kind: 'nudge',
      at: n.created_at || null,
      localDate: n.entry_date,
      title: n.quick_note || 'Nudge',
      subtitle: join(['Nudge done', vibeName(vibe)]),
      vibe,
    });
  }

  // --- Goal steps (text-less Tickles with a Goal) -----------------------
  for (const e of goalStepEntries || []) {
    if (!e || !e.goal_id || e.text_content || e.quick_note || !e.entry_date) continue;
    if (e.entry_kind && e.entry_kind !== 'text') continue;
    const vibe = vibeOrNull(e.tickle_nature);
    moments.push({
      id: `step-${e.id}`,
      kind: 'goal_step',
      at: e.created_at || null,
      localDate: e.entry_date,
      title: e.goals?.label || 'Goal step',
      subtitle: join(['Goal step', vibeName(vibe)]),
      vibe,
    });
  }

  // --- Nailed it! taps --------------------------------------------------
  for (const l of goalLogs || []) {
    const localDate = localDateOf(l?.created_at);
    if (!localDate) continue;
    moments.push({
      id: `log-${l.id}`,
      kind: 'goal_log',
      at: l.created_at,
      localDate,
      title: l.goals?.label || 'Goal',
      subtitle: 'Nailed it!',
      vibe: null,
    });
  }

  // --- Tracker ratings: one per tracker per day ------------------------
  const seenRatings = new Set();
  for (const r of ratings || []) {
    if (!r || !r.tracker_id || !r.day) continue;
    const key = `${r.tracker_id}|${r.day}`;
    if (seenRatings.has(key)) continue;
    seenRatings.add(key);
    const tracker = r.trackers || null;
    moments.push({
      id: `rating-${r.tracker_id}-${r.day}`,
      kind: 'tracker',
      at: r.updated_at || r.created_at || null,
      localDate: r.day,
      title: tracker?.name || 'Tracker',
      subtitle: tracker ? `Rated ${ratingLabel(tracker, r.value)}` : 'Rated',
      vibe: null,
    });
  }

  // --- Quick Quests -----------------------------------------------------
  const keptVibe = new Map((keptEntries || []).filter(Boolean).map((e) => [e.id, vibeOrNull(e.tickle_nature)]));
  for (const q of quests || []) {
    const localDate = localDateOf(q?.created_at);
    if (!localDate) continue;
    const kept = q.kept_entry_id ? keptVibe.get(q.kept_entry_id) : null;
    const vibe = kept || vibeOrNull(defaultVibeFor(q.kind));
    // notice_three stores no prompt (prompt_key null), so it gets a plain title.
    // An own idea's Try it: its words (senseTexts, by row id: the row's
    // own_text, else this phone's older copy) when they are there, else
    // the senseQuestTitle fallback.
    const ownWords = typeof q.prompt_key === 'string' && q.prompt_key.startsWith(OWN_SENSE_PREFIX)
      && senseTexts && Object.prototype.hasOwnProperty.call(senseTexts, q.id) && typeof senseTexts[q.id] === 'string'
      ? senseTexts[q.id] || null
      : null;
    const what = q.kind === 'notice_three'
      ? 'Notice three things'
      : PROMPT_BY_KEY[q.prompt_key] || ownWords || senseQuestTitle(q.prompt_key) || null;
    moments.push({
      id: `quest-${q.id}`,
      kind: 'quest',
      at: q.created_at,
      localDate,
      title: what || `${kindLabel(q.kind) || 'Quick'} quest`,
      subtitle: join(['Quick Quest', kindLabel(q.kind), q.kept_entry_id ? 'Kept' : null, vibeName(vibe)]),
      vibe,
      sense: questSense(q.prompt_key),
      ...(q.pssst === true ? { pssst: true } : {}),
    });
  }

  // --- Polaroids sent ---------------------------------------------------
  for (const s of polaroids || []) {
    const localDate = localDateOf(s?.created_at);
    if (!localDate) continue;
    const vibe = POLAROID_VIBES[s.caption] || null;
    moments.push({
      id: `polaroid-${s.id}`,
      kind: 'polaroid',
      at: s.created_at,
      localDate,
      title: 'Polaroid sent',
      subtitle: join([POLAROID_CAPTIONS[s.caption] ? `"${POLAROID_CAPTIONS[s.caption]}"` : null, vibeName(vibe)]),
      vibe,
    });
  }

  // --- Plain Quick Tickles ----------------------------------------------
  // Never a kept Quick Quest Tickle (its quest is the moment), never a row
  // listed twice.
  const keptIds = new Set((keptEntries || []).filter(Boolean).map((e) => e.id));
  const seenQuick = new Set();
  for (const e of quickTickles || []) {
    if (!isPlainQuickTickle(e) || keptIds.has(e.id) || seenQuick.has(e.id)) continue;
    seenQuick.add(e.id);
    const vibe = vibeOrNull(e.tickle_nature);
    moments.push({
      id: `quick-${e.id}`,
      kind: 'quick_tickle',
      at: e.created_at || null,
      localDate: e.entry_date,
      title: 'Quick Tickle',
      subtitle: vibeName(vibe),
      vibe,
    });
  }

  return moments;
}

function timeOf(m) {
  const t = m.at ? Date.parse(m.at) : NaN;
  return Number.isNaN(t) ? Infinity : t;
}

// { [localDate]: { count, vibes: { received, given, self }, moments } },
// each day's moments oldest first (no time -> last).
export function momentsByDate(moments) {
  const byDate = {};
  for (const m of moments || []) {
    if (!m?.localDate) continue;
    if (!byDate[m.localDate]) {
      byDate[m.localDate] = { count: 0, vibes: { received: false, given: false, self: false }, moments: [] };
    }
    const day = byDate[m.localDate];
    day.count += 1;
    if (m.vibe && m.vibe in day.vibes) day.vibes[m.vibe] = true;
    day.moments.push(m);
  }
  for (const day of Object.values(byDate)) {
    day.moments.sort((a, b) => timeOf(a) - timeOf(b));
  }
  return byDate;
}

// 0 -> 0, 1 -> 1, 2 -> 2, 3-4 -> 3, 5-6 -> 4, 7+ -> 5.
export function brightnessLevel(count) {
  const n = Number(count) || 0;
  if (n <= 0) return 0;
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n <= 4) return 3;
  if (n <= 6) return 4;
  return 5;
}

export const BRIGHT_DAY_MIN = 3;

// --- Explore Home ring and circles ---------------------------------------

// The moments that have a Vibe, in lib/vibeProgress.js vibeCounts' input
// shape ({ tickle_nature, entry_date }), so the ring and the three Vibe
// circles count moments. Moments with no Vibe (tracker ratings, Nailed it!
// taps, a nudge marked done without a Vibe) are left out.
export function momentsToVibeEntries(moments) {
  return (moments || [])
    .filter((m) => m && VIBE_KEYS.includes(m.vibe) && m.localDate)
    .map((m) => ({ tickle_nature: m.vibe, entry_date: m.localDate }));
}

// The Wildcard circle: 'full' when there is a Quick Quest moment on
// todayISO (local date), otherwise 'empty'. No half state.
export function wildcardState(moments, todayISO) {
  return (moments || []).some((m) => m && m.kind === 'quest' && m.localDate === todayISO) ? 'full' : 'empty';
}

// TEMP Explore Pssst!: how many of these moments are tagged Pssst!
// (pssst === true). Adds no light and is not a moment kind.
export function pssstCount(moments) {
  return (moments || []).filter((m) => m && m.pssst === true).length;
}

// TEMP Explore Pssst!: the Home "Pssst!" circle: 'full' when a moment tagged
// Pssst! (pssst === true) is on todayISO (local date, as wildcardState),
// otherwise 'empty'. No half state and no target. A Quick Quest or Try it
// saved without the tick fills nothing here.
export function pssstState(moments, todayISO) {
  return (moments || []).some((m) => m && m.pssst === true && m.localDate === todayISO) ? 'full' : 'empty';
}

// TEMP Explore Pssst! steps: the Home "Pssst!" circle's step, 0 to 3: how
// many moments tagged Pssst! (pssst === true) are on todayISO (local date,
// as pssstState), capped at 3 (the fixed target for now). More ticks
// still save; the step stays at 3.
export function pssstLevel(moments, todayISO) {
  const n = (moments || []).filter((m) => m && m.pssst === true && m.localDate === todayISO).length;
  return Math.min(n, 3);
}

// TEMP Explore Pssst! steps: the same count as pssstLevel, NOT capped: how
// many moments tagged Pssst! (pssst === true) are on todayISO (local date).
// The Home circle says it ("Pssst!: 5 today, target reached") and shows a
// tick at 3 or more.
export function pssstToday(moments, todayISO) {
  return (moments || []).filter((m) => m && m.pssst === true && m.localDate === todayISO).length;
}

// --- Explore Home variety dots ------------------------------------------

// The five kinds of moment shown as dots in the ring's centre, clockwise
// from the top. A kind is lit when the moments hold one of its kinds.
// The dots show TODAY (varietyLitForDay); the list's weekly line uses
// the whole week (varietyLit). On screen they are called Quests.
export const VARIETY_KINDS = [
  { key: 'nudge', label: 'Nudge', kinds: ['nudge'] },
  { key: 'goal', label: 'Goal', kinds: ['goal_step', 'goal_log'] },
  { key: 'tracker', label: 'Tracker', kinds: ['tracker'] },
  { key: 'quest', label: 'Quick Quest', kinds: ['quest'] },
  { key: 'polaroid', label: 'Polaroid', kinds: ['polaroid'] },
];

// Five booleans in VARIETY_KINDS order.
export function varietyLit(moments) {
  const seen = new Set((moments || []).map((m) => m?.kind));
  return VARIETY_KINDS.map((v) => v.kinds.some((k) => seen.has(k)));
}

// The same five booleans for one local date only: lit when that day's
// moments (localDate === todayISO) hold one of the kind's moments.
export function varietyLitForDay(moments, todayISO) {
  return varietyLit((moments || []).filter((m) => m && m.localDate === todayISO));
}

// Indices that went from not lit to lit. Empty before the first real
// load (initialised false) or with no previous array, so the first load
// never counts as "newly lit".
export function newlyLit(prevLit, nextLit, initialised) {
  if (!initialised || !Array.isArray(prevLit) || !Array.isArray(nextLit)) return [];
  const out = [];
  nextLit.forEach((lit, i) => { if (lit && !prevLit[i]) out.push(i); });
  return out;
}

// The pulse for the day dots. prev / next: { date, lit } (lit from
// varietyLitForDay for that date). When the date has changed, the new
// day starts from all hollow: the midnight reset itself never pulses,
// and a kind lit on the new day pulses once.
export function dayPulseIndices(prev, next, initialised) {
  if (!next || !Array.isArray(next.lit)) return [];
  const prevLit = prev && prev.date === next.date ? prev.lit : VARIETY_KINDS.map(() => false);
  return newlyLit(prevLit, next.lit, initialised);
}

export function varietyCount(lit) {
  return (lit || []).filter(Boolean).length;
}

// True when all five Quests are lit (a five-boolean array).
export function allFiveLit(lit) {
  return Array.isArray(lit) && lit.length === VARIETY_KINDS.length && lit.every(Boolean);
}

// The "all five today" celebration: true only when, on the same date and
// after the first good load, the day array goes from fewer than five lit
// to all five. prev / next: { date, lit }, as dayPulseIndices takes. Never
// on the first load, a reload with no change, a drop below five, or the
// midnight reset (a new date).
export function celebrateNow(prev, next, initialised) {
  if (!initialised || !prev || !next || prev.date !== next.date) return false;
  return !allFiveLit(prev.lit) && allFiveLit(next.lit);
}

// The Explore Calendar's rim dots: for each date in a momentsByDate map,
// which of the five Quests (VARIETY_KINDS order) had a moment that day.
// Only dates with at least one Quest are listed.
export function questKindsByDate(byDate) {
  const out = {};
  for (const [date, day] of Object.entries(byDate || {})) {
    const lit = varietyLit(day?.moments || []);
    if (lit.some(Boolean)) out[date] = lit;
  }
  return out;
}

// --- Reminder pulse (Explore Home) ---------------------------------------

// At most one reminder pulse per this long.
export const REMINDER_GAP_MS = 30 * 60 * 1000;

// The ring's reminder pulse: true only when the moments are loaded, no
// Quest is lit today, the list pop-up is closed, and the last reminder
// (lastShownAt, ms, or null for none yet) was at least minGapMs ago.
export function reminderNow({ loaded, litCount, popupOpen, lastShownAt, now, minGapMs = REMINDER_GAP_MS } = {}) {
  if (!loaded || litCount !== 0 || popupOpen) return false;
  return lastShownAt == null || now - lastShownAt >= minGapMs;
}

// A Calendar day's spoken Quest part: "3 of 5 Quests", "all 5 Quests", or
// null when none is lit.
export function questDayLabel(lit) {
  const n = varietyCount(lit);
  if (n === 0) return null;
  if (n === VARIETY_KINDS.length) return `all ${n} Quests`;
  return `${n} of ${VARIETY_KINDS.length} Quests`;
}

// A count, or a dash while it isn't known (never a wrong 0).
function countOrDash(n) {
  return Number.isFinite(n) ? String(n) : '–';
}

// "3 of 5 Quests today" -- the sheet's title. lit null: "– of 5 ...".
export function varietyTitle(lit) {
  const n = Array.isArray(lit) ? varietyCount(lit) : null;
  return `${countOrDash(n)} of ${VARIETY_KINDS.length} Quests today`;
}

// The ring centre's spoken label.
export function varietyCentreLabel(lit) {
  return `Variety: ${varietyTitle(lit)}. Opens the list.`;
}

// A sheet row's spoken label.
export function varietyRowLabel(label, lit) {
  return `${label}: ${lit ? 'done today' : 'not yet today'}`;
}

// The sheet's weekly line, "This week: 4 of 5 Quests" (weekLit: the
// week's five booleans, or null while not known).
export function varietyWeekLine(weekLit) {
  const n = Array.isArray(weekLit) ? varietyCount(weekLit) : null;
  return `This week: ${countOrDash(n)} of ${VARIETY_KINDS.length} Quests`;
}

// Its spoken label.
export function varietyWeekLabel(weekLit) {
  if (!Array.isArray(weekLit)) return 'Variety this week: not loaded yet';
  return `Variety this week: ${varietyCount(weekLit)} of ${VARIETY_KINDS.length} Quests`;
}

// A Vibe row's two numbers as shown ("–" while not known).
export function vibeCountText(n) {
  return countOrDash(n);
}

// A Vibe row's spoken label, "Grin: 2 today, 5 this week".
export function vibeRowLabel(label, today, week) {
  if (!Number.isFinite(today) || !Number.isFinite(week)) return `${label}: not loaded yet`;
  return `${label}: ${today} today, ${week} this week`;
}

// --- Day view -----------------------------------------------------------

// One word for a day by its number of moments: 0 -> null, 1-2 "A gentle
// day", 3-4 "A bright day", 5+ "A glowing day".
export function dayMoodWord(count) {
  const n = Number(count) || 0;
  if (n <= 0) return null;
  if (n <= 2) return 'A gentle day';
  if (n <= 4) return 'A bright day';
  return 'A glowing day';
}

// --- Results view ---------------------------------------------------------

// Whole-number percentages of counts that add up to exactly 100 (largest
// remainder: round down, then give the leftover points to the biggest
// remainders; ties go to the earlier key). All zero -> all 0.
function largestRemainder(counts, keys) {
  const total = keys.reduce((s, k) => s + counts[k], 0);
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  if (total <= 0) return out;
  const parts = keys.map((k, i) => {
    const exact = (counts[k] * 100) / total;
    return { k, i, floor: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = 100 - parts.reduce((s, p) => s + p.floor, 0);
  for (const p of parts) out[p.k] = p.floor;
  [...parts].sort((a, b) => b.rest - a.rest || a.i - b.i).forEach((p) => {
    if (left > 0) {
      out[p.k] += 1;
      left -= 1;
    }
  });
  return out;
}

// The month's split for the donut. total = ALL moments; vibeTotal and the
// counts / percents only those with a Vibe (Grin, Give, Glow order).
// noVibe: { count, byKind: { tracker: n, goal_log: n, ... } }.
export function vibeSplit(moments) {
  const counts = { received: 0, given: 0, self: 0 };
  const byKind = {};
  let total = 0;
  let noVibe = 0;
  for (const m of moments || []) {
    if (!m) continue;
    total += 1;
    if (m.vibe && m.vibe in counts) {
      counts[m.vibe] += 1;
    } else {
      noVibe += 1;
      byKind[m.kind] = (byKind[m.kind] || 0) + 1;
    }
  }
  const vibeTotal = counts.received + counts.given + counts.self;
  return {
    total,
    vibeTotal,
    counts,
    percents: largestRemainder(counts, VIBE_KEYS),
    noVibe: { count: noVibe, byKind },
  };
}

// In the order noVibeLine names them: trackers and goal ticks first (the
// kinds that never carry a Vibe), then the rest.
const KIND_WORDS = {
  tracker: ['tracker', 'trackers'],
  goal_log: ['goal tick', 'goal ticks'],
  nudge: ['nudge', 'nudges'],
  goal_step: ['goal step', 'goal steps'],
  quest: ['Quick Quest', 'Quick Quests'],
  polaroid: ['Polaroid', 'Polaroids'],
  quick_tickle: ['Quick Tickle', 'Quick Tickles'],
};

// "3 moments without a Vibe (trackers, goal ticks)", naming only the
// kinds involved, in KIND_WORDS order; null when every moment has one.
export function noVibeLine(split) {
  const n = split?.noVibe?.count || 0;
  if (n <= 0) return null;
  const kinds = Object.keys(KIND_WORDS)
    .filter((k) => split.noVibe.byKind[k] > 0)
    .map((k) => KIND_WORDS[k][split.noVibe.byKind[k] === 1 ? 0 : 1]);
  return `${n} ${n === 1 ? 'moment' : 'moments'} without a Vibe (${kinds.join(', ')})`;
}

export const BALANCE_MIN_MOMENTS = 6;
export const BALANCE_LOW_SHARE = 0.15;
const BALANCE_SUGGESTIONS = {
  received: 'One small thing that made you smile',
  given: 'One kind message',
  self: 'One moment just for you',
};
// Who is named when several share the smallest count.
const BALANCE_TIE_ORDER = ['given', 'self', 'received'];

// The balance card's sentence. No guilt: it only ever suggests one small
// thing, and never says anything was missed.
export function balanceMessage(split) {
  const vibeTotal = split?.vibeTotal || 0;
  if (vibeTotal < BALANCE_MIN_MOMENTS) return 'A few more moments and your balance will show.';
  const smallest = Math.min(...VIBE_KEYS.map((k) => split.counts[k]));
  if (smallest / vibeTotal < BALANCE_LOW_SHARE) {
    const key = BALANCE_TIE_ORDER.find((k) => split.counts[k] === smallest);
    return `${EXPLORE_VIBE_LABELS[key]} has had the least this month. ${BALANCE_SUGGESTIONS[key]} would balance it.`;
  }
  return 'Your Vibes are nicely balanced this month.';
}

// The seven weekdays in column order for a week start (0 = Sunday ...
// 6 = Saturday, as Date.getDay() and profiles.week_start_day), e.g. 1 ->
// [1, 2, 3, 4, 5, 6, 0]. The grid's header and its columns both use this.
export function weekdayOrder(weekStartDay = 1) {
  const start = ((Number(weekStartDay) || 0) % 7 + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => (start + i) % 7);
}

// A month as weeks for the grid: every week exactly 7 entries, null for a
// blank, otherwise the local 'YYYY-MM-DD' date. monthIndex is 0-11. The
// last week is padded with nulls to 7.
export function buildMonthWeeks(year, monthIndex, weekStartDay = 1) {
  const start = weekdayOrder(weekStartDay)[0];
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const leading = (new Date(year, monthIndex, 1).getDay() - start + 7) % 7;
  const cells = [
    ...Array(leading).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => toLocalDateString(new Date(year, monthIndex, i + 1))),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

function previousDay(dateStr) {
  const d = parseLocalDateString(dateStr);
  return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
}

// brightDays: days of the month of monthStartISO with 3+ moments.
// daysInRow: consecutive days with 1+ moment ending on todayISO, or on the
// day before when todayISO has none. Counts only what byDate holds, so it
// can't reach further back than the moments loaded.
export function monthStats(byDate, monthStartISO, todayISO) {
  const prefix = String(monthStartISO || '').slice(0, 7); // 'YYYY-MM' of a local date string
  let brightDays = 0;
  for (const [date, day] of Object.entries(byDate || {})) {
    if (date.startsWith(prefix) && day.count >= BRIGHT_DAY_MIN) brightDays += 1;
  }
  let daysInRow = 0;
  if (todayISO) {
    let date = todayISO;
    if (!(byDate?.[date]?.count > 0)) date = previousDay(date);
    while (byDate?.[date]?.count > 0) {
      daysInRow += 1;
      date = previousDay(date);
    }
  }
  return { brightDays, daysInRow };
}
