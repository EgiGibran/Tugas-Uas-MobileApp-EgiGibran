import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createAccountRequest } from './accountRequest.ts';
import { CATEGORY_COLORS, CATEGORY_ICONS, categoryFields, categoryDeletion, createCategoryWriter,
  listCategories, writeCategory } from './categories.ts';

const owner = randomUUID();
const id = randomUUID();
const fields = { name: '  Project Alpha \t', color: '#FFC20E', icon: 'sparkles' };
const create = { action: 'create', fields };
const signal = () => new AbortController().signal;
const flush = () => new Promise(resolve => setImmediate(resolve));

// Only the test transport is simulated. Use the installed SDK to build the requests.
function localClient(respond) {
  const requests = [];
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (address, init) => {
      const url = new URL(address);
      const request = {
        path: url.pathname, method: init.method, query: Object.fromEntries(url.searchParams),
        body: init.body && JSON.parse(init.body),
      };
      requests.push(request);
      return respond(request, requests.length);
    }},
  });
  return { client, requests };
}

test('lists owned categories, maps counts and follows a capped response', async () => {
  const { client, requests } = localClient((_, n) => Response.json([
    { ...fields, id: n === 1 ? id : randomUUID(), tasks: [{ count: n === 1 ? 0 : 3 }] },
  ], { headers: { 'content-range': n === 1 ? '0-0/2' : '1-1/2' } }));
  const categories = await listCategories(client, owner, signal());
  assert.deepEqual(categories.map(item => item.taskCount), [0, 3]);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].query.offset, '1');
  for (const { query, path, method } of requests) {
    assert.equal(path, '/rest/v1/categories');
    assert.equal(method, 'GET');
    assert.equal(query.user_id, 'eq.' + owner);
    assert.equal(query['tasks.user_id'], 'eq.' + owner);
    assert.equal(query.select, 'id,name,color,icon,tasks(count)');
  }
});

test('empty account produces an empty list without demo records', async () => {
  const { client } = localClient(() => Response.json([], { headers: { 'content-range': '*/0' } }));
  assert.deepEqual(await listCategories(client, owner, signal()), []);
});

test('blank names and unsupported options fail before a network request', async () => {
  const { client, requests } = localClient(assert.fail);
  for (const invalid of [{ name: '' }, { name: '  \n\t ' }, { color: '#123456' }, { icon: 'invalid' }]) {
    await assert.rejects(writeCategory(client, owner, { action: 'create', fields: { ...fields, ...invalid } },
      signal()), { kind: 'name' in invalid ? 'name' : 'option' });
  }
  assert.equal(requests.length, 0);
  assert.equal(CATEGORY_COLORS.length, 8);
  assert.equal(CATEGORY_ICONS.length, 10);
  for (const color of CATEGORY_COLORS) for (const icon of CATEGORY_ICONS) {
    assert.deepEqual(categoryFields({ name: ' A ', color, icon }), { name: 'A', color, icon });
  }
});

test('creation trims and sends only allowed fields with authenticated owner', async () => {
  const { client, requests } = localClient(() => Response.json([{ id }], { status: 201 }));
  await writeCategory(client, owner, { ...create,
    fields: { ...fields, id, user_id: randomUUID(), created_at: 'ignored', taskCount: 3 },
  }, signal());
  assert.equal(requests[0].method, 'POST');
  assert.deepEqual(requests[0].body, { name: 'Project Alpha', icon: 'sparkles', color: '#FFC20E', user_id: owner });
});

test('edit targets only the owned ID and changes the name, icon and color', async () => {
  const { client, requests } = localClient(() => Response.json([{ id }]));
  const edited = { name: 'Study', color: '#54A0FF', icon: 'book' };
  await writeCategory(client, owner, { action: 'edit', id, fields: { ...edited, name: ' Study ', user_id: 'ignored', id } }, signal());
  assert.equal(requests[0].method, 'PATCH');
  assert.equal(requests[0].query.id, 'eq.' + id);
  assert.equal(requests[0].query.user_id, 'eq.' + owner);
  assert.deepEqual(requests[0].body, edited);
});

