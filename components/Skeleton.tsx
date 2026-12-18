import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';

// Static placeholders never imply a task count or a completion percentage.
export function Skeleton({ label, rows = 2 }: { label: string; rows?: number }) {
  const { colors } = useTheme();
  const fill = { backgroundColor: colors.divider };
  return <View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}
    accessibilityLabel={label} style={styles.list}>
    {Array.from({ length: rows }, (_, i) => <View key={i} aria-hidden
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <View style={[styles.circle, fill]} />
      <View style={styles.lines}>
        <View style={[styles.line, fill, { width: i % 2 ? '68%' : '84%' }]} />
        <View style={[styles.line, fill, { width: '46%' }]} />
      </View>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  list: { width: '100%', gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, borderWidth: 1 },
  circle: { width: 32, height: 32, borderRadius: 16 },
  lines: { flex: 1, gap: 10 },
  line: { height: 12, borderRadius: 6 },
});
