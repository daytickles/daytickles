// lib/modeChoice.js
//
// TEMPORARY (closed testing) -- mockup M1, the first-launch mode choice
// (app/mode-choice.js). Testers only: app/index.js sends a tester with no
// stored choice to the screen once, and Settings has a tester-only line to
// show it again. Both choices lead to the same Home for now; nothing else
// reads the stored value yet.
//
// Who is a tester is decided on the server (public.testers, migration
// 0070). Its RLS policy "testers read own row" lets a signed-in user read
// only their own row, so a row back means "tester". No row, any error, or
// no answer within TESTER_CHECK_TIMEOUT_MS all count as "not a tester"
// (fail closed).
//
// The choice lives in AsyncStorage, on this phone only, keyed by user id
// like lib/quickQuests.js. Every read and write is best-effort and never
// throws.

import { setUiMode } from './uiMode';
import { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { supabase } from './supabase';

export const MODE_CHOICES = ['reflect', 'explore'];

// How long the tester check may take before it counts as "not a tester".
export const TESTER_CHECK_TIMEOUT_MS = 3000;

const KEY_PREFIX = 'app_mode_choice_v1_';

// Resolves with whatever `promise` resolves to, or with `fallback` if it
// takes longer than `ms` or rejects. Never rejects.
export function withTimeout(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

// Session cache of real answers only: userId -> true (row) / false (no
// row, no error). Errors and timeouts are never cached, so the next call
// asks again.
const testerCache = new Map();

// Users who have pressed Continue on the mode choice in this app session.
// Home never sends them back, even if saving the choice failed.
const handledThisSession = new Set();

// true only when the signed-in user's own public.testers row comes back.
export async function isTester(userId) {
  if (!userId) return false;
  if (testerCache.has(userId)) return testerCache.get(userId);
  const check = (async () => {
    const { data, error } = await supabase
      .from('testers')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return false;
    const tester = !!data;
    testerCache.set(userId, tester);
    return tester;
  })();
  return withTimeout(check, TESTER_CHECK_TIMEOUT_MS, false);
}

export function markModeChoiceHandled(userId) {
  if (userId) handledThisSession.add(userId);
}

export function isModeChoiceHandled(userId) {
  return !!userId && handledThisSession.has(userId);
}

// true when this user should be sent to the mode choice now: not handled
// this session, no stored choice on this phone (a cheap local read, no
// network), and a tester. Never rejects; any failure is false (no
// redirect).
export async function needsModeChoice(userId) {
  try {
    if (!userId || isModeChoiceHandled(userId)) return false;
    if (await getModeChoice(userId)) return false;
    return await isTester(userId);
  } catch {
    return false;
  }
}

// 'reflect' | 'explore', or null when nothing (valid) is stored.
export async function getModeChoice(userId) {
  if (!userId) return null;
  try {
    const value = await AsyncStorage.getItem(KEY_PREFIX + userId);
    return MODE_CHOICES.includes(value) ? value : null;
  } catch {
    return null;
  }
}

// Returns true when saved, false otherwise.
export async function setModeChoice(userId, value) {
  if (!userId || !MODE_CHOICES.includes(value)) return false;
  try {
    await AsyncStorage.setItem(KEY_PREFIX + userId, value);
    return true;
  } catch {
    return false;
  }
}

export async function clearModeChoice(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.removeItem(KEY_PREFIX + userId);
  } catch {
    // best-effort
  }
}

// ---------------------------------------------------------------------
// TEMPORARY (closed testing) -- Explore Home, slice 1.
// ---------------------------------------------------------------------

// Last answer per user in this app session, so Home doesn't show the
// loader again each time it mounts. Only real answers are kept.
const exploreModeCache = new Map();

// 'explore' only for a tester whose stored choice on this phone is
// 'explore'. 'reflect' otherwise, including any failure (fail closed).
// The cheap local read comes first: a stored 'reflect' or no choice
// never waits for the tester check (no network). Also read by the
// tester Test ideas (components/TestIdeasTab.js) to pick the mode's list.
// Each answer also sets the app's look (lib/uiMode.js), so shared screens
// show E&E's greys instead of R&R's browns.
export async function readExploreMode(userId) {
  const mode = await readExploreModeRaw(userId);
  setUiMode(mode);
  return mode;
}

async function readExploreModeRaw(userId) {
  try {
    if (!userId) return 'reflect';
    if ((await getModeChoice(userId)) !== 'explore') return 'reflect';
    return (await isTester(userId)) ? 'explore' : 'reflect';
  } catch {
    return 'reflect';
  }
}

// Home's mode for this user: 'unknown' until the first answer, then
// 'explore' or 'reflect'. Re-read each time the screen is focused, so a
// new pick (Settings, show the choice again) applies on return to Home.
// Never throws; an answer that arrives after blur or unmount is ignored.
export function useExploreMode(userId) {
  const [mode, setMode] = useState(() => (userId && exploreModeCache.get(userId)) || 'unknown');
  if (mode !== 'unknown') setUiMode(mode);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      readExploreMode(userId).then((next) => {
        if (cancelled) return;
        if (userId) exploreModeCache.set(userId, next);
        setMode(next);
      });
      return () => {
        cancelled = true;
      };
    }, [userId])
  );
  return mode;
}
