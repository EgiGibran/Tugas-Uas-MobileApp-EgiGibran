import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { motion, themes } from '../constants/theme.ts';
import { createAccountRequest } from './accountRequest.ts';
import { categoryDeletion, listCategories } from './categories.ts';
import { groupTasksByDay } from './calendar.ts';
import { calculateHome } from './home.ts';
import { isOverdue, localParts } from './date.ts';
import { notifyTaskChange, onTaskChange } from './taskChanges.ts';
import { createTaskWriter, filterTasks, initialFilters, listTasks, taskFeedback } from './tasks.ts';

const signal = () => new AbortController().signal;
const owner = randomUUID();
const category = { id: randomUUID(), name: 'Long category '.repeat(12), icon: 'book', color: '#FFC20E' };
function localClient(fetch) {
  return createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(new URL(url), init) },
  });
}
function page(rows, count = rows.length) {
  return Response.json(rows, { headers: { 'content-range': (rows.length ? '0-' + (rows.length - 1) : '*') + '/' + count } });
}

test('missing and partial category data never imply zero linked tasks', async () => {
  const row = { ...category, tasks: [{ count: 1 }] };
  for (const respond of [
    () => Response.json([]), () => page([{ ...category, tasks: [] }]),
    () => page([{ ...category, tasks: [{ count: null }] }]), () => page([row], 2),
    url => url.searchParams.get('offset') === '0' ? page([row], 2) : page([], 2),
    url => url.searchParams.get('offset') === '0' ? page([row], 2) : page([row], 3),
  ]) {
    await assert.rejects(listCategories(localClient(respond), owner, signal()), /category/i);
  }
});

test('category retry publishes real counts after a failed read, with deletion still blocked', async t => {
  let online = false;
  const client = localClient(() => online ? page([{ ...category, tasks: [{ count: 2 }] }])
    : Response.json({ message: 'private' }, { status: 403 }));
  let result;
  const request = createAccountRequest((_, state) => { result = state; });
  t.after(request.cancel);
  const retry = () => request.start(owner, (account, abort) => listCategories(client, account, abort));
  retry();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.status, 'error');
  assert.equal(result.data, null);
  online = true;
  retry();
  assert.equal(result.status, 'loading');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.data[0].taskCount, 2);
  assert.equal(categoryDeletion(result.data[0], assert.fail).onConfirm, undefined);
});

