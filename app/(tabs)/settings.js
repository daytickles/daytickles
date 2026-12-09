import { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, Switch, StyleSheet, ScrollView, Linking, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { C, ACCENT_THEMES, textOn, withAlpha, NATURE_ORDER } from '../../lib/theme';
import { showAlert, showSaveFailed } from '../../lib/themedAlert';
import { DEFAULT_WEEK_START_DAY } from '../../lib/week';
import { allowedAccentThemeIds, alertCapBlocked, capFor, planStatus, planDateText, NEVER_LIMITED_LINE } from '../../lib/freemiumCaps';
import { inviteLink, inviteMessage, fetchInviteRewards, INVITE_EXPLAINER } from '../../lib/invites';
import { flagEmoji, countryNameFor } from '../../lib/country';
import Button from '../../components/Button';
import HomeGuide from '../../components/HomeGuide';
import AboutModal from '../../components/AboutModal';
import CountryPickerModal from '../../components/CountryPickerModal';
import PinSetupModal from '../../components/PinSetupModal';
import DeleteAccountModal from '../../components/DeleteAccountModal';
import NatureIcon from '../../components/NatureIcon';
import WallpaperBackground from '../../components/WallpaperBackground';
import CornerNav from '../../components/CornerNav';
import SettingsSection from '../../components/SettingsSection';
import {
  requestReminderPermission,
  scheduleDailyReminder,
  cancelDailyReminder,
  cancelAwarenessCueSchedule,
  sendAwarenessCueTestCue,
} from '../../lib/reminders';
import { isReviewAvailable, requestReview } from '../../lib/rateUs';
import { hasPinSet, clearPin } from '../../lib/pinLock';
import { deleteAccount } from '../../lib/deleteAccount';
import { BUTTON_HEIGHT, BUTTON_HIT_SLOP, BUTTON_RADIUS } from '../../lib/buttonSize';
import { HOME_PALETTES, HOME_PALETTE_SLOTS, homePaletteFor } from '../../lib/homePalette';
import { homeCardsFor, homeCardsValue, HOME_CARD_ROWS } from '../../lib/homeCards';
import {
  QUEST_KINDS, QUEST_TIME_ANY, minutesLabel, loadEveryTime, clearQuickQuestLocal,
} from '../../lib/quickQuests';
import { isTester, clearModeChoice, useExploreMode } from '../../lib/modeChoice';
// TEMP Explore wording - remove before production.
import { EXPLORE_VIBE_LABELS } from '../../lib/vibeProgress';
// TEMP Explore picks - remove before production.
import { clearExploreLocal } from '../../lib/exploreHome';
import { resetHints } from '../../lib/hints';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles, accentDarkFor } from '../../lib/exploreTheme';

// The Delete Account text link (about 26dp tall): 7 above (it sits 14dp
// under Sign Out, whose own slop is 7) and 11 below makes it 44dp to tap.
const DELETE_ACCOUNT_LINK_HIT_SLOP = { top: 7, bottom: 11 };

// 0=Sunday..6=Saturday, matching lib/week.js/profiles.week_start_day's
// own convention -- no translation needed between this list and what
// gets saved.
const WEEK_START_OPTIONS = [
  { day: 0, label: 'Su' },
  { day: 1, label: 'Mo' },
  { day: 2, label: 'Tu' },
  { day: 3, label: 'We' },
  { day: 4, label: 'Th' },
  { day: 5, label: 'Fr' },
  { day: 6, label: 'Sa' },
];

// Mirrors lib/theme.js's NATURE_LABELS (and create.js's
// TICKLE_NATURE_OPTIONS order) -- received/given/self, in that order.
const NATURE_LABELS = {
  received: 'Made me smile',
  given: 'Paying forward',
  self: 'For me',
};

const AWARENESS_CUE_TYPE_OPTIONS = [
  { value: 'vibrate', label: 'Vibrate' },
  { value: 'sound', label: 'Sound' },
];

const AWARENESS_CUE_FREQUENCY_OPTIONS = [
  { value: 'loose', label: 'Surprise me' },
  { value: 'exact', label: 'Exact count' },
];

const AWARENESS_CUE_MIN_COUNT = 1;
const AWARENESS_CUE_MAX_COUNT = 10;
const AWARENESS_CUE_DEFAULT_COUNT = 3;

// Curated presets rather than a free-form time picker -- there's no
// time-picker UI anywhere in this codebase yet, and adding one (a new
// native dependency) wasn't worth it for a first version. Minutes
// since local midnight, matching profiles.awareness_cue_window_*'s own
// convention. The defaults (420/1140) exactly match 'daytime' below, so
// a never-touched profile always renders a real selection, never a
// blank/custom state -- 'daytime' is the intended default preset
// regardless of what any other preset's own values are, so this stays
// tied to it specifically (see migration 0051 for the matching DB
// column defaults).
const AWARENESS_CUE_WINDOW_PRESETS = [
  { key: 'morning', label: '6am - 12pm', startMinute: 6 * 60, endMinute: 12 * 60 },
  { key: 'daytime', label: '7am - 7pm', startMinute: 7 * 60, endMinute: 19 * 60 },
  { key: 'afternoon_evening', label: '12pm - 10pm', startMinute: 12 * 60, endMinute: 22 * 60 },
  { key: 'all_day', label: '6am - 11pm', startMinute: 6 * 60, endMinute: 23 * 60 },
];

// Shared by both Daily and Weekly Vibe Targets -- handleAdjustGoal below
// is already generic over the column name, so both goal concepts read
// and write through this same local state object rather than needing
// separate handlers.
const GOAL_PREFIXES = ['daily_goal_', 'weekly_goal_'];
// The Vibe Targets card's two periods; value is the column prefix
// (daily_goal_<vibe> / weekly_goal_<vibe>).
const VIBE_TARGET_PERIODS = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
];

function buildGoalValues(profile) {
  return Object.fromEntries(
    GOAL_PREFIXES.flatMap((prefix) =>
      NATURE_ORDER.map((key) => [`${prefix}${key}`, profile?.[`${prefix}${key}`] ?? null])
    )
  );
}

// The Quick Quest dice row's second line, from the saved "Use this every
// time" choice (lib/quickQuests.js loadEveryTime), or "Asks each time".
function questDiceLine(choice) {
  if (!choice) return 'Asks each time';
  const kind = choice.kind === 'any'
    ? 'any kind'
    : (QUEST_KINDS.find((k) => k.key === choice.kind)?.label || '').toLowerCase();
  const length = choice.maxMinutes === QUEST_TIME_ANY ? 'any length' : `up to ${minutesLabel(choice.maxMinutes)}`;
  return `Straight to a quest: ${kind}, ${length}`;
}

// Settings > Account > Your plan: where this account stands
// (lib/freemiumCaps.js planStatus).
function planLine(profile) {
  if (!profile) return '';
  const st = planStatus(profile);
  if (st.kind === 'paid') return 'Full use, with no limits. Thank you for supporting DayTickles.';
  if (st.kind === 'full') {
    return st.endsAt
      ? `Full use until ${planDateText(st.endsAt)}. After that, a few things you add or give each week get gentle limits.`
      : 'Full use for your first 3 months. After that, a few things you add or give each week get gentle limits.';
  }
  return `Gentle weekly limits since ${planDateText(st.since)}, on a few things you add or give.`;
}

