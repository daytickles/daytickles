// components/ExploreMyQuests.js
//
// TEMPORARY (closed testing) -- Explore Home, slice 2: the "My quests"
// tab (board G5b). Pick what shows on Today: today's placed nudges, the
// user's trackers and Goals with a weekly target, each with a switch.
// Picks are stored on this phone (lib/exploreHome.js); the parent
// (components/ExploreHome.js) owns them and passes onChangePicks.
//
// Before the first change (picks null), the switches show what Today's
// shows by default; the first change stores that as picks, then applies
// the change. At most TODAY_MAX switched on: a 6th is refused, with a
// line under the pill that is also announced.
//
// Add / Manage chips open the existing screens: Nudges & Notes (tab),
// New tracker, Your trackers, My Goals. Nothing here writes to the
// database.

import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, AccessibilityInfo } from 'react-native';
import { router } from 'expo-router';
import { C, withAlpha } from '../lib/theme';
import { useAuth } from '../contexts/AuthContext';
import { useGoalCap, goalLimitMessage } from '../lib/goalCap';
import { RNR_SLOT_LABELS } from '../lib/rnrs';
import {
  TODAY_MAX, emptyPicks, picksFromItems, uniqueNudgeRows, nudgeIdentity,
} from '../lib/exploreHome';

const TEXT = '#685F58';
const CONTROL = '#756B63';
const LIGHTER = '#A69A8D';
const PILL_BG = '#F3E8D6';
const LIMIT_LINE = 'Up to 5 on Today. Switch one off first.';

function trackerSubtitle(t) {
  if (t.method === 'words') return 'Words';
  if (t.method === 'scale') return 'Scale 0 to 10';
  return t.unit ? `An amount (${t.unit})` : 'An amount';
}

function Chip({ label, a11yLabel, onPress }) {
  return (
    <TouchableOpacity
      style={styles.chip}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel || label}
    >
      <Text style={styles.chipText} maxFontSizeMultiplier={1.3}>{label}</Text>
    </TouchableOpacity>
  );
}

