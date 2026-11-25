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
// Add / Manage chips open the existing screens: Nudges & Notes (tab),
// New tracker, Your trackers, My Goals. Nothing here writes to the
// database.

import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { router } from 'expo-router';
import { C, withAlpha } from '../lib/theme';
import { useAuth } from '../contexts/AuthContext';
import { useGoalCap, goalLimitMessage } from '../lib/goalCap';
import { RNR_SLOT_LABELS } from '../lib/rnrs';
import {
  emptyPicks, picksFromItems, uniqueNudgeRows,
} from '../lib/exploreHome';
import { myQuestsNameFor } from '../lib/exploreSensePlan';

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

// R&R's pill height (lib/buttonSize.js BUTTON_HEIGHT, copied so the
// shared file isn't touched): 30dp, with 7dp of slop above and below
// inside a row at least 44dp tall.
const PIN_PILL_HEIGHT = 30;
const PIN_PILL_HIT_SLOP = { top: 7, bottom: 7 };

function PinPill({ label, a11yLabel, onPress }) {
  return (
    <TouchableOpacity
      style={styles.pinPill}
      hitSlop={PIN_PILL_HIT_SLOP}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
    >
      <Text style={styles.pinPillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

// A row that is not a switch: grey dot, name and subtitle, and on the
// right either a control (the Unpin pill) or the "Pinned" mark.
function PinnedRow({ name, subtitle, right, a11yLabel }) {
  return (
    <View style={styles.row} accessible={!right} accessibilityLabel={right ? undefined : a11yLabel}>
      <View style={styles.dot} />
      <View style={styles.rowText}>
        <Text style={styles.rowName} maxFontSizeMultiplier={1.3}>{name}</Text>
        {!!subtitle && <Text style={styles.rowSub} maxFontSizeMultiplier={1.3}>{subtitle}</Text>}
      </View>
      {right || (
        <View style={styles.pinnedMark}>
          <Text style={styles.pinnedMarkText} maxFontSizeMultiplier={1.3} numberOfLines={1}>Pinned</Text>
        </View>
      )}
    </View>
  );
}

// The Pinned section's subtitle for a pin's kind.
function pinnedSubtitle(kind) {
  if (kind === 'sense') return 'Tickle your senses · on Today\'s every day';
  if (kind === 'note') return 'Note · on Today\'s every day';
  return 'On Today\'s every day';
}

// placements: today's placements (useRnrDay). trackers / goals: lists
// (goals = active Goals). weekCounts: Map goalId -> this week's count.
// picks: stored picks or null. defaultItems: Today's list built with
// picks null. todayCount: how many items Today's shows now (Notes too).
// notes (optional): today's Notes; absent or empty = no Notes list.
// rewardsOn (optional, Tokens & Rewards on) + rewards (the Reward List,
// or null before it has loaded) + balance: a "Rewards" section after the
// Notes. Without rewardsOn there is no Rewards section at all.
// pinned (optional, Pins): Today's pinned cards' items (lib/explorePins.js
// buildPinnedItems: { id, pin, label }); with it, pinTargetFor(placement)
// -> { kind, id } or null, onPin(placement) and onUnpin(pinId); and
// (slice 2) onPinNote(note) for a Pin pill beside each Note; planMap (own
// sense ideas by placement id, removed ideas left out) and ownIdeas (their
// live words) for one row per own idea. onPin(placement, rowKey). Without
// `pinned` there are no pins here at all.
export default function ExploreMyQuests({
  placements, trackers, trackersState, goals, goalsState, weekCounts,
  picks, defaultItems, todayCount, onChangePicks, notes,
  rewards, rewardsOn, balance,
  pinned, pinTargetFor, onPin, onUnpin, onPinNote, planMap, ownIdeas,
}) {
  // The Goals screen's own cap (lib/goalCap.js), for the limit line under
  // "+ Add a Goal". goals are the active Goals ExploreHome loaded.
  const { profile } = useAuth();
  const { cap: goalCap, ready: goalCapReady } = useGoalCap(profile);
  const effective = picks || picksFromItems(defaultItems);

  const nudgeRows = uniqueNudgeRows(placements, planMap);
  const trackerRows = trackersState === 'loaded' ? trackers : [];
  const goalRows = goals || [];
  const pinsOn = Array.isArray(pinned);
  const pinnedIds = new Set(pinsOn ? pinned.map((item) => item.pin?.id).filter(Boolean) : []);

  // Pins: the "Pinned" section (every pin, placed today or not), each with
  // an Unpin pill. Nothing when there are no pins.
  function renderPinnedSection() {
    if (!pinsOn || pinned.length === 0) return null;
    return (
      <>
        <SectionHead title="Pinned" />
        {pinned.map((item) => (
          <PinnedRow
            key={item.id}
            name={item.label}
            subtitle={pinnedSubtitle(item.pin?.kind)}
            right={(
              <PinPill
                label="Unpin"
                a11yLabel={`Unpin ${item.label}`}
                onPress={() => onUnpin && onUnpin(item.pin.id)}
              />
            )}
          />
        ))}
      </>
    );
  }

  // Slice 2: one Note row. With pins: a pinned Note ('note:<id>', see
  // lib/explorePins.js notePinId) shows "Pinned" and no switch; with
  // onPinNote the others get a "Pin" pill beside the row. Without pins it
  // is exactly the row HEAD drew.
  function renderNoteRow(n) {
    const words = n.note_text || '';
    const subtitle = `${RNR_SLOT_LABELS[n.slot] || ''} · on today`;
    const row = (extra) => (
      <PickRow
        key={n.id}
        name={words}
        subtitle={subtitle}
        on={(effective.notes || []).includes(n.id)}
        onToggle={() => toggle('notes', n.id)}
        a11yLabel={`Show Note on Today's: ${words}`}
        {...(extra ? { style: extra } : {})}
      />
    );
    if (!pinsOn) return row();
    if (pinnedIds.has(`note:${n.id}`)) {
      return <PinnedRow key={n.id} name={words} subtitle={subtitle} a11yLabel={`${words}, pinned`} />;
    }
    if (!onPinNote) return row();
    return (
      <View key={n.id} style={styles.pinWrap}>
        {row(styles.rowInWrap)}
        <PinPill
          label="Pin"
          a11yLabel={`Pin ${words}: show on Today's every day`}
          onPress={() => onPinNote(n)}
        />
      </View>
    );
  }

  // One nudge row. With pins: a pinned identity shows "Pinned" and no
  // switch; a pinnable one gets a "Pin" pill beside the row.
  // An own sense idea's row ('own:<id>', only with planMap): its live words
  // (ownIdeas), else the words the plan map kept.
  function ownRowName(key, placement) {
    const ownId = key.slice('own:'.length);
    const live = Array.isArray(ownIdeas) ? ownIdeas.find((o) => o && o.id === ownId) : null;
    return live?.text || planMap?.[placement.id]?.text || '';
  }

  function renderNudgeRow({ key, placement }) {
    const ownRow = typeof key === 'string' && key.startsWith('own:');
    const name = (ownRow ? ownRowName(key, placement) : myQuestsNameFor(placement)) || '';
    const subtitle = `${RNR_SLOT_LABELS[placement.slot] || ''} · on today`;
    // Without an extra style the row is exactly the one HEAD rendered. Its
    // switch is the row key (the tile identity, or 'own:<id>' for an own
    // idea).
    const row = (extra) => (
      <PickRow
        key={key}
        name={name}
        subtitle={subtitle}
        on={effective.nudges.includes(key)}
        onToggle={() => toggle('nudges', key)}
        {...(extra ? { style: extra } : {})}
      />
    );
    if (!pinsOn) return row();
    if (pinnedIds.has(key)) {
      return <PinnedRow key={key} name={name} subtitle={subtitle} a11yLabel={`${name}, pinned`} />;
    }
    const canPin = ownRow || !!(pinTargetFor && pinTargetFor(placement));
    if (!canPin) return row();
    return (
      <View key={key} style={styles.pinWrap}>
        {row(styles.rowInWrap)}
        <PinPill
          label="Pin"
          a11yLabel={`Pin ${name}: show on Today's every day`}
          onPress={() => onPin && onPin(placement, key)}
        />
      </View>
    );
  }

  function toggle(kind, id) {
    const base = picks ? picks : effective;
    const list = base[kind] || [];
    const isOn = list.includes(id);
    const next = { ...emptyPicks(), ...base, [kind]: isOn ? list.filter((v) => v !== id) : [...list, id] };
    onChangePicks(next);
  }

  // Rewards (Reward List): the ones affordable now, plus any already
  // switched on (so one out of reach can still be switched off), in the
  // list's cost order. Only while Tokens & Rewards is on; nothing until
  // the list has loaded.
  function renderRewards() {
    const list = Array.isArray(rewards) ? rewards : null;
    const have = Number.isFinite(balance) ? balance : 0;
    const onIds = effective.rewards || [];
    const rows = (list || []).filter((r) => r && (r.cost <= have || onIds.includes(r.id)));
    return (
      <>
        <SectionHead title="Rewards">
          <Chip label="Reward List ›" a11yLabel="Reward List. Opens your Reward List." onPress={() => router.push('/wishlist')} />
        </SectionHead>
        {list && list.length === 0 && (
          <Text style={styles.none} maxFontSizeMultiplier={1.3}>No rewards yet.</Text>
        )}
        {list && list.length > 0 && rows.length === 0 && (
          <Text style={styles.none} maxFontSizeMultiplier={1.3}>{`None you can use yet. Your tokens: ${have}.`}</Text>
        )}
        {rows.map((r) => {
          const short = r.cost - have;
          const subtitle = short > 0 ? rewardShortText(short) : rewardCostText(r.cost);
          return (
            <PickRow
              key={r.id}
              name={r.label}
              subtitle={subtitle}
              on={onIds.includes(r.id)}
              onToggle={() => toggle('rewards', r.id)}
              a11yLabel={`Show Reward on Today's: ${r.label}, ${subtitle}`}
            />
          );
        })}
      </>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Tickle your Zest</Text>
      <View style={styles.introRow}>
        <Text style={styles.intro} maxFontSizeMultiplier={1.3}>Pick what shows on Today</Text>
        <View style={styles.pill} accessible accessibilityLabel={`${todayCount} on today`}>
          <Text style={styles.pillText} maxFontSizeMultiplier={1.3}>{`${todayCount} on today`}</Text>
        </View>
      </View>

      {renderPinnedSection()}

      <SectionHead title="Nudges">
        <Chip label="Plan nudges ›" a11yLabel="Plan nudges. Opens Nudges & Notes." onPress={() => router.navigate('/rnrs')} />
      </SectionHead>
      {nudgeRows.length === 0 ? (
        <Text style={styles.none} maxFontSizeMultiplier={1.3}>No nudges planned for today. Plan one in Nudges & Notes.</Text>
      ) : nudgeRows.map(renderNudgeRow)}

      {Array.isArray(notes) && notes.length > 0 && (
        <>
          <SectionHead title="Notes" />
          {notes.map(renderNoteRow)}
        </>
      )}

      {rewardsOn && renderRewards()}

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
  // Pins: [row flex 1][Pin pill] in a row at least 56dp tall, so the
  // pill's 7dp slop stays inside it.
  pinWrap: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  rowInWrap: { flex: 1, marginBottom: 0 },
  pinPill: {
    minHeight: PIN_PILL_HEIGHT, paddingHorizontal: 14, borderRadius: PIN_PILL_HEIGHT / 2, borderWidth: 1,
    borderColor: CONTROL, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center',
    marginLeft: 8, flexShrink: 0,
  },
  pinPillText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  pinnedMark: {
    backgroundColor: PILL_BG, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 0,
  },
  pinnedMarkText: { fontSize: 12, fontWeight: '700', color: CONTROL },
  footer: { fontSize: 13, color: CONTROL, textAlign: 'center', marginTop: 16 },
});
