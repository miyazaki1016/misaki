// Exercise the actual client components and API with controlled auth/storage.
// Run: node --test tests/account-conversation.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.join(__dirname, '..');
const history = [{ role: 'user', text: 'hello' }, { role: 'misaki', text: 'hi' }];
const ownerKey = 'misaki-device-user-id';
const pendingKey = 'misaki-email-save-user-id';
function storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { get length() { return map.size; }, key: i => [...map.keys()][i] ?? null,
    getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}
async function flush() { for (let i = 0; i < 12; i++) await new Promise(setImmediate); }
function harness(user = { id: 'a', is_anonymous: true }, initial = {}, sessionInitial = {}) {
  const localStorage = storage({ [ownerKey]: 'a', 'misaki-chat-history': JSON.stringify(history),
    'misaki-long-term-memory': '["remember"]', 'misaki-auth-kind': 'anonymous', ...initial });
  const sessionStorage = storage(sessionInitial);
  const states = [], effects = [], cleanups = [], calls = [], listeners = [];
  let cursor = 0, mounted = false, currentUser = user;
  let effectIndex = 0;
  const dependencies = [], updateCleanups = [];
  const effect = (fn, deps) => {
    const index = effectIndex++;
    const before = dependencies[index];
    dependencies[index] = deps;
    if (!mounted || (deps && before && deps.some((v, i) => v !== before[i]))) {
      effects.push(() => {
        updateCleanups[index]?.();
        updateCleanups[index] = fn();
      });
    }
  };
  const react = { useState: value => {
    const i = cursor++;
    if (!(i in states)) states[i] = value;
    return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
  }, useRef: value => {
    const index = cursor++;
    if (!(index in states)) states[index] = { current: value };
    return states[index];
  }, useEffect: effect, useLayoutEffect: effect };
  const client = { auth: {
    getSession: async () => ({ data: { session: currentUser ? { user: currentUser, access_token: 'token' } : null }, error: null }),
    getUser: async () => ({ data: { user: currentUser }, error: null }),
    signOut: async () => { calls.push('signOut'); currentUser = null; return { error: null }; },
    signInAnonymously: async () => { calls.push('signIn'); currentUser = { id: 'new', is_anonymous: true }; return { data: { user: currentUser }, error: null }; },
    updateUser: async () => { calls.push('email'); return { error: null }; },
    onAuthStateChange: fn => { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
  }, rpc: async (name, args) => { calls.push({ name, args }); return { data: { saved: true }, error: null }; } };
  const context = vm.createContext({ localStorage, sessionStorage, Response, Request, Date, JSON, navigator: {}, crypto: require("node:crypto").webcrypto, AbortSignal, AbortController, setTimeout, clearTimeout,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    console: { error() {} }, fetch: (...args) => h.fetch(...args),
    window: { location: { origin: 'https://example.test', reload: () => calls.push('reload') },
      setInterval() {}, clearInterval() {}, setTimeout: fn => fn(), clearTimeout() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } });
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const output = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 }
    }).outputText;
    const module = { exports: {} };
    const req = name => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' };
      if (name === '@supabase/supabase-js') return { createClient: () => client };
      if (name.endsWith('/push-notifications')) return { registerPushSubscription: async () => {}, sendTestPushNotification: async () => {} };
      if (name.endsWith('/pending-reply-recovery')) return load('lib/pending-reply-recovery.ts');
      if (name.endsWith('/maintenance-result')) return load('lib/maintenance-result.ts');
      if (name.endsWith('/maintenance')) return { maintenanceResponse: async () => null };
      if (name.endsWith('/supabase')) return { supabase: client };
      if (name.endsWith('/canonical-state')) return {
        createServerSupabase: () => client,
        forgetControlPayload: async () => 'encrypted-forget-control-fixture',
        openTemporaryState: token => token === 'verified' ? { state: { memory: ['remember'], memoryTimes: [['remember', Date.now() - 1000]], history: history.map(item => ({ ...item, sentAt: new Date(Date.now() - 1000).toISOString() })), todayMemory: { date: '', items: [] }, relationshipPoints: 2 } } : null,
        loadTemporaryRoot: async (_id, token) => token === 'verified' ? { memory: ['remember'], memoryTimes: [['remember', Date.now() - 1000]], history: history.map(item => ({ ...item, sentAt: new Date(Date.now() - 1000).toISOString() })), todayMemory: { date: '', items: [] }, relationshipPoints: 2 }
          : { memory: [], history: [], todayMemory: { date: '', items: [] }, relationshipPoints: 0 },
        sealTemporaryState: () => 'verified',
      };
      if (name.endsWith('/temporary-state-error')) return load('lib/temporary-state-error.ts');
      if (name.endsWith('/recovery-session')) return load('lib/recovery-session.ts');
      if (name.endsWith('/_shared/forget-control')) return {};
      if (name.endsWith('/_shared/anonymous-memory-expiry')) return load('supabase/functions/_shared/anonymous-memory-expiry.ts');
      if (name === './anonymous-history-expiry.ts') return load('supabase/functions/_shared/anonymous-history-expiry.ts');
      if (name.endsWith('/device-conversation')) return load('lib/device-conversation.ts');
      throw Error(name);
    };
    vm.runInContext(`(function(require,module,exports){${output}\n})`, context)(req, module, module.exports);
    cache.set(file, module.exports);
    return module.exports;
  }
  const h = { window: context.window, localStorage, sessionStorage, states, calls, client, load,
    fetch: async () => Response.json({ exists: true, history, memory: ['remember'] }),
    setRecoveryTimer: fn => { context.setTimeout = fn; },
    setUser: u => { currentUser = u; }, emit: (event, u) => listeners.forEach(fn => fn(event, u ? { user: u } : null)),
    render(file, props = {}) { cursor = 0; effectIndex = 0; const tree = load(file).default(props); mounted = true; return tree; },
    async mount(file, props) { const tree = this.render(file, props); effects.splice(0).forEach(fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); }); await flush(); return tree; },
    commit() { effects.splice(0).forEach(fn => fn()); },
    unmount() { updateCleanups.forEach(fn => fn?.()); cleanups.forEach(fn => fn()); } };
  return h;
}
function find(tree, text) {
  if (!tree || typeof tree !== 'object') return null;
  if (tree.type === 'button' && tree.props.children === text) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) { const match = find(child, text); if (match) return match; }
  return null;
}
test('email save checkpoints authenticated temporary state before updateUser', async () => {
  const h = harness(undefined, {}, { 'misaki-temporary-state-v1': 'verified' });
  h.fetch = async (_url, options) => { h.calls.push('save');
    const body = JSON.parse(options.body);
    assert.equal(body.expectedUserId, 'a'); assert.equal(body.saveAnonymous, true);
    assert.equal(body.temporaryState, 'verified'); assert.equal(body.history, undefined); assert.equal(body.memory, undefined);
    return Response.json({ synced: true }); };
  await h.mount('app/account/page.tsx'); h.states[2] = 'test@example.test';
  await find(h.render('app/account/page.tsx'), 'メールで保存する').props.onClick();
  assert.deepEqual(h.calls, ['save', 'email']); assert.equal(h.localStorage.getItem(pendingKey), 'a');
});

