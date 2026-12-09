// lib/uiMode.js
//
// TEMPORARY (closed testing) -- which look the app is showing right now:
// 'explore' (E&E) or 'reflect' (R&R, also while unknown). Set by
// lib/modeChoice.js each time a mode is read (readExploreMode), so it
// follows a new pick in Settings. No imports on purpose: lib/theme.js
// reads it too.
//
// Shared screens and components use it (through lib/exploreTheme.js) to
// swap R&R's browns for E&E's greys at render time. Nothing is stored.

let current = 'reflect';

export function setUiMode(mode) {
  current = mode === 'explore' ? 'explore' : 'reflect';
}

export function isExploreUi() {
  return current === 'explore';
}
