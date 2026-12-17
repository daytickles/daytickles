// components/HomeSensesCard.js
//
// The body of R&R Home's "Tickle your senses" deck card (2026-12-13;
// lib/homeCards.js key 'senses', off until switched on in Pick your cards
// or Settings > Home cards). One sense idea at a time, from the same
// ideas, sense switches, own ideas and "seen" list as the full page
// (app/senses.js, components/ExploreSenses.js), all on this phone
// (lib/exploreSenses.js):
//   - the idea: its sense and words ("Yours" for an own idea);
//   - Try it: Quick Quest with the idea (as ExploreSenses' Now);
//   - Nudge (was Later): "When would you like to try this?" (Morning / Afternoon /
//     Evening), then the idea is one of today's Nudges
//     (lib/rnrSenses.js addSenseNudge) and a line says so;
//   - Another: the next idea;
//   - More senses: the full page (switches, five ideas, own ideas).
// A new idea each time Home comes back into focus (not the first focus).
// With every sense switched off: a line and More senses only.
//
// Built-in ideas count toward the coffee taster (lib/libraryTaster.js),
// once each, for Try it and Later; own ideas never do. Reads never throw;
// the "seen" write is fire-and-forget.

import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, router } from 'expo-router';
import { senseLabel } from '../lib/exploreSenseIdeas';
import { loadSeen, saveSeen, pickIdeas } from '../lib/exploreSenses';
import { loadSensesOn, loadOwnIdeas } from '../lib/exploreSenseStore';
import { takeLibraryIdea, canTakeLibraryIdea } from '../lib/libraryTaster';
import { addSenseNudge } from '../lib/rnrSenses';
import { RNR_SLOT_LABELS } from '../lib/rnrs';
import { showSaveFailed } from '../lib/themedAlert';
import { deckRowStyles, DECK_TEXT } from './HomeDeck';
import { PlanChooser } from './ExploreSenses';

export function senseAddedLine(slot) {
  const part = (RNR_SLOT_LABELS[slot] || '').toLowerCase();
  return part ? `Added to today's Nudges, in the ${part}.` : "Added to today's Nudges.";
}

function openQuest(idea) {
  router.push({ pathname: '/quick-quest', params: { senseIdea: idea.key } });
}

