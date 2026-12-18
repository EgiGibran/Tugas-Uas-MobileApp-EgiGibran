import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient, processLock } from '@supabase/supabase-js';
import { authDestination, authErrorMessage, fetchWithAuthTimeout, submitAuth, validateAuth, watchSession } from './auth.ts';
import { loadProfile } from './profile.ts';

const password = ' ' + randomUUID() + ' ';
const fields = { name: '  Tester  ', email: '  test+auth@example.invalid  ', password, confirmation: password };
const user = { id: randomUUID(), email: fields.email.trim(), user_metadata: { name: fields.name } };
const session = () => ({ access_token: randomUUID(), refresh_token: randomUUID(), token_type: 'bearer',
  expires_in: 3600, user });

// Exercise the installed SDK with in-memory storage and no network or environment access.
function localClient(t, handle, storage = new Map()) {
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, lock: processLock,
      storage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      } },
    global: { fetch: async (url, init) => handle(new URL(url), init) },
  });
  t.after(() => client.auth.stopAutoRefresh());
  return client;
}

test('required fields, trimmed names, email format, password length and confirmation', () => {
  const empty = { name: '\n\t ', email: '', password: '', confirmation: '' };
  assert.deepEqual(Object.keys(validateAuth('register', empty)), ['name','email','password','confirmation']);
  assert.deepEqual(Object.keys(validateAuth('login', empty)), ['email','password']);
  assert.deepEqual(Object.keys(validateAuth('forgot', empty)), ['email']);
  for (const email of ['bad', 'x@', 'a@@b.test', 'a b@test.com', 'a@b', 'a..b@example.com', 'a@-bad.com']) {
    assert.ok(validateAuth('forgot', { ...fields, email }).email);
  }
  assert.deepEqual(validateAuth('register', fields), {});
  assert.deepEqual(validateAuth('forgot', { ...empty, email: fields.email }), {});
  assert.ok(validateAuth('login', { ...fields, password: password.slice(0,5) }).password);
  assert.ok(validateAuth('register', { ...fields, confirmation: password.trim() }).confirmation);
});

test('route guard blocks unfinished startup and missing session credentials', () => {
  for (const status of ['unconfigured','loading','error']) {
    assert.equal(authDestination({ status, session: session() }), null);
  }
  for (const invalid of [null, {}, { user }, { access_token: randomUUID() }]) {
    assert.equal(authDestination({ status: 'ready', session: invalid }), '/welcome');
  }
  assert.equal(authDestination({ status: 'ready', session: session() }), '/(tabs)/home');
});

test('session observation times out, retries and unsubscribes obsolete listeners', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const states = [];
  let subscriptions = 0;
  let emit;
  const auth = { onAuthStateChange(cb) {
    emit = cb;
    subscriptions++;
    return { data: { subscription: { unsubscribe: () => subscriptions-- } } };
  }};
  const stop = watchSession(auth, state => states.push(state));
  t.mock.timers.tick(12000);
  assert.equal(states.at(-1).status, 'error');
  stop();
  const stale = emit;
  const retry = watchSession(auth, state => states.push(state));
  emit('INITIAL_SESSION', session());
  stale('SIGNED_OUT', null);
  t.mock.timers.tick(12000);
  assert.equal(authDestination(states.at(-1)), '/(tabs)/home');
  emit('SIGNED_OUT', null);
  assert.equal(authDestination(states.at(-1)), '/welcome');
  retry();
  assert.equal(subscriptions, 0);
});

test('real SDK signs in, persists and restores through INITIAL_SESSION, then clears on sign-out', async t => {
  const storage = new Map();
  const requests = [];
  const client = localClient(t, (url, init) => {
    requests.push([url.pathname, url.searchParams.get('grant_type'), JSON.parse(init.body)]);
    return Response.json(session());
  }, storage);
  const changes = [];
  const startup = Promise.withResolvers();
  const stop = watchSession(client.auth, state => {
    changes.push(authDestination(state));
    startup.resolve(state);
  });
  // The actual form is accessible only after the initial session check.
  assert.equal(authDestination(await startup.promise), '/welcome');
  assert.equal(await submitAuth(client.auth, 'login', fields), 'signed-in');
  assert.equal(requests.length, 1);
  const [[path, grant, payload]] = requests;
  assert.equal(path, '/auth/v1/token');
  assert.equal(grant, 'password');
  assert.equal(payload.email, user.email);
  assert.ok(payload.password === password);
  assert.ok(!('confirmation' in payload));
  assert.equal(changes.at(-1), '/(tabs)/home');
  stop();
  await client.auth.stopAutoRefresh();
  const restarted = localClient(t, url => {
    assert.equal(url.pathname, '/auth/v1/logout');
    return new Response(null, { status: 204 });
  }, storage);
  const restored = Promise.withResolvers();
  const unsubscribe = watchSession(restarted.auth, state => {
    restored.resolve(state);
    changes.push(authDestination(state));
  });
  const initial = await restored.promise;
  assert.equal(initial.session?.user.id, user.id);
  assert.equal(authDestination(initial), '/(tabs)/home');
  const result = await restarted.auth.signOut({ scope: 'local' });
  assert.equal(result.error, null);
  assert.equal(changes.at(-1), '/welcome');
  unsubscribe();
});

