import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createAccountRequest } from './accountRequest.ts';
import { isOverdue } from './date.ts';
import { calculateHome, searchToday } from './home.ts';
import { notifyTaskChange, onTaskChange } from './taskChanges.ts';
import { createTaskWriter, listTasks } from './tasks.ts';

const now = new Date(2028, 5, 10, 12);
const hour = 3_600_000;
const task = (hours, status = 'todo', title = 'Review') => ({
  id: randomUUID(), title, status, deadline: new Date(+now + hours * hour).toISOString(),
});

test('empty account has no deadlines and zero progress', () => {
  assert.deepEqual(calculateHome([], now), {
    total: 0, completed: 0, unfinished: 0, progress: 0, dueSoon: 0, overdue: 0,
    today: [], next: null, refreshAt: +new Date(2028, 5, 11),
  });
});

test('counts span every date and both unfinished statuses, today is chronological across statuses', () => {
  const yesterday = task(-24), tomorrow = task(24, 'in_progress');
  const first = task(-1, 'done'), second = task(1), third = task(2, 'in_progress');
  const tasks = [tomorrow, third, first, yesterday, second, task(48, 'done')];
  const result = calculateHome(Object.freeze(tasks), now);
  assert.equal(result.total, 6);
  assert.equal(result.unfinished, 4);
  assert.equal(result.completed, 2);
  assert.equal(result.progress, 2 / 6 * 100);
  assert.deepEqual(result.today, [first, second, third]);
  assert.equal(result.next, second);
});

test('all completed, even when previously overdue, never produces an alert or next deadline', () => {
  const old = task(-3, 'done');
  const result = calculateHome([old, task(1, 'done'), task(42, 'done')], now);
  assert.equal(result.progress, 100);
  assert.equal(result.unfinished, 0);
  assert.equal(result.overdue, 0);
  assert.equal(result.dueSoon, 0);
  assert.equal(result.next, null);
  assert.equal(isOverdue(old.status, Date.parse(old.deadline), +now), false);
});

test('four hours is inclusive and the next millisecond triggers a fresh calculation', () => {
  const tasks = [task(4, 'in_progress'), task(4 + 1 / hour), task(4, 'done')];
  const result = calculateHome(tasks, now);
  assert.equal(result.dueSoon, 1);
  assert.equal(result.refreshAt, +now + 1);
  assert.equal(calculateHome(tasks, new Date(result.refreshAt)).dueSoon, 2);
});

test('overdue work counts toward Due Soon but never displaces an upcoming deadline', () => {
  const upcoming = task(5, 'in_progress');
  const past = [task(-24 * 30), task(-2, 'in_progress'), task(-1, 'done')];
  assert.equal(calculateHome(past, now).next, null);
  const result = calculateHome([task(28), ...past, task(1, 'done'), upcoming], now);
  assert.equal(result.overdue, 2);
  assert.equal(result.dueSoon, 2);
  assert.equal(result.next, upcoming);
  assert.equal(result.refreshAt, +now + hour);
});

test('due now becomes overdue one millisecond later and next advances', () => {
  const tasks = [task(0), task(1)];
  const result = calculateHome(tasks, now);
  assert.equal(result.next, tasks[0]);
  assert.equal(result.overdue, 0);
  assert.equal(result.refreshAt, +now + 1);
  const later = calculateHome(tasks, new Date(result.refreshAt));
  assert.equal(later.overdue, 1);
  assert.equal(later.next, tasks[1]);
  assert.equal(later.dueSoon, 2);
});

