# Full use, soft caps and Polaroid invites — spec draft (2026-12-05)

AGREED 2026-12-05 (all decisions below settled except the invite-link web address). Nothing is built. This replaces Moji (Founding Member) and the
"2 friends bring caps back up" boost in the Payments spec v2. Payments themselves
(monthly / annual / lifetime) are unchanged and still unbuilt.

Decisions are marked **[agreed]**.

---

## 1. The idea in one paragraph

Every new user gets **full use** of DayTickles for the first months. After that, gentle
**soft caps** start on things you give out or add, never on your own past content. You can
**earn more full use** by inviting friends: every Polaroid you share carries your personal
invite link, and each friend who joins through it and sticks around earns you **one more
month** of full use. Your friend gets an extra month too. Months add up; nothing is ever
taken away for a quiet week. Paying removes caps for good.

---

## 2. Retire Moji

Hide first, delete later. No real user is part-way through the Moji Quest (only the Vannie
test account holds a number, #25).

**Remove from the app (UI):**
- Crown icon in CornerNav (`showFoundingMember`).
- MOJI## badge on Home and the compact badge on EntryCard (`FoundingMemberBadge`).
- Moji mentions in HomeGuide, QuickStartCard and any help text.
- The `/founding-member` screen: redirect to Home (like Notifications in E&E).
- Moji / Mojician mentions on the privacy page and in the Play listing, if any.

**Keep for now (server):**
- `founding_member_*` tables, functions and `profiles.referral_code`.
- `referral_code` is reused by the invites below (section 5), so it stays for good.

**Never apply:** 0049 (Moji opt-in cooldown).

**Later:** one clean-up migration that drops the founding_member tables and functions,
after the new invite system is live and checked.

**[agreed]** Vannie's #25 is left in the dead tables; it goes with the clean-up migration.

---

## 3. Full use, then soft caps

**Full use:** the first **3 months** from sign-up (`trial_started_at`) **[agreed]** — long enough to form the habit before any limit shows.

**Then soft caps** start, tapering over the following months to a floor that never reaches
zero (as now in `lib/freemiumCaps.js`). Today the taper starts at month 2; it moves to
start after the full-use period.

Earned invite months (section 5) push the start of caps further out.

### Never capped (both modes)

Your own record and reflection: Calendar, Journal, Notes, Weekly Summary (R&R),
Today's, Quick Tickle, Day Dots, Pssst!, Tickle Stash, Tickle Pics, editing or ticking off
anything you already have.

Only **adding something new** or **giving something out** uses an allowance.

### R&R caps (already live in freemiumCaps.js, numbers per week unless noted)

| Feature | Full use | Step 1 | Step 2 | Floor |
|---|---|---|---|---|
| Likes given | no limit | 30 | 20 | 10 |
| Polaroids shared | no limit | 10 | 7 | 5 |
| High Fives given | no limit | 20 | 10 | 3 |
| Ripple photo Tickles | no limit | 10 | 5 | 3 |
| Ripple attached photos | no limit | 10 | 5 | 3 |
| Ripple text Tickles | no limit | 20 | 10 | 5 |
| Following (at once) | no limit | 15 | 10 | 5 |
| Active goals (at once) | 5 | 4 | 2 | 1 |
| Multickles (at once) | no limit | 2 | 1 | 1 |
| Accent colours | all | 5 | 5 | 2 |

### New caps — both modes (so switching mode isn't a way round them)

| Feature | Full use | Step 1 | Step 2 | Floor |
|---|---|---|---|---|
| Nudges added (per week) | no limit | 15 | 10 | 7 |
| Goals | (active-goals cap above) | | | |
| Trackers (at once) | no limit | 3 | 2 | 1 |

- **Notes are never capped** (agreed: too close to journaling).
- Logging a goal step or a tracker, ticking a nudge done, and switching a Quest on for today
  never count.
- Numbers **[agreed]**. Trackers work like goals: existing ones stay if a user is over the
  limit; they just can't add a new one until below it.

### Rhythm (E&E) on the capped tier

Rhythm stays, showing **this week only**. The week arrows and the small rings for earlier
weeks show a padlock with one line ("Earlier weeks come back with full use"). Earlier
weeks stay readable in the **Calendar**. Nothing a user had is taken away.

---

## 4. How it's explained (upfront, never a surprise)

- **At sign-up / welcome:** one plain line, e.g. "DayTickles is fully yours for 3 months.
  After that a few things get gentle weekly limits — your own entries never do. Invite a
  friend to keep full use longer."
- **Settings > Your plan:** shows "Full use until 4 March" (or "Gentle limits since …"),
  earned months, friends who joined, and the invite link.
- **Two weeks before caps start:** one quiet card on Home, once. No countdown, no red.
- **When a limit is reached:** a calm note saying when it resets, with "Invite a friend"
  and (once payments exist) "Get full use".
- Tone: no guilt, no streaks, no "you're losing…".

---

## 5. Polaroid invites

### What goes on the card

A Polaroid shared outside the app gets a small footer: **"Made with DayTickles"** and the
sender's short invite link (e.g. `daytickles.app/i/<code>`), using the existing
`profiles.referral_code`.

- Small and quiet, below the caption strip, so the card stays the user's.
- **[agreed]** A switch in Settings leaves the footer off; it is on by default.
  Without the link, the share just doesn't earn anything.
- Text shares (no card) can carry the same link in the message text.

### How a join is counted

1. The friend taps the link → the web page sends them to the Play Store with the code
   attached (Play's install referrer).
2. On first launch the app reads the code (`expo-application` already offers
   `getInstallReferrerAsync`; installed, not yet used) and stores it on the new profile.
3. If the code is lost on the way, sign-up has an optional "Invited by a friend? Enter
   their code" field.
4. The friend **qualifies** once they've been active on **10 of their first 14 days**
   **[agreed]** (same idea as the "2 weeks daily active" bar in Payments spec v2).

### What each side gets

- **The inviter:** +1 month of full use per qualifying friend. If they're already in caps,
  full use comes back at once for that month. Months add up with no limit.
- **The friend:** +1 month on top of the normal full-use period (e.g. 4 months instead of
  3), added when they join.
- Both get a small, warm note when it happens ("Sam joined DayTickles through your
  Polaroid — one more month of full use, on us").

### Keeping it fair

- One code per new account; a phone that has already signed up can't qualify again
  **[check: what we can detect without collecting device ids]**.
- You can't invite yourself (same account / same email domain checks as far as practical).
- Qualifying is decided on the server, never on the phone.

### Paid users

Paid users have no caps already. **[agreed]** Their invites earn a thank-you note for now;
revisit (e.g. a free month off their subscription) once billing exists.

---

## 6. What changes in the code (outline)

- `lib/freemiumCaps.js`: tier from `full_use_until` instead of raw account age; new
  Nudges / Trackers caps; full-use period first.
- New column(s) on `profiles`: `full_use_until` (date), `invited_by` (profile id),
  `invite_qualified_at`; a table `invite_rewards` (who, for which friend, when).
- Server function to check qualification daily (or on the friend's app open) and extend
  both `full_use_until` dates.
- Polaroid card renderer: footer with link; share text adds the link.
- A small web page for `/i/<code>` that forwards to the Play Store with the referrer.
- Settings > Your plan screen. Welcome line. Two-week heads-up card.
- Rhythm: lock earlier weeks on the capped tier.
- Moji removal (section 2).
- Privacy page: say that the invite code links the two accounts, and nothing else is
  shared.

Suggested order: (1) Moji hidden, (2) full-use period + Settings line + caps shift,
(3) E&E caps + Rhythm lock, (4) invite link on Polaroids + join counting + rewards.
Each slice phone-tested before the next.

---

## 7. Decisions and what is still open

Agreed 2026-12-05: 3 months full use; Nudges 15 / 10 / 7 per week; Trackers 3 / 2 / 1 at
once; friend qualifies on 10 of their first 14 days; footer switch in Settings, default on;
paid users' invites get a thank-you only; Vannie #25 left until the clean-up migration.

Still open:
1. The web address for the invite link (needs a small web page that forwards to the
   Play Store). Needed before slice 4 only.
2. Check (when building slice 4): what repeat-sign-up detection is possible without
   collecting device ids.
