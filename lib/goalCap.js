// lib/goalCap.js
//
// The active-Goal cap as the screens use it: the freemium cap
// (lib/freemiumCaps.js capFor(profile, 'activeGoals'), by account age and
// plan), for everyone. (2026-12-11: the TEMP tester exception, which gave
// testers MAX_GOALS during the build, is gone, so testers see the soft cap
// too.) Plus the two pure helpers the Goals screen and Explore's My quests
// share, so neither draws the add form or the limit line before it knows
// the cap.
//
// The server cap (enforce_goal_cap, 0013) stays 5 active Goals for
// everyone; nothing here changes it.

import { capFor } from './freemiumCaps';

// { cap, ready } for the signed-in user. ready is false until the profile
// is there, so a screen never draws something it then has to change. cap
// is 0 while not ready.
export function useGoalCap(profile) {
  if (!profile) return { cap: 0, ready: false };
  return { cap: capFor(profile, 'activeGoals'), ready: true };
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