test('maintenance checkpoint response keeps email unsent and displays maintenance', async () => {
  const h = harness(undefined, {}, { 'misaki-temporary-state-v1': 'verified' });
  h.fetch = async () => Response.json({ maintenance: true, code: 'MAINTENANCE', error: 'メンテナンス中です。' }, { status: 503 });
  await h.mount('app/account/page.tsx'); h.states[2] = 'test@example.test';
  await find(h.render('app/account/page.tsx'), 'メールで保存する').props.onClick();
  assert.ok(!h.calls.includes('email')); assert.equal(h.localStorage.getItem(pendingKey), null);
  assert.ok(h.states.includes('メンテナンス中です。'));
});

for (const failedEmail of [true, false]) test(`${failedEmail ? 'failed email send' : 'pending confirmation'}: saveByEmail retry preserves additional server conversation`, async () => {
  const server = require('./helpers/canonical-harness.cjs').harness({ anonymous: true });
  const chat = server.load('app/api/chat/route.ts'), api = server.load('app/api/persona/history/route.ts');
  const first = await (await chat.POST(server.request())).json();
  const h = harness(server.user, { [ownerKey]: server.user.id }, { 'misaki-temporary-state-v1': first.temporaryState });
  let emails = 0;
  h.client.auth.updateUser = async () => ({ error: ++emails === 1 && failedEmail ? new Error('email transport failed') : null });
  h.fetch = async (_url, options) => api.POST(new Request('https://test/api/persona/history', options));
  await h.mount('app/account/page.tsx'); h.states[2] = 'test@example.test';
  await find(h.render('app/account/page.tsx'), 'メールで保存する').props.onClick();
  assert.equal(emails, 1);
  const additional = await chat.POST(server.request({ message: '保存再試行前の追加会話',
    requestId: require('node:crypto').randomUUID(), temporaryState: first.temporaryState }));
  assert.equal(additional.status, 200);
  // Simulate a tab with an old display token. The server root still wins.
  await find(h.render('app/account/page.tsx'), 'メールで保存する').props.onClick();
  assert.equal(emails, 2); server.user.is_anonymous = false;
  const state = await server.load('lib/canonical-state.ts').loadCanonicalState(server.user.id);
  assert.equal(state.relationshipPoints, 0);
  assert.ok(state.history.some(item => item.text === '保存再試行前の追加会話'));
});
test('failed checkpoint never sends confirmation email', async () => {
  const h = harness(); h.fetch = async () => new Response('', { status: 500 });
  await h.mount('app/account/page.tsx'); h.states[2] = 'test@example.test';
  await find(h.render('app/account/page.tsx'), 'メールで保存する').props.onClick();
  assert.ok(!h.calls.includes('email')); assert.equal(h.localStorage.getItem(pendingKey), null);
});
test('account switch during checkpoint never updates another user email', async () => {
  const h = harness(); h.fetch = async () => { h.setUser({ id: 'b', is_anonymous: true }); return Response.json({}); };
  await h.mount('app/account/page.tsx'); h.states[2] = 'test@example.test';
  await find(h.render('app/account/page.tsx'), 'メールで保存する').props.onClick();
  assert.ok(!h.calls.includes('email'));
});
test('confirmation in a fresh tab preserves same-user cache and gates chat hydration', async () => {
  const h = harness({ id: 'a', is_anonymous: false });
  const tree = await h.mount('app/chat/anonymous-session-guard.tsx', { children: 'chat' });
  assert.equal(tree.type, 'main'); assert.equal(h.states[0], true);
  assert.deepEqual(JSON.parse(h.localStorage.getItem('misaki-chat-history')), history);
  assert.deepEqual(h.calls, []);
});
test('pending email save keeps the anonymous user when a fresh tab opens', async () => {
  const h = harness(undefined, { [pendingKey]: 'a' });
  await h.mount('app/chat/anonymous-session-guard.tsx', { children: 'chat' });
  assert.deepEqual(h.calls, []); assert.equal(h.localStorage.getItem(ownerKey), 'a');
});
test('existing anonymous user survives a new browser session with history and identity', async () => {
  const h = harness({ id: 'a', is_anonymous: true });
  await h.mount('app/chat/anonymous-session-guard.tsx', { children: 'chat' });
  assert.deepEqual(h.calls, []);
  assert.equal(h.localStorage.getItem(ownerKey), 'a');
  assert.deepEqual(JSON.parse(h.localStorage.getItem('misaki-chat-history')), history);
  assert.equal(h.sessionStorage.getItem('misaki-browser-session'), '1');
});
test('missing anonymous auth session clears old caches and signs in anew', async () => {
  const h = harness(null, { 'misaki-today-memory': 'old', unrelated: 'keep' });
  await h.mount('app/chat/anonymous-session-guard.tsx');
  assert.deepEqual(h.calls, ['signIn']);
  assert.equal(h.localStorage.getItem('misaki-chat-history'), null);
  assert.equal(h.localStorage.getItem('misaki-today-memory'), null);
  assert.equal(h.localStorage.getItem('unrelated'), 'keep'); assert.equal(h.localStorage.getItem(ownerKey), 'new');
});
test('legacy ownerless Safari cache is discarded before binding current user', async () => {
  const h = harness({ id: 'legacy-anon', is_anonymous: true }, { [ownerKey]: '', 'misaki-auth-kind': '', 'misaki-today-memory': 'old', unrelated: 'keep' }, { 'misaki-browser-session': '1' });
  await h.mount('app/chat/anonymous-session-guard.tsx', { children: 'chat' });
  assert.equal(h.localStorage.getItem('misaki-chat-history'), null);
  assert.equal(h.localStorage.getItem('misaki-long-term-memory'), null);
  assert.equal(h.localStorage.getItem('misaki-today-memory'), null);
  assert.equal(h.localStorage.getItem('unrelated'), 'keep');
  assert.equal(h.localStorage.getItem(ownerKey), 'legacy-anon');
});
test('different permanent user clears previous conversation and memory', async () => {
  const h = harness({ id: 'b', is_anonymous: false }, { [pendingKey]: 'a' });
  await h.mount('app/chat/anonymous-session-guard.tsx');
  assert.equal(h.localStorage.getItem('misaki-chat-history'), null);
  assert.equal(h.localStorage.getItem('misaki-long-term-memory'), null);
  assert.equal(h.localStorage.getItem(pendingKey), null); assert.equal(h.localStorage.getItem(ownerKey), 'b');
});
test('logout clears caches in both storage areas and remounts mounted chat', async () => {
  const h = harness({ id: 'a', is_anonymous: false }, {}, { 'misaki-browser-session': '1', 'misaki-test': 'secret' });
  await h.mount('app/chat/anonymous-session-guard.tsx'); h.emit('SIGNED_OUT', null);
  assert.equal(h.localStorage.getItem(ownerKey), null);
  assert.equal(h.localStorage.getItem('misaki-chat-history'), null);
  assert.equal(h.localStorage.getItem('legacy-ownerless-cache-cleanup-v1'), '1');
  assert.equal(h.sessionStorage.length, 0); assert.ok(h.calls.includes('reload'));
});
test('transient anonymous sign-out preserves live browser conversation and reauthenticates', async () => {
  const h = harness({ id: 'a', is_anonymous: true }, {}, { 'misaki-browser-session': '1' });
  await h.mount('app/chat/anonymous-session-guard.tsx');
  h.setUser(null);
  h.emit('SIGNED_OUT', null);
  await flush();
  assert.deepEqual(JSON.parse(h.localStorage.getItem('misaki-chat-history')), history);
  assert.equal(h.localStorage.getItem('misaki-long-term-memory'), '["remember"]');
  assert.equal(h.localStorage.getItem(ownerKey), 'new');
  assert.ok(h.calls.includes('signIn'));
  assert.ok(!h.calls.includes('reload'));
});
test('anonymous session replacement rebinds owner without clearing live conversation', async () => {
  const h = harness({ id: 'a', is_anonymous: true }, {}, { 'misaki-browser-session': '1' });
  await h.mount('app/chat/anonymous-session-guard.tsx');
  h.emit('SIGNED_IN', { id: 'b', is_anonymous: true });
  assert.deepEqual(JSON.parse(h.localStorage.getItem('misaki-chat-history')), history);
  assert.equal(h.localStorage.getItem('misaki-long-term-memory'), '["remember"]');
  assert.equal(h.localStorage.getItem(ownerKey), 'b');
  assert.ok(!h.calls.includes('reload'));
});
test('server response after user switch cannot write old account history', async () => {
  const h = harness({ id: 'a', is_anonymous: false });
  h.fetch = async () => { h.setUser({ id: 'b', is_anonymous: false }); return Response.json({ exists: true, history: [], memory: [] }); };
  await h.mount('app/chat/conversation-history-sync.tsx');
  assert.deepEqual(JSON.parse(h.localStorage.getItem('misaki-chat-history')), history); assert.deepEqual(h.calls, []);
});
test('missing or malformed saved server state cannot erase checkpoint cache', async () => {
  for (const server of [{ exists: false, history: [], memory: [] }, {}]) {
    const h = harness({ id: 'a', is_anonymous: false }, { [pendingKey]: 'a' });
    h.fetch = async () => Response.json(server);
    await h.mount('app/chat/conversation-history-sync.tsx');
    assert.deepEqual(JSON.parse(h.localStorage.getItem('misaki-chat-history')), history);
    assert.equal(h.localStorage.getItem(pendingKey), 'a');
  }
});
test('API rejects foreign user and checkpoints verified temporary state', async () => {
  const h = harness(); const route = h.load('app/api/persona/history/route.ts');
  const request = body => new Request('https://example.test/api/persona/history', {
    method: 'POST', headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await route.POST(request({ saveAnonymous: true, expectedUserId: 'b', history, memory: [] }))).status, 409);
  assert.equal(h.calls.length, 0);
  assert.equal((await route.POST(request({ saveAnonymous: true, expectedUserId: 'a', temporaryState: 'verified', history: [], memory: ['forged'] }))).status, 200);
  assert.equal(h.calls[0].name, 'save_misaki_temporary_state');
  assert.equal(h.calls[0].args.p_points, 2); assert.deepEqual(h.calls[0].args.p_memory, ['remember']);
  h.setUser({ id: 'a', is_anonymous: false });
  assert.equal((await route.POST(request({ saveAnonymous: true, expectedUserId: 'a', history, memory: [] }))).status, 409);
});

