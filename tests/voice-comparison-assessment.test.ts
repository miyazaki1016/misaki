import assert from "node:assert/strict";
import {test} from "node:test";
import {blindBatch,finalizeMuseAssessment} from "../lib/voice-comparison-assessment.ts";
import {newStoredBatch} from "../lib/voice-comparison-store.ts";
import {buildVoiceComparisonPlan} from "../lib/voice-comparison-plan.ts";
import {attemptId} from "../lib/voice-comparison-execution.ts";
test("Muse blind labels do not reveal candidate; fatal rejects model despite missing trials",()=>{
 const row=newStoredBatch("test",1,{gemini:{calls:1,intervalMs:60000},groq:{calls:0,intervalMs:60000},cloudflare:{calls:0,intervalMs:60000}});
 const trial=buildVoiceComparisonPlan(1)[0];
 row.results[attemptId({trial,kind:"reply"})]={status:200,outcome:"success",text:"合成返答"};
 const a=blindBatch(row,"key");assert.equal(a.length,1);assert.deepEqual(Object.keys(a[0].card).sort(),["analysis","input","label","reply","scenario"]);
 assert.throws(()=>finalizeMuseAssessment(row,"key",[]));
 const s=finalizeMuseAssessment(row,"key",[{label:a[0].card.label,score:5,fatal:["ignored_memory_correction"],analysisPassed:false}]);
 assert.equal(s.find(x=>x.candidate===trial.candidate)?.eligibility,"rejected");
});
