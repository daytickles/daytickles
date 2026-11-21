// components/ExploreVarietySheet.js
//
// TEMPORARY (closed testing) -- Explore Home.
//
// The list behind the ring's variety dots: "<n> of 5 kinds this week",
// then the five kinds (lib/exploreMoments.js VARIETY_KINDS order), each
// with a gold tick disc (done this week) or a hollow circle (not yet);
// done rows in bold. Read only.
//
// Same Modal pattern as components/QuickTicklePopover.js: a transparent
// Modal (its own window on Android, so TalkBack stays inside), a dimmed
// backdrop that closes it as a sibling behind the card, Android Back
// closes it, plus a Close button. The card is centred.

import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { VARIETY_KINDS, varietyTitle, varietyRowLabel } from '../lib/exploreMoments';

// QuickTicklePopover's colours, plus the variety dots' gold and hollow grey.
const INK = '#425762';
const PANEL_FILL = '#FFFDF7';
const LINE = '#EADFCB';
const CLOSE_TEXT = '#6B675E';
const GOLD = '#D99A12';
const HOLLOW = '#B9AC99';

const SHEET_WIDTH = 300;
const MARK = 24;

function Mark({ lit }) {
  if (!lit) return <View style={styles.hollow} />;
  return (
    <View style={styles.disc}>
      <Svg width={14} height={14} viewBox="0 0 24 24">
        <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={PANEL_FILL} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

// lit: 5 booleans in VARIETY_KINDS order.
export default function ExploreVarietySheet({ visible, lit, onClose }) {
  const flags = Array.isArray(lit) ? lit : VARIETY_KINDS.map(() => false);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={styles.sheet}>
          <Text style={styles.heading} accessibilityRole="header">{varietyTitle(flags)}</Text>
          <View style={styles.rows}>
            {VARIETY_KINDS.map((kind, i) => (
              <View
                key={kind.key}
                style={styles.row}
                accessible
                accessibilityLabel={varietyRowLabel(kind.label, flags[i])}
              >
                <Mark lit={flags[i]} />
                <Text style={[styles.rowLabel, flags[i] && styles.rowLabelLit]}>{kind.label}</Text>
              </View>
            ))}
          </View>
          <TouchableOpacity
            style={styles.close}
            onPress={onClose}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // QuickTicklePopover's backdrop dim; the card is centred in it.
  backdrop: {
    flex: 1, backgroundColor: 'rgba(44,44,42,0.4)',
    alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  // QuickTicklePopover's sheet card.
  sheet: {
    width: '100%', maxWidth: SHEET_WIDTH,
    backgroundColor: PANEL_FILL, borderRadius: 24, borderWidth: 1, borderColor: LINE,
    paddingTop: 16, paddingHorizontal: 16, paddingBottom: 8,
    shadowColor: '#4A1F10', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18, shadowRadius: 12, elevation: 8,
  },
  heading: { fontSize: 19, fontWeight: '700', color: INK, marginBottom: 8 },
  rows: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  disc: {
    width: MARK, height: MARK, borderRadius: MARK / 2, backgroundColor: GOLD,
    alignItems: 'center', justifyContent: 'center',
  },
  hollow: { width: MARK, height: MARK, borderRadius: MARK / 2, borderWidth: 1.6, borderColor: HOLLOW },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: '400', color: INK },
  rowLabelLit: { fontWeight: '700' },
  close: { minHeight: 44, marginTop: 6, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 15, fontWeight: '600', color: CLOSE_TEXT },
});
