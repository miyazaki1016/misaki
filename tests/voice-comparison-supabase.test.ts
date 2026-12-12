import assert from "node:assert/strict";
import { test } from "node:test";
import { createVoiceBatchRepository } from "../lib/voice-comparison-supabase.ts";
import { newStoredBatch } from "../lib/voice-comparison-store.ts";
test("database adapter uses singleton and revision filter and fails closed on missing row",async()=>{
  const calls:unknown[][]=[];
  const state=newStoredBatch("mock",1,{gemini:{calls:0,intervalMs:60000},groq:{calls:0,intervalMs:60000},cloudflare:{calls:0,intervalMs:60000}});
  let missing=false;
  const builder={select(...a:unknown[]){calls.push(["select",...a]);return calls.some(c=>c[0]==="update")?Promise.resolve({data:[],error:null}):this},eq(...a:unknown[]){calls.push(["eq",...a]);return this},single(){return Promise.resolve(missing?{error:true}:{data:{revision:0,state},error:null})},update(...a:unknown[]){calls.push(["update",...a]);return this}};
  const repo=createVoiceBatchRepository({from(t:string){calls.push(["from",t]);return builder}} as never);
  assert.equal((await repo.read()).runId,"mock");
  assert.equal(await repo.compareAndSet(0,{...state,revision:1}),false);
  assert.ok(calls.some(c=>c[0]==="eq"&&c[1]==="revision"&&c[2]===0));
  calls.length=0;missing=true;
  await assert.rejects(repo.read(),/state_unavailable/);
});
