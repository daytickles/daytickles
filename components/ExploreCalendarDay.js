// components/ExploreCalendarDay.js
//
// TEMPORARY (closed testing) -- Explore Calendar, step 2: one day's
// moments (mockup B2), opened by tapping today or a past day in the Month
// view (components/ExploreCalendar.js). Read only: it shows the moments
// the month already loaded, oldest first, with the titles and subtitles
// lib/exploreMoments.js built. Every moment is 1 light; there are no
// points here.
//
//   dateStr  -- the day, local 'YYYY-MM-DD'
//   day      -- momentsByDate's entry for it ({ count, vibes, moments }),
//               or undefined for a day with none
//   tokens   -- tokens earned that day, or null to show no token line
//               (Tokens & Rewards off, or token_events unreadable)
//   showYear -- add the year to the heading (a month not in this year)
//   onBack   -- back to the month

import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../lib/theme';
import { parseLocalDateString } from '../lib/week';
import { brightnessLevel, dayMoodWord } from '../lib/exploreMoments';
import {
  VIBE_COLOURS, LIGHT_RAMP, DAY_TEXT, EMPTY_OUTLINE, NO_VIBE_ICON, TEXT, CONTROL, TAP,
} from './exploreCalendarStyle';

const SUMMARY_CIRCLE = 56;
const ICON_CIRCLE = 28;
const TIME_WIDTH = 64;
const LINE = '#D9CDB9';

// Ionicons, as the rest of the app uses. quest = the Quick Quest dice.
const KIND_ICONS = {
  nudge: 'notifications',
  goal_step: 'flag',
  goal_log: 'flag',
  tracker: 'stats-chart',
  quest: 'dice',
  polaroid: 'image',
};

// The device's short time ("7:40 am" / "07:40"), or '' with no time.
function timeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export default function ExploreCalendarDay({ dateStr, day, tokens = null, showYear = false, onBack }) {
  const count = day?.count || 0;
  const moments = day?.moments || [];
  const level = brightnessLevel(count);
  const mood = dayMoodWord(count);
  const heading = parseLocalDateString(dateStr).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', ...(showYear ? { year: 'numeric' } : {}),
  });
  const countText = `${count} ${count === 1 ? 'moment' : 'moments'}`;
  const tokenText = tokens > 0 ? `${tokens} ${tokens === 1 ? 'token' : 'tokens'} earned` : null;
  const summary = [countText, tokenText].filter(Boolean).join(' · ');

  return (
    <View>
      <View style={styles.headRow}>
        <TouchableOpacity
          style={styles.back}
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back to month"
        >
          <Ionicons name="arrow-back" size={22} color={CONTROL} />
        </TouchableOpacity>
        <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{heading}</Text>
      </View>

      <View style={styles.summaryRow} accessible accessibilityLabel={count === 0 ? 'Nothing logged on this day.' : [mood, summary].filter(Boolean).join(', ')}>
        <View
          style={[
            styles.summaryCircle,
            level === 0 ? styles.summaryCircleEmpty : { backgroundColor: LIGHT_RAMP[level - 1] },
          ]}
        >
          <Text style={styles.summaryCount} maxFontSizeMultiplier={1.3}>{count}</Text>
        </View>
        <View style={styles.summaryText}>
          {count === 0 ? (
            <Text style={styles.summaryLine} maxFontSizeMultiplier={1.3}>Nothing logged on this day.</Text>
          ) : (
            <>
              <Text style={styles.mood} maxFontSizeMultiplier={1.3}>{mood}</Text>
              <Text style={styles.summaryLine} maxFontSizeMultiplier={1.3}>{summary}</Text>
            </>
          )}
        </View>
      </View>

      {moments.length > 0 && (
        <View style={styles.timeline}>
          {moments.map((m, i) => {
            const time = timeLabel(m.at);
            const first = i === 0;
            const last = i === moments.length - 1;
            return (
              <View
                key={m.id}
                style={styles.row}
                accessible
                accessibilityLabel={[time, m.title, m.subtitle].filter(Boolean).join(', ')}
              >
                <Text style={styles.time} maxFontSizeMultiplier={1.3} numberOfLines={1}>{time}</Text>
                <View style={styles.rail}>
                  <View style={[styles.railLine, first && styles.railLineHidden]} />
                  <View style={[styles.icon, { backgroundColor: (m.vibe && VIBE_COLOURS[m.vibe]) || NO_VIBE_ICON }]}>
                    <Ionicons name={KIND_ICONS[m.kind] || 'ellipse'} size={14} color="#FFFFFF" />
                  </View>
                  <View style={[styles.railLine, styles.railLineGrow, last && styles.railLineHidden]} />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={1.3}>{m.title}</Text>
                  {!!m.subtitle && <Text style={styles.cardSubtitle} maxFontSizeMultiplier={1.3}>{m.subtitle}</Text>}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  back: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  heading: { flex: 1, fontSize: 18, fontWeight: '700', color: TEXT },

  summaryRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 16 },
  summaryCircle: {
    width: SUMMARY_CIRCLE, height: SUMMARY_CIRCLE, borderRadius: SUMMARY_CIRCLE / 2,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  summaryCircleEmpty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: EMPTY_OUTLINE },
  summaryCount: { fontSize: 20, fontWeight: '700', color: DAY_TEXT },
  summaryText: { flex: 1, marginLeft: 14 },
  mood: { fontSize: 16, fontWeight: '700', color: TEXT },
  summaryLine: { fontSize: 14, color: CONTROL, marginTop: 2 },

  timeline: {},
  row: { flexDirection: 'row', alignItems: 'stretch' },
  time: { width: TIME_WIDTH, fontSize: 12, color: CONTROL, textAlign: 'right', paddingTop: 13 },
  // The icon on a thin line that joins it to the rows above and below.
  rail: { width: ICON_CIRCLE + 16, alignItems: 'center' },
  railLine: { width: 2, height: 8, backgroundColor: LINE },
  railLineGrow: { flex: 1, minHeight: 8 },
  railLineHidden: { backgroundColor: 'transparent' },
  icon: {
    width: ICON_CIRCLE, height: ICON_CIRCLE, borderRadius: ICON_CIRCLE / 2,
    alignItems: 'center', justifyContent: 'center',
  },
  card: {
    flex: 1, marginBottom: 10, paddingVertical: 10, paddingHorizontal: 12,
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: TEXT },
  cardSubtitle: { fontSize: 13, color: CONTROL, marginTop: 2 },
});
