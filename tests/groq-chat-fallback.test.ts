import assert from "node:assert/strict";
import { test } from "node:test";
import { generateGeminiJson } from "../lib/gemini-json-generator.ts";
import { generateGroqFallback, groqFallbackReason } from "../lib/groq-chat-fallback.ts";
import type { GeminiAttempt } from "../lib/gemini-usage-telemetry.ts";

const prompt = {
  systemInstruction: "人格1.0.0。JSONで回答してください。",
  contents: [{ role: "model" as const, parts: [{ text: "おかえり" }] }],
  userText: "ただいま",
};
const config = { apiKey: "test", model: "qwen/qwen3.8-27b" };

test("Groq is eligible only after Gemini transport failures or 5xx", async t => {
  const request = {
    ...prompt, apiKey: "test", classifyTransportFailures: true,
    transientRetryDelaysMs: [0, 0], timeoutRetryDelaysMs: [],
  };
  const mock = t.mock.method(globalThis, "fetch", async () => new Response("unavailable", { status: 503 }));
  const result = await generateGeminiJson(request);
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(groqFallbackReason(result), "gemini_503_all_attempts_failed");
  assert.equal(groqFallbackReason({ ...result, quotaFailure: true }), null);
  for (const status of [200, 400, 401, 403, 429]) {
    assert.equal(groqFallbackReason({ ...result, ok: status === 200, status }), null);
  }
});

test("Groq uses the same prompt and records response usage without returning reasoning", async t => {
  const rows: GeminiAttempt[] = [];
  const mock = t.mock.method(globalThis, "fetch", async (_url, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body));
    assert.deepEqual(request.messages, [
      { role: "system", content: prompt.systemInstruction },
      { role: "assistant", content: "おかえり" },
      { role: "user", content: prompt.userText },
    ]);
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content: '{"reply":"おかえり。"}', reasoning: "internal" } }],
      usage: { prompt_tokens: 120, completion_tokens: 20, total_tokens: 140 },
    });
  });
  assert.equal(await generateGroqFallback(prompt, { ...config, telemetrySink: row => { rows.push(row); } }),
    '{"reply":"おかえり。"}');
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(rows[0].total_tokens, 140);
  assert.equal(rows[0].success, true);
});

test("Groq rejects quota, timeout, empty replies and visible thinking", async t => {
  const outcomes = [
    () => new Response(null, { status: 429, headers: { "retry-after": "30" } }),
    () => { throw new DOMException("timeout", "TimeoutError"); },
    () => Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"reply":""}' } }] }),
    () => Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"reply":"<think>internal</think>"}' } }] }),
  ];
  const mock = t.mock.method(globalThis, "fetch", async () => outcomes.shift()!());
  const rows: GeminiAttempt[] = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(await generateGroqFallback(prompt, { ...config, telemetrySink: row => { rows.push(row); } }), null);
  }
  assert.equal(mock.mock.callCount(), 4);
  assert.deepEqual(rows.map(row => row.success), [false, false, false, false]);
  assert.equal(rows[0].retry_after, "30");
});

test("owner trial can request a strict schema and classify a JSON validation error without returning its contents", async t => {
  const schema = { type: "object", properties: { reply: { type: "string" } }, required: ["reply"], additionalProperties: false };
  const categories: string[] = [];
  const mock = t.mock.method(globalThis, "fetch", async (_url, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.response_format, { type: "json_schema", json_schema: { name: "misaki_reply", strict: true, schema } });
    return Response.json({ error: { code: "json_validate_failed", failed_generation: "private mock content" } }, { status: 400 });
  });
  assert.equal(await generateGroqFallback(prompt, {
    ...config, structuredSchema: schema, onProviderError: category => categories.push(category), telemetrySink: () => {},
  }), null);
  assert.deepEqual(categories, ["json_validation"]);
  assert.equal(mock.mock.callCount(), 1);
});
