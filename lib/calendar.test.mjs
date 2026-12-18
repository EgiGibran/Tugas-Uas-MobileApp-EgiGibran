import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createAccountRequest } from './accountRequest.ts';
import { calendarTaskDeadline, getMonthGrid, groupTasksByDay, shiftMonth } from './calendar.ts';
import { localParts, sameLocalDay } from './date.ts';
import { calculateHome } from './home.ts';
import { notifyTaskChange, onTaskChange } from './taskChanges.ts';
import { createTaskWriter, listTasks } from './tasks.ts';

const key = date => localParts(date).date;
const task = (date, status = 'todo') => ({ id: randomUUID(), deadline: date.toISOString(), status });

test('Monday-first grid aligns every weekday, pads full weeks and stays in the requested month', () => {
  const starts = new Set();
  for (let month = 0; month < 12; month++) {
    const grid = getMonthGrid(2026, month);
    assert.equal(grid.length % 7, 0);
    assert.ok(grid.indexOf(grid.find(Boolean)) < 7);
    assert.ok(grid.slice(-7).some(Boolean));
    grid.forEach((date, column) => {
      if (!date) return;
      assert.equal(date.getMonth(), month);
      assert.equal(date.getFullYear(), 2026);
      assert.equal(date.getDay(), (column + 1) % 7);
      if (date.getDate() === 1) starts.add(column);
    });
  }
  assert.equal(starts.size, 7);
  assert.equal(getMonthGrid(2026, 1).findIndex(Boolean), 6); // Sunday
  assert.equal(getMonthGrid(2026, 5).findIndex(Boolean), 0); // Monday
});

test('28, 29, 30 and 31 day months include each date exactly once, including leap-century rules', () => {
  for (const [year, month, days] of [[2027, 1, 28], [2028, 1, 29], [2000, 1, 29],
    [2100, 1, 28], [2026, 3, 30], [2026, 11, 31]]) {
    const grid = getMonthGrid(year, month);
    assert.deepEqual(grid.filter(Boolean).map(date => date.getDate()),
      Array.from({ length: days }, (_, i) => i + 1));
  }
  assert.equal(getMonthGrid(2027, 1).length, 28);
  assert.equal(getMonthGrid(2026, 7).length, 42);
});

test('December and January navigation crosses years both ways without mutating the selection', () => {
  const december = new Date(2026, 11, 31);
  const january = shiftMonth(december, 1);
  assert.equal(key(january), '2027-01-31');
  assert.ok(sameLocalDay(shiftMonth(january, -1), december));
  assert.equal(key(december), '2026-12-31');
});

test('the 29th through 31st clamp to February in both directions and remain selectable', () => {
  for (const [year, last] of [[2027, 28], [2028, 29]]) {
    for (const day of [29, 30, 31]) {
      for (const direction of [-1, 1]) {
        const selected = shiftMonth(new Date(year, 1 - direction, day), direction);
        assert.equal(selected.getMonth(), 1);
        assert.equal(selected.getDate(), last);
        assert.equal(getMonthGrid(year, 1).filter(d => d && sameLocalDay(d, selected)).length, 1);
        assert.equal(shiftMonth(selected, 1).getMonth(), 2);
      }
    }
  }
  assert.equal(key(shiftMonth(new Date(2027, 4, 31), -1)), '2027-04-30');
  assert.equal(key(shiftMonth(new Date(2027, 0, 17), 1)), '2027-02-17');
});

test('only the selected date appears, sorted by instant, with all statuses and no source mutation', () => {
  const first = task(new Date(2028, 1, 29, 0), 'done');
  const second = task(new Date(2028, 1, 29, 11), 'in_progress');
  const last = task(new Date(2028, 1, 29, 23, 59, 59, 999));
  const tomorrow = task(new Date(2028, 2, 1, 0));
  const tasks = Object.freeze([last, tomorrow, second, first]);
  const groups = groupTasksByDay(tasks);
  assert.deepEqual(groups.get('2028-02-29'), [first, second, last]);
  assert.deepEqual(groups.get('2028-03-01'), [tomorrow]);
  assert.equal(groups.has('2028-02-28'), false);
  assert.equal(groupTasksByDay([]).size, 0);
});

