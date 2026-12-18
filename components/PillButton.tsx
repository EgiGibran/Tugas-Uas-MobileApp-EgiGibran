import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import type { ReactNode } from 'react';
import { fonts, themes } from '@/constants/theme';

const { yellow, ink } = themes.light;

export function PillButton({ label, onPress, loading = false, disabled = false, variant = 'primary', compact = false, icon }: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'yellow' | 'danger';
  compact?: boolean;
  icon?: ReactNode;
}) {
  const color = variant === 'yellow' ? ink : '#FFFFFF';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ busy: loading, disabled: loading || disabled }}
      disabled={loading || disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, compact && styles.compact, {
        backgroundColor: variant === 'danger' ? themes.light.dangerButton : variant === 'yellow' ? yellow : ink,
        borderColor: variant === 'danger' ? themes.light.dangerButton : ink,
        opacity: disabled ? 0.48 : loading ? 0.7 : pressed ? 0.84 : 1,
      }]}>
      {loading && <ActivityIndicator size="small" color={color} />}
      <Text style={{ fontFamily: fonts.title, fontSize: compact ? 13 : 16, color, flexShrink: 1, textAlign: 'center' }}>{label}</Text>
      {!loading && icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', gap: 8, minHeight: 52, paddingHorizontal: 20, paddingVertical: 12,
    borderWidth: 2, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  compact: { minHeight: 44, paddingHorizontal: 15, paddingVertical: 7 },
});
