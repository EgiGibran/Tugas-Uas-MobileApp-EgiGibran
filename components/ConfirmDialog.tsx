import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { PillButton } from './PillButton';

type DialogProps = {
  title: string;
  message: string;
  error?: string;
  busy?: boolean;
  confirmLabel?: string;
  onConfirm?: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ title, message, error, busy, confirmLabel = 'Delete', onConfirm, onCancel }: DialogProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent statusBarTranslucent onRequestClose={() => { if (!busy) onCancel(); }}>
      <View style={[styles.overlay, { paddingVertical: Math.max(24, insets.top, insets.bottom) }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" disabled={busy} onPress={onCancel} />
        <View accessibilityViewIsModal onAccessibilityEscape={() => { if (!busy) onCancel(); }}
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.ink }]}>
          <ScrollView contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
            <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
            {!!error && <Text accessibilityRole="alert" style={[styles.message, { color: colors.errorText }]}>{error}</Text>}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel}
                style={[styles.cancel, { borderColor: colors.divider }]}>
                <Text style={{ fontFamily: fonts.title, color: colors.text, fontSize: 15 }}>
                  {onConfirm ? 'Cancel' : 'OK'}
                </Text>
              </Pressable>
              {!!onConfirm && <View style={styles.confirm}>
                <PillButton label={confirmLabel} variant="danger" onPress={onConfirm} loading={busy} />
              </View>}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
    backgroundColor: 'rgba(0,0,0,0.5)' },
  card: { borderRadius: 22, borderWidth: 2, maxWidth: 420, width: '100%', maxHeight: '100%' },
  content: { padding: 20, gap: 8 },
  title: { fontFamily: fonts.heading, fontSize: 19 },
  message: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  cancel: { flexGrow: 1, flexBasis: 96, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: 36, borderWidth: 1.5 },
  confirm: { flexGrow: 1, flexBasis: 110 },
});
