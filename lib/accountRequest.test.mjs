import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountRequest } from './accountRequest.ts';

function setup(timeout) {
  const events = [];
  const request = createAccountRequest((owner, result) => events.push({ owner, ...result }), timeout);
  return { request, events, last: () => events.at(-1) };
}

test('loads immediately and ignores the previous account even if it ignores abort', async () => {
  const { request, events, last } = setup();
  const slow = Promise.withResolvers();
  let signal;
  request.start('A', (id, s) => { signal = s; return slow.promise; });
  assert.equal(last().status, 'loading');
  request.start('B', async id => id);
  assert.equal(signal.aborted, true);
  assert.equal(last().owner, 'B');
  assert.equal(last().data, null);
  await Promise.resolve();
  slow.resolve('obsolete');
  await Promise.resolve();
  assert.equal(last().data, 'B');
  assert.equal(events.length, 3);
});

test('logout clears the snapshot, cancels and suppresses later errors', async () => {
  const { request, last } = setup();
  request.start('A', async () => 'data');
  await Promise.resolve();
  assert.equal(last().data, 'data');
  request.start('A', async () => { throw Error(); });
  request.start(null, assert.fail);
  await Promise.resolve();
  assert.deepEqual(last(), { status: 'idle', owner: null, data: null, error: null });
});

test('timeout is recoverable and late success cannot replace a retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { request, last } = setup();
  const slow = Promise.withResolvers();
  let signal;
  request.start('A', (_, s) => { signal = s; return slow.promise; });
  t.mock.timers.tick(11999);
  assert.equal(last().status, 'loading');
  t.mock.timers.tick(1);
  assert.equal(last().status, 'error');
  assert.equal(signal.aborted, true);
  request.start('A', async () => 'fresh');
  await Promise.resolve();
  slow.resolve('late');
  await Promise.resolve();
  assert.equal(last().data, 'fresh');
});

test('failed transport can retry and unmount suppresses publication', async () => {
  const { request, last, events } = setup();
  request.start('A', async () => { throw Error('private'); });
  await Promise.resolve();
  assert.equal(last().status, 'error');
  assert.doesNotMatch(last().error, /private/);
  request.start('A', async () => 'fresh');
  await Promise.resolve();
  assert.equal(last().data, 'fresh');
  request.start('A', async () => 'unused');
  request.cancel();
  const count = events.length;
  await Promise.resolve();
  assert.equal(events.length, count);
});
