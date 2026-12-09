// components/TestIdeasTab.js
//
// TEMPORARY (closed testing) -- the tester "Test" button in the bottom
// tab bar (app/(tabs)/_layout.js) and the sheet it opens with today's
// test ideas. Replaces the old Test Ideas pill on Home's New Tickle row
// (components/TesterFeedbackPill.js, removed 2026-12-05).
//
// Remove before public release, with lib/testerFeedback.js (incl.
// fetchTodayMessage), app/(tabs)/test-ideas.js and the _layout.js lines
// (feedback_pill_audit.md section 9; tables from migrations 0070 and
// 0071 -- feedback_day_messages -- dropped by a later migration).
//
// useTestIdeas() (called once, in the tabs layout) loads today's ideas:
// when the user is known, whenever the app comes back to the front, when
// the mode changes, and each time the sheet opens. Only the ideas for the
// phone's current mode show (feedback_tasks.mode, migration 0090):
// 'reflect' ideas in R&R, 'explore' ideas in E&E, and ideas with no mode
// in both. The button shows only while there are
// ideas today -- for a non-tester, a day without ideas or a failed load
// the bar keeps its four icons. Answers save on every tap (optimistic),
// only ever to the tester's own feedback_answers rows; never to profiles.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Pressable, StyleSheet, Keyboard, Modal, ScrollView, AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchTodayTasks, fetchTodayMessage, saveAnswer } from '../lib/testerFeedback';
import { readExploreMode, useExploreMode } from '../lib/modeChoice';
import { C, withAlpha } from '../lib/theme';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, MC } from '../lib/exploreTheme';

// Deliberately not a theme token -- this button should read as "not part
// of the app" and go away with it.
const OUTLINE = '#8A6D2B';

const ANSWERS = [
  { value: 'worked', label: 'Worked' },
  { value: 'problem', label: 'Problem' },
  { value: 'skipped', label: "Didn't try" },
];

// Pure: the ideas a phone in `mode` ('reflect' | 'explore') shows.
export function ideasForMode(rows, mode) {
  return (rows || []).filter((r) => !r.mode || r.mode === mode);
}

// The note box sits this far below the top of the visible list when it
// is scrolled into view for the keyboard.
const NOTE_REVEAL_TOP = 56;

