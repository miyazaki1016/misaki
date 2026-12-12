import assert from "node:assert/strict";
import { test } from "node:test";
import { scenarios, relevantTerms, replySchema } from "../lib/voice-comparison-fixtures.ts";
import { voiceScenarios } from "../lib/voice-comparison-plan.ts";
test("existing six scenarios are shared by the batch and single trial",()=>{
  assert.deepEqual(Object.keys(scenarios),voiceScenarios);
  assert.deepEqual(Object.keys(relevantTerms),voiceScenarios);
  assert.match(scenarios.correction.memory,/62歳/);
  assert.match(scenarios.action.context,/送信は実行されていない/);
  assert.ok(replySchema.required.includes("reply"));
});
