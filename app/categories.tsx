import { useLayoutEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Mascot } from '@/components/Brand';
import { CategoryForm } from '@/components/CategoryForm';
import { CategoryIcon } from '@/components/CategoryIcon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PillButton } from '@/components/PillButton';
import { useFeedback } from '@/components/Feedback';
import { Entrance } from '@/components/Motion';
import { Skeleton } from '@/components/Skeleton';
import { fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useCategories } from '@/hooks/useCategories';
import { categoryDeletion, createCategoryWriter, writeCategory,
  type Category, type CategoryChange, type CategoryError } from '@/lib/categories';
import { supabase } from '@/lib/supabase';

type Overlay = { type: 'form'; category?: Category } | { type: 'delete'; category: Category };

export default function Categories() {
  const { session, status } = useAuth();
  const userId = session?.user.id;
  // Tear down open forms, confirmation targets and requests on account changes.
  if (status !== 'ready' || !userId) return null;
  return <AccountCategories key={userId} userId={userId} />;
}

function AccountCategories({ userId }: { userId: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const query = useCategories();
  const show = useFeedback();
  const { refetch } = query;
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CategoryError | null>(null);

  const [writer] = useState(() => createCategoryWriter(
    async (change, signal) => {
      if (!supabase) throw new Error('Supabase unavailable');
      await writeCategory(supabase, userId, change, signal);
      if (!signal.aborted) show({ create: 'Category created', edit: 'Category updated', delete: 'Category deleted' }[change.action]);
    },
    failure => {
      setBusy(false);
      setError(failure);
      if (!failure) setOverlay(null);
      if (!failure || failure.kind === 'linked' || failure.kind === 'timeout') refetch();
    },
  ));
  useLayoutEffect(() => writer.cancel, [writer]);

  function submit(change: CategoryChange) {
    if (!writer.submit(change)) return;
    setError(null);
    setBusy(true);
  }

  function close() {
    if (busy) return;
    setOverlay(null);
    setError(null);
  }

  const deletion = overlay?.type === 'delete' ? categoryDeletion(overlay.category, submit) : null;
  const add = () => setOverlay({ type: 'form' });
  const paddingHorizontal = 20 + Math.max(left, right);

  return (
    <View style={[styles.screen, { paddingTop: top + 16, backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingHorizontal }]}>
        <Pressable accessibilityLabel="Go back" accessibilityRole="button"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/home')}
          style={[styles.back, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Path d="M15 18l-6-6 6-6" stroke={colors.text} strokeWidth={2.4}
              strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Categories</Text>
        <PillButton compact label="+ Add" variant="yellow" onPress={add} />
      </View>

      {query.status === 'success' && query.data.length > 0 ? (
        <FlatList data={query.data} keyExtractor={item => item.id}
          contentContainerStyle={{ paddingHorizontal, paddingBottom: bottom + 24, gap: 10 }}
          renderItem={({ item }) => <CategoryCard category={item}
            edit={() => setOverlay({ type: 'form', category: item })}
            remove={() => setOverlay({ type: 'delete', category: item })} />} />
      ) : (
        <ScrollView contentContainerStyle={[styles.state, { paddingHorizontal, paddingBottom: bottom + 32 }]}>
          {query.status === 'loading' || query.status === 'idle' ? (
            <Skeleton label="Loading categories" />
          ) : (
            <>
              <Mascot size={118} pose="thinking" />
              <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
                {query.status === 'error' ? 'Couldn’t load categories' : 'No categories'}
              </Text>
              <Text style={[styles.message, { color: colors.muted }]}>
                {query.status === 'error' ? query.error : 'Create categories to group your tasks by life area.'}
              </Text>
              {query.status === 'error'
                ? <PillButton compact label="Try Again" onPress={query.retry} />
                : <PillButton compact variant="yellow" label="Add Category" onPress={add} />}
            </>
          )}
        </ScrollView>
      )}

      {overlay?.type === 'form' && <CategoryForm category={overlay.category}
        onClose={close} onSave={submit} busy={busy} error={error} clearError={() => setError(null)} />}
      {deletion && <ConfirmDialog busy={busy} onCancel={close}
        title={error?.kind === 'linked' ? 'Category in use' : deletion.title}
        message={error?.kind === 'linked' ? error.message : deletion.message}
        error={error?.kind !== 'linked' ? error?.message : undefined}
        onConfirm={error?.kind === 'linked' ? undefined : deletion.onConfirm} />}
    </View>
  );
}

function CategoryCard({ category, edit, remove }: { category: Category; edit: () => void; remove: () => void }) {
  const { colors } = useTheme();
  const { name, color, icon, taskCount } = category;
  return (
    <Entrance style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <View style={[styles.icon, { backgroundColor: color + '30', borderColor: color + '55' }]}>
        <CategoryIcon icon={icon} color={colors.text} />
      </View>
      <View style={styles.info}>
        <View style={styles.nameRow}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
        </View>
        <Text style={{ fontFamily: fonts.body, color: colors.muted, fontSize: 12 }}>
          {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${name}`} onPress={edit} style={styles.action}>
        <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={colors.text}
          strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
        </Svg>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${name}`} onPress={remove} style={styles.action}>
        <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={colors.errorText}
          strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
        </Svg>
      </Pressable>
    </Entrance>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingBottom: 14 },
  back: { width: 44, height: 44, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  heading: { fontFamily: fonts.heading, fontSize: 18, textAlign: 'center', flexShrink: 1 },
  state: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  message: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, textAlign: 'center', maxWidth: 250, marginBottom: 8 },
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 20,
    paddingVertical: 14, paddingLeft: 14, paddingRight: 6 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  info: { flex: 1, marginLeft: 12, gap: 3 },
  nameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, borderColor: '#11111150', borderWidth: 1 },
  name: { fontFamily: fonts.heading, fontSize: 15, flexShrink: 1 },
  action: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
});
