import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { localDeadline, localParts, formatTimestamp } from './date.ts';
import { createTaskWriter, filterTasks, getTask, historyText, initialFilters,
  listTasks, statuses, taskDeletion, taskPayload, writeTask } from './tasks.ts';
import { notifyTaskChange, onTaskChange } from './taskChanges.ts';

const owner = randomUUID(), id = randomUUID(), otherId = randomUUID();
const category = { id: randomUUID(), name: 'Planning', color: '#FFC20E', icon: 'sparkles' };
const categories = [{ ...category, taskCount: 0 }];
const deadline = new Date('2028-02-29T20:00:00.000Z');
const history = [
  { id: randomUUID(), timestamp: '2028-01-01T08:00:00Z', action: 'created', detail: 'todo' },
  { id: randomUUID(), timestamp: '2028-01-02T10:00:00Z', action: 'edited', detail: 'title, deadline' },
  { id: randomUUID(), timestamp: '2028-01-03T16:00:00Z', action: 'status_changed', detail: 'todo -> done' },
];
const fields = { title: '  Draft Report  ', description: ' notes ', priority: 'high', status: 'todo',
  categoryId: category.id, deadline };
const create = { action: 'create', fields, categories };
const row = { id, title: 'Draft Report', description: 'notes', priority: 'high', status: 'done',
  category_id: category.id, category, due_date: deadline.toISOString(), history,
  created_at: history[0].timestamp, updated_at: history[2].timestamp, completed_at: history[2].timestamp };
const signal = () => new AbortController().signal;
const flush = () => new Promise(resolve => setImmediate(resolve));

function localClient(respond) {
  const requests = [];
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (address, init) => {
      const url = new URL(address);
      const request = { path: url.pathname, method: init.method, query: Object.fromEntries(url.searchParams),
        body: init.body && JSON.parse(init.body), signal: init.signal };
      requests.push(request);
      return respond(request, requests.length);
    }},
  });
  return { client, requests };
}

test('strict dates reject normalization, non-leap years, invalid clock values and incomplete input', () => {
  for (const date of ['2028-02-30','2027-02-29','2025-04-31','2028-13-01','2028-00-10','2028-1-01','0000-01-01','']) {
    assert.equal(localDeadline(date, '09:00'), null);
  }
  for (const time of ['24:00','23:60','2:00','11:2','','00:00:00']) {
    assert.equal(localDeadline('2028-02-29', time), null);
  }
  for (const time of ['00:00', '23:59']) {
    assert.deepEqual(localParts(localDeadline('2028-02-29', time)), { date: '2028-02-29', time });
  }
});

