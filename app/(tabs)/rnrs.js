import { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { C, withAlpha, NATURE_LABELS } from '../../lib/theme';
// TEMP Explore wording - remove before production.
import { useExploreMode } from '../../lib/modeChoice';
import HintCard, { HINT_SPACING } from '../../components/HintCard';
import { EXPLORE_VIBE_LABELS } from '../../lib/vibeProgress';
import { localDateString, parseLocalDateString, toLocalDateString } from '../../lib/week';
import { RNR_SLOTS, RNR_SLOT_LABELS, fetchMyTiles } from '../../lib/rnrs';
// TEMP Explore Pinned N&N's - remove before production.
import {
  pinItem, addNudgeToQuests, unpinItem, buildShelfItems, buildComingUp, isPlacementPinned, pinTargetForPlacement,
  pinForNote, notePinId,
} from '../../lib/explorePins';
// Own sense ideas live on the server (0095, 2026-12-18).
import { loadOwnIdeas } from '../../lib/exploreSenseStore';
// Quests pins live on the server (0095, slice 3, 2026-12-18).
import { loadPins, savePins } from '../../lib/explorePinsStore';
import { useRnrDay } from '../../lib/useRnrDay';
// TEMP Explore "Tickle your senses" planned ideas - remove before production.
import { isSensePlacement, senseLabelFor, senseIdeaParamFor, loadSensePlan, planMapWithServerWords } from '../../lib/exploreSensePlan';
// TEMP Explore: E&E's toast grey (instead of the brown) - remove before production.
import { EXPLORE_TOAST_COLOUR } from '../../lib/exploreVibeColours';
import { fetchDayNotes, addNote, setNoteDone, deleteNote } from '../../lib/rnrNotes';
import { BUTTON_HEIGHT, BUTTON_HIT_SLOP, BUTTON_RADIUS } from '../../lib/buttonSize';
import CornerNav from '../../components/CornerNav';
import WallpaperBackground from '../../components/WallpaperBackground';
import RnrTile from '../../components/RnrTile';
import RnrMoveChooser from '../../components/RnrMoveChooser';
import RnrDayPicker from '../../components/RnrDayPicker';
import RnrAddPicker from '../../components/RnrAddPicker';
import RnrNoteRow, { notesForSlot } from '../../components/RnrNoteRow';
import QuickTicklePopover from '../../components/QuickTicklePopover';
import QuickTickleToast from '../../components/QuickTickleToast';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, MC, accentDarkFor } from '../../lib/exploreTheme';

