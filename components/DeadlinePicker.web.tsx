import { useWindowDimensions, View } from 'react-native';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import type { localParts } from '@/lib/date';

type Parts = ReturnType<typeof localParts>;

// Keep local wall-clock strings intact. TaskForm validates both before UTC conversion.
export function DeadlinePicker({ value, onChange, disabled }: {
  value: Parts; onChange: (parts: Parts) => void; disabled: boolean;
}) {
  const { colors, dark } = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View style={{ flexDirection: width < 390 ? 'column' : 'row', gap: 10 }}>
      {(['date', 'time'] as const).map(part => (
        <input key={part} type={part} aria-label={`Deadline ${part}`} required disabled={disabled}
          value={value[part]} max={part === 'date' ? '9999-12-31' : undefined}
          onChange={event => onChange({ ...value, [part]: event.currentTarget.value })}
          style={{ flex: 1, minWidth: 0, minHeight: 48, padding: '0 12px', borderRadius: 14,
            boxSizing: 'border-box', colorScheme: dark ? 'dark' : 'light', outlineColor: colors.yellow,
            border: `1.5px solid ${colors.divider}`, backgroundColor: colors.surface, color: colors.text,
            fontFamily: fonts.label, fontSize: 16 }} />
      ))}
    </View>
  );
}