test('indicators, selected tasks and Home agree across local midnight and a time zone change', () => {
  const previous = process.env.TZ;
  try {
    const before = new Date('2026-12-31T16:59:59.999Z');
    const midnight = new Date('2026-12-31T17:00:00Z');
    const tasks = [task(midnight, 'done'), task(before)];
    process.env.TZ = 'Asia/Jakarta';
    const jakarta = groupTasksByDay(tasks);
    assert.deepEqual(jakarta.get('2026-12-31'), [tasks[1]]);
    assert.deepEqual(jakarta.get('2027-01-01'), [tasks[0]]);
    assert.deepEqual(jakarta.get(key(midnight)), calculateHome(tasks, midnight).today);
    process.env.TZ = 'America/New_York';
    const ny = groupTasksByDay(tasks);
    assert.equal(ny.has('2027-01-01'), false);
    assert.deepEqual(ny.get('2026-12-31'), calculateHome(tasks, midnight).today);
    const late = task(new Date('2026-11-01T01:15:00-05:00'));
    const early = task(new Date('2026-11-01T01:45:00-04:00'));
    assert.deepEqual(groupTasksByDay([late, early]).get('2026-11-01'), [early, late]);
    assert.equal(getMonthGrid(2026, 2).filter(Boolean).length, 31);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('Schedule Task keeps the selected local date even late at night and ignores invalid parameters', () => {
  const now = new Date(2026, 11, 31, 23, 15);
  assert.deepEqual(localParts(calendarTaskDeadline('2026-12-31', now)), { date: '2026-12-31', time: '23:59' });
  assert.equal(key(calendarTaskDeadline('2028-02-29', now)), '2028-02-29');
  assert.equal(calendarTaskDeadline('2027-02-29', now), undefined);
  assert.equal(calendarTaskDeadline('invalid', now), undefined);
});

test('owned task changes refresh dots and cards together after create, status, reschedule and delete', async t => {
  const owner = randomUUID(), id = randomUUID();
  const category = { id: randomUUID(), name: 'Reading', icon: 'book', color: '#FFC20E' };
  const categories = [{ ...category, taskCount: 0 }];
  const fields = { title: 'Read', description: '', categoryId: category.id, priority: 'low',
    status: 'todo', deadline: new Date(2026, 11, 31, 18) };
  let row;
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const params = new URL(url).searchParams;
      const body = init.body && JSON.parse(init.body);
      if (init.method === 'POST') assert.equal(body.user_id, owner);
      else assert.equal(params.get('user_id'), 'eq.' + owner);
      if (init.method === 'GET') {
        return Response.json(row ? [{ ...row, category }] : [],
          { headers: { 'content-range': row ? '0-0/1' : '*/0' } });
      }
      if (init.method !== 'POST') assert.equal(params.get('id'), 'eq.' + id);
      row = init.method === 'DELETE' ? null : { ...row, ...body, id };
      return Response.json([{ id }]);
    } },
  });
  const reload = async () => groupTasksByDay(await listTasks(client, owner, new AbortController().signal));
  let refresh;
  t.after(onTaskChange(owner, () => refresh.resolve(reload())));
  t.after(onTaskChange(randomUUID(), assert.fail));
  const writer = createTaskWriter(client, owner, (error, savedId, saved) => {
    if (error) refresh.reject(new Error(error));
    else notifyTaskChange(owner, savedId, saved);
  });
  t.after(writer.cancel);
  function submit(change) {
    refresh = Promise.withResolvers();
    assert.equal(writer.submit(change), true);
    return refresh.promise;
  }
  assert.equal((await reload()).size, 0);
  const created = await submit({ action: 'create', fields, categories });
  assert.equal(created.get('2026-12-31').length, 1);
  const done = await submit({ action: 'status', id, status: 'done' });
  assert.equal(done.get('2026-12-31')[0].status, 'done');
  const moved = await submit({ action: 'edit', id, fields: { ...fields, deadline: new Date(2027, 0, 1) }, categories });
  assert.ok(!moved.has('2026-12-31'));
  assert.equal(moved.get('2027-01-01')[0].id, id);
  category.name = 'Books';
  assert.equal((await reload()).get('2027-01-01')[0].category.name, 'Books');
  assert.equal((await submit({ action: 'delete', id })).size, 0);
});

test('account switch immediately masks indicators and a late response cannot replace the new account', async () => {
  let current;
  const query = createAccountRequest((owner, result) => {
    current = { owner, groups: result.data && groupTasksByDay(result.data) };
  });
  const old = [task(new Date(2026, 7, 1))];
  query.start('A', async () => old);
  await Promise.resolve();
  assert.ok(current.groups.has('2026-08-01'));
  const late = Promise.withResolvers();
  let signal;
  query.start('A', (_, s) => { signal = s; return late.promise; });
  query.start('B', async () => [task(new Date(2026, 7, 2))]);
  assert.ok(signal.aborted);
  assert.deepEqual(current, { owner: 'B', groups: null });
  await Promise.resolve();
  late.resolve(old);
  await Promise.resolve();
  assert.equal(current.owner, 'B');
  assert.deepEqual([...current.groups.keys()], ['2026-08-02']);
});
