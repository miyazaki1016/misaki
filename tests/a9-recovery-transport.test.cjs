const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/canonical-harness.cjs');

for (const anonymous of [true, false]) test("A9 recovery response timing leaves committed reply and counters unchanged: anonymous=" + anonymous, async () => {
  const h = harness({ anonymous }), chat = h.load('app/api/chat/route.ts'), api = h.load('app/api/persona/history/route.ts');
  const pending = { owner: h.user.id, requestId: 'ab9289d2-80b2-458a-b989-cc0640ef0a1e', message: 'こんにちは', temporaryState: null };
  const absent = await api.POST(h.request({ action: 'recoverPending', pending }));
  assert.equal((await absent.json()).recoveredTurn, false);
  assert.equal(h.generated, 0); assert.equal(h.consumed, 0); assert.equal(h.refunded, 0);
  assert.match(absent.headers.get('Server-Timing'), /auth;dur=\d+\.\d, recovery;dur=\d+\.\d, request;dur=\d+\.\d/);
  const saved = await (await chat.POST(h.request())).json();
  const before = [h.consumed, h.refunded, h.generated, h.calls.length];
  for (let i = 0; i < 3; i++) {
    const response = await api.POST(h.request({ action: 'recoverPending', pending }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Content-Type'), 'application/json');
    assert.match(response.headers.get('Server-Timing'), /^auth;dur=\d+\.\d, recovery;dur=\d+\.\d, request;dur=\d+\.\d$/);
    const body = await response.json();
    assert.equal(body.recoveredTurn, true);
    assert.equal(body.history.find(x => x.role === 'misaki' && x.requestId === pending.requestId).text, saved.reply);
    assert.deepEqual([h.consumed, h.refunded, h.generated, h.calls.length], before);
  }
  const invalid = await api.POST(h.request({action:'recoverPending', pending:{...pending, owner:'other'}}));
  assert.equal(invalid.status,409);
  assert.deepEqual([h.consumed,h.refunded,h.generated,h.calls.length],before);
});