test('history load timing splits auth, history and request without exposing state', async () => {
  // VM intentionally omits performance: the route must still work in the test runtime.
  const h = harness();
  const route = h.load('app/api/persona/history/route.ts');
  const response = await route.POST(new Request('https://example.test/api/persona/history', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'load', temporaryState: 'verified' }),
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const serverTiming = response.headers.get('Server-Timing');
  for (const name of ['auth', 'history', 'request']) {
    const value = serverTiming.match(new RegExp(name + ';dur=([0-9.]+)'));
    assert.ok(value, name + ' timing missing: ' + serverTiming);
    assert.ok(Number.isFinite(Number(value[1])) && Number(value[1]) >= 0);
  }
  assert.ok(!serverTiming.includes('verified'));
  const data = await response.json();
  assert.deepEqual(data.memory, ['remember']);
  assert.equal(data.temporaryState, 'verified');
});

test('modified display cache is never uploaded as canonical history or memory', async () => {
  const h = harness({ id: 'a', is_anonymous: false });
  let posts = 0;
  h.fetch = async (_url, options) => { if (options.method === 'POST') posts++;
    return Response.json({ exists: true, history: [], memory: ['canonical'], relationshipPoints: 10 }); };
  await h.mount('app/chat/conversation-history-sync.tsx');
  assert.equal(posts, 0); assert.equal(h.localStorage.getItem('misaki-long-term-memory'), '["remember"]');
});
test('ongoing send blocks history polling and reload', async () => {
  const h = harness({ id: 'a', is_anonymous: false }, {}, { 'misaki-chat-sending': '1' });
  let polls = 0;
  h.fetch = async () => { polls++; throw new Error('must not poll during send'); };
  await h.mount('app/chat/conversation-history-sync.tsx');
  assert.ok(!h.calls.includes('reload'));
  assert.equal(polls, 0);
});

