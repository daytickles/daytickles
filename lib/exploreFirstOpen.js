// lib/exploreFirstOpen.js
//
// TEMP Explore (testers only, 2026-12-10): the first time E&E's main
// screen opens for a person on this phone it starts on Quests (with the
// Quick start hint); every later open starts on Today's as before.
// AsyncStorage explore_first_open_v1_<userId> = '1' once that first open
// has happened (written at once, so leaving early still counts).
// Best-effort and never throws: a failed read or write means "not the
// first open" (never a loop back to Quests).

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PREFIX = 'explore_first_open_v1_';

// true only the first time for this user on this phone.
export async function takeExploreFirstOpen(userId) {
  if (!userId) return false;
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + userId);
    if (raw === '1') return false;
    await AsyncStorage.setItem(KEY_PREFIX + userId, '1');
    return true;
  } catch {
    return false;
  }
}
