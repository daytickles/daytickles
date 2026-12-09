// components/FullUseNotice.js
//
// One quiet heads-up on Home (both modes) in the last two weeks of a
// free account's full use (lib/freemiumCaps.js planStatus), so the
// gentle limits are never a surprise. Shown once: closing it stores a
// flag on this phone (AsyncStorage, per user). No countdown, no red.

import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { C } from '../lib/theme';
import { planStatus, planDateText, NEVER_LIMITED_LINE } from '../lib/freemiumCaps';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, MC } from '../lib/exploreTheme';

export const NOTICE_DAYS = 14;
const storeKey = (userId) => `full_use_notice_v1_${userId}`;

// Pure: should the notice show for this status (ignoring "closed")?
export function noticeDue(status) {
  return status?.kind === 'full' && status.daysLeft != null && status.daysLeft <= NOTICE_DAYS;
}

export default function FullUseNotice({ profile, style }) {
  const userId = profile?.id;
  const status = profile ? planStatus(profile) : null;
  const due = noticeDue(status);
  // null = not read yet (show nothing until we know).
  const [closed, setClosed] = useState(null);

  useEffect(() => {
    if (!userId || !due) return undefined;
    let live = true;
    AsyncStorage.getItem(storeKey(userId))
      .then((v) => { if (live) setClosed(v === '1'); })
      .catch(() => { if (live) setClosed(false); });
    return () => { live = false; };
  }, [userId, due]);

  if (!due || closed !== false) return null;

  function close() {
    setClosed(true);
    AsyncStorage.setItem(storeKey(userId), '1').catch(() => {});
  }

  return (
    <View style={[styles.card, style]}>
      <Text style={styles.text}>
        Your full use of DayTickles runs until {planDateText(status.endsAt)}. After that, a few things you
        add or give each week get gentle limits. {NEVER_LIMITED_LINE}
      </Text>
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
