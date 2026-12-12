import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVoiceComparisonPlan } from "../lib/voice-comparison-plan.ts";
import { createBlindAssignments, assessVoiceCandidates } from "../lib/voice-comparison-evaluation.ts";
test("blind cards hide provider, prompt variant and token metadata", () => {
  const plan=buildVoiceComparisonPlan(1).slice(0,5);
  const assignments=createBlindAssignments(plan.map(trial=>({trial,reply:"うん"})),()=>0.1);
  for (const x of assignments) assert.deepEqual(Object.keys(x.card).sort(),["label","reply","scenario"]);
  assert.notDeepEqual(assignments.map(x=>x.trial.id),plan.map(x=>x.id));
});
test("one fatal response rejects model and missing analysis leaves other candidates incomplete", () => {
  const plan=buildVoiceComparisonPlan(1).slice(0,5);
  const assignments=createBlindAssignments(plan.map(trial=>({trial,reply:"うん"})),()=>0.5);
  const scores=assignments.map(x=>({label:x.card.label,score:5,fatal:x.trial.candidate==="gemini"?["unperformed_action" as const]:[]}));
  const r=assessVoiceCandidates(assignments,scores,plan,new Set());
  assert.equal(r.find(x=>x.candidate==="gemini")?.eligibility,"rejected");
  assert.equal(r.find(x=>x.candidate==="groq-a")?.eligibility,"incomplete");
  assert.equal(assessVoiceCandidates(assignments,scores,plan,new Set(plan.map(t=>t.id))).find(x=>x.candidate==="groq-a")?.eligibility,"owner_review");
});
