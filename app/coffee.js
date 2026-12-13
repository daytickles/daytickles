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
//
// 2026-12-11 (spec v3 section 3): one "One coffee", $3.49 either way,
// with a "Keep the coffee flow every month" switch (off by default). Here the
// switch only changes the words, so they can be checked.
//
// Early supporter (spec v3 section 5, option B shown; A or B and the
// price are still open): switching One coffee on in the first months
// after launch keeps the lower price for as long as it stays on.

import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WallpaperBackground from '../components/WallpaperBackground';
import { modeStyles, MC } from '../lib/exploreTheme';
import { C as RR } from '../lib/theme';
import { MAIN_BUTTON_HEIGHT, MAIN_BUTTON_RADIUS, MAIN_BUTTON_FONT_SIZE, BUTTON_PADDING_X } from '../lib/buttonSize';

const DUSK = '#425762';
const CREAM = '#FFF8EC';
const CARD = '#FFFDF7';

// One coffee (spec v3, section 3, agreed): one price either way.
export const ONE_COFFEE_PRICE = '$3.49';
export const ONE_COFFEE_PER_DAY = 'about 12 cents a day';
export const EARLY_SUPPORTER_PER_DAY = 'about 8 cents a day';
// Early-supporter price with the switch on (spec v3 section 5, open).
export const EARLY_SUPPORTER_PRICE = '$2.49';
// The words under One coffee, by the switch.
export function oneCoffeeTerms(keepComing) {
  return keepComing
    ? `${EARLY_SUPPORTER_PRICE} every month (early-supporter price) until you switch it off. Cancel any time in Google Play.`
    : 'One coffee = 30 days of everything, no commitment. Top up when you like.';
}
// The per-day line under the terms, by the switch ($3.49 or $2.49 over 30 days).
export function perDayLine(keepComing) {
  return `That's ${keepComing ? EARLY_SUPPORTER_PER_DAY : ONE_COFFEE_PER_DAY}.`;
}
// The other options; their prices are still open in the spec.
export const MORE_COFFEE = [
  { key: 'bigger', name: 'Cake or Lunch', line: 'The same 30 days, with a bigger thank-you.' },
  { key: 'year', name: 'A year of coffee', line: 'Pay once for the year.' },
];

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function CoffeeScreen() {
  const insets = useSafeAreaInsets();
  // Off by default (a subscription is never pre-switched on).
  const [keepComing, setKeepComing] = useState(false);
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
          Keeping DayTickles ticking takes servers, photo storage and app store fees, all with ongoing costs. Buying a coffee helps keep the lights on, and support the ongoing development of DayTickles.{'\n'}<Text style={styles.leadBold}>...your coffee vibes are strong...</Text>
        </Text>

        <View style={[styles.option, styles.mainOption]}>
          <View style={styles.priceRow}>
            <Text style={styles.mainName}>One coffee</Text>
            <Text style={styles.price}>{ONE_COFFEE_PRICE}</Text>
          </View>
          <Text style={styles.optionLine}>{oneCoffeeTerms(keepComing)}</Text>
          <Text style={styles.perDay}>{perDayLine(keepComing)}</Text>
          <TouchableOpacity
            style={styles.switchRow}
            onPress={() => setKeepComing((v) => !v)}
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Keep the coffee flow every month"
            accessibilityState={{ checked: keepComing }}
          >
            <Text style={styles.switchLabel}>Keep the coffee flow every month</Text>
            <View accessible={false} importantForAccessibility="no-hide-descendants">
              <Switch
                value={keepComing}
                onValueChange={setKeepComing}
                trackColor={{ false: '#D9D2C7', true: DUSK }}
                thumbColor={CARD}
              />
            </View>
          </TouchableOpacity>
          <View style={styles.earlyBox}>
            <Text style={styles.earlyTitle}>Early supporter</Text>
            <Text style={styles.earlyText}>
              Switch it on now and your coffee price drops to {EARLY_SUPPORTER_PRICE} a month instead of {ONE_COFFEE_PRICE}, for as long as it stays on.
            </Text>
          </View>
        </View>

        {MORE_COFFEE.map((o) => (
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
  leadBold: { fontWeight: '700' },
  option: {
    backgroundColor: CARD, borderRadius: 12, borderWidth: 1, borderColor: C.border,
    paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10,
  },
  optionName: { fontSize: 16, fontWeight: '700', color: C.text },
  mainOption: { borderColor: DUSK, borderWidth: 1.5, paddingVertical: 14 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  mainName: { fontSize: 18, fontWeight: '700', color: C.text },
  price: { fontSize: 20, fontWeight: '700', color: DUSK },
  perDay: { fontSize: 13, color: C.subtext, marginTop: 2 },
  switchRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 44, marginTop: 8,
  },
  switchLabel: { fontSize: 15, fontWeight: '600', color: C.text, flex: 1, paddingRight: 8 },
  earlyBox: {
    marginTop: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12,
    borderWidth: 1.5, borderColor: RR.teal, backgroundColor: CARD,
  },
  earlyTitle: { fontSize: 14, fontWeight: '700', color: DUSK, marginBottom: 2 },
  earlyText: { fontSize: 14, lineHeight: 19, color: C.subtext },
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
