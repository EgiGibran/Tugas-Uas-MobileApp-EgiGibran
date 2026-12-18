import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createAccountAction } from './accountAction.ts';
import { authDestination, watchSession } from './auth.ts';
import { changePassword, emptyPasswords, logout, passwordErrors } from './settings.ts';
import { isDarkTheme, readTheme, saveTheme } from './theme.ts';

const owner = randomUUID();
const user = { id: owner, email: 'test@example.invalid' };
const next = randomUUID();
const fields = { current: randomUUID(), next, confirmation: next };
const session = (account = user) => ({ user: account, access_token: randomUUID(), refresh_token: randomUUID(),
  expires_in: 3600, token_type: 'bearer' });
const signal = () => new AbortController().signal;
const flush = () => new Promise(resolve => setImmediate(resolve));

function memory() {
  const store = new Map();
  return {
    getItem: async key => store.get(key) ?? null,
    setItem: async (key, value) => { store.set(key, value); },
    removeItem: async key => { store.delete(key); },
  };
}

test('Light, Dark and System persist across reloads with a safe fallback and failed-write recovery', async () => {
  const storage = memory();
  assert.equal(await readTheme(storage), 'system');
  for (const mode of ['light', 'dark', 'system']) {
    await saveTheme(storage, mode);
    assert.equal(await readTheme(storage), mode);
    for (const system of ['light', 'dark']) {
      assert.equal(isDarkTheme(mode, system), (mode === 'system' ? system : mode) === 'dark');
    }
  }
  await storage.setItem('taskflow.theme', 'unknown');
  assert.equal(await readTheme(storage), 'system');
  await saveTheme(storage, 'dark');
  await assert.rejects(saveTheme({ setItem: async () => { throw Error(); } }, 'light'));
  assert.equal(await readTheme(storage), 'dark');
});

test('missing, whitespace-only, weak, unchanged and mismatched passwords stop before auth', async () => {
  assert.equal(Object.keys(passwordErrors(emptyPasswords)).length, 3);
  for (const invalid of [{ current: ' ' }, { next: '12345' }, { next: '      ', confirmation: '      ' },
    { current: next }, { confirmation: '' }, { confirmation: randomUUID() }]) {
    await assert.rejects(changePassword({ getSession: assert.fail }, assert.fail, owner, { ...fields, ...invalid }, signal()),
      error => error.name === 'Error' && !error.message.includes(next));
  }
});

function localAuth(t, handle, storage) {
  const { auth } = createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: !!storage, storage, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => handle(new URL(url), init) },
  });
  t.after(() => auth.dispose());
  return auth;
}

async function passwordSetup(t, { verify = () => Response.json(session()), update = () => Response.json(user) } = {}) {
  const calls = [];
  const auth = localAuth(t, (url, init) => {
    if (url.pathname.endsWith('/token')) return Response.json(session());
    assert.equal(url.pathname, '/auth/v1/user');
    assert.equal(init.method, 'PUT');
    const payload = JSON.parse(init.body);
    assert.ok(payload.password === next && !payload.current && !payload.confirmation);
    calls.push('update');
    return update();
  }, memory());
  const login = await auth.signInWithPassword({ email: user.email, password: fields.current });
  assert.equal(login.error, null);
  const createVerifier = () => localAuth(t, (url, init) => {
    if (url.pathname.endsWith('/logout')) {
      assert.equal(url.searchParams.get('scope'), 'local');
      return new Response(null, { status: 204 });
    }
    assert.equal(url.searchParams.get('grant_type'), 'password');
    const body = JSON.parse(init.body);
    assert.ok(body.email === user.email && body.password === fields.current);
    calls.push('verify');
    return verify();
  });
  return { auth, calls, run: (s = signal()) => changePassword(auth, createVerifier, owner, fields, s) };
}

test('incorrect current password never updates the user or exposes server details', async t => {
  const { run, calls } = await passwordSetup(t, { verify: () => Response.json({
    code: 'invalid_credentials', message: 'private',
  }, { status: 400, headers: { 'x-supabase-api-version': '2024-01-01' } }) });
  await assert.rejects(run(), { message: 'Current password is incorrect.' });
  assert.deepEqual(calls, ['verify']);
});

