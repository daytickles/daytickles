// components/ExploreSenses.js
//
// TEMPORARY (closed testing) -- Explore Home's third tab, "Tickle your
// senses" (design G6b). Shown by components/ExploreHome.js only while the
// Explore tab is chosen, for testers in Explore mode.
//
// Five sense switches (See, Hear, Smell, Taste, Touch) and up to five
// ideas for the senses that are on (built-in ideas from
// lib/exploreSenseIdeas.js plus the person's own ideas), picked by
// lib/exploreSenses.js pickIdeas / refillIdeas. A new five every time the
// tab opens (mount) and every time Home comes back into focus while this
// tab is showing; "Show different ideas" gives another five; a switch
// keeps the ideas of the senses still on and fills the gap.
//
// The switches, the person's own ideas and the "seen" list are kept on
// this phone only (lib/exploreSenses.js). Reads never throw; writes are
// fire-and-forget, in tap order, and a failed write changes nothing on
// screen. No animation. Adding own ideas and "Try it" come later.

import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SENSE_KEYS, senseLabel } from '../lib/exploreSenseIdeas';
import {
  loadSensesOn, saveSensesOn, loadOwnIdeas, loadSeen, saveSeen, pickIdeas, refillIdeas,
} from '../lib/exploreSenses';

// Explore Home's text and control colours; the "on" fill is the same as
// the selected Today's / My quests / Explore tab.
const TEXT = '#685F58';
const CONTROL = '#756B63';
const ON_TEXT = '#FFF8EC';
const LINE = '#EADFCB';
const TAG_BG = '#F3E8D6';

// R&R's pill height (lib/buttonSize.js BUTTON_HEIGHT and BUTTON_HIT_SLOP,
// copied so the shared file isn't touched): 30dp, and 7dp of hitSlop above
// and below for a 44dp tap. The chip row and the button keep 7dp of room
// round them so that slop stays inside their parent (Android ignores
// hitSlop beyond the parent view).
const PILL_HEIGHT = 30;
const PILL_HIT_SLOP = { top: 7, bottom: 7 };
const FONT_CAP = 1.3;

function SenseChip({ sense, on, onPress }) {
  const label = senseLabel(sense);
  return (
    <TouchableOpacity
      style={[styles.chip, on ? styles.chipOn : styles.chipOff]}
      hitSlop={PILL_HIT_SLOP}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]} maxFontSizeMultiplier={FONT_CAP} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// How many ideas show (lib/exploreSenses.js pickIdeas' default count).
const IDEAS_SHOWN = 5;

// A sense just switched ON with none of its ideas showing, and the list
// already full: the last row of the sense with the most rows makes room,
// so refillIdeas (which prefers a sense with nothing shown) puts one of
// the new sense's ideas in. Every other row stays where it is. Otherwise
// the list is passed on unchanged.
function makeRoomFor(sense, wasOn, ideas) {
  if (wasOn || ideas.length < IDEAS_SHOWN || ideas.some((i) => i.sense === sense)) return ideas;
  const perSense = {};
  ideas.forEach((i) => { perSense[i.sense] = (perSense[i.sense] || 0) + 1; });
  const most = Math.max(...Object.values(perSense));
  let drop = -1;
  ideas.forEach((i, n) => { if (perSense[i.sense] === most) drop = n; });
  return ideas.filter((_, n) => n !== drop);
}

function IdeaRow({ idea }) {
  const label = senseLabel(idea.sense);
  // "<Sense>. <text>", plus "Yours" for an own idea (no doubled full stop
  // when the person's text already ends with one).
  const ownEnd = /[.!?]$/.test(idea.text) ? ' Yours' : '. Yours';
  const a11y = idea.own ? `${label}. ${idea.text}${ownEnd}` : `${label}. ${idea.text}`;
  return (
    <View style={styles.row} accessible accessibilityLabel={a11y}>
      <View style={styles.rowHead}>
        <Text style={styles.rowSense} maxFontSizeMultiplier={FONT_CAP}>{label}</Text>
        {idea.own && (
          <View style={styles.tag}>
            <Text style={styles.tagText} maxFontSizeMultiplier={FONT_CAP}>Yours</Text>
          </View>
        )}
      </View>
      <Text style={styles.rowText} maxFontSizeMultiplier={FONT_CAP}>{idea.text}</Text>
    </View>
  );
}