// Routines and Reminders, the full page: plan small things for Morning,
// Afternoon and Evening of any day (Today by default), and mark them
// Done, Skip or Move to. Reached from the today pop-up's "Open Routines
// and Reminders" button. Past days show what was planned as it is -- no
// warning or catch-up wording.
export default function RnrsPage() {
  const { session, profile } = useAuth();
  const userId = session?.user?.id;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const accentDark = accentDarkFor(profile?.accent_theme);
  const [planDate, setPlanDate] = useState(() => localDateString());
  // TEMP Explore wording: Grin / Give / Glow for testers in Explore only;
  // NATURE_LABELS otherwise, including while the mode is 'unknown'.
  const exploreMode = useExploreMode(userId);
  const vibeLabels = exploreMode === 'explore' ? EXPLORE_VIBE_LABELS : NATURE_LABELS;
  const isExplore = exploreMode === 'explore';
  // TEMP Explore: planned "Tickle your senses" ideas used to show here in
  // Explore. Since 2026-12-10 they show only on E&E Today's (switched on
  // from Quests > Sense), so this page leaves them out in every mode and
  // the sense branch below is never reached.
  const day = useRnrDay(userId, planDate, true, vibeLabels, false);
  const [moving, setMoving] = useState(null);
  const [dayPickerFor, setDayPickerFor] = useState(null);
  // The calendar button's own grid, apart from Move to's (dayPickerFor),
  // so the two can't interfere.
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [addSlot, setAddSlot] = useState(null);
  // TEMP Explore (2026-12-17): "When" for Add: null = Today (On Quests
  // now), or a future 'YYYY-MM-DD' (listed under Coming up until then).
  const [addDate, setAddDate] = useState(null);
  const [whenPickerOpen, setWhenPickerOpen] = useState(false);
  // Same "!== false" idiom as Home: unknown counts as on.
  const tokensOn = profile?.tokens_enabled !== false;

  // Fresh on every visit (the pop-up may have changed today's tiles).
  // Leaving closes the Quick Note pop-up and toast.
  const { reload, dismissNote } = day;
  useFocusEffect(
    useCallback(() => {
      reload();
      return () => dismissNote();
    }, [reload, dismissNote])
  );

  // Notes (lib/rnrNotes.js): read here only, for the day shown. A Note
  // counts toward nothing. Kept with the day they belong to, so a slow
  // read for an earlier day never shows under a later one; a failed read
  // shows no Notes for that day.
  const [notesFor, setNotesFor] = useState({ date: null, list: [] });
  const notesRequest = useRef(0);
  const loadNotes = useCallback(async () => {
    if (!userId) return;
    const request = ++notesRequest.current;
    const { notes, error } = await fetchDayNotes(userId, planDate);
    if (request !== notesRequest.current) return;
    setNotesFor({ date: planDate, list: error ? [] : notes || [] });
  }, [userId, planDate]);
  // On every visit and whenever the day changes.
  useFocusEffect(
    useCallback(() => {
      loadNotes();
    }, [loadNotes])
  );
  const notes = notesFor.date === planDate ? notesFor.list : [];

  // TEMP Explore: own ideas' words for planned sense ideas, from this
  // phone (lib/exploreSensePlan.js), read on every visit in Explore only.
  // After every other hook, so their order is unchanged.
  const [phoneSensePlan, setSensePlan] = useState({});
  useFocusEffect(
    useCallback(() => {
      if (!isExplore || !userId) return undefined;
      let live = true;
      loadSensePlan(userId).then((map) => { if (live) setSensePlan(map); });
      return () => { live = false; };
    }, [isExplore, userId])
  );

  // TEMP Explore Pinned N&N's: "Pin" on a card keeps it on Quests (this
  // phone, lib/explorePins.js); a "Pinned" section at the top of every day
  // lists the pins with Unpin. pins: null until read. myTiles / ownIdeas:
  // for the pins' words (null until read). Explore only. After every other
  // hook, so their order is unchanged.
  const [pins, setPins] = useState(null);
  const [myTiles, setMyTiles] = useState(null);
  const [ownIdeas, setOwnIdeas] = useState(null);
  // + the words kept on the server (0095) for this day's own ideas.
  const sensePlan = planMapWithServerWords(phoneSensePlan, day.placements, ownIdeas);
  const pinsRef = useRef(null);
  pinsRef.current = pins;
  useFocusEffect(
    useCallback(() => {
      if (!isExplore || !userId) return undefined;
      let live = true;
      loadPins(userId).then((p) => { if (live) setPins(p); });
      fetchMyTiles(userId)
        .then(({ data, error }) => { if (live && !error && Array.isArray(data)) setMyTiles(data); })
        .catch(() => {});
      loadOwnIdeas(userId)
        .then((list) => { if (live) setOwnIdeas(Array.isArray(list) ? list : []); })
        .catch(() => {});
      return () => { live = false; };
    }, [isExplore, userId])
  );

  function commitPins(next) {
    setPins(next);
    savePins(userId, next);
  }
  // Pin a tile: its nudge (or sense idea), with the tile's token choice and
  // part of the day. It stays on today as it is.
  function pinPlacement(p) {
    if (!userId || pinsRef.current === null) return;
    const target = pinTargetForPlacement(p, sensePlan);
    if (!target) return;
    commitPins(pinItem(pinsRef.current, { ...target, earns: !!p.earns_tokens, slot: p.slot }));
  }
  // Pin a Note: a copy of its words and its part of the day.
  function pinNote(n) {
    if (!userId || pinsRef.current === null || !n?.id) return;
    commitPins(pinItem(pinsRef.current, { kind: 'note', id: notePinId(n.id), text: n.note_text || '', slot: n.slot }));
  }
  function unpin(pinId) {
    if (!userId || pinsRef.current === null || !pinId) return;
    commitPins(unpinItem(pinsRef.current, pinId));
  }
  // "Un Quest" on a tile or a Note: the same as Un Quest in the list.
  function unpinPlacement(p) {
    unpin(pinTargetForPlacement(p, sensePlan)?.id);
  }
  function unpinNote(n) {
    if (pinsRef.current === null) return;
    unpin(pinForNote(pinsRef.current, n)?.id);
  }
  function tilePinState(p) {
    if (!isExplore || pins === null) return null;
    if (isPlacementPinned(pins, p, sensePlan)) return 'pinned';
    return pinTargetForPlacement(p, sensePlan) ? 'pin' : null;
  }
  function notePinState(n) {
    if (!isExplore || pins === null) return null;
    return pinForNote(pins, n) ? 'pinned' : 'pin';
  }
  // Sense ideas' pins live on Quests > Sense only (2026-12-10).
  const today = localDateString();
  const pinnedRows = isExplore && pins
    ? buildShelfItems(pins, { myTiles, ownIdeas, today }).filter((row) => row.pin.kind !== 'sense')
    : [];
  // TEMP Explore: dated ones whose day hasn't come (Coming up).
  const comingUp = isExplore && pins ? buildComingUp(pins, { myTiles, ownIdeas, today }) : [];
  const tomorrow = (() => { const d = parseLocalDateString(today); d.setDate(d.getDate() + 1); return toLocalDateString(d); })();
  // A picked date that has become today or past counts as "Today".
  const whenDate = addDate && addDate > today ? addDate : null;
  const isToday = planDate === today;
  const dayTitle = dayName(planDate, today);
  const dateLine = parseLocalDateString(planDate).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  function shiftDay(delta) {
    const d = parseLocalDateString(planDate);
    d.setDate(d.getDate() + delta);
    setPlanDate(toLocalDateString(d));
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.navigate('/home');
  }

  async function handleAdd(choice) {
    const slot = addSlot;
    setAddSlot(null);
    // TEMP Explore (2026-12-10): a new Nudge goes to Quests > N&N's, off;
    // switching it on there adds it to today. Notes still go on the day.
    if (isExplore) {
      if (!userId) return;
      const current = pinsRef.current !== null ? pinsRef.current : await loadPins(userId);
      const { pins: next, result } = addNudgeToQuests(current, choice, {
        slot, earns: tokensOn && !!choice.earnsTokens, date: whenDate,
      });
      if (result === 'added') {
        commitPins(next);
        // A tile made in the picker: read the tiles again for its words.
        if (choice.tileId) {
          fetchMyTiles(userId)
            .then(({ data, error }) => { if (!error && Array.isArray(data)) setMyTiles(data); })
            .catch(() => {});
        }
      }
      showQuestToast(result === 'added'
        ? (whenDate ? addedForLine(whenDate) : "Added to Quests, under N&N's. Switch it on there to add it to today.")
        : result === 'duplicate' ? "Already on Quests or Coming up." : "Couldn't add that. Please try again.");
      return;
    }
    await day.add(slot, {
      starterKey: choice.starterKey,
      tileId: choice.tileId,
      earnsTokens: tokensOn && !!choice.earnsTokens,
    });
  }

  // TEMP Explore: "Fri 20 Dec" for a 'YYYY-MM-DD', and the message after
  // adding for a date.
  function shortDate(dateStr) {
    return parseLocalDateString(dateStr).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function addedForLine(dateStr) {
    return `Added for ${shortDate(dateStr)}. It shows on Quests on that day.`;
  }

  // TEMP Explore: a short message after Add (Quests > N&N's).
  const [questToast, setQuestToast] = useState(null);
  const questToastTimer = useRef(null);
  function showQuestToast(text) {
    if (questToastTimer.current) clearTimeout(questToastTimer.current);
    setQuestToast(text);
    questToastTimer.current = setTimeout(() => setQuestToast(null), 3500);
  }

  // Add Note in the picker: on success close it and read the day again.
  // Returns addNote's result, so the picker can say when it failed.
  // TEMP Explore (2026-12-17): the page shows only what is On Quests, so a
  // new Note goes to Quests too (a pinned Note: its words, its part of the
  // day, a local id; switched on for today on Quests like any pin).
  async function handleAddNote(text) {
    const slot = addSlot;
    if (isExplore) {
      if (!userId) return { ok: false };
      const current = pinsRef.current !== null ? pinsRef.current : await loadPins(userId);
      const copy = typeof text === 'string' ? text.trim() : '';
      if (current.items.some((i) => i.kind === 'note' && i.text === copy)) {
        setAddSlot(null);
        showQuestToast("Already on Quests or Coming up.");
        return { ok: true };
      }
      const next = pinItem(current, { kind: 'note', id: `note:local-${Date.now()}`, text, slot, date: whenDate });
      if (next.items.length <= current.items.length) return { ok: false };
      commitPins(next);
      setAddSlot(null);
      showQuestToast(whenDate ? addedForLine(whenDate) : "Added to Quests, under N&N's. Switch it on there to add it to today.");
      return { ok: true };
    }
    const res = await addNote({ userId, planDate, slot, text });
    if (res.ok) {
      setAddSlot(null);
      loadNotes();
    }
    return res;
  }

  // Ticking a Note only ticks it (no Vibe, Quick Note, token or toast).
  // A failed write leaves the row as it was.
  async function toggleNote(note) {
    const done = !note.done_at;
    const { error } = await setNoteDone(note.id, done);
    if (error) return;
    const doneAt = done ? new Date().toISOString() : null;
    setNotesFor((prev) => ({ ...prev, list: prev.list.map((n) => (n.id === note.id ? { ...n, done_at: doneAt } : n)) }));
  }

  // After "Delete this Note?" -> Delete. A failed delete leaves the row.
  async function removeNote(note) {
    const { error } = await deleteNote(note.id);
    if (error) return;
    setNotesFor((prev) => ({ ...prev, list: prev.list.filter((n) => n.id !== note.id) }));
  }

  // The Quick Note toast's "Tickle it": the existing Edit route.
  function handleNoteTickleIt() {
    const toast = day.noteToast;
    if (!toast) return;
    day.clearNoteToast();
    router.push({ pathname: '/create', params: { entryId: toast.id } });
  }

  // TEMP Explore: a planned "Tickle your senses" idea (only ever listed in
  // Explore). Done on today's opens Try it (app/quick-quest.js), which
  // saves the quest and then marks it done; no Vibe pop-up, no Quick Note.
  // Done on another day does nothing, and a done one can't be un-ticked.
  function senseDone(p) {
    if (p.status !== 'planned' || p.plan_date !== localDateString()) return;
    router.push({
      pathname: '/quick-quest',
      params: { senseIdea: senseIdeaParamFor(p, sensePlan), sensePlacement: p.id },
    });
  }
  function senseSetStatus(p, status) {
    if (p.status === 'done' && status === 'planned') return;
    day.setStatus(p, status);
  }

  const notePlacement = day.vibeFor?.placement;
  const noteTokenPill = tokensOn && !!notePlacement?.earns_tokens && !day.vibeFor?.alreadyEarned;
  const noteToastMessage = day.noteToast && tokensOn && day.noteToast.earned
    ? `Logged to ${day.noteToast.label}. +1 token`
    : undefined;

  return (
    <>
      <WallpaperBackground>
        <ScrollView
          style={styles.container}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 12, paddingBottom: styles.content.paddingBottom + tabBarHeight },
          ]}
        >
          <CornerNav />

          <View style={styles.titleRow}>
            <TouchableOpacity
              onPress={goBack}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={24} color={C.subtext} />
            </TouchableOpacity>
            <Text style={styles.title} accessibilityRole="header">Nudges & Notes</Text>
          </View>
          <Text style={styles.subtitle}>Plan a few small things for each part of your day.</Text>
          <HintCard hintKey="nudges-notes" userId={userId} mode={exploreMode} style={HINT_SPACING} />

          {/* TEMP Explore (2026-12-17): only what is On Quests; no days. */}
          {!isExplore && (<>
          <View style={styles.dayRow}>
            <TouchableOpacity
              onPress={() => shiftDay(-1)}
              style={styles.dayNav}
              accessibilityRole="button"
              accessibilityLabel="Previous day"
            >
              <Ionicons name="chevron-back" size={22} color={C.subtext} />
            </TouchableOpacity>
            <View style={styles.dayLabelWrap} accessible accessibilityLabel={isToday ? `Today, ${dateLine}` : dateLine}>
              <Text style={styles.dayTitle}>{dayTitle}</Text>
              {dayTitle !== dateLine && <Text style={styles.dayDate}>{dateLine}</Text>}
            </View>
            <TouchableOpacity
              onPress={() => shiftDay(1)}
              style={styles.dayNav}
              accessibilityRole="button"
              accessibilityLabel="Next day"
            >
              <Ionicons name="chevron-forward" size={22} color={C.subtext} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setDatePickerOpen(true)}
              style={styles.dayNav}
              accessibilityRole="button"
              accessibilityLabel="Pick a date"
            >
              <Ionicons name="calendar-outline" size={22} color={C.subtext} />
            </TouchableOpacity>
          </View>
          {!isToday && (
            <TouchableOpacity
              onPress={() => setPlanDate(today)}
              style={styles.backToToday}
              accessibilityRole="button"
              accessibilityLabel="Back to today"
            >
              <Text style={[styles.backToTodayText, { color: accentDark }]}>Back to today</Text>
            </TouchableOpacity>
          )}

          {day.loading && day.placements.length === 0 && <ActivityIndicator color={MC.rust} style={styles.loader} />}
          {!day.loading && day.loadError && (
            <Text style={styles.errorText}>Couldn't load your tiles — please try again later.</Text>
          )}
          </>)}

          {/* TEMP Explore (2026-12-17): the three Add buttons in one row,
              one per part of the day; what they add goes On Quests. */}
          {isExplore && (
            <View style={styles.whenRow} accessibilityRole="radiogroup">
              <Text style={styles.whenLabel}>When</Text>
              <TouchableOpacity
                onPress={() => setAddDate(null)}
                hitSlop={BUTTON_HIT_SLOP}
                style={[styles.whenPill, { borderColor: accentDark }, !whenDate && { backgroundColor: accentDark }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: !whenDate }}
                accessibilityLabel="Today: on Quests now"
              >
                <Text style={[styles.whenText, { color: whenDate ? accentDark : C.card }]}>Today</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setWhenPickerOpen(true)}
                hitSlop={BUTTON_HIT_SLOP}
                style={[styles.whenPill, { borderColor: accentDark }, !!whenDate && { backgroundColor: accentDark }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: !!whenDate }}
                accessibilityLabel={whenDate ? `On ${shortDate(whenDate)}. Tap to change the date` : 'On a date: pick a day'}
              >
                <Ionicons name="calendar-outline" size={14} color={whenDate ? C.card : accentDark} />
                <Text style={[styles.whenText, { color: whenDate ? C.card : accentDark }]}>{whenDate ? shortDate(whenDate) : 'On a date…'}</Text>
              </TouchableOpacity>
            </View>
          )}
          {isExplore && (
            <View style={styles.addRow}>
              {RNR_SLOTS.map((s) => (
                <TouchableOpacity
                  key={s}
                  onPress={() => setAddSlot(s)}
                  hitSlop={BUTTON_HIT_SLOP}
                  style={[styles.addPill, styles.addPillRow]}
                  accessibilityRole="button"
                  accessibilityLabel={whenDate
                    ? `Add for ${shortDate(whenDate)}, ${RNR_SLOT_LABELS[s].toLowerCase()}`
                    : `Add to Quests for the ${RNR_SLOT_LABELS[s].toLowerCase()}`}
                >
                  <Ionicons name="add" size={16} color={accentDark} />
                  <Text style={[styles.addText, { color: accentDark }]} numberOfLines={1}>{RNR_SLOT_LABELS[s]}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* TEMP Explore: the pins, on every day, with Unpin. */}
          {isExplore && pinnedRows.length === 0 && pins !== null && (
            <View style={styles.slot}>
              <Text style={styles.slotLabel} accessibilityRole="header">On Quests</Text>
              <Text style={styles.pinnedSub}>Nothing on Quests yet. Add a nudge or a Note above.</Text>
            </View>
          )}
          {pinnedRows.length > 0 && (
            <View style={styles.slot}>
              <Text style={styles.slotLabel} accessibilityRole="header">On Quests</Text>
              {pinnedRows.map((row) => (
                <View key={row.id} style={[styles.pinnedRow, { borderColor: accentDark }]}>
                  <Ionicons name="pin" size={14} color={accentDark} />
                  <View style={styles.pinnedText}>
                    <Text style={styles.pinnedLabel}>{row.label}</Text>
                    <Text style={styles.pinnedSub}>
                      {`${row.pin.kind === 'note' ? 'Note · ' : ''}${RNR_SLOT_LABELS[row.slot] || 'Any time'} · on Quests`}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => unpin(row.pin.id)}
                    style={styles.unpinButton}
                    accessibilityRole="button"
                    accessibilityLabel={`Un Quest: take ${row.label} off Quests`}
                  >
                    <Text style={[styles.unpinText, { color: accentDark }]}>Un Quest</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {/* TEMP Explore (2026-12-17): dated ones, until their day. */}
          {comingUp.length > 0 && (
            <View style={styles.slot}>
              <Text style={styles.slotLabel} accessibilityRole="header">Coming up</Text>
              {comingUp.map((row) => (
                <View key={row.id} style={[styles.pinnedRow, styles.soonRow, { borderColor: accentDark }]}>
                  <Ionicons name="calendar-outline" size={14} color={accentDark} />
                  <View style={styles.pinnedText}>
                    <Text style={styles.pinnedLabel}>{row.label}</Text>
                    <Text style={styles.pinnedSub}>
                      {`${row.pin.kind === 'note' ? 'Note · ' : ''}${RNR_SLOT_LABELS[row.slot] || 'Any time'} · ${shortDate(row.date)}`}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => unpin(row.pin.id)}
                    style={styles.unpinButton}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${row.label}, planned for ${shortDate(row.date)}`}
                  >
                    <Text style={[styles.unpinText, { color: accentDark }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {!isExplore && !day.loadError && RNR_SLOTS.map((s) => {
            const tiles = day.placements.filter((p) => p.slot === s);
            return (
              <View key={s} style={styles.slot}>
                <Text style={styles.slotLabel} accessibilityRole="header">{RNR_SLOT_LABELS[s]}</Text>
                {tiles.map((p) => (isExplore && isSensePlacement(p) ? (
                  // TEMP Explore: a planned sense idea, with its words.
                  <RnrTile
                    key={p.id}
                    placement={{ ...p, label: senseLabelFor(p, sensePlan) }}
                    accentDark={accentDark}
                    onSetStatus={senseSetStatus}
                    onDone={senseDone}
                    tokensOn={tokensOn}
                    onToggleEarns={day.toggleEarns}
                    hideEarns
                    pinState={tilePinState(p)}
                    onPin={pinPlacement}
                    onUnpin={unpinPlacement}
                    onMoveTo={setMoving}
                    onMoveSlot={(pl, slot) => day.move(pl, { slot })}
                  />
                ) : (
                  <RnrTile
                    key={p.id}
                    placement={p}
                    accentDark={accentDark}
                    onSetStatus={day.setStatus}
                    onDone={day.requestDone}
                    tokensOn={tokensOn}
                    onToggleEarns={day.toggleEarns}
                    pinState={tilePinState(p)}
                    onPin={pinPlacement}
                    onUnpin={unpinPlacement}
                    onMoveTo={setMoving}
                    onMoveSlot={(pl, slot) => day.move(pl, { slot })}
                  />
                )))}
                {notesForSlot(notes, s).map((n) => (
                  <RnrNoteRow
                    key={n.id}
                    note={n}
                    accentDark={accentDark}
                    onToggle={toggleNote}
                    onDelete={removeNote}
                    pinState={notePinState(n)}
                    onPin={pinNote}
                    onUnpin={unpinNote}
                  />
                ))}
                <TouchableOpacity
                  onPress={() => setAddSlot(s)}
                  hitSlop={BUTTON_HIT_SLOP}
                  style={styles.addPill}
                  accessibilityRole="button"
                  accessibilityLabel={`Add a tile to ${RNR_SLOT_LABELS[s]}`}
                >
                  <Ionicons name="add" size={16} color={accentDark} />
                  <Text style={[styles.addText, { color: accentDark }]}>Add</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
        <QuickTickleToast
          toast={day.noteToast}
          message={noteToastMessage}
          onUndo={day.undoNote}
          // TEMP Explore: no Tickle it on the toast (Undo only).
          onTickleIt={exploreMode === 'explore' ? undefined : handleNoteTickleIt}
          onTimeout={day.clearNoteToast}
          // TEMP Explore: E&E's toast grey instead of the brown.
          style={[styles.noteToast, { bottom: tabBarHeight + 12 }, isExplore && { backgroundColor: EXPLORE_TOAST_COLOUR }]}
        />
        {questToast && (
          <View
            style={[styles.questToast, { bottom: tabBarHeight + 12 }]}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            <Text style={styles.questToastText}>{questToast}</Text>
          </View>
        )}
      </WallpaperBackground>

      {/* Quick Note: Done on today's tile. Picking a Vibe logs it as a
          Tickle; "Just mark done" logs nothing; closing changes nothing. */}
      <QuickTicklePopover
        visible={!!day.vibeFor}
        anchor={day.vibeFor?.anchor || null}
        onPick={day.pickVibe}
        onClose={day.closeVibe}
        saving={day.noteSaving}
        title={notePlacement?.label || ''}
        helper="Done. Pick a Vibe to keep it. No writing needed."
        closeLabel="Close"
        tokenPill={noteTokenPill}
        extraRow={{ label: 'Just mark done', onPress: day.justMarkDone }}
        vibeLabels={vibeLabels}
      />

      <RnrMoveChooser
        placement={moving}
        onPickSlot={(slot) => {
          const p = moving;
          setMoving(null);
          day.move(p, { slot });
        }}
        onAnotherDay={() => {
          setDayPickerFor(moving);
          setMoving(null);
        }}
        onClose={() => setMoving(null)}
      />
      <RnrDayPicker
        visible={!!dayPickerFor}
        currentDate={planDate}
        onPick={(dateStr) => {
          const p = dayPickerFor;
          setDayPickerFor(null);
          day.move(p, { planDate: dateStr });
        }}
        onClose={() => setDayPickerFor(null)}
      />
      <RnrDayPicker
        visible={datePickerOpen}
        title="Pick a date"
        currentDate={planDate}
        onPick={(dateStr) => {
          setDatePickerOpen(false);
          setPlanDate(dateStr);
        }}
        onClose={() => setDatePickerOpen(false)}
      />
      {isExplore && (
        <RnrDayPicker
          visible={whenPickerOpen}
          title="Add for which day?"
          currentDate={whenDate}
          minDate={tomorrow}
          onPick={(dateStr) => {
            setWhenPickerOpen(false);
            setAddDate(dateStr);
          }}
          onClose={() => setWhenPickerOpen(false)}
        />
      )}
      <RnrAddPicker slot={addSlot} nudgeHeading={isExplore ? (whenDate ? `Add for ${shortDate(whenDate)}` : "Add to Quests") : undefined} onAdd={handleAdd} onAddNote={handleAddNote} onClose={() => setAddSlot(null)} />
    </>
  );
}

// "Today", "Yesterday", "Tomorrow", or the full date.
function dayName(planDate, today) {
  if (planDate === today) return 'Today';
  const t = parseLocalDateString(today);
  const diff = Math.round((parseLocalDateString(planDate) - t) / 86400000);
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return parseLocalDateString(planDate).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });
}

const styles = modeStyles((C) => StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -12 },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, fontWeight: 'bold', color: C.rustDark },
  subtitle: { fontSize: 14, color: C.subtext, lineHeight: 20, marginTop: 2, marginBottom: 12 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayNav: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dayLabelWrap: { flex: 1, alignItems: 'center' },
  dayTitle: { fontSize: 16, fontWeight: '700', color: C.rustDark, textAlign: 'center' },
  dayDate: { fontSize: 13, color: C.subtext, textAlign: 'center' },
  backToToday: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  backToTodayText: { fontSize: 13, fontWeight: '700' },
  loader: { marginTop: 16 },
  errorText: { color: C.subtext, textAlign: 'center', marginTop: 16 },
  slot: { gap: 8, marginTop: 16 },
  // Home's cardLabel type.
  slotLabel: { fontSize: 13, fontWeight: '700', color: C.rustDark },
  // Home's goalPill shape; dashed like its empty-section placeholder.
  // The app-wide pill height (lib/buttonSize.js), 44dp to tap.
  addPill: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4,
    minHeight: BUTTON_HEIGHT, paddingHorizontal: 14,
    borderRadius: BUTTON_RADIUS, borderWidth: 1, borderStyle: 'dashed', borderColor: C.subtext,
    backgroundColor: withAlpha(C.card, 0.4),
  },
  addText: { fontSize: 13, fontWeight: '700' },
  // TEMP Explore: the three Add pills share one row.
  addRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  // TEMP Explore "When": Today / On a date.
  whenRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  whenLabel: { fontSize: 13, fontWeight: '700', color: C.rustDark, marginRight: 2 },
  whenPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: BUTTON_HEIGHT, paddingHorizontal: 12,
    borderRadius: BUTTON_RADIUS, borderWidth: 1,
  },
  whenText: { fontSize: 13, fontWeight: '700' },
  soonRow: { borderStyle: 'dashed' },
  addPillRow: { flex: 1, alignSelf: 'auto', justifyContent: 'center', paddingHorizontal: 6 },
  // TEMP Explore Pinned section: a tile's look (components/RnrTile.js).
  pinnedRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 20, borderWidth: 1,
    paddingVertical: 4, paddingLeft: 12, paddingRight: 4, backgroundColor: withAlpha(C.card, 0.55),
  },
  pinnedText: { flex: 1, paddingVertical: 6 },
  pinnedLabel: { fontSize: 14, fontWeight: '600', color: C.text },
  pinnedSub: { fontSize: 12, color: C.subtext, marginTop: 1 },
  unpinButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  unpinText: { fontSize: 13, fontWeight: '700' },
  // Home's quickToast placement (bottom set inline, above the tab bar).
  noteToast: { position: 'absolute', left: 20, right: 20 },
  questToast: {
    position: 'absolute', left: 20, right: 20, borderRadius: 14,
    paddingVertical: 12, paddingHorizontal: 16, backgroundColor: EXPLORE_TOAST_COLOUR,
  },
  questToastText: { fontSize: 14, fontWeight: '600', color: '#FBF3E7' },
}));
