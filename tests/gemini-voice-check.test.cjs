const assert = require('node:assert/strict');
const { test } = require('node:test');
const { harness } = require('./helpers/canonical-harness.cjs');

const env = { MISAKI_GROQ_VOICE_CHECK_OWNER_UID: 'account-a' };
const request = (prompt, bearer = true) => new Request(
  'https://example.test/api/internal/groq-voice-check?scenario=correction&variant=gemini&load=diverse&prompt=' + prompt,
  { method: 'POST', headers: bearer ? { Authorization: 'Bearer fixture' } : {} }
);
test('owner Gemini comparison uses same input and production JSON mode without writes', async () => {
  const h = harness({ replyProviders: { env, gemini: () => Response.json({
    candidates: [{ content: { parts: [{ text: '{"reply":"62歳だよね。"}' }] } }],
    usageMetadata: { promptTokenCount: 5500, candidatesTokenCount: 20, totalTokenCount: 5520 },
  }) } });
  const route = h.load('app/api/internal/groq-voice-check/route.ts');
  const standard = await route.POST(request('standard'));
  const relevant = await route.POST(request('relevant'));
  assert.equal(standard.status, 200); assert.equal(relevant.status, 200);
  const a = await standard.json(), b = await relevant.json();
  assert.equal(a.historyCount, 60); assert.ok(b.historyCount < 60);
  assert.equal(a.input, b.input); assert.equal(b.reply, '62歳だよね。');
  assert.equal(b.usage.input, 5500);
  assert.equal(h.generated, 2); assert.equal(h.groqCalls.length, 0);
  assert.equal(h.prompts[0].generationConfig.responseMimeType, 'application/json');
  assert.equal(h.prompts[0].generationConfig.responseSchema, undefined);
  assert.equal(h.prompts[0].contents.at(-1).parts[0].text, h.prompts[1].contents.at(-1).parts[0].text);
  assert.equal(h.rootState.history.length, 0); assert.equal(h.consumed, 0);
});
test('Gemini limit makes one attempt and rejects unauthorized callers', async () => {
  const h = harness({ replyProviders: { env, gemini: () => Response.json({}, { status: 429 }) } });
  const route = h.load('app/api/internal/groq-voice-check/route.ts');
  assert.equal((await route.POST(request('relevant', false))).status, 401);
  const response = await route.POST(request('relevant'));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).providerStatus, 429);
  assert.equal(h.generated, 1); assert.equal(h.groqCalls.length, 0);
});
