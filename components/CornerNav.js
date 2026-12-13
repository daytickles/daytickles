import { useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { C, accentFor, darken } from '../lib/theme';
import { useNotifications } from '../contexts/NotificationsContext';
import { useAuth } from '../contexts/AuthContext';
import CountBadge from './CountBadge';
import { useExploreMode } from '../lib/modeChoice';
import Svg, { Path } from 'react-native-svg';

// The top-bar icons are 20dp with 16dp between them: 12 above and below
// makes them 44dp tall to tap; the sides stay at 8 (half the gap), so
// neighbouring icons' tap areas meet without overlapping.
const TOP_BAR_HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 };

// Shared Calendar / Weekly Summary / Notifications / Settings row, rendered identically at the top of the tab screens (Home,
// Tickle Stash, Tickle Pics, Calendar) and the Routines and Reminders
// page. These used to live only in Home's own header row; now that the
// other screens are peer tabs rather than screens only reached via Home,
// they need to be reachable from all of them. Calendar is no longer in
// the bottom bar, so its icon here is the way in. Every destination here
// is a hidden tab, so this row and the bottom bar stay on screen; the
// icon for the screen you are on is shown in the accent colour (selected)
// and does nothing when tapped. The token balance that used to lead this
// row now shows only in Home's "Your Rewards - you can redeem" header.
// E&E Rhythm (2026-12-13): a donut-chart icon, like the Rhythm ring:
// four equal segments with small gaps, in the icon's colour. Same 20dp
// box as the Ionicons beside it.
const DONUT_SEGMENTS = 4;
const DONUT_GAP_DEG = 22;
function donutArc(a1, a2, r, c) {
  const rad = (d) => ((d - 90) * Math.PI) / 180;
  const x1 = c + r * Math.cos(rad(a1)), y1 = c + r * Math.sin(rad(a1));
  const x2 = c + r * Math.cos(rad(a2)), y2 = c + r * Math.sin(rad(a2));
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
export function DonutIcon({ size = 20, color }) {
  const step = 360 / DONUT_SEGMENTS;
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      {Array.from({ length: DONUT_SEGMENTS }, (_, i) => (
        <Path
          key={i}
          d={donutArc(i * step + DONUT_GAP_DEG / 2, (i + 1) * step - DONUT_GAP_DEG / 2, 6.5, 10)}
          stroke={color}
          strokeWidth={4}
          fill="none"
        />
      ))}
    </Svg>
  );
}

export default function CornerNav({ style }) {
  const { unreadCount, refreshUnreadCount } = useNotifications();
  const { profile, refreshProfile } = useAuth();
  const pathname = usePathname();
  // TEMP Explore: E&E has nothing that makes a notification (they come
  // from R&R's likes, comments, favourites, awards, streaks and Blogbit
  // chapters), so in E&E the bell is hidden and its count isn't read.
  // Nothing is deleted: back in R&R the bell and its count return.
  const exploreMode = useExploreMode(profile?.id);
  const showBell = exploreMode !== 'explore';
  // The darker accent shade the app uses for accent-coloured controls on
  // cream (3.9-4.7:1 across the five themes; the raw accents are ~2:1).
  const activeColor = darken(accentFor(profile?.accent_theme).card, 0.35);
  const colorFor = (route) => (pathname === route ? activeColor : C.subtext);
  // Selected icon: no navigation and no press fade; spoken as selected.
  const go = (route) => (pathname === route ? undefined : () => router.navigate(route));
  const pressProps = (route) => ({
    onPress: go(route),
    activeOpacity: pathname === route ? 1 : 0.2,
    accessibilityRole: 'button',
    accessibilityState: { selected: pathname === route },
  });

  // Refetches on every focus of whichever tab hosts this component --
  // not just Home's -- so the badge stays current regardless of
  // which tab is active, without polling or a Realtime subscription.
  // refreshProfile() here is also this app's Settings-toggle
  // reconciliation point (see project memory: tickle-nature-toggle-bug)
  // -- several Settings fields (notify_on_likes, daily_reminder,
  // day_journal_enabled, tokens_enabled, etc.) are intentionally
  // local-state-only in their own handlers to avoid a proven Home-bounce
  // bug, and rely on a focus-triggered refreshProfile() somewhere to
  // catch the shared profile back up. This used to live only in Home's
  // own useFocusEffect; consolidated here since CornerNav is the one
  // component actually mounted on every tab, closing the previously
  // -accepted gap where reaching Settings from Feed/Calendar/Pinboard
  // directly (not via Home) left the shared profile stale until the
  // next Home visit.
  useFocusEffect(
    useCallback(() => {
      if (showBell) refreshUnreadCount();
      refreshProfile();
    }, [showBell, refreshUnreadCount, refreshProfile])
  );

  return (
    <View style={[styles.row, style]}>
      <TouchableOpacity
        {...pressProps('/calendar')}
        hitSlop={TOP_BAR_HIT_SLOP}
        accessibilityLabel="Calendar"
      >
        <Ionicons name="calendar-outline" size={20} color={colorFor('/calendar')} />
      </TouchableOpacity>
      <TouchableOpacity
        {...pressProps('/weekly-summary')}
        hitSlop={TOP_BAR_HIT_SLOP}
        accessibilityLabel={exploreMode === 'explore' ? 'Rhythm' : 'Your Week'}
      >
        {/* E&E: the Rhythm donut; R&R keeps the bar chart (Your Week). */}
        {exploreMode === 'explore'
          ? <DonutIcon size={20} color={colorFor('/weekly-summary')} />
          : <Ionicons name="stats-chart-outline" size={20} color={colorFor('/weekly-summary')} />}
      </TouchableOpacity>
      {showBell && (
        <TouchableOpacity
          {...pressProps('/notifications')}
          style={styles.bellButton}
          hitSlop={TOP_BAR_HIT_SLOP}
          accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        >
          <Ionicons name="notifications-outline" size={20} color={colorFor('/notifications')} />
          <CountBadge count={unreadCount} />
        </TouchableOpacity>
      )}
      <TouchableOpacity
        {...pressProps('/settings')}
        hitSlop={TOP_BAR_HIT_SLOP}
        accessibilityLabel="Settings"
      >
        <Text style={[styles.settingsLink, { color: colorFor('/settings') }]}>⚙</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 16, marginBottom: 12,
  },
  bellButton: { position: 'relative' },
  settingsLink: { fontSize: 22, color: C.subtext },
});