test('one confirmed write refreshes Home, filters, Calendar, category counts and saved detail together', async t => {
  const id = randomUUID();
  const now = new Date(2028, 1, 29, 14);
  const day = localParts(now).date;
  const tomorrow = new Date(2028, 2, 1, 10);
  const fields = { title: 'Long title '.repeat(30).trim(), description: '', deadline: new Date(2028, 1, 29, 12),
    priority: 'high', status: 'todo', categoryId: category.id };
  const categories = [{ ...category, taskCount: 0 }];
  let row;
  const client = localClient((url, init) => {
    const body = init.body && JSON.parse(init.body);
    if (init.method === 'POST') assert.equal(body.user_id, owner);
    else assert.equal(url.searchParams.get('user_id'), 'eq.' + owner);
    if (url.pathname.endsWith('/categories')) return page([{ ...category, tasks: [{ count: row ? 1 : 0 }] }]);
    if (init.method === 'GET') return page(row ? [row] : []);
    if (init.method !== 'POST') assert.equal(url.searchParams.get('id'), 'eq.' + id);
    const history = row?.history ?? [];
    row = init.method === 'DELETE' ? null : { ...row, ...body, id, category,
      history: [...history, { id: randomUUID(), timestamp: now.toISOString(),
        action: init.method === 'POST' ? 'created' : body.title ? 'edited' : 'status_changed' }] };
    return Response.json([{ id }]);
  });
  const reload = () => listTasks(client, owner, signal());
  let home, list, calendar, counts, detail, pending;
  t.after(onTaskChange(owner, () => { home = reload().then(tasks => calculateHome(tasks, now)); }));
  t.after(onTaskChange(owner, () => { list = reload().then(tasks => filterTasks(tasks, { ...initialFilters, categoryId: category.id })); }));
  t.after(onTaskChange(owner, () => { calendar = reload().then(groupTasksByDay); }));
  t.after(onTaskChange(owner, () => { counts = listCategories(client, owner, signal()); }));
  t.after(onTaskChange(owner, saved => { detail = saved; }, id));
  t.after(onTaskChange(randomUUID(), assert.fail));
  const writer = createTaskWriter(client, owner, (error, savedId, saved) => {
    if (error) return pending.reject(new Error(error));
    notifyTaskChange(owner, savedId, saved);
    pending.resolve(Promise.all([home, list, calendar, counts]));
  });
  t.after(writer.cancel);
  function submit(change) {
    pending = Promise.withResolvers();
    assert.ok(writer.submit(change));
    assert.equal(writer.submit(change), false);
    return pending.promise;
  }
  const created = await submit({ action: 'create', fields, categories });
  assert.equal(created[0].overdue, 1);
  assert.equal(created[1][0].title, fields.title);
  assert.equal(created[2].get(day)[0].id, id);
  assert.equal(created[3][0].taskCount, 1);
  assert.equal(categoryDeletion(created[3][0], assert.fail).onConfirm, undefined);
  const completed = await submit({ action: 'status', id, status: 'done' });
  assert.equal(completed[0].progress, 100);
  assert.equal(completed[0].overdue, 0);
  assert.equal(completed[0].dueSoon, 0);
  assert.equal(completed[2].get(day)[0].status, 'done');
  assert.equal(detail.history.at(-1).action, 'status_changed');
  assert.equal(isOverdue(detail.status, Date.parse(detail.deadline), +now), false);
  const moved = await submit({ action: 'edit', id, fields: { ...fields, deadline: tomorrow }, categories });
  assert.equal(moved[0].today.length, 0);
  assert.equal(moved[1][0].id, id);
  assert.ok(!moved[2].has(day));
  assert.equal(moved[2].get(localParts(tomorrow).date)[0].id, id);
  assert.equal(detail.id, id);
  const removed = await submit({ action: 'delete', id });
  assert.equal(removed[0].total, 0);
  assert.equal(removed[1].length, 0);
  assert.equal(removed[2].size, 0);
  assert.equal(removed[3][0].taskCount, 0);
  assert.equal(detail, null);
});

test('success feedback distinguishes every action and never repeats a private task title', () => {
  const changes = ['create', 'edit', 'delete'].map(action => ({ action, fields: { title: 'private' } }));
  for (const status of ['todo', 'in_progress', 'done']) changes.push({ action: 'status', status });
  assert.deepEqual(changes.map(taskFeedback), [
    'Task created', 'Task updated', 'Task deleted', 'Moved to Todo', 'Moved to In Progress', 'Task completed',
  ]);
});

function rgb(hex) {
  return hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
}
function luminance(channels) {
  const [r, g, b] = channels.map(n => n / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
test('motion timings and normal text colors retain readable contrast on both themes and tinted pills', () => {
  assert.deepEqual([motion.fast, motion.base, motion.slow], [120, 220, 360]);
  for (const c of Object.values(themes)) {
    for (const [foreground, background, tint] of [
      [c.text, c.background], [c.muted, c.surface], [c.muted, c.divider], [c.ink, c.yellow],
      ['#FFFFFF', c.dangerButton], [c.errorText, c.surface, c.danger], [c.successText, c.surface, c.success],
    ]) {
      const a = luminance(rgb(foreground));
      const b = luminance(rgb(background).map((v, i) => tint ? v + (rgb(tint)[i] - v) * 37 / 255 : v));
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(contrast >= 4.5, [foreground, background, contrast].join(' '));
    }
  }
});
