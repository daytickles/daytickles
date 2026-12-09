import { Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { C } from '../lib/theme';
import { capBlockedMessage } from '../lib/freemiumCaps';
// TEMP E&E: no browns while the app shows E&E (lib/exploreTheme.js).
import { modeStyles } from '../lib/exploreTheme';

export default function ShareModal({ visible, captions, blocked, cap, profile, onConfirm, onDismiss }) {
  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={onDismiss}>
        <TouchableOpacity activeOpacity={1} style={styles.pickerSheet} onPress={() => {}}>
          {blocked ? (
            <>
              <Text style={styles.pickerTitle}>Share limit reached</Text>
              <Text style={styles.shareBlockedText}>
                {capBlockedMessage({ feature: 'polaroidExternalShare', cap }, profile).message}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.pickerTitle}>Share this Tickle</Text>
              {captions.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={styles.pickerRow}
                  onPress={() => onConfirm(c.id)}
                >
                  <Text style={styles.pickerRowLabel}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = modeStyles((C) => StyleSheet.create({
  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(44,44,42,0.4)',
    justifyContent: 'center', alignItems: 'center', padding: 32,
  },
  pickerSheet: {
    width: '100%', backgroundColor: C.card, borderRadius: 18, padding: 16,
  },
  pickerTitle: { fontSize: 16, fontWeight: '600', color: C.rustDark, marginBottom: 12 },
  pickerRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8,
    backgroundColor: C.bg, borderRadius: 12, borderWidth: 1, borderColor: C.border,
  },
  pickerRowLabel: { fontSize: 15, color: C.text },
  shareBlockedText: { fontSize: 14, color: C.subtext, lineHeight: 20 },
}));
