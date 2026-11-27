// lib/exploreStash.js
//
// TEMPORARY (closed testing) -- Explore's Tickle Stash (components/ExploreStash.js):
// one list, newest first, grouped by local day, with a Vibe filter. Pure:
// no React, storage or network, so it can be tested on its own.
//
// Rows:
// - 'note': one of the user's Tickles that isn't photo-only (text, Quick
//   Tickle, Quick Note, goal step, My Day). Title: its text (or its Quick Note
//   words, "Goal step" for a goal step, or "Quick Tickle" when it has none);
//   subtitle: its Vibe name. Only a written (text_content not empty), private
//   one is editable: the only row that opens (the Note screen,
//   app/explore-note.js). Every other entry row is view only.
// - 'photo': a photo-only Tickle. Title "Photo"; view only.
// - 'quest' / 'polaroid': moments from lib/exploreCalendarData.js
//   loadMomentsRange (only these two kinds). View only. Title: the moment's
//   title; subtitle: the row subtitle Rhythm and the Day view use
//   (components/ExploreDot.js rowSubtitle, passed in), a Polaroid's with
//   "Polaroid · " in front.
// Entry rows (notes and photos) carry photoEntryId, the Tickle id the
// photo lookup uses (lib/exploreStashPhotos.js decides whether a photo is on
// this phone); moment rows have none. A Polaroid row's photo is looked up
// by its event id instead (polaroidEventId / photoKey below).
// Vibe filter: 'all' shows every row; 'received' / 'given' / 'self' only
// rows of that Vibe. A row with no Vibe shows under 'all' only.

import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from './vibeProgress';
import { parseLocalDateString, toLocalDateString, localDateString } from './week';

export const STASH_FILTERS = ['all', ...VIBE_KEYS];
export const MOMENT_DAYS = 60;
export const STASH_MOMENT_KINDS = ['quest', 'polaroid'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function vibeOf(v) {
  return VIBE_KEYS.includes(v) ? v : null;
}

function join(parts) {
  return parts.filter(Boolean).join(' · ');
}

export function filterLabel(key) {
  return key === 'all' ? 'All' : EXPLORE_VIBE_LABELS[key];
}

// The first local date of the moments read: MOMENT_DAYS days, today included.
export function momentRange(today = localDateString(0)) {
  const d = parseLocalDateString(today);
  return { from: toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (MOMENT_DAYS - 1))), to: today };
}

// An entry's local day: its entry_date, else the local date of created_at.
function entryDay(e) {
  if (typeof e?.entry_date === 'string' && DATE_RE.test(e.entry_date)) return e.entry_date;
  const d = new Date(e?.created_at);
  return Number.isNaN(d.getTime()) ? null : toLocalDateString(d);
}

function firstText(e) {
  const t = typeof e.text_content === 'string' ? e.text_content.trim() : '';
  if (t) return t;
  const q = typeof e.quick_note === 'string' ? e.quick_note.trim() : '';
  if (q) return q;
  return e.goal_id ? 'Goal step' : 'Quick Tickle';
}

// A written Tickle: text_content that isn't empty.
export function isWritten(e) {
  return typeof e?.text_content === 'string' && e.text_content.trim() !== '';
}

export function entryRow(e) {
  const vibe = vibeOf(e.tickle_nature);
  const photo = e.entry_kind === 'photo_only';
  const written = !photo && isWritten(e);
  const visibility = e.visibility === 'public' ? 'public' : 'private';
  const editable = written && visibility === 'private';
  return {
    key: `entry-${e.id}`,
    kind: photo ? 'photo' : 'note',
    entryId: editable ? e.id : null,
    written,
    visibility,
    editable,
    photoEntryId: e.id,
    vibe,
    date: entryDay(e),
    at: e.created_at || null,
    title: photo ? 'Photo' : firstText(e),
    subtitle: vibe ? EXPLORE_VIBE_LABELS[vibe] : '',
    dot: { kind: photo ? 'photo' : 'note', vibe },
  };
}

