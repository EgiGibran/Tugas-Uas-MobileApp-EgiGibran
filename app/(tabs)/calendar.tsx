import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomSheet } from '@/components/BottomSheet';
import { TaskCard } from '@/components/TaskCard';
import { StepProgressTracker, TaskErrorText, TaskIcon, TaskState } from '@/components/TaskUI';
import { fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useTaskMutation, useTasks } from '@/hooks/useTasks';
import { getMonthGrid, groupTasksByDay, shiftMonth } from '@/lib/calendar';
import { localDeadline, localParts, sameLocalDay } from '@/lib/date';
import type { Task } from '@/lib/tasks';
import type { TaskStatus } from '@/types';

const weekdays = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const taskCount = (count: number) => `${count} ${count === 1 ? 'task' : 'tasks'}`;

export default function Calendar() {
  const { session, status } = useAuth();
  const owner = session?.user.id;
  return status === 'ready' && owner ? <AccountCalendar key={owner} owner={owner} /> : null;
}

function useCalendarClock() {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      const current = new Date();
      setNow(current);
      // Refresh Today and the cards' deadline labels at local minute boundaries.
      timer = setTimeout(tick, 60_001 - current.getTime() % 60_000);
    }
    tick();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
      else clearTimeout(timer);
    });
    return () => { clearTimeout(timer); listener.remove(); };
  }, []));
  return now;
}

