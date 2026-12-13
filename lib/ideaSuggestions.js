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
//
// Quick Quest (2026-12-10): "Suggest a quest" sends a new quest in the
// person's own words, with its kind if they picked one (kind 'quest',
// quest_kind, migration 0094). Not remembered on the phone: each one is
// new words, so several can be sent.
// 2026-12-13: sent from Write your own quest, with Suggest it anonymously to the
// DayTickles team switched on (the separate Suggest a quest step is gone).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { showAlert } from './themedAlert';

export const SUGGESTED_KEY_PREFIX = 'idea_suggested_v1_';
const SENSES = ['see', 'hear', 'smell', 'taste', 'touch'];
// The kinds in lib/quickQuests.js QUEST_KINDS (and migration 0094).
export const QUEST_SUGGEST_KINDS = ['notice', 'explore', 'connect', 'create', 'play'];
export const SUGGEST_TEXT_MAX = 80;

export const suggestionId = (kind, id) => `${kind}:${id}`;

// Pure: the row to insert, or null when it isn't a valid suggestion.
export function suggestionRow({ kind, sense = null, text, questKind = null }) {
  const words = typeof text === 'string' ? text.trim() : '';
  if (!words || words.length > SUGGEST_TEXT_MAX) return null;
  if (kind === 'sense' && SENSES.includes(sense)) return { kind, sense, idea_text: words };
  if (kind === 'nudge') return { kind, sense: null, idea_text: words };
  if (kind === 'quest') {
    const qk = QUEST_SUGGEST_KINDS.includes(questKind) ? questKind : null;
    return { kind, sense: null, quest_kind: qk, idea_text: words };
  }
  return null;
}

// Quick Quest: sends a quest in the person's own words. { ok }.
export async function sendQuestSuggestion(userId, { text, questKind = null }) {
  const row = suggestionRow({ kind: 'quest', text, questKind });
  if (!userId || !row) return { ok: false };
  try {
    const { error } = await supabase.from('idea_suggestions').insert(row);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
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
