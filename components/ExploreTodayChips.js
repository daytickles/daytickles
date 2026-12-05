// components/ExploreTodayChips.js
//
// TEMPORARY (closed testing) -- Explore Home, Today's second row of tabs
// (board G4d / G4e): Nudges & Notes | Goals | Trackers. Plain text chips on a
// hairline, the selected one bold with an underline. Shown by
// components/ExploreHome.js only while the main tab is Today's.
//
//   selected -- the selected chip key ('nudges' | 'goals' | 'trackers')
//   onSelect -- called with a chip key
//   counts   -- { nudges, goals, trackers }: shown after those names
//   chips    -- optional: another list of { key, label, counted } (Quests'
//               own tabs use it); TODAY_CHIPS when left out
//
// Scrolls sideways when the chips don't fit (narrow phone or large text)
// instead of cutting any off.

import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';

const SELECTED_TEXT = '#685F58';
const UNSELECTED_TEXT = '#5F5B52';
const UNDERLINE = '#756B63';
const HAIRLINE = '#EADFCB';

// Same as the page's side padding (ExploreHome SIDE_PADDING).
const SIDE_PADDING = 20;
// R&R's pill height (lib/buttonSize.js BUTTON_HEIGHT), copied so the
// shared file isn't touched.
const CHIP_HEIGHT = 30;
// 30 + 14 above = a 44dp touch target. All of the slop is above the chip,
// inside the row's 14dp top padding (Android ignores hitSlop beyond the
// parent view, and below the chip is the hairline and the next row).
const SLOP_ABOVE = 14;
const HIT_SLOP = { top: SLOP_ABOVE, bottom: 0, left: 2, right: 2 };

export const TODAY_CHIPS = [
  { key: 'nudges', label: 'Nudges & Notes', counted: true },
  { key: 'goals', label: 'Goals', counted: true },
  { key: 'trackers', label: 'Trackers', counted: true },
];

export const DEFAULT_TODAY_CHIP = 'nudges';

// A chip key that isn't one of the chips above (for example the old 'all'
// or 'ideas') shows as Nudges.
export function todayChipOrDefault(key) {
  return TODAY_CHIPS.some((chip) => chip.key === key) ? key : DEFAULT_TODAY_CHIP;
}

// inset: how far the row reaches out to each side and its chips start
// in (the page's padding by default; a card's padding inside a card).
// hairline: the thin line under the row (off inside a card, whose own
// edge is enough).
export default function ExploreTodayChips({
  selected, onSelect, counts, chips = TODAY_CHIPS, inset = SIDE_PADDING, hairline = true,
}) {
  return (
    <View style={[styles.row, { marginHorizontal: -inset }, !hairline && styles.rowNoHairline]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: inset }]}
        accessibilityRole="tablist"
      >
        {chips.map((chip) => {
          const isSelected = chip.key === selected;
          const count = chip.counted ? (counts?.[chip.key] ?? 0) : null;
          const text = count == null ? chip.label : `${chip.label} ${count}`;
          // The "tab" role adds ", tab" when read out.
          const a11yLabel = count == null
            ? chip.label
            : `${chip.label}, ${count} ${count === 1 ? 'item' : 'items'}`;
          return (
            <TouchableOpacity
              key={chip.key}
              style={[styles.chip, isSelected && styles.chipSelected]}
              hitSlop={HIT_SLOP}
              onPress={() => onSelect(chip.key)}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={a11yLabel}
            >
              <Text
                style={[styles.chipText, isSelected && styles.chipTextSelected]}
                maxFontSizeMultiplier={1.3}
                numberOfLines={1}
              >
                {text}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Runs edge to edge of the page; the chips start at the page's padding.
  // 14dp of room above the chips for their touch area (it was an 8dp
  // margin above 36dp chips: the row takes the same 44dp in all).
  row: {
    marginTop: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
  },
  rowNoHairline: { borderBottomWidth: 0 },
  scrollContent: { paddingTop: SLOP_ABOVE, gap: 4 },
  chip: {
    height: CHIP_HEIGHT,
    paddingHorizontal: 10,
    justifyContent: 'center',
    // The underline sits on the row's hairline.
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  chipSelected: { borderBottomColor: UNDERLINE },
  chipText: { fontSize: 13.5, fontWeight: '600', color: UNSELECTED_TEXT },
  chipTextSelected: { fontWeight: '700', color: SELECTED_TEXT },
});
