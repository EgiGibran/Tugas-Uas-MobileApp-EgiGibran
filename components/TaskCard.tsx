import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import type { Task } from '@/lib/tasks';
import { TaskIcon, TaskMeta } from './TaskUI';
import { Entrance } from './Motion';

export function TaskCard({ task, busy, onOpen, onToggle, onActions }: {
  task: Task; busy: boolean; onOpen: () => void; onToggle: () => void; onActions: () => void;
}) {
  const { colors } = useTheme();
  const done = task.status === 'done';
  const active = task.status === 'in_progress';
  return (
    <Entrance style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }}
        accessibilityLabel={`Mark ${task.title} as ${done ? 'Todo' : 'Done'}`} onPress={onToggle} style={styles.action}>
        <View style={[styles.circle, { borderColor: done || active ? colors.ink : colors.muted,
          backgroundColor: done ? colors.success : active ? colors.yellow : colors.surface }]}>
          {done ? <TaskIcon name="check" color={colors.ink} /> : active &&
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink }} />}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityHint="Opens task details" accessibilityState={{ disabled: busy }}
        onPress={onOpen} disabled={busy} style={styles.body}>
        <Text style={[styles.title, { color: done ? colors.muted : colors.text,
          textDecorationLine: done ? 'line-through' : 'none' }]}>{task.title}</Text>
        <TaskMeta task={task} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Quick actions for ${task.title}`}
        accessibilityState={{ disabled: busy }} disabled={busy} onPress={onActions} style={styles.action}>
        <TaskIcon name="more" color={colors.muted} size={19} />
      </Pressable>
    </Entrance>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 20, borderWidth: 1, paddingLeft: 5,
    paddingRight: 4, paddingVertical: 6 },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 10, paddingVertical: 11, paddingLeft: 2 },
  title: { fontFamily: fonts.title, fontSize: 15, lineHeight: 20 },
});
