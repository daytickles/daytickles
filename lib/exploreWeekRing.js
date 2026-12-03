// lib/exploreWeekRing.js
//
// TEMPORARY (closed testing) -- Explore "Rhythm" radial timeline
// (components/ExploreWeek.js). Pure: no React, no storage, no network.
//
// The week as a ring: angle = time. The week's first day (profiles
// .week_start_day) at the top, then clockwise; each day is three slots
// (morning, afternoon, evening, clockwise), so 21 slices. Twelve bands,
// outer to inner: Polaroids, See, Hear, Smell, Taste, Touch (thin), Quests,
// Pssst! (thin), Quick Tickles, Nudges, Trackers, Goal steps. Every moment
// (lib/exploreMoments.js buildMoments) lights exactly ONE band of ONE slice,
// so the centre total is the number of moments - the same count as Explore
// Home's ring and the Calendar for the same days.
// TEMP Explore Pssst!: a moment tagged Pssst! (m.pssst === true) ALSO lights
// the Pssst! band of the same slice. That band adds NO light: the total,
// slice counts and every other number leave it out (LIGHT_BANDS).
//
//   bandOf  -- a Polaroid -> Polaroids; a quest with a sense -> that
//              sense; any other quest -> Quests; quick_tickle -> Quick Tickles; nudge ->
//              Nudges; tracker -> Trackers; goal_step and goal_log -> Goal
//              steps; anything else -> null (not drawn, not counted).
//   slotOf  -- the local hour of `at` (before 12 morning, before 17
//              afternoon, else evening, as lib/explorePins.js slotForNow)
//              when the local date of `at` is the moment's own day;
//              otherwise (done or rated on another day, or no time)
//              evening. The day is always m.localDate.
//
// Geometry (ringLayout, wedgeAngles, cellPath, hitTest): angles in degrees,
// 0 at the top, clockwise; a point at angle a and radius r is
// (cx + r sin a, cy - r cos a).

import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from './vibeProgress';

export const SLOTS = ['morning', 'afternoon', 'evening'];
export const SLOT_LABELS = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };

export const BANDS = ['polaroid', 'see', 'hear', 'smell', 'taste', 'touch', 'quests', 'pssst', 'quick', 'nudges', 'trackers', 'goals'];
export const BAND_LABELS = {
  polaroid: 'Polaroids', see: 'See', hear: 'Hear', smell: 'Smell', taste: 'Taste', touch: 'Touch',
  quests: 'Quests', pssst: 'Pssst!', quick: 'Quick Tickles', nudges: 'Nudges', trackers: 'Trackers', goals: 'Goal steps',
};
export const SENSE_BANDS = ['see', 'hear', 'smell', 'taste', 'touch'];
// TEMP Explore Pssst!: the band a tagged moment lights as well as its own.
export const PSSST_BAND = 'pssst';
// The bands that count as lights (every band but Pssst!).
export const LIGHT_BANDS = BANDS.filter((b) => b !== PSSST_BAND);
// The thin bands (SENSE_WIDTH): the Polaroid band, the five senses, and
// Pssst! (inside Quests).
export const THIN_BANDS = ['polaroid', ...SENSE_BANDS, PSSST_BAND];
const VIBES = ['received', 'given', 'self'];

// True for the five sense bands (lit in each sense's own colour by the
// screen; the other bands use the cell's Vibe).
export function isSenseBand(band) {
  return SENSE_BANDS.includes(band);
}

export const DAYS = 7;
export const SLICES = DAYS * SLOTS.length;

// Ring sizes (dp) at the full 300dp ring; smaller rings scale the bands.
export const RING_MAX = 300;
export const HOLE_RADIUS = 38;
export const SENSE_WIDTH = 7;
export const SENSE_GAP = 1;
export const MAIN_WIDTH = 13;
export const MAIN_GAP = 1.5;
// Degrees between slots of one day, and between days.
export const SLOT_GAP_DEG = 1;
export const DAY_GAP_DEG = 4;

// ---------------------------------------------------------------------
// Dates (local 'YYYY-MM-DD' only)
// ---------------------------------------------------------------------

