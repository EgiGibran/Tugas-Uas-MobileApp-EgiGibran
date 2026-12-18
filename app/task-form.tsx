import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomSheet } from '@/components/BottomSheet';
import { TaskForm } from '@/components/TaskForm';
import { ScreenHeader, TaskState } from '@/components/TaskUI';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useTask, useTaskMutation } from '@/hooks/useTasks';
import { calendarTaskDeadline } from '@/lib/calendar';
import type { Task } from '@/lib/tasks';

export default function TaskFormRoute() {
  const owner = useAuth().session?.user.id;
  const { id } = useLocalSearchParams();
  if (!owner) return null;
  // Only an absent parameter means create. A malformed edit route must never insert.
  if (id === undefined) return <CreateTask key={owner} owner={owner} />;
  const taskId = typeof id === 'string' ? id : '';
  return <EditTask key={owner + taskId} owner={owner} id={taskId} />;
}

function useCloseForm() {
  const router = useRouter();
  return () => router.canGoBack() ? router.back() : router.replace('/(tabs)/tasks');
}

function CreateTask({ owner }: { owner: string }) {
  const { calendarDate } = useLocalSearchParams();
  const deadline = typeof calendarDate === 'string' ? calendarTaskDeadline(calendarDate) : undefined;
  const close = useCloseForm();
  const writer = useTaskMutation(owner);
  return (
    <BottomSheet route title="New Task" busy={writer.busy} onClose={close}>
      <TaskForm writer={writer} onClose={close} initialDeadline={deadline} />
    </BottomSheet>
  );
}

function EditTask({ owner, id }: { owner: string; id: string }) {
  const { colors } = useTheme();
  const close = useCloseForm();
  const writer = useTaskMutation(owner);
  const query = useTask(id);
  // Keep the form mounted across focus refreshes, e.g. a round trip to Categories.
  const [initial, setInitial] = useState<Task | null>(null);
  useEffect(() => {
    if (query.data && !initial) setInitial(query.data);
  }, [query.data, initial]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Edit Task" busy={writer.busy} back={close} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
          {query.status === 'success' && !query.data
            ? <TaskState title="Task not found" message="This task was deleted or is unavailable to your account."
                action="Go Back" onPress={close} />
            : initial ? <TaskForm initial={initial} writer={writer} onClose={close}
                refreshing={query.status !== 'success'} reload={query.status === 'error' ? query.retry : undefined} />
            : query.status === 'error' ? <TaskState error title="Couldn’t load task" message={query.error}
                action="Try Again" onPress={query.retry} />
            : <TaskState loading />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ content: { paddingHorizontal: 20, paddingVertical: 14, flexGrow: 1 } });
