// components/TasterLine.js
//
// The small coffee-taster line by each list of ideas from our own lists
// (lib/libraryTaster.js): during full use "unlimited until <date>, then
// 4 a week"; after it "3 of 4 taster ideas left this week" or "used,
// back on Monday". Nothing with a coffee, or while the taster isn't
// live. refreshKey: change it after an idea is used to read again.
// Once the taster applies, the line ends with "One coffee sets you
// free." -- a link to the coffee page (app/coffee.js). onOpenCoffee: a
// screen inside a Modal passes its own (close first, then open). Then
// the line sits in a small card with a border in the Rewards counter's
// green (components/CountBadge.js, C.teal).

import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { C as RR } from '../lib/theme';
import { tasterStatus, tasterLineText, tasterShowsCoffeeLink, COFFEE_LINK_TEXT, openCoffee } from '../lib/libraryTaster';
import { modeStyles } from '../lib/exploreTheme';

export default function TasterLine({ profile, refreshKey = 0, style, onOpenCoffee }) {
  const [text, setText] = useState(null);
  const [link, setLink] = useState(false);
  useEffect(() => {
    let alive = true;
    tasterStatus(profile).then((st) => {
      if (!alive) return;
      setText(tasterLineText(st));
      setLink(tasterShowsCoffeeLink(st));
    }).catch(() => {});
    return () => { alive = false; };
  }, [profile?.id, profile?.subscription_plan, profile?.subscription_expires_at, profile?.full_use_until, refreshKey]);
  if (!text) return null;
  if (!link) return <Text style={[styles.line, style]} accessibilityLiveRegion="polite">{text}</Text>;
  return (
    <View style={[styles.card, style]}>
    <Text style={styles.cardLine} accessibilityLiveRegion="polite">
      {text}{' '}
      <Text
        style={styles.link}
        onPress={onOpenCoffee || openCoffee}
        accessibilityRole="link"
        accessibilityHint="Opens Buy a coffee"
        suppressHighlighting={false}
      >
        {COFFEE_LINK_TEXT}
      </Text>
    </Text>
    </View>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  line: { fontSize: 13, lineHeight: 18, color: C.subtext, marginTop: 6, marginBottom: 4 },
  card: {
    borderWidth: 1.5, borderColor: RR.teal, borderRadius: 12, backgroundColor: '#FFFDF7',
    paddingVertical: 8, paddingHorizontal: 12, marginTop: 6, marginBottom: 6,
  },
  cardLine: { fontSize: 13, lineHeight: 18, color: C.subtext },
  link: { fontWeight: '700', color: '#425762', textDecorationLine: 'underline' },
}));