// subtitleOf: components/ExploreDot.js rowSubtitle (the moment's own
// subtitle when not given).
export function momentRow(m, subtitleOf = (x) => x.subtitle) {
  const sub = subtitleOf(m) || '';
  return {
    key: m.id,
    kind: m.kind,
    entryId: null,
    photoEntryId: null,
    vibe: vibeOf(m.vibe),
    date: m.localDate || null,
    at: m.at || null,
    title: m.title,
    subtitle: m.kind === 'polaroid' ? join(['Polaroid', sub]) : sub,
    dot: m,
  };
}

// Every row, newest first (by day, then time; then key, so the order is fixed).
export function buildRows(entries, moments, subtitleOf) {
  const rows = [
    ...(entries || []).filter((e) => e && e.id != null).map(entryRow),
    ...(moments || []).filter((m) => m && STASH_MOMENT_KINDS.includes(m.kind)).map((m) => momentRow(m, subtitleOf)),
  ].filter((r) => r.date);
  const t = (r) => { const v = new Date(r.at).getTime(); return Number.isNaN(v) ? 0 : v; };
  return rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : t(b) - t(a) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));
}

export function filterRows(rows, filter) {
  if (!filter || filter === 'all') return rows;
  return rows.filter((r) => r.vibe === filter);
}

// "Today", "Yesterday", else "Tuesday 24 November" (the Calendar Day
// view's heading, components/ExploreCalendarDay.js), with the year when it
// is not this year.
export function dayHeading(dateStr, today = localDateString(0)) {
  if (dateStr === today) return 'Today';
  const t = parseLocalDateString(today);
  if (dateStr === toLocalDateString(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1))) return 'Yesterday';
  const d = parseLocalDateString(dateStr);
  return d.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== t.getFullYear() ? { year: 'numeric' } : {}),
  });
}

// Rows (already in order) grouped by day: [{ date, heading, rows }].
export function groupByDay(rows, today = localDateString(0)) {
  const groups = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else groups.push({ date: r.date, heading: dayHeading(r.date, today), rows: [r] });
  }
  return groups;
}

// The Tickle ids to look photos up for, in row order (newest first).
export function photoOrder(rows) {
  return (rows || []).filter((r) => r.photoEntryId != null).map((r) => r.photoEntryId);
}

// Polaroid rows: the row key is the moment id, 'polaroid-<polaroid_share_events id>'
// (lib/exploreMoments.js). The photo a Polaroid sent is found by that id
// (lib/exploreStashPhotos.js resolvePolaroidPhotos); the photo map keys it
// by the row key.
const POLAROID_KEY_PREFIX = 'polaroid-';

export function polaroidRowKey(eventId) {
  return `${POLAROID_KEY_PREFIX}${eventId}`;
}

// A Polaroid row's event id, else null.
export function polaroidEventId(r) {
  if (!r || r.kind !== 'polaroid' || typeof r.key !== 'string' || !r.key.startsWith(POLAROID_KEY_PREFIX)) return null;
  return r.key.slice(POLAROID_KEY_PREFIX.length) || null;
}

// The event ids of the Polaroid rows, in row order.
export function polaroidEventIds(rows) {
  return (rows || []).map(polaroidEventId).filter((id) => id != null);
}

// A row's key in the photo map: its Tickle id (entry rows), its row key
// (Polaroid rows), else null.
export function photoKey(r) {
  if (r && r.photoEntryId != null) return r.photoEntryId;
  return polaroidEventId(r) != null ? r.key : null;
}

// Every photo map key, in row order (newest first).
export function photoKeys(rows) {
  return (rows || []).map(photoKey).filter((k) => k != null);
}

export function rowLabel(r) {
  return [r.title, r.subtitle].filter(Boolean).join(', ');
}
