// components/InviteThanksNotice.js
//
// A warm one-time note on Home (both modes) when a friend who joined
// through your invite has qualified and earned you a month of full use
// (lib/invites.js, migration 0091). Closing it stores how many you've
// seen on this phone (AsyncStorage, per user). Only looks anything up
// once full_use_until is set (a reward always sets it).

import { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { C } from '../lib/theme';
import { fetchInviteRewards } from '../lib/invites';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, MC } from '../lib/exploreTheme';

const storeKey = (userId) => `invite_thanks_seen_v1_${userId}`;

// Pure: the words for the newest unseen rewards, or null.
export function thanksText(rewards, seenCount) {
  const fresh = rewards.length - (seenCount || 0);
  if (fresh <= 0) return null;
  if (fresh === 1) {
    return `${rewards[0].username} joined DayTickles through your invite: one more month of full use, on us.`;
  }
  return `${fresh} friends joined DayTickles through your invites: ${fresh} more months of full use, on us.`;
}

export default function InviteThanksNotice({ profile, style }) {
  const userId = profile?.id;
  const watching = !!userId && !!profile?.full_use_until;
  const [state, setState] = useState(null); // { rewards, seen }

  useFocusEffect(
    useCallback(() => {
      if (!watching) return undefined;
      let live = true;
      Promise.all([fetchInviteRewards(userId), AsyncStorage.getItem(storeKey(userId))])
        .then(([rewards, seen]) => {
          if (live) setState({ rewards, seen: Number(seen) || 0 });
        })
        .catch(() => {});
      return () => { live = false; };
    }, [watching, userId])
  );

  const text = state ? thanksText(state.rewards, state.seen) : null;
  if (!watching || !text) return null;

  function close() {
    const count = state.rewards.length;
    setState((prev) => ({ ...prev, seen: count }));
    AsyncStorage.setItem(storeKey(userId), String(count)).catch(() => {});
  }

  return (
    <View style={[styles.card, style]}>
      <Text style={styles.text}>{text}</Text>
      <TouchableOpacity
        onPress={close}
        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
        accessibilityRole="button"
        accessibilityLabel="Close this note"
        style={styles.close}
      >
        <Ionicons name="close" size={16} color={MC.sparkleText} />
      </TouchableOpacity>
    </View>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'flex-start',
    backgroundColor: C.sparkleBg, borderRadius: 14,
    paddingVertical: 12, paddingLeft: 16, paddingRight: 12, marginBottom: 12,
  },
  text: { flex: 1, fontSize: 14, lineHeight: 20, color: C.sparkleText },
  close: { marginLeft: 10, paddingTop: 2 },
}));