function allElements(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  return [...(predicate(tree) ? [tree] : []), ...[tree.props?.children].flat(Infinity).flatMap(x => allElements(x, predicate))];
}
for (const returning of [true, false]) test('welcome and history loading, returning=' + returning, async () => {
  const h = harness();
  if (!returning) h.localStorage.removeItem('misaki-chat-history');
  let finish;
  h.fetch = async () => new Promise(resolve => { finish = resolve; });
  await h.mount('app/chat/page.tsx');
  const render = () => h.render('app/chat/page.tsx');
  const loading = () => allElements(render(), x => x.props?.className === 'historyLoadingSpinner');
  const greeting = () => allElements(render(), x => x.type === 'p' && x.props.children === 'なんでもない話でいいよ。');
  assert.equal(loading().length, Number(returning));
  assert.equal(greeting().length, Number(!returning));
  finish(Response.json({ history: [], memory: [], relationshipPoints: 0 }));
  await flush();
  assert.equal(loading().length, 0);
  assert.equal(greeting().length, 1);
  h.unmount();
});

for (const [status, code, text] of [[409,'TEMPORARY_STATE_UNVERIFIABLE','検証できません']]) {
 test(`actual chat UI ${status}: shows reason, requires confirmation, preserves old cache and disables send`, async () => {
  const h=harness();h.fetch=async url=>String(url).endsWith('/admission') ? Response.json({accepting:true}) : Response.json({code},{status});
  h.window.location.assign=url=>h.calls.push({navigate:url});h.window.confirm=()=>false;
  const before=h.localStorage.getItem('misaki-chat-history');
  await h.mount('app/chat/page.tsx');let tree=h.render('app/chat/page.tsx');
  assert.equal(allElements(tree,x=>x.props?.className==='historyLoadingSpinner').length,0);
  const errors=allElements(tree,x=>x.props?.className==='sendError');assert.ok(errors.some(x=>x.props.children.includes(text)));
  const input=allElements(tree,x=>x.type==='input'&&x.props.placeholder?.includes('美咲に'))[0];assert.equal(input.props.disabled,true);
  let button=find(tree,'古い状態を残して、独立した新しい会話を始める');assert.ok(button);
  await button.props.onClick();assert.equal(h.sessionStorage.getItem('misaki-active-recovery-scope-v1'),null);
  assert.equal(h.localStorage.getItem('misaki-chat-history'),before);
  h.window.confirm=()=>true;await button.props.onClick();
  assert.ok(h.sessionStorage.getItem('misaki-active-recovery-scope-v1'));assert.deepEqual(h.calls.filter(x=>x.navigate),[{navigate:'/chat'}]);
  assert.equal(h.localStorage.getItem('misaki-chat-history'),before);assert.ok(!h.calls.includes('signOut'));h.unmount();
 });
}
for (const scenario of ['welcome', 'menu', 'account switch', 'unmount']) test('expired chat timer: ' + scenario, async () => {
  const h = harness();
  let timeout;
  h.window.setTimeout = (fn, delay) => { if (delay === 5000) timeout = fn; return 1; };
  h.window.clearTimeout = () => {};
  h.window.location.assign = url => h.calls.push({ navigate: url });
  h.fetch = async url => String(url).endsWith('/admission') ? Response.json({ accepting: true })
    : Response.json({ code: 'TEMPORARY_STATE_EXPIRED' }, { status: 410 });
  const page = 'app/chat/page.tsx';
  await h.mount(page);
  const tree = h.render(page); h.commit();
  assert.ok(allElements(tree, x => x.props?.className === 'sendError')[0].props.children.includes('右上のメニュー'));
  assert.equal(find(tree, '古い状態を残して、独立した新しい会話を始める'), null);
  assert.equal(typeof timeout, 'function');
  assert.equal(h.sessionStorage.getItem('misaki-active-recovery-scope-v1'), null);
  if (scenario === 'menu') {
    allElements(tree, x => x.props?.className === 'menuButton')[0].props.onClick();
    h.render(page); h.commit();
  }
  if (scenario === 'unmount') h.unmount();
  if (scenario === 'account switch') h.setUser({ id: 'other', is_anonymous: true });
  timeout(); await flush();
  assert.equal(Boolean(h.sessionStorage.getItem('misaki-active-recovery-scope-v1')), scenario === 'welcome');
  assert.deepEqual(h.calls.filter(x => x.navigate), scenario === 'welcome' ? [{navigate:'/chat'}] : []);
  assert.equal(h.localStorage.getItem('misaki-chat-history'), JSON.stringify(history));
});
test('actual chat UI: valid state enables chat without recovery button',async()=>{
 const h=harness();h.fetch=async()=>Response.json({history, memory:[],relationshipPoints:0});await h.mount('app/chat/page.tsx');
 const tree=h.render('app/chat/page.tsx');assert.equal(find(tree,'古い状態を残して、独立した新しい会話を始める'),null);
 const input=allElements(tree,x=>x.type==='input'&&x.props.placeholder?.includes('美咲に'))[0];assert.equal(input.props.disabled,false);h.unmount();
});

