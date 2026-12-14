import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GLM_RETEST_EXPIRES_AT_UTC, glmRetestCases, isGlmRetestWindowOpen, runGlmRetestCase,
} from "../lib/glm-retest.ts";

const creds = { cloudflareToken: "stub", cloudflareAccount: "a".repeat(32) };
const okBody = (finish: string, content = '{"reply":"うん"}') => Response.json({
  choices: [{ finish_reason: finish, message: { content } }],
  usage: { prompt_tokens: 4976, completion_tokens: 1200, total_tokens: 6176 },
});

test("cases are the fixed 3 from the initial run", () => {
  assert.deepEqual(glmRetestCases.cap,
    { scenario: "daily", prompt: "relevant", load: "diverse", priorFailure: "finish_length" });
  assert.equal(glmRetestCases["timeout-1"].scenario, "daily");
  assert.equal(glmRetestCases["timeout-2"].scenario, "action");
});

test("expiry boundary", () => {
  const expiry = Date.parse(GLM_RETEST_EXPIRES_AT_UTC);
  assert.equal(isGlmRetestWindowOpen(expiry - 1), true);
  assert.equal(isGlmRetestWindowOpen(expiry), false);
});

test("cap case at 1200 sends max_tokens and reports finish_length without reply text", async () => {
  let body: any;
  const r = await runGlmRetestCase("cap", 1200, "persona-fixture", creds,
    async (_url, options) => { body = JSON.parse(String(options?.body)); return okBody("length", "partial"); });
  assert.equal(body.max_tokens, 1200);
  assert.equal(body.model, "@cf/zai-org/glm-4.7-flash");
  assert.equal(r.outcome, "failed");
  assert.equal(r.category, "finish_length");
  assert.equal(r.finishReason, "length");
  assert.equal(r.usage.outputTokens, 1200);
  assert.equal(r.replyLength, null);
  assert.equal(JSON.stringify(r).includes("partial"), false);
});

test("1800 rerun sends max_tokens 1800 and can succeed", async () => {
  let body: any;
  const r = await runGlmRetestCase("cap", 1800, "persona-fixture", creds,
    async (_url, options) => { body = JSON.parse(String(options?.body)); return okBody("stop"); });
  assert.equal(body.max_tokens, 1800);
  assert.equal(r.outcome, "success");
  assert.equal(r.replyLength, '{"reply":"うん"}'.length);
  assert.equal(JSON.stringify(r).includes("うん"), false);
});

test("429 becomes quota_stop", async () => {
  const r = await runGlmRetestCase("timeout-1", 1200, "p", creds,
    async () => new Response("{}", { status: 429 }));
  assert.equal(r.outcome, "quota_stop");
  assert.equal(r.status, 429);
});
