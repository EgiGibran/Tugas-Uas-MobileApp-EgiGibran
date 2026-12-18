import type { SupabaseClient } from '@supabase/supabase-js';
import type { HistoryEntry, TaskPriority, TaskStatus } from '../types';
import type { Category } from './categories';

export const statuses = ['todo', 'in_progress', 'done'] as const;
export const priorities = ['high', 'medium', 'low'] as const;
export const statusLabels = { todo: 'Todo', in_progress: 'In Progress', done: 'Done' };
export const priorityLabels = { high: 'High', medium: 'Medium', low: 'Low' };

export type TaskFields = {
  title: string; description: string; categoryId: string;
  priority: TaskPriority; status: TaskStatus;
};
export type Task = TaskFields & {
  id: string; deadline: string; createdAt: string; updatedAt: string; completedAt: string | null;
  category: Omit<Category, 'taskCount'>; history: HistoryEntry[];
};
type TaskRow = Pick<Task, 'id' | 'title' | 'description' | 'priority' | 'status' | 'category' | 'history'> & {
  category_id: string; due_date: string; created_at: string; updated_at: string; completed_at: string | null;
};
const selection = 'id,title,description,priority,status,category_id,due_date,history,created_at,updated_at,completed_at,category:categories!tasks_owned_category(id,name,color,icon)';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function mapTask(row: TaskRow): Task {
  if (!row.category || row.category.id !== row.category_id) throw new Error('Missing category');
  return {
    id: row.id, title: row.title, description: row.description, status: row.status, priority: row.priority,
    categoryId: row.category_id, category: row.category, deadline: row.due_date,
    history: row.history, createdAt: row.created_at, updatedAt: row.updated_at, completedAt: row.completed_at,
  };
}

export async function listTasks(client: SupabaseClient, owner: string, signal: AbortSignal) {
  const tasks: Task[] = [];
  const ids = new Set<string>();
  let expected: number | undefined;
  do {
    const { data, error, count } = await client.from('tasks').select(selection, { count: 'exact' })
      .eq('user_id', owner).order('due_date').order('id').range(tasks.length, tasks.length + 999)
      .abortSignal(signal).returns<TaskRow[]>();
    if (error) throw error;
    // Never publish partial totals when a page is truncated or changes during pagination.
    if (count === null || !Number.isInteger(count) || (expected !== undefined && expected !== count)) {
      throw new Error('Task count unavailable or changed');
    }
    expected = count;
    for (const row of data) {
      if (ids.has(row.id)) throw new Error('Overlapping task pages');
      ids.add(row.id);
      tasks.push(mapTask(row));
    }
    if (tasks.length === count) return tasks;
    if (!data.length || tasks.length > count) throw new Error('Incomplete task list');
  } while (!signal.aborted);
  throw new Error('Request canceled');
}

export async function getTask(client: SupabaseClient, owner: string, id: string, signal: AbortSignal) {
  if (!uuid.test(id)) return null;
  const { data, error } = await client.from('tasks').select(selection)
    .eq('user_id', owner).eq('id', id).abortSignal(signal).maybeSingle<TaskRow>();
  if (error) throw error;
  return data ? mapTask(data) : null;
}

export type TaskFilters = {
  search: string; status: TaskStatus | 'all'; priority: TaskPriority | 'all';
  categoryId: string; ascending: boolean;
};
export const initialFilters: TaskFilters = {
  search: '', status: 'all', priority: 'all', categoryId: '', ascending: true,
};

export function filterTasks(tasks: Task[], filters: TaskFilters) {
  const q = filters.search.trim().toLowerCase();
  return tasks.filter(task =>
    (!q || task.title.toLowerCase().includes(q)) &&
    (filters.status === 'all' || task.status === filters.status) &&
    (filters.priority === 'all' || task.priority === filters.priority) &&
    (!filters.categoryId || filters.categoryId === task.categoryId)
  ).sort((a, b) => (Date.parse(a.deadline) - Date.parse(b.deadline)) * (filters.ascending ? 1 : -1));
}

export function historyText(entry: HistoryEntry) {
  const detail = entry.detail?.replace(/\b(todo|in_progress|done)\b/g, value => statusLabels[value as TaskStatus])
    .replace(' -> ', ' → ');
  const action = { created: 'Task created', edited: 'Task edited', status_changed: 'Status changed' }[entry.action];
  return detail ? action + ' · ' + detail : action;
}

