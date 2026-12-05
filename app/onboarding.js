import { useEffect, useState } from 'react';
import {
  TextInput, Text, StyleSheet,
  KeyboardAvoidingView, ScrollView, Platform, TouchableOpacity,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { C } from '../lib/theme';
import Button from '../components/Button';
import WallpaperBackground from '../components/WallpaperBackground';
import { localDateString } from '../lib/week';
import { showAlert } from '../lib/themedAlert';
import { readInstallInviteCode, redeemInviteCode, redeemProblem, INVITE_REDEEM_DAYS } from '../lib/invites';

// Short and human, not trying to defeat collisions on its own -- the
// self-correcting fallback (tapping the suggestion re-runs handleSave,
// which re-triggers this same path if IT also collides) is what
// actually handles a repeat, not a wider suffix range here. No
// separator, matching how someone would naturally type it themselves.
function suggestUsername(base) {
  const suffix = Math.floor(10 + Math.random() * 90);
  return `${base}${suffix}`;
}

export default function Onboarding() {
  const { session, refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [status, setStatus] = useState('');
  const [usernameSuggestion, setUsernameSuggestion] = useState('');
  const [saving, setSaving] = useState(false);
  // Invite code (lib/invites.js): filled in from the Play Store install
  // link when the friend came through daytickles.app/join.
  const [inviteCode, setInviteCode] = useState('');
  useEffect(() => {
    let live = true;
    readInstallInviteCode().then((code) => {
      if (live && code) setInviteCode((prev) => prev || code);
    });
    return () => { live = false; };
  }, []);

  async function handleSave() {
    if (!username.trim()) {
      setStatus('Please enter a username.');
      return;
    }
    setSaving(true);
    setStatus('');
    setUsernameSuggestion('');

    const trimmedUsername = username.trim();
    const { error } = await supabase
      .from('profiles')
      .update({
        username: trimmedUsername,
        onboarded: true,
        // Overrides the profiles table's own `default current_date`
        // (server/UTC) with this device's actual local calendar date --
        // handle_new_user() has no way to know the signer-upper's
        // timezone at insert time, so this is the first real chance to
        // correct it. One-time, same as entry_date being set client-side
        // rather than relying on any DB default -- see lib/sharing.js's
        // currentPeriod().
        share_period_start: localDateString(),
      })
      .eq('id', session.user.id);

    if (error) {
      setSaving(false);
      // 23505 = unique_violation -- the only unique column this update
      // ever writes is username (onboarded isn't unique), so this can
      // only mean the username's taken, not some other constraint.
      if (error.code === '23505') {
        setStatus('That username is already taken.');
        setUsernameSuggestion(suggestUsername(trimmedUsername));
      } else {
        console.warn('onboarding: profile save failed', error);
        setStatus("Couldn't save that — please try again.");
      }
      return;
    }

    // Optional, and never blocks sign-up: a wrong code just means no
    // invite is counted. The themed alert shows over Home.
    if (inviteCode.trim()) {
      let problem = null;
      try {
        const result = await redeemInviteCode(inviteCode);
        if (!result?.redeemed) problem = redeemProblem(result?.reason);
      } catch {
        problem = redeemProblem('error');
      }
      if (problem) showAlert('Invite code not added', `${problem} Your account is set up as normal.`);
    }

    setSaving(false);
    await refreshProfile();
    router.replace('/home');
  }

  return (
    <WallpaperBackground>
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Welcome! Let's set you up.</Text>

      <TextInput
        style={styles.input}
        placeholder="Choose a username"
        placeholderTextColor={C.faint}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
      />

      {!!usernameSuggestion && (
        <TouchableOpacity
          onPress={() => {
            setUsername(usernameSuggestion);
            setUsernameSuggestion('');
            setStatus('');
          }}
        >
          <Text style={styles.suggestion}>Try "{usernameSuggestion}" instead?</Text>
        </TouchableOpacity>
      )}

      <TextInput
        style={styles.input}
        placeholder="Invited by a friend? Their code (optional)"
        placeholderTextColor={C.faint}
        value={inviteCode}
        onChangeText={setInviteCode}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={16}
        accessibilityLabel={`Invite code from a friend, optional. It can be added in your first ${INVITE_REDEEM_DAYS} days.`}
      />

      <Button
        size="main"
        title={saving ? 'Saving...' : 'Continue'}
        onPress={handleSave}
        disabled={saving}
        variant="primary"
      />
      <Text style={styles.status}>{status}</Text>
    </ScrollView>
    </KeyboardAvoidingView>
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 20, fontWeight: 'bold', marginBottom: 24, textAlign: 'center', color: C.rustDark },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 12,
    marginBottom: 20,
    fontSize: 16,
    backgroundColor: C.card,
    color: C.text,
  },
  status: { marginTop: 12, color: C.subtext, textAlign: 'center' },
  suggestion: { marginTop: -12, marginBottom: 16, color: C.rust, fontSize: 14, fontWeight: '600' },
});