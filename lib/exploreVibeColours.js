// lib/exploreVibeColours.js
//
// TEMPORARY (closed testing) -- Explore & Experience's own Vibe colours
// ("D"), for Explore files only (components/exploreCalendarStyle.js
// VIBE_COLOURS, components/ExploreHome.js). R&R keeps lib/theme.js
// (VIBE_COLORS, VIBE_CARD_PALETTES) exactly as it is.
//
// Chosen to stay apart: at least 22 CIEDE2000 from every sense colour
// (components/ExploreRing.js EXPLORE_SENSES) and at least 37 between the
// three Vibes. Contrast on the cream page #FBF3E7: Grin 5.8, Give 6.8,
// Glow 8.9 (to 1). Keys stay received / given / self (Grin / Give / Glow).

export const EXPLORE_VIBE_COLOURS = { received: '#8A5200', given: '#0B5D6B', self: '#6B2D5C' };

// Polaroids on Rhythm (lib/exploreWeekRing.js band 'polaroid', its ring
// band and the row dots, components/ExploreDot.js). The one source.
export const EXPLORE_POLAROID_COLOUR = '#C21C13';

// The Pssst! tick (components/ExplorePssstChip.js) and, later, its Rhythm
// mark. The same red as the Polaroid band today, kept as its own constant
// so the two can drift apart later.
export const EXPLORE_PSSST_COLOUR = '#C21C13';

// TEMP Explore Pssst! steps: the Home Pssst! circle's ring colour for 0, 1,
// 2 and 3 things saved today with the tick (lib/exploreMoments.js
// pssstLevel): red, orange, yellow, green. The Rhythm band and the tick
// keep EXPLORE_PSSST_COLOUR.
export const EXPLORE_PSSST_STEP_COLOURS = ['#C41E50', '#E87532', '#E5B832', '#579447'];

// The light tint inside the ring for the same steps: each step colour at
// 22% over the cream page #FBF3E7, flattened. Flat, no transparency.
export const EXPLORE_PSSST_STEP_TINTS = ['#EFC4C6', '#F7D7BF', '#F6E6BF', '#D7DEC4'];