function parseLocal(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toLocal(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// The seven local dates of the week starting on weekStart, in order.
export function weekDays(weekStart) {
  const s = parseLocal(weekStart);
  return Array.from({ length: DAYS }, (_, i) => toLocal(new Date(s.getFullYear(), s.getMonth(), s.getDate() + i)));
}

// The week's last local date (its seventh day).
export function weekEnd(weekStart) {
  return weekDays(weekStart)[DAYS - 1];
}

// TEMP Explore Rhythm week arrows: how a week is named in spoken text.
// offset = weeks from the current week (0 = this week, -1 = the one
// before, and so on).
export function weekWhen(offset) {
  if (!offset) return 'this week';
  if (offset === -1) return 'last week';
  return 'that week';
}

// "Tuesday" for a local date.
export function dayName(dateStr) {
  return parseLocal(dateStr).toLocaleDateString('en-GB', { weekday: 'long' });
}

// One letter for the ring ("T" for Tuesday).
export function dayLetter(dateStr) {
  return dayName(dateStr).charAt(0);
}

// ---------------------------------------------------------------------
// Slot, band, colour
// ---------------------------------------------------------------------

// The slot for a local hour (0-23).
export function slotForHour(hour) {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

// See the header: the hour of `at` on the moment's own day, else evening.
export function slotOf(moment) {
  const at = moment?.at ? new Date(moment.at) : null;
  if (!at || Number.isNaN(at.getTime())) return 'evening';
  if (toLocal(at) !== moment.localDate) return 'evening';
  return slotForHour(at.getHours());
}

// See the header. One band per moment, or null.
export function bandOf(moment) {
  switch (moment?.kind) {
    case 'quest':
      return SENSE_BANDS.includes(moment.sense) ? moment.sense : 'quests';
    case 'polaroid':
      return 'polaroid';
    case 'quick_tickle':
      return 'quick';
    case 'nudge':
      return 'nudges';
    case 'tracker':
      return 'trackers';
    case 'goal_step':
    case 'goal_log':
      return 'goals';
    default:
      return null;
  }
}

function timeOf(m) {
  const t = m?.at ? Date.parse(m.at) : NaN;
  return Number.isNaN(t) ? Infinity : t;
}

// Oldest first; no time last; otherwise the order given.
export function byTime(moments) {
  return (moments || []).map((m, i) => ({ m, i })).sort((a, b) => (timeOf(a.m) - timeOf(b.m)) || (a.i - b.i)).map(({ m }) => m);
}

// The cell's colour Vibe: the most frequent ('received' / 'given' / 'self',
// or null for moments with no Vibe); a tie goes to the latest moment among
// the tied ones. null = grey.
export function majorityVibe(moments) {
  const list = byTime(moments);
  if (list.length === 0) return null;
  const counts = new Map();
  for (const m of list) {
    const v = VIBES.includes(m.vibe) ? m.vibe : null;
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  const top = Math.max(...counts.values());
  for (let i = list.length - 1; i >= 0; i--) {
    const v = VIBES.includes(list[i].vibe) ? list[i].vibe : null;
    if (counts.get(v) === top) return v;
  }
  return null;
}

// TEMP Explore Rhythm: the Vibe of each of a cell's `segments` drawn
// segments (the arcs between its notches), first to last. The moments are
// taken in time order (byTime). With no more moments than segments,
// segment i is moment i's Vibe (a segment with no moment of its own gets
// null). With more, the moments are split into `segments` consecutive
// groups as equal as possible (earlier groups take the extra moments) and
// each segment is its group's majorityVibe (a tie goes to the latest moment
// among the tied Vibes). null = no Vibe (the screen's No Vibe colour).
export function segmentVibes(moments, segments) {
  const list = byTime(moments);
  const n = Math.max(0, Math.floor(segments) || 0);
  const base = Math.floor(list.length / n);
  const extra = list.length % n;
  const out = [];
  let start = 0;
  for (let g = 0; g < n; g++) {
    const size = base + (g < extra ? 1 : 0);
    out.push(majorityVibe(list.slice(start, start + size)));
    start += size;
  }
  return out;
}

// ---------------------------------------------------------------------
// The ring's data
// ---------------------------------------------------------------------

// { total, slices: 21 x { index, dayIndex, slot, date, future, count,
//   cells: { [band]: { count, vibe, moments } } } } for the week starting
// on weekStart; today = local 'YYYY-MM-DD'. Moments outside the week, or
// with no band, are left out (and not counted). A tagged moment (pssst ===
// true) is also in cells.pssst of its slice; that cell is not in count or
// total. Untagged weeks have no pssst cell at all.
export function buildWeekRing(moments, weekStart, today) {
  const dates = weekDays(weekStart);
  const slices = [];
  dates.forEach((date, dayIndex) => {
    SLOTS.forEach((slot, s) => {
      slices.push({ index: dayIndex * SLOTS.length + s, dayIndex, slot, date, future: !!today && date > today, count: 0, cells: {} });
    });
  });
  let total = 0;
  for (const m of moments || []) {
    const dayIndex = dates.indexOf(m?.localDate);
    const band = bandOf(m);
    if (dayIndex < 0 || !band) continue;
    const slice = slices[dayIndex * SLOTS.length + SLOTS.indexOf(slotOf(m))];
    const cell = slice.cells[band] || (slice.cells[band] = { count: 0, vibe: null, moments: [] });
    cell.moments.push(m);
    cell.count += 1;
    slice.count += 1;
    total += 1;
    if (m.pssst === true) {
      // TEMP Explore Pssst!: the same slice's Pssst! band as well; no light.
      const p = slice.cells[PSSST_BAND] || (slice.cells[PSSST_BAND] = { count: 0, vibe: null, moments: [] });
      p.moments.push(m);
      p.count += 1;
    }
  }
  for (const slice of slices) {
    for (const band of Object.keys(slice.cells)) {
      const cell = slice.cells[band];
      cell.moments = byTime(cell.moments);
      cell.vibe = majorityVibe(cell.moments);
    }
  }
  return { total, slices, dates };
}

// Each lit moment once (the Pssst! band holds copies, so it is left out).
function allMoments(slice) {
  return byTime(LIGHT_BANDS.flatMap((b) => slice.cells[b]?.moments || []));
}

export function lightsText(n) {
  return `${n} ${n === 1 ? 'light' : 'lights'}`;
}

// TEMP Explore Pssst!: the number of tagged moments in a slice / the ring.
export function slicePssst(slice) {
  return slice?.cells?.[PSSST_BAND]?.count || 0;
}

export function ringPssst(ring) {
  return (ring?.slices || []).reduce((n, s) => n + slicePssst(s), 0);
}

// ", 2 Pssst!" after the Vibes; '' for none (so untagged text is unchanged).
function pssstAfter(n) {
  return n > 0 ? `, ${n} Pssst!` : '';
}

// "Grin", "Grin and Glow", "Grin, Give and Glow": the Vibes among keys
// ('received' / 'given' / 'self'), named as on Explore Home, in Home's
// order (Grin, Give, Glow), each once. '' when there are none.
export function vibeNames(keys) {
  const names = VIBE_KEYS.filter((k) => (keys || []).includes(k)).map((k) => EXPLORE_VIBE_LABELS[k]);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ", Give and Glow" after a count: the Vibes of these moments; '' when
// none of them has a Vibe.
function vibesAfter(moments) {
  const names = vibeNames((moments || []).map((m) => m?.vibe));
  return names ? `, ${names}` : '';
}

// The slice's heading parts and its moments in time order.
export function sliceDetail(ring, dayIndex, slot) {
  const slice = ring?.slices?.find((s) => s.dayIndex === dayIndex && s.slot === slot);
  if (!slice) return null;
  const moments = allMoments(slice);
  return {
    heading: `${dayName(slice.date)} ${slot} · ${lightsText(moments.length)}${vibesAfter(moments)}${pssstAfter(slicePssst(slice))}`,
    date: slice.date, future: slice.future, moments,
  };
}

// The whole day's moments in time order.
export function dayDetail(ring, dayIndex) {
  const slices = (ring?.slices || []).filter((s) => s.dayIndex === dayIndex);
  if (slices.length === 0) return null;
  const moments = byTime(slices.flatMap(allMoments));
  const pssst = slices.reduce((n, s) => n + slicePssst(s), 0);
  return { heading: `${dayName(slices[0].date)} · ${lightsText(moments.length)}${vibesAfter(moments)}${pssstAfter(pssst)}`, date: slices[0].date, moments };
}

// "Tuesday evening: 2 lights, Give and Glow" (TalkBack slice list), then
// ", 1 Pssst!" when the slice has tagged moments.
export function sliceText(slice) {
  return `${dayName(slice.date)} ${slice.slot}: ${lightsText(slice.count)}${vibesAfter(allMoments(slice))}${pssstAfter(slicePssst(slice))}`;
}

// The ring's one spoken label (", 2 Pssst! this week" only when tagged).
// when: weekWhen(offset); 'this week' by default.
export function ringSummary(ring, when = 'this week') {
  const n = ringPssst(ring);
  return `Week ring, ${lightsText(ring?.total || 0)} ${when}${n > 0 ? `, ${n} Pssst! ${when}` : ''}. Slices are listed below.`;
}

// The slice list: per day, a button per slice with lights (time order), or
// one plain "Wednesday: nothing yet" line when the day has none ("nothing"
// for a past week: past = true).
export function sliceList(ring, past = false) {
  const out = [];
  (ring?.dates || []).forEach((date, dayIndex) => {
    const lit = ring.slices.filter((s) => s.dayIndex === dayIndex && s.count > 0);
    if (lit.length === 0) out.push({ type: 'empty', key: `day-${dayIndex}`, text: `${dayName(date)}: ${past ? 'nothing' : 'nothing yet'}` });
    else lit.forEach((s) => out.push({ type: 'slice', key: `slice-${s.index}`, dayIndex, slot: s.slot, text: sliceText(s) }));
  });
  return out;
}

// ---------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------

// The bands' radii for a ring of `size` dp: { size, outer, hole, bands:
// [{ key, r1, r2 }] } outer to inner. At RING_MAX the widths are exactly
// SENSE_WIDTH / SENSE_GAP / MAIN_WIDTH / MAIN_GAP; a smaller ring scales
// them (the hole stays HOLE_RADIUS). SENSE_GAP sits only between two
// neighbouring thin bands; any other neighbours get MAIN_GAP.
export function bandsFullWidth() {
  return BANDS.reduce((sum, key, i) => {
    const thin = THIN_BANDS.includes(key);
    const next = BANDS[i + 1];
    const gap = next ? ((thin && THIN_BANDS.includes(next)) ? SENSE_GAP : MAIN_GAP) : 0;
    return sum + (thin ? SENSE_WIDTH : MAIN_WIDTH) + gap;
  }, 0);
}

export function ringLayout(size) {
  const outer = size / 2;
  const full = bandsFullWidth();
  const k = Math.max(0, Math.min(1, (outer - HOLE_RADIUS) / full));
  const bands = [];
  let r = outer;
  BANDS.forEach((key, i) => {
    const thin = THIN_BANDS.includes(key);
    const w = (thin ? SENSE_WIDTH : MAIN_WIDTH) * k;
    // Rounded to 1/1000 dp, so float noise never puts the inner band inside the hole.
    bands.push({ key, r1: Math.round((r - w) * 1000) / 1000, r2: Math.round(r * 1000) / 1000 });
    const next = BANDS[i + 1];
    if (next) r -= w + ((thin && THIN_BANDS.includes(next)) ? SENSE_GAP : MAIN_GAP) * k;
  });
  return { size, outer, hole: HOLE_RADIUS, bands };
}

// TEMP Explore Rhythm weeks strip: a small ring that is the full ring
// (ringLayout(RING_MAX)) scaled as a whole by size / RING_MAX - hole, bands
// and gaps - so even a thumbnail keeps every band in the same proportions.
// At RING_MAX it is exactly ringLayout(RING_MAX).
export function scaledRingLayout(size) {
  const full = ringLayout(RING_MAX);
  const k = size / RING_MAX;
  const s = (r) => Math.round(r * k * 1000) / 1000;
  return { size, outer: size / 2, hole: full.hole * k, bands: full.bands.map((b) => ({ key: b.key, r1: s(b.r1), r2: s(b.r2) })) };
}

// TEMP Explore Rhythm weeks strip: how many small rings in the strip.
export const STRIP_WEEKS = 6;

// The strip's weeks, oldest first, as offsets from the current week (0 =
// this week). The strip shows the block of n weeks holding `offset`: 0 to
// -(n-1) show the latest n weeks, -n to -(2n-1) the n before, and so on.
export function stripOffsets(offset, n = STRIP_WEEKS) {
  const page = Math.floor(-Math.min(0, offset) / n);
  return Array.from({ length: n }, (_, i) => -(page * n) - (n - 1) + i);
}

// The strip's short date under a small ring: the week's first day, "23 Nov".
export function weekShortLabel(weekStart) {
  return parseLocal(weekStart).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const DAY_DEG = 360 / DAYS;
const SLOT_DEG = (DAY_DEG - DAY_GAP_DEG - (SLOTS.length - 1) * SLOT_GAP_DEG) / SLOTS.length;

// The drawn arc of one slice: [a1, a2] in degrees (clockwise from the top),
// with DAY_GAP_DEG between days and SLOT_GAP_DEG between slots.
// rotationDeg turns the whole ring (0 = the week's first day at the top).
export function wedgeAngles(sliceIndex, rotationDeg = 0) {
  const day = Math.floor(sliceIndex / SLOTS.length);
  const s = sliceIndex % SLOTS.length;
  const a1 = rotationDeg + day * DAY_DEG + DAY_GAP_DEG / 2 + s * (SLOT_DEG + SLOT_GAP_DEG);
  return [a1, a1 + SLOT_DEG];
}

// The middle angle of a day (for its letter).
export function dayAngle(dayIndex, rotationDeg = 0) {
  return rotationDeg + dayIndex * DAY_DEG + DAY_DEG / 2;
}

function pt(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

const f = (n) => (Math.round(n * 100) / 100).toString();

// The SVG path of a ring sector from radius r1 to r2 and angle a1 to a2,
// centred on (cx, cy) (default: both r2, a ring of size 2 * r2).
export function cellPath(r1, r2, a1, a2, cx = r2, cy = r2) {
  const large = a2 - a1 > 180 ? 1 : 0;
  const [x1, y1] = pt(cx, cy, r2, a1);
  const [x2, y2] = pt(cx, cy, r2, a2);
  const [x3, y3] = pt(cx, cy, r1, a2);
  const [x4, y4] = pt(cx, cy, r1, a1);
  return `M${f(x1)} ${f(y1)}A${f(r2)} ${f(r2)} 0 ${large} 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${f(r1)} ${f(r1)} 0 ${large} 0 ${f(x4)} ${f(y4)}Z`;
}

// A radial line at angle a from r1 to r2 (separators and notches).
export function radialPath(r1, r2, a, cx, cy) {
  const [x1, y1] = pt(cx, cy, r1, a);
  const [x2, y2] = pt(cx, cy, r2, a);
  return `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
}

// A tap at (x, y) inside a ring of `size` dp (its own box, origin top-left):
// { sliceIndex } inside the bands (the whole day sector is split into
// three equal thirds, gaps included, so the whole wedge answers);
// { centre: true } inside the hole; null outside the ring.
export function hitTest(x, y, size, rotationDeg = 0) {
  const c = size / 2;
  const dx = x - c;
  const dy = y - c;
  const r = Math.sqrt(dx * dx + dy * dy);
  if (r <= HOLE_RADIUS) return { centre: true };
  if (r > c) return null;
  let deg = (Math.atan2(dx, -dy) * 180) / Math.PI - rotationDeg;
  deg = ((deg % 360) + 360) % 360;
  const day = Math.min(DAYS - 1, Math.floor(deg / DAY_DEG));
  const within = deg - day * DAY_DEG;
  const s = Math.min(SLOTS.length - 1, Math.floor(within / (DAY_DEG / SLOTS.length)));
  return { sliceIndex: day * SLOTS.length + s };
}
