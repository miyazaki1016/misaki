import assert from "node:assert/strict";
import {test} from "node:test";
import {runApprovedVoiceStep,voicePersonaHash} from "../lib/voice-comparison-runner.ts";
import {newStoredBatch,type BatchRepository} from "../lib/voice-comparison-store.ts";
test("runner rejects missing approval without network, and over-budget input before network",async()=>{
 let row=newStoredBatch("test",1,{gemini:{calls:1,intervalMs:60000},groq:{calls:0,intervalMs:60000},cloudflare:{calls:0,intervalMs:60000}});
 const repo:BatchRepository={async read(){return structuredClone(row)},async compareAndSet(rev,next){if(row.revision!==rev)return false;row=structuredClone(next);return true}};
 let n=0;const mock:typeof fetch=async()=>{n++;throw Error("unexpected")};
 await assert.rejects(runApprovedVoiceStep(repo,"persona",undefined,{gemini:"stub"},mock,()=>1000));
 const approval=JSON.stringify({runId:"test",expiresAt:2000,personaSha256:voicePersonaHash("persona"),providers:{gemini:{requestTokens:1,totalTokens:1},groq:{requestTokens:1,totalTokens:1},cloudflare:{requestTokens:1,totalTokens:1,neurons:1}}});
 assert.equal(await runApprovedVoiceStep(repo,"persona",approval,{gemini:"stub"},mock,()=>1000),"recorded");
 assert.equal(n,0);assert.deepEqual(row.blocked,["gemini"]);
});
