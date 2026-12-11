const assert = require('node:assert/strict');
const { test } = require('node:test');
const { harness } = require('./helpers/canonical-harness.cjs');
const request = (arm, bearer = true) => new Request('https://example.test/api/internal/gemini-diagnostic?arm=' + arm, { method: 'POST', headers: bearer ? { Authorization: 'Bearer fixture' } : {} });
const env = { MISAKI_GROQ_VOICE_CHECK_OWNER_UID: 'account-a' };
test('diagnostic uses fixed synthetic input, one call per arm, no conversation or quota writes', async () => {
  const h = harness({ replyProviders: { env, gemini: () => Response.json({
    candidates: [{ content: { parts: [{ text: '{"reply":"こんにちは"}' }] } }],
    usageMetadata: { promptTokenCount: 9000, totalTokenCount: 9050 }
  }) } });
  const route = h.load('app/api/internal/gemini-diagnostic/route.ts');
  for (const arm of ['minimal', 'normal', 'alternate']) {
    const response = await route.POST(request(arm));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.arm, arm);
    assert.equal(result.status, 200);
    assert.equal(result.usage.prompt_tokens, 9000);
    assert.equal(result.model, arm === 'alternate' ? 'gemini-3.8-flash' : 'gemini-3.1-flash-lite');
    assert.equal(result.generated, true);
  }
  assert.equal(h.prompts.length, 3);
  assert.equal(h.prompts[0].systemInstruction, undefined);
  assert.ok(h.prompts[1].systemInstruction.parts[0].text.length > 30000);
  assert.deepEqual(h.prompts[0].contents, h.prompts[1].contents);
  assert.deepEqual(h.prompts[0].contents, h.prompts[2].contents);
  assert.equal(h.consumed, 0);
  assert.equal(h.rootState.history.length, 0);
});
test('authorization and validation precede generation; 429 is not retried or leaked', async () => {
  const h = harness({ replyProviders: { env, gemini: () => Response.json({ error: { status: 'RESOURCE_EXHAUSTED', message: 'secret fixture' } }, { status: 429 }) } });
  const route = h.load('app/api/internal/gemini-diagnostic/route.ts');
  assert.equal((await route.POST(request('minimal', false))).status, 401);
  assert.equal((await route.POST(request('invalid'))).status, 400);
  const result = await (await route.POST(request('minimal'))).json();
  assert.equal(result.status, 429);
  assert.equal(result.category, 'RESOURCE_EXHAUSTED');
  assert.equal(JSON.stringify(result).includes('secret fixture'), false);
  assert.equal(h.generated, 1);
  assert.equal(h.groqCalls.length, 0);
});
