// app/senses.js
//
// R&R's full "Tickle your senses" page (2026-12-13), opened from the Home
// card's More senses and + (components/HomeSensesCard.js). It is E&E's
// Sense tab (components/ExploreSenses.js) as it is -- the five sense
// switches, five ideas, Show different ideas, own ideas, Suggest it, the
// coffee taster line -- with rr on: the second pill reads "Nudge", which
// asks "When would you like to try this?" (Morning / Afternoon / Evening)
// and adds the idea to today's Nudges (lib/rnrSenses.js addSenseNudge).
// Built-in ideas count toward the coffee taster only once really added
// (ExploreSenses saveForLater, on 'added').

import { useRef, useState } from 'react';
import { StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WallpaperBackground from '../components/WallpaperBackground';
import ExploreSenses, { PlanChooser } from '../components/ExploreSenses';
import { useAuth } from '../contexts/AuthContext';
import { addSenseNudge } from '../lib/rnrSenses';
import { showAlert, showSaveFailed } from '../lib/themedAlert';
import { senseAddedLine } from '../components/HomeSensesCard';
import { modeStyles, MC } from '../lib/exploreTheme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function SensesScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const userId = session?.user?.id;
  const scrollRef = useRef(null);
  // { idea, resolve } while "When would you like to try this?" is open.
  const [chooser, setChooser] = useState(null);

  // ExploreSenses' onPlanIdea: resolves 'added' | 'failed' | 'cancelled'
  // once a part of the day is picked (or the chooser is closed).
  function planIdea(idea) {
    return new Promise((resolve) => setChooser({ idea, resolve }));
  }

  function cancelChooser() {
    if (chooser) chooser.resolve('cancelled');
    setChooser(null);
  }

  async function pickSlot(slot) {
    const current = chooser;
    setChooser(null);
    if (!current) return;
    const res = await addSenseNudge(userId, current.idea, slot);
    if (!res.ok) {
      showSaveFailed();
      current.resolve('failed');
      return;
    }
    showAlert('Added', senseAddedLine(slot));
    current.resolve('added');
  }

  return (
    <WallpaperBackground>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
      >
        <TouchableOpacity
          style={styles.closeButton}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={26} color={MC.rustDark} />
        </TouchableOpacity>
        <ExploreSenses userId={userId} scrollRef={scrollRef} onPlanIdea={planIdea} rr />
      </ScrollView>
      <PlanChooser idea={chooser?.idea || null} onPick={pickSlot} onClose={cancelChooser} />
    </WallpaperBackground>
  );
}

const styles = modeStyles(() => StyleSheet.create({
  content: { paddingHorizontal: 20 },
  closeButton: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    marginLeft: -10, marginBottom: 4,
  },
}));
