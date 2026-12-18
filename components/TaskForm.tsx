import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useCategories } from '@/hooks/useCategories';
import type { useTaskMutation } from '@/hooks/useTasks';
import { localDeadline, localParts } from '@/lib/date';
import { priorities, priorityLabels, statuses, statusLabels, type Task } from '@/lib/tasks';
import { CategoryTile } from './CategoryTile';
import { DeadlinePicker } from './DeadlinePicker';
import { FloatingInput } from './FloatingInput';
import { PillButton } from './PillButton';
import { PriorityIcon, TaskErrorText } from './TaskUI';

type Props = {
  initial?: Task;
  initialDeadline?: Date;
  onClose: () => void;
  writer: ReturnType<typeof useTaskMutation>;
  refreshing?: boolean;
  reload?: () => void;
};

export function TaskForm({ initial, initialDeadline, onClose, writer, refreshing, reload }: Props) {
  const { colors } = useTheme();
  const router = useRouter();
  const categories = useCategories();
  const titleInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 340;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [categoryId, setCategoryId] = useState(initial?.categoryId);
  const [priority, setPriority] = useState(initial?.priority ?? 'medium');
  const [status, setStatus] = useState(initial?.status ?? 'todo');
  const [parts, setParts] = useState(() => localParts(
    initial ? new Date(initial.deadline) : initialDeadline ?? new Date(Date.now() + 7_200_000),
  ));
  const [attempted, setAttempted] = useState(false);
  const selected = categoryId ?? categories.data?.[0]?.id;
  const available = categories.data?.some(category => category.id === selected);
  const deadline = localDeadline(parts.date, parts.time);
  const labelStyle = [styles.label, { color: colors.muted }];
  const busy = writer.busy;
  const titleError = attempted && !title.trim() ? 'Please enter a task title.' : undefined;

  function save() {
    setAttempted(true);
    if (!title.trim()) { titleInput.current?.focus(); return; }
    Keyboard.dismiss();
    if (busy || refreshing || !deadline || !categories.data || !selected || !available) return;
    const fields = { title, description, categoryId: selected, priority, status, deadline };
    writer.submit(initial
      ? { action: 'edit', id: initial.id, fields, categories: categories.data }
      : { action: 'create', fields, categories: categories.data }, id => {
        if (initial && router.canGoBack()) router.back();
        else router.replace({ pathname: '/task/[id]', params: { id } });
      });
  }

  return (
    <View style={styles.form}>
      <FloatingInput ref={titleInput} label="Task Title *" value={title} editable={!busy} error={titleError}
        onChangeText={setTitle} returnKeyType="done" />
      <View>
        <Text style={labelStyle}>Description</Text>
        <TextInput multiline accessibilityLabel="Description" placeholder="Add notes, links, or checklist details..."
          placeholderTextColor={colors.muted} editable={!busy} value={description} onChangeText={setDescription}
          style={[styles.description, { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text }]} />
      </View>
      <View>
        <Text style={labelStyle}>Category *</Text>
        {categories.status === 'error' ? <>
          <TaskErrorText message="Couldn’t load categories. Please try again." />
          <PillButton label="Retry categories" compact onPress={categories.retry} />
        </> : categories.status !== 'success' ? <ActivityIndicator accessibilityLabel="Loading categories" color={colors.text} />
        : categories.data.length === 0 ? <View style={styles.empty}>
          <Text style={{ color: colors.muted, fontFamily: fonts.body }}>Create a category before saving this task.</Text>
          <PillButton label="Manage Categories" compact variant="yellow"
            onPress={() => { Keyboard.dismiss(); router.push('/categories'); }} />
        </View> : <>
          <View style={styles.grid}>
            {categories.data.map(category => (
              <View key={category.id} style={[styles.cell, narrow && { width: '50%' }]}>
                <CategoryTile category={category} disabled={busy} selected={category.id === selected}
                  onPress={() => { setCategoryId(category.id); writer.clearError(); }} />
              </View>
            ))}
          </View>
          {!available && <TaskErrorText message="The selected category is unavailable. Choose another." />}
        </>}
      </View>
      <View>
        <Text style={labelStyle}>Priority</Text>
        <View style={narrow ? styles.stack : styles.row}>
          {priorities.map(option => {
            const checked = priority === option;
            const color = checked ? colors.ink : colors.text;
            return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked, disabled: busy }}
              disabled={busy} onPress={() => setPriority(option)}
              style={[styles.choice, { backgroundColor: checked ? colors.yellow : colors.surface,
                borderColor: checked ? colors.ink : colors.divider, borderWidth: checked ? 2 : 1 }]}>
              <PriorityIcon priority={option} color={color} />
              <Text style={[styles.option, { color }]}>{priorityLabels[option]}</Text>
            </Pressable>;
          })}
        </View>
      </View>
      <View>
        <Text style={labelStyle}>Deadline *</Text>
        <DeadlinePicker value={parts} onChange={setParts} disabled={busy} />
        {!deadline && <TaskErrorText message="This date and time is invalid in your time zone. Choose another." />}
      </View>
      <View>
        <Text style={labelStyle}>Status</Text>
        <View style={narrow ? styles.stack : styles.row}>
          {statuses.map(option => {
            const checked = status === option;
            return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked, disabled: busy }}
              disabled={busy} onPress={() => setStatus(option)} style={[styles.choice, {
                backgroundColor: checked ? colors.ink : colors.surface, borderWidth: 1,
                borderColor: checked ? colors.ink : colors.divider }]}>
              <Text style={[styles.option, { color: checked ? colors.yellow : colors.text }]}>{statusLabels[option]}</Text>
            </Pressable>;
          })}
        </View>
      </View>
      {reload ? <>
        <TaskErrorText message="Couldn’t refresh this task. Your edits are still here." />
        <PillButton label="Retry loading task" compact onPress={reload} />
      </> : refreshing && <ActivityIndicator accessibilityLabel="Refreshing task" color={colors.text} />}
      <TaskErrorText message={writer.error} />
      <View style={narrow ? styles.stack : styles.row}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onClose}
          style={[styles.choice, { backgroundColor: colors.surface, borderColor: colors.divider, borderWidth: 1.5 }]}>
          <Text style={{ color: colors.text, fontFamily: fonts.title, fontSize: 15 }}>Cancel</Text>
        </Pressable>
        <View style={!narrow && { flex: 1.4 }}>
          <PillButton label={initial ? 'Save Changes' : 'Save Task'} loading={busy}
            disabled={!available || refreshing || !deadline} onPress={save} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16, width: '100%', maxWidth: 540, alignSelf: 'center' },
  label: { fontFamily: fonts.label, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 7 },
  description: { borderRadius: 14, padding: 14, paddingTop: 12, minHeight: 88, fontFamily: fonts.body, fontSize: 14,
    textAlignVertical: 'top', borderWidth: 1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  cell: { width: '25%', padding: 4 },
  empty: { alignItems: 'flex-start', gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  stack: { gap: 8 },
  choice: { minHeight: 44, borderRadius: 30, flex: 1, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', padding: 5, gap: 4 },
  option: { fontSize: 12, fontFamily: fonts.title, textAlign: 'center', flexShrink: 1 },
});