test('opening or dismissing confirmation does not delete, confirming issues one scoped DELETE', async () => {
  const { client, requests } = localClient(() => Response.json([{ id }]));
  const prompt = () => categoryDeletion({ ...fields, id, taskCount: 0 },
    change => writeCategory(client, owner, change, signal()));
  prompt();
  await flush();
  assert.equal(requests.length, 0);
  const second = prompt();
  assert.match(second.message, /Project Alpha/);
  await second.onConfirm();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'DELETE');
  assert.equal(requests[0].path, '/rest/v1/categories');
  assert.equal(requests[0].query.user_id, 'eq.' + owner);
  assert.equal(requests[0].query.id, 'eq.' + id);
});

test('a known task count blocks confirmation and explains how to proceed', () => {
  const prompt = categoryDeletion({ ...fields, id, taskCount: 1 }, assert.fail);
  assert.equal(prompt.onConfirm, undefined);
  assert.match(prompt.message, /Move or delete the tasks/);
});

test('23503 after confirmation is handled without mutating any tasks', async () => {
  const { client, requests } = localClient(() => Response.json({ code: '23503', message: 'foreign key failure' }, { status: 409 }));
  await assert.rejects(writeCategory(client, owner, { action: 'delete', id }, signal()),
    { kind: 'linked', message: /Move or delete the tasks/ });
  assert.deepEqual(requests.map(r => r.path), ['/rest/v1/categories']);
});

test('a stale or foreign category producing no rows is never reported as saved', async () => {
  const { client } = localClient(() => Response.json([]));
  for (const action of ['edit','delete']) {
    await assert.rejects(writeCategory(client, owner, { action, id, fields }, signal()), { kind: 'unavailable' });
  }
});

test('network failure keeps the draft intact, allows retry, and blocks rapid duplicate submits', async () => {
  const { client, requests } = localClient((_, n) => {
    if (n === 1) throw new TypeError('offline');
    return Response.json([{ id }], { status: 201 });
  });
  const results = [];
  const draft = structuredClone(create);
  const writer = createCategoryWriter((change, abort) => writeCategory(client, owner, change, abort),
    error => results.push(error));
  assert.ok(writer.submit(draft));
  assert.equal(writer.submit(draft), false);
  await flush();
  assert.match(results[0].message, /connection/);
  assert.deepEqual(draft, create);
  assert.ok(writer.submit(draft));
  await flush();
  assert.equal(results[1], null);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].body, requests[1].body);
});

test('timeout and unmount cancel writes and discard late responses', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const results = [];
  const pending = Promise.withResolvers();
  const signals = [];
  const writer = createCategoryWriter((_, abort) => { signals.push(abort); return pending.promise; },
    error => results.push(error));
  writer.submit(create);
  t.mock.timers.tick(12000);
  assert.equal(results[0].kind, 'timeout');
  assert.equal(signals[0].aborted, true);
  writer.submit(create);
  writer.cancel();
  pending.resolve();
  await Promise.resolve();
  assert.equal(signals[1].aborted, true);
  assert.equal(results.length, 1);
});

test('a category query refreshes on owner change and ignores the previous response', async () => {
  const slow = Promise.withResolvers();
  const nextOwner = randomUUID();
  const { client, requests } = localClient(req => req.query.user_id === 'eq.' + owner
    ? slow.promise : Response.json([], { headers: { 'content-range': '*/0' } }));
  const states = [];
  const load = (uid, abort) => listCategories(client, uid, abort);
  const request = createAccountRequest((uid, result) => states.push({ uid, ...result }));
  request.start(owner, load);
  await flush();
  request.start(nextOwner, load);
  assert.equal(states.at(-1).data, null);
  await flush();
  slow.resolve(Response.json([{ id, ...fields, tasks: [{ count: 2 }] }]));
  await flush();
  assert.equal(requests.length, 2);
  assert.equal(states.at(-1).uid, nextOwner);
  assert.deepEqual(states.at(-1).data, []);
  request.start(null, load);
  assert.equal(states.at(-1).status, 'idle');
});