export default function Settings() {
  const { profile, setProfile, refreshProfile } = useAuth();
  // TEMP Explore wording: the Vibe Targets rows say Grin / Give / Glow for
  // testers in Explore only; this file's NATURE_LABELS otherwise,
  // including while the mode is 'unknown'.
  const exploreMode = useExploreMode(profile?.id);
  const vibeTargetLabels = exploreMode === 'explore' ? EXPLORE_VIBE_LABELS : NATURE_LABELS;
  // TEMP E&E (2026-12-10): settings that only apply to R&R are hidden
  // while this phone shows E&E (Look and feel, Manage Blogbits, Notify me
  // of new likes, How DayTickles works). Their values stay and show again in R&R.
  const showRrOnly = exploreMode !== 'explore';
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const accentDark = accentDarkFor(profile?.accent_theme);
  // Accent colors this account's age tier allows (lib/freemiumCaps.js).
  const allowedThemeIds = profile ? allowedAccentThemeIds(profile) : ACCENT_THEMES.map((t) => t.id);
  const [showGuide, setShowGuide] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [savingTheme, setSavingTheme] = useState(null);
  const [savingHomePalette, setSavingHomePalette] = useState(null);
  // The Home cards key being saved, or null.
  const [savingHomeCard, setSavingHomeCard] = useState(null);
  // Which Settings sections are open: all start closed. Kept while the
  // app is open, not saved.
  const [openSections, setOpenSections] = useState({});
  // The Vibe Targets card's Daily | Weekly switch.
  const [vibeTargetPeriod, setVibeTargetPeriod] = useState('daily');
  const [savingWeekStartDay, setSavingWeekStartDay] = useState(null);
  const [savingNotifyOnLikes, setSavingNotifyOnLikes] = useState(false);
  const [savingCountry, setSavingCountry] = useState(false);
  const [savingDailyReminder, setSavingDailyReminder] = useState(false);
  const [notifyOnLikes, setNotifyOnLikes] = useState(!!profile?.notify_on_likes);
  const [dailyReminderEnabled, setDailyReminderEnabled] = useState(!!profile?.daily_reminder);
  const [goalValues, setGoalValues] = useState(() => buildGoalValues(profile));
  const [savingGoal, setSavingGoal] = useState(null);
  const [reminderPermissionDenied, setReminderPermissionDenied] = useState(false);
  // Separate from the reminder's flag so a denial only warns under the
  // card where it happened.
  const [cuePermissionDenied, setCuePermissionDenied] = useState(false);
  const [savingAwarenessCue, setSavingAwarenessCue] = useState(false);
  const [awarenessCue, setAwarenessCue] = useState(() => ({
    enabled: !!profile?.awareness_cue_enabled,
    type: profile?.awareness_cue_type,
    soundConfirmed: profile?.awareness_cue_sound_confirmed,
    frequencyMode: profile?.awareness_cue_frequency_mode,
    count: profile?.awareness_cue_count,
    windowStartMinute: profile?.awareness_cue_window_start_minute,
    windowEndMinute: profile?.awareness_cue_window_end_minute,
  }));
  // Shared across type/frequency/count/window -- these are independent,
  // fast writes rarely pressed in rapid succession, so one flag is
  // enough rather than four (unlike savingGoal, which is genuinely
  // keyed per-column since multiple goal steppers can be mid-save at
  // once).
  const [savingAwarenessCueOption, setSavingAwarenessCueOption] = useState(false);
  // Separate from savingAwarenessCueOption: covers the "fire test cue,
  // wait, ask Did you hear it?" flow specifically, which is a multi-
  // second round trip rather than a fast write -- kept distinct so the
  // pill row's disabled state can (later) read differently if needed,
  // and so this flow's own timing isn't tangled with the shared flag's.
  const [testingAwarenessCueSound, setTestingAwarenessCueSound] = useState(false);
  const [tokensEnabled, setTokensEnabled] = useState(profile?.tokens_enabled !== false);
  const [savingTokensEnabled, setSavingTokensEnabled] = useState(false);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [togglingPinLock, setTogglingPinLock] = useState(false);
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  // TEMP previewer yes/no - remove before production.
  // null = not answered (or not loaded); 'yes' / 'no' = saved answer.
  const [previewerInterest, setPreviewerInterest] = useState(null);
  const [changingPreviewerAnswer, setChangingPreviewerAnswer] = useState(false);
  const [savingPreviewerInterest, setSavingPreviewerInterest] = useState(false);
  // Quick Quest dice: the saved "Use this every time" choice
  // ({ kind, maxMinutes }) or null. On this phone only (AsyncStorage,
  // lib/quickQuests.js), so it's re-read each time Settings gains focus --
  // right after coming back from the Quick Quest pick screen.
  const [questChoice, setQuestChoice] = useState(null);
  // TEMP mode choice (mockup M1) - remove before production.
  // true only for a tester (lib/modeChoice.js), re-checked each time
  // Settings gains focus; shows the "Show the mode choice again" card.
  const [showModeChoiceLine, setShowModeChoiceLine] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!profile?.id) {
        setShowModeChoiceLine(false);
        return undefined;
      }
      let cancelled = false;
      isTester(profile.id).then((tester) => {
        if (!cancelled) setShowModeChoiceLine(tester);
      });
      return () => {
        cancelled = true;
      };
    }, [profile?.id])
  );

  useFocusEffect(
    useCallback(() => {
      if (!profile?.id) {
        setQuestChoice(null);
        return undefined;
      }
      let cancelled = false;
      loadEveryTime(profile.id).then((choice) => {
        if (!cancelled) setQuestChoice(choice);
      });
      return () => {
        cancelled = true;
      };
    }, [profile?.id])
  );

  // PIN lock is local-only (SecureStore, see lib/pinLock.js) — not part
  // of profile, so its current state has to be read on mount rather than
  // coming from AuthContext.
  useEffect(() => {
    hasPinSet().then(setPinEnabled);
  }, []);

  // TEMP previewer yes/no - remove before production.
  // Read straight from the row on open rather than from AuthContext's
  // profile: previewer_interest isn't in RENDER_RELEVANT_FIELDS, so a
  // refreshProfile() would never pass a changed answer through. If the
  // column doesn't exist yet the select just errors and the question
  // shows unanswered.
  useEffect(() => {
    if (!profile?.id) return;
    supabase
      .from('profiles')
      .select('previewer_interest')
      .eq('id', profile.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return;
        const value = data?.previewer_interest;
        setPreviewerInterest(value === 'yes' || value === 'no' ? value : null);
      })
      .catch(() => {});
  }, [profile?.id]);

  // notify_on_likes and daily_reminder are intentionally local-state-only
  // (see project memory: tickle-nature-toggle-bug) -- these effects keep
  // that local state in sync if the shared profile updates for any other
  // reason (e.g. Home's own focus-triggered reconciliation, another device).
  useEffect(() => {
    setNotifyOnLikes(!!profile?.notify_on_likes);
  }, [profile?.notify_on_likes]);

  useEffect(() => {
    setDailyReminderEnabled(!!profile?.daily_reminder);
  }, [profile?.daily_reminder]);

  useEffect(() => {
    setTokensEnabled(profile?.tokens_enabled !== false);
  }, [profile?.tokens_enabled]);

  useEffect(() => {
    setGoalValues(buildGoalValues(profile));
  }, GOAL_PREFIXES.flatMap((prefix) => NATURE_ORDER.map((key) => profile?.[`${prefix}${key}`])));

  useEffect(() => {
    setAwarenessCue({
      enabled: !!profile?.awareness_cue_enabled,
      type: profile?.awareness_cue_type,
      soundConfirmed: profile?.awareness_cue_sound_confirmed,
      frequencyMode: profile?.awareness_cue_frequency_mode,
      count: profile?.awareness_cue_count,
      windowStartMinute: profile?.awareness_cue_window_start_minute,
      windowEndMinute: profile?.awareness_cue_window_end_minute,
    });
  }, [
    profile?.awareness_cue_enabled,
    profile?.awareness_cue_type,
    profile?.awareness_cue_sound_confirmed,
    profile?.awareness_cue_frequency_mode,
    profile?.awareness_cue_count,
    profile?.awareness_cue_window_start_minute,
    profile?.awareness_cue_window_end_minute,
  ]);

  // Clears what this device keeps for the signed-in person -- the daily
  // reminder, the Awareness Cue schedule, the PIN and the Quick Quest
  // seen list and dice choice -- so the next person to sign in (or a
  // deleted account) doesn't inherit them. Each step is best-effort: a
  // failure is logged and never blocks leaving.
  async function clearLocalDeviceState() {
    // clearQuickQuestLocal never throws (lib/quickQuests.js).
    if (profile?.id) await clearQuickQuestLocal(profile.id);
    if (profile?.id) await clearExploreLocal(profile.id);
    try {
      await cancelDailyReminder();
    } catch (err) {
      console.warn('cancelDailyReminder failed', err);
    }
    try {
      await cancelAwarenessCueSchedule();
    } catch (err) {
      console.warn('cancelAwarenessCueSchedule failed', err);
    }
    try {
      await clearPin();
    } catch (err) {
      console.warn('clearPin failed', err);
    }
  }

  async function signOut() {
    await clearLocalDeviceState();
    await supabase.auth.signOut();
    // replace() alone only swaps the current top-of-stack entry — since
    // Settings is reached via router.push from Home, that would leave
    // Home stranded underneath, still mounted (confirmed live: this was
    // the actual cause of the Home guide's stacking-Modal bug).
    // dismissAll() first pops every pushed screen back to the stack's
    // root before replace swaps that root for /login, so nothing
    // survives sign-out. Settings is a tab now, so there may be nothing
    // pushed to dismiss: only dismiss when something can be.
    if (router.canDismiss()) router.dismissAll();
    router.replace('/login');
  }

  // Hints (components/HintCard.js): every hint shows again, on this phone.
  async function replayHints() {
    const ok = await resetHints(profile?.id);
    showAlert(
      ok ? 'Hints will show again' : "Couldn't reset hints",
      ok ? 'You will see each hint again the next time you open its screen.' : 'Please try again.',
    );
  }

  function confirmDeleteAccount() {
    showAlert(
      'Delete your account?',
      "This permanently deletes your account and everything in it — your Tickles, likes, follows, Goals, Blogbits, Nudges & Notes, trackers, rewards and tokens, Quick Quest records, High Fives, shared photos and Day Dots. There's no way to undo this.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', style: 'destructive', onPress: () => setShowDeleteConfirm(true) },
      ]
    );
  }

  // Deletion itself already succeeded server-side by the time this
  // runs (that's the source of truth) — signOut() here is just local
  // cleanup, so its own success/failure doesn't gate navigating away.
  async function handleDeleteAccount() {
    setDeleteError('');
    setDeletingAccount(true);

    const { error } = await deleteAccount();
    setDeletingAccount(false);

    if (error) {
      setDeleteError('Something went wrong — please try again.');
      return;
    }

    setShowDeleteConfirm(false);
    await clearLocalDeviceState();
    await supabase.auth.signOut().catch(() => {});
    if (router.canDismiss()) router.dismissAll();
    router.replace('/login');
  }

  async function handlePickTheme(themeId) {
    if (!profile || themeId === profile.accent_theme) return;
    if (!allowedThemeIds.includes(themeId)) {
      alertCapBlocked({ feature: 'accentColors', cap: capFor(profile, 'accentColors') }, profile);
      return;
    }
    const previous = profile;

    setProfile({ ...profile, accent_theme: themeId });
    setSavingTheme(themeId);

    const { error } = await supabase.from('profiles').update({ accent_theme: themeId }).eq('id', profile.id);
    setSavingTheme(null);

    if (error) {
      setProfile(previous);
      showSaveFailed();
    } else {
      refreshProfile();
    }
  }

  // Home colours: same press / save / revert as handlePickTheme, with no
  // tier check (every set is free). Stores the set's id ('classic' too).
  function toggleSection(key) {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handlePickHomePalette(paletteId) {
    if (!profile || paletteId === homePaletteFor(profile).id) return;
    const previous = profile;

    setProfile({ ...profile, home_palette: paletteId });
    setSavingHomePalette(paletteId);

    const { error } = await supabase.from('profiles').update({ home_palette: paletteId }).eq('id', profile.id);
    setSavingHomePalette(null);

    if (error) {
      setProfile(previous);
      showSaveFailed();
    } else {
      refreshProfile();
    }
  }

  // Home cards: same press / save / revert as handlePickHomePalette. Saves
  // the whole on-list (lib/homeCards.js), so a null home_cards becomes
  // the explicit list on the first change.
  async function handleToggleHomeCard(key, on) {
    if (!profile || homeCardsFor(profile)[key] === on) return;
    const previous = profile;
    const value = homeCardsValue({ ...homeCardsFor(profile), [key]: on });

    setProfile({ ...profile, home_cards: value });
    setSavingHomeCard(key);

    const { error } = await supabase.from('profiles').update({ home_cards: value }).eq('id', profile.id);
    setSavingHomeCard(null);

    if (error) {
      setProfile(previous);
      showSaveFailed();
    } else {
      refreshProfile();
    }
  }

  async function handlePickWeekStartDay(day) {
    const current = profile?.week_start_day ?? DEFAULT_WEEK_START_DAY;
    if (!profile || day === current) return;
    const previous = profile;

    setProfile({ ...profile, week_start_day: day });
    setSavingWeekStartDay(day);

    const { error } = await supabase.from('profiles').update({ week_start_day: day }).eq('id', profile.id);
    setSavingWeekStartDay(null);

    if (error) {
      setProfile(previous);
      showSaveFailed();
    } else {
      refreshProfile();
    }
  }

  // Local-state-only (no setProfile()/refreshProfile()) -- see project
  // memory: tickle-nature-toggle-bug. notify_on_likes has no other
  // consumer anywhere in the app; Home's own focus-triggered
  // reconciliation keeps the shared profile eventually consistent.
  async function handleToggleNotifyOnLikes(value) {
    if (!profile) return;
    const previous = notifyOnLikes;

    setNotifyOnLikes(value);
    setSavingNotifyOnLikes(true);

    const { error } = await supabase
      .from('profiles')
      .update({ notify_on_likes: value })
      .eq('id', profile.id);
    setSavingNotifyOnLikes(false);

    if (error) {
      setNotifyOnLikes(previous);
      showSaveFailed();
    }
  }

  // Local-state-only (no setProfile()/refreshProfile()) -- see project
  // memory: tickle-nature-toggle-bug. Read cross-screen by CornerNav
  // (all four tabs, to decide whether to show the token circle), same
  // shape as day_journal_enabled's dependents -- CornerNav's own
  // focus-triggered refreshProfile() (see components/CornerNav.js) is
  // the reconciliation point that keeps the shared profile eventually
  // consistent, regardless of which tab Settings was opened from.
  // Settings > Account > Your plan: invites (lib/invites.js).
  const [inviteLinkOn, setInviteLinkOn] = useState(profile?.invite_link_on !== false);
  const [savingInviteLinkOn, setSavingInviteLinkOn] = useState(false);
  useEffect(() => {
    setInviteLinkOn(profile?.invite_link_on !== false);
  }, [profile?.invite_link_on]);
  const [inviteRewards, setInviteRewards] = useState([]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchInviteRewards(profile?.id)
        .then((rows) => { if (live) setInviteRewards(rows); })
        .catch(() => {});
      return () => { live = false; };
    }, [profile?.id])
  );

  async function handleToggleInviteLink(value) {
    if (!profile) return;
    const previous = inviteLinkOn;
    setInviteLinkOn(value);
    setSavingInviteLinkOn(true);
    const { error } = await supabase
      .from('profiles')
      .update({ invite_link_on: value })
      .eq('id', profile.id);
    setSavingInviteLinkOn(false);
    if (error) {
      setInviteLinkOn(previous);
      showSaveFailed();
    }
  }

  async function shareInviteLink() {
    const link = inviteLink(profile?.referral_code);
    if (!link) return;
    try {
      await Share.share({ message: inviteMessage(link) });
    } catch {
      // The share sheet closing early isn't an error worth showing.
    }
  }

  async function handleToggleTokens(value) {
    if (!profile) return;
    const previous = tokensEnabled;

    setTokensEnabled(value);
    setSavingTokensEnabled(true);

    const { error } = await supabase
      .from('profiles')
      .update({ tokens_enabled: value })
      .eq('id', profile.id);
    setSavingTokensEnabled(false);

    if (error) {
      setTokensEnabled(previous);
      showSaveFailed();
    }
  }

  // Requests permission before persisting the flag on — a denied
  // permission means the reminder can never actually fire, so the
  // toggle stays off and an inline note explains why rather than
  // silently saving a preference the OS won't honor. Local-state-only
  // (no setProfile()/refreshProfile()) -- see project memory:
  // tickle-nature-toggle-bug. Home's own reconciliation effect (gated on
  // profile?.daily_reminder) is already a best-effort safety net, not the
  // primary scheduling path -- the scheduleDailyReminder()/
  // cancelDailyReminder() calls below do the real work directly, so it
  // doesn't need the shared profile to update immediately.
  async function handleToggleDailyReminder(value) {
    if (!profile) return;
    setReminderPermissionDenied(false);

    if (value) {
      const granted = await requestReminderPermission();
      if (!granted) {
        setReminderPermissionDenied(true);
        return;
      }
    }

    const previous = dailyReminderEnabled;
    setDailyReminderEnabled(value);
    setSavingDailyReminder(true);

    const { error } = await supabase
      .from('profiles')
      .update({ daily_reminder: value })
      .eq('id', profile.id);
    setSavingDailyReminder(false);

    if (error) {
      setDailyReminderEnabled(previous);
      showSaveFailed();
      return;
    }

    try {
      if (value) {
        await scheduleDailyReminder();
      } else {
        await cancelDailyReminder();
      }
    } catch {
      // Preference is saved regardless — Home's mount reconciliation
      // will retry scheduling next time the app opens.
    }
  }

  // Reuses the exact same OS permission as the daily reminder (both are
  // just local expo-notifications scheduling), but keeps its own denial
  // flag (cuePermissionDenied) so the warning shows under this card. Unlike
  // handleToggleDailyReminder, this never calls the scheduler itself --
  // Home's own awareness_cue_*-gated effect is the only place that
  // does, to avoid the known duplicate-native-call race documented
  // there (backlog #29).
  async function handleToggleAwarenessCue(value) {
    if (!profile) return;
    if (value) {
      const granted = await requestReminderPermission();
      if (!granted) {
        setCuePermissionDenied(true);
        return;
      }
    }
    setCuePermissionDenied(false);

    const previous = awarenessCue.enabled;
    setAwarenessCue((prev) => ({ ...prev, enabled: value }));
    setSavingAwarenessCue(true);

    const { error } = await supabase.from('profiles').update({ awareness_cue_enabled: value }).eq('id', profile.id);
    setSavingAwarenessCue(false);

    if (error) {
      setAwarenessCue((prev) => ({ ...prev, enabled: previous }));
      showSaveFailed();
    }
  }

  // Mid-day settings-change invalidation, shared by every Awareness Cue
  // preference handler below (type/frequency/count/window). Nulls the
  // shared awareness_cue_schedule_generated_on marker -- both the
  // client (home.js) and server (claim_due_awareness_cue_users)
  // regeneration paths already treat null exactly like "not generated
  // yet today", so neither needs its own change -- and clears any of
  // the caller's own already-queued, undelivered server-side rows for
  // today, so a stale pre-change batch can't coexist with a fresh
  // regeneration and double up. Best-effort: a failure here just means
  // this one change reverts to the pre-fix once-daily behavior rather
  // than blocking the setting itself from saving. See migration 0045.
  async function invalidateAwarenessCueScheduleForToday() {
    try {
      await supabase.rpc('invalidate_awareness_cue_schedule_for_today');
    } catch {
      // best-effort -- see comment above
    }
  }

  // "Sound" re-tests every time it's picked, even if it was already the
  // selected type -- deliberately no early-return for that case, unlike
  // every other option here, since a device's real ability to play the
  // custom sound is what's being re-checked, not just the preference
  // value. See supabase/migrations/0044 for why this exists.
  async function handlePickAwarenessCueType(type) {
    if (!profile) return;

    if (type === 'sound') {
      setTestingAwarenessCueSound(true);
      try {
        await sendAwarenessCueTestCue();
      } catch {
        // Best-effort -- if scheduling itself throws, still ask; "did
        // you hear it" is a fair question (answer: no) either way.
      }
      // Roughly matches the test cue's own 2s TIME_INTERVAL trigger,
      // plus a little headroom for it to actually display.
      await new Promise((resolve) => setTimeout(resolve, 2500));
      setTestingAwarenessCueSound(false);

      showAlert(
        'Did you hear it?',
        'DayTickles just tried to play your Awareness Cue sound.',
        [
          { text: 'No', onPress: () => saveAwarenessCueType(type, false) },
          { text: 'Yes', onPress: () => saveAwarenessCueType(type, true) },
        ]
        // No dismiss-without-answering path -- an unanswered prompt
        // would leave awareness_cue_sound_confirmed at its previous
        // value, which could be a stale `true` from an earlier test.
        // Themed alerts are always button-only (no backdrop tap, no
        // Android back), so this needs no cancelable option.
      );
      return;
    }

    if (type === awarenessCue.type) return;
    saveAwarenessCueType(type, null);
  }

  async function saveAwarenessCueType(type, soundConfirmed) {
    const previous = { type: awarenessCue.type, soundConfirmed: awarenessCue.soundConfirmed };
    // Only a genuine vibrate<->sound change needs invalidating -- a
    // sound re-confirmation (type unchanged, only soundConfirmed
    // differs) doesn't, since the server path already resolves that
    // live at send time (no stale row possible) and an already-
    // scheduled local notification can't be retroactively re-pointed
    // to a different channel regardless.
    const typeChanged = type !== awarenessCue.type;
    const updates =
      type === 'sound' ? { awareness_cue_type: type, awareness_cue_sound_confirmed: soundConfirmed } : { awareness_cue_type: type };

    if (typeChanged) await invalidateAwarenessCueScheduleForToday();

    setAwarenessCue((prev) => ({ ...prev, type, ...(type === 'sound' ? { soundConfirmed } : {}) }));
    setSavingAwarenessCueOption(true);

    const { error } = await supabase.from('profiles').update(updates).eq('id', profile.id);
    setSavingAwarenessCueOption(false);

    if (error) {
      setAwarenessCue((prev) => ({ ...prev, ...previous }));
      showSaveFailed();
    }
  }

  // Switching into 'exact' mode backfills a real count immediately if
  // one was never set, so the stepper below never renders against a
  // null baseline.
  async function handlePickAwarenessCueFrequencyMode(mode) {
    if (!profile || mode === awarenessCue.frequencyMode) return;
    const previous = { frequencyMode: awarenessCue.frequencyMode, count: awarenessCue.count };
    const update = { awareness_cue_frequency_mode: mode };
    if (mode === 'exact' && !awarenessCue.count) {
      update.awareness_cue_count = AWARENESS_CUE_DEFAULT_COUNT;
    }

    await invalidateAwarenessCueScheduleForToday();

    setAwarenessCue((prev) => ({
      ...prev,
      frequencyMode: mode,
      ...(update.awareness_cue_count ? { count: update.awareness_cue_count } : {}),
    }));
    setSavingAwarenessCueOption(true);

    const { error } = await supabase.from('profiles').update(update).eq('id', profile.id);
    setSavingAwarenessCueOption(false);

    if (error) {
      setAwarenessCue((prev) => ({ ...prev, ...previous }));
      showSaveFailed();
    }
  }

  async function handleAdjustAwarenessCueCount(delta) {
    if (!profile) return;
    const current = awarenessCue.count || AWARENESS_CUE_DEFAULT_COUNT;
    const next = Math.min(AWARENESS_CUE_MAX_COUNT, Math.max(AWARENESS_CUE_MIN_COUNT, current + delta));
    if (next === current) return;
    const previous = awarenessCue.count;

    await invalidateAwarenessCueScheduleForToday();

    setAwarenessCue((prev) => ({ ...prev, count: next }));
    setSavingAwarenessCueOption(true);

    const { error } = await supabase.from('profiles').update({ awareness_cue_count: next }).eq('id', profile.id);
    setSavingAwarenessCueOption(false);

    if (error) {
      setAwarenessCue((prev) => ({ ...prev, count: previous }));
      showSaveFailed();
    }
  }

  async function handlePickAwarenessCueWindow(preset) {
    if (!profile) return;
    const alreadySelected =
      awarenessCue.windowStartMinute === preset.startMinute &&
      awarenessCue.windowEndMinute === preset.endMinute;
    if (alreadySelected) return;

    const previous = { windowStartMinute: awarenessCue.windowStartMinute, windowEndMinute: awarenessCue.windowEndMinute };
    const update = {
      awareness_cue_window_start_minute: preset.startMinute,
      awareness_cue_window_end_minute: preset.endMinute,
    };

    await invalidateAwarenessCueScheduleForToday();

    setAwarenessCue((prev) => ({ ...prev, windowStartMinute: preset.startMinute, windowEndMinute: preset.endMinute }));
    setSavingAwarenessCueOption(true);

    const { error } = await supabase.from('profiles').update(update).eq('id', profile.id);
    setSavingAwarenessCueOption(false);

    if (error) {
      setAwarenessCue((prev) => ({ ...prev, ...previous }));
      showSaveFailed();
    }
  }

  // Stepper, not a free-text field -- clamps at 0 (stored as null, "off")
  // rather than going negative. null/0 both render as "Off"; there's no
  // separate concept of an explicit zero target. Takes the literal
  // column name rather than deriving it internally, since it's written
  // generically enough to back any of these goal columns --
  // daily_goal_<nature> and weekly_goal_<nature> (Daily/Weekly Vibe
  // Goals, below) both render controls. daily_total_goal's own "Weekly
  // Rhythm Goal" control is hidden (not deleted -- see migration 0034)
  // since the rhythm chart dropped its goal-line visualization when it
  // switched to the bubble grid, leaving that setting with no visible
  // effect anywhere.
  // Local-state-only (no setProfile()/refreshProfile()) -- see project
  // memory: tickle-nature-toggle-bug. Home's own focus-triggered
  // reconciliation effect keeps the shared profile (and isVibeLit's read
  // of it) eventually consistent.
  async function handleAdjustGoal(column, delta) {
    if (!profile) return;
    const current = goalValues[column] || 0;
    const next = Math.max(0, current + delta);
    const value = next === 0 ? null : next;
    const previous = goalValues[column] ?? null;

    setGoalValues((prev) => ({ ...prev, [column]: value }));
    setSavingGoal(column);

    const { error } = await supabase.from('profiles').update({ [column]: value }).eq('id', profile.id);
    setSavingGoal(null);

    if (error) {
      setGoalValues((prev) => ({ ...prev, [column]: previous }));
      showSaveFailed();
    }
  }

  // TEMP mode choice (mockup M1) - remove before production.
  // Clears this account's stored choice on this phone, then opens the
  // screen; Continue there saves a new choice and goes to Home.
  async function handleShowModeChoiceAgain() {
    if (!profile?.id) return;
    await clearModeChoice(profile.id);
    router.push('/mode-choice');
  }

  // TEMP previewer yes/no - remove before production.
  // Writes only previewer_interest on the signed-in user's own row. Any
  // error (including the column not existing yet) keeps the previous
  // answer on screen and shows the usual "Couldn't save that" alert.
  async function handlePickPreviewerInterest(answer) {
    if (!profile || savingPreviewerInterest) return;
    setSavingPreviewerInterest(true);

    let failed = false;
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ previewer_interest: answer })
        .eq('id', profile.id);
      failed = !!error;
    } catch {
      failed = true;
    }
    setSavingPreviewerInterest(false);

    if (failed) {
      showSaveFailed();
      return;
    }
    setPreviewerInterest(answer);
    setChangingPreviewerAnswer(false);
  }

  // Enabling only flips the Switch once PinSetupModal's enter-twice flow
  // actually saves a PIN (handlePinSetupComplete) — the toggle stays off
  // while the modal is open. Disabling has no confirmation step, matching
  // every other toggle in this screen.
  async function handleTogglePinLock(value) {
    if (value) {
      setShowPinSetup(true);
      return;
    }
    setTogglingPinLock(true);
    await clearPin();
    setTogglingPinLock(false);
    setPinEnabled(false);
  }

  function handlePinSetupComplete() {
    setShowPinSetup(false);
    setPinEnabled(true);
  }

  async function handleRateUs() {
    try {
      const available = await isReviewAvailable();
      if (available) await requestReview();
    } catch {
      // Native module may be unavailable on some builds — fail silently,
      // same as handleToggleDailyReminder's reminder scheduling.
    }
  }

  // code is a 2-letter country code, or null for "Prefer not to say" —
  // the DB-level format constraint (migration 0008) is the real guard;
  // this just has to pass through whatever the picker hands back.
  async function handleSelectCountry(code) {
    if (!profile) return;
    const previous = profile;

    setProfile({ ...profile, country: code });
    setSavingCountry(true);
    setShowCountryPicker(false);

    const { error } = await supabase
      .from('profiles')
      .update({ country: code })
      .eq('id', profile.id);
    setSavingCountry(false);

    if (error) {
      setProfile(previous);
      showSaveFailed();
    } else {
      refreshProfile();
    }
  }

  return (
    <WallpaperBackground>
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 12, paddingBottom: styles.content.paddingBottom + tabBarHeight },
      ]}
    >
      <View style={styles.titleRow}>
        <Text style={styles.title}>Settings</Text>
        <CornerNav style={styles.cornerNavInline} />
      </View>

      {/* TEMP previewer yes/no - remove before production. */}
      <View style={styles.card}>
        <Text style={styles.label}>Closed testing preview</Text>
        <Text style={styles.explainerText}>
          Would you be willing to take part in the 14-day closed test?
        </Text>
        <View style={{ height: 8 }} />
        {previewerInterest && !changingPreviewerAnswer ? (
          <>
            <Text
              style={styles.countryValue}
              accessibilityLabel={`Closed testing preview: you answered ${previewerInterest === 'yes' ? 'Yes' : 'No'}`}
              accessibilityLiveRegion="polite"
            >
              {`Thanks - you answered ${previewerInterest === 'yes' ? 'Yes' : 'No'}.`}
            </Text>
            <View style={{ height: 8 }} />
            <View style={styles.optionPillRow}>
              <TouchableOpacity
                hitSlop={BUTTON_HIT_SLOP}
                onPress={() => setChangingPreviewerAnswer(true)}
                accessibilityRole="button"
                accessibilityLabel="Change your closed testing preview answer"
              >
                <View style={styles.optionPill}>
                  <Text style={styles.optionPillText}>Change answer</Text>
                </View>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <View style={styles.optionPillRow}>
            {[
              { value: 'yes', label: "Yes, I'm in", a11y: "Yes, I'm in the 14-day closed test" },
              { value: 'no', label: 'No thanks', a11y: 'No thanks to the 14-day closed test' },
            ].map((option) => {
              const selected = previewerInterest === option.value;
              return (
                <TouchableOpacity
                  hitSlop={BUTTON_HIT_SLOP}
                  key={option.value}
                  onPress={() => handlePickPreviewerInterest(option.value)}
                  disabled={savingPreviewerInterest}
                  accessibilityRole="button"
                  accessibilityLabel={option.a11y}
                  accessibilityState={{ selected, disabled: savingPreviewerInterest }}
                >
                  <View style={[styles.optionPill, selected && { backgroundColor: accentDark, borderColor: accentDark }]}>
                    <Text style={[styles.optionPillText, selected && { color: textOn(accentDark) }]}>
                      {option.label}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* TEMP mode choice (mockup M1), testers only - remove before production. */}
      {showModeChoiceLine ? (
        <View style={styles.card}>
          <TouchableOpacity
            onPress={handleShowModeChoiceAgain}
            accessibilityRole="button"
            accessibilityLabel="Show the mode choice again"
            style={styles.modeChoiceRow}
          >
            <Text style={styles.toggleLabel}>Show the mode choice again</Text>
            <Ionicons name="chevron-forward" size={20} color={C.subtext} />
          </TouchableOpacity>
        </View>
      ) : null}

      <SettingsSection title="Goals and Rewards" open={!!openSections.goals} onToggle={() => toggleSection('goals')}>
        <View style={[styles.card, styles.cardInSection]}>
          <Button title="Manage Goals" onPress={() => router.push('/goals')} variant="secondary" />
          {showRrOnly && (
            <>
              <View style={styles.buttonSpacer} />
              <Button title="Manage Blogbits" onPress={() => router.push('/tales')} variant="secondary" />
            </>
          )}
        </View>
        <View style={[styles.card, styles.cardInSection]}>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Tokens & Rewards</Text>
            <Switch
              value={tokensEnabled}
              onValueChange={handleToggleTokens}
              disabled={savingTokensEnabled}
              trackColor={{ false: C.border, true: accentDark }}
              thumbColor={C.card}
            />
          </View>
          <Text style={styles.explainerText}>
            Earn tokens by tagging Tickles to a token-enabled Goal, by tapping Nailed it! on one, or by saving a Quick Quest, then spend them on rewards you
            set up yourself. Off hides this everywhere, regardless of your balance or any Goal's own
            toggle.
          </Text>
          <View style={styles.spacer} />
          <Button
            title="Manage Reward List"
            onPress={() => router.push('/wishlist')}
            variant="secondary"
            disabled={!tokensEnabled}
          />
        </View>
      </SettingsSection>

      {showRrOnly && (
        <SettingsSection title="Look and feel" open={!!openSections.look} onToggle={() => toggleSection('look')}>
          <View style={[styles.card, styles.cardInSection]}>
            <Text style={styles.label}>Accent colour</Text>
            <View style={styles.swatchRow}>
              {ACCENT_THEMES.map((theme) => {
                const selected = profile?.accent_theme === theme.id;
                // Still shown, just dimmed + padlocked -- tapping explains why.
                // The current theme is never shown locked even if it's past
                // this tier's allowance (grandfathered, stays applied).
                const locked = !selected && !allowedThemeIds.includes(theme.id);
                return (
                  <TouchableOpacity
                    key={theme.id}
                    onPress={() => handlePickTheme(theme.id)}
                    disabled={savingTheme !== null}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <View
                      style={[
                        styles.swatch,
                        { backgroundColor: theme.card },
                        selected && { borderColor: accentDark },
                        locked && styles.swatchLocked,
                      ]}
                    >
                      {selected && <Ionicons name="checkmark" size={18} color={textOn(theme.card)} />}
                      {locked && <Ionicons name="lock-closed" size={16} color={textOn(theme.card)} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={[styles.card, styles.cardInSection]}>
            <Text style={styles.label}>Home colours</Text>
            {HOME_PALETTES.map((palette) => {
              const selected = homePaletteFor(profile).id === palette.id;
              return (
                <TouchableOpacity
                  key={palette.id}
                  onPress={() => handlePickHomePalette(palette.id)}
                  disabled={savingHomePalette !== null}
                  style={[styles.paletteRow, selected && { borderColor: accentDark }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: savingHomePalette !== null }}
                  accessibilityLabel={`${palette.name}, ${HOME_PALETTE_SLOTS.length} colours${selected ? ', selected' : ''}`}
                >
                  <View style={styles.paletteDots}>
                    {HOME_PALETTE_SLOTS.map((slot) => (
                      <View key={slot} style={[styles.paletteDot, { backgroundColor: palette.deck[slot] }]} />
                    ))}
                  </View>
                  <Text style={styles.paletteName}>{palette.name}</Text>
                  {selected && <Ionicons name="checkmark" size={18} color={accentDark} />}
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={[styles.card, styles.cardInSection]}>
            <Text style={styles.label}>Home cards</Text>
            <Text style={styles.explainerText}>
              Choose which cards show on Home. A hidden card only disappears from Home. The feature
              and everything in it stays.
            </Text>
            {/* While no cards have been picked yet (home_cards null),
                every switch shows off; a flip saves an explicit list. */}
            {HOME_CARD_ROWS.map((row) => {
              const on = homeCardsFor(profile)[row.key];
              return (
                <View key={row.key} style={styles.homeCardRow}>
                  <View style={styles.toggleRow}>
                    <View style={styles.homeCardText}>
                      <Text style={styles.homeCardName}>{row.name}</Text>
                      <Text style={styles.explainerText}>{row.description}</Text>
                    </View>
                    <Switch
                      value={on}
                      onValueChange={(value) => handleToggleHomeCard(row.key, value)}
                      disabled={savingHomeCard !== null}
                      trackColor={{ false: C.border, true: accentDark }}
                      thumbColor={C.card}
                      accessibilityLabel={`${row.name} card on Home: ${row.description}`}
                    />
                  </View>
                  {on && row.onNote && <Text style={styles.homeCardOffNote}>{row.onNote}</Text>}
                  {!on && row.offNote && <Text style={styles.homeCardOffNote}>{row.offNote}</Text>}
                </View>
              );
            })}
            {/* Quick Quest dice: opens the pick screen (change=1, so a saved
                choice doesn't skip straight past it). */}
            <TouchableOpacity
              style={[styles.homeCardRow, styles.toggleRow]}
              onPress={() => router.push('/quick-quest?change=1')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Quick Quest dice, ${questDiceLine(questChoice)}`}
              accessibilityHint="Opens the screen where you choose a time and a kind."
            >
              <View style={styles.homeCardText}>
                <Text style={styles.homeCardName}>Quick Quest dice</Text>
                <Text style={styles.explainerText}>{questDiceLine(questChoice)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.subtext} />
            </TouchableOpacity>
          </View>
          <View style={[styles.card, styles.cardInSection]}>
            <Text style={styles.label}>Country</Text>
            <TouchableOpacity
              style={styles.countryRow}
              onPress={() => setShowCountryPicker(true)}
              disabled={savingCountry}
            >
              <Text style={styles.countryValue}>
                {profile?.country ? `${flagEmoji(profile.country)}  ${countryNameFor(profile.country)}` : 'Not set'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.explainerText}>
              Purely social — shows a flag next to your name so others can see roughly where you're
              tickling from. Never required, and you can change or clear it anytime.
            </Text>
          </View>
        </SettingsSection>
      )}

      <SettingsSection title="Your week" open={!!openSections.week} onToggle={() => toggleSection('week')}>
        <View style={[styles.card, styles.cardInSection]}>
          <Text style={styles.label}>Week starts on</Text>
          <View style={styles.weekDayRow}>
            {WEEK_START_OPTIONS.map((option) => {
              const selected = (profile?.week_start_day ?? DEFAULT_WEEK_START_DAY) === option.day;
              return (
                <TouchableOpacity
                  key={option.day}
                  onPress={() => handlePickWeekStartDay(option.day)}
                  disabled={savingWeekStartDay !== null}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <View style={[styles.daySwatch, selected && { backgroundColor: accentDark, borderColor: accentDark }]}>
                    {selected ? (
                      <Ionicons name="checkmark" size={16} color={textOn(accentDark)} />
                    ) : (
                      <Text style={styles.daySwatchLabel}>{option.label}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <View style={[styles.card, styles.cardInSection]}>
          <Text style={styles.label}>Vibe Targets</Text>
          <View style={styles.periodSwitch}>
            {VIBE_TARGET_PERIODS.map((period) => {
              const selected = vibeTargetPeriod === period.value;
              return (
                <TouchableOpacity
                  key={period.value}
                  onPress={() => setVibeTargetPeriod(period.value)}
                  style={[styles.periodOption, selected && { backgroundColor: accentDark, borderColor: accentDark }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={period.label}
                >
                  <Text style={[styles.periodOptionText, selected && { color: textOn(accentDark) }]}>{period.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {vibeTargetPeriod === 'daily' ? (
            <Text style={styles.explainerText}>
              Optional — set a daily target for any Vibe and its daily lightbulb lights up on Home once you hit it
              that day.
            </Text>
          ) : (
            <Text style={styles.explainerText}>
              Optional — set a weekly target for any Vibe and its weekly lightbulb lights up on Home once
              you hit it that week.
            </Text>
          )}
          <View style={{ height: 8 }} />
          {NATURE_ORDER.map((key) => {
            const column = `${vibeTargetPeriod}_goal_${key}`;
            const value = goalValues[column] || null;
            const saving = savingGoal === column;
            return (
              <View key={key} style={styles.vibeGoalRow}>
                <NatureIcon nature={key} size={18} color={C.subtext} style={styles.vibeGoalIcon} />
                <Text style={styles.vibeGoalLabel}>{vibeTargetLabels[key]}</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    onPress={() => handleAdjustGoal(column, -1)}
                    disabled={saving || !value}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="remove-circle-outline" size={20} color={value ? C.text : C.faint} />
                  </TouchableOpacity>
                  <Text style={styles.stepperValue}>{value || 'Off'}</Text>
                  <TouchableOpacity
                    onPress={() => handleAdjustGoal(column, 1)}
                    disabled={saving}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="add-circle-outline" size={20} color={C.text} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      </SettingsSection>

      <SettingsSection title="Reminders and privacy" open={!!openSections.reminders} onToggle={() => toggleSection('reminders')}>
        <View style={[styles.card, styles.cardInSection]}>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Daily reminder</Text>
            <Switch
              value={dailyReminderEnabled}
              onValueChange={handleToggleDailyReminder}
              disabled={savingDailyReminder}
              trackColor={{ false: C.border, true: accentDark }}
              thumbColor={C.card}
            />
          </View>
          <Text style={styles.explainerText}>
            Two gentle nudges a day: one at 08:00 and a "How was your day?" at 20:00.
          </Text>
          {reminderPermissionDenied && (
            <Text style={styles.explainerText}>
              Notifications permission was denied — enable it for DayTickles in your device settings
              to get the daily reminder.
            </Text>
          )}
        </View>
        <View style={[styles.card, styles.cardInSection]}>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Awareness Cue</Text>
            <Switch
              value={awarenessCue.enabled}
              onValueChange={handleToggleAwarenessCue}
              disabled={savingAwarenessCue}
              trackColor={{ false: C.border, true: accentDark }}
              thumbColor={C.card}
            />
          </View>
          <Text style={styles.explainerText}>
            A private vibration or sound burst a few times a day, at random moments — a personal
            nudge to notice what's happening right now. It shows only the app name: no message, no
            response expected.
          </Text>
          {cuePermissionDenied && (
            <Text style={styles.explainerText}>
              Notifications permission was denied — enable it for DayTickles in your device settings
              to get Awareness Cue.
            </Text>
          )}
          <View style={{ height: 8 }} />

          {awarenessCue.enabled && (
            <>
              <Text style={styles.label}>Cue type</Text>
              <View style={styles.optionPillRow}>
                {AWARENESS_CUE_TYPE_OPTIONS.map((option) => {
                  const selected = (awarenessCue.type || 'vibrate') === option.value;
                  return (
                    <TouchableOpacity
                      hitSlop={BUTTON_HIT_SLOP}
                      key={option.value}
                      onPress={() => handlePickAwarenessCueType(option.value)}
                      disabled={savingAwarenessCueOption || testingAwarenessCueSound}
                    >
                      <View style={[styles.optionPill, selected && { backgroundColor: accentDark, borderColor: accentDark }]}>
                        <Text style={[styles.optionPillText, selected && { color: textOn(accentDark) }]}>
                          {option.label}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {testingAwarenessCueSound && (
                <Text style={styles.explainerText}>Testing sound — one moment…</Text>
              )}
              <View style={styles.spacer} />

              <Text style={styles.label}>Frequency</Text>
              <View style={styles.optionPillRow}>
                {AWARENESS_CUE_FREQUENCY_OPTIONS.map((option) => {
                  const selected = (awarenessCue.frequencyMode || 'loose') === option.value;
                  return (
                    <TouchableOpacity
                      hitSlop={BUTTON_HIT_SLOP}
                      key={option.value}
                      onPress={() => handlePickAwarenessCueFrequencyMode(option.value)}
                      disabled={savingAwarenessCueOption}
                    >
                      <View style={[styles.optionPill, selected && { backgroundColor: accentDark, borderColor: accentDark }]}>
                        <Text style={[styles.optionPillText, selected && { color: textOn(accentDark) }]}>
                          {option.label}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.spacer} />

              {awarenessCue.frequencyMode === 'exact' && (
                <>
                  <Text style={styles.label}>How many times a day</Text>
                  <View style={styles.stepper}>
                    <TouchableOpacity
                      onPress={() => handleAdjustAwarenessCueCount(-1)}
                      disabled={savingAwarenessCueOption || (awarenessCue.count || AWARENESS_CUE_DEFAULT_COUNT) <= AWARENESS_CUE_MIN_COUNT}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Ionicons name="remove-circle-outline" size={20} color={C.text} />
                    </TouchableOpacity>
                    <Text style={styles.stepperValue}>{awarenessCue.count || AWARENESS_CUE_DEFAULT_COUNT}</Text>
                    <TouchableOpacity
                      onPress={() => handleAdjustAwarenessCueCount(1)}
                      disabled={savingAwarenessCueOption || (awarenessCue.count || AWARENESS_CUE_DEFAULT_COUNT) >= AWARENESS_CUE_MAX_COUNT}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Ionicons name="add-circle-outline" size={20} color={C.text} />
                    </TouchableOpacity>
                  </View>
                  <View style={styles.spacer} />
                </>
              )}

              <Text style={styles.label}>Active window</Text>
              <View style={styles.optionPillRow}>
                {AWARENESS_CUE_WINDOW_PRESETS.map((preset) => {
                  const selected =
                    (awarenessCue.windowStartMinute ?? 420) === preset.startMinute &&
                    (awarenessCue.windowEndMinute ?? 1140) === preset.endMinute;
                  return (
                    <TouchableOpacity
                      hitSlop={BUTTON_HIT_SLOP}
                      key={preset.key}
                      onPress={() => handlePickAwarenessCueWindow(preset)}
                      disabled={savingAwarenessCueOption}
                    >
                      <View style={[styles.optionPill, selected && { backgroundColor: accentDark, borderColor: accentDark }]}>
                        <Text style={[styles.optionPillText, selected && { color: textOn(accentDark) }]}>
                          {preset.label}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}
        </View>
        <View style={[styles.card, styles.cardInSection]}>
          {showRrOnly && (<>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Notify me of new likes</Text>
            <Switch
              value={notifyOnLikes}
              onValueChange={handleToggleNotifyOnLikes}
              disabled={savingNotifyOnLikes}
              trackColor={{ false: C.border, true: accentDark }}
              thumbColor={C.card}
            />
          </View>
          <Text style={styles.explainerText}>
            Controls push notifications only — likes always show up in your notification list
            either way.
          </Text>
          <View style={styles.spacer} />
          </>)}

          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>PIN lock</Text>
            <Switch
              value={pinEnabled}
              onValueChange={handleTogglePinLock}
              disabled={togglingPinLock}
              trackColor={{ false: C.border, true: accentDark }}
              thumbColor={C.card}
            />
          </View>
          <Text style={styles.explainerText}>
            Locks the app behind a PIN (with biometrics as a shortcut) every time it's opened or
            resumed from the background. Stored only on this device, never sent anywhere.
          </Text>
        </View>
      </SettingsSection>

      <SettingsSection title="Help and about" open={!!openSections.help} onToggle={() => toggleSection('help')}>
        {/* TEMP E&E: the guide is about R&R, so hidden in E&E (Replay hints stays). */}
        {showRrOnly && (
          <>
            <Button title="How DayTickles works" onPress={() => setShowGuide(true)} variant="secondary" />
            <View style={styles.buttonSpacer} />
          </>
        )}
        <Button title="Replay hints" onPress={replayHints} variant="secondary" />
        <View style={styles.buttonSpacer} />
        <Button title="About DayTickles" onPress={() => setShowAbout(true)} variant="secondary" />
        <View style={styles.buttonSpacer} />
        <Button title="Privacy Policy" onPress={() => Linking.openURL('https://daytickles.app/privacy')} variant="secondary" />
        <View style={styles.buttonSpacer} />
        <Button title="Rate Us" onPress={handleRateUs} variant="secondary" />
        <View style={styles.buttonSpacer} />
        <Button
          title="Feedback"
          onPress={() => Linking.openURL('mailto:feedback@daytickles.com')}
          variant="secondary"
        />
        <View style={styles.buttonSpacer} />
      </SettingsSection>

      <SettingsSection title="Account" open={!!openSections.account} onToggle={() => toggleSection('account')}>
        <Text style={styles.planTitle}>Your plan</Text>
        <Text style={styles.planText}>{planLine(profile)}</Text>
        <Text style={styles.explainerText}>{NEVER_LIMITED_LINE}</Text>
        <View style={styles.spacer} />

        {!!inviteLink(profile?.referral_code) && (
          <>
            <Text style={styles.planTitle}>Invite a friend</Text>
            <Text style={styles.planText}>{INVITE_EXPLAINER}</Text>
            <Text style={styles.planText}>
              Your invite code: <Text style={styles.inviteCode}>{profile.referral_code}</Text>
            </Text>
            {inviteRewards.length > 0 && (
              <Text style={styles.planText}>
                {inviteRewards.length === 1 ? '1 friend has' : `${inviteRewards.length} friends have`} joined so far:{' '}
                {inviteRewards.map((r) => r.username).join(', ')}. Thank you!
              </Text>
            )}
            <View style={styles.spacer} />
            <Button title="Share your invite link" onPress={shareInviteLink} variant="secondary" />
            <View style={styles.spacer} />
            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>Invite link on Polaroids</Text>
              <Switch
                value={inviteLinkOn}
                onValueChange={handleToggleInviteLink}
                disabled={savingInviteLinkOn}
                trackColor={{ false: C.border, true: accentDark }}
                thumbColor={C.card}
              />
            </View>
            <Text style={styles.explainerText}>
              Adds "Made with DayTickles" and your invite link under the Polaroids you share.
            </Text>
            <View style={styles.spacer} />
          </>
        )}

        <Button title="Backup & Restore Photos" onPress={() => router.push('/photo-backup')} variant="secondary" />
        <Text style={styles.explainerText}>
          Save your Tickle Pics and private photos to a file, so you don't lose them if you switch devices.
        </Text>
        <View style={styles.spacer} />

        <Button title="Sign Out" onPress={signOut} variant="secondary" />
        <View style={styles.buttonSpacer} />

        <TouchableOpacity onPress={confirmDeleteAccount} hitSlop={DELETE_ACCOUNT_LINK_HIT_SLOP} style={styles.deleteAccountLink}>
          <Text style={styles.deleteAccountLinkText}>Delete Account</Text>
        </TouchableOpacity>
      </SettingsSection>

      <HomeGuide visible={showGuide} onClose={() => setShowGuide(false)} />
      <AboutModal visible={showAbout} onClose={() => setShowAbout(false)} />
      <CountryPickerModal
        visible={showCountryPicker}
        value={profile?.country}
        onSelect={handleSelectCountry}
        onDismiss={() => setShowCountryPicker(false)}
      />
      <DeleteAccountModal
        visible={showDeleteConfirm}
        deleting={deletingAccount}
        error={deleteError}
        onConfirm={handleDeleteAccount}
        onCancel={() => {
          setShowDeleteConfirm(false);
          setDeleteError('');
        }}
      />
      <PinSetupModal
        visible={showPinSetup}
        onCancel={() => setShowPinSetup(false)}
        onComplete={handlePinSetupComplete}
      />
    </ScrollView>
    </WallpaperBackground>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  // Same title row as the Calendar's: the title (wraps to a second line
  // if it doesn't fit) and the CornerNav icons on the right. Its 24dp
  // bottom margin is the gap the title used to have.
  titleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24,
  },
  // Cancels CornerNav's own marginBottom inside titleRow (as on Calendar).
  cornerNavInline: { marginBottom: 0 },
  title: { fontSize: 22, fontWeight: 'bold', color: C.rustDark, flexShrink: 1 },
  card: {
    borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16,
    backgroundColor: withAlpha(C.subtext, 0.1), borderColor: C.border,
  },
  label: { fontSize: 14, color: C.subtext, marginBottom: 10 },
  // Cards inside a section sit 12dp apart (16 elsewhere).
  cardInSection: { marginBottom: 12 },
  // Vibe Targets: the Daily | Weekly switch. Each option is at least 44dp
  // tall (minHeight) and its label wraps at a large font size.
  periodSwitch: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  periodOption: {
    flex: 1, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.card,
  },
  periodOptionText: { fontSize: 14, fontWeight: '600', color: C.text, textAlign: 'center' },
  swatchRow: { flexDirection: 'row', gap: 14 },
  swatch: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'transparent',
  },
  swatchLocked: { opacity: 0.35 },
  // Home colours: one row per set (at least 44dp tall), the set's six deck
  // colours (HOME_PALETTE_SLOTS) as 16dp dots, its name, and a tick plus an accent ring on the
  // chosen one. The ring is always 2dp (transparent when not chosen), so
  // nothing shifts when the choice changes.
  paletteRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    minHeight: 44, paddingVertical: 8, paddingHorizontal: 10, marginBottom: 6,
    borderRadius: 12, borderWidth: 2, borderColor: 'transparent',
  },
  paletteDots: { flexDirection: 'row', gap: 4 },
  paletteDot: { width: 16, height: 16, borderRadius: 8 },
  paletteName: { flex: 1, fontSize: 15, color: C.text },
  // Home cards: one row per deck card (name, one-line description, its
  // Switch), at least 44dp tall; the off note sits under its row.
  homeCardRow: { marginTop: 12 },
  homeCardText: { flex: 1, minHeight: 44, justifyContent: 'center', marginRight: 12 },
  homeCardName: { fontSize: 15, color: C.text },
  homeCardOffNote: { fontSize: 12, color: C.text, lineHeight: 16, marginTop: 4 },
  // Narrower gap than swatchRow -- 7 day options vs 5 accent colors
  // need to fit the same content width.
  weekDayRow: { flexDirection: 'row', gap: 8 },
  daySwatch: {
    width: 36, height: 36, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: C.border, backgroundColor: C.card,
  },
  daySwatchLabel: { fontSize: 12, fontWeight: '600', color: C.subtext },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  toggleLabel: { flex: 1, fontSize: 15, color: C.text, marginRight: 12 },
  // TEMP mode choice line: at least 48dp to tap.
  modeChoiceRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  vibeGoalRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 6,
  },
  vibeGoalIcon: { marginRight: 10 },
  vibeGoalLabel: { flex: 1, fontSize: 15, color: C.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperValue: { fontSize: 15, fontWeight: '600', color: C.text, minWidth: 28, textAlign: 'center' },
  // 14 between wrapped lines, so the pills' 7dp tap-area slops meet
  // without overlapping; 8 between pills on a line (no side slop).
  optionPillRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 8 },
  // The app-wide pill height (lib/buttonSize.js), 44dp to tap.
  optionPill: {
    minHeight: BUTTON_HEIGHT, justifyContent: 'center', paddingHorizontal: 14, borderRadius: BUTTON_RADIUS,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.card,
  },
  optionPillText: { fontSize: 13, fontWeight: '600', color: C.text },
  countryRow: {
    paddingVertical: 12, paddingHorizontal: 14, marginBottom: 6,
    backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border,
  },
  countryValue: { fontSize: 15, color: C.text },
  explainerText: { fontSize: 12, color: C.subtext, lineHeight: 16 },
  planTitle: { fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 4 },
  planText: { fontSize: 14, color: C.text, lineHeight: 20, marginBottom: 4 },
  inviteCode: { fontWeight: '700', letterSpacing: 1 },
  spacer: { height: 12 },
  // Between two stacked buttons: 14, so their 7dp tap-area slops
  // (lib/buttonSize.js) meet without overlapping.
  buttonSpacer: { height: 14 },
  deleteAccountLink: { alignItems: 'center', paddingVertical: 4 },
  deleteAccountLinkText: {
    fontSize: 13, color: C.subtext, fontWeight: '600', textDecorationLine: 'underline',
  },
}));
