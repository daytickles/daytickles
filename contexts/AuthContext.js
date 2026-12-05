import React, { createContext, useContext, useCallback, useEffect, useMemo, useState, useRef } from 'react';
import * as Linking from 'expo-linking';
import { AppState } from 'react-native';
import { recordActiveDayIfNeeded } from '../lib/invites';
import { supabase } from '../lib/supabase';
import { registerPushToken } from '../lib/pushToken';
import { NATURE_ORDER } from '../lib/theme';

const AuthContext = createContext(null);

// Fields actually read anywhere in the app (rendering or routing) — see
// home.js, index.js, login.js, settings.js, lib/sharing.js. Deliberately
// excludes bookkeeping columns like updated_at, which the
// set_profiles_updated_at trigger bumps on every write regardless of
// whether anything the UI cares about changed.
const RENDER_RELEVANT_FIELDS = [
  'accent_theme',
  'home_palette',
  'home_cards',
  'home_guide_seen',
  'username',
  'onboarded',
  'subscription_plan',
  'subscription_expires_at',
  'trial_started_at',
  'week_start_day',
  'is_founding_member',
  'founding_member_number',
  'founding_member_taking_part',
  'founding_member_reminders_enabled',
  'founding_member_failure_message_seen',
  'founding_member_reminder_dismissed_at',
  'referral_code',
  'full_use_until',
  'invited_by',
  'invite_qualified_at',
  'invite_link_on',
  'quick_start_dismissed',
  'awareness_cue_enabled',
  'awareness_cue_type',
  'awareness_cue_frequency_mode',
  'awareness_cue_count',
  'awareness_cue_window_start_minute',
  'awareness_cue_window_end_minute',
  'awareness_cue_sound_confirmed',
  'awareness_cue_batch_valid_until',
  'awareness_cue_batch_source',
  'tokens_enabled',
  'daily_reminder',
  'notify_on_likes',
  'country',
  'rate_prompt_seen',
  // Generated, not hand-enumerated -- dynamic per-nature columns
  // (daily_goal_<nature>, weekly_goal_<nature>) were previously missing
  // from this list entirely, a real bug: loadProfile's profilesEqual
  // check would silently discard a fresh fetch whenever one of these
  // was the only field that changed, defeating Home's own
  // focus-triggered reconciliation effect for exactly the fields that
  // most need it. See project memory: tickle-nature-toggle-bug.
  ...NATURE_ORDER.map((key) => `daily_goal_${key}`),
  ...NATURE_ORDER.map((key) => `weekly_goal_${key}`),
];

function profilesEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return RENDER_RELEVANT_FIELDS.every((key) => a[key] === b[key]);
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const handledRef = useRef(false);

  // Wrapped in useCallback (stable deps -- only ever touches setProfile,
  // a stable setState setter) so refreshProfile below can depend on it
  // without picking up a new identity on every call.
  const loadProfile = useCallback(async (userId) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) {
      console.error('loadProfile error:', error.message);
      setProfile(null);
    } else {
      setProfile((prev) => (profilesEqual(prev, data) ? prev : data));
    }
  }, []);

  async function handleUrl(url) {
    if (!url || handledRef.current) return;
    const hashPart = url.split('#')[1];
    if (!hashPart) return;

    const params = new URLSearchParams(hashPart);
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');

    if (access_token && refresh_token) {
      handledRef.current = true;
      const { error } = await supabase.auth.setSession({ access_token, refresh_token });
      if (error) {
        console.error('setSession error:', error.message);
        handledRef.current = false;
      }
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) {
        await loadProfile(data.session.user.id);
        // Not awaited — permission prompt + token fetch shouldn't hold up
        // clearing the loading state below.
        registerPushToken(data.session.user.id);
      }
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      setSession(newSession);
      if (newSession) {
        handledRef.current = false;
        await loadProfile(newSession.user.id);
        registerPushToken(newSession.user.id);
      } else {
        setProfile(null);
      }
    });

    Linking.getInitialURL().then((url) => {
      if (url) handleUrl(url);
    });

    const linkingSubscription = Linking.addEventListener('url', (event) => {
      handleUrl(event.url);
    });

    return () => {
      listener.subscription.unsubscribe();
      linkingSubscription.remove();
    };
  }, []);

  // Stable identity (only changes if `session` itself changes) -- was
  // previously a plain function, recreated on every AuthProvider
  // re-render (i.e. every single profile update, including its own).
  // Any consumer with this in a useCallback/effect dependency array
  // (e.g. founding-member.js's load()) would get spuriously re-created
  // -- and re-fired, if wired into a useFocusEffect -- on every
  // refresh, not just when session truly changes.
  const refreshProfile = useCallback(async () => {
    if (session) await loadProfile(session.user.id);
  }, [session, loadProfile]);

  // Invites (lib/invites.js, 0091): an invited account counts the days
  // it opens the app until it qualifies -- on load and on each return
  // to the app. A no-op for everyone else.
  const profileRef = useRef(profile);
  profileRef.current = profile;
  useEffect(() => {
    if (!session) return undefined;
    const userId = session.user.id;
    const record = () => {
      recordActiveDayIfNeeded(profileRef.current).then((qualified) => {
        if (qualified) loadProfile(userId);
      });
    };
    record();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') record();
    });
    return () => sub.remove();
  }, [session, profile?.invited_by, profile?.invite_qualified_at, loadProfile]);

  const value = useMemo(
    () => ({ session, profile, setProfile, loading, refreshProfile }),
    [session, profile, setProfile, loading, refreshProfile]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}