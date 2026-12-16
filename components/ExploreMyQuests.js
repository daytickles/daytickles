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
// the change. No limit: the tester switches on as many as they like.
//
// Notes (lib/rnrNotes.js, read by ExploreHome for today): when today has
// any, a "Notes" list under the Nudges, one switch per Note (picked by the
// Note's id). A Note counts toward nothing; it only shows on Today's.
//
// Rewards (the Reward List, while Tokens & Rewards is on): a "Rewards"
// list after the Notes with the rewards affordable now plus any already
// switched on, one switch each (picked by the reward's id). A switched-on
// reward shows on Today's with a "Use it" button; it counts toward
// nothing else.
//
// Planned "Tickle your senses" ideas (lib/exploreSensePlan.js) are nudges
// too: one row per built-in idea (its words). Without planMap all own ideas
// of one sense share one row, "Your own <Sense> ideas" (one tile
// identity); with planMap (Explore Home) each own idea is its own row with
// its words, its own switch ('own:<own idea id>') and its own Pin pill.
// A nudged idea starts off: it is on Today's only once switched on (or
// pinned).
//
// Pins (optional props, lib/explorePins.js; without them nothing here
// changes): a "Pinned" section at the top lists every pin with an "Unpin"
// pill; a pinned nudge's own row shows "Pinned" and no switch (its pinned
// card is what shows on Today's); other pinnable rows get a "Pin" pill
// beside the row (not inside the switch). Own sense ideas can't be pinned
// yet.
//
// Slice 3 (Pinned N&N's) replaces the Nudges, Notes and Pinned lists
// above: everything planned in Nudges & Notes is on Today's by itself,
// and "Pinned N&N's" lists the pins (made with "Pin" on a Nudges & Notes
// card), each with a switch for TODAY and an Unpin pill. The paragraphs
// about Notes, nudge switches and Pin pills describe slice 2.
//
// Quests tabs (2026-12-05): the tab is called "Quests" in the UI, and its
// lists sit under their own row of tabs (QUEST_CHIPS): Nudges & Notes
// (Pinned N&N's + the midnight line), Goals, Trackers. One list shows at
// a time. 2026-12-10: Rewards moved to Home's top tabs
// (components/ExploreRewards.js); the paragraph about Rewards above
// describes the old Quests list.
//
// Add / Manage chips open the existing screens: Nudges & Notes (tab),
// New tracker, Your trackers, My Goals. Nothing here writes to the
// database.

import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { C, withAlpha } from '../lib/theme';
import { useAuth } from '../contexts/AuthContext';
import { useGoalCap, goalLimitMessage } from '../lib/goalCap';
import { RNR_SLOT_LABELS } from '../lib/rnrs';
import { shortDayLabel } from '../lib/explorePins';
import { emptyPicks, picksFromItems } from '../lib/exploreHome';
import ExploreTodayChips from './ExploreTodayChips';
import HintCard, { HINT_SPACING } from './HintCard';

// Quests' own row of tabs, in Today's order, in Today's chip style
// (components/ExploreTodayChips.js). The count after each name is how
// many that tab lists.
// The Quests hint waits for Quick start (lib/hints.js waitFor).
const QUICK_START_FIRST = ['quests-quick-start'];

const QUEST_CHIPS = [
  // Short, so all four fit on a 360dp phone.
  { key: 'nudges', label: "N&N's", counted: true },
  // Sense ideas saved with "Later" (2026-12-10).
  { key: 'sense', label: 'Sense', counted: true },
  { key: 'goals', label: 'Goals', counted: true },
  { key: 'trackers', label: 'Trackers', counted: true },
];

const TEXT = '#685F58';
const CONTROL = '#756B63';
const LIGHTER = '#A69A8D';
const PILL_BG = '#F3E8D6';

