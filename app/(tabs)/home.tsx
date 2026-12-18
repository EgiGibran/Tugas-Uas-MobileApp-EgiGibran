import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from '@/components/BottomSheet';
import { CategoryTile } from '@/components/CategoryTile';
import { HomeOverview } from '@/components/HomeOverview';
import { useReducedMotion } from '@/components/Motion';
import { PillButton } from '@/components/PillButton';
import { TaskCard } from '@/components/TaskCard';
import { StepProgressTracker, TaskErrorText, TaskIcon, TaskState } from '@/components/TaskUI';
import { fonts, themes, webContentWidth } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useCategories } from '@/hooks/useCategories';
import { useHomeSummary } from '@/hooks/useHomeSummary';
import { useProfile } from '@/hooks/useProfile';
import { useTaskMutation, useTasks } from '@/hooks/useTasks';
import { searchToday } from '@/lib/home';
import type { Task } from '@/lib/tasks';
import type { TaskStatus } from '@/types';

export default function Home() {
  const { session, status } = useAuth();
  const owner = session?.user.id;
  return status === 'ready' && owner ? <Dashboard key={owner} owner={owner} /> : null;
}

function Dashboard({ owner }: { owner: string }) {
  const router = useRouter();
  const { colors, dark } = useTheme();
  const { top, left, right } = useSafeAreaInsets();
  const paddingHorizontal = 20 + Math.max(left, right);
  const tasks = useTasks();
  const summary = useHomeSummary(tasks.data);
  const writer = useTaskMutation(owner);
  const [search, setSearch] = useState('');
  const [targetId, setTargetId] = useState<string | null>(null);
  const target = targetId && summary?.today.find(task => task.id === targetId);
  const list = useRef<FlatList<Task>>(null);
  const todayOffset = useRef(0);
  const reduced = useReducedMotion();
  const matches = summary ? searchToday(summary.today, search) : undefined;

  function open(id: string) {
    Keyboard.dismiss();
    router.push({ pathname: '/task/[id]', params: { id } });
  }
  function close() {
    setTargetId(null);
    writer.clearError();
  }
  function changeStatus(id: string, status: TaskStatus) {
    writer.submit({ action: 'status', id, status }, close);
  }
  function showResults() {
    list.current?.scrollToOffset({ offset: todayOffset.current, animated: !reduced });
  }
  function emptyState() {
    if (tasks.status === 'error') return <TaskState error title="Couldn’t load tasks" message={tasks.error}
      action="Try Again" onPress={tasks.retry} />;
    if (!summary) return <TaskState loading />;
    if (summary.today.length) return <TaskState title="No matching tasks today"
      message="Try another title or clear your search." action="Clear search" onPress={() => setSearch('')} />;
    return <TaskState title={summary.total ? 'No tasks due today' : 'No tasks yet'}
      message={summary.total ? undefined : 'Create your first task to get started.'}
      action="Create Task" onPress={() => router.push('/task-form')} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.header, { paddingTop: top + 12, paddingHorizontal }]}>
        <Greeting />
        <View style={styles.search}>
          <TaskIcon name="search" color={themes.light.muted} size={18} />
          <TextInput accessibilityLabel="Search today’s tasks by title" value={search}
            placeholder="Search today’s tasks..." placeholderTextColor={themes.light.muted}
            autoCorrect={false} returnKeyType="search" style={styles.input}
            onChangeText={text => {
              setSearch(text);
              if (!search && text) showResults();
            }} onSubmitEditing={showResults} />
          {!!search && <Pressable accessibilityRole="button" accessibilityLabel="Clear today’s search" style={styles.action} onPress={() => setSearch('')}>
            <Text style={[styles.link, { color: themes.light.muted }]}>Clear</Text>
          </Pressable>}
        </View>
      </View>
      {!target && (writer.busy || writer.error) && <View style={{ paddingTop: 10, paddingHorizontal }}>
        {writer.busy && <ActivityIndicator accessibilityLabel="Updating task" color={colors.text} />}
        <TaskErrorText message={writer.error} />
      </View>}
      <FlatList ref={list} data={matches} keyExtractor={task => task.id}
        automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal, paddingBottom: 20, gap: 10 }}
        ListHeaderComponent={<>
          <View style={styles.overview} onLayout={event => { todayOffset.current = event.nativeEvent.layout.height; }}>
            <Shortcuts padding={paddingHorizontal} />
            {summary && <HomeOverview summary={summary} busy={writer.busy} open={open} changeStatus={changeStatus} />}
          </View>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Today’s Tasks</Text>
            <Pressable accessibilityRole="button" style={styles.action} onPress={() => {
              Keyboard.dismiss();
              router.navigate({ pathname: '/(tabs)/tasks', params: { homeFilter: 'all' } });
            }}>
              <Text style={[styles.link, { color: dark ? colors.yellow : colors.muted }]}>View All →</Text>
            </Pressable>
          </View>
        </>}
        ListEmptyComponent={emptyState()}
        renderItem={({ item }) => <TaskCard task={item} busy={writer.busy} onOpen={() => open(item.id)}
          onToggle={() => changeStatus(item.id, item.status === 'done' ? 'todo' : 'done')}
          onActions={() => { Keyboard.dismiss(); writer.clearError(); setTargetId(item.id); }} />} />
      {target && <BottomSheet title="Change status" busy={writer.busy} onClose={close}>
        <View style={{ gap: 14 }}>
          <Text style={[styles.title, { color: colors.text }]}>{target.title}</Text>
          <StepProgressTracker status={target.status} busy={writer.busy}
            onChange={status => changeStatus(target.id, status)} />
          {writer.busy && <ActivityIndicator color={colors.text} />}
          <TaskErrorText message={writer.error} />
        </View>
      </BottomSheet>}
    </View>
  );
}

