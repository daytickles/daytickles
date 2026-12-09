// app/explore-note.js
//
// TEMPORARY (closed testing) -- Explore's Note screen (/explore-note), the
// one place Explore testers write. Opened from the Explore Stash
// (components/ExploreStash.js): "Add Note" (a new private Note) or a
// written, private Tickle's row ({ entryId }). A text box, the three Vibe
// chips (optional; tap the picked one to clear it), Save and Cancel. Always
// private: no sharing, Multickle, goal or photo here. Rules and writes:
// lib/exploreNote.js (the same rules as app/create.js).
//
// From Tickle Pics ({ pinnedPhotoId }, a new Note only): when that photo
// is on this phone, a small flat thumbnail and "Linking your Tickle Pic"
// show above the text box and the Note is linked to it after saving.
//
// An entry that isn't the user's own written, private Tickle is never shown:
// the screen goes back at once and writes nothing. Back (the button or
// Android's) leaves at once and drops the text, as app/create.js does.
// Flat: no shadow, no glow, no animation.

import { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, KeyboardAvoidingView, ScrollView, Platform, Keyboard, Image,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { EXPLORE_VIBE_LABELS, VIBE_KEYS } from '../lib/vibeProgress';
import { NOTE_MAX_LEN, clip, pickVibe, pickedChip, loadNote, saveNote, findPinnedPhoto } from '../lib/exploreNote';
import WallpaperBackground from '../components/WallpaperBackground';
import { VIBE_COLOURS, TEXT, CONTROL, TAP } from '../components/exploreCalendarStyle';
// No browns in E&E (lib/exploreTheme.js).
import { EXPLORE_GREY } from '../lib/exploreTheme';

const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 16;
const CARD = '#FFFDF7';
const CREAM = '#FFF8EC';
const LINE = '#E3D3B3';

export const TITLE = 'Note';

export default function ExploreNote() {
  const { session } = useAuth();
  const userId = session?.user?.id || null;
  const params = useLocalSearchParams();
  const entryId = (Array.isArray(params.entryId) ? params.entryId[0] : params.entryId) || null;
  const pinnedPhotoId = (Array.isArray(params.pinnedPhotoId) ? params.pinnedPhotoId[0] : params.pinnedPhotoId) || null;
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [nature, setNature] = useState(null);
  const [loading, setLoading] = useState(!!entryId);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  // The Tickle Pics photo to link (a new Note only), when it's on this phone.
  const [linkedPhoto, setLinkedPhoto] = useState(null);
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
  }, []);

  // Edit: the Note's own words and Vibe; anything that can't be edited here
  // goes straight back.
  useEffect(() => {
    if (!entryId) return;
    (async () => {
      const result = await loadNote(userId, entryId);
      if (!alive.current) return;
      if (result.refused) {
        router.back();
        return;
      }
      setText(result.note.text);
      setNature(result.note.nature);
      setLoading(false);
    })();
  }, [entryId, userId]);

  useEffect(() => {
    if (entryId || !pinnedPhotoId) return;
    (async () => {
      const photo = await findPinnedPhoto(userId, pinnedPhotoId);
      if (alive.current) setLinkedPhoto(photo);
    })();
  }, [entryId, pinnedPhotoId, userId]);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setStatus('');
    const result = await saveNote({ userId, entryId, text, nature, pinnedPhotoId: !entryId && linkedPhoto ? linkedPhoto.id : null });
    if (!alive.current) return;
    setSaving(false);
    if (!result.ok) {
      setStatus(result.message);
      return;
    }
    router.back();
  }

  if (loading) {
    return (
      <WallpaperBackground>
        <View style={styles.loading}>
          <ActivityIndicator color={EXPLORE_GREY} />
        </View>
      </WallpaperBackground>
    );
  }

  const picked = pickedChip(nature);
  return (
    <WallpaperBackground>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.inner}>
            <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{TITLE}</Text>
            {!!linkedPhoto && (
              <View style={styles.linkRow}>
                <Image source={{ uri: linkedPhoto.filePath }} style={styles.linkThumb} resizeMethod="resize" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <Text style={styles.linkText} maxFontSizeMultiplier={1.3}>Linking your Tickle Pic</Text>
              </View>
            )}
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={(t) => setText(clip(t))}
              maxLength={NOTE_MAX_LEN}
              multiline
              textAlignVertical="top"
              accessibilityLabel="Note"
              maxFontSizeMultiplier={1.3}
            />
            <Text style={styles.counter} maxFontSizeMultiplier={1.3}>{`${text.length}/${NOTE_MAX_LEN}`}</Text>

            <View style={styles.chips} accessibilityRole="radiogroup">
              {VIBE_KEYS.map((key) => {
                const on = picked === key;
                const colour = VIBE_COLOURS[key];
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.chip, { borderColor: colour, backgroundColor: on ? colour : CARD }]}
                    onPress={() => {
                      Keyboard.dismiss();
                      setNature((cur) => pickVibe(pickedChip(cur), key));
                    }}
                    activeOpacity={0.7}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on, checked: on }}
                    accessibilityLabel={EXPLORE_VIBE_LABELS[key]}
                  >
                    <Text style={[styles.chipText, { color: on ? CREAM : colour }, on && styles.chipTextOn]} maxFontSizeMultiplier={1.3}>
                      {EXPLORE_VIBE_LABELS[key]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {!!status && <Text style={styles.status} maxFontSizeMultiplier={1.3}>{status}</Text>}
            <View style={styles.buttons}>
              <TouchableOpacity
                style={[styles.button, styles.save]}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
              >
                <Text style={styles.saveText} maxFontSizeMultiplier={1.3}>{saving ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.cancel]}
                onPress={() => router.back()}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText} maxFontSizeMultiplier={1.3}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: SIDE_PADDING, paddingBottom: 40, alignItems: 'center' },
  inner: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  // Same as the Explore Stash's / Rhythm's title.
  title: { fontSize: 20, fontWeight: 'bold', color: TEXT, marginBottom: 12 },
  input: {
    borderWidth: 1, borderColor: LINE, borderRadius: 14, padding: 12, minHeight: 160, fontSize: 16, backgroundColor: CARD, color: TEXT,
  },
  counter: { alignSelf: 'flex-end', color: CONTROL, fontSize: 12, marginTop: 4 },
  // The linked Tickle Pic: a flat 56dp thumbnail and its line.
  linkRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  linkThumb: { width: 56, height: 56, borderRadius: 4, backgroundColor: LINE },
  linkText: { fontSize: 14, color: TEXT, marginLeft: 10, flexShrink: 1 },
  // The Explore Stash's chip look: picked = filled, others outlined and lighter.
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { minHeight: TAP, minWidth: TAP, paddingHorizontal: 14, borderRadius: TAP / 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '500' },
  chipTextOn: { fontWeight: '700' },
  status: { fontSize: 14, color: TEXT, marginTop: 12 },
  buttons: { flexDirection: 'row', gap: 12, marginTop: 20 },
  button: { flex: 1, minHeight: TAP, borderRadius: TAP / 2, borderWidth: 1.5, borderColor: TEXT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  save: { backgroundColor: TEXT },
  saveText: { fontSize: 16, fontWeight: '700', color: CREAM },
  cancel: { backgroundColor: CARD },
  cancelText: { fontSize: 16, fontWeight: '500', color: TEXT },
});