for (const accepting of [false, null, 'network-failure']) test(`actual chat UI admission ${accepting}: keeps old data and does not navigate`,async()=>{
 const h=harness();h.window.confirm=()=>true;h.window.location.assign=url=>h.calls.push({navigate:url});
 h.fetch=async url=>{
  if(!String(url).endsWith('/admission'))return Response.json({code:'TEMPORARY_STATE_UNVERIFIABLE'},{status:409});
  if(accepting==='network-failure')throw Error('synthetic network failure');
  return Response.json({accepting});
 };
 const oldLocal=h.localStorage.getItem('misaki-chat-history');
 await h.mount('app/chat/page.tsx');await find(h.render('app/chat/page.tsx'),'古い状態を残して、独立した新しい会話を始める').props.onClick();
 assert.equal(h.sessionStorage.getItem('misaki-active-recovery-scope-v1'),null);assert.equal(h.localStorage.getItem('misaki-chat-history'),oldLocal);
 assert.equal(h.calls.filter(x=>x.navigate).length,0);assert.ok(h.states.some(x=>typeof x==='string'&&x.includes('少し待って')));h.unmount();
});
test('account switch while waiting for admission cannot start an independent recovery',async()=>{
 const h=harness();h.window.confirm=()=>true;
 h.fetch=async url=>{if(String(url).endsWith('/admission')){h.setUser({id:'registered-other',is_anonymous:false});return Response.json({accepting:true})}return Response.json({code:'TEMPORARY_STATE_UNVERIFIABLE'},{status:409})};
 await h.mount('app/chat/page.tsx');await find(h.render('app/chat/page.tsx'),'古い状態を残して、独立した新しい会話を始める').props.onClick();
 assert.equal(h.sessionStorage.getItem('misaki-active-recovery-scope-v1'),null);assert.ok(!h.calls.includes('signOut'));h.unmount();
});