export function useTestIdeas(userId) {
  // [{ id, title, detail, answer, note, draft, error }] -- `note` is the
  // last note sent (or loaded), `draft` what's in the box right now.
  const [tasks, setTasks] = useState([]);
  const [open, setOpen] = useState(false);
  // Today's message for the top of the sheet, or null for none.
  const [message, setMessage] = useState(null);
  // Task id whose note box should take focus on mount: only when the
  // tester has just picked Problem, never for a note loaded from the DB.
  const [focusNoteFor, setFocusNoteFor] = useState(null);

  const loadSeq = useRef(0);
  const messageSeq = useRef(0);
  // Per task: a promise chain, so one task's upserts reach the server in
  // tap order (quick taps always end on the last one) while every tap
  // still sends exactly one upsert; a request counter, so only the
  // latest request's result touches the UI; and the last attempt, for
  // "Tap to retry".
  const queues = useRef(new Map());
  const reqSeq = useRef(new Map());
  const lastAttempt = useRef(new Map());
  // Latest committed tasks, for handlers that can run after a re-render
  // made their closure stale -- e.g. the note box's onBlur firing as it
  // unmounts right after a switch from Problem to Worked, which must not
  // queue a late 'problem' save behind the 'worked' one.
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const current = (id) => tasksRef.current.find((t) => t.id === id);
  // Per task, the note text last sent (or loaded). Kept in a ref rather
  // than state so two saveNote calls in the same tick -- e.g. choose()
  // saving it and then the dismissed box's own blur -- can't both send.
  const sentNote = useRef(new Map());
  // Which note box has focus (task id), for choose().
  const focusedNote = useRef(null);
  // The phone's mode, re-read on focus; a change re-loads (below).
  const modeNow = useExploreMode(userId);

  const load = useCallback(() => {
    if (!userId) {
      setTasks([]);
      setMessage(null);
      setOpen(false);
      return;
    }
    // Loaded alongside the tasks, independently: a slow or failed
    // message never holds them up.
    const mSeq = ++messageSeq.current;
    fetchTodayMessage().then((text) => {
      if (mSeq === messageSeq.current) setMessage(text);
    });
    const seq = ++loadSeq.current;
    // The mode is read fresh with the ideas, so a load never filters by
    // a stale one.
    Promise.all([fetchTodayTasks(), readExploreMode(userId)]).then(([rows, mode]) => {
      if (seq !== loadSeq.current) return;
      setTasks((prev) => {
        const byId = new Map(prev.map((t) => [t.id, t]));
        return ideasForMode(rows, mode).map((r) => {
          const local = byId.get(r.id);
          // A save still queued for this task wins over the server copy,
          // which may predate it.
          if (local && queues.current.get(r.id)?.busy) return local;
          sentNote.current.set(r.id, r.note || '');
          return { ...r, draft: r.note || '', error: false };
        });
      });
    });
  }, [userId]);

  // On sign-in / user change, and each time the app comes back to the
  // front (which also picks up a new day's ideas after midnight).
  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  // The mode changed (or was first read): load that mode's ideas.
  useEffect(() => {
    if (modeNow !== 'unknown') load();
  }, [modeNow, load]);

  // No ideas any more (a new day, or signed out): close the sheet.
  useEffect(() => {
    if (tasks.length === 0) setOpen(false);
  }, [tasks.length]);

  function openSheet() {
    setOpen(true);
    load();
  }

  function closeSheet() {
    const typing = focusedNote.current;
    if (typing) saveNote(typing);
    Keyboard.dismiss();
    setOpen(false);
  }

  function patchTask(id, patch) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }

  function save(taskId, answer, note) {
    lastAttempt.current.set(taskId, { answer, note });
    const req = (reqSeq.current.get(taskId) || 0) + 1;
    reqSeq.current.set(taskId, req);
    const q = queues.current.get(taskId) || { chain: Promise.resolve(), busy: 0 };
    q.busy += 1;
    q.chain = q.chain.then(async () => {
      const { ok } = await saveAnswer(taskId, answer, note);
      q.busy -= 1;
      if (reqSeq.current.get(taskId) === req) patchTask(taskId, { error: !ok });
    });
    queues.current.set(taskId, q);
  }

  function choose(taskId, answer) {
    const task = current(taskId);
    if (!task || task.answer === answer) return;
    // With keyboardShouldPersistTaps="handled", tapping another task's
    // answer leaves the note box focused, so its blur never comes: save
    // that note now and put the keyboard away.
    const typing = focusedNote.current;
    if (typing && typing !== taskId) {
      saveNote(typing);
      Keyboard.dismiss();
    }
    const note = answer === 'problem' ? task.draft : null;
    sentNote.current.set(task.id, note || '');
    patchTask(task.id, {
      answer,
      note: answer === 'problem' ? task.draft : null,
      draft: answer === 'problem' ? task.draft : '',
      error: false,
    });
    if (answer === 'problem') setFocusNoteFor(task.id);
    save(task.id, answer, note);
  }

  // Blur, the "Save note" link and closing the sheet all land here;
  // skips the upsert when the box hasn't changed since the last note sent.
  function saveNote(taskId) {
    const task = current(taskId);
    if (!task || task.answer !== 'problem' || task.draft === (sentNote.current.get(taskId) ?? '')) return;
    sentNote.current.set(taskId, task.draft);
    patchTask(task.id, { note: task.draft, error: false });
    save(task.id, 'problem', task.draft);
  }

  function retry(task) {
    const last = lastAttempt.current.get(task.id);
    if (!last) return;
    patchTask(task.id, { error: false });
    save(task.id, last.answer, last.note);
  }

  // Derived, never stored: every one of today's tasks has an answer (a
  // Problem with no note still counts -- the note is optional). Resets on
  // its own tomorrow (new, unanswered dated rows) and drops back to
  // partial if a task is added later today.
  const unanswered = tasks.filter((t) => !t.answer).length;
  const complete = tasks.length > 0 && unanswered === 0;

  return {
    show: tasks.length > 0,
    tasks, message, open, complete, unanswered, focusNoteFor, focusedNote,
    openSheet, closeSheet, choose, saveNote, retry, patchTask,
  };
}

