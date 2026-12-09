// components/ExploreTicklePics.js
//
// TEMPORARY (closed testing) -- Tickle Pics for testers in Explore mode,
// shown by app/(tabs)/pinboard.js after all its hooks (everyone else keeps
// that screen). Display only: every action is pinboard.js's own handler,
// passed in as a prop (add, save to Photos, delete, share as a polaroid), and
// the dialogs are the existing shared ones (AddPhotoActionSheet, ShareModal,
// DeletePhotoModal, PhotoEnlargeModal) with the same props. pinboard.js's
// hidden share-card host is passed in and drawn here so sharing works.
//
// Each photo is a flat card (no tilt, no shadow), like R&R's polaroid: the
// photo (opens it full size) with "Share as a polaroid" on it, bottom-right
// (the icon on a translucent cream circle), and the "Tickled" check top-right
// as before; under it the
// date row: the date on the left and, on the right, "Note" (Explore's Note
// screen with the photo linked; the same small gold pill as R&R's "Tickle"
// on components/PolaroidCard.js) then a "more" icon, which opens a small
// menu: Save to your Photos app, Delete photo, Cancel (the same handlers as
// before; delete goes on to the shared DeletePhotoModal). When the date and
// that pair don't fit on one line, the pair moves to a second line,
// right-aligned (nothing shrinks). No Vibe icons here (no photo-only Tickles
// in Explore). No animation beyond the menu's default fade.

import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Image, Modal } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../lib/theme';
import { SHARE_CAPTIONS } from '../lib/sharing';
import CornerNav from './CornerNav';
import HintCard, { HINT_SPACING } from './HintCard';
import WallpaperBackground from './WallpaperBackground';
import PhotoEnlargeModal from './PhotoEnlargeModal';
import AddPhotoActionSheet from './AddPhotoActionSheet';
import ShareModal from './ShareModal';
import DeletePhotoModal from './DeletePhotoModal';
import { TEXT, CONTROL, TAP } from './exploreCalendarStyle';
// No browns in E&E (lib/exploreTheme.js).
import { EXPLORE_GREY, EXPLORE_GREY_DARK } from '../lib/exploreTheme';

const CONTENT_MAX_WIDTH = 600;
const SIDE_PADDING = 16;
const CARD = '#FFFDF7';
const CREAM = '#FFF8EC';
const LINE = '#E3D3B3';

export const CAPTION = 'Photos stay on this phone. Back them up anytime from Settings.';

// On the photo: the share icon's box sits 8dp in from its bottom-right corner.
const ON_PHOTO_INSET = 8;
// The share icon's box (28dp) and its slop: 8 all round makes 44dp.
const SHARE_SIZE = 28;
// The circle behind the share icon: the CARD cream (#FFFDF7) at this opacity,
// so it shows on any photo. At 0.8 the TEXT icon keeps at least 3:1 over a
// black photo (about 3.8:1) and a white one (about 6.2:1).
const SHARE_BG_ALPHA = 0.8;
const SHARE_BG = `rgba(255, 253, 247, ${SHARE_BG_ALPHA})`;
const SHARE_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
// The date row: 3dp between the date and the pair, 6dp between "Note" and
// "more", 2dp between the lines when the pair wraps.
const ROW_GAP = 3;
const LINE_GAP = 2;
// "Note" tap slop: R&R's 13 below; 3 on the sides that face the date and "more"
// (so it never reaches either); above, 5 on one line (stops short of the photo
// and the share icon's tap area), 2 when the pair is on the second line (stops
// at the date line).
const NOTE_HIT_SLOP = { top: 5, bottom: 13, left: 3, right: 3 };
const NOTE_HIT_SLOP_WRAPPED = { top: LINE_GAP, bottom: 13, left: 3, right: 3 };
// The "more" icon (18dp) and its slop: 34 x 44, reaching up only to the photo's
// edge (the row's 6dp gap) and 3 towards "Note".
const MORE_SIZE = 18;
const MORE_HIT_SLOP = { top: 6, bottom: 20, left: 3, right: 13 };

