// lib/exploreNote.js
//
// TEMPORARY (closed testing) -- Explore's Note screen (app/explore-note.js):
// the rules and the two writes. A Note is an ordinary private written
// Tickle (tickle_entries). The rules are the same as the R&R write screen
// (app/create.js, not changed): trimmed text required ("Write a little
// first."), at most 500 characters, today's local date on a new one, and an
// edit writes an explicit field list. Different on purpose: always private,
// and an edit never writes visibility (nor tale, goal, photo or date).
//
// Only a written, private Tickle of the user's own can be edited here; a
// Quick Tickle, Quick Note, goal step, photo-only or public Tickle is
// refused (nothing shown, nothing written).
//
// A new Note can be linked to a Tickle Pics photo (pinnedPhotoId, from
// Explore's Tickle Pics "Note"): only when that photo is on this phone
// (findPinnedPhoto), and only after the insert, with the same phone-only
// link app/create.js makes (lib/pinBoardDb.js linkPhotoToEntry). A failed
// link leaves the Note saved. An edit never links or unlinks.

import { File } from 'expo-file-system';
import { supabase } from './supabase';
import { initPinBoardDb, listPinnedPhotos, linkPhotoToEntry } from './pinBoardDb';
import { localDateString } from './week';
import { VIBE_KEYS } from './vibeProgress';

export const NOTE_MAX_LEN = 500;
export const EMPTY_MESSAGE = 'Write a little first.';
export const SAVE_ERROR = "Couldn't save that — please try again.";

// The text as the box keeps it (at most NOTE_MAX_LEN characters).
export function clip(text) {
  return String(text ?? '').slice(0, NOTE_MAX_LEN);
}

// { ok: true, trimmed } or { ok: false, message }.
export function validate(text) {
  const trimmed = clip(text).trim();
  return trimmed ? { ok: true, trimmed } : { ok: false, message: EMPTY_MESSAGE };
}

// A new Note: private, dated today (local).
export function insertPayload(userId, trimmed, nature, today = localDateString()) {
  return { user_id: userId, entry_date: today, text_content: trimmed, tickle_nature: nature ?? null, visibility: 'private' };
}

// An edit: exactly these four fields, nothing else.
export function updatePayload(trimmed, nature) {
  return { text_content: trimmed, tickle_nature: nature ?? null, is_edited: true, quick_note: null };
}

// Tapping a chip: picks it, or clears it when it is the one picked.
export function pickVibe(current, key) {
  return current === key ? null : key;
}

// Which chip shows as picked (none for My Day or no Vibe).
export function pickedChip(nature) {
  return VIBE_KEYS.includes(nature) ? nature : null;
}

// The Vibe an edit starts from: the row's own, My Day included, so saving
// without tapping a chip keeps it.
export function startNature(row) {
  return row?.tickle_nature ?? null;
}

// True only for the user's own written, private Tickle.
export function canEdit(row, userId) {
  if (!row || !userId || row.user_id !== userId) return false;
  if (row.visibility === 'public') return false;
  if (row.quick_note) return false;
  return typeof row.text_content === 'string' && row.text_content.trim() !== '';
}

// Edit load: { note: { text, nature } } or { refused: true }. Never throws.
export async function loadNote(userId, entryId) {
  if (!userId || !entryId) return { refused: true };
  try {
    const { data, error } = await supabase
      .from('tickle_entries')
      .select('id, user_id, text_content, tickle_nature, visibility, quick_note')
      .eq('id', entryId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !canEdit(data, userId)) return { refused: true };
    return { note: { text: clip(data.text_content), nature: startNature(data) } };
  } catch {
    return { refused: true };
  }
}

// The Tickle Pics photo with this id, when its file is on this phone:
// { id, filePath }; otherwise null. Never throws.
export async function findPinnedPhoto(userId, pinnedPhotoId) {
  const id = Number(pinnedPhotoId);
  if (!userId || !pinnedPhotoId || !Number.isFinite(id)) return null;
  try {
    await initPinBoardDb(userId);
    const photo = (await listPinnedPhotos(userId)).find((p) => p.id === id);
    if (!photo || !photo.file_path || !new File(photo.file_path).exists) return null;
    return { id, filePath: photo.file_path };
  } catch {
    return null;
  }
}

// Save: { ok: true } or { ok: false, message }. Never throws. pinnedPhotoId:
// a new Note only (ignored on an edit), linked after the insert; a failed
// link still returns { ok: true }.
export async function saveNote({ userId, entryId = null, text, nature, pinnedPhotoId = null }) {
  const v = validate(text);
  if (!v.ok) return { ok: false, message: v.message };
  if (!userId) return { ok: false, message: SAVE_ERROR };
  try {
    if (entryId) {
      const { error } = await supabase.from('tickle_entries').update(updatePayload(v.trimmed, nature)).eq('id', entryId).eq('user_id', userId);
      if (error) return { ok: false, message: SAVE_ERROR };
      return { ok: true };
    }
    const { data, error } = await supabase.from('tickle_entries').insert(insertPayload(userId, v.trimmed, nature)).select('id').single();
    if (error) return { ok: false, message: SAVE_ERROR };
    if (pinnedPhotoId && data?.id) {
      try {
        await initPinBoardDb(userId);
        await linkPhotoToEntry(userId, Number(pinnedPhotoId), data.id);
      } catch {
        // The Note is saved; only the link is missing.
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, message: SAVE_ERROR };
  }
}
