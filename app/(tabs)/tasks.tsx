import { useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomSheet } from '@/components/BottomSheet';
import { PillButton } from '@/components/PillButton';
import { TaskCard } from '@/components/TaskCard';
import { PriorityIcon, StatusPill, TaskErrorText, TaskIcon, TaskState } from '@/components/TaskUI';
import { fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useCategories } from '@/hooks/useCategories';
import { useTasks, useTaskMutation } from '@/hooks/useTasks';
import { filterTasks, initialFilters, priorities, priorityLabels, statuses, statusLabels,
  taskDeletion, type Task, type TaskFilters } from '@/lib/tasks';

export default function Tasks() {
  const owner = useAuth().session?.user.id;
  return owner ? <TaskList key={owner} owner={owner} /> : null;
}

function TaskList({ owner }: { owner: string }) {
  const router = useRouter();
  const { colors, dark } = useTheme();
  const query = useTasks();
  const categories = useCategories();
  const writer = useTaskMutation(owner);
  const [filters, setFilters] = useState(initialFilters);
  const list = useRef<FlatList<Task>>(null);
  const [expanded, setExpanded] = useState(false);
  const { homeFilter } = useLocalSearchParams();
  // Consume each Home shortcut once, including a repeat tap after filters were changed.
  useLayoutEffect(() => {
    if (typeof homeFilter !== 'string' || !homeFilter) return;
    setFilters({ ...initialFilters, categoryId: homeFilter === 'all' ? '' : homeFilter });
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setExpanded(false);
    router.setParams({ homeFilter: undefined });
  }, [homeFilter, router]);
  const [target, setTarget] = useState<Task | null>(null);
  const [confirming, setConfirming] = useState(false);
  function update(values: Partial<TaskFilters>) {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setFilters(current => ({ ...current, ...values }));
  }
  const matches = filterTasks(query.data ?? [], filters);
  const selectedCategory = categories.data?.find(c => c.id === filters.categoryId);
  const active = expanded || !!filters.categoryId || filters.priority !== 'all';
  function close() {
    setTarget(null);
    setConfirming(false);
    writer.clearError();
  }
  const deletion = target && taskDeletion(target, change => writer.submit(change, close));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.between}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>My Tasks</Text>
          <Pressable accessibilityRole="button" onPress={() => update({ ascending: !filters.ascending })}
            accessibilityLabel={`Deadline sorted ${filters.ascending ? 'ascending' : 'descending'}. Reverse order`}
            style={[styles.sort, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
            <TaskIcon name="filter" color={colors.text} />
            <Text style={[styles.label, { color: colors.text }]}>Deadline {filters.ascending ? '↑' : '↓'}</Text>
          </Pressable>
        </View>
        <View style={styles.searchRow}>
          <View style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
            <TaskIcon name="search" color={colors.muted} size={18} />
            <TextInput accessibilityLabel="Search tasks by title" value={filters.search} placeholder="Search tasks..."
              placeholderTextColor={colors.muted} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
              onChangeText={search => update({ search })} style={[styles.input, { color: colors.text }]} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Toggle filters" accessibilityState={{ expanded }}
            onPress={() => {
              Keyboard.dismiss();
              list.current?.scrollToOffset({ offset: 0, animated: false });
              setExpanded(!expanded);
            }}
            style={[styles.filter, { backgroundColor: active ? colors.yellow : colors.surface,
              borderColor: active ? colors.ink : colors.divider }]}>
            <TaskIcon name="filter" color={active ? colors.ink : colors.text} size={20} />
          </Pressable>
        </View>
        <View style={[styles.tabs, { borderColor: colors.divider }]}>
          {(['all', ...statuses] as const).map(status => {
            const current = filters.status === status;
            return <Pressable key={status} accessibilityRole="tab" accessibilityState={{ selected: current }}
              style={[styles.tab, { borderBottomColor: current ? colors.yellow : 'transparent' }]}
              onPress={() => update({ status })}>
              <Text style={[styles.label, { color: current ? dark ? colors.yellow : colors.text : colors.muted }]}>
                {status === 'all' ? 'All' : statusLabels[status]}
              </Text>
            </Pressable>;
          })}
        </View>
        {!target && <TaskErrorText message={writer.error} />}
        {writer.busy && !target && <ActivityIndicator accessibilityLabel="Updating task" color={colors.text} />}
      </View>
      <FlatList ref={list} data={matches} keyExtractor={task => task.id} keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.list}
        ListHeaderComponent={active ? <View style={styles.filters}>
        {expanded && <>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.options}>
            <Text style={[styles.label, { color: colors.muted }]}>Priority</Text>
            {(['all', ...priorities] as const).map(value => {
              const checked = filters.priority === value;
              const color = checked ? colors.ink : colors.text;
              return <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked }}
                accessibilityLabel={value === 'all' ? 'All priorities' : priorityLabels[value]}
                onPress={() => update({ priority: value })}
                style={[styles.chip, { backgroundColor: checked ? colors.yellow : colors.surface,
                  borderColor: checked ? colors.ink : colors.divider }]}>
                {value !== 'all' && <PriorityIcon priority={value} color={color} />}
                <Text style={[styles.label, { color }]}>{value === 'all' ? 'All' : priorityLabels[value]}</Text>
              </Pressable>;
            })}
          </ScrollView>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.options}>
            <Text style={[styles.label, { color: colors.muted }]}>Category</Text>
            {[{ id: '', name: 'All' }, ...(categories.data ?? [])].map(({ id, name }) => {
              const checked = filters.categoryId === id;
              return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked }}
                accessibilityLabel={id ? name : 'All categories'}
                onPress={() => update({ categoryId: id })}
                style={[styles.chip, { backgroundColor: checked ? colors.ink : colors.surface,
                  borderColor: checked ? colors.ink : colors.divider }]}>
                <Text numberOfLines={2} style={[styles.label, { color: checked ? colors.yellow : colors.text, maxWidth: 210 }]}>{name}</Text>
              </Pressable>;
            })}
            {categories.status === 'error' && <PillButton compact label="Retry categories" onPress={categories.retry} />}
            {categories.status === 'loading' && <ActivityIndicator color={colors.text} />}
          </ScrollView>
        </>}
        {!expanded && active && <Pressable accessibilityRole="button" style={[styles.summary, { backgroundColor: colors.yellow + '38' }]}
          onPress={() => update({ priority: 'all', categoryId: '' })}>
          <Text numberOfLines={1} style={[styles.label, { color: colors.text, flexShrink: 1 }]}>
            {[filters.priority !== 'all' && priorityLabels[filters.priority],
              filters.categoryId && (selectedCategory?.name ?? (categories.status === 'success' ? 'Category unavailable' : 'Category'))].filter(Boolean).join(' · ')}
          </Text>
          <Text style={[styles.label, { color: colors.text, textDecorationLine: 'underline' }]}>Clear</Text>
        </Pressable>}
        </View> : undefined}
        renderItem={({ item }) => <TaskCard task={item} busy={writer.busy}
          onOpen={() => router.push({ pathname: '/task/[id]', params: { id: item.id } })}
          onActions={() => { Keyboard.dismiss(); writer.clearError(); setTarget(item); }}
          onToggle={() => writer.submit({ action: 'status', id: item.id, status: item.status === 'done' ? 'todo' : 'done' })} />}
        ListEmptyComponent={query.status === 'error'
          ? <TaskState error title="Couldn’t load tasks" message={query.error} action="Try Again" onPress={query.retry} />
          : query.status !== 'success' ? <TaskState loading />
          : query.data.length ? <TaskState title="No matching tasks" message="Try a different title or adjust your filters."
              action="Clear search and filters" onPress={() => setFilters(initialFilters)} />
          : <TaskState title="No tasks yet" message="Create your first task to get started."
              action="Create Task" onPress={() => router.push('/task-form')} />} />
      {target && deletion && <BottomSheet title={confirming ? deletion.title : 'Quick actions'}
        busy={writer.busy} onClose={close}>
        <View style={{ gap: 12 }}>
          <Text style={{ fontFamily: fonts.title, color: colors.text, fontSize: 16 }}>{confirming ? deletion.message : target.title}</Text>
          <TaskErrorText message={writer.error} />
          {confirming ? <>
            <PillButton label="Delete" variant="danger" loading={writer.busy} onPress={deletion.onConfirm} />
            <PillButton label="Cancel" disabled={writer.busy} onPress={close} />
          </> : <>
            {statuses.map(status => (
              <Pressable key={status} accessibilityRole="button" accessibilityLabel={`Set ${statusLabels[status]}`}
                accessibilityState={{ selected: status === target.status }} disabled={writer.busy || status === target.status}
                style={[styles.option, { borderColor: colors.divider }]}
                onPress={() => writer.submit({ action: 'status', id: target.id, status }, close)}>
                <StatusPill status={status} />
                {status === target.status && <TaskIcon name="check" color={colors.text} />}
              </Pressable>
            ))}
            {writer.busy && <ActivityIndicator color={colors.text} />}
            <Pressable accessibilityRole="button" disabled={writer.busy} style={styles.delete}
              onPress={() => { writer.clearError(); setConfirming(true); }}>
              <TaskIcon name="delete" color={colors.errorText} />
              <Text style={{ color: colors.errorText, fontFamily: fonts.title }}>Delete Task</Text>
            </Pressable>
          </>}
        </View>
      </BottomSheet>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12, gap: 10 },
  between: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' },
  filters: { gap: 10 },
  title: { fontFamily: fonts.heading, fontSize: 24, flexShrink: 1 },
  label: { fontFamily: fonts.title, fontSize: 12, textAlign: 'center' },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 24, paddingHorizontal: 12, minHeight: 44 },
  searchRow: { flexDirection: 'row', gap: 8 },
  search: { flex: 1, flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 14, alignItems: 'center', paddingHorizontal: 12 },
  input: { fontFamily: fonts.body, fontSize: 14, flex: 1, minHeight: 44 },
  filter: { borderWidth: 1, width: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, minHeight: 44, justifyContent: 'center', borderBottomWidth: 3 },
  options: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { borderWidth: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 10, gap: 3, borderRadius: 24 },
  summary: { flexDirection: 'row', minHeight: 44, alignItems: 'center', justifyContent: 'space-between', borderRadius: 22, paddingHorizontal: 14, paddingVertical: 8, gap: 8 },
  list: { flexGrow: 1, gap: 10, paddingHorizontal: 20, paddingBottom: 18 },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, borderBottomWidth: 1 },
  delete: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, minHeight: 44 },
});
