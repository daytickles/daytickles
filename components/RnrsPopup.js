import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { C, accentFor, darken, NATURE_LABELS } from '../lib/theme';
// TEMP Explore wording - remove before production.
import { useExploreMode } from '../lib/modeChoice';
import { EXPLORE_VIBE_LABELS } from '../lib/vibeProgress';
import { localDateString, parseLocalDateString } from '../lib/week';
import { RNR_SLOTS, RNR_SLOT_LABELS } from '../lib/rnrs';
import { useRnrDay } from '../lib/useRnrDay';
import Button from './Button';
import RnrTile from './RnrTile';
import RnrMoveChooser from './RnrMoveChooser';
import RnrDayPicker from './RnrDayPicker';
import QuickTicklePopover from './QuickTicklePopover';
import QuickTickleToast from './QuickTickleToast';

// Home's Nudges & Notes card (its tile rows) opens this: today's
// tiles under Morning, Afternoon and Evening, each with Done, Move to
// and Skip, and a button into the full page (app/(tabs)/rnrs.js) for
// adding tiles and planning other days. Close, Android Back and the
// dimmed area close it. Loads fresh each time it opens. Edge to edge
// (statusBarTranslucent + navigationBarTranslucent), with the safe-area
// insets as padding.
//
// Quick Note (Done on today's tile, lib/useRnrDay.js): the Vibe sheet is
// QuickTicklePopover, a Modal nested in this one (the same way
// RnrMoveChooser and RnrDayPicker already open over it). The Undo toast is
// drawn inside this Modal's own window, at its bottom safe edge -- a toast
// on Home would sit hidden under it.
export default function RnrsPopup({ visible, onClose }) {
  const { session, profile } = useAuth();
  const insets = useSafeAreaInsets();
  const userId = session?.user?.id;
  const accentDark = darken(accentFor(profile?.accent_theme).card, 0.35);
  const tokensOn = profile?.tokens_enabled !== false;
  const today = localDateString();
  // TEMP Explore wording: Grin / Give / Glow for testers in Explore only;
  // NATURE_LABELS otherwise, including while the mode is 'unknown'.
  const exploreMode = useExploreMode(userId);
  const vibeLabels = exploreMode === 'explore' ? EXPLORE_VIBE_LABELS : NATURE_LABELS;
  const day = useRnrDay(userId, today, visible, vibeLabels);
  const [moving, setMoving] = useState(null);
  const [dayPickerFor, setDayPickerFor] = useState(null);

  const notePlacement = day.vibeFor?.placement;
  const noteTokenPill = tokensOn && !!notePlacement?.earns_tokens && !day.vibeFor?.alreadyEarned;
  const noteToastMessage = day.noteToast && tokensOn && day.noteToast.earned
    ? `Logged to ${day.noteToast.label}. +1 token`
    : undefined;

  const todayLabel = parseLocalDateString(today).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });
  const bySlot = Object.fromEntries(RNR_SLOTS.map((s) => [s, day.placements.filter((p) => p.slot === s)]));
  const isEmpty = day.placements.length === 0;

  // leaving: closing to go somewhere else (the full page), so the caller
  // can skip what it does on a plain close (Home's card reload).
  function close({ leaving = false } = {}) {
    setMoving(null);
    setDayPickerFor(null);
    day.dismissNote();
    onClose({ leaving });
  }

  function openFullPage() {
    close({ leaving: true });
    router.navigate('/rnrs');
  }

  // The Quick Note toast's "Tickle it": closes this pop-up, then the
  // existing Edit route.
  function handleNoteTickleIt() {
    const toast = day.noteToast;
    if (!toast) return;
    close({ leaving: true });
    router.push({ pathname: '/create', params: { entryId: toast.id } });
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View
        style={[
          styles.backdrop,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 },
        ]}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={styles.title} accessibilityRole="header">Today</Text>
              <Text style={styles.date}>{todayLabel}</Text>
            </View>
            <TouchableOpacity
              onPress={close}
              style={styles.closeButton}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={24} color={C.subtext} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {day.loading && isEmpty && <ActivityIndicator color={C.rust} style={styles.loader} />}
            {!day.loading && day.loadError && (
              <Text style={styles.emptyText}>Couldn't load your tiles — please try again later.</Text>
            )}
            {!day.loading && !day.loadError && isEmpty && (
              <View style={styles.emptyRow}>
                <View
                  style={styles.placeholderPill}
                  accessible={false}
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                />
                <TouchableOpacity
                  onPress={openFullPage}
                  style={styles.addButton}
                  accessibilityRole="button"
                  accessibilityLabel="Add a tile"
                >
                  <Ionicons name="add" size={16} color={accentDark} />
                  <Text style={[styles.addText, { color: accentDark }]}>Add a tile</Text>
                </TouchableOpacity>
              </View>
            )}
            {RNR_SLOTS.filter((s) => bySlot[s].length > 0).map((s) => (
              <View key={s} style={styles.slot}>
                <Text style={styles.slotLabel} accessibilityRole="header">{RNR_SLOT_LABELS[s]}</Text>
                {bySlot[s].map((p) => (
                  <RnrTile
                    key={p.id}
                    placement={p}
                    accentDark={accentDark}
                    onSetStatus={day.setStatus}
                    onDone={day.requestDone}
                    tokensOn={tokensOn}
                    onToggleEarns={day.toggleEarns}
                    onMoveTo={setMoving}
                    onMoveSlot={(pl, slot) => day.move(pl, { slot })}
                  />
                ))}
              </View>
            ))}
          </ScrollView>

          <Button
            title="Open Nudges & Notes"
            onPress={openFullPage}
            variant="secondary"
            style={styles.openButton}
          />
        </View>
        <QuickTickleToast
          toast={day.noteToast}
          message={noteToastMessage}
          onUndo={day.undoNote}
          onTickleIt={handleNoteTickleIt}
          onTimeout={day.clearNoteToast}
          style={[styles.noteToast, { bottom: insets.bottom + 16, left: insets.left + 16, right: insets.right + 16 }]}
        />
      </View>

      <QuickTicklePopover
        visible={!!day.vibeFor}
        anchor={day.vibeFor?.anchor || null}
        onPick={day.pickVibe}
        onClose={day.closeVibe}
        saving={day.noteSaving}
        title={notePlacement?.label || ''}
        helper="Done. Pick a Vibe to keep it. No writing needed."
        closeLabel="Close"
        tokenPill={noteTokenPill}
        extraRow={{ label: 'Just mark done', onPress: day.justMarkDone }}
        vibeLabels={vibeLabels}
      />

      <RnrMoveChooser
        placement={moving}
        onPickSlot={(slot) => {
          const p = moving;
          setMoving(null);
          day.move(p, { slot });
        }}
        onAnotherDay={() => {
          setDayPickerFor(moving);
          setMoving(null);
        }}
        onClose={() => setMoving(null)}
      />
      <RnrDayPicker
        visible={!!dayPickerFor}
        currentDate={today}
        onPick={(dateStr) => {
          const p = dayPickerFor;
          setDayPickerFor(null);
          day.move(p, { planDate: dateStr });
        }}
        onClose={() => setDayPickerFor(null)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  // EntryCard's menuBackdrop dim, sheet centred.
  backdrop: {
    flex: 1, backgroundColor: 'rgba(44,44,42,0.4)',
    justifyContent: 'center', alignItems: 'center', padding: 16,
  },
  sheet: {
    width: '100%', maxWidth: 440, maxHeight: '88%',
    backgroundColor: C.bg, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15, shadowRadius: 4, elevation: 3,
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  headerText: { flex: 1 },
  title: { fontSize: 20, fontWeight: 'bold', color: C.rustDark },
  date: { fontSize: 13, color: C.subtext, marginTop: 2 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10, marginTop: -8 },
  list: { flexGrow: 0 },
  listContent: { paddingBottom: 4 },
  loader: { marginVertical: 16 },
  emptyText: { color: C.subtext, marginVertical: 12 },
  // Home's empty-section placeholder pill (dashed C.faint, 96 wide).
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 },
  placeholderPill: {
    width: 96, minHeight: 40, borderRadius: 20, borderWidth: 1,
    borderStyle: 'dashed', borderColor: C.faint,
  },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 4 },
  addText: { fontSize: 14, fontWeight: '700' },
  // Home's cardLabel type.
  slot: { gap: 8, marginTop: 8 },
  slotLabel: { fontSize: 13, fontWeight: '700', color: C.rustDark },
  openButton: { marginTop: 12 },
  // The Quick Note toast, at the bottom of this Modal (offsets inline).
  noteToast: { position: 'absolute' },
});
