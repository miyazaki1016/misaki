import assert from "node:assert/strict";
import { test } from "node:test";
import { isReproWindowOpen, REPRO_EXPIRES_AT_UTC, reproOrder, runReproAnalysis, runReproControl, runReproReply } from "../lib/gemini-repro.ts";

const ok = (text: string) => Response.json({
  candidates: [{ content: { parts: [{ text }] } }],
  usageMetadata: { promptTokenCount: 8000, candidatesTokenCount: 50, totalTokenCount: 8050 },
});
const noSleep = async () => {};

test("order is D->F, F->D, D->F", () => {
  assert.deepEqual(reproOrder[1], ["control", "reply", "analysis"]);
  assert.deepEqual(reproOrder[2], ["reply", "analysis", "control"]);
  assert.deepEqual(reproOrder[3], ["control", "reply", "analysis"]);
});

test("reply sends production shape: no schema, no maxOutputTokens, multi-turn contents", async () => {
  let body: any;
  const { result, replyText } = await runReproReply(1, "stub", "persona-fixture", {
    sleep: noSleep,
    requestFetch: async (_url, options) => { body = JSON.parse(String(options?.body)); return ok('{"reply":"うん、休憩だね"}'); },
  });
  assert.equal(result.outcome, "success");
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].usage.prompt_tokens, 8000);
  assert.equal(replyText, "うん、休憩だね");
  assert.equal(body.generationConfig.responseSchema, undefined);
  assert.equal(body.generationConfig.maxOutputTokens, undefined);
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.ok(body.contents.length > 2);
  assert.ok(body.systemInstruction.parts[0].text.includes("persona-fixture"));
  // Reply text must not leak into the returned result.
  assert.equal(JSON.stringify(result).includes("うん、休憩だね"), false);
});

test("reply retries 503 up to 3 attempts with production waits, then fails", async () => {
  const waits: number[] = [];
  let calls = 0;
  const { result, replyText } = await runReproReply(1, "stub", "p", {
    sleep: async (ms) => { waits.push(ms); },
    requestFetch: async () => { calls++; return Response.json({ error: { status: "UNAVAILABLE" } }, { status: 503 }); },
  });
  assert.equal(calls, 3);
  assert.deepEqual(waits, [2000, 5000]);
  assert.equal(result.outcome, "failed");
  assert.equal(result.replyAvailable, false);
  assert.equal(replyText, null);
  assert.deepEqual(result.attempts.map((a) => a.category), ["UNAVAILABLE", "UNAVAILABLE", "UNAVAILABLE"]);
});

test("429 stops immediately without retry in every stage", async () => {
  let calls = 0;
  const fetch429 = async () => { calls++; return Response.json({}, { status: 429 }); };
  const reply = await runReproReply(2, "stub", "p", { sleep: noSleep, requestFetch: fetch429 });
  assert.equal(reply.result.outcome, "quota_stop");
  assert.equal(calls, 1);
  const analysis = await runReproAnalysis(2, "stub", "好き。", "うん", { sleep: noSleep, requestFetch: fetch429 });
  assert.equal(analysis.outcome, "quota_stop");
  assert.equal(calls, 2);
});

test("analysis sends the evidence schema", async () => {
  let body: any;
  const result = await runReproAnalysis(1, "stub", "好き。でも恋愛じゃない", "わかった", {
    sleep: noSleep,
    requestFetch: async (_url, options) => { body = JSON.parse(String(options?.body)); return ok('{"evidence":[]}'); },
  });
  assert.equal(result.outcome, "success");
  assert.ok(body.generationConfig.responseSchema);
  assert.equal(body.generationConfig.maxOutputTokens, undefined);
});

test("control is one filler diagnostic call", async () => {
  let body: any; let calls = 0;
  const result = await runReproControl(1, "stub", {
    requestFetch: async (_url, options) => { calls++; body = JSON.parse(String(options?.body)); return ok('{"reply":"こんにちは"}'); },
  });
  assert.equal(calls, 1);
  assert.equal(result.outcome, "success");
  assert.ok(body.systemInstruction.parts[0].text.length > 30000);
  assert.equal(body.contents.length, 1);
});

test("non-retryable HTTP error is not retried", async () => {
  let calls = 0;
  const { result } = await runReproReply(3, "stub", "p", {
    sleep: noSleep,
    requestFetch: async () => { calls++; return Response.json({}, { status: 400 }); },
  });
  assert.equal(calls, 1);
  assert.equal(result.outcome, "failed");
  assert.equal(result.attempts[0].category, "HTTP_ERROR");
});

test("hard-coded expiry closes the window at 2026-12-15T14:00:00Z", () => {
  const expiry = Date.parse(REPRO_EXPIRES_AT_UTC);
  assert.equal(REPRO_EXPIRES_AT_UTC, "2026-12-15T14:00:00Z");
  assert.equal(isReproWindowOpen(expiry - 1), true);
  assert.equal(isReproWindowOpen(expiry), false);
  assert.equal(isReproWindowOpen(expiry + 3600_000), false);
});
