import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';
import { C, lighten, withAlpha } from '../../lib/theme';
import { useAuth } from '../../contexts/AuthContext';
// TEMP tester "Test" button + sheet (closed testing) - remove before production.
import { useTestIdeas, TestIdeasTabButton, TestIdeasSheet } from '../../components/TestIdeasTab';

// Roughly midway between C.text and C.subtext -- distinct enough from
// the inactive icons' C.subtext to still show which tab is selected,
// without the much heavier/darker contrast plain C.text had.
const tabBarActiveColor = lighten(C.text, 0.35);
// Inactive tab icons keep the old, lighter secondary grey: C.subtext is
// now darker than tabBarActiveColor, which would flip the selected-tab
// cue. Icons only need 3:1 (this is 3.3:1 on cream).
const tabBarInactiveColor = '#888780';

const TAB_BAR_BACKING = withAlpha(C.bg, 0.85);

export default function TabsLayout() {
  const { session } = useAuth();
  // TEMP: today's test ideas, for the bar's Test button and its sheet.
  const testIdeas = useTestIdeas(session?.user?.id);
  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: tabBarActiveColor,
          tabBarInactiveTintColor: tabBarInactiveColor,
          tabBarShowLabel: false,
          tabBarStyle: {
            position: 'absolute',
            backgroundColor: 'transparent',
            borderTopWidth: 0,
            elevation: 0,
          },
          // Backing under the blur: on Android expo-blur draws only a
          // translucent light tint, so a dark photo scrolled under this
          // floating bar showed through and washed out the grey icons.
          // 85% C.bg keeps them legible over anything while a light
          // screen behind it looks the same as before.
          tabBarBackground: () => (
            <>
              <View style={[StyleSheet.absoluteFill, { backgroundColor: TAB_BAR_BACKING }]} />
              <BlurView intensity={75} tint="light" style={StyleSheet.absoluteFill} />
            </>
          ),
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            tabBarAccessibilityLabel: 'Home',
            tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="feed"
          options={{
            title: 'Tickle Stash',
            tabBarAccessibilityLabel: 'Tickle Stash',
            tabBarIcon: ({ color, size }) => <Ionicons name="list-outline" color={color} size={size} />,
          }}
        />
        {/* Nudges & Notes: an ordinary tab, opening the full page. Today's
            pop-up (components/RnrsPopup.js) opens from Home's Nudges & Notes
            card. */}
        <Tabs.Screen
          name="rnrs"
          options={{
            title: 'Nudges & Notes',
            tabBarAccessibilityLabel: 'Nudges & Notes',
            tabBarIcon: ({ color, size }) => <Ionicons name="checkmark-circle-outline" color={color} size={size} />,
          }}
        />
        {/* Calendar is out of the bar: opened from the calendar icon in
            CornerNav. The route and its deep link stay. */}
        <Tabs.Screen
          name="calendar"
          options={{
            title: 'Calendar',
            href: null,
          }}
        />
        {/* The other CornerNav destinations, the same way: out of the bar,
            opened from their CornerNav icons, so the top row and this bar
            stay on screen. Routes and deep links are unchanged. */}
        <Tabs.Screen
          name="weekly-summary"
          options={{
            title: 'Your Week',
            href: null,
          }}
        />
        <Tabs.Screen
          name="notifications"
          options={{
            title: 'Notifications',
            href: null,
          }}
        />
        <Tabs.Screen
          name="founding-member"
          options={{
            title: 'Moji Quest',
            href: null,
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            href: null,
          }}
        />
        <Tabs.Screen
          name="pinboard"
          options={{
            title: 'Tickle Pics',
            tabBarAccessibilityLabel: 'Tickle Pics',
            tabBarIcon: ({ color, size }) => <Ionicons name="images-outline" color={color} size={size} />,
          }}
        />
        {/* TEMP (closed testing): the tester "Test" button, last in the bar,
            only on a day with test ideas (otherwise hidden, so the bar keeps
            its four icons). Tapping it opens the sheet below; it never
            navigates. Remove before production. */}
        <Tabs.Screen
          name="test-ideas"
          options={{
            title: 'Test ideas',
            tabBarItemStyle: testIdeas.show ? undefined : { display: 'none' },
            tabBarButton: (props) => <TestIdeasTabButton barProps={props} ideas={testIdeas} />,
          }}
        />
      </Tabs>
      <TestIdeasSheet ideas={testIdeas} />
    </>
  );
}
