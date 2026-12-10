const assert = require('node:assert/strict');
const { test } = require('node:test');
const { harness } = require('./helpers/canonical-harness.cjs');

const env = {
  GROQ_API_KEY: 'fixture',
  MISAKI_GROQ_FALLBACK_ENABLED: '1',
  MISAKI_GROQ_FALLBACK_MODEL: 'qwen/qwen3.8-27b',
};
const unavailable = () => new Response('unavailable', { status: 503 });
const groqReply = () => Response.json({
  choices: [{ finish_reason: 'stop', message: { content: '{"reply":"おかえり。"}' } }],
  usage: { prompt_tokens: 5400, completion_tokens: 20, total_tokens: 5420 },
});

test('three Gemini 503s trigger one Groq reply through chat saving and quota accounting', async () => {
  const h = harness({ replyProviders: { env, gemini: unavailable, groq: groqReply } });
  const route = h.load('app/api/chat/route.ts');
  const response = await route.POST(h.request());
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.reply, 'おかえり。');
  assert.equal(h.generated, 3);
  assert.equal(h.groqCalls.length, 1);
  assert.equal(h.groqCalls[0].messages[0].content, h.prompts[0].systemInstruction.parts[0].text);
  assert.equal(h.groqCalls[0].messages.at(-1).content, h.prompts[0].contents.at(-1).parts[0].text);
  assert.equal(h.consumed, 1);
  assert.equal(h.refunded, 0);
  assert.equal(h.rootState.history.at(-1).text, saved.reply);
  const observed = h.replyTelemetry.filter(row => row.reason);
  assert.equal(observed.length, 1);
  assert.equal(observed[0].reason, 'gemini_503_all_attempts_failed');
  assert.equal(observed[0].persona.versionCode, '1.0.0');
  assert.equal(observed[0].attempt.total_tokens, 5420);
  const replay = await route.POST(h.request());
  assert.equal((await replay.json()).reply, saved.reply);
  assert.equal(h.consumed, 1);
  assert.equal(h.groqCalls.length, 1);
});

for (const [label, gemini, groq, config, calls, status] of [
  ['Groq 429', unavailable, () => new Response(null, { status: 429, headers: {'retry-after': '60'} }), env, 1, 500],
  ['missing key', unavailable, groqReply, { ...env, GROQ_API_KEY: '' }, 0, 500],
  ['flag off', unavailable, groqReply, { ...env, MISAKI_GROQ_FALLBACK_ENABLED: '0' }, 0, 500],
  ['safety block', () => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }), groqReply, env, 0, 500],
  ['Gemini success', undefined, groqReply, env, 0, 200],
]) test(`chat route preserves save and refund behavior for ${label}`, async () => {
  const h = harness({ replyProviders: { env: config, gemini, groq } });
  const result = await h.load('app/api/chat/route.ts').POST(h.request());
  assert.equal(result.status, status);
  assert.equal(h.groqCalls.length, calls);
  assert.equal(h.consumed, 1);
  assert.equal(h.refunded, status === 500 ? 1 : 0);
  if (status === 500) {
    assert.equal(h.rootState.history.length, 0);
    assert.equal((await result.json()).code, 'REPLY_NOT_SAVED');
  }
  if (label === 'Groq 429') {
    const observed = h.replyTelemetry.find(row => row.reason);
    assert.equal(observed.attempt.http_status, 429);
    assert.equal(observed.attempt.retry_after, '60');
  }
});
