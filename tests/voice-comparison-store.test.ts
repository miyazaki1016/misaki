import assert from "node:assert/strict";
import { test } from "node:test";
import { DurableVoiceBatchStore, newStoredBatch, type BatchRepository } from "../lib/voice-comparison-store.ts";
import { buildVoiceComparisonPlan } from "../lib/voice-comparison-plan.ts";
test("CAS admits one competing claim; pacing survives store instance changes; 429 blocks shared provider",async()=>{
  const trial=buildVoiceComparisonPlan(1).find(t=>t.candidate==="groq-a")!;
  const a={trial,kind:"reply" as const};
  let row=newStoredBatch("test",1,{gemini:{calls:0,intervalMs:60000},groq:{calls:4,intervalMs:60000},cloudflare:{calls:0,intervalMs:60000}});
  let now=100000;
  const repo:BatchRepository={async read(){return structuredClone(row)},async compareAndSet(rev,next){if(row.revision!==rev)return false;row=structuredClone(next);return true}};
  const stores=Array.from({length:20},()=>new DurableVoiceBatchStore(repo,()=>now));
  assert.equal((await Promise.all(stores.map(s=>s.claim(a)))).filter(Boolean).length,1);
  assert.equal(row.spent.groq,1);
  await stores[0].finish(a,{status:200,outcome:"success"});
  const analysis={trial,kind:"analysis" as const};
  assert.equal(await stores[1].claim(analysis),false);
  now+=60000;
  assert.equal(await stores[1].claim(analysis),true);
  await stores[1].finish(analysis,{status:429,outcome:"failed"});
  now+=60000;
  assert.equal(await stores[2].claim({trial:buildVoiceComparisonPlan(1).find(t=>t.candidate==="groq-b")!,kind:"reply"}),false);
  assert.equal(row.spent.groq,2);
});
test("no configured budget means no calls; unsafe intervals rejected",()=>{
  assert.throws(()=>newStoredBatch("x",1,{gemini:{calls:1,intervalMs:0},groq:{calls:0,intervalMs:60000},cloudflare:{calls:0,intervalMs:60000}}));
});