export class TaskError extends Error {}
const unavailable = 'This task is no longer available.';
const invalidCategory = 'Choose an available category. It may have been removed.';

type SaveFields = TaskFields & { deadline: Date | null };
export type TaskChange =
  | { action: 'create'; fields: SaveFields; categories: Category[] }
  | { action: 'edit'; id: string; fields: SaveFields; categories: Category[] }
  | { action: 'status'; id: string; status: TaskStatus }
  | { action: 'delete'; id: string };

export function taskFeedback(change: TaskChange) {
  switch (change.action) {
    case 'create': return 'Task created';
    case 'edit': return 'Task updated';
    case 'delete': return 'Task deleted';
    case 'status': return change.status === 'done' ? 'Task completed' : 'Moved to ' + statusLabels[change.status];
  }
}

function checkedStatus(status: TaskStatus) {
  if (!statuses.includes(status)) throw new TaskError('Choose a valid status.');
  return status;
}

export function taskPayload(fields: SaveFields, categories: Category[]) {
  const title = fields.title.trim();
  if (!title) throw new TaskError('Please enter a task title.');
  if (!categories.some(c => c.id === fields.categoryId)) throw new TaskError(invalidCategory);
  if (!priorities.includes(fields.priority)) throw new TaskError('Choose a valid priority.');
  if (!fields.deadline || !Number.isFinite(fields.deadline.getTime())) {
    throw new TaskError('Choose a valid deadline date and time.');
  }
  return {
    title, description: fields.description.trim(), category_id: fields.categoryId,
    priority: fields.priority, status: checkedStatus(fields.status), due_date: fields.deadline.toISOString(),
  };
}

export async function writeTask(client: SupabaseClient, owner: string, change: TaskChange, signal: AbortSignal) {
  const table = client.from('tasks');
  if (change.action !== 'create' && !uuid.test(change.id)) throw new TaskError(unavailable);
  const query = change.action === 'create'
    ? table.insert({ user_id: owner, ...taskPayload(change.fields, change.categories) })
    : (change.action === 'delete' ? table.delete()
      : change.action === 'status' ? table.update({ status: checkedStatus(change.status) })
      : table.update(taskPayload(change.fields, change.categories)))
        .eq('user_id', owner).eq('id', change.id);
  const { data, error } = await query.select('id').abortSignal(signal).maybeSingle<{ id: string }>();
  if (error?.code === '23503') throw new TaskError(invalidCategory);
  if (error) throw error;
  if (!data) throw new TaskError(unavailable);
  return data.id;
}

export function taskDeletion(task: Task, submit: (change: TaskChange) => void) {
  return {
    title: 'Delete this task?',
    message: `“${task.title}” will be permanently removed from your list.`,
    onConfirm: () => submit({ action: 'delete', id: task.id }),
  };
}

// Never replay a successful write if reloading its server-generated history fails.
export function createTaskWriter(
  client: SupabaseClient, owner: string,
  finish: (error: string | null, id?: string, saved?: Task | null) => void,
) {
  let active: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    clearTimeout(timer);
    const request = active;
    active = null;
    request?.abort();
  }

  function submit(change: TaskChange) {
    if (active) return false;
    const request = new AbortController();
    active = request;
    let committedId: string | undefined;
    timer = setTimeout(() => {
      if (request !== active) return;
      cancel();
      if (committedId) finish(null, committedId);
      else finish('Request timed out. Check your tasks before retrying.');
    }, 12_000);

    void writeTask(client, owner, change, request.signal).then(async id => {
      if (request !== active) return;
      committedId = id;
      // A read failure after commit invalidates the views for a fresh query.
      // Only the write itself can fail the form submission.
      const saved = change.action === 'delete' ? null
        : await getTask(client, owner, id, request.signal).catch(() => undefined);
      if (request !== active) return;
      clearTimeout(timer);
      active = null;
      finish(null, id, saved);
    }, error => {
      if (request !== active) return;
      clearTimeout(timer);
      active = null;
      finish(error instanceof TaskError ? error.message : 'Couldn’t update your tasks. Check your connection and try again.');
    });
    return true;
  }
  return { submit, cancel };
}
