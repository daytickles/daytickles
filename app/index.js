import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { isTester, getModeChoice, withTimeout, TESTER_CHECK_TIMEOUT_MS } from '../lib/modeChoice';

// TEMPORARY (closed testing, mockup M1): where an onboarded user goes.
// A tester with no stored mode choice on this phone goes to the mode
// choice once; everyone else goes to Home as before. The whole check is
// capped at TESTER_CHECK_TIMEOUT_MS, after which it carries on to Home,
// so start-up is never held up for longer than that.
function startRouteFor(userId) {
  const check = (async () => {
    if (!(await isTester(userId))) return '/home';
    return (await getModeChoice(userId)) ? '/home' : '/mode-choice';
  })();
  return withTimeout(check, TESTER_CHECK_TIMEOUT_MS, '/home');
}

export default function Index() {
  const { session, profile, loading } = useAuth();
  const userId = session?.user?.id;
  const onboarded = !loading && !!session && !!profile?.onboarded;
  // null while the tester check runs; then '/home' or '/mode-choice'.
  const [startRoute, setStartRoute] = useState(null);

  useEffect(() => {
    if (!onboarded) return undefined;
    let cancelled = false;
    startRouteFor(userId).then((route) => {
      if (!cancelled) setStartRoute(route);
    });
    return () => {
      cancelled = true;
    };
  }, [onboarded, userId]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!session) return <Redirect href="/login" />;
  if (profile && !profile.onboarded) return <Redirect href="/onboarding" />;
  if (onboarded && !startRoute) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }
  return <Redirect href={startRoute || '/home'} />;
}