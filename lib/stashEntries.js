// lib/stashEntries.js
//
// The columns the Tickle Stash reads for every entry, moved here
// unchanged from app/(tabs)/feed.js (which imports it from here and keeps
// all its queries as they were), so Explore's Stash
// (components/ExploreStash.js, TEMP) reads exactly the same columns.

import { supabase } from './supabase';

export const ENTRY_SELECT =
  'id, entry_date, text_content, like_count, tickle_nature, goal_id, tale_id, visibility, is_edited, created_at, user_id, entry_kind, local_photo_filename, media_url, quick_note, profiles!tickle_entries_user_id_fkey(username, avatar_emoji, accent_theme, country, founding_member_number)';

// TEMPORARY (closed testing) -- Explore's Stash only. The signed-in user's
// own entries, newest first: the same read as the Stash's Mine tab with
// "All" picked (app/(tabs)/feed.js loadFeed), no paging, no date limit.
// Returns { entries, error }; never throws.
export async function loadOwnEntries(userId) {
  if (!userId) return { entries: [], error: new Error('Not signed in') };
  try {
    const { data, error } = await supabase
      .from('tickle_entries')
      .select(ENTRY_SELECT)
      .order('created_at', { ascending: false })
      .eq('user_id', userId);
    if (error) return { entries: [], error };
    return { entries: data || [], error: null };
  } catch (e) {
    return { entries: [], error: e };
  }
}