// The bar's fifth button (tabBarButton). `barProps` are the tab bar's own
// button props: only its style (the slot's size) is used -- the button
// never navigates, it opens the sheet.
export function TestIdeasTabButton({ barProps, ideas }) {
  const { complete, unanswered, open, openSheet } = ideas;
  const count = ideas.tasks.length;
  return (
    <Pressable
      onPress={openSheet}
      style={[barProps?.style, styles.slot]}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={complete
        ? 'Test ideas for today, all answered. Thank you.'
        : `Test ideas for today, ${unanswered} of ${count} to try.`}
    >
      <View style={[styles.tabPill, complete && styles.tabPillDone]}>
        <Ionicons name="flask-outline" size={16} color={complete ? C.text : MC.amberText} />
        <View style={[styles.badge, complete && styles.badgeDone]}>
          {complete
            ? <Ionicons name="checkmark" size={12} color={C.text} />
            : <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>{unanswered}</Text>}
        </View>
      </View>
    </Pressable>
  );
}

// The sheet: slides up over whatever screen is showing. This app runs
// edge-to-edge, so the keyboard may not resize the window: on
// keyboardDidShow the sheet measures how much of it the keyboard covers
// and lifts itself by that much (0 when the window did resize), then
// scrolls the focused note box into view.
export function TestIdeasSheet({ ideas }) {
  const {
    tasks, message, open, complete, focusNoteFor, focusedNote,
    closeSheet, choose, saveNote, retry, patchTask,
  } = ideas;
  const insets = useSafeAreaInsets();
  const [kbSpace, setKbSpace] = useState(0);
  const rootRef = useRef(null);
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const noteRefs = useRef(new Map());
  const revealTimer = useRef(null);

  function revealNote(id) {
    clearTimeout(revealTimer.current);
    // After the lift has been laid out.
    revealTimer.current = setTimeout(() => {
      const input = noteRefs.current.get(id);
      const content = contentRef.current;
      if (!input || !content || !scrollRef.current) return;
      try {
        input.measureLayout(
          content,
          (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - NOTE_REVEAL_TOP), animated: true }),
          () => {},
        );
      } catch { /* best-effort */ }
    }, 120);
  }

  useEffect(() => {
    if (!open) return undefined;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const top = e?.endCoordinates?.screenY;
      const root = rootRef.current;
      if (!Number.isFinite(top) || !root) return;
      root.measureInWindow((_x, y, _w, h) => {
        setKbSpace(Math.max(0, Math.round(y + h - top)));
        if (focusedNote.current) revealNote(focusedNote.current);
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKbSpace(0));
    return () => {
      show.remove();
      hide.remove();
      clearTimeout(revealTimer.current);
      setKbSpace(0);
    };
  }, [open, focusedNote]);

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={closeSheet}
    >
      <View ref={rootRef} style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={closeSheet}
          accessibilityRole="button"
          accessibilityLabel="Close test ideas"
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, kbSpace) + 12 }]}>
          <View style={styles.headerRow}>
            <Text style={styles.title} accessibilityRole="header">Test ideas for today</Text>
            <TouchableOpacity
              onPress={closeSheet}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Close test ideas"
            >
              <Ionicons name="close" size={22} color={C.text} />
            </TouchableOpacity>
          </View>
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            <View ref={contentRef} collapsable={false}>
              {!!message && <Text style={styles.message}>{message}</Text>}
              {complete ? (
                <Text style={styles.thanks}>
                  Thank you, that's everything for today. You can still change any answer below.
                </Text>
              ) : (
                <Text style={styles.helper}>Try these when you have a minute, then tap how it went.</Text>
              )}
              {tasks.map((t) => (
                <View key={t.id} style={styles.task}>
                  <Text style={styles.taskTitle}>{t.title}</Text>
                  {!!t.detail && <Text style={styles.taskDetail}>{t.detail}</Text>}

                  <View style={styles.answerRow}>
                    {ANSWERS.map((a) => {
                      const selected = t.answer === a.value;
                      return (
                        <TouchableOpacity
                          key={a.value}
                          style={[styles.answerBtn, selected && styles[`answerBtn_${a.value}`]]}
                          activeOpacity={0.7}
                          hitSlop={{ top: 4, bottom: 4 }}
                          onPress={() => choose(t.id, a.value)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={`${a.label} for ${t.title}`}
                        >
                          <Text style={[styles.answerText, selected && styles.answerTextSelected]}>{a.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {t.answer === 'problem' && (
                    <View style={styles.noteWrap}>
                      <TextInput
                        ref={(el) => {
                          if (el) noteRefs.current.set(t.id, el);
                          else noteRefs.current.delete(t.id);
                        }}
                        style={styles.noteInput}
                        value={t.draft}
                        onChangeText={(text) => patchTask(t.id, { draft: text })}
                        onFocus={() => {
                          focusedNote.current = t.id;
                          if (Keyboard.isVisible()) revealNote(t.id);
                        }}
                        onBlur={() => {
                          if (focusedNote.current === t.id) focusedNote.current = null;
                          saveNote(t.id);
                        }}
                        placeholder="What went wrong? (optional)"
                        placeholderTextColor={C.faint}
                        multiline
                        maxLength={500}
                        autoFocus={focusNoteFor === t.id}
                        accessibilityLabel={`Problem note for ${t.title}`}
                      />
                      <View style={styles.noteFooter}>
                        <Text style={styles.noteHint}>Please don't include personal details.</Text>
                        <TouchableOpacity
                          onPress={() => saveNote(t.id)}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Save note for ${t.title}`}
                        >
                          <Text style={styles.link}>Save note</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {t.error && (
                    <TouchableOpacity
                      onPress={() => retry(t)}
                      hitSlop={{ top: 8, bottom: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Not saved. Tap to retry ${t.title}`}
                    >
                      <Text style={styles.errorText}>Not saved. Tap to retry</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  // The bar slot: the pill centred in it.
  slot: { alignItems: 'center', justifyContent: 'center' },
  // Amber like the old pill, a flask and the count (no word); 30dp tall
  // to sit with the bar's icons.
  tabPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    minHeight: 30, paddingHorizontal: 8, borderRadius: 15,
    borderWidth: 1.5, borderColor: OUTLINE, backgroundColor: C.amberBg,
  },
  // All answered: calm beige instead of the yellow.
  tabPillDone: { backgroundColor: C.sparkleBg, borderColor: withAlpha(OUTLINE, 0.5) },
  badge: {
    minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.amberText,
  },
  badgeDone: { backgroundColor: 'transparent' },
  badgeText: { fontSize: 11, fontWeight: '700', color: C.amberBg },

  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    maxHeight: '88%', backgroundColor: C.card,
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 16, paddingTop: 4,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '700', color: C.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  scroll: { flexShrink: 1 },

  thanks: {
    fontSize: 13, color: C.text, lineHeight: 18, marginBottom: 4,
    backgroundColor: C.sparkleBg, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10,
  },
  message: { fontSize: 13, fontWeight: '600', color: C.text, lineHeight: 18, marginBottom: 8 },
  helper: { fontSize: 13, color: C.subtext, lineHeight: 18, marginBottom: 4 },
  task: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border },
  taskTitle: { fontSize: 14, fontWeight: '600', color: C.text, lineHeight: 19 },
  taskDetail: { fontSize: 12, color: C.subtext, lineHeight: 17, marginTop: 2 },

  answerRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  // 36dp tall plus a 4dp hitSlop above and below = a 44dp touch target.
  answerBtn: {
    minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center',
    borderWidth: 1, borderColor: C.border, backgroundColor: C.card,
  },
  answerBtn_worked: { backgroundColor: C.teal, borderColor: C.teal },
  answerBtn_problem: { backgroundColor: C.error, borderColor: C.error },
  answerBtn_skipped: { backgroundColor: C.subtext, borderColor: C.subtext },
  answerText: { fontSize: 13, fontWeight: '600', color: C.text },
  answerTextSelected: { color: C.card },

  noteWrap: { marginTop: 8 },
  noteInput: {
    minHeight: 64, maxHeight: 120, paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg,
    fontSize: 14, color: C.text, textAlignVertical: 'top',
  },
  noteFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  noteHint: { flex: 1, fontSize: 11, color: C.subtext, marginRight: 8 },
  link: { fontSize: 13, fontWeight: '700', color: C.rust },
  errorText: { fontSize: 12, fontWeight: '600', color: C.error, marginTop: 6 },
}));