// The first-visit banner, read as one button by TalkBack: its own text, as
// shown below, without the save icon.
export const BANNER_LABEL = "Your Tickle Pics are stored only within this app on your device. They aren't backed up or synced automatically. If you uninstall the app, replace your device, or lose it, any photos taken with the app will be lost — unless you've saved them first. Want to keep your Tickle Pics safe? Tap the on any photo to save it individually to your Photos app, or use Backup & Restore Photos in Settings to save and restore your whole collection at once — handy when switching to a new device. Photos you've added from your phone's library will remain safely in your Photos app — only the copy stored in DayTickles will be removed. When you share a Tickle Pic, it's sent directly from your device to the person or app you choose. It's never uploaded to our servers.";

// The card date, as Tickle Pics shows it (components/PolaroidCard.js).
function formatPinnedDate(pinnedAt) {
  return new Date(pinnedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}

function openNote(photo) {
  router.push({ pathname: '/explore-note', params: { pinnedPhotoId: String(photo.id) } });
}

function PhotoCard({ photo, tickled, onOpenPhoto, onShare, onSaveToLibrary, onRequestDelete }) {
  const [saved, setSaved] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // True when the "Note" / "more" pair has wrapped to the second line.
  const [wrapped, setWrapped] = useState(false);
  // Save from the menu: the menu closes, then the "more" icon shows the
  // check mark for a moment, as the save icon used to.
  async function handleSave() {
    setMenuOpen(false);
    const ok = await onSaveToLibrary?.(photo);
    if (ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    }
  }
  function handleDelete() {
    setMenuOpen(false);
    onRequestDelete(photo);
  }
  return (
    <View style={styles.card}>
      <View style={styles.photoWrap}>
        <TouchableOpacity onPress={() => onOpenPhoto(photo)} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Open photo">
          <Image source={{ uri: photo.file_path }} style={styles.photo} resizeMethod="resize" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.shareOnPhoto}
          onPress={() => onShare(photo)}
          hitSlop={SHARE_HIT_SLOP}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Share as a polaroid"
        >
          <MaterialCommunityIcons name="polaroid" size={18} color={TEXT} />
        </TouchableOpacity>
      </View>
      {tickled && (
        <View style={styles.tickled} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="checkmark" size={11} color={TEXT} />
        </View>
      )}
      <View style={styles.captionStrip}>
        <Text style={styles.date} maxFontSizeMultiplier={1.3}>{formatPinnedDate(photo.pinned_at)}</Text>
        <View style={styles.actions} onLayout={(e) => setWrapped(e.nativeEvent.layout.y > 1)}>
          <TouchableOpacity
            style={styles.noteButton}
            onPress={() => openNote(photo)}
            hitSlop={wrapped ? NOTE_HIT_SLOP_WRAPPED : NOTE_HIT_SLOP}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Write a Note about this photo"
          >
            <Text style={styles.noteText} maxFontSizeMultiplier={1.3}>Note</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.more}
            onPress={() => setMenuOpen(true)}
            hitSlop={MORE_HIT_SLOP}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="More actions for this photo"
          >
            <Ionicons name={saved ? 'checkmark' : 'ellipsis-horizontal'} size={MORE_SIZE} color={TEXT} />
          </TouchableOpacity>
        </View>
      </View>
      {menuOpen && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
          <TouchableOpacity style={styles.menuBackdrop} activeOpacity={1} onPress={() => setMenuOpen(false)} accessibilityRole="button" accessibilityLabel="Cancel">
            {/* Holds its own touches, so a tap on the card itself does not close the menu. */}
            <View style={styles.menuCard} onStartShouldSetResponder={() => true}>
              <TouchableOpacity style={styles.menuRow} onPress={handleSave} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Save to your Photos app">
                <Text style={styles.menuText} maxFontSizeMultiplier={1.3}>Save to your Photos app</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.menuRow} onPress={handleDelete} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Delete photo">
                <Text style={styles.menuText} maxFontSizeMultiplier={1.3}>Delete photo</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.menuRow} onPress={() => setMenuOpen(false)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Cancel">
                <Text style={styles.menuCancel} maxFontSizeMultiplier={1.3}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
}

