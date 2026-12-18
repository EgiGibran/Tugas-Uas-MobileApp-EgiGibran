import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import type { TaskPriority, TaskStatus } from '@/types';
import { priorityLabels, statuses, statusLabels, type Task } from '@/lib/tasks';
import { formatTimestamp, isOverdue } from '@/lib/date';
import { CategoryIcon } from './CategoryIcon';
import { Mascot } from './Brand';
import { PillButton } from './PillButton';
import { ProgressFill } from './Motion';
import { Skeleton } from './Skeleton';

const icons = {
  close: 'M6 6l12 12M6 18L18 6',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5',
  back: 'M15 18l-6-6 6-6',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  filter: 'M3 6h18M7 12h10M10 18h4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  check: 'M5 12l4 4L19 6',
  todo: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  more: 'M12 5v.1M12 12v.1M12 19v.1',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z',
  delete: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  calendar: 'M4 5h16v15H4ZM8 3v4M16 3v4M4 10h16',
};

export function TaskIcon({ name, color, size = 16 }: { name: keyof typeof icons; color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d={icons[name]} stroke={color} strokeWidth={name === 'more' ? 4 : 2.3}
      strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

const priorityPaths = {
  high: 'M12.7 2.4c.3 2.5-.9 4.5-2.3 5.9-.5.5-.8 1.2-.7 1.9 0 .4.4.7.8.5 1.5-.6 2.8-1.9 3.5-3.6 2.6 1.8 4.5 4.8 4.5 8.1 0 3.7-2.9 6.8-6.5 6.8S5.5 18.9 5.5 15.2c0-2.6 1.2-5 3.1-6.9 1.6-1.6 3.5-3.6 4.1-5.9Z',
  medium: 'M4 13h4v7H4ZM10 9h4v11h-4Z',
  low: 'M19.5 4.5C12 4.5 5 8 6.5 18l6-6 1.5 1.5-6 6C17 23 24 15 21 4.5Z',
};

export function PriorityIcon({ priority, color }: { priority: TaskPriority; color: string }) {
  return <Svg width={14} height={14} viewBox="0 0 24 24" fill={color}>
    <Path d={priorityPaths[priority]} />
    {priority === 'medium' && <Path d="M16 5h4v15h-4Z" opacity={0.36} />}
  </Svg>;
}

export function PriorityPill({ priority }: { priority: TaskPriority }) {
  const { colors, dark } = useTheme();
  const tint = { high: colors.danger, medium: colors.yellow, low: colors.success }[priority];
  const color = { high: colors.errorText, medium: dark ? colors.yellow : colors.ink, low: colors.successText }[priority];
  return <View style={[styles.pill, { backgroundColor: tint + '25' }]}>
    <PriorityIcon priority={priority} color={color} />
    <Text style={[styles.label, { color }]}>{priorityLabels[priority]}</Text>
  </View>;
}

export function StatusPill({ status }: { status: TaskStatus }) {
  const { colors } = useTheme();
  const color = status === 'in_progress' ? colors.ink : status === 'todo' ? colors.muted
    : colors.successText;
  const backgroundColor = { todo: colors.divider, in_progress: colors.yellow, done: colors.success + '25' }[status];
  return <View style={[styles.pill, { backgroundColor }]}>
    <TaskIcon name={status === 'done' ? 'check' : status === 'todo' ? 'todo' : 'clock'} size={13} color={color} />
    <Text style={[styles.label, { color }]}>{statusLabels[status]}</Text>
  </View>;
}

export function TaskMeta({ task, detail = false }: { task: Task; detail?: boolean }) {
  const { colors } = useTheme();
  const overdue = isOverdue(task.status, Date.parse(task.deadline));
  const color = overdue ? colors.errorText : colors.muted;
  return <View style={styles.meta}>
    <View style={styles.inline}>
      <TaskIcon name="clock" size={14} color={color} />
      <Text style={[styles.label, { color }]}>
        {overdue ? 'Overdue · ' : ''}{formatTimestamp(task.deadline, !detail)}
      </Text>
    </View>
    <PriorityPill priority={task.priority} />
    <View style={[styles.pill, { backgroundColor: task.category.color + '30' }]}>
      <CategoryIcon size={13} icon={task.category.icon} color={colors.text} />
      <Text numberOfLines={detail ? undefined : 2} style={[styles.label, { color: colors.text }]}>{task.category.name}</Text>
    </View>
    {!detail && <StatusPill status={task.status} />}
  </View>;
}

export function StepProgressTracker({ status, busy, onChange }: {
  status: TaskStatus; busy: boolean; onChange: (value: TaskStatus) => void;
}) {
  const { colors } = useTheme();
  const current = statuses.indexOf(status);
  return <View style={styles.tracker}>
    <View style={[styles.track, { backgroundColor: colors.divider }]}>
      <ProgressFill percent={current * 50} color={colors.yellow} />
    </View>
    {statuses.map((step, index) => (
      <Pressable key={step} style={styles.step} accessibilityRole="button"
        accessibilityLabel={`Set status to ${statusLabels[step]}`}
        accessibilityState={{ selected: status === step, disabled: busy || status === step }}
        disabled={busy || status === step} onPress={() => onChange(step)}>
        <View style={[styles.circle, { borderColor: index <= current ? colors.ink : colors.divider,
          backgroundColor: index > current ? colors.surface : index === 2 ? colors.success : colors.yellow }]}>
          {index <= current ? <TaskIcon name="check" color={colors.ink} />
            : <Svg width={6} height={6}><Circle cx={3} cy={3} r={3} fill={colors.muted} /></Svg>}
        </View>
        <Text style={[styles.label, { color: index === current ? colors.text : colors.muted }]}>{statusLabels[step]}</Text>
      </Pressable>
    ))}
  </View>;
}

export function ScreenHeader({ title, back, busy }: { title: string; back: () => void; busy?: boolean }) {
  const { colors } = useTheme();
  return <View style={styles.header}>
    <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Go back" onPress={back}
      style={[styles.back, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <TaskIcon name="back" color={colors.text} size={19} />
    </Pressable>
    <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
    <View style={{ width: 44 }} />
  </View>;
}

export function TaskState({ title, message, action, onPress, loading, error }: {
  title?: string; message?: string; action?: string; onPress?: () => void; loading?: boolean; error?: boolean;
}) {
  const { colors } = useTheme();
  if (loading) return <Skeleton label="Loading tasks" />;
  return <View style={styles.state}>
    <Mascot pose="thinking" size={108} />
    <Text accessibilityRole={error ? 'alert' : 'header'} style={[styles.title, { color: colors.text }]}>{title}</Text>
    {!!message && <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>}
    {action && onPress && <PillButton compact variant={error ? 'primary' : 'yellow'} label={action} onPress={onPress} />}
  </View>;
}

export function TaskErrorText({ message }: { message: string | null }) {
  const { colors } = useTheme();
  if (!message) return null;
  return <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.errorText,
    fontFamily: fonts.label, fontSize: 13, lineHeight: 20 }}>{message}</Text>;
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20, maxWidth: '100%' },
  inline: { flexDirection: 'row', gap: 4, alignItems: 'center', maxWidth: '100%' },
  label: { fontFamily: fonts.label, fontSize: 12, flexShrink: 1, textAlign: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  tracker: { flexDirection: 'row', paddingTop: 6 },
  track: { position: 'absolute', top: 17, left: '16.66%', right: '16.66%', height: 6 },
  step: { flex: 1, alignItems: 'center', gap: 9, minHeight: 52 },
  circle: { alignItems: 'center', justifyContent: 'center', width: 28, height: 28, borderWidth: 2, borderRadius: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  back: { width: 44, height: 44, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.heading, fontSize: 17, textAlign: 'center', flexShrink: 1 },
  state: { flexGrow: 1, paddingVertical: 30, alignItems: 'center', justifyContent: 'center', gap: 10 },
  message: { textAlign: 'center', fontFamily: fonts.body, fontSize: 14, lineHeight: 20, maxWidth: 260, marginBottom: 6 },
});
