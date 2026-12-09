// components/ExploreRewards.js
//
// TEMPORARY (closed testing) -- E&E Home, the "Rewards" top tab (moved out
// of Quests, 2026-12-10). Only shown while Tokens & Rewards is on
// (components/ExploreHome.js decides). Lists the whole Reward List in cost
// order with the token balance:
//   - a reward the balance covers has a "Use it" pill (the parent's
//     confirm + redeem, the same as on Today's);
//   - one out of reach says how many more tokens it needs;
//   - each row's switch says whether it shows on Today's (stored in the
//     picks' `rewards` list, lib/exploreHome.js; it shows there only while
//     the balance covers it).
// Nothing here writes to the database except through onUse.
//
//   rewards  -- the Reward List (lib/tokens.js fetchWishlistItems), or null
//               before it has loaded
//   balance  -- the token balance
//   onIds    -- ids of the rewards switched on for Today's
//   onToggle -- (rewardId) switches one on or off
//   onUse    -- (reward) asks to use it
//   using    -- id of the reward being used, or null (every pill waits)
//   show / onChangeShow (2026-12-10, step 3) -- what Today's shows of the
//               Rewards: 'rewards' (the switched-on ones), 'card' (one
//               "Rewards ready" card) or 'none'. The show-on-Today's
//               switches are there only with 'rewards'.

import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { router } from 'expo-router';
import { C, withAlpha } from '../lib/theme';
import { rewardCostText, rewardShortText } from './ExploreMyQuests';

const TEXT = '#685F58';
const CONTROL = '#756B63';
const LIGHTER = '#A69A8D';
const PILL_HEIGHT = 30;
const PILL_HIT_SLOP = { top: 7, bottom: 7 };
const SELECTED_TEXT = '#FFF8EC';

// The choice's three options, in this order.
export const SHOW_CHOICES = [
  { key: 'rewards', label: 'The rewards', a11y: "Show the rewards themselves on Today's" },
  { key: 'card', label: 'One card', a11y: "Show one Rewards ready card on Today's" },
  { key: 'none', label: 'Nothing', a11y: "Show nothing on Today's; the Rewards tab counter is enough" },
];

// Pure: how many rewards on the list the balance covers (the tab's badge).
export function usableRewardCount(rewards, balance) {
  const have = Number.isFinite(balance) ? balance : 0;
  return (Array.isArray(rewards) ? rewards : []).filter((r) => r && have >= (Number(r.cost) || 0)).length;
}

export default function ExploreRewards({
  rewards, balance, onIds = [], onToggle, onUse, using = null, show = 'card', onChangeShow,
}) {
  const switches = show === 'rewards';
  const list = Array.isArray(rewards) ? rewards : null;
  const have = Number.isFinite(balance) ? balance : 0;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Rewards</Text>
        <TouchableOpacity
          style={styles.chip}
          onPress={() => router.push('/wishlist')}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel="Reward List. Opens your Reward List."
        >
          <Text style={styles.chipText} maxFontSizeMultiplier={1.3}>Reward List ›</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.balance} maxFontSizeMultiplier={1.3}>
        {`Your tokens: ${have}`}
      </Text>

      <Text style={styles.choiceLabel} maxFontSizeMultiplier={1.3}>On Today's, show:</Text>
      <View style={styles.choiceRow} accessibilityRole="radiogroup">
        {SHOW_CHOICES.map((c) => {
          const selected = c.key === show;
          return (
            <TouchableOpacity
              key={c.key}
              style={[styles.choice, selected && styles.choiceSelected]}
              hitSlop={PILL_HIT_SLOP}
              onPress={() => onChangeShow && onChangeShow(c.key)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={c.a11y}
            >
              <Text style={[styles.choiceText, selected && styles.choiceTextSelected]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                {c.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {list && list.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>No rewards yet. Add some in your Reward List.</Text>
      )}
      {(list || []).map((r) => {
        const cost = Number(r.cost) || 0;
        const usable = have >= cost;
        const subtitle = usable ? rewardCostText(cost) : rewardShortText(cost - have);
        const on = onIds.includes(r.id);
        const busy = !!using;
        return (
          <View key={r.id} style={styles.row}>
            {switches ? (
            <TouchableOpacity
              style={styles.rowMain}
              onPress={() => onToggle && onToggle(r.id)}
              activeOpacity={0.7}
              accessibilityRole="switch"
              accessibilityLabel={`Show on Today's: ${r.label}, ${subtitle}`}
              accessibilityState={{ checked: on }}
            >
              <View style={styles.rowText}>
                <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{r.label}</Text>
                <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{subtitle}</Text>
              </View>
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Switch
                  value={on}
                  onValueChange={() => onToggle && onToggle(r.id)}
                  trackColor={{ false: withAlpha(LIGHTER, 0.5), true: CONTROL }}
                  thumbColor={C.card}
                />
              </View>
            </TouchableOpacity>
            ) : (
              <View style={styles.rowMain} accessible accessibilityLabel={`${r.label}, ${subtitle}`}>
                <View style={styles.rowText}>
                  <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{r.label}</Text>
                  <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{subtitle}</Text>
                </View>
              </View>
            )}
            {usable && (
              <TouchableOpacity
                style={[styles.usePill, busy && styles.usePillDisabled]}
                hitSlop={PILL_HIT_SLOP}
                onPress={busy ? undefined : () => onUse && onUse(r)}
                activeOpacity={busy ? 1 : 0.7}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                accessibilityLabel={`Use ${r.label}, ${rewardCostText(cost)}`}
              >
                <Text style={styles.usePillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>Use it</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
      {list && list.length > 0 && switches && (
        <Text style={styles.hint} maxFontSizeMultiplier={1.3}>
          Switch one on to show it on Today's while you have enough tokens.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  heading: {
    flex: 1, fontSize: 13, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6,
  },
  chip: {
    minHeight: 30, paddingHorizontal: 10, borderRadius: 15, justifyContent: 'center',
    borderWidth: 1, borderColor: withAlpha(CONTROL, 0.5), backgroundColor: C.card,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: CONTROL },
  balance: { fontSize: 14, fontWeight: '600', color: TEXT, marginBottom: 10 },
  none: { fontSize: 14, color: TEXT, marginBottom: 8 },
  // The choice: three equal outline pills (30dp, 7dp slop), the picked one
  // filled like the top tabs' selected segment.
  choiceLabel: { fontSize: 13, fontWeight: '600', color: CONTROL, marginBottom: 6 },
  choiceRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  choice: {
    flex: 1, minHeight: PILL_HEIGHT, borderRadius: PILL_HEIGHT / 2, borderWidth: 1, borderColor: CONTROL,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6,
  },
  choiceSelected: { backgroundColor: CONTROL },
  choiceText: { fontSize: 13, fontWeight: '700', color: CONTROL },
  choiceTextSelected: { color: SELECTED_TEXT },
  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 8,
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  rowText: { flex: 1 },
  rowName: { fontSize: 15, fontWeight: '700', color: TEXT },
  rowSub: { fontSize: 13, color: CONTROL, marginTop: 2 },
  usePill: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 14, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    borderColor: CONTROL, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  usePillDisabled: { opacity: 0.45 },
  usePillText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  hint: { fontSize: 13, color: CONTROL, marginTop: 2, marginBottom: 4 },
});