test('local Jakarta time stores UTC across a year boundary, DST gaps cannot normalize silently', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Jakarta';
    const date = localDeadline('2027-01-01', '00:05');
    assert.equal(taskPayload({ ...fields, deadline: date }, categories).due_date, '2026-12-31T17:05:00.000Z');
    assert.deepEqual(localParts(new Date('2026-12-31T17:05:00Z')), { date: '2027-01-01', time: '00:05' });
    assert.match(formatTimestamp('2026-12-31T17:05:00Z'), /2027/);
    process.env.TZ = 'America/New_York';
    assert.equal(localDeadline('2026-03-08', '02:30'), null);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('creation and editing reject blank titles, missing categories, invalid status, priority and deadline', async () => {
  const { client, requests } = localClient(assert.fail);
  for (const action of ['create','edit']) {
    for (const invalid of [{ title: ' \t\n' }, { categoryId: '' }, { categoryId: otherId },
      { priority: 'urgent' }, { status: 'archived' }, { deadline: null }, { deadline: new Date(NaN) }]) {
      await assert.rejects(writeTask(client, owner, { ...create, id, action, fields: { ...fields, ...invalid } }, signal()));
    }
  }
  assert.throws(() => taskPayload(fields, []), /category/);
  assert.equal(requests.length, 0);
});

test('insert and edit use exact writable columns, trim fields, preserve ID and never submit history or timestamps', async () => {
  const { client, requests } = localClient(() => Response.json([{ id }]));
  const unsafe = { ...fields, history, created_at: 'ignored', completed_at: 'ignored', updated_at: 'ignored', user_id: otherId, id };
  for (const action of ['create', 'edit']) {
    assert.equal(await writeTask(client, owner, { ...create, action, fields: unsafe, id }, signal()), id);
  }
  const expected = { title: 'Draft Report', description: 'notes', category_id: category.id,
    priority: 'high', status: 'todo', due_date: deadline.toISOString() };
  assert.deepEqual(requests.map(r => r.method), ['POST','PATCH']);
  assert.deepEqual(requests[0].body, { ...expected, user_id: owner });
  assert.deepEqual(requests[1].body, expected);
  assert.equal(requests[1].query.user_id, 'eq.' + owner);
  assert.equal(requests[1].query.id, 'eq.' + id);
});

test('list follows pagination and fetches scoped task and category data', async () => {
  const { client, requests } = localClient((_, n) => Response.json([{ ...row, id: n === 1 ? id : otherId }],
    { headers: { 'content-range': n === 1 ? '0-0/2' : '1-1/2' } }));
  const tasks = await listTasks(client, owner, signal());
  assert.deepEqual(tasks.map(t => t.id), [id,otherId]);
  assert.deepEqual(tasks[0].category, category);
  assert.equal(requests[1].query.offset, '1');
  for (const r of requests) {
    assert.equal(r.path, '/rest/v1/tasks');
    assert.equal(r.query.user_id, 'eq.' + owner);
    assert.match(r.query.select, /category:categories!tasks_owned_category/);
  }
});

test('only a confirmed empty task list can produce zero dashboard totals', async () => {
  const { client } = localClient(() => Response.json([], { headers: { 'content-range': '*/0' } }));
  assert.deepEqual(await listTasks(client, owner, signal()), []);
  const missing = localClient(() => Response.json([]));
  await assert.rejects(listTasks(missing.client, owner, signal()), /count/);
});

test('truncated, overlapping or inconsistent pages never produce partial task totals', async () => {
  for (const [data, range] of [[[], '*/2'], [[row], '1-1/2'], [[{ ...row, id: otherId }], '1-1/3']]) {
    const { client } = localClient((_, n) => n === 1
      ? Response.json([row], { headers: { 'content-range': '0-0/2' } })
      : Response.json(data, { headers: { 'content-range': range } }));
    await assert.rejects(listTasks(client, owner, signal()), /Incomplete|Overlapping|count/);
  }
});

test('single task preserves actual database history, labels and timestamps', async () => {
  const { client, requests } = localClient(() => Response.json([row]));
  const task = await getTask(client, owner, id, signal());
  assert.equal(requests[0].query.user_id, 'eq.' + owner);
  assert.equal(requests[0].query.id, 'eq.' + id);
  assert.deepEqual(task.history, history);
  assert.equal(task.createdAt, row.created_at);
  assert.equal(task.updatedAt, row.updated_at);
  assert.equal(task.completedAt, row.completed_at);
  assert.deepEqual(task.history.map(historyText), ['Task created · Todo', 'Task edited · title, deadline',
    'Status changed · Todo → Done']);
});

test('empty results, title-only case-insensitive matching, combined filters and two sort directions', () => {
  const base = { ...fields, title: 'Design REPORT', deadline: '2028-02-29T01:00:00+07:00' };
  const tasks = [base, { ...base, title: 'Groceries', description: 'report' },
    { ...base, status: 'done' }, { ...base, priority: 'low' }, { ...base, categoryId: otherId },
    { ...base, title: 'report B', deadline: '2028-02-28T22:00:00Z' }];
  const filters = { search: ' RePoRt ', categoryId: category.id, status: 'todo', priority: 'high', ascending: true };
  assert.deepEqual(filterTasks([], initialFilters), []);
  assert.deepEqual(filterTasks(tasks, filters), [tasks[0],tasks[5]]);
  assert.deepEqual(filterTasks(tasks, { ...filters, ascending: false }), [tasks[5],tasks[0]]);
  assert.deepEqual(filterTasks(tasks, { ...filters, search: 'unmatched' }), []);
  assert.equal(filterTasks(tasks, initialFilters).length, 6);
});

test('all status transitions only patch status and refresh the saved task from Supabase', async () => {
  for (const from of statuses) for (const status of statuses) {
    if (status === from) continue;
    const { client, requests } = localClient(req => Response.json(req.method === 'PATCH'
      ? [{ id }] : [{ ...row, status, completed_at: status === 'done' ? row.completed_at : null }]));
    const result = Promise.withResolvers();
    const writer = createTaskWriter(client, owner, (...args) => result.resolve(args));
    writer.submit({ action: 'status', id, status });
    const [error, savedId, saved] = await result.promise;
    assert.equal(error, null);
    assert.equal(savedId, id);
    assert.equal(saved.status, status);
    assert.deepEqual(requests.map(r => r.method), ['PATCH', 'GET']);
    assert.deepEqual(requests[0].body, { status });
    assert.ok(requests.every(r => r.query.id === 'eq.' + id && r.query.user_id === 'eq.' + owner));
  }
});

test('delete requires confirmation and only targets the owned task', async () => {
  const { client, requests } = localClient(() => Response.json([{ id }]));
  const dialog = taskDeletion(row, change => writeTask(client, owner, change, signal()));
  assert.match(dialog.message, /Draft Report/);
  assert.equal(requests.length, 0);
  await dialog.onConfirm();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'DELETE');
  assert.equal(requests[0].query.user_id, 'eq.' + owner);
  assert.equal(requests[0].query.id, 'eq.' + id);
});

