import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, withAlpha, textOn } from '../lib/theme';
import { BUTTON_HEIGHT, BUTTON_HIT_SLOP, BUTTON_RADIUS } from '../lib/buttonSize';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles } from '../lib/exploreTheme';

// One Note on the Nudges & Notes page (lib/rnrNotes.js, table rnr_notes):
// a round tick, the Note's words, and Delete. A Note counts toward
// nothing, so the tick only ticks it off (onToggle) -- no Vibe pop-up, no
// Quick Note, no token, no toast. Delete asks "Delete this Note?" in the
// row itself (Delete / Keep), like the own-idea Remove in
// components/ExploreSenses.js. The row looks like a tile (components/
// RnrTile.js): the same card wash and accent border, softened when done.
//
// Every button is the app's pill size (lib/buttonSize.js): 30dp with
// 7dp of slop above and below, kept inside the row's 7dp padding.

const FONT_CAP = 1.3;

// A slot's Notes: open ones first, then done, each keeping its position
// order (the order fetchDayNotes returns). Returns a new array.
export function notesForSlot(notes, slot) {
  const inSlot = (notes || []).filter((n) => n.slot === slot);
  return [...inSlot.filter((n) => !n.done_at), ...inSlot.filter((n) => !!n.done_at)];
}

// pinState (optional, TEMP Explore Pinned N&N's): 'pin' adds a "Quest"
// button before Delete (onPin(note), keeps it on Quests); 'pinned' adds
// "Un Quest" there instead (onUnpin(note)). Without it the row is exactly
// as before.
export default function RnrNoteRow({ note, accentDark, onToggle, onDelete, pinState = null, onPin, onUnpin }) {
  const [confirming, setConfirming] = useState(false);
  const done = !!note.done_at;

  if (confirming) {
    return (
      <View style={[styles.row, { borderColor: accentDark }]}>
        <Text style={styles.confirmText} maxFontSizeMultiplier={FONT_CAP}>Delete this Note?</Text>
        <View style={styles.confirmPills}>
          <TouchableOpacity
            onPress={() => {
              setConfirming(false);
              onDelete(note);
            }}
            hitSlop={BUTTON_HIT_SLOP}
            style={[styles.pill, { borderColor: accentDark, backgroundColor: accentDark }]}
            accessibilityRole="button"
            accessibilityLabel="Delete Note"
          >
            <Text style={[styles.pillText, { color: textOn(accentDark) }]} maxFontSizeMultiplier={FONT_CAP}>Delete</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setConfirming(false)}
            hitSlop={BUTTON_HIT_SLOP}
            style={[styles.pill, { borderColor: accentDark }]}
            accessibilityRole="button"
            accessibilityLabel="Keep"
          >
            <Text style={[styles.pillText, { color: accentDark }]} maxFontSizeMultiplier={FONT_CAP}>Keep</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.row, { borderColor: done ? withAlpha(accentDark, 0.5) : accentDark }, done && styles.rowDone]}>
      <TouchableOpacity
        onPress={() => onToggle(note)}
        hitSlop={BUTTON_HIT_SLOP}
        style={styles.tick}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? 'Mark Note not done' : 'Mark Note done'}
      >
        <Ionicons
          name={done ? 'checkmark-circle' : 'checkmark-circle-outline'}
          size={22}
          color={done ? accentDark : C.subtext}
        />
      </TouchableOpacity>
      <Text style={styles.text} maxFontSizeMultiplier={FONT_CAP}>{note.note_text}</Text>
      {pinState === 'pin' && !!onPin && (
        <TouchableOpacity
          onPress={() => onPin(note)}
          hitSlop={BUTTON_HIT_SLOP}
          style={styles.textButton}
          accessibilityRole="button"
          accessibilityLabel="Quest: keep this Note on Quests"
        >
          <Text style={[styles.pillText, { color: accentDark }]} maxFontSizeMultiplier={FONT_CAP}>Quest</Text>
        </TouchableOpacity>
      )}
      {pinState === 'pinned' && !!onUnpin && (
        <TouchableOpacity
          onPress={() => onUnpin(note)}
          hitSlop={BUTTON_HIT_SLOP}
          style={styles.textButton}
          accessibilityRole="button"
          accessibilityLabel="Un Quest: take this Note off Quests"
        >
          <Text style={[styles.pillText, { color: accentDark }]} maxFontSizeMultiplier={FONT_CAP}>Un Quest</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        onPress={() => setConfirming(true)}
        hitSlop={BUTTON_HIT_SLOP}
        style={styles.textButton}
        accessibilityRole="button"
        accessibilityLabel="Delete Note"
      >
        <Text style={[styles.pillText, { color: accentDark }]} maxFontSizeMultiplier={FONT_CAP}>Delete</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  // A tile's look (components/RnrTile.js pill): radius 20, 1dp accent
  // border, card wash. 7dp above and below hold the buttons' slop.
  row: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 14,
    borderRadius: 20, borderWidth: 1, paddingVertical: 7, paddingHorizontal: 12,
    backgroundColor: withAlpha(C.card, 0.55),
  },
  rowDone: { backgroundColor: withAlpha(C.card, 0.25) },
  tick: { minHeight: BUTTON_HEIGHT, minWidth: BUTTON_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 120, fontSize: 14, fontWeight: '600', color: C.text },
  textButton: { minHeight: BUTTON_HEIGHT, justifyContent: 'center', paddingHorizontal: 8 },
  confirmText: { flex: 1, minWidth: 140, fontSize: 14, fontWeight: '700', color: C.text },
  confirmPills: { flexDirection: 'row', columnGap: 10 },
  pill: {
    minHeight: BUTTON_HEIGHT, paddingHorizontal: 16, borderRadius: BUTTON_RADIUS, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  pillText: { fontSize: 14, fontWeight: '600' },
}));
