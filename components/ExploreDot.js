// components/ExploreDot.js
//
// TEMPORARY (closed testing) -- Explore only. The small colour dot in front
// of an entry row (Calendar Day view components/ExploreCalendarDay.js and
// Your Week's detail rows components/ExploreWeek.js), and the wording both
// rows share. No hooks, no data reads.
//
// Size: the My quests dot (components/ExploreMyQuests.js styles.dot,
// 10 x 10, radius 5). Colour: the Your Week ring's rule, so a row looks
// like the band it lights -- a quest with a sense (a Try it) in that
// sense's own colour (components/ExploreRing.js EXPLORE_SENSES, as on
// Home's ring), a Polaroid in the Polaroid red (lib/exploreVibeColours.js
// EXPLORE_POLAROID_COLOUR, its Rhythm band), every other entry in its Vibe colour
// (components/exploreCalendarStyle.js VIBE_COLOURS), grey (NO_VIBE_ICON)
// with no Vibe. Decorative: the row's text carries kind, sense and Vibe.

import { View } from 'react-native';
import { EXPLORE_VIBE_LABELS } from '../lib/vibeProgress';
import { senseLabel } from '../lib/exploreSenseIdeas';
import { EXPLORE_SENSES } from './ExploreRing';
import { VIBE_COLOURS, NO_VIBE_ICON } from './exploreCalendarStyle';
import { EXPLORE_POLAROID_COLOUR } from '../lib/exploreVibeColours';

export const EXPLORE_DOT = 10;

const SENSE_COLOURS = Object.fromEntries(EXPLORE_SENSES.map((s) => [s.key, s.color]));

// A sense's own colour by key ('see' ... 'touch'), or null.
export function senseColour(key) {
  return SENSE_COLOURS[key] || null;
}

// A Vibe's colour ('received' / 'given' / 'self'), grey with none.
export function vibeColour(vibe) {
  return (vibe && VIBE_COLOURS[vibe]) || NO_VIBE_ICON;
}

// An entry's dot colour: the Polaroid red for a Polaroid; its sense's
// colour for a quest with a known sense; otherwise its Vibe colour (grey
// with none).
export function dotColour(m) {
  if (m?.kind === 'polaroid') return EXPLORE_POLAROID_COLOUR;
  if (m?.kind === 'quest') {
    const c = senseColour(m.sense);
    if (c) return c;
  }
  return vibeColour(m?.vibe);
}

// A row's subtitle, the same in both views:
// - a quest with a sense (a Try it): the sense's name (lib/exploreSenseIdeas.js
//   senseLabel, as the Senses tab shows it) in place of the quest type, e.g.
//   "Quick Quest · See · Grin" (or after "Quick Quest" when there is no type);
// - a tracker: "Tracker · " before it, e.g. "Tracker · Rated 7/10" (the kind
//   the old icon showed);
// - every other moment: exactly the subtitle lib/exploreMoments.js built.
export function rowSubtitle(m) {
  if (m?.kind === 'tracker') return typeof m.subtitle === 'string' && m.subtitle ? `Tracker · ${m.subtitle}` : 'Tracker';
  const name = m?.kind === 'quest' ? senseLabel(m.sense) : null;
  if (!name || typeof m.subtitle !== 'string') return m?.subtitle;
  const parts = m.subtitle.split(' · ');
  if (parts[0] !== 'Quick Quest') return m.subtitle;
  const vibeNames = Object.values(EXPLORE_VIBE_LABELS);
  if (parts.length > 1 && parts[1] !== 'Kept' && !vibeNames.includes(parts[1])) parts[1] = name;
  else parts.splice(1, 0, name);
  return parts.join(' · ');
}

// moment: the entry (kind, vibe, sense). style: extra placement only.
export default function ExploreDot({ moment, style }) {
  return (
    <View
      style={[{ width: EXPLORE_DOT, height: EXPLORE_DOT, borderRadius: EXPLORE_DOT / 2, flexShrink: 0, backgroundColor: dotColour(moment) }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