// "1 token" / "<n> tokens", and "<N> more tokens to go" (Rewards).
export function rewardCostText(n) {
  return `${n} ${n === 1 ? 'token' : 'tokens'}`;
}
export function rewardShortText(n) {
  return `${n} more ${n === 1 ? 'token' : 'tokens'} to go`;
}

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
// style (optional, Pins): an extra style last, only when given.
function PickRow({ name, subtitle, on, disabled, onToggle, a11yLabel, style }) {
  return (
    <TouchableOpacity
      style={style ? [styles.row, disabled && styles.rowDisabled, style] : [styles.row, disabled && styles.rowDisabled]}
      onPress={disabled ? undefined : onToggle}
      activeOpacity={disabled ? 1 : 0.7}
      accessibilityRole="switch"
      accessibilityLabel={a11yLabel || `${name}, show on Today`}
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

// Slice 3: one Pinned N&N's card. The left part (dot, words, switch) is
// the switch for touch and TalkBack, like PickRow, dimmed when locked or
// gone; a small x at the right end of the same card takes it off Quests
// (24dp circle, 44dp to tap) and is never dimmed.
const X_SLOP = { top: 10, bottom: 10, left: 10, right: 10 };
function ShelfRow({ name, subtitle, on, disabled, onToggle, onRemove, a11yLabel, removeLabel }) {
  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={[styles.shelfMain, disabled && styles.rowDisabled]}
        onPress={disabled ? undefined : onToggle}
        activeOpacity={disabled ? 1 : 0.7}
        accessibilityRole="switch"
        accessibilityLabel={a11yLabel}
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
      {/* A permanent row (onRemove null) can't be taken off: the same
          space stays empty, so every switch lines up. */}
      {onRemove ? (
        <TouchableOpacity
          style={styles.xButton}
          hitSlop={X_SLOP}
          onPress={onRemove}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
        >
          <Ionicons name="close" size={16} color={CONTROL} />
        </TouchableOpacity>
      ) : <View style={[styles.xButton, styles.xSpace]} importantForAccessibility="no" />}
    </View>
  );
}

// Slice 3: a Pinned N&N's row's subtitle: Note or not, its part of the
// day, and what today holds.
// A Sense row (2026-12-10) has no part of the day until it is switched
// on: then the part picked for today's copy.
// day (2026-12-17): 'today' or 'tomorrow' (Quests' Today | Tomorrow).
function shelfSubtitle(item, day = 'today') {
  if (item.autoDaily) return `Every day · ${RNR_SLOT_LABELS[item.slot] || 'Any time'} · on tomorrow by itself`;
  if (item.pin?.kind === 'sense') {
    const todaySlot = RNR_SLOT_LABELS[item.copies?.[0]?.placement?.slot];
    if (!item.known) return 'Can no longer be used';
    if (item.locked) return `${todaySlot ? `${todaySlot} · ` : ''}done ${day}`;
    return item.on ? `${todaySlot ? `${todaySlot} · ` : ''}on ${day}` : `Off ${day}`;
  }
  const part = RNR_SLOT_LABELS[item.slot] || 'Any time';
  const state = !item.known ? 'can no longer be used' : item.locked ? `done ${day}` : item.on ? `on ${day}` : `off ${day}`;
  // The permanent N&N's (2026-12-17): the daily ones say so.
  if (item.pin?.permanent) return `${item.pin.daily ? 'Every day · ' : ''}${part} · ${state}`;
  return `${item.pin?.kind === 'note' ? 'Note · ' : ''}${part} · ${state}`;
}

// trackers / goals: lists (goals = active Goals). weekCounts: Map
// goalId -> this week's count. picks: stored picks or null. defaultItems:
// Today's list built with picks null.
// Slice 3 (Pinned N&N's): shelf (lib/explorePins.js buildShelfItems, or
// null before the pins are read), onToggleShelf(item) and onUnpin(pinId).
// Every nudge and Note planned for today is on Today's by itself, so
// there are no switches for them here any more; a pin (made with "Pin" on
// Nudges & Notes) has a switch for TODAY and an Unpin pill.
export default function ExploreMyQuests({
  trackers, trackersState, goals, goalsState, weekCounts,
  picks, defaultItems, onChangePicks,
  shelf, onToggleShelf, onUnpin, onOpenSense,
  questsDay = 'today', onChangeQuestsDay, senseComingUp = [],
}) {
  const day = questsDay === 'tomorrow' ? 'tomorrow' : 'today';
  // The Goals screen's own cap (lib/goalCap.js), for the limit line under
  // "+ Add a Goal". goals are the active Goals ExploreHome loaded.
  const { profile } = useAuth();
  const { cap: goalCap, ready: goalCapReady } = useGoalCap(profile);
  const effective = picks || picksFromItems(defaultItems);

  const trackerRows = trackersState === 'loaded' ? trackers : [];
  const goalRows = goals || [];

  // The selected tab; Nudges & Notes each time Quests opens. (Rewards
  // moved to the top tabs, components/ExploreRewards.js, 2026-12-10.)
  const [chip, setChip] = useState('nudges');
  const chips = QUEST_CHIPS;
  const shown = chips.some((c) => c.key === chip) ? chip : 'nudges';
  // The pins split in two (2026-12-10): sense ideas under Sense, the
  // rest (nudges, Notes) under N&N's.
  const nnShelf = Array.isArray(shelf) ? shelf.filter((i) => i.pin?.kind !== 'sense') : null;
  const senseShelf = Array.isArray(shelf) ? shelf.filter((i) => i.pin?.kind === 'sense') : null;
  const chipCounts = {
    nudges: nnShelf ? nnShelf.length : 0,
    sense: senseShelf ? senseShelf.length : 0,
    goals: goalRows.length,
    trackers: trackerRows.length,
  };

  // One Pinned N&N's row: the switch row (today only; locked on once done,
  // none when its source is gone) with an Unpin pill beside it.
  function renderShelfRow(item) {
    const subtitle = shelfSubtitle(item, day);
    return (
      <ShelfRow
        key={item.id}
        name={item.label}
        subtitle={subtitle}
        on={item.on}
        disabled={item.locked || !item.known}
        onToggle={() => onToggleShelf && onToggleShelf(item)}
        onRemove={item.pin?.permanent ? null : () => onUnpin && onUnpin(item.pin.id)}
        a11yLabel={`${item.label}, on Today's ${day}`}
        removeLabel={`Take ${item.label} off Quests`}
      />
    );
  }

  function toggle(kind, id) {
    const base = picks ? picks : effective;
    const list = base[kind] || [];
    const isOn = list.includes(id);
    const next = { ...emptyPicks(), ...base, [kind]: isOn ? list.filter((v) => v !== id) : [...list, id] };
    onChangePicks(next);
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Daily quest planner</Text>
      <HintCard hintKey="quests-tab" userId={profile?.id} mode="explore" pointerAlign="left" style={HINT_SPACING} waitFor={QUICK_START_FIRST} />

      <View style={styles.chipsRow}>
        <ExploreTodayChips selected={shown} onSelect={setChip} counts={chipCounts} chips={chips} />
      </View>
      {/* Quick start (2026-12-10): first open of E&E starts here; points up
          at N&N's (the first chip). */}
      <HintCard hintKey="quests-quick-start" userId={profile?.id} mode="explore" pointer="up" pointerAlign="left" style={styles.quickStart} />

      {/* TEMP Explore (2026-12-17): which day the switches below are for. */}
      {(shown === 'nudges' || shown === 'sense') && onChangeQuestsDay && (
        <View style={styles.dayRow} accessibilityRole="radiogroup">
          {['today', 'tomorrow'].map((d) => (
            <TouchableOpacity
              key={d}
              onPress={() => onChangeQuestsDay(d)}
              hitSlop={{ top: 7, bottom: 7 }}
              style={[styles.dayPill, day === d && styles.dayPillOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: day === d }}
              accessibilityLabel={d === 'today' ? 'Today: switches put things on today' : 'Tomorrow: switches put things on tomorrow'}
            >
              <Text style={[styles.dayText, day === d && styles.dayTextOn]} maxFontSizeMultiplier={1.3}>
                {d === 'today' ? 'Today' : 'Tomorrow'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {shown === 'nudges' && (<>
      <SectionHead title="Pinned N&N's">
        <Chip label="Nudges & Notes ›" a11yLabel="Opens Nudges & Notes" onPress={() => router.navigate('/rnrs')} />
      </SectionHead>
      {nnShelf && nnShelf.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>
          Nothing here yet. Add a Nudge in Nudges & Notes, or tap Quest on a card there, to keep it here.
        </Text>
      )}
      {nnShelf && nnShelf.map(renderShelfRow)}
      {nnShelf && nnShelf.length > 0 && (
        <Text style={styles.hint} maxFontSizeMultiplier={1.3}>
          {day === 'tomorrow'
            ? "Switch one on to put it on tomorrow. In the morning it is on Today's, ready."
            : "Switch one on to put it on today. Everything planned in Nudges & Notes shows on Today's by itself."}
        </Text>
      )}

      <Text style={styles.footer} maxFontSizeMultiplier={1.3}>
        Anything you don't do drops off at midnight. Never marked as missed.
      </Text>
      </>)}

      {shown === 'sense' && (<>
      <SectionHead title="Sense ideas">
        {onOpenSense && <Chip label="Sense ›" a11yLabel="Opens the Sense tab" onPress={onOpenSense} />}
      </SectionHead>
      {senseShelf && senseShelf.length === 0 && (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>
          Nothing here yet. Tap Quest on an idea in Sense to keep it here.
        </Text>
      )}
      {senseShelf && senseShelf.map(renderShelfRow)}
      {/* TEMP Explore (2026-12-17): ideas Quested "On a date", until then. */}
      {senseComingUp.length > 0 && (<>
        <Text style={styles.soonHead} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Coming up</Text>
        {senseComingUp.map((row) => (
          <View key={row.id} style={styles.soonRow}>
            <Ionicons name="calendar-outline" size={14} color={CONTROL} />
            <View style={styles.soonText}>
              <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{row.label}</Text>
              <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{`On Quests on ${shortDayLabel(row.date)}`}</Text>
            </View>
            <TouchableOpacity
              onPress={() => onUnpin && onUnpin(row.pin.id)}
              hitSlop={{ top: 7, bottom: 7 }}
              style={styles.soonRemove}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${row.label}, planned for ${shortDayLabel(row.date)}`}
            >
              <Text style={styles.soonRemoveText} maxFontSizeMultiplier={1.3}>Remove</Text>
            </TouchableOpacity>
          </View>
        ))}
      </>)}
      {senseShelf && senseShelf.length > 0 && (
        <Text style={styles.hint} maxFontSizeMultiplier={1.3}>
          {day === 'tomorrow'
            ? "Switch one on and pick a time of day to put it on tomorrow's Nudges & Notes."
            : "Switch one on and pick a time of day to put it on Today's, under Nudges & Notes. For today only."}
        </Text>
      )}
      </>)}

      {shown === 'trackers' && (<>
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
      </>)}

      {shown === 'goals' && (<>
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
      </>)}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  heading: { fontSize: 13, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6 },

  // Straight under the heading: -10 leaves the same 4dp Today's has
  // between "Tickle your day" and its tabs (the row's own 14dp of touch
  // room sits above its chips).
  chipsRow: { marginTop: -10 },
  // TEMP Explore (2026-12-17): Today | Tomorrow, and Sense's Coming up.
  dayRow: { flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 10 },
  dayPill: {
    minHeight: 30, paddingHorizontal: 14, borderRadius: 15, borderWidth: 1, borderColor: CONTROL,
    alignItems: 'center', justifyContent: 'center',
  },
  dayPillOn: { backgroundColor: CONTROL },
  dayText: { fontSize: 13, fontWeight: '700', color: CONTROL },
  dayTextOn: { color: C.card },
  soonHead: { fontSize: 14, fontWeight: '700', color: TEXT, marginTop: 10, marginBottom: 6 },
  soonRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, marginBottom: 6,
    borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: withAlpha(CONTROL, 0.6), backgroundColor: C.card,
  },
  soonText: { flex: 1 },
  soonRemove: { minHeight: 30, paddingHorizontal: 10, justifyContent: 'center' },
  soonRemoveText: { fontSize: 13, fontWeight: '700', color: CONTROL },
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
  quickStart: { marginTop: 10, marginBottom: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: LIGHTER, flexShrink: 0 },
  rowText: { flex: 1 },
  rowName: { fontSize: 15, fontWeight: '700', color: TEXT },
  rowSub: { fontSize: 13, color: CONTROL, marginTop: 2 },
  none: { fontSize: 14, color: TEXT, marginBottom: 8 },
  // Slice 3 ShelfRow: the switch part fills the card; the x sits at its
  // right end, 6dp after the switch.
  shelfMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  xButton: {
    width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PILL_BG, marginLeft: -4, flexShrink: 0,
  },
  xSpace: { backgroundColor: 'transparent' },
  hint: { fontSize: 13, color: CONTROL, marginTop: 2, marginBottom: 4 },
  footer: { fontSize: 13, color: CONTROL, textAlign: 'center', marginTop: 16 },
});