test('actual chat UI A9: incomplete response auto-recovers the exact pair and final free count, without resending', async () => {
  const h = harness(); const page = 'app/chat/page.tsx';
  h.client.from = () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { plan: 'free' }, error: null }) });
  let used = 19, sends = 0, checks = 0, saved;
  h.client.rpc = async () => ({ data: [{ message_count: used, remaining: 20 - used, is_premium: false }], error: null });
  h.window.setTimeout = (fn, ms) => ms === 6000 || ms === 3000 ? 1 : fn();
  h.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    if (url === '/api/chat') {
      sends++; used++;
      saved = { role: 'misaki', requestId: body.requestId, text: '保存済みの返事' };
      // HTTP headers arrived but JSON body was incomplete.
      return new Response('{"reply":', { status: 200 });
    }
    if (body.action === 'recoverPending') {
      checks++;
      assert.equal(body.pending.owner, 'a');
      assert.equal(body.pending.requestId, saved.requestId);
      return Response.json({ recoveredTurn: true, history: [{ role: 'user', requestId: saved.requestId, text: '新しい会話' }, saved],
        memory: [], relationshipPoints: 0, temporaryState: 'verified' });
    }
    return Response.json({ history: [], memory: [], relationshipPoints: 0, temporaryState: 'parent' });
  };
  await h.mount(page);
  let tree = h.render(page);
  const input = allElements(tree, x => x.type === 'input' && x.props.placeholder?.includes('美咲に'))[0];
  input.props.onChange({ target: { value: '新しい会話' } });
  tree = h.render(page);
  await allElements(tree, x => x.props?.className === 'sendButton')[0].props.onClick();
  tree = h.render(page);
  assert.equal(sends, 1); assert.equal(checks, 1);
  assert.equal(h.sessionStorage.getItem('misaki-pending-chat-turn'), null);
  assert.equal(h.sessionStorage.getItem('misaki-temporary-state-v1'), 'verified');
  assert.equal(h.states.filter(x => Array.isArray(x) && x.some(item => item?.text === saved.text)).length, 1);
  assert.ok(h.states.some(x => x?.count === 20));
  assert.equal(find(tree, '前の返信を確認する（追加消費なし）'), null);
  h.unmount();
});

