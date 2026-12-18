import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement as h, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as auth from './auth.ts';

const require = createRequire(import.meta.url);
const router = path => require('expo-router/build/' + path);

// Use the installed router's screen filter, guards, stack reducer and nested state
// seeding. Stub only unused native bindings during import in this Node process.
function loadRouter() {
  const originals = new Map();
  function stub(name, exports) {
    const path = require.resolve(name);
    originals.set(path, require.cache[path]);
    require.cache[path] = { exports, loaded: true };
  }
  try {
    stub('expo-constants', { expoConfig: { extra: { router: { adaptiveColors: false } } } });
    stub('expo-router/build/react-navigation/native/index', {});
    stub('expo-router/build/native-tabs/NativeTabTrigger', { isNativeTabTrigger: () => false });
    stub('expo-router/build/primitives/index', { Group: Fragment });
    stub('expo-router/build/useScreens', {});
    stub('expo-router/build/useNavigation', {});
    return {
      ...router('layouts/withLayoutContext'), ...router('layouts/GuardContext'),
      ...router('layouts/blockedRoutes'), ...router('global-state/createSeededNavigationState'),
      ...router('views/Protected'), ...router('views/Screen'),
    };
  } finally {
    for (const [path, original] of originals) {
      if (original) require.cache[path] = original;
      else delete require.cache[path];
    }
  }
}
const expo = loadRouter();
const stack = router('react-navigation/routers/StackRouter').StackRouter({});
let sessionState, config;

function Capture({ names }) {
  const replacements = expo.useBlockedReplacements(root.contextKey) ?? new Map();
  config = { names: names.filter(name => !replacements.has(name)), replacements };
  return null;
}
function Stack({ children }) {
  const { screens, guardedRedirects } = expo.useFilterScreenChildren(children, { contextKey: root.contextKey });
  return h(expo.GuardContextProvider, { node: root, guardedRedirects },
    h(Capture, { names: screens.map(screen => screen.name) }));
}
Object.assign(Stack, { Screen: expo.Screen, Protected: expo.Protected });

// Render the application's actual layout declarations without native views.
const imports = {
  'expo-router': { Stack, usePathname: () => '/' },
  'expo-font': { useFonts: () => [true] },
  'expo-status-bar': { StatusBar: () => null },
  'react-native': { Platform: { OS: 'ios' } },
  'react-native-safe-area-context': { SafeAreaProvider: Fragment },
  '@/components/Motion': { MotionProvider: Fragment, useReducedMotion: () => false },
  '@/components/Feedback': { FeedbackProvider: Fragment },
  '@/context/ThemeContext': { ThemeProvider: Fragment, useTheme: () => ({ colors: {} }) },
  '@/context/AuthContext': { AuthProvider: Fragment, useAuth: () => sessionState },
  '@/lib/auth': auth,
  '@/constants/theme': { motion: {} },
  '@/components/TabBar': {},
};
function loadRoute(key) {
  if (!key.endsWith('_layout.tsx')) return { default: () => null };
  const { outputText } = ts.transpileModule(readFileSync(new URL('../app/' + key, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const resolve = name => name.startsWith('@expo-google-fonts/') ? {} : imports[name] ?? require(name);
  new Function('require', 'exports', outputText)(resolve, exports);
  return exports;
}
loadRoute.keys = () => readdirSync(new URL('../app/', import.meta.url), { recursive: true })
  .filter(name => name.endsWith('.tsx')).map(name => './' + name.replaceAll('\\', '/'));
const root = router('getRoutes').getRoutes(loadRoute, { platform: 'ios', skipGenerated: true, ignoreEntryPoints: true });
const Layout = root.loadRoute().default;
const signedIn = { status: 'ready', session: { user: { id: randomUUID() }, access_token: randomUUID() } };
const signedOut = { status: 'ready', session: null };

function routes(state) {
  sessionState = state;
  config = undefined;
  renderToStaticMarkup(h(Layout));
  return config;
}

function transition(previous, screens, next) {
  const previousRoutes = screens.map(name => name === '(tabs)'
    ? { name, state: { routes: [{ name: 'profile' }] } } : { name });
  const before = expo.createSeededNavigationState({ routes: previousRoutes }, root, []);
  before.routeNames = routes(previous).names;
  const { names, replacements } = routes(next);
  const replacement = expo.getFocusedReplacement(before, names, replacements);
  assert.ok(replacement?.redirect, 'needs an immediate same-stack replacement without a focus event');
  const rendered = stack.getStateForDeclaredRoutes(before, names, replacement);
  const committed = stack.getStateForAction(before, {
    type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: names, replacement },
  }, { routeGetIdList: {} }).state;
  assert.deepEqual(rendered.routes, committed.routes);
  const seeded = expo.seedNewRouteStates(rendered, before, root);
  assert.equal(seeded.routes.length, 1, 'Back must not reopen the previous session');
  const route = seeded.routes[seeded.index];
  return route.state ? [route.name, route.state.routes[route.state.index].name] : [route.name];
}

test('startup and retry expose only index until restoration resolves', () => {
  for (const status of ['loading', 'error', 'unconfigured']) {
    const startup = { status, session: null };
    assert.deepEqual(routes(startup).names, ['index']);
    assert.deepEqual(transition(startup, ['index'], signedOut), ['welcome']);
    assert.deepEqual(transition(startup, ['index'], signedIn), ['(tabs)', 'home']);
  }
});

test('login and registration replace the entire public stack with Home before focus', () => {
  for (const screen of ['(auth)/login', '(auth)/register']) {
    assert.deepEqual(transition(signedOut, ['welcome', screen], signedIn), ['(tabs)', 'home']);
  }
});

test('logout from Profile or Settings goes straight to Welcome before focus', () => {
  for (const screens of [['(tabs)'], ['(tabs)', 'settings']]) {
    assert.deepEqual(transition(signedIn, screens, signedOut), ['welcome']);
  }
});

test('late private navigation after logout cannot restore account screens or their params', () => {
  const { names, replacements } = routes(signedOut);
  for (const name of ['(tabs)', 'categories', 'settings', 'task/[id]', 'task-form']) {
    const action = { type: 'PUSH', payload: { name, params: { id: randomUUID() } } };
    const result = expo.redirectBlockedNavigation(action, names, replacements);
    assert.equal(result.payload.name, 'welcome');
    assert.equal(result.payload.params, undefined);
  }
});