test('malformed, deleted and inaccessible task IDs never fall back to a different task or insert', async () => {
  const { client, requests } = localClient(() => Response.json([]));
  assert.equal(await getTask(client, owner, 'bad', signal()), null);
  assert.equal(requests.length, 0);
  assert.equal(await getTask(client, owner, id, signal()), null);
  for (const target of ['', id]) {
    await assert.rejects(writeTask(client, owner, { ...create, action: 'edit', id: target }, signal()), /no longer available/);
  }
  assert.deepEqual(requests.map(r => r.method), ['GET','PATCH']);
});

test('23503 maps a deleted or unowned category to an actionable message', async () => {
  const { client } = localClient(() => Response.json({ code: '23503', message: 'internal' }, { status: 409 }));
  await assert.rejects(writeTask(client, owner, create, signal()), /Choose an available category/);
});

test('failed write leaves draft intact, suppresses duplicates and allows retry', async () => {
  const { client, requests } = localClient((_, count) => {
    if (count === 1) throw new TypeError('offline');
    return Response.json(count === 2 ? [{ id }] : [row]);
  });
  const results = [];
  const writer = createTaskWriter(client, owner, (...args) => results.push(args));
  const draft = structuredClone(create);
  assert.ok(writer.submit(draft));
  assert.equal(writer.submit(draft), false);
  await flush();
  assert.match(results[0][0], /connection/);
  assert.deepEqual(draft, create);
  assert.ok(writer.submit(draft));
  await flush();
  assert.equal(results[1][0], null);
  assert.deepEqual(results[1][2].history, history);
  assert.deepEqual(requests.map(r => r.method), ['POST','POST','GET']);
});

test('failed post-commit read never replays a successful insert', async () => {
  const { client, requests } = localClient(req => req.method === 'POST' ? Response.json([{ id }])
    : Response.json({ message: 'denied' }, { status: 403 }));
  const result = Promise.withResolvers();
  const writer = createTaskWriter(client, owner, (...args) => result.resolve(args));
  writer.submit(create);
  assert.deepEqual(await result.promise, [null, id, undefined]);
  assert.deepEqual(requests.map(r => r.method), ['POST','GET']);
});

test('stalled mutation times out and a previous account cannot publish after cancellation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stalled = Promise.withResolvers();
  const { client } = localClient(() => stalled.promise);
  const results = [];
  const writer = createTaskWriter(client, owner, error => results.push(error));
  writer.submit(create);
  await flush();
  t.mock.timers.tick(12000);
  assert.match(results[0], /timed out/);
  writer.submit(create);
  writer.cancel();
  stalled.resolve(Response.json([{ id }]));
  await flush();
  assert.equal(results.length, 1);
});

test('task refresh reaches the list, counts and matching detail only for the active account', () => {
  const calls = [];
  const stop = [
    onTaskChange(owner, () => calls.push('list')),
    onTaskChange(owner, () => calls.push('counts')),
    onTaskChange(owner, item => calls.push(item.id), id),
    onTaskChange(owner, assert.fail, otherId),
    onTaskChange(otherId, assert.fail),
  ];
  notifyTaskChange(owner, id, row);
  stop.forEach(unsubscribe => unsubscribe());
  notifyTaskChange(owner, id, row);
  assert.deepEqual(calls, ['list','counts',id]);
});