test('actual chat UI A9: all three check transports fail, pending survives; later manual recovery at quota costs nothing', async () => {
  const h = harness(); const page = 'app/chat/page.tsx';
  h.client.from = () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { plan: 'free' }, error: null }) });
  let used = 19, sends = 0, checks = 0, saved, parent, pendingId;
  const recoveryDelays = [];
  h.setRecoveryTimer((fn, ms) => { recoveryDelays.push(ms); fn(); return 1; });
  h.client.rpc = async () => ({ data: [{ message_count: used, remaining: 20 - used, is_premium: false }], error: null });
  h.window.setTimeout = (fn, ms) => ms === 6000 || ms === 3000 ? 1 : fn();
  h.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    if (url === '/api/chat') {
      sends++; used++; pendingId = body.requestId; parent = body.temporaryState;
      saved = { role: 'misaki', requestId: pendingId, text: '保存済みの返事' };
      return new Response('{"reply":', { status: 200 });
    }
    if (body.action === 'recoverPending') {
      checks++;
      assert.equal(body.pending.owner, 'a');
      assert.equal(body.pending.requestId, pendingId);
      assert.equal(body.pending.temporaryState, parent);
      if (checks === 1 || checks === 3) throw Error('connection closed');
      if (checks === 2) return new Response('{"recoveredTurn":', { status: 200 });
      return Response.json({ recoveredTurn: true, history: [{ role: 'user', requestId: pendingId, text: '新しい会話' }, saved],
        memory: [], relationshipPoints: 0, temporaryState: 'verified' });
    }
    return Response.json({ history: [], memory: [], relationshipPoints: 0, temporaryState: 'parent' });
  };
  await h.mount(page);
  let tree = h.render(page);
  allElements(tree, x => x.type === 'input' && x.props.placeholder?.includes('美咲に'))[0].props.onChange({ target: { value: '新しい会話' } });
  tree = h.render(page);
  await allElements(tree, x => x.props?.className === 'sendButton')[0].props.onClick();
  tree = h.render(page);
  assert.equal(sends, 1); assert.equal(checks, 3); assert.equal(used, 20);
  assert.deepEqual(recoveryDelays.filter(ms => ms === 2000 || ms === 10000), [2000, 10000]);
  const pending = JSON.parse(h.sessionStorage.getItem('misaki-pending-chat-turn'));
  assert.equal(pending.requestId, pendingId); assert.equal(pending.temporaryState, parent);
  assert.ok(!h.states.some(x => Array.isArray(x) && x.some(item => item?.text === saved.text)));
  const recover = find(tree, '前の返信を確認する（追加消費なし）'); assert.ok(recover);
  await recover.props.onClick();
  tree = h.render(page);
  assert.equal(sends, 1); assert.equal(checks, 4); assert.equal(used, 20);
  assert.equal(h.sessionStorage.getItem('misaki-pending-chat-turn'), null);
  assert.equal(h.sessionStorage.getItem('misaki-temporary-state-v1'), 'verified');
  assert.equal(h.states.filter(x => Array.isArray(x) && x.some(item => item?.text === saved.text)).length, 1);
  assert.ok(h.states.some(x => x?.count === 20));
  assert.equal(find(tree, '前の返信を確認する（追加消費なし）'), null);
  h.unmount();
});
