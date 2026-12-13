import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVoiceComparisonPlan } from "../lib/voice-comparison-plan.ts";
import { executeNextVoiceAttempt, attemptId, type BatchStore, type Attempt } from "../lib/voice-comparison-execution.ts";
test("analysis is a separate physical attempt and never runs without successful reply", async () => {
  const plan = buildVoiceComparisonPlan(1).slice(0,1);
  const states: Record<string,"pending"|"in_flight"|"succeeded"|"failed"|"uncertain"> = {};
  const seen:string[]=[];
  const store:BatchStore={
    async read(){return {states,blockedProviders:new Set(),remainingCalls:{gemini:2,groq:0,cloudflare:0}};},
    async claim(a){states[attemptId(a)]="in_flight";return true;},
    async finish(a,r){states[attemptId(a)]=r.outcome==="success"?"succeeded":"failed";},
    async markUncertain(a){states[attemptId(a)]="uncertain";}
  };
  const invoke=async(a:Attempt)=>{seen.push(a.kind);return {status:200,outcome:"success" as const};};
  assert.equal(await executeNextVoiceAttempt(plan,store,invoke),"recorded");
  assert.equal(await executeNextVoiceAttempt(plan,store,invoke),"recorded");
  assert.equal(await executeNextVoiceAttempt(plan,store,invoke),"idle");
  assert.deepEqual(seen,["reply","analysis"]);
});
test("failed claim never invokes and uncertain response is not automatically repeated",async()=>{
  const plan=buildVoiceComparisonPlan(1).slice(0,1);
  let claim=false;
  const states: Record<string,"uncertain">={};
  const store:BatchStore={
    async read(){return {states,blockedProviders:new Set(),remainingCalls:{gemini:1,groq:1,cloudflare:1}};},
    async claim(){return claim;},
    async finish(){throw Error("unexpected");},
    async markUncertain(a){states[attemptId(a)]="uncertain";}
  };
  let n=0;
  const invoke=async()=>{n++;throw Error("timeout");};
  assert.equal(await executeNextVoiceAttempt(plan,store,invoke),"claimed_elsewhere");
  assert.equal(n,0);claim=true;
  assert.equal(await executeNextVoiceAttempt(plan,store,invoke),"uncertain");
  assert.equal(await executeNextVoiceAttempt(plan,store,invoke),"idle");
  assert.equal(n,1);
});
test("retired candidate is not selected even when there are remaining calls",async()=>{
  const plan=buildVoiceComparisonPlan(1).filter(t=>t.candidate==="cloudflare-qwen");
  let calls=0;
  const store:BatchStore={
    async read(){return {states:{},blockedProviders:new Set(),remainingCalls:{gemini:1,groq:1,cloudflare:48}};},
    async claim(){throw Error("retired claim");},async finish(){throw Error("retired finish");},async markUncertain(){throw Error("retired uncertain");}
  };
  assert.equal(await executeNextVoiceAttempt(plan,store,async()=>{calls++;return {status:200,outcome:"success"};}),"idle");
  assert.equal(calls,0);
});
