import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVoiceComparisonPlan, nextVoiceTrial } from "../lib/voice-comparison-plan.ts";

test("one complete pass and formal three-pass plan share stable trial IDs", () => {
  const quick = buildVoiceComparisonPlan(1);
  const full = buildVoiceComparisonPlan(3);
  assert.equal(quick.length, 60);
  assert.equal(full.length, 180);
  assert.equal(new Set(full.map(t => t.id)).size, 180);
  assert.deepEqual(full.slice(0, 60), quick);
  assert.ok(full.every(t => t.load === "diverse"));
  for (const candidate of new Set(full.map(t => t.candidate))) {
    assert.equal(full.filter(t => t.candidate === candidate).length, 36);
  }
});
test("resume never repeats terminal or uncertain trials; shared provider stop covers both models", () => {
  const plan = buildVoiceComparisonPlan(1);
  const states = { [plan[0].id]: "succeeded", [plan[1].id]: "failed", [plan[2].id]: "uncertain" } as const;
  assert.equal(nextVoiceTrial(plan, states, new Set(["cloudflare"]))?.id, plan[5].id);
  assert.equal(nextVoiceTrial(plan, { [plan[0].id]: "in_flight" }, new Set()), undefined);
  assert.equal(nextVoiceTrial(plan, {}, new Set(["gemini", "groq", "cloudflare"])), undefined);
});
