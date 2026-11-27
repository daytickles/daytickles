// lib/exploreStashPhotos.js
//
// TEMPORARY (closed testing) -- the photos on Explore's Tickle Stash
// (components/ExploreStash.js). On this phone only: the link from a Tickle
// to its photo lives in the Tickle Pics database (lib/pinBoardDb.js) and
// the file in the app's own folder. Nothing here uses the network, the
// uploaded copy or media_url.
//
// resolveStashPhotos: one getPhotosForEntries for the loaded Tickles, then
// a File(...).exists check per photo; a missing file means no photo.
// resolvePolaroidPhotos: the same for Polaroid rows, by the share's event
// id (getPhotosForShareEvents; the link is kept by sharePhoto in
// lib/sharing.js, so shares made before it have none and show no photo).
// Thumbnails: a small JPEG (THUMB_WIDTH px wide) per photo, made once with
// expo-image-manipulator and kept in the app's cache folder
// (explore-stash-thumbs-<userId>), the same idea as lib/polaroidsSent.js
// but its own folder and names. fillThumbs makes the missing ones one at a
// time, in the order given (newest row first), and stops when cancelled.

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';
import { initPinBoardDb, getPhotosForEntries, getPhotosForShareEvents } from './pinBoardDb';

export const THUMB_WIDTH = 280;
const THUMB_JPEG_QUALITY = 0.8;

function thumbDir(userId) {
  const dir = new Directory(Paths.cache, `explore-stash-thumbs-${userId}`);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

// A short, stable tag for a file path, so a relinked photo (a new
// file_path) gets a new thumbnail.
export function pathTag(p) {
  let h = 0;
  for (let i = 0; i < p.length; i++) h = (h * 31 + p.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function thumbFile(userId, photoId, filePath) {
  return new File(thumbDir(userId), `${photoId}-${pathTag(filePath)}.jpg`);
}

// The cached thumbnail's uri, or null when it hasn't been made yet.
export function cachedThumb(userId, photoId, filePath) {
  try {
    const f = thumbFile(userId, photoId, filePath);
    return f.exists ? f.uri : null;
  } catch {
    return null;
  }
}

// Makes (or finds) the thumbnail; returns its uri. Throws on failure.
export async function makeThumb(userId, photoId, filePath) {
  const dest = thumbFile(userId, photoId, filePath);
  if (dest.exists) return dest.uri;
  const context = ImageManipulator.manipulate(filePath);
  context.resize({ width: THUMB_WIDTH });
  const rendered = await context.renderAsync();
  const result = await rendered.saveAsync({ compress: THUMB_JPEG_QUALITY, format: SaveFormat.JPEG });
  const made = new File(result.uri);
  try {
    made.copy(dest);
  } catch (err) {
    if (dest.exists) return dest.uri;
    throw err;
  }
  try {
    made.delete();
  } catch {
    // the manipulator's own temp file; the OS clears the cache anyway
  }
  return dest.uri;
}

// Map<entryId, { photoId, filePath, thumbUri }> for the entries whose
// linked photo file is on this phone. Never throws: any failure -> no photos.
export async function resolveStashPhotos(userId, entryIds) {
  const map = new Map();
  if (!userId || !entryIds || entryIds.length === 0) return map;
  let rows;
  try {
    await initPinBoardDb(userId);
    rows = await getPhotosForEntries(userId, entryIds);
  } catch {
    return map;
  }
  for (const id of entryIds) {
    const row = rows && rows.get(id);
    if (!row || !row.file_path) continue;
    let exists = false;
    try {
      exists = new File(row.file_path).exists;
    } catch {
      exists = false;
    }
    if (!exists) continue;
    map.set(id, { photoId: row.id, filePath: row.file_path, thumbUri: cachedThumb(userId, row.id, row.file_path) });
  }
  return map;
}

// Map<eventId, { photoId, filePath, thumbUri }> for the Polaroid
// event ids whose sent photo file is on this phone (same shape, thumbnails
// and cache as resolveStashPhotos). Never throws: any failure -> no photos.
export async function resolvePolaroidPhotos(userId, eventIds) {
  const map = new Map();
  if (!userId || !eventIds || eventIds.length === 0) return map;
  let rows;
  try {
    await initPinBoardDb(userId);
    rows = await getPhotosForShareEvents(userId, eventIds);
  } catch {
    return map;
  }
  for (const id of eventIds) {
    const row = rows && rows.get(id);
    if (!row || !row.file_path) continue;
    let exists = false;
    try {
      exists = new File(row.file_path).exists;
    } catch {
      exists = false;
    }
    if (!exists) continue;
    map.set(id, { photoId: row.id, filePath: row.file_path, thumbUri: cachedThumb(userId, row.id, row.file_path) });
  }
  return map;
}

// One thumbnail at a time across every queue: a refresh that starts a new
// queue while one is being made waits for it.
let serial = Promise.resolve();
function oneAtATime(fn) {
  const run = serial.then(fn);
  serial = run.catch(() => {});
  return run;
}

// Makes the missing thumbnails ONE AT A TIME in `order` (entry ids, newest
// row first). onThumb(entryId, uri) for each one made. A failure leaves that
// row without a thumbnail and moves on. Stops as soon as cancelled() is true.
export async function fillThumbs({ userId, order, photos, onThumb, cancelled, make = makeThumb }) {
  for (const id of order) {
    if (cancelled()) return;
    const p = photos.get(id);
    if (!p || p.thumbUri) continue;
    let uri = null;
    try {
      uri = await oneAtATime(() => make(userId, p.photoId, p.filePath));
    } catch {
      uri = null;
    }
    if (cancelled()) return;
    if (uri) onThumb(id, uri);
  }
}