test('same-account verification precedes a successful password update and retains the primary session', async t => {
  const { run, calls, auth } = await passwordSetup(t);
  const before = (await auth.getSession()).data.session;
  await run();
  await flush();
  assert.deepEqual(calls, ['verify', 'update']);
  assert.ok((await auth.getSession()).data.session.access_token === before.access_token);
});

test('failed update or connection failure rejects without reporting success or raw details', async t => {
  const failed = await passwordSetup(t, { update: () => Response.json({ message: 'private' }, { status: 422 }) });
  await assert.rejects(failed.run(), error => !error.message.includes('private'));
  assert.deepEqual(failed.calls, ['verify', 'update']);
  const offline = await passwordSetup(t, { verify: () => { throw new TypeError('private'); } });
  await assert.rejects(offline.run(), /connection/);
  assert.deepEqual(offline.calls, ['verify']);
});

test('missing or expired sessions, incorrect verified identity and changed primary session block updates', async t => {
  for (const value of [null, { ...session(), expires_at: 1 }, session({ ...user, id: randomUUID() })]) {
    const auth = { getSession: async () => ({ data: { session: value } }) };
    await assert.rejects(changePassword(auth, assert.fail, owner, fields, signal()), /session/);
  }
  const mismatch = await passwordSetup(t, { verify: () => Response.json(session({ ...user, id: randomUUID() })) });
  await assert.rejects(mismatch.run(), /session/);
  assert.deepEqual(mismatch.calls, ['verify']);
  assert.equal((await mismatch.auth.getSession()).data.session.user.id, owner);
  const pending = Promise.withResolvers();
  const changed = await passwordSetup(t, { verify: () => pending.promise });
  const result = changed.run();
  await flush();
  changed.auth.getSession = async () => ({ data: { session: session({ ...user, id: randomUUID() }) } });
  pending.resolve(Response.json(session()));
  await assert.rejects(result, /session/);
  assert.deepEqual(changed.calls, ['verify']);
});

test('duplicate password submissions and a late verification after cancellation cannot trigger an update', async t => {
  const pending = Promise.withResolvers();
  const { run, calls } = await passwordSetup(t, { verify: () => pending.promise });
  const job = createAccountAction(() => {}, error => { if (error) assert.fail(); });
  assert.ok(job.run(run, assert.fail, 'Failed'));
  assert.equal(job.run(run, assert.fail, 'Failed'), false);
  await flush();
  job.cancel();
  pending.resolve(Response.json(session()));
  await flush();
  assert.deepEqual(calls, ['verify']);
});

test('sign-out clears persisted auth, returns to Welcome and preserves the theme across account changes', async t => {
  const storage = memory();
  await saveTheme(storage, 'dark');
  let account = user;
  const auth = localAuth(t, url => {
    if (url.pathname.endsWith('/token')) return Response.json(session(account));
    assert.equal(url.pathname, '/auth/v1/logout');
    assert.equal(url.searchParams.get('scope'), 'local');
    return new Response(null, { status: 204 });
  }, storage);
  let state;
  const ready = Promise.withResolvers();
  t.after(watchSession(auth, value => { state = value; ready.resolve(); }));
  await ready.promise;
  const signIn = () => auth.signInWithPassword({ email: account.email, password: fields.current });
  await signIn();
  assert.equal(authDestination(state), '/(tabs)/home');
  await logout(auth, owner);
  assert.equal(authDestination(state), '/welcome');
  assert.equal(state.session, null);
  const restarted = localAuth(t, assert.fail, storage);
  assert.equal((await restarted.getSession()).data.session, null);
  assert.equal(await readTheme(storage), 'dark');
  account = { id: randomUUID(), email: 'second@example.invalid' };
  await signIn();
  assert.equal(state.session.user.id, account.id);
  await assert.rejects(logout(auth, owner), /session/);
  assert.equal(authDestination(state), '/(tabs)/home');
});

test('network failure after local sign-out still hides protected routes and reports unconfirmed logout', async t => {
  const auth = localAuth(t, url => {
    if (url.pathname.endsWith('/token')) return Response.json(session());
    throw new TypeError('private');
  }, memory());
  await auth.signInWithPassword({ email: user.email, password: fields.current });
  await assert.rejects(logout(auth, owner), /could not be confirmed/);
  const current = await auth.getSession();
  assert.equal(authDestination({ status: 'ready', session: current.data.session }), '/welcome');
});
