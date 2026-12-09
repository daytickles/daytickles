// components/ExploreRewards.js
//
// TEMPORARY (closed testing) -- E&E Home, the "Rewards" top tab (moved out
// of Quests, 2026-12-10). Only shown while Tokens & Rewards is on
// (components/ExploreHome.js decides). The only place E&E shows rewards:
// Today's has none, and the tab's counter (R&R's CountBadge) says how many
// can be used now. With the token balance it lists the Reward List:
//   - first the rewards the balance covers, each with a "Use it" pill (the
//     parent's confirm + redeem), in the list's (cost) order;
//   - then the ones out of reach, dimmed, each saying how many more tokens
//     it needs (something to aim for), in the same order.
// Nothing here writes to the database except through onUse.
//
//   rewards  -- the Reward List (lib/tokens.js fetchWishlistItems), or null
//               before it has loaded
//   balance  -- the token balance
//   onUse    -- (reward) asks to use it
//   using    -- id of the reward being used, or null (every pill waits)

import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { C, withAlpha } from '../lib/theme';
import { rewardCostText, rewardShortText } from './ExploreMyQuests';

const TEXT = '#685F58';
const CONTROL = '#756B63';
const PILL_HEIGHT = 30;
const PILL_HIT_SLOP = { top: 7, bottom: 7 };

function costOf(r) {
  return Number(r?.cost) || 0;
}

// Pure: how many rewards on the list the balance covers (the tab's counter).
export function usableRewardCount(rewards, balance) {
  const have = Number.isFinite(balance) ? balance : 0;
  return (Array.isArray(rewards) ? rewards : []).filter((r) => r && have >= costOf(r)).length;
}

// Pure: { usable, later }: the rewards the balance covers, then the rest,
// each in the given order.
export function splitRewards(rewards, balance) {
  const have = Number.isFinite(balance) ? balance : 0;
  const list = (Array.isArray(rewards) ? rewards : []).filter((r) => r && typeof r.id === 'string');
  return { usable: list.filter((r) => have >= costOf(r)), later: list.filter((r) => have < costOf(r)) };
}

export default function ExploreRewards({ rewards, balance, onUse, using = null }) {
  const list = Array.isArray(rewards) ? rewards : null;
  const have = Number.isFinite(balance) ? balance : 0;
  const { usable, later } = splitRewards(list, have);
  const busy = !!using;

  function renderUsable(r) {
    const costText = rewardCostText(costOf(r));
    return (
      <View key={r.id} style={styles.row}>
        <View style={styles.rowText} accessible accessibilityLabel={`${r.label}, ${costText}`}>
          <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{r.label}</Text>
          <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{costText}</Text>
        </View>
        <TouchableOpacity
          style={[styles.usePill, busy && styles.usePillDisabled]}
          hitSlop={PILL_HIT_SLOP}
          onPress={busy ? undefined : () => onUse && onUse(r)}
          activeOpacity={busy ? 1 : 0.7}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          accessibilityLabel={`Use ${r.label}, ${costText}`}
        >
          <Text style={styles.usePillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>Use it</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function renderLater(r) {
    const shortText = rewardShortText(costOf(r) - have);
    return (
      <View key={r.id} style={[styles.row, styles.rowLater]} accessible accessibilityLabel={`${r.label}, ${shortText}`}>
        <View style={styles.rowText}>
          <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{r.label}</Text>
          <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{shortText}</Text>
        </View>
      </View>
    );
  }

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

      {list && list.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>No rewards yet. Add some in your Reward List.</Text>
      )}
      {list && list.length > 0 && usable.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>None you can use yet.</Text>
      )}
      {usable.map(renderUsable)}
      {later.map(renderLater)}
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
  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 8,
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8,
  },
  // Out of reach: the same row, dimmed.
  rowLater: { opacity: 0.55 },
  rowText: { flex: 1 },
  rowName: { fontSize: 15, fontWeight: '700', color: TEXT },
  rowSub: { fontSize: 13, color: CONTROL, marginTop: 2 },
  usePill: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 14, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    borderColor: CONTROL, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  usePillDisabled: { opacity: 0.45 },
  usePillText: { fontSize: 14, fontWeight: '700', color: CONTROL },
});
