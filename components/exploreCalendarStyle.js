// components/exploreCalendarStyle.js
//
// TEMPORARY (closed testing) -- the colours and sizes the Explore Calendar
// views share (components/ExploreCalendar.js, ExploreCalendarDay.js,
// ExploreCalendarResults.js), kept in one place so they can't drift.

import { EXPLORE_VIBE_COLOURS } from '../lib/exploreVibeColours';
// No browns in E&E (lib/exploreTheme.js).
import { EXPLORE_GREY_DARK } from '../lib/exploreTheme';

// Explore's own Vibe colours ("D", lib/exploreVibeColours.js), the same as
// Explore Home's ring and circles.
export const VIBE_COLOURS = EXPLORE_VIBE_COLOURS;
// Brightness levels 1-5, dim to bright.
export const LIGHT_RAMP = ['#F1E4C6', '#F0DC9E', '#EBC96A', '#E4B43C', '#D99A12'];
// Day numbers and today's ring: the Calendar title's dark brown, which
// keeps at least 5.9:1 on every level of the ramp.
export const DAY_TEXT = EXPLORE_GREY_DARK;
export const EMPTY_OUTLINE = '#B9AC99';
export const DOT_OFF = '#E3D8C6';
// Timeline icon circle for a moment with no Vibe: a neutral dusk grey
// that keeps a white icon at 4.5:1 or more.
export const NO_VIBE_ICON = '#6B7178';
// Explore Home's text and control colours.
export const TEXT = '#685F58';
export const CONTROL = '#756B63';

export const TAP = 44;
