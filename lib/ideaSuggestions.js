// lib/ideaSuggestions.js
//
// "Suggest it" (2026-12-10): send one of your own Sense ideas (E&E) or
// Nudge tiles to the DayTickles team, to be considered for the built-in
// lists. Only after the person confirms (confirmAndSuggest). The server
// keeps the words, the kind and the sense, with no user id or name
// (migration 0093); a webhook pushes a note to the team's phone.
//
// Which ideas this person has already suggested is kept on this phone
// only (AsyncStorage idea_suggested_v1_<userId>, { ids: [...] }, ids
// 'sense:<own idea id>' / 'nudge:<tile id>'), so each shows "Suggested"
// and can't be sent twice. Cleared on sign-out with the other Explore
// data (lib/exploreHome.js clearExploreLocal). Never throws.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { showAlert } from './themedAlert';

export const SUGGESTED_KEY_PREFIX = 'idea_suggested_v1_';
const SENSES = ['see', 'hear', 'smell', 'taste', 'touch'];
export const SUGGEST_TEXT_MAX = 80;

export const suggestionId = (kind, id) => `${kind}:${id}`;

// Pure: the row to insert, or null when it isn't a valid suggestion.
export function suggestionRow({ kind, sense = null, text }) {
  const words = typeof text === 'string' ? text.trim() : '';
  if (!words || words.length > SUGGEST_TEXT_MAX) return null;
  if (kind === 'sense' && SENSES.includes(sense)) return { kind, sense, idea_text: words };
  if (kind === 'nudge') return { kind, sense: null, idea_text: words };
  return null;
}

// Set of suggestion ids this person has sent from this phone.
export async function loadSuggested(userId) {
  if (!userId) return new Set();
  try {
    const raw = await AsyncStorage.getItem(SUGGESTED_KEY_PREFIX + userId);
    const ids = raw ? JSON.parse(raw)?.ids : [];
    return new Set(Array.isArray(ids) ? ids.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

async function rememberSuggested(userId, id) {
  const set = await loadSuggested(userId);
  set.add(id);
  try {
    await AsyncStorage.setItem(SUGGESTED_KEY_PREFIX + userId, JSON.stringify({ ids: [...set] }));
  } catch {
    // Best-effort: at worst the button shows again.
  }
  return set;
}

// Sends it. { ok, suggested } where suggested is the updated Set (on ok).
export async function suggestIdea(userId, { kind, sense, text, id }) {
  const row = suggestionRow({ kind, sense, text });
  if (!userId || !row || !id) return { ok: false };
  try {
    const { error } = await supabase.from('idea_suggestions').insert(row);
    if (error) return { ok: false };
  } catch {
    return { ok: false };
  }
  const suggested = await rememberSuggested(userId, suggestionId(kind, id));
  return { ok: true, suggested };
}

// The question, then the send. onDone(suggestedSet) after a send.
export function confirmAndSuggest(userId, idea, onDone) {
  const what = idea.kind === 'sense' ? 'Sense idea' : 'Nudge';
  showAlert(
    `Suggest this ${what}?`,
    `"${String(idea.text).trim()}"\n\nIt goes to the DayTickles team, without your name. If we like it, it may be added to the ideas everyone sees.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send',
        onPress: async () => {
          const res = await suggestIdea(userId, idea);
          if (res.ok) {
            if (onDone) onDone(res.suggested);
            showAlert('Thanks!', 'Your idea is on its way to the DayTickles team.');
          } else {
            showAlert("Couldn't send it", 'Please check your connection and try again.');
          }
        },
      },
    ]
  );
}
