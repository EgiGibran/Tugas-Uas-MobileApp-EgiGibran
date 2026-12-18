import type { SupabaseClient } from '@supabase/supabase-js';

export const CATEGORY_COLORS = [
  '#FFC20E', '#FF9F43', '#2FA36B', '#54A0FF', '#FF6B6B', '#A55EEA', '#26DE81', '#45AAF2',
] as const;
export const CATEGORY_ICONS = [
  'briefcase', 'heart', 'book', 'bag', 'dumbbell', 'sparkles', 'code', 'wallet', 'plane', 'coffee',
] as const;

export type CategoryIconId = typeof CATEGORY_ICONS[number];
export type CategoryFields = { name: string; color: string; icon: CategoryIconId };
export type Category = CategoryFields & { id: string; taskCount: number };
type CategoryRow = CategoryFields & { id: string; tasks: { count: number }[] };

export class CategoryError extends Error {
  kind: 'name' | 'option' | 'linked' | 'unavailable' | 'timeout';

  constructor(kind: CategoryError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

export function categoryFields(input: CategoryFields): CategoryFields {
  const name = input.name.trim();
  if (!name) throw new CategoryError('name', 'Category name is required.');
  if (!CATEGORY_COLORS.some(color => color === input.color)) {
    throw new CategoryError('option', 'Choose one of the available colors.');
  }
  if (!CATEGORY_ICONS.includes(input.icon)) {
    throw new CategoryError('option', 'Choose one of the available icons.');
  }
  return { name, color: input.color, icon: input.icon };
}

export async function listCategories(client: SupabaseClient, userId: string, signal: AbortSignal) {
  const categories: Category[] = [];
  const ids = new Set<string>();
  let expected: number | undefined;
  // Count through the owned category relationship without downloading task records.
  do {
    const { data, count, error } = await client.from('categories')
      .select('id,name,color,icon,tasks(count)', { count: 'exact' })
      .eq('user_id', userId).eq('tasks.user_id', userId)
      .order('created_at').order('id')
      .range(categories.length, categories.length + 999)
      .abortSignal(signal).returns<CategoryRow[]>();
    if (error) throw error;
    if (signal.aborted) throw new Error('Canceled');
    if (count === null || !Number.isInteger(count) || (expected !== undefined && expected !== count)) {
      throw new Error('Category count unavailable or changed');
    }
    expected = count;
    for (const { tasks, ...row } of data) {
      const taskCount = tasks?.[0]?.count;
      if (!Number.isInteger(taskCount) || taskCount < 0 || ids.has(row.id)) {
        throw new Error('Incomplete category data');
      }
      ids.add(row.id);
      categories.push({ ...row, taskCount });
    }
    if (categories.length === count) return categories;
    if (!data.length || categories.length > count) throw new Error('Incomplete category list');
  } while (!signal.aborted);
  throw new Error('Canceled');
}

export type CategoryChange =
  | { action: 'create'; fields: CategoryFields }
  | { action: 'edit'; id: string; fields: CategoryFields }
  | { action: 'delete'; id: string };

const linkedMessage = 'Move or delete the tasks in this category before deleting it.';

export function categoryDeletion(category: Category, confirm: (change: CategoryChange) => void) {
  if (category.taskCount > 0) {
    return { title: 'Category in use', message: linkedMessage, onConfirm: undefined };
  }
  return {
    title: 'Delete category?',
    message: `Delete “${category.name}”? This cannot be undone.`,
    onConfirm: () => confirm({ action: 'delete', id: category.id }),
  };
}

export async function writeCategory(
  client: SupabaseClient, userId: string, change: CategoryChange, signal: AbortSignal,
) {
  const table = client.from('categories');
  const request = change.action === 'create'
    ? table.insert({ user_id: userId, ...categoryFields(change.fields) })
    : (change.action === 'edit' ? table.update(categoryFields(change.fields)) : table.delete())
        .eq('user_id', userId).eq('id', change.id);

  // Require a returned row so a stale ID or RLS-filtered write cannot look successful.
  const { data, error } = await request.select('id').abortSignal(signal).maybeSingle();
  if (error) {
    if (change.action === 'delete' && error.code === '23503') {
      throw new CategoryError('linked', linkedMessage);
    }
    throw error;
  }
  if (!data) throw new CategoryError('unavailable', 'This category is no longer available.');
}

// One writer per mounted account. An obsolete result must never close a new sheet.
export function createCategoryWriter(
  write: (change: CategoryChange, signal: AbortSignal) => Promise<void>,
  finish: (error: CategoryError | null) => void,
) {
  let pending: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    const active = pending;
    pending = null;
    active?.abort();
  }

  function submit(change: CategoryChange) {
    if (pending) return false;
    const request = new AbortController();
    pending = request;
    timer = setTimeout(() => {
      if (pending !== request) return;
      cancel();
      finish(new CategoryError('timeout', 'Request timed out. Check the list before trying again.'));
    }, 12_000);

    function settle(error: CategoryError | null) {
      if (pending !== request) return;
      clearTimeout(timer);
      pending = null;
      finish(error);
    }

    void write(change, request.signal).then(() => settle(null), error => {
      settle(error instanceof CategoryError ? error : new CategoryError('unavailable',
        `Couldn’t ${change.action === 'delete' ? 'delete' : 'save'} the category. Check your connection and try again.`));
    });
    return true;
  }
  return { submit, cancel };
}
