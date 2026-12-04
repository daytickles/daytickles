// TEMPORARY (closed testing) -- the bottom bar's tester "Test" button
// needs a route of its own to sit in the bar (app/(tabs)/_layout.js).
// Its button never navigates here (it opens the sheet in
// components/TestIdeasTab.js); a link straight to this route goes Home.
// Remove with components/TestIdeasTab.js before public release.
import { Redirect } from 'expo-router';

export default function TestIdeasRoute() {
  return <Redirect href="/home" />;
}
