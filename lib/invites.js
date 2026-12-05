// lib/invites.js
//
// Polaroid invites (full_use_and_invites_spec.md, slice 4; server side in
// supabase/migrations/0091). Your invite code is profiles.referral_code.
//
//   inviteLink(code)        https://daytickles.app/join?c=CODE
//   inviteLinkFor(profile)  the link, or null (no code, or the user has
//                           switched it off in Settings)
//   readInstallInviteCode() the code from the Play Store install link
//   redeemInviteCode(code)  a new account names who invited it
//   recordActiveDayIfNeeded(profile)  counts today towards the friend's
//                           10 of 14 days (only while that matters)
//   fetchInviteRewards(id)  friends who joined through your invites

import { Platform } from 'react-native';
import { supabase } from './supabase';
import { localDateString } from './week';

export const INVITE_BASE = 'https://daytickles.app/join?c=';
export const INVITE_DAYS_NEEDED = 10;
export const INVITE_WINDOW_DAYS = 14;
export const INVITE_REDEEM_DAYS = 7;

// The plain explanation, used in Settings and the sign-up field.
export const INVITE_EXPLAINER =
  `When a friend joins through your link and uses DayTickles on ${INVITE_DAYS_NEEDED} of their first ` +
  `${INVITE_WINDOW_DAYS} days, you get one more month of full use, and they get an extra month too.`;

const CODE_RE = /^[A-Z0-9]{6,16}$/;

export function cleanInviteCode(text) {
  const code = String(text || '').trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

export function inviteLink(code) {
  const clean = cleanInviteCode(code);
  return clean ? `${INVITE_BASE}${clean}` : null;
}

export function inviteLinkFor(profile) {
  if (!profile || profile.invite_link_on === false) return null;
  return inviteLink(profile.referral_code);
}

// The Play Store passes the join page's referrer ("c=CODE") to the app
// on its first run. Anything else (organic installs give
// "utm_source=google-play&utm_medium=organic") reads as null.
export function inviteCodeFromReferrer(referrer) {
  const m = /(?:^|[&?])c=([A-Za-z0-9]{6,16})(?:&|$)/.exec(String(referrer || ''));
  return m ? m[1].toUpperCase() : null;
}

export async function readInstallInviteCode() {
  if (Platform.OS !== 'android') return null;
  try {
    const Application = require('expo-application');
    const referrer = await Application.getInstallReferrerAsync();
    return inviteCodeFromReferrer(referrer);
  } catch {
    return null;
  }
}

// { redeemed: true } or { redeemed: false, reason } (see 0091).
export async function redeemInviteCode(code) {
  const clean = cleanInviteCode(code);
  if (!clean) return { redeemed: false, reason: 'invalid_code' };
  const { data, error } = await supabase.rpc('redeem_invite_code', { p_code: clean });
  if (error) throw error;
  return data || { redeemed: false, reason: 'error' };
}

export function redeemProblem(reason) {
  if (reason === 'invalid_code') return "That invite code wasn't found.";
  if (reason === 'self_referral') return "That's your own invite code.";
  if (reason === 'already_redeemed') return 'An invite code is already on this account.';
  if (reason === 'too_late') return `Invite codes can only be added in the first ${INVITE_REDEEM_DAYS} days.`;
  return 'Something went wrong adding it.';
}

// Only an invited account that hasn't qualified yet, and only inside its
// first two weeks, needs its days counted. Once per day per app run.
let recordedFor = null;
export function activeDayNeeded(profile, now = new Date()) {
  if (!profile?.invited_by || profile.invite_qualified_at) return false;
  const start = new Date(profile.trial_started_at || profile.created_at).getTime();
  if (!Number.isFinite(start)) return false;
  return now.getTime() - start <= (INVITE_WINDOW_DAYS + 1) * 24 * 60 * 60 * 1000;
}

// Returns true when this call qualified the friend (so the caller can
// reload the profile); best-effort, never throws.
export async function recordActiveDayIfNeeded(profile) {
  if (!activeDayNeeded(profile)) return false;
  const day = localDateString(0);
  const key = `${profile.id}:${day}`;
  if (recordedFor === key) return false;
  recordedFor = key;
  try {
    const { data, error } = await supabase.rpc('record_active_day', { p_day: day });
    if (error) throw error;
    return !!data?.qualified;
  } catch (err) {
    recordedFor = null;
    console.warn('recordActiveDay failed', err);
    return false;
  }
}

// [{ friendId, username, rewardedAt }], newest first.
export async function fetchInviteRewards(userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('invite_rewards')
    .select('friend_id, rewarded_at, profiles!invite_rewards_friend_id_fkey(username)')
    .eq('inviter_id', userId)
    .order('rewarded_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((r) => ({
    friendId: r.friend_id,
    username: r.profiles?.username || 'A friend',
    rewardedAt: r.rewarded_at,
  }));
}

// The short line sent beside a shared Polaroid (lib/sharing.js).
export function inviteShareText(link) {
  return `Made with DayTickles. Join me: ${link}`;
}

// The text for the "Share your invite link" button.
export function inviteMessage(link) {
  return `I've been using DayTickles to notice the good bits of my day. Join me: ${link}`;
}
