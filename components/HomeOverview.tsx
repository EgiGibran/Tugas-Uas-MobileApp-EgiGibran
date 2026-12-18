import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { formatTimestamp } from '@/lib/date';
import type { HomeSummary } from '@/lib/home';
import type { TaskStatus } from '@/types';
import { StepProgressTracker, TaskIcon } from './TaskUI';
import { ProgressFill } from './Motion';

export function HomeOverview({ summary, busy, open, changeStatus }: {
  summary: HomeSummary; busy: boolean; open: (id: string) => void;
  changeStatus: (id: string, status: TaskStatus) => void;
}) {
  const { colors, dark } = useTheme();
  const { total, unfinished, completed, dueSoon, progress, overdue, next } = summary;
  const card = { backgroundColor: colors.surface, borderColor: colors.divider };
  const warning = colors.errorText;
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 360;
  const stats = [
    { label: 'Total Tasks', value: total, tint: colors.yellow + '35' },
    { label: 'Unfinished', value: unfinished, tint: colors.yellow },
    { label: 'Completed', value: completed, tint: colors.success + '30' },
    { label: 'Due Soon', value: dueSoon, tint: colors.danger + '25' },
  ];

  return <>
    <View style={[styles.card, card]}>
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.text }]}>Overall progress</Text>
        <Text style={[styles.percent, { color: dark ? colors.yellow : colors.ink }]}>
          {progress > 0 && progress < 1 ? '<1' : progress > 99 && progress < 100 ? '>99' : Math.round(progress)}%
        </Text>
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel="Overall completion"
        accessibilityValue={{ min: 0, max: 100, now: progress }}
        style={[styles.track, { backgroundColor: colors.divider }]}>
        <ProgressFill percent={progress} color={colors.yellow} />
      </View>
    </View>
    <View style={styles.stats}>
      {stats.map(({ label, value, tint }) => (
        <View key={label} accessible accessibilityLabel={`${label}, ${value}`}
          accessibilityHint={label === 'Due Soon' ? 'Overdue or due within four hours' : undefined}
          style={[styles.stat, card, compact && { flexBasis: '46%' }]}>
          <View style={[styles.count, { backgroundColor: tint }]}>
            <Text adjustsFontSizeToFit numberOfLines={1}
              style={[styles.number, { color: tint === colors.yellow ? colors.ink : colors.text }]}>{value}</Text>
          </View>
          <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
        </View>
      ))}
    </View>
    {overdue > 0 && <View style={[styles.alert, { backgroundColor: colors.danger + '16' }]}>
      <TaskIcon name="clock" color={warning} />
      <Text style={[styles.caption, { color: warning }]}>
        {overdue} overdue {overdue === 1 ? 'task' : 'tasks'}{!next && ' · No upcoming deadlines'}
      </Text>
    </View>}
    {next && <View style={[styles.card, card]}>
      <Pressable disabled={busy} accessibilityRole="button" accessibilityHint="Opens task details"
        onPress={() => open(next.id)} style={styles.deadline}>
        <View style={styles.row}>
          <Text style={[styles.eyebrow, { color: colors.muted }]}>Next deadline</Text>
          <View style={[styles.date, { backgroundColor: dueSoon > overdue ? colors.yellow : colors.divider }]}>
            <TaskIcon name="clock" size={14} color={dueSoon > overdue ? colors.ink : colors.text} />
            <Text style={[styles.caption, { color: dueSoon > overdue ? colors.ink : colors.text }]}>
              {formatTimestamp(next.deadline, true)}
            </Text>
          </View>
        </View>
        <Text numberOfLines={2} style={[styles.title, { color: colors.text }]}>{next.title}</Text>
      </Pressable>
      <StepProgressTracker status={next.status} busy={busy} onChange={status => changeStatus(next.id, status)} />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  title: { fontFamily: fonts.heading, fontSize: 16, flexShrink: 1 },
  percent: { fontFamily: fonts.heading, fontSize: 19 },
  track: { height: 10, borderRadius: 8, overflow: 'hidden' },
  stats: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  stat: { flex: 1, minWidth: 64, borderWidth: 1, borderRadius: 16, alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 3, gap: 5 },
  count: { minWidth: 32, maxWidth: '100%', paddingHorizontal: 6, minHeight: 32, borderRadius: 16, justifyContent: 'center' },
  number: { fontFamily: fonts.heading, fontSize: 15, textAlign: 'center' },
  label: { fontFamily: fonts.label, fontSize: 11, textAlign: 'center' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14 },
  deadline: { gap: 8 },
  eyebrow: { fontFamily: fonts.title, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.9 },
  date: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  caption: { fontFamily: fonts.label, fontSize: 12, flexShrink: 1 },
});