export default function HomeSensesCard({ userId, profile, rowFill, onAdded }) {
  // null until loaded; then { on, own, seen, idea }.
  const [data, setData] = useState(null);
  const dataRef = useRef(null);
  dataRef.current = data;
  const loadIdRef = useRef(0);
  const skipFocusRef = useRef(true);
  const busyRef = useRef(false);
  // The idea asking "When would you like to try this?", or null.
  const [chooser, setChooser] = useState(null);
  // "Added to today's Nudges…" under the idea, until the next idea.
  const [added, setAdded] = useState(null);

  const pickNext = useCallback((d) => {
    const pick = pickIdeas({ on: d.on, own: d.own, seen: d.seen, count: 1, maxOwn: 1 });
    if (userId) saveSeen(userId, pick.seen).catch(() => {});
    return { ...d, seen: pick.seen, idea: pick.ideas[0] || null };
  }, [userId]);

  // Reads the switches and own ideas again (the full page may have
  // changed them), then picks one idea.
  const load = useCallback(async () => {
    const loadId = ++loadIdRef.current;
    if (!userId) { setData(null); return; }
    const [on, own, seen] = await Promise.all([loadSensesOn(userId), loadOwnIdeas(userId), loadSeen(userId)]);
    if (loadId !== loadIdRef.current) return;
    setAdded(null);
    setData(pickNext({ on, own, seen }));
  }, [userId, pickNext]);

  useEffect(() => {
    load();
    return () => { loadIdRef.current += 1; };
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (skipFocusRef.current) {
        skipFocusRef.current = false;
        return;
      }
      load();
    }, [load])
  );

  function another() {
    const d = dataRef.current;
    if (!d) return;
    setAdded(null);
    setData(pickNext(d));
  }

  async function tryIt() {
    const idea = dataRef.current?.idea;
    if (!idea || busyRef.current) return;
    if (idea.own) { openQuest(idea); return; }
    busyRef.current = true;
    const ok = await takeLibraryIdea(profile, `sense:${idea.key}`);
    busyRef.current = false;
    if (ok) openQuest(idea);
  }

  async function later() {
    const idea = dataRef.current?.idea;
    if (!idea || busyRef.current) return;
    if (!idea.own) {
      busyRef.current = true;
      const ok = await canTakeLibraryIdea(profile, `sense:${idea.key}`);
      busyRef.current = false;
      if (!ok) return;
    }
    setChooser(idea);
  }

  async function pickSlot(slot) {
    const idea = chooser;
    setChooser(null);
    if (!idea || busyRef.current) return;
    busyRef.current = true;
    try {
      const res = await addSenseNudge(userId, idea, slot);
      if (!res.ok) { showSaveFailed(); return; }
      if (!idea.own) await takeLibraryIdea(profile, `sense:${idea.key}`, { alert: false });
      setAdded(senseAddedLine(slot));
      if (onAdded) onAdded();
    } finally {
      busyRef.current = false;
    }
  }

  const moreRow = (
    <TouchableOpacity
      style={[deckRowStyles.row, rowFill]}
      activeOpacity={0.7}
      onPress={() => router.push('/senses')}
      accessibilityRole="button"
      accessibilityLabel="More senses. Opens Tickle your senses."
    >
      <Text style={deckRowStyles.label} numberOfLines={1}>More senses</Text>
      <View style={deckRowStyles.spacer} />
      <Ionicons name="chevron-forward" size={16} color={DECK_TEXT} />
    </TouchableOpacity>
  );

  if (!data) return <View />;
  const idea = data.idea;
  if (!idea) {
    return (
      <View style={styles.wrap}>
        <Text style={deckRowStyles.body}>Switch on a sense to get ideas.</Text>
        {moreRow}
      </View>
    );
  }
  const label = senseLabel(idea.sense);
  return (
    <View style={styles.wrap}>
      {/* The idea in its own dashed box, so the sense name reads as part
          of the idea, not as a heading on the card. */}
      <View style={styles.ideaBox} accessible accessibilityLabel={`${label}. ${idea.text}${idea.own ? '. Yours' : ''}`}>
        <Text style={styles.sense}>{label}{idea.own ? ' · Yours' : ''}</Text>
        <Text style={styles.idea}>{idea.text}</Text>
      </View>
      {added ? <Text style={deckRowStyles.body} accessibilityLiveRegion="polite">{added}</Text> : null}
      <View style={styles.actions}>
        <ActionRow label="Try it" a11y={`Try it: ${idea.text}`} onPress={tryIt} rowFill={rowFill} />
        <ActionRow label="Nudge" a11y={`Nudge: add ${idea.text} to today's Nudges`} onPress={later} rowFill={rowFill} />
        <ActionRow label="Another" a11y="Another idea" onPress={another} rowFill={rowFill} />
      </View>
      {moreRow}
      <PlanChooser idea={chooser} onPick={pickSlot} onClose={() => setChooser(null)} />
    </View>
  );
}

function ActionRow({ label, a11y, onPress, rowFill }) {
  return (
    <TouchableOpacity
      style={[deckRowStyles.row, rowFill, styles.action]}
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
    >
      <Text style={[deckRowStyles.label, styles.actionText]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  // Dashed like the deck's empty-card stand-in (deckRowStyles.placeholder).
  ideaBox: {
    borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,248,236,0.55)', borderRadius: 14,
    paddingVertical: 10, paddingHorizontal: 12,
  },
  sense: { fontSize: 13, fontWeight: '700', color: DECK_TEXT, opacity: 0.85, marginBottom: 2 },
  idea: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: DECK_TEXT },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, justifyContent: 'center', paddingHorizontal: 6 },
  actionText: { textAlign: 'center' },
});