// Every prop is pinboard.js's own state or handler (see the branch there).
export default function ExploreTicklePics({
  photos = [], tickledIds = new Set(), loading = false, adding = false, status = '',
  showNote = false, onDismissNote,
  onAddPhoto, showAddPhoto = false, onTakePhoto, onChooseFromLibrary, onDismissAddPhoto,
  enlargeUri = null, onOpenPhoto, onDismissEnlarge,
  onShare, sharePhotoTarget = null, shareBlocked = false, shareCap, profile, onConfirmShare, onDismissShare,
  onSaveToLibrary,
  onRequestDelete, deleteVisible = false, deleteScenario, onConfirmDelete, onCancelDelete,
  hiddenCard = null,
}) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  return (
    <WallpaperBackground>
      <View style={styles.container}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 40 + tabBarHeight }]}>
          <View style={styles.inner}>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={1} accessibilityRole="header">Tickle Pics</Text>
              <CornerNav style={styles.cornerNavInline} />
            </View>
            <HintCard hintKey="tickle-pics" userId={profile?.id} mode="explore" pointerAlign="left" style={HINT_SPACING} />
            <Text style={styles.caption} maxFontSizeMultiplier={1.3}>{CAPTION}</Text>

            {showNote && (
              <TouchableOpacity style={styles.noteBanner} activeOpacity={0.85} onPress={onDismissNote} accessibilityRole="button" accessibilityLabel={BANNER_LABEL}>
                <Text style={styles.noteBannerText}>
                  Your Tickle Pics are stored only within this app on your device. They aren't backed
                  up or synced automatically.
                  {'\n\n'}
                  If you uninstall the app, replace your device, or lose it, any photos taken with the
                  app will be lost — unless you've saved them first.
                  {'\n\n'}
                  Want to keep your Tickle Pics safe? Tap the{' '}
                  <Ionicons name="download-outline" size={14} color={EXPLORE_GREY_DARK} /> on any photo to save it
                  individually to your Photos app, or use Backup & Restore Photos in Settings to save and
                  restore your whole collection at once — handy when switching to a new device.
                  {'\n\n'}
                  Photos you've added from your phone's library will remain safely in your Photos app
                  — only the copy stored in DayTickles will be removed.
                  {'\n\n'}
                  When you share a Tickle Pic, it's sent directly from your device to the person or
                  app you choose. It's never uploaded to our servers.
                </Text>
                <Ionicons name="close" size={16} color={EXPLORE_GREY_DARK} style={styles.noteBannerClose} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.addButton}
              onPress={onAddPhoto}
              disabled={adding}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={adding ? 'Adding...' : '+ Add Photo'}
              accessibilityState={{ disabled: adding }}
            >
              <Text style={styles.addText} maxFontSizeMultiplier={1.3}>{adding ? 'Adding...' : '+ Add Photo'}</Text>
            </TouchableOpacity>
            {!!status && <Text style={styles.status} maxFontSizeMultiplier={1.3}>{status}</Text>}

            {loading && <ActivityIndicator color={EXPLORE_GREY} style={styles.loader} />}
            {!loading && photos.length === 0 && (
              <Text style={styles.empty} maxFontSizeMultiplier={1.3}>No Tickle Pics yet — add one above.</Text>
            )}

            <View style={styles.grid}>
              {photos.map((photo) => (
                <PhotoCard
                  key={photo.id}
                  photo={photo}
                  tickled={tickledIds.has(photo.id)}
                  onOpenPhoto={onOpenPhoto}
                  onShare={onShare}
                  onSaveToLibrary={onSaveToLibrary}
                  onRequestDelete={onRequestDelete}
                />
              ))}
            </View>
          </View>
        </ScrollView>

        <PhotoEnlargeModal uri={enlargeUri} onDismiss={onDismissEnlarge} />
        <AddPhotoActionSheet
          visible={showAddPhoto}
          onTakePhoto={onTakePhoto}
          onChooseFromLibrary={onChooseFromLibrary}
          onDismiss={onDismissAddPhoto}
        />
        <ShareModal
          visible={sharePhotoTarget}
          captions={SHARE_CAPTIONS}
          blocked={shareBlocked}
          cap={shareCap}
          profile={profile}
          onConfirm={onConfirmShare}
          onDismiss={onDismissShare}
        />
        <DeletePhotoModal visible={deleteVisible} scenario={deleteScenario} onConfirm={onConfirmDelete} onCancel={onCancelDelete} />
        {hiddenCard}
      </View>
    </WallpaperBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SIDE_PADDING, alignItems: 'center' },
  inner: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  // Same as the Explore Stash's / Rhythm's title row.
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cornerNavInline: { marginBottom: 0 },
  title: { fontSize: 20, fontWeight: 'bold', color: TEXT, flexShrink: 1 },
  caption: { fontSize: 13, color: CONTROL, marginTop: 4, marginBottom: 12 },
  noteBanner: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: C.sparkleBg, borderRadius: 14, padding: 12, marginBottom: 12 },
  noteBannerText: { flex: 1, fontSize: 13, color: EXPLORE_GREY_DARK, lineHeight: 18 },
  noteBannerClose: { marginLeft: 10, marginTop: 2 },
  addButton: { minHeight: TAP, borderRadius: TAP / 2, backgroundColor: TEXT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  addText: { fontSize: 16, fontWeight: '700', color: CREAM },
  status: { marginTop: 12, color: TEXT, textAlign: 'center' },
  loader: { marginTop: 24 },
  empty: { color: CONTROL, paddingVertical: 10, textAlign: 'center', marginTop: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 16 },
  // Flat: a thin border, no tilt, no shadow.
  card: { width: '48%', backgroundColor: CARD, borderRadius: 8, borderWidth: 1, borderColor: LINE, padding: 8, marginBottom: 12 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 4, backgroundColor: LINE },
  tickled: { position: 'absolute', top: 14, right: 14, width: 20, height: 20, borderRadius: 10, backgroundColor: CARD, alignItems: 'center', justifyContent: 'center' },
  // The photo and the share icon on it (bottom-right).
  photoWrap: { position: 'relative' },
  // PolaroidCard's tickleButton / tickleButtonText: the same size and gold.
  noteButton: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, backgroundColor: C.sparkleBg },
  noteText: { fontSize: 11, fontWeight: '600', color: EXPLORE_GREY_DARK },
  // The icon on a translucent cream circle (no border, no shadow).
  shareOnPhoto: { position: 'absolute', right: ON_PHOTO_INSET, bottom: ON_PHOTO_INSET, width: SHARE_SIZE, height: SHARE_SIZE, borderRadius: SHARE_SIZE / 2, backgroundColor: SHARE_BG, alignItems: 'center', justifyContent: 'center' },
  // The date on the left, "Note" + "more" on the right (R&R's slot); the pair
  // wraps to a second line, right-aligned, when they don't fit.
  captionStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: ROW_GAP, rowGap: LINE_GAP, marginTop: 6 },
  // Never wraps inside: "Note" and "more" stay together.
  actions: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  date: { fontSize: 12, color: CONTROL },
  more: { width: MORE_SIZE, height: MORE_SIZE, alignItems: 'center', justifyContent: 'center' },
  // The "more" menu: a flat cream card over a dimmed screen.
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(44,44,42,0.4)', justifyContent: 'center', alignItems: 'center', padding: 32 },
  menuCard: { width: '100%', maxWidth: 320, backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: LINE, paddingVertical: 4 },
  menuRow: { minHeight: TAP, justifyContent: 'center', paddingHorizontal: 16 },
  menuText: { fontSize: 16, color: TEXT },
  menuCancel: { fontSize: 16, fontWeight: '600', color: CONTROL },
});
