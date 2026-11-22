// lib/rnrNotes.js
//
// Notes on the Nudges & Notes tab: a short reminder-to-self placed on a
// day (plan_date, local 'YYYY-MM-DD') in Morning, Afternoon or Evening,
// that can be ticked off or deleted. Table rnr_notes, migration 0088.
//
// A Note counts toward nothing: no Quest dot, Vibe, streak, token, Your
// Week, Calendar, Stash, ring or moment. This file reads and writes only
// rnr_notes; nothing that counts should ever read that table.
//
// Every function returns errors as values and never throws.

import { supabase } from './supabase';

export const NOTE_MAX = 200;

const NOTE_SLOTS = ['morning', 'afternoon', 'evening'];

const NOTE_SELECT = 'id, plan_date, slot, note_text, done_at, position, created_at';

// The position after the last Note in that day and slot (0 when empty).
// Own rows only (RLS). { position, error }.
async function nextPosition(userId, planDate, slot) {
  let query = supabase
    .from('rnr_notes')
    .select('position')
    .eq('plan_date', planDate)
    .eq('slot', slot);
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query.order('position', { ascending: false }).limit(1);
  if (error) return { position: null, error };
  const last = data?.[0]?.position;
  return { position: Number.isFinite(last) ? last + 1 : 0, error: null };
}

// One day's Notes in slot order (Morning, Afternoon, Evening), then
// position, then created order. Slot is sorted here, not in the query,
// because the column sorts alphabetically. { notes, error }.
export async function fetchDayNotes(userId, planDate) {
  try {
    const { data, error } = await supabase
      .from('rnr_notes')
      .select(NOTE_SELECT)
      .eq('user_id', userId)
      .eq('plan_date', planDate)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) return { notes: null, error };
    const slotIndex = (s) => NOTE_SLOTS.indexOf(s);
    const notes = [...(data || [])].sort((a, b) => slotIndex(a.slot) - slotIndex(b.slot));
    return { notes, error: null };
  } catch (error) {
    return { notes: null, error };
  }
}

// Adds a Note at the end of its day and slot. The text is trimmed.
// { ok: true, note } or { ok: false, reason }: 'empty', 'long' (over
// NOTE_MAX), 'slot', or 'storage' (the database failed).
export async function addNote({ userId, planDate, slot, text }) {
  const noteText = String(text ?? '').trim();
  if (!noteText) return { ok: false, reason: 'empty' };
  if (noteText.length > NOTE_MAX) return { ok: false, reason: 'long' };
  if (!NOTE_SLOTS.includes(slot)) return { ok: false, reason: 'slot' };
  try {
    const { position, error: posError } = await nextPosition(userId, planDate, slot);
    if (posError) return { ok: false, reason: 'storage' };
    const { data, error } = await supabase
      .from('rnr_notes')
      .insert({ user_id: userId, plan_date: planDate, slot, note_text: noteText, position })
      .select(NOTE_SELECT)
      .single();
    if (error || !data) return { ok: false, reason: 'storage' };
    return { ok: true, note: data };
  } catch {
    return { ok: false, reason: 'storage' };
  }
}

// Ticks a Note off (done_at = now) or back on (done_at = null). { error }.
export async function setNoteDone(noteId, done) {
  try {
    const { error } = await supabase
      .from('rnr_notes')
      .update({ done_at: done ? new Date().toISOString() : null })
      .eq('id', noteId);
    return { error: error || null };
  } catch (error) {
    return { error };
  }
}

// Deletes a Note. { error }.
export async function deleteNote(noteId) {
  try {
    const { error } = await supabase.from('rnr_notes').delete().eq('id', noteId);
    return { error: error || null };
  } catch (error) {
    return { error };
  }
}

// Moves a Note to another day and/or slot, at the end of it (like a
// placement move). Done or open stays as it is. { error }; an unknown slot
// is { error: { code: 'slot' } } and nothing is written.
export async function moveNote(noteId, planDate, slot) {
  if (!NOTE_SLOTS.includes(slot)) return { error: { code: 'slot' } };
  try {
    const { position, error: posError } = await nextPosition(null, planDate, slot);
    if (posError) return { error: posError };
    const { error } = await supabase
      .from('rnr_notes')
      .update({ plan_date: planDate, slot, position })
      .eq('id', noteId);
    return { error: error || null };
  } catch (error) {
    return { error };
  }
}
