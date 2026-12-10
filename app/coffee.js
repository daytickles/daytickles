// app/coffee.js
//
// "Buy a coffee" (payments_subscriptions_spec_v3.md). Opened from the
// coffee taster's "One coffee sets you free." (components/TasterLine.js)
// and its used-up note (lib/libraryTaster.js).
//
// Billing isn't built yet (spec v3, Phase 0), so for now this page says
// what a coffee will be and that it's coming soon, plus the free ways
// that work today. Like the taster, it's only reached in the dev build.
// When billing ships, the options become the real purchase buttons.

import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WallpaperBackground from '../components/WallpaperBackground';
import { modeStyles, MC } from '../lib/exploreTheme';
import { MAIN_BUTTON_HEIGHT, MAIN_BUTTON_RADIUS, MAIN_BUTTON_FONT_SIZE, BUTTON_PADDING_X } from '../lib/buttonSize';

const DUSK = '#425762';
const CREAM = '#FFF8EC';
const CARD = '#FFFDF7';

// The coffee options (spec v3, section 3). Prices are still open.
export const COFFEE_OPTIONS = [
  { key: 'monthly', name: 'Monthly coffee', line: 'Set and forget, the best value.' },
  { key: 'one', name: 'One coffee', line: '30 days, no commitment. Top up when you like.' },
  { key: 'year', name: 'A year of coffee', line: 'Pay once for the year.' },
];

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function CoffeeScreen() {
  const insets = useSafeAreaInsets();
  return (
    <WallpaperBackground>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}>
        <TouchableOpacity
          style={styles.closeButton}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={26} color={MC.rustDark} />
        </TouchableOpacity>

        <Text style={styles.title} accessibilityRole="header">Buy a coffee ☕</Text>
        <Text style={styles.lead}>
          DayTickles is made by one person. One coffee sets you free: every idea from our lists, no weekly limits, and the whole app fully open for as long as your coffee lasts.
        </Text>

        {COFFEE_OPTIONS.map((o) => (
          <View key={o.key} style={styles.option}>
            <Text style={styles.optionName}>{o.name}</Text>
            <Text style={styles.optionLine}>{o.line}</Text>
          </View>
        ))}

        <View style={styles.soonBox}>
          <Text style={styles.soonTitle}>Coming soon</Text>
          <Text style={styles.soonText}>
            Coffee isn&apos;t on sale yet. Until then, your own ideas are always free, and a friend who joins through your invite link gets you another month of full use (Settings &gt; Account).
          </Text>
        </View>

        <TouchableOpacity style={styles.primaryButton} onPress={close} accessibilityRole="button">
          <Text style={styles.primaryButtonText}>Back</Text>
        </TouchableOpacity>
      </ScrollView>
    </WallpaperBackground>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  content: { paddingHorizontal: 20 },
  closeButton: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    marginLeft: -10, marginBottom: 4,
  },
  title: { fontSize: 24, fontWeight: '700', color: C.rustDark, marginBottom: 8 },
  lead: { fontSize: 15, lineHeight: 21, color: C.subtext, marginTop: 4, marginBottom: 16 },
  option: {
    backgroundColor: CARD, borderRadius: 12, borderWidth: 1, borderColor: C.border,
    paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10,
  },
  optionName: { fontSize: 16, fontWeight: '700', color: C.text },
  optionLine: { fontSize: 14, lineHeight: 19, color: C.subtext, marginTop: 2 },
  soonBox: { marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: 'rgba(66,87,98,0.08)' },
  soonTitle: { fontSize: 15, fontWeight: '700', color: DUSK, marginBottom: 4 },
  soonText: { fontSize: 14, lineHeight: 20, color: C.subtext },
  primaryButton: {
    marginTop: 20, minHeight: MAIN_BUTTON_HEIGHT, borderRadius: MAIN_BUTTON_RADIUS, backgroundColor: DUSK,
    paddingHorizontal: BUTTON_PADDING_X, alignItems: 'center', justifyContent: 'center',
  },
  primaryButtonText: { fontSize: MAIN_BUTTON_FONT_SIZE, fontWeight: '600', color: CREAM, textAlign: 'center' },
}));
