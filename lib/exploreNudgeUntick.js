// lib/exploreNudgeUntick.js
//
// TEMPORARY (closed testing) -- Explore Home only.
//
// Un-ticking a done nudge with the card's tick on Explore Home also
// removes the Quick Note (QN) the tick created, the same delete the QN
// toast's Undo does (lib/useRnrDay.js undoNote: tickle_entries delete by
// id, then forgetQuickTickle) -- but only while the QN is still the
// untouched, auto-created one. A QN the user has changed or added to is
// kept, as before. Tokens are never taken back (token_events.entry_id is
// "on delete set null").
//
// "Untouched" means every column a user can change is still as
// insertQuickTickle (lib/quickTickle.js) wrote it, and nothing else points
// at the row:
//   text_content null/empty, quick_note still set, is_edited false,
//   visibility 'private', entry_kind 'text', goal_id null, tale_id null,
//   media_url null, local_photo_filename null, like_count 0;
//   no Pin Board photo link on this device, not pinned, not a Quick
//   Quest's kept Tickle.
// Anything unknown (a read fails) counts as touched: the QN is kept.

import { supabase } from './supabase';
import { forgetQuickTickle } from './quickTickle';
import { initPinBoardDb, getAllLinkedEntryIds } from './pinBoardDb';

export const QN_CHECK_COLUMNS =
  'id, user_id, rnr_placement_id, entry_kind, text_content, quick_note, is_edited, visibility, goal_id, tale_id, media_url, local_photo_filename, like_count';

const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

// Pure: true only for this user's untouched QN of this placement.
// links: { photo, pinned, keptByQuest } -- true, or null when unknown
// (unknown counts as linked).
export function shouldDeleteUntickedNote(entry, { placementId, userId, links } = {}) {
  if (!entry || !placementId || !userId) return false;
  if (entry.rnr_placement_id !== placementId) return false;
  if (entry.user_id !== userId) return false;
  if ((entry.entry_kind || 'text') !== 'text') return false;
  if (!blank(entry.text_content)) return false;
  if (blank(entry.quick_note)) return false;
  if (entry.is_edited) return false;
  if (entry.visibility !== 'private') return false;
  if (entry.goal_id || entry.tale_id) return false;
  if (!blank(entry.media_url) || !blank(entry.local_photo_filename)) return false;
  if ((entry.like_count || 0) !== 0) return false;
  const l = links || {};
  if (l.photo !== false || l.pinned !== false || l.keptByQuest !== false) return false;
  return true;
}

// true / false, or null when the read failed.
async function hasLocalPhoto(userId, entryId) {
  try {
    await initPinBoardDb(userId);
    // Any link row at all (even one whose photo record is gone).
    const ids = await getAllLinkedEntryIds(userId);
    return (ids || []).includes(entryId);
  } catch {
    return null;
  }
}

async function hasRow(table, column, entryId, userId) {
  try {
    const { data, error } = await supabase
      .from(table)
      .select(column)
      .eq(column, entryId)
      .eq('user_id', userId)
      .limit(1);
    if (error) return null;
    return (data || []).length > 0;
  } catch {
    return null;
  }
}

// The QN toast's Undo on Explore Home. day = the useRnrDay object;
// shown = day.noteToast when Undo was tapped; lastNote = the last QN toast
// the screen saw ({ id, placementId }), used when the hook's toast state
// is already gone (its undoNote would then do nothing).
//   1. toast still there: the existing day.undoNote() (deletes the QN by
//      id, puts the nudge back to planned);
//      otherwise, with lastNote: puts the nudge back to planned itself
//      (day.setStatus, as the card's tick does).
//   2. then, by the placement id, removeUntouchedQuickNote: any QN of that
//      nudge still there and untouched is deleted (a safety net: e.g. a
//      second QN for the same tick, or a delete that removed nothing). It
//      only acts once the nudge really reads 'planned', so if undoNote
//      failed (its own message already shown) nothing more happens.
// Returns { placementId, deleted, error }. Never throws, shows nothing.
export async function exploreUndoNote(day, userId, shown, lastNote) {
  const t = shown || lastNote || null;
  const placementId = t?.placementId || null;
  const out = { placementId, deleted: [], error: null };
  try {
    if (shown) await day.undoNote();
    else if (placementId) await day.setStatus({ id: placementId }, 'planned');
    if (placementId) {
      const r = await removeUntouchedQuickNote(userId, placementId);
      out.deleted = r.deleted;
      out.error = r.error;
    }
  } catch (e) {
    out.error = e;
  }
  return out;
}

// After the placement is back to planned: deletes its untouched QN(s).
// Returns { deleted: [ids], kept: [ids], error }. Never throws, never
// shows anything; a failure just keeps the QN.
export async function removeUntouchedQuickNote(userId, placementId) {
  const result = { deleted: [], kept: [], error: null };
  if (!userId || !placementId) return result;
  try {
    // Only once the un-tick really stands (setStatus rolls back on error).
    const { data: placement, error: placementError } = await supabase
      .from('rnr_placements')
      .select('id, status')
      .eq('id', placementId)
      .maybeSingle();
    if (placementError || !placement || placement.status !== 'planned') {
      result.error = placementError || null;
      return result;
    }
    const { data: rows, error } = await supabase
      .from('tickle_entries')
      .select(QN_CHECK_COLUMNS)
      .eq('rnr_placement_id', placementId)
      .eq('user_id', userId);
    if (error) {
      result.error = error;
      return result;
    }
    for (const entry of rows || []) {
      const links = {
        photo: await hasLocalPhoto(userId, entry.id),
        pinned: await hasRow('pinned_entries', 'entry_id', entry.id, userId),
        keptByQuest: await hasRow('quick_quests', 'kept_entry_id', entry.id, userId),
      };
      if (!shouldDeleteUntickedNote(entry, { placementId, userId, links })) {
        result.kept.push(entry.id);
        continue;
      }
      // The toast Undo's delete (lib/useRnrDay.js undoNote).
      const { error: deleteError } = await supabase.from('tickle_entries').delete().eq('id', entry.id);
      if (deleteError) {
        result.error = deleteError;
        result.kept.push(entry.id);
        continue;
      }
      forgetQuickTickle(entry.id);
      result.deleted.push(entry.id);
    }
  } catch (e) {
    result.error = e;
  }
  return result;
}
