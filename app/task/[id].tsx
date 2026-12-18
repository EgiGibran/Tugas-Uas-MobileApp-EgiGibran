import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PillButton } from '@/components/PillButton';
import { ScreenHeader, StatusPill, StepProgressTracker, TaskErrorText, TaskIcon, TaskMeta, TaskState } from '@/components/TaskUI';
import { fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useTask, useTaskMutation } from '@/hooks/useTasks';
import { formatTimestamp } from '@/lib/date';
import { historyText, taskDeletion } from '@/lib/tasks';

export default function TaskDetailRoute() {
  const owner = useAuth().session?.user.id;
  const params = useLocalSearchParams();
  const id = typeof params.id === 'string' ? params.id : '';
  return owner ? <TaskDetail key={owner + id} owner={owner} id={id} /> : null;
}

function TaskDetail({ owner, id }: { owner: string; id: string }) {
  const { colors } = useTheme();
  const router = useRouter();
  const query = useTask(id);
  const writer = useTaskMutation(owner);
  const [confirm, setConfirm] = useState(false);
  const task = query.data;
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }];
  function toList() {
    router.dismissTo('/(tabs)/tasks');
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Task Details" busy={writer.busy}
        back={() => router.canGoBack() ? router.back() : toList()} />
      <ScrollView contentContainerStyle={styles.content}>
        {query.status === 'error' ? (
          <TaskState title="Couldn’t load task" message={query.error} error action="Try Again" onPress={query.retry} />
        ) : query.status !== 'success' ? <TaskState loading /> : !task ? (
          <TaskState title="Task not found" message="This task was deleted or is unavailable to your account."
            action="View Tasks" onPress={toList} />
        ) : <>
          <View style={card}>
            <View style={{ alignSelf: 'flex-start' }}><StatusPill status={task.status} /></View>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{task.title}</Text>
            <Text style={[styles.description, { color: colors.muted }]}>
              {task.description || 'No additional description provided for this task.'}
            </Text>
            <View style={[styles.line, { borderColor: colors.divider }]}><TaskMeta detail task={task} /></View>
          </View>
          <View style={card}>
            <View style={styles.row}>
              <Text style={[styles.heading, { color: colors.text }]}>Progress Status</Text>
              {writer.busy && !confirm ? <ActivityIndicator color={colors.text} />
                : <Text style={[styles.caption, { color: colors.muted }]}>Tap a step to update</Text>}
            </View>
            <StepProgressTracker status={task.status} busy={writer.busy}
              onChange={status => writer.submit({ action: 'status', id, status })} />
            {!confirm && <TaskErrorText message={writer.error} />}
          </View>
          <View style={styles.row}>
            <View style={styles.action}>
              <PillButton variant="yellow" label="Edit Task" disabled={writer.busy}
                icon={<TaskIcon name="edit" color={colors.ink} />}
                onPress={() => router.push({ pathname: '/task-form', params: { id } })} />
            </View>
            <Pressable accessibilityRole="button" disabled={writer.busy}
              style={[styles.action, styles.delete, { borderColor: colors.divider, backgroundColor: colors.surface }]}
              onPress={() => { writer.clearError(); setConfirm(true); }}>
              <TaskIcon name="delete" color={colors.errorText} />
              <Text style={{ fontFamily: fonts.title, color: colors.errorText, flexShrink: 1 }}>Delete</Text>
            </Pressable>
          </View>
          <View style={card}>
            <Text style={[styles.heading, { color: colors.text }]}>Task History</Text>
            {task.history.length === 0 && <Text style={{ color: colors.muted, fontFamily: fonts.body }}>No history yet.</Text>}
            {task.history.slice().reverse().map((entry, index) => (
              <View key={entry.id} style={styles.event}>
                {index < task.history.length - 1 && <View style={[styles.connector, { backgroundColor: colors.divider }]} />}
                <View style={[styles.dot, { backgroundColor: colors.yellow, borderColor: colors.ink }]} />
                <View style={styles.action}>
                  <Text style={{ fontFamily: fonts.label, color: colors.text, fontSize: 14 }}>{historyText(entry)}</Text>
                  <Text style={[styles.caption, { color: colors.muted }]}>{formatTimestamp(entry.timestamp)}</Text>
                </View>
              </View>
            ))}
          </View>
          {confirm && <ConfirmDialog {...taskDeletion(task, change => writer.submit(change, toList))}
            busy={writer.busy} error={writer.error ?? undefined}
            onCancel={() => { setConfirm(false); writer.clearError(); }} />}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, gap: 16, paddingHorizontal: 20, paddingBottom: 24 },
  card: { borderWidth: 1, borderRadius: 22, padding: 20, gap: 12 },
  title: { fontFamily: fonts.heading, fontSize: 21 },
  description: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22 },
  line: { paddingTop: 15, borderTopWidth: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  heading: { fontFamily: fonts.heading, fontSize: 15 },
  caption: { fontFamily: fonts.label, fontSize: 12, marginTop: 3 },
  action: { flex: 1, minWidth: 118 },
  delete: { minHeight: 52, borderWidth: 1, borderRadius: 36, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  event: { flexDirection: 'row', gap: 12, paddingVertical: 3 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, marginTop: 3 },
  connector: { position: 'absolute', width: 2, left: 5, top: 14, bottom: -20 },
});
