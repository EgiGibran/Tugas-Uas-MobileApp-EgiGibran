import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, processLock } from '@supabase/supabase-js';
import ts from 'typescript';
import { submitAuth } from './auth.ts';
import { logout } from './settings.ts';

const require = createRequire(import.meta.url);
const page = rows => Response.json(rows, { headers: {
  'content-range': rows.length ? '0-' + (rows.length - 1) + '/' + rows.length : '*/0',
} });

// Run Home and its actual hooks outside the navigator. Suppress every focus event,
// replace visual components with hosts that render no DOM, and capture hook results.
async function mount(t, client) {
  globalThis.window = { HTMLIFrameElement: class {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot({
    nodeType: 1, tagName: 'DIV', addEventListener() {},
    ownerDocument: { nodeType: 9, defaultView: window, addEventListener() {} },
  });
  t.after(async () => {
    await act(() => root.unmount());
    delete globalThis.window;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  const result = {};
  const empty = () => null;
  const group = ({ children }) => children;
  const modules = {
    'expo-router': { useRouter: () => ({}), useFocusEffect: () => {} },
    'react-native': {
      Platform: { OS: 'ios' }, AppState: { currentState: 'inactive', addEventListener: () => ({ remove() {} }) },
      StyleSheet: { create: value => value }, useWindowDimensions: () => ({ width: 375 }),
      View: group, Pressable: group, ScrollView: group, Text: empty, TextInput: empty,
      ActivityIndicator: empty, Image: empty, FlatList: ({ ListHeaderComponent }) => ListHeaderComponent,
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0 }) },
    '@/context/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '@/components/Feedback': { useFeedback: () => empty },
    '@/components/Motion': { useReducedMotion: () => true },
    '@/lib/supabase': { supabase: client },
  };
  function resolve(name) {
    if (name.startsWith('./use')) name = '@/hooks/' + name.slice(2);
    if (modules[name]) return modules[name];
    if (name.startsWith('@/components/')) return new Proxy({}, { get: () => empty });
    if (!name.startsWith('@/')) return require(name);
    if (/^@\/(lib|constants)\//.test(name)) return require('../' + name.slice(2) + '.ts');
    const file = name.slice(2) + (name.startsWith('@/hooks/') ? '.ts' : '.tsx');
    const { outputText } = ts.transpileModule(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    new Function('require', 'exports', outputText)(resolve, exports);
    return modules[name] = exports;
  }
  for (const hook of ['useTasks', 'useProfile', 'useCategories', 'useHomeSummary']) {
    const hooks = resolve('@/hooks/' + hook);
    const original = hooks[hook];
    hooks[hook] = (...args) => result[hook] = original(...args);
  }
  const { AuthProvider } = resolve('@/context/AuthContext');
  const Home = resolve('@/app/(tabs)/home').default;
  await act(async () => root.render(h(AuthProvider, null, h(Home))));
  return result;
}

test('Dashboard loads all three queries on login without focus, handles retry and isolates the next account', async t => {
  const first = randomUUID();
  const second = randomUUID();
  let owner = first;
  const calls = [];
  const category = { id: randomUUID(), name: 'Study', icon: 'book', color: '#FFC20E' };
  const tasks = ['done', 'todo'].map(status => ({
    id: randomUUID(), title: status, status, category, category_id: category.id, due_date: new Date().toISOString(),
  }));
  const late = Promise.withResolvers();
  let taskRead = 0;
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false, lock: processLock },
    global: { fetch: async url => {
      const { pathname, searchParams } = new URL(url);
      if (pathname === '/auth/v1/token') return Response.json({
        user: { id: owner }, access_token: randomUUID(), refresh_token: randomUUID(), expires_in: 3600,
      });
      if (pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
      const table = pathname.split('/').at(-1);
      calls.push([table, searchParams.get(table === 'profiles' ? 'id' : 'user_id')]);
      if (table === 'profiles') return page([{ id: owner, name: owner === first ? 'First' : 'Second' }]);
      if (owner === second) return page([]);
      if (table === 'categories') return page([{ ...category, tasks: [{ count: tasks.length }] }]);
      taskRead++;
      if (taskRead === 1) return Response.json({ message: 'unavailable' }, { status: 403 });
      if (taskRead === 2) return page(tasks);
      return late.promise;
    } },
  });
  const result = await mount(t, client);
  assert.deepEqual(calls, []);
  async function login() {
    await act(async () => {
      await submitAuth(client.auth, 'login', { email: 'test@example.invalid', password: randomUUID() });
    });
    assert.deepEqual(calls.splice(0).sort(), ['categories', 'profiles', 'tasks'].map(table => [table, 'eq.' + owner]));
  }
  await login();
  assert.equal(result.useProfile.data.name, 'First');
  assert.equal(result.useCategories.data[0].taskCount, 2);
  assert.equal(result.useTasks.status, 'error');
  assert.equal(result.useHomeSummary, null);
  await act(async () => result.useTasks.retry());
  assert.equal(result.useHomeSummary.total, 2);
  assert.equal(result.useHomeSummary.progress, 50);
  await act(async () => result.useTasks.refetch());
  assert.equal(result.useTasks.status, 'loading');
  assert.deepEqual(calls.splice(0), [['tasks', 'eq.' + first], ['tasks', 'eq.' + first]]);
  await act(async () => logout(client.auth, first));
  owner = second;
  await login();
  await act(async () => late.resolve(page(tasks)));
  assert.equal(result.useProfile.data.name, 'Second');
  assert.deepEqual(result.useCategories.data, []);
  assert.equal(result.useTasks.status, 'success');
  assert.equal(result.useHomeSummary.total, 0);
});