function Greeting() {
  const router = useRouter();
  const profile = useProfile();
  const name = profile.data?.name.trim() || '';
  const url = profile.data?.avatar_url?.trim();
  const [failedUrl, setFailedUrl] = useState<string>();
  const initials = name.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  return <View style={styles.row}>
    <View style={{ flex: 1 }}>
      <Text style={styles.eyebrow}>Good day</Text>
      <Text numberOfLines={1} accessibilityRole="header" style={styles.greeting}>
        {name ? `Hello, ${name.split(/\s+/)[0]}!` : 'Hello!'}
      </Text>
      {profile.status === 'error' && <Pressable accessibilityRole="button" onPress={profile.retry} style={styles.action}>
        <Text style={[styles.link, { color: ink }]}>Profile unavailable · Retry</Text>
      </Pressable>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Open profile" style={styles.avatar}
      onPress={() => { Keyboard.dismiss(); router.navigate('/(tabs)/profile'); }}>
      {url && url !== failedUrl
        ? <Image source={{ uri: url }} onError={() => setFailedUrl(url)} style={StyleSheet.absoluteFill} />
        : profile.status === 'loading' ? <ActivityIndicator color={ink} />
        : initials ? <Text style={[styles.title, { color: ink }]}>{initials}</Text>
        : <TaskIcon name="profile" size={22} color={ink} />}
    </Pressable>
  </View>;
}

function Shortcuts({ padding }: { padding: number }) {
  const router = useRouter();
  const categories = useCategories();
  const { width } = useWindowDimensions();
  const { colors, dark } = useTheme();
  const contentWidth = Platform.OS === 'web' ? Math.min(webContentWidth, width) : width;
  const tileWidth = Math.max(66, (contentWidth - 2 * padding - 24) / 4);
  return <View style={{ gap: 4 }}>
    <View style={styles.row}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Categories</Text>
      <Pressable accessibilityRole="button" style={styles.action}
        onPress={() => { Keyboard.dismiss(); router.push('/categories'); }}>
        <Text style={[styles.link, { color: dark ? colors.yellow : colors.muted }]}>Manage Categories</Text>
      </Pressable>
    </View>
    {categories.status === 'error' ? <View style={styles.row}>
      <TaskErrorText message="Couldn’t load categories" />
      <PillButton compact label="Retry" onPress={categories.retry} />
    </View> : !categories.data ? <ActivityIndicator accessibilityLabel="Loading categories" color={colors.text} />
      : !categories.data.length ? <Text style={{ color: colors.muted, fontFamily: fonts.body }}>No categories yet.</Text>
      : <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
        {categories.data.map(category => <View key={category.id} style={{ width: tileWidth }}>
          <CategoryTile category={category} onPress={() => {
            Keyboard.dismiss();
            router.navigate({ pathname: '/(tabs)/tasks', params: { homeFilter: category.id } });
          }} />
        </View>)}
      </ScrollView>}
  </View>;
}

const { yellow, ink } = themes.light;
const styles = StyleSheet.create({
  header: { gap: 14, backgroundColor: yellow, paddingBottom: 18, borderBottomWidth: 2, borderColor: ink,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  eyebrow: { fontFamily: fonts.label, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: ink, opacity: 0.76 },
  greeting: { fontFamily: fonts.heading, fontSize: 22, color: ink, letterSpacing: -0.5 },
  avatar: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: ink, backgroundColor: 'white',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  search: { backgroundColor: 'white', borderRadius: 26, borderWidth: 2, borderColor: ink, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 14, minHeight: 42, color: ink },
  link: { fontFamily: fonts.title, fontSize: 12 },
  action: { minHeight: 44, justifyContent: 'center' },
  title: { fontFamily: fonts.heading, fontSize: 16, flexShrink: 1 },
  overview: { paddingTop: 8, gap: 14, paddingBottom: 10 },
});
