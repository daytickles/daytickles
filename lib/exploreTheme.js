// lib/exploreTheme.js
//
// TEMPORARY (closed testing) -- no browns in E&E (2026-12-10). R&R's
// colours (lib/theme.js C) stay exactly as they are; while the app shows
// E&E (lib/uiMode.js) shared screens use these instead:
//   rust        #7A3B1A -> EXPLORE_GREY       #756B63 (E&E's button grey)
//   rustDark    #4A1B0C -> EXPLORE_GREY_DARK  #5A524C (a darker shade)
//   sparkleText #8A5A12 -> EXPLORE_GREY_DARK
//   amberText   #412402 -> EXPLORE_GREY_DARK
//   the accent's dark shade (accentDark, brown for the default Rust
//   accent)            -> EXPLORE_GREY
// Contrast on the cream page #FBF3E7: #756B63 4.72, #5A524C 6.95 (to 1);
// cream text on them the same.
//
// How a shared file uses it:
//   - styles: wrap its StyleSheet in a function of C and pick by mode:
//       const styles = modeStyles((C) => StyleSheet.create({ ... }));
//     (the body is unchanged: its C is R&R's C, or EXPLORE_C in E&E);
//   - inline colours: MC.rust etc. (MC reads the mode each time);
//   - the accent's dark shade: accentDarkFor(profile?.accent_theme).

import { C, accentFor, darken } from './theme';
import { isExploreUi } from './uiMode';

export const EXPLORE_GREY = '#756B63';
export const EXPLORE_GREY_DARK = '#5A524C';

export const EXPLORE_C = {
  ...C,
  rust: EXPLORE_GREY,
  rustDark: EXPLORE_GREY_DARK,
  sparkleText: EXPLORE_GREY_DARK,
  amberText: EXPLORE_GREY_DARK,
};

// The colours for the look shown now: R&R's C, or EXPLORE_C in E&E.
export function modeC() {
  return isExploreUi() ? EXPLORE_C : C;
}

// C's names, read for the look shown now (MC.rust, MC.rustDark, ...).
export const MC = new Proxy({}, { get: (_, key) => modeC()[key] });

// The accent's dark shade (as each screen had it: darken(card, 0.35)),
// or E&E's grey in E&E.
export function accentDarkFor(accentId) {
  return isExploreUi() ? EXPLORE_GREY : darken(accentFor(accentId).card, 0.35);
}

// Both looks' styles, built once from the same function; the returned
// object reads from the look shown now (styles.title, ...).
export function modeStyles(build) {
  const rr = build(C);
  const ee = build(EXPLORE_C);
  return new Proxy({}, { get: (_, key) => (isExploreUi() ? ee : rr)[key] });
}
