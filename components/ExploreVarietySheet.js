// components/ExploreVarietySheet.js
//
// TEMPORARY (closed testing) -- Explore Home.
//
// The list behind the ring's variety dots: "<n> of 5 Quests today",
// then the five Quests (lib/exploreMoments.js VARIETY_KINDS order), each
// with a gold tick disc (done today) or a hollow circle (not yet); done
// rows in bold. Under them, a hairline, the Vibes block (Grin / Give /
// Glow with "Today" and "This week" columns) and the Variety line
// ("This week: <k> of 5 Quests"). Read only: only Close is a button.
// While the moments aren't loaded (ready false) the rows are hollow and
// every number is a dash, never a wrong 0.
//
// Compact: rows 32dp (not touch targets), text 12-16sp, all text capped
// at font scale 1.3. The content scrolls inside the card when the card
// would be taller than the screen; Close stays below it.
//
// Same Modal pattern as components/QuickTicklePopover.js: a transparent
// Modal (its own window on Android, so TalkBack stays inside), a dimmed
// backdrop that closes it as a sibling behind the card, Android Back
// closes it, plus a Close button. The card is centred.

import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  VARIETY_KINDS, varietyTitle, varietyRowLabel, varietyWeekLine, varietyWeekLabel, vibeCountText, vibeRowLabel,
} from '../lib/exploreMoments';

// QuickTicklePopover's colours, plus the variety dots' gold and hollow grey.
const INK = '#425762';
const PANEL_FILL = '#FFFDF7';
const LINE = '#EADFCB';
const CLOSE_TEXT = '#6B675E';
const GOLD = '#D99A12';
const HOLLOW = '#B9AC99';

const SHEET_WIDTH = 300;
const MARK = 24;
// Every text in the card stops growing at this font scale.
const MAX_FONT_SCALE = 1.3;
// The Vibes block's two number columns; fits "This week" at 12sp x 1.3.
const NUMBER_COLUMN = 78;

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

// lit: today's 5 booleans in VARIETY_KINDS order; weekLit: the same for
// the whole week; vibes: [{ key, label, today, week }] (Grin, Give,
// Glow); ready: false while the moments are loading or never loaded.
export default function ExploreVarietySheet({ visible, lit, weekLit, vibes, ready = true, onClose }) {
  const hollow = VARIETY_KINDS.map(() => false);
  const flags = ready && Array.isArray(lit) ? lit : hollow;
  const week = ready && Array.isArray(weekLit) ? weekLit : null;
  const vibeRows = Array.isArray(vibes) ? vibes : [];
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
          <ScrollView style={styles.scroll} bounces={false}>
            <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {varietyTitle(ready ? flags : null)}
            </Text>
            <View style={styles.rows}>
              {VARIETY_KINDS.map((kind, i) => (
                <View
                  key={kind.key}
                  style={styles.row}
                  accessible
                  accessibilityLabel={varietyRowLabel(kind.label, flags[i])}
                >
                  <Mark lit={flags[i]} />
                  <Text
                    style={[styles.rowLabel, flags[i] && styles.rowLabelLit]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {kind.label}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.divider} />

            {/* Vibes: the column heads are read out in each row instead. */}
            <View style={styles.vibeHead}>
              <Text
                style={[styles.blockHeading, styles.vibeName]}
                accessibilityRole="header"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                Vibes
              </Text>
              <View
                style={styles.vibeHeadColumns}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
              >
                <Text style={[styles.blockHeading, styles.number]} maxFontSizeMultiplier={MAX_FONT_SCALE}>Today</Text>
                <Text style={[styles.blockHeading, styles.number]} maxFontSizeMultiplier={MAX_FONT_SCALE}>This week</Text>
              </View>
            </View>
            {vibeRows.map((v) => {
              const today = ready ? v.today : null;
              const thisWeek = ready ? v.week : null;
              return (
                <View
                  key={v.key}
                  style={styles.vibeRow}
                  accessible
                  accessibilityLabel={vibeRowLabel(v.label, today, thisWeek)}
                >
                  <Text style={[styles.vibeLabel, styles.vibeName]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {v.label}
                  </Text>
                  <Text style={[styles.numberText, styles.number]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {vibeCountText(today)}
                  </Text>
                  <Text style={[styles.numberText, styles.number]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {vibeCountText(thisWeek)}
                  </Text>
                </View>
              );
            })}

            <View style={styles.variety} accessible accessibilityLabel={varietyWeekLabel(week)}>
              <Text style={styles.blockHeading} maxFontSizeMultiplier={MAX_FONT_SCALE}>Variety</Text>
              <Text style={styles.varietyLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>{varietyWeekLine(week)}</Text>
            </View>
          </ScrollView>
          <TouchableOpacity
            style={styles.close}
            onPress={onClose}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text style={styles.closeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Close</Text>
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
  // QuickTicklePopover's sheet card. Never taller than the screen (less
  // the backdrop's padding): the ScrollView takes the shrink.
  sheet: {
    width: '100%', maxWidth: SHEET_WIDTH, maxHeight: '100%',
    backgroundColor: PANEL_FILL, borderRadius: 24, borderWidth: 1, borderColor: LINE,
    paddingTop: 14, paddingHorizontal: 16, paddingBottom: 6,
    shadowColor: '#4A1F10', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18, shadowRadius: 12, elevation: 8,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  heading: { fontSize: 16, fontWeight: '700', color: INK, marginBottom: 6 },
  // Read-only rows (not touch targets): 32dp.
  rows: { gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  disc: {
    width: MARK, height: MARK, borderRadius: MARK / 2, backgroundColor: GOLD,
    alignItems: 'center', justifyContent: 'center',
  },
  hollow: { width: MARK, height: MARK, borderRadius: MARK / 2, borderWidth: 1.6, borderColor: HOLLOW },
  rowLabel: { flex: 1, fontSize: 14, fontWeight: '400', color: INK },
  rowLabelLit: { fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: LINE, marginVertical: 8 },
  blockHeading: { fontSize: 12, fontWeight: '700', color: INK },
  vibeHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  vibeHeadColumns: { flexDirection: 'row' },
  vibeRow: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  vibeName: { flex: 1 },
  vibeLabel: { fontSize: 14, fontWeight: '400', color: INK },
  number: { width: NUMBER_COLUMN, textAlign: 'center' },
  numberText: { fontSize: 13, fontWeight: '400', color: INK },
  variety: { marginTop: 8 },
  varietyLine: { marginTop: 2, fontSize: 14, fontWeight: '400', color: INK },
  close: { minHeight: 44, minWidth: 88, alignSelf: 'center', marginTop: 4, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 14, fontWeight: '600', color: CLOSE_TEXT },
});