test('local midnight changes Today across the UTC year boundary and the device time zone matters', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Jakarta';
    const before = new Date('2026-12-31T16:59:59.999Z');
    const after = new Date('2026-12-31T17:00:00Z');
    const tasks = [{ ...task(0, 'done'), deadline: before.toISOString() },
      { ...task(0), deadline: after.toISOString() }];
    const result = calculateHome(tasks, before);
    assert.equal(result.refreshAt, +after);
    assert.equal(result.dueSoon, 1);
    assert.deepEqual(result.today, [tasks[0]]);
    assert.deepEqual(calculateHome(tasks, after).today, [tasks[1]]);
    process.env.TZ = 'America/New_York';
    assert.deepEqual(calculateHome(tasks, after).today, tasks);
    const spring = new Date('2026-03-08T00:00:00-05:00');
    assert.equal(calculateHome([], spring).refreshAt, +spring + 23 * hour);
    assert.equal(calculateHome([{ ...task(0), deadline: '2026-03-08T05:00:00-04:00' }], spring).dueSoon, 1);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('search trims and matches only today’s titles without mutating totals, progress or deadline selection', () => {
  const item = task(2, 'done', 'Plan Trip');
  const result = calculateHome([item, { ...task(1), description: 'trip' }, task(24, 'todo', 'Trip')], now);
  const before = structuredClone(result);
  assert.deepEqual(searchToday(result.today, ' TRiP '), [item]);
  assert.deepEqual(searchToday(result.today, 'missing'), []);
  assert.deepEqual(searchToday(result.today, '  '), before.today);
  assert.deepEqual(result, before);
});

test('a persisted status change refreshes the owner’s dashboard from the task list', async t => {
  const owner = randomUUID();
  const category = { id: randomUUID(), name: 'Planning', color: '#FFC20E', icon: 'book' };
  const item = task(-1);
  const row = { ...item, category_id: category.id, category, due_date: item.deadline };
  const methods = [];
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      assert.equal(new URL(url).searchParams.get('user_id'), 'eq.' + owner);
      methods.push(init.method);
      if (init.method === 'PATCH') {
        assert.deepEqual(JSON.parse(init.body), { status: 'done' });
        row.status = 'done';
        return Response.json([{ id: item.id }]);
      }
      return Response.json([row], { headers: { 'content-range': '0-0/1' } });
    } },
  });
  const load = async () => calculateHome(await listTasks(client, owner, new AbortController().signal), now);
  const initial = await load();
  assert.equal(initial.dueSoon, 1);
  assert.equal(initial.progress, 0);
  const refreshed = Promise.withResolvers();
  t.after(onTaskChange(owner, () => refreshed.resolve(load())));
  t.after(onTaskChange(randomUUID(), assert.fail));
  const writer = createTaskWriter(client, owner, (error, id, saved) => {
    if (error) refreshed.reject(new Error(error));
    else notifyTaskChange(owner, id, saved);
  });
  t.after(writer.cancel);
  writer.submit({ action: 'status', id: item.id, status: 'done' });
  const result = await refreshed.promise;
  assert.deepEqual(methods, ['GET', 'PATCH', 'GET', 'GET']);
  assert.equal(result.completed, 1);
  assert.equal(result.progress, 100);
  assert.equal(result.dueSoon, 0);
  assert.equal(result.overdue, 0);
  assert.equal(result.today[0].status, 'done');
});

test('switching accounts clears the dashboard during loading and rejects a stale account refresh', async () => {
  const snapshots = [];
  const query = createAccountRequest((owner, result) => snapshots.push({
    owner, summary: result.data && calculateHome(result.data, now),
  }));
  query.start('A', async () => [task(-1)]);
  await Promise.resolve();
  assert.equal(snapshots.at(-1).summary.overdue, 1);
  const late = Promise.withResolvers();
  let signal;
  query.start('A', (_, s) => { signal = s; return late.promise; });
  query.start('B', async () => [task(1, 'done')]);
  assert.ok(signal.aborted);
  assert.deepEqual(snapshots.at(-1), { owner: 'B', summary: null });
  await Promise.resolve();
  late.resolve([task(-1)]);
  await Promise.resolve();
  assert.equal(snapshots.at(-1).owner, 'B');
  assert.equal(snapshots.at(-1).summary.progress, 100);
});
