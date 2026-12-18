import { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { formatTime, localDeadline, localParts } from '@/lib/date';
import { TaskIcon } from './TaskUI';

type Parts = ReturnType<typeof localParts>;

export function DeadlinePicker({ value, onChange, disabled }: {
  value: Parts; onChange: (parts: Parts) => void; disabled: boolean;
}) {
  const { colors, dark } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const [mode, setMode] = useState<keyof Parts | null>(null);
  const resolved = localDeadline(value.date, value.time);
  const date = resolved ?? localDeadline(value.date, '12:00') ?? new Date();
  return (
    <View>
      <View style={width / fontScale < 340 ? { gap: 8 } : styles.row}>
        {(['date', 'time'] as const).map(part => (
          <Pressable key={part} accessibilityRole="button" disabled={disabled}
            accessibilityHint={`Choose deadline ${part}`}
            accessibilityState={{ disabled, expanded: mode === part }}
            style={[styles.field, { borderColor: mode === part ? colors.yellow : colors.divider,
              backgroundColor: colors.surface }]} onPress={() => {
                Keyboard.dismiss();
                setMode(current => current === part ? null : part);
              }}>
            <TaskIcon name={part === 'date' ? 'calendar' : 'clock'} color={colors.muted} />
            <Text style={[styles.text, { color: colors.text }]}>{part === 'date'
              ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
              : resolved ? formatTime(resolved) : value.time}</Text>
          </Pressable>
        ))}
      </View>
      {mode && !disabled && <>
        <DateTimePicker key={mode} mode={mode} value={date} display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          themeVariant={dark ? 'dark' : 'light'} style={{ width: '100%' }}
          onDismiss={() => setMode(null)} onValueChange={(_, chosen) => {
            onChange({ ...value, [mode]: localParts(chosen)[mode] });
            if (Platform.OS !== 'ios') setMode(null);
          }} />
        {Platform.OS === 'ios' && <Pressable accessibilityRole="button" onPress={() => setMode(null)}
          style={[styles.done, { backgroundColor: colors.yellow }]}>
          <Text style={{ color: colors.ink, fontFamily: fonts.title }}>Done</Text>
        </Pressable>}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12,
    minHeight: 48, borderRadius: 14, borderWidth: 1.5 },
  text: { fontFamily: fonts.label, fontSize: 14, flexShrink: 1 },
  done: { alignSelf: 'flex-end', paddingHorizontal: 18, minHeight: 44, justifyContent: 'center', borderRadius: 22 },
});
