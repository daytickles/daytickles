import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { C, accentFor, darken, textOn, withAlpha } from '../lib/theme';
import { setModeChoice, markModeChoiceHandled } from '../lib/modeChoice';

// TEMPORARY (closed testing) -- mockup M1, the first-launch mode choice.
// Shown once to testers by app/index.js, and again from the tester-only
// line in Settings (lib/modeChoice.js). Both choices lead to the same Home
// for now; the stored value isn't read anywhere else yet.

// 2026-12-18: shown as Pensive (was Reflect & Record) and Proactive (was
// Explore & Experience); the stored values stay 'reflect' / 'explore'.
const MODES = [
  {
    value: 'reflect',
    icon: 'create-outline',
    title: 'Pensive',
    spokenTitle: 'Pensive',
    sub: 'A slower, more reflective pace - Reflect, Record & Share.',
    bullets: [
      'Capture moments that made you smile, paying forward, and things you do for yourself',
      'Record thoughts, feelings and experiences',
      'Add photos and personal observations',
      'Look back on your days',
      'Share Polaroids and give High Fives',
    ],
  },
  {
    value: 'explore',
    icon: 'sparkles-outline',
    title: 'Proactive',
    spokenTitle: 'Proactive',
    sub: 'A more purposeful, action-driven pace - Set, Seek & Achieve.',
    bullets: [
      'Plan your day in your Quest Planner',
      'Set daily nudges, and goals to achieve',
      'Quick sensory experiences',
      'Set & achieve awards',
    ],
  },
];

// "A more reflective, ..." -> "a more reflective, ..." without the full
// stop, for the middle of a spoken label.
function spokenSub(sub) {
  return (sub.charAt(0).toLowerCase() + sub.slice(1)).replace(/\.$/, '');
}

function ModeCard({ mode, selected, primary, onPress }) {
  const label = `${mode.spokenTitle}, ${spokenSub(mode.sub)}${selected ? ', selected' : ''}`;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      accessibilityHint={mode.bullets.join('. ')}
      style={[
        styles.card,
        selected
          ? { borderWidth: 2, borderColor: primary, padding: CARD_PADDING - 1 }
          : { borderWidth: 1, borderColor: C.border, padding: CARD_PADDING },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.iconTile, { backgroundColor: withAlpha(primary, 0.14) }]}>
          <Ionicons name={mode.icon} size={24} color={primary} />
        </View>
        <View style={styles.cardHeading}>
          <Text style={styles.cardTitle}>{mode.title}</Text>
          <Text style={styles.cardSub}>{mode.sub}</Text>
        </View>
        <View style={[styles.radioRing, { borderColor: selected ? primary : C.subtext }]}>
          {selected ? <View style={[styles.radioDot, { backgroundColor: primary }]} /> : null}
        </View>
      </View>
      <View style={styles.bullets}>
        {mode.bullets.map((bullet) => (
          <View key={bullet} style={styles.bulletRow}>
            <Text style={styles.bulletMark}>{'•'}</Text>
            {/* simple: Android's default (highQuality) can measure a line that fits
                as two and leave an empty line under it (seen on an Oppo). */}
            <Text style={styles.bulletText} textBreakStrategy="simple">{bullet}</Text>
          </View>
        ))}
      </View>
    </TouchableOpacity>
  );
}

export default function ModeChoice() {
  const { session, profile } = useAuth();
  const insets = useSafeAreaInsets();
  const primary = darken(accentFor(profile?.accent_theme).card, 0.35);
  const [selected, setSelected] = useState('reflect');
  const [saving, setSaving] = useState(false);

  async function handleContinue() {
    if (saving) return;
    setSaving(true);
    // Best-effort: if saving fails the tester just sees this again on the
    // next start, and Home opens either way.
    await setModeChoice(session?.user?.id, selected);
    // Always, even if saving failed, so Home never sends the tester back
    // here in this app session.
    markModeChoiceHandled(session?.user?.id);
    router.replace('/home');
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 24 }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          How would you like to use DayTickles?
        </Text>
        <Text style={styles.intro}>
          Both keep Made me smile, Paying forward and For me at the centre.
        </Text>

        <View accessibilityRole="radiogroup">
          {MODES.map((mode, i) => (
            <View key={mode.value} style={i > 0 ? styles.cardGap : null}>
              <ModeCard
                mode={mode}
                selected={selected === mode.value}
                primary={primary}
                onPress={() => setSelected(mode.value)}
              />
            </View>
          ))}
        </View>

        <Text style={styles.footnote}>
          Switch any time in Settings. Nothing you've saved is lost.
        </Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleContinue}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Continue"
          accessibilityState={{ disabled: saving }}
          style={[styles.continueButton, { backgroundColor: primary }]}
        >
          <Text style={[styles.continueText, { color: textOn(primary) }]}>Continue</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const CARD_PADDING = 18;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  title: { fontSize: 24, fontWeight: 'bold', color: C.text, marginBottom: 8 },
  intro: { fontSize: 15, color: C.subtext, lineHeight: 21, marginBottom: 20 },
  cardGap: { marginTop: 14 },
  card: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: C.card,
    shadowColor: C.text,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  iconTile: {
    width: 44, height: 44, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  cardHeading: { flex: 1, marginRight: 12 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: C.text },
  cardSub: { fontSize: 13, color: C.subtext, lineHeight: 18, marginTop: 2 },
  radioRing: {
    width: 24, height: 24, borderRadius: 12, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  radioDot: { width: 12, height: 12, borderRadius: 6 },
  bullets: { marginTop: 14 },
  bulletRow: { flexDirection: 'row', marginTop: 6 },
  bulletMark: { fontSize: 14, color: C.subtext, lineHeight: 20, width: 14 },
  bulletText: { flex: 1, fontSize: 14, color: C.text, lineHeight: 20 },
  footnote: {
    fontSize: 12, color: C.subtext, lineHeight: 16, textAlign: 'center', marginTop: 20,
  },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: C.bg },
  continueButton: {
    minHeight: 56,
    borderRadius: 28,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueText: { fontSize: 17, fontWeight: '700' },
});