export default function ExploreSenses({ userId }) {
  // null until this user's data has loaded; then { on, own, seen, ideas }.
  const [data, setData] = useState(null);
  const dataRef = useRef(null);
  dataRef.current = data;
  // Bumped per load; a late answer from an older load (or another user)
  // is dropped.
  const loadIdRef = useRef(0);
  // The mount pick already covers the first focus.
  const skipFocusRef = useRef(true);
  // Writes run one after another, in tap order.
  const writesRef = useRef(Promise.resolve());

  function queueWrite(write) {
    writesRef.current = writesRef.current.then(write).catch(() => {});
  }

  useEffect(() => {
    const loadId = ++loadIdRef.current;
    setData(null);
    if (!userId) return undefined;
    (async () => {
      const [on, own, seen] = await Promise.all([loadSensesOn(userId), loadOwnIdeas(userId), loadSeen(userId)]);
      if (loadId !== loadIdRef.current) return;
      const pick = pickIdeas({ on, own, seen });
      setData({ on, own, seen: pick.seen, ideas: pick.ideas });
      queueWrite(() => saveSeen(userId, pick.seen));
    })();
    return () => {
      // Unmounting or another user: ignore this load's answer.
      loadIdRef.current += 1;
    };
  }, [userId]);

  // A fresh five each time Home comes back into focus on this tab (not
  // the first focus, which the mount pick covers).
  useFocusEffect(
    useCallback(() => {
      if (skipFocusRef.current) {
        skipFocusRef.current = false;
        return;
      }
      const d = dataRef.current;
      if (!d || !userId) return;
      const pick = pickIdeas({ on: d.on, own: d.own, seen: d.seen });
      setData({ ...d, seen: pick.seen, ideas: pick.ideas });
      queueWrite(() => saveSeen(userId, pick.seen));
    }, [userId])
  );

  function showDifferent() {
    const d = dataRef.current;
    if (!d || !userId) return;
    const pick = pickIdeas({ on: d.on, own: d.own, seen: d.seen });
    setData({ ...d, seen: pick.seen, ideas: pick.ideas });
    queueWrite(() => saveSeen(userId, pick.seen));
  }

  function toggleSense(sense) {
    const d = dataRef.current;
    if (!d || !userId) return;
    const isOn = d.on.includes(sense);
    const on = SENSE_KEYS.filter((k) => (k === sense ? !isOn : d.on.includes(k)));
    const next = refillIdeas({ current: makeRoomFor(sense, isOn, d.ideas), on, own: d.own, seen: d.seen });
    setData({ ...d, on, seen: next.seen, ideas: next.ideas });
    queueWrite(() => saveSensesOn(userId, on));
    queueWrite(() => saveSeen(userId, next.seen));
  }

  const ready = !!userId && !!data;
  const anyOn = ready && data.on.length > 0;

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>Tickle your senses</Text>
      <Text style={styles.intro} maxFontSizeMultiplier={FONT_CAP}>Switch on the senses you&apos;d like ideas for.</Text>

      {ready && (
        <>
          <View style={styles.chips}>
            {SENSE_KEYS.map((sense) => (
              <SenseChip key={sense} sense={sense} on={data.on.includes(sense)} onPress={() => toggleSense(sense)} />
            ))}
          </View>

          <Text style={styles.section} accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>Ideas for you</Text>

          {anyOn ? (
            <>
              <View style={styles.rows}>
                {data.ideas.map((idea) => <IdeaRow key={idea.key} idea={idea} />)}
              </View>
              <TouchableOpacity
                style={styles.moreButton}
                hitSlop={PILL_HIT_SLOP}
                onPress={showDifferent}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Show different ideas"
              >
                <Text style={styles.moreText} maxFontSizeMultiplier={FONT_CAP}>Show different ideas</Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.empty} maxFontSizeMultiplier={FONT_CAP}>Switch on a sense above to see ideas.</Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  // Same as My quests' heading and intro (components/ExploreMyQuests.js).
  heading: { fontSize: 13, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6 },
  intro: { fontSize: 15, fontWeight: '700', color: TEXT, marginTop: 4 },

  // Wraps onto as many lines as needed; never scrolls sideways. 6dp
  // between chips; 7dp above and below (their touch area; 12dp to the
  // intro as before) and 14dp between wrapped lines, so no two chips'
  // touch areas overlap.
  chips: {
    flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 14,
    paddingVertical: 7, marginTop: 5,
  },
  // On = filled, off = outline (no tick); the state is also announced.
  chip: {
    minHeight: PILL_HEIGHT, paddingHorizontal: 10, borderRadius: PILL_HEIGHT / 2, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  },
  chipOn: { backgroundColor: CONTROL, borderColor: CONTROL },
  chipOff: { backgroundColor: 'transparent', borderColor: CONTROL },
  chipText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  chipTextOn: { color: ON_TEXT },

  section: {
    fontSize: 12.5, fontWeight: '700', color: CONTROL, textTransform: 'uppercase', letterSpacing: 0.6,
    marginTop: 11, marginBottom: 2,
  },
  rows: {},
  row: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  rowHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  rowSense: { fontSize: 12, fontWeight: '700', color: CONTROL },
  tag: { backgroundColor: TAG_BG, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { fontSize: 12, fontWeight: '700', color: CONTROL },
  rowText: { fontSize: 15, color: TEXT, marginTop: 2 },

  // R&R's pill button: 30dp, 7dp slop above (inside the 14dp gap) and
  // below (inside the 7dp bottom margin).
  moreButton: {
    minHeight: PILL_HEIGHT, alignSelf: 'center', marginTop: 14, marginBottom: 7, paddingHorizontal: 18,
    borderRadius: PILL_HEIGHT / 2, borderWidth: 1, borderColor: CONTROL,
    alignItems: 'center', justifyContent: 'center',
  },
  moreText: { fontSize: 14, fontWeight: '700', color: CONTROL },
  empty: { fontSize: 14, color: TEXT, marginTop: 10 },
});
