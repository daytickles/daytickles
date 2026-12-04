// components/ReflectPssstPill.js
//
// TEMPORARY (closed testing) -- R&R (Reflect) Home's Pssst! pill, left of
// "+ New Tickle" (app/(tabs)/home.js renderNewTickleRow). It shows how many
// Quick Quests saved TODAY were ticked "I did this after hearing a Pssst!"
// (app/quick-quest.js, lib/quickQuests.js countPssstToday), in the same four
// steps as E&E's Pssst! circle (lib/exploreVibeColours.js): 0 red, 1 orange,
// 2 yellow, 3 or more green. Never by colour alone: three small dots fill
// one per tick (all three at 3+), and TalkBack reads "Pssst!: <n> of 3 today".
// The pill is the step's light tint with a 1.5dp edge in the step colour and
// dark words (yellow words on cream would be unreadable). It resets at local
// midnight (the count is per local day) and is re-read whenever Home is
// focused, so it moves as soon as you come back from a Quick Quest.
//
// It also re-reads straight away when Quick Quest saves a ticked quest
// (lib/quickQuests.js onPssstSaved), so it never waits on a focus event.
//
// Only tapping it opens a small centred card explaining it, with "Start a
// Quick Quest" (the dice's screen) and Close. It never opens by itself.
//
// Adds no token, moment or light; writes nothing.

import { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { countPssstToday, onPssstSaved } from '../lib/quickQuests';
import { EXPLORE_PSSST_STEP_COLOURS, EXPLORE_PSSST_STEP_TINTS } from '../lib/exploreVibeColours';
import { TICKLE_BUTTON_SURFACE, HOME_BUTTON_HIT_SLOP } from './NewTickleButton';
import {
  BUTTON_HEIGHT, BUTTON_HIT_SLOP, BUTTON_RADIUS, BUTTON_FONT_SIZE, BUTTON_PADDING_X,
  MAIN_BUTTON_HEIGHT, MAIN_BUTTON_RADIUS, MAIN_BUTTON_FONT_SIZE, MAIN_BUTTON_HIT_SLOP,
} from '../lib/buttonSize';

export const PSSST_TARGET = 3;

const WORDS = '#3D3630';
const PANEL_FILL = '#FFFDF7';
const PANEL_LINE = '#EADFCB';
const HELPER = '#5F5B52';
const DUSK = '#425762';
const CREAM = '#FFF8EC';
const DOT = 5;

// Pure: the step (0-3) for a count.
export function pssstStep(count) {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return Math.min(n, PSSST_TARGET);
}

// Pure: what TalkBack reads.
export function pssstA11yLabel(count) {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return n >= PSSST_TARGET
    ? `Pssst!: ${n} today, target reached. Opens what Pssst! is.`
    : `Pssst!: ${n} of ${PSSST_TARGET} today. Opens what Pssst! is.`;
}

export default function ReflectPssstPill({ userId }) {
  // null until the first read (the pill shows step 0 meanwhile).
  const [count, setCount] = useState(null);
  const [open, setOpen] = useState(false);

  // Re-read on every focus of Home. A failed read keeps what is shown.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return undefined;
      let live = true;
      countPssstToday(userId).then(({ count: n, error }) => {
        if (!live) return;
        if (error) console.warn('ReflectPssstPill: count failed', error?.code || error?.message || error);
        else setCount(n);
      });
      return () => { live = false; };
    }, [userId])
  );

  // And at once when a ticked Quick Quest is saved: one more straight
  // away, then the real count from the server.
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    const off = onPssstSaved(() => {
      if (!live) return;
      setCount((c) => (c || 0) + 1);
      countPssstToday(userId).then(({ count: n, error }) => {
        if (live && !error) setCount((c) => Math.max(c || 0, n));
      });
    });
    return () => { live = false; off(); };
  }, [userId]);

  const n = count || 0;
  const step = pssstStep(n);
  const colour = EXPLORE_PSSST_STEP_COLOURS[step];
  const tint = EXPLORE_PSSST_STEP_TINTS[step];

  function startQuest() {
    setOpen(false);
    router.push('/quick-quest');
  }

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
        hitSlop={HOME_BUTTON_HIT_SLOP}
        style={[TICKLE_BUTTON_SURFACE, styles.pill, { backgroundColor: tint, borderColor: colour }]}
        accessibilityRole="button"
        accessibilityLabel={pssstA11yLabel(n)}
      >
        <Text style={styles.word} maxFontSizeMultiplier={1.3} numberOfLines={1}>Pssst!</Text>
        <View style={styles.dots} accessible={false} importantForAccessibility="no-hide-descendants">
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={[styles.dot, { borderColor: colour }, i < step && { backgroundColor: colour }]}
            />
          ))}
        </View>
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <View style={styles.panel}>
            <View style={styles.headerRow}>
              <Text style={styles.title} accessibilityRole="header">Pssst!</Text>
              <TouchableOpacity
                onPress={() => setOpen(false)}
                style={styles.close}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={22} color={WORDS} />
              </TouchableOpacity>
            </View>
            <Text style={styles.body}>
              When you hear a Pssst!, do a Quick Quest and tick "I did this after hearing a Pssst!".
            </Text>
            <Text style={styles.body}>
              Do 3 today to turn this green. It starts fresh every morning.
            </Text>
            <View style={[styles.status, { backgroundColor: tint, borderColor: colour }]}>
              <Text style={styles.statusText}>
                {n >= PSSST_TARGET ? `Today: ${n}. Green!` : `Today: ${n} of ${PSSST_TARGET}`}
              </Text>
            </View>
            <TouchableOpacity
              onPress={startQuest}
              hitSlop={MAIN_BUTTON_HIT_SLOP}
              style={styles.mainButton}
              accessibilityRole="button"
              accessibilityLabel="Start a Quick Quest"
            >
              <Ionicons name="dice-outline" size={18} color={CREAM} />
              <Text style={styles.mainButtonText}>Start a Quick Quest</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setOpen(false)}
              hitSlop={BUTTON_HIT_SLOP}
              style={styles.outlineButton}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.outlineButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // Home's slim 30dp pill (as a minHeight, so large text grows it): the
  // word with the three dots under it. Fill and edge set inline per step.
  pill: {
    minHeight: 30, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  word: { fontSize: 13, lineHeight: 15, fontWeight: '700', color: WORDS },
  dots: { flexDirection: 'row', gap: 3, marginTop: 2 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1, backgroundColor: 'transparent' },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', paddingHorizontal: 24 },
  panel: {
    backgroundColor: PANEL_FILL, borderRadius: 20, borderWidth: 1, borderColor: PANEL_LINE,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '700', color: WORDS },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  body: { fontSize: 15, lineHeight: 21, color: HELPER, marginTop: 6 },
  status: {
    alignSelf: 'flex-start', marginTop: 14, borderRadius: 14, borderWidth: 1.5,
    paddingHorizontal: 12, paddingVertical: 4,
  },
  statusText: { fontSize: 14, fontWeight: '700', color: WORDS },
  mainButton: {
    marginTop: 18, minHeight: MAIN_BUTTON_HEIGHT, borderRadius: MAIN_BUTTON_RADIUS, backgroundColor: DUSK,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: BUTTON_PADDING_X,
  },
  mainButtonText: { fontSize: MAIN_BUTTON_FONT_SIZE, fontWeight: '600', color: CREAM },
  outlineButton: {
    marginTop: 14, alignSelf: 'center', minHeight: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS, borderWidth: 1,
    borderColor: DUSK, paddingHorizontal: BUTTON_PADDING_X, alignItems: 'center', justifyContent: 'center',
  },
  outlineButtonText: { fontSize: BUTTON_FONT_SIZE, fontWeight: '600', color: DUSK },
});