function SectionHead({ title, children }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{title}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

// One row: grey dot, name and subtitle, switch. The whole row is the
// switch for touch and TalkBack (at least 44dp tall); the Switch inside
// is only the picture of it.
function PickRow({ name, subtitle, on, disabled, onToggle }) {
  return (
    <TouchableOpacity
      style={[styles.row, disabled && styles.rowDisabled]}
      onPress={disabled ? undefined : onToggle}
      activeOpacity={disabled ? 1 : 0.7}
      accessibilityRole="switch"
      accessibilityLabel={`${name}, show on Today`}
      accessibilityHint={disabled ? subtitle : undefined}
      accessibilityState={{ checked: on, disabled: !!disabled }}
    >
      <View style={styles.dot} />
      <View style={styles.rowText}>
        <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{name}</Text>
        {!!subtitle && <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{subtitle}</Text>}
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch
          value={on}
          disabled={!!disabled}
          onValueChange={disabled ? undefined : onToggle}
          trackColor={{ false: withAlpha(LIGHTER, 0.5), true: CONTROL }}
          thumbColor={C.card}
        />
      </View>
    </TouchableOpacity>
  );
}

// placements: today's placements (useRnrDay). trackers / goals: lists
// (goals = active Goals). weekCounts: Map goalId -> this week's count.
// picks: stored picks or null. defaultItems: Today's list built with
// picks null. todayCount: how many items Today's shows now.
export default function ExploreMyQuests({
  placements, trackers, trackersState, goals, goalsState, weekCounts,
  picks, defaultItems, todayCount, onChangePicks,
}) {
  const [limitShown, setLimitShown] = useState(false);
  // The Goals screen's own cap (lib/goalCap.js), for the limit line under
  // "+ Add a Goal". goals are the active Goals ExploreHome loaded.
  const { profile } = useAuth();
  const { cap: goalCap, ready: goalCapReady } = useGoalCap(profile);
  const effective = picks || picksFromItems(defaultItems);

  const nudgeRows = uniqueNudgeRows(placements);
  const trackerRows = trackersState === 'loaded' ? trackers : [];
  const goalRows = goals || [];

  // Switched on among the rows on screen (a pick for something not here
  // today doesn't count against the limit).
  const onCount =
    nudgeRows.filter((r) => effective.nudges.includes(r.key)).length +
    trackerRows.filter((t) => effective.trackers.includes(t.id)).length +
    goalRows.filter((g) => g.weekly_target && effective.goals.includes(g.id)).length;

  function toggle(kind, id) {
    const base = picks ? picks : effective;
    const list = base[kind] || [];
    const isOn = list.includes(id);
    if (!isOn && onCount >= TODAY_MAX) {
      setLimitShown(true);
      AccessibilityInfo.announceForAccessibility(LIMIT_LINE);
      return;
    }
    setLimitShown(false);
    const next = { ...emptyPicks(), ...base, [kind]: isOn ? list.filter((v) => v !== id) : [...list, id] };
    onChangePicks(next);
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Tickle your Zest</Text>
      <View style={styles.introRow}>
        <Text style={styles.intro} maxFontSizeMultiplier={1.3}>Pick what shows on Today</Text>
        <View style={styles.pill} accessible accessibilityLabel={`${todayCount} on today, up to ${TODAY_MAX}`}>
          <Text style={styles.pillText} maxFontSizeMultiplier={1.3}>{`${todayCount} on today · up to ${TODAY_MAX}`}</Text>
        </View>
      </View>
      {limitShown && <Text style={styles.limit} maxFontSizeMultiplier={1.3}>{LIMIT_LINE}</Text>}

      <SectionHead title="Nudges">
        <Chip label="Plan nudges ›" a11yLabel="Plan nudges. Opens Nudges & Notes." onPress={() => router.navigate('/rnrs')} />
      </SectionHead>
      {nudgeRows.length === 0 ? (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>No nudges planned for today. Plan one in Nudges & Notes.</Text>
      ) : nudgeRows.map(({ key, placement }) => (
        <PickRow
          key={key}
          name={placement.label || ''}
          subtitle={`${RNR_SLOT_LABELS[placement.slot] || ''} · on today`}
          on={effective.nudges.includes(nudgeIdentity(placement))}
          onToggle={() => toggle('nudges', key)}
        />
      ))}

      <SectionHead title="Trackers">
        <Chip label="+ New tracker" onPress={() => router.push('/tracker-new')} />
        <Chip label="Manage" a11yLabel="Manage trackers" onPress={() => router.push('/trackers')} />
      </SectionHead>
      {trackersState === 'loaded' && trackerRows.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>No trackers yet.</Text>
      )}
      {trackersState === 'error' && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>Couldn't load your trackers right now.</Text>
      )}
      {trackerRows.map((t) => (
        <PickRow
          key={t.id}
          name={t.name}
          subtitle={trackerSubtitle(t)}
          on={effective.trackers.includes(t.id)}
          onToggle={() => toggle('trackers', t.id)}
        />
      ))}

      <SectionHead title="Goal steps">
        <Chip label="+ Add a Goal" onPress={() => router.push('/goals')} />
        <Chip label="Manage" a11yLabel="Manage Goals" onPress={() => router.push('/goals')} />
      </SectionHead>
      {/* At the cap: the same line the Goals screen shows. Only once the
          Goals have loaded and the cap is known. */}
      {goalsState === 'loaded' && goalCapReady && goalRows.length >= goalCap && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>{goalLimitMessage(goalCap)}</Text>
      )}
      {goalsState === 'loaded' && goalRows.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>No Goals yet.</Text>
      )}
      {goalsState === 'error' && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>Couldn't load your Goals right now.</Text>
      )}
      {goalRows.map((g) => (g.weekly_target ? (
        <PickRow
          key={g.id}
          name={g.label}
          subtitle={`Weekly target ${g.weekly_target} · ${weekCounts.get(g.id) || 0} so far`}
          on={effective.goals.includes(g.id)}
          onToggle={() => toggle('goals', g.id)}
        />
      ) : (
        <PickRow
          key={g.id}
          name={g.label}
          subtitle="Add a weekly target in My Goals"
          on={false}
          disabled
        />
      )))}

      <Text style={styles.footer} maxFontSizeMultiplier={1.3}>
        Anything you don't do drops off at midnight. Never marked as missed.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  heading: { fontSize: 13, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6 },
  introRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  intro: { flex: 1, minWidth: 140, fontSize: 15, fontWeight: '700', color: TEXT },
  pill: { backgroundColor: PILL_BG, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 'auto' },
  pillText: { fontSize: 12, fontWeight: '700', color: CONTROL },
  limit: { fontSize: 13, color: TEXT, marginTop: 6 },

  sectionHead: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8,
    marginTop: 18, marginBottom: 6,
  },
  sectionTitle: { flex: 1, minWidth: 90, fontSize: 15, fontWeight: '700', color: TEXT },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 30, paddingHorizontal: 10, borderRadius: 15, justifyContent: 'center',
    borderWidth: 1, borderColor: withAlpha(CONTROL, 0.5), backgroundColor: C.card,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: CONTROL },

  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 10,
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8,
  },
  rowDisabled: { opacity: 0.5 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: LIGHTER, flexShrink: 0 },
  rowText: { flex: 1 },
  rowName: { fontSize: 15, fontWeight: '700', color: TEXT },
  rowSub: { fontSize: 13, color: CONTROL, marginTop: 2 },
  none: { fontSize: 14, color: TEXT, marginBottom: 8 },
  footer: { fontSize: 13, color: CONTROL, textAlign: 'center', marginTop: 16 },
});
