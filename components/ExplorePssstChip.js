// components/ExplorePssstChip.js
//
// TEMPORARY (closed testing) -- Explore "Pssst!" tick (app/quick-quest.js,
// Explore mode only). One small toggle on the Try it and Quick Quest doing
// screens, set BEFORE "I've done it": "I did this after an Awareness cue".
// It is saved with the quest (lib/quickQuests.js saveQuickQuest pssst,
// migration 0089). It adds no light and no moment.
//
// A round dot at the left in the Pssst! red (lib/exploreVibeColours.js
// EXPLORE_PSSST_COLOUR): ticked = filled red with a thin cream edge and a
// cream check mark (so the state never relies on colour alone); unticked =
// a cream dot with a red outline. Flat: no shadow, no glow. The whole row
// (at least 44dp high) is one checkbox for screen readers; the text wraps
// at narrow widths and large text.

import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EXPLORE_PSSST_COLOUR } from '../lib/exploreVibeColours';

export const PSSST_TITLE = 'Pssst!';
export const PSSST_LINE = 'I did this after an Awareness cue.';
export const PSSST_A11Y_LABEL = 'Pssst! I did this after an Awareness cue';
// R&R (Reflect) wording: the Awareness cue is the "Pssst!" sound.
export const PSSST_LINE_REFLECT = 'I did this after hearing a Pssst!';

const CARD = '#FFFDF7';
const TITLE_TEXT = '#3D3630';
const LINE_TEXT = '#685F58';
const BORDER = '#E8DCCB';
const DOT = 22;

// checked: the tick; onToggle(): flips it; disabled: while saving.
// line (optional): the words under "Pssst!" (R&R passes PSSST_LINE_REFLECT);
// PSSST_LINE when left out.
export default function ExplorePssstChip({ checked, onToggle, disabled = false, style, line = PSSST_LINE }) {
  return (
    <TouchableOpacity
      style={[styles.row, disabled && styles.disabled, style]}
      onPress={onToggle}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="checkbox"
      accessibilityLabel={line === PSSST_LINE ? PSSST_A11Y_LABEL : `${PSSST_TITLE} ${line}`}
      accessibilityState={{ checked: !!checked, disabled: !!disabled }}
    >
      <View style={[styles.dot, checked ? styles.dotOn : styles.dotOff]}>
        {checked && <Ionicons name="checkmark" size={14} color={CARD} />}
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{PSSST_TITLE}</Text>
        <Text style={styles.line}>{line}</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, marginTop: 16,
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: BORDER,
    backgroundColor: CARD,
  },
  disabled: { opacity: 0.45 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: EXPLORE_PSSST_COLOUR, borderWidth: 1.5, borderColor: CARD },
  dotOff: { backgroundColor: CARD, borderWidth: 1.5, borderColor: EXPLORE_PSSST_COLOUR },
  text: { flex: 1, flexShrink: 1 },
  title: { fontSize: 15, fontWeight: '700', color: TITLE_TEXT },
  line: { fontSize: 13, lineHeight: 18, color: LINE_TEXT, marginTop: 2 },
});
