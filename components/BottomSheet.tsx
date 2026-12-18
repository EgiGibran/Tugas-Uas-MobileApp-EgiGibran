import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { fonts, webContentWidth } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { Entrance } from './Motion';

export function BottomSheet({ title, children, busy = false, onClose, route = false }: {
  title: string; children: ReactNode; busy?: boolean; onClose: () => void; route?: boolean;
}) {
  const { colors, dark } = useTheme();
  const { bottom, left, right } = useSafeAreaInsets();
  const paddingHorizontal = 20 + Math.max(left, right);
  const content = (
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" disabled={busy} onPress={onClose} />
        <Entrance sheet accessibilityViewIsModal onAccessibilityEscape={() => { if (!busy) onClose(); }}
          style={[styles.sheet, { borderColor: colors.ink,
          backgroundColor: dark ? colors.surface : colors.background }]}>
          <View style={[styles.header, { paddingHorizontal, borderColor: colors.divider }]}>
            <View style={[styles.handle, { backgroundColor: colors.muted }]} />
            <View style={styles.row}>
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={busy}
                onPress={onClose} hitSlop={5} style={[styles.close, { backgroundColor: colors.divider }]}>
                <Svg width={17} height={17} viewBox="0 0 24 24">
                  <Path d="M6 6l12 12M6 18L18 6" stroke={colors.text} strokeWidth={2.5} strokeLinecap="round" />
                </Svg>
              </Pressable>
            </View>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal, paddingTop: 20, paddingBottom: bottom + 20 }}>
            {children}
          </ScrollView>
        </Entrance>
      </KeyboardAvoidingView>
  );
  // A transparent stack route can push Categories above the draft on both platforms.
  return route ? content : (
    <Modal transparent statusBarTranslucent onRequestClose={() => { if (!busy) onClose(); }}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 2,
    ...Platform.select({ web: { width: '100%', maxWidth: webContentWidth, alignSelf: 'center' } as const }) },
  header: { paddingTop: 10, paddingBottom: 8, borderBottomWidth: 1 },
  handle: { width: 40, height: 4, borderRadius: 4, alignSelf: 'center', opacity: 0.35, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { fontFamily: fonts.heading, fontSize: 18, flexShrink: 1 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