function AccountCalendar({ owner }: { owner: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const paddingHorizontal = width < 360 ? 8 : width < 390 ? 12 : 20;
  const query = useTasks();
  const writer = useTaskMutation(owner);
  const list = useRef<FlatList<Task>>(null);
  const now = useCalendarClock();
  // A null selection follows Today. A manually chosen calendar date stays put across time zones.
  const [day, setDay] = useState<string | null>(null);
  const selected = day ? localDeadline(day, '12:00') ?? now : now;
  const selectedKey = localParts(selected).date;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const groups = useMemo(() => query.data && groupTasksByDay(query.data), [query.data, timeZone]);
  const tasks = groups?.get(selectedKey) ?? [];
  const [targetId, setTargetId] = useState<string | null>(null);
  const target = tasks.find(task => task.id === targetId);

  function select(date: Date | null) {
    setDay(date ? localParts(date).date : null);
    setTargetId(null);
    writer.clearError();
  }
  function navigate(direction: -1 | 0 | 1) {
    select(direction ? shiftMonth(selected, direction) : null);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  function close() {
    setTargetId(null);
    writer.clearError();
  }
  function changeStatus(id: string, status: TaskStatus) {
    writer.submit({ action: 'status', id, status }, close);
  }

  const button = { backgroundColor: colors.surface, borderColor: colors.divider };
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.heading, { paddingHorizontal }]}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.month, { color: colors.text }]}>
          {selected.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </Text>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month"
            onPress={() => navigate(-1)} style={[styles.button, button]}>
            <TaskIcon name="back" size={18} color={colors.text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month"
            onPress={() => navigate(1)} style={[styles.button, button]}>
            <View style={styles.forward}><TaskIcon name="back" size={18} color={colors.text} /></View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Go to today" onPress={() => navigate(0)}
            style={[styles.button, styles.today, { backgroundColor: colors.yellow, borderColor: colors.ink }]}>
            <Text style={[styles.label, { color: colors.ink }]}>Today</Text>
          </Pressable>
        </View>
      </View>
      {!target && (writer.busy || writer.error) && <View style={{ paddingHorizontal, paddingBottom: 8 }}>
        {writer.busy && <ActivityIndicator accessibilityLabel="Updating task" color={colors.text} />}
        <TaskErrorText message={writer.error} />
      </View>}
      <FlatList ref={list} data={tasks} keyExtractor={task => task.id}
        contentContainerStyle={{ paddingHorizontal, paddingBottom: 20, gap: 10 }}
        ListHeaderComponent={<>
          <MonthGrid selected={selected} now={now} groups={groups} select={select} />
          <View style={styles.dayHeading}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {sameLocalDay(selected, now) && 'Today · '}
              {selected.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
            </Text>
            {groups && <Text style={[styles.label, { color: colors.muted }]}>{taskCount(tasks.length)}</Text>}
          </View>
        </>}
        renderItem={({ item }) => <TaskCard task={item} busy={writer.busy}
          onOpen={() => router.push({ pathname: '/task/[id]', params: { id: item.id } })}
          onToggle={() => changeStatus(item.id, item.status === 'done' ? 'todo' : 'done')}
          onActions={() => { writer.clearError(); setTargetId(item.id); }} />}
        ListEmptyComponent={query.status === 'error'
          ? <TaskState error title="Couldn’t load tasks" message={query.error} action="Try Again" onPress={query.retry} />
          : !groups ? <TaskState loading />
          : <TaskState title="Free day" message="No tasks scheduled for this date." action="Schedule Task"
              onPress={() => router.push({ pathname: '/task-form', params: { calendarDate: selectedKey } })} />} />
      {target && <BottomSheet title="Change status" busy={writer.busy} onClose={close}>
        <View style={{ gap: 14 }}>
          <Text style={[styles.title, { color: colors.text }]}>{target.title}</Text>
          <StepProgressTracker status={target.status} busy={writer.busy}
            onChange={status => changeStatus(target.id, status)} />
          {writer.busy && <ActivityIndicator color={colors.text} />}
          <TaskErrorText message={writer.error} />
        </View>
      </BottomSheet>}
    </SafeAreaView>
  );
}

function MonthGrid({ selected, now, groups, select }: {
  selected: Date; now: Date; groups: Map<string, Task[]> | null; select: (date: Date) => void;
}) {
  const { colors, dark } = useTheme();
  const cells = getMonthGrid(selected.getFullYear(), selected.getMonth());
  const fullDate = new Intl.DateTimeFormat(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
  function cell(date: Date | null, index: number) {
    if (!date) return <View key={index} style={styles.column} />;
    const key = localParts(date).date;
    const today = sameLocalDay(date, now);
    const active = sameLocalDay(date, selected);
    const count = groups?.get(key)?.length ?? 0;
    const label = [today && 'Today', fullDate.format(date), groups && taskCount(count)].filter(Boolean).join(', ');
    return <Pressable key={key} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: active }} onPress={() => select(date)}
      style={({ pressed }) => [styles.column, styles.cell, {
        backgroundColor: active ? colors.yellow : pressed ? colors.divider : 'transparent',
        borderColor: active ? colors.ink : today ? dark ? colors.yellow : colors.muted : 'transparent',
      }]}>
      <Text style={[styles.day, { color: active ? colors.ink : colors.text }]}>{date.getDate()}</Text>
      <View accessible={false} style={[styles.dot, {
        backgroundColor: count ? active ? colors.ink : colors.yellow : 'transparent',
        borderColor: count && !dark ? colors.ink : 'transparent',
      }]} />
    </Pressable>;
  }
  return <View style={[styles.grid, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
    <View style={styles.week}>
      {weekdays.map(name => <Text key={name} style={[styles.weekday, { color: colors.muted }]}>{name}</Text>)}
    </View>
    {Array.from({ length: cells.length / 7 }, (_, week) => (
      <View key={week} style={styles.week}>{cells.slice(week * 7, week * 7 + 7).map(cell)}</View>
    ))}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 14, paddingBottom: 14, gap: 8 },
  month: { fontFamily: fonts.heading, fontSize: 21, letterSpacing: -0.5 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  button: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: 1 },
  today: { paddingHorizontal: 14 },
  forward: { transform: [{ rotate: '180deg' }] },
  grid: { paddingHorizontal: 5, paddingTop: 12, paddingBottom: 8, borderRadius: 20, borderWidth: 1, gap: 2 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, fontFamily: fonts.label, fontSize: 11, textAlign: 'center', paddingBottom: 6 },
  column: { flex: 1 },
  cell: { minHeight: 44, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
    paddingTop: 5, paddingBottom: 2, gap: 3 },
  day: { fontFamily: fonts.title, fontSize: 14, textAlign: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, borderWidth: 1 },
  dayHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 20 },
  title: { fontFamily: fonts.heading, fontSize: 16, flexShrink: 1 },
  label: { fontFamily: fonts.label, fontSize: 12 },
});