for (const active of [false, true]) {
  test('signup uses name metadata and handles ' + (active ? 'an active session' : 'email confirmation'), async t => {
    let request;
    const client = localClient(t, (url, init) => {
      request = { path: url.pathname, body: JSON.parse(init.body) };
      return Response.json(active ? session() : user);
    });
    const outcome = await submitAuth(client.auth, 'register', fields);
    assert.equal(outcome, active ? 'signed-in' : 'confirm-email');
    assert.equal(request.path, '/auth/v1/signup');
    assert.equal(request.body.email, user.email);
    assert.equal(request.body.password, password);
    assert.deepEqual(request.body.data, { name: 'Tester' });
    assert.equal(Boolean((await client.auth.getSession()).data.session), active);
  });
}

test('reset acceptance requires API success and sends only the trimmed email as credentials', async t => {
  let request;
  const client = localClient(t, (url, init) => {
    request = { path: url.pathname, body: JSON.parse(init.body) };
    return Response.json({});
  });
  assert.equal(await submitAuth(client.auth, 'forgot', fields), 'reset-requested');
  assert.equal(request.path, '/auth/v1/recover');
  assert.equal(request.body.email, user.email);
  assert.ok(!('password' in request.body));
});

test('invalid credentials, rate limits, unconfirmed emails and network errors use safe messages', async t => {
  const client = localClient(t, url => {
    if (url.pathname.endsWith('/recover')) return Response.json({ message: 'sensitive' }, { status: 429 });
    if (url.pathname.endsWith('/signup')) throw new TypeError('sensitive');
    return Response.json({ error_code: 'invalid_credentials', msg: 'sensitive' }, { status: 400 });
  });
  for (const [mode, expected] of [['login', /Incorrect email/], ['forgot', /Too many/], ['register', /connection/]]) {
    await assert.rejects(submitAuth(client.auth, mode, fields), error => {
      assert.match(authErrorMessage(error), expected);
      assert.doesNotMatch(authErrorMessage(error), /sensitive/);
      return true;
    });
  }
  assert.match(authErrorMessage({code: 'email_not_confirmed'}), /Confirm your email/);
  assert.doesNotMatch(authErrorMessage(Error('sensitive')), /sensitive/);
});

test('auth fetch aborts a stalled request after 12 seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', (_, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  }));
  const pending = fetchWithAuthTimeout('https://local.invalid/auth/v1/token');
  t.mock.timers.tick(12000);
  await assert.rejects(pending, { name: 'AbortError' });
});

const saved = { id: user.id, name: 'Edited', avatar_url: 'saved.jpg' };

test('existing profile is read without issuing any write', async t => {
  const methods = [];
  const client = localClient(t, (url, init) => {
    methods.push(init.method);
    assert.equal(url.searchParams.get('id'), 'eq.' + user.id);
    return Response.json([saved]);
  });
  const result = await loadProfile(client, user, new AbortController().signal);
  assert.deepEqual(result, saved);
  assert.deepEqual(methods, ['GET']);
});

test('missing profile uses only id and name, ignores concurrent inserts and reads the winner', async t => {
  const methods = [];
  let payload, preference;
  const client = localClient(t, (url, init) => {
    methods.push(init.method);
    if (init.method === 'POST') {
      payload = JSON.parse(init.body);
      preference = new Headers(init.headers).get('prefer');
      assert.equal(url.searchParams.get('on_conflict'), 'id');
      return new Response(null, { status: 201 });
    }
    return Response.json(methods.length === 1 ? [] : [saved]);
  });
  assert.deepEqual(await loadProfile(client, user, new AbortController().signal), saved);
  assert.deepEqual(methods, ['GET','POST','GET']);
  assert.deepEqual(payload, { id: user.id, name: 'Tester' });
  assert.match(preference, /resolution=ignore-duplicates/);
});

test('profile read failure never causes an insert or update', async t => {
  const methods = [];
  const client = localClient(t, (_, init) => {
    methods.push(init.method);
    return Response.json({ message: 'denied' }, { status: 403 });
  });
  await assert.rejects(loadProfile(client, user, new AbortController().signal));
  assert.deepEqual(methods, ['GET']);
});
