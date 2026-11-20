// lib/goalCap.js
//
// The active-Goal cap as the screens use it: the freemium cap
// (lib/freemiumCaps.js capFor(profile, 'activeGoals'), by account age),
// except that testers get MAX_GOALS during the build (TEMP, below). Plus
// the two pure helpers the Goals screen and Explore's My quests share, so
// neither draws the add form or the limit line before it knows the cap.
//
// The server cap (enforce_goal_cap, 0013) stays 5 active Goals for
// everyone; nothing here changes it.

import { useEffect, useState } from 'react';
import { capFor } from './freemiumCaps';
import { MAX_GOALS } from './theme';
// TEMP tester goal cap - remove before production.
import { isTester } from './modeChoice';

// TEMP tester goal cap - remove before production. Testers get
// MAX_GOALS (the server's own cap); anyone else, or a tester check that
// failed or timed out (tester !== true), gets the normal freemium cap.
export function resolveGoalCap(tester, normalCap) {
  return tester === true ? MAX_GOALS : normalCap;
}

// { cap, ready } for the signed-in user. ready is false until the profile
// is there AND the tester check has answered (isTester never throws: an
// error or a timeout answers false), so a screen never draws something it
// then has to change. cap is 0 while not ready.
export function useGoalCap(profile) {
  const userId = profile?.id || null;
  // { userId, tester } of the last answer, so an answer for another
  // account (sign-out / sign-in) is never used.
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    // TEMP tester goal cap - remove before production.
    Promise.resolve()
      .then(() => isTester(userId))
      .catch(() => false)
      .then((tester) => {
        if (!cancelled) setAnswer({ userId, tester: tester === true });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const ready = !!profile && answer?.userId === userId;
  if (!ready) return { cap: 0, ready: false };
  return { cap: resolveGoalCap(answer.tester, capFor(profile, 'activeGoals')), ready: true };
}

// What the Goals screen shows where the add form goes:
//   'wait'  -- still loading, or the cap isn't known yet: draw neither;
//   'limit' -- activeCount >= cap: the limit line;
//   'form'  -- otherwise: the add form.
export function goalFormState({ loading, ready, activeCount, cap }) {
  if (loading || !ready) return 'wait';
  if (activeCount >= cap) return 'limit';
  return 'form';
}

export function goalLimitMessage(cap) {
  return `Goal limit reached (${cap} on your plan for now). Achieve or delete a Goal to add a new one.`;
}
