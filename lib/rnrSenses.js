// lib/rnrSenses.js
//
// R&R "Tickle your senses" (2026-12-13): "Later" on a sense idea, from the
// Home card (components/HomeSensesCard.js) or the full page
// (app/senses.js). R&R has no Quests, so the idea becomes one of today's
// Nudges in the part of the day the person picks: an ordinary own tile
// (rnr_tiles) with the idea's words, placed on today. A tile with the
// same words that is already the person's (not archived) is used again,
// so "Later" on the same idea twice doesn't make two tiles.
//
// The coffee taster (lib/libraryTaster.js) is checked by the callers for
// built-in ideas; own ideas are always free. No weekly Nudge allowance:
// the idea comes from Sense, not from Make a new tile.
//
// Never throws. Returns { ok: true, placement } or { ok: false, error }.

import { createTile, addPlacement, fetchMyTiles, RNR_TILE_MAX_LENGTH, RNR_SLOTS } from './rnrs';
import { localDateString } from './week';

export function senseNudgeLabel(text) {
  return (text || '').trim().replace(/\s+/g, ' ').slice(0, RNR_TILE_MAX_LENGTH);
}

export async function addSenseNudge(userId, idea, slot, { planDate = localDateString(0) } = {}) {
  try {
    const label = senseNudgeLabel(idea?.text);
    if (!userId || !label || !RNR_SLOTS.includes(slot)) return { ok: false, error: 'bad input' };
    const { data: tiles } = await fetchMyTiles(userId);
    let tile = (tiles || []).find((t) => senseNudgeLabel(t.label) === label) || null;
    if (!tile) {
      const created = await createTile(userId, label);
      if (created.error || !created.data) return { ok: false, error: created.error || 'no tile' };
      tile = created.data;
    }
    const placed = await addPlacement(userId, { planDate, slot, tileId: tile.id });
    if (placed.error || !placed.data) return { ok: false, error: placed.error || 'no placement' };
    return { ok: true, placement: placed.data };
  } catch (error) {
    return { ok: false, error };
  }
}
