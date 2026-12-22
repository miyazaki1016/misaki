const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { harness } = require('./helpers/canonical-harness.cjs');

async function scenario(kind) {
  let action;
  const h = harness({ anonymous: true, replyProviders: { gemini: async () => {
    if (action) { const run = action; action = undefined; await run(); }
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: '合成返信', memory: [], misakiTodayMemory: { items: [] } }) }] } }] });
  } } });
  const route = h.load('app/api/chat/route.ts'), history = h.load('app/api/persona/history/route.ts');
  const first = await route.POST(h.request({ message: '合成初回', requestId: randomUUID() }));
  assert.equal(first.status, 200);
  const prior = await first.json(), requestId = randomUUID();
  const before = h.temporaryRoots.get(h.user.id).revision;
  action = async () => {
    const op = await history.POST(h.request({ action: kind, temporaryState: prior.temporaryState }));
    assert.equal(op.status, 200);
    assert.notEqual(h.temporaryRoots.get(h.user.id).revision, before);
  };
  const response = await route.POST(h.request({ message: '合成第２回', requestId, temporaryState: prior.temporaryState }));
  return { h, response, requestId, prior };
}

test('#285 history renewal during generation retries only equivalent state; receipt saved', async () => {
  const { h, response, requestId } = await scenario('load');
  assert.equal(response.status, 200); assert.equal(h.generated, 2); assert.equal(h.refunded, 0);
  assert.equal(h.temporaryReceipts.has(requestId), true);
  assert.equal(h.calls.filter(c => c.name === 'complete_misaki_temporary_turn' && c.args.p_request_id === requestId).length, 2);
});

test('#285 clearHistory during generation really changes state; CAS must reject', async () => {
  const { h, response, requestId } = await scenario('clearHistory');
  assert.equal(response.status, 500); assert.equal(h.generated, 2); assert.equal(h.refunded, 1);
  assert.equal(h.temporaryReceipts.has(requestId), false);
  const state = await h.load('lib/canonical-state.ts').loadTemporaryRoot(h.user.id, null);
  assert.equal(state.history.length, 0);
});

test('#285 background analysis cannot invalidate a reserved turn; later idle write succeeds', async () => {
  let action;
  const h = harness({ anonymous: true, replyProviders: { gemini: async () => {
    if (action) { const run = action; action = undefined; await run(); }
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: '合成返信', memory: [], misakiTodayMemory: { items: [] } }) }] } }] });
  } } });
  const route = h.load('app/api/chat/route.ts'), canonical = h.load('lib/canonical-state.ts');
  const first = await (await route.POST(h.request({ message: '最初', requestId: randomUUID() }))).json();
  const before = h.temporaryRoots.get(h.user.id).revision;
  action = async () => {
    const current = await canonical.loadTemporaryRoot(h.user.id, first.temporaryState);
    assert.equal(await canonical.editTemporaryRootWhenIdle(h.user.id, { ...current, relationshipPoints: 9 }), false);
    assert.equal(h.temporaryRoots.get(h.user.id).revision, before);
  };
  const requestId = randomUUID();
  const second = await route.POST(h.request({ message: '次', requestId, temporaryState: first.temporaryState }));
  assert.equal(second.status, 200);
  assert.equal(h.generated, 2); assert.equal(h.refunded, 0); assert.ok(h.temporaryReceipts.has(requestId));
  const latest = await canonical.loadTemporaryRoot(h.user.id, null);
  assert.equal(await canonical.editTemporaryRootWhenIdle(h.user.id, { ...latest, relationshipPoints: 9 }), true);
  const saved = await canonical.loadTemporaryRoot(h.user.id, null);
  assert.equal(saved.relationshipPoints, 9); assert.equal(saved.history.length, 4);
});

test('#285 other tab wins a real competing turn; stale generated reply is never saved or silently returned', async () => {
  let action;
  const h = harness({ anonymous: true, replyProviders: { gemini: async () => {
    if (action) { const run = action; action = undefined; await run(); }
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: '合成返信', memory: [], misakiTodayMemory: { items: [] } }) }] } }] });
  } } });
  const route = h.load('app/api/chat/route.ts'), canonical = h.load('lib/canonical-state.ts');
  const first = await (await route.POST(h.request({ message: '最初', requestId: randomUUID() }))).json();
  const winner = randomUUID(), loser = randomUUID();
  action = async () => {
    const other = await route.POST(h.request({ message: '別タブ', requestId: winner, temporaryState: first.temporaryState }));
    assert.equal(other.status, 200);
  };
  const result = await route.POST(h.request({ message: '競合した側', requestId: loser, temporaryState: first.temporaryState }));
  assert.equal(result.status, 500); assert.equal(h.refunded, 1);
  assert.equal(h.temporaryReceipts.has(loser), false); assert.equal(h.temporaryReceipts.has(winner), true);
  const latest = await canonical.loadTemporaryRoot(h.user.id, null);
  assert.ok(latest.history.some(row => row.text === '別タブ'));
  assert.ok(!latest.history.some(row => row.text === '競合した側'));
  const replay = await route.POST(h.request({ message: '別タブ', requestId: winner, temporaryState: first.temporaryState }));
  assert.equal(replay.status, 200); assert.equal(h.refunded, 1); assert.equal(h.generated, 3);
});
