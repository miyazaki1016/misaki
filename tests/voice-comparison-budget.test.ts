import assert from "node:assert/strict";
import {test} from "node:test";
import {readApprovedBudget,allowsVoiceRequest,estimatedReservation} from "../lib/voice-comparison-budget.ts";
import {newStoredBatch} from "../lib/voice-comparison-store.ts";
const row=newStoredBatch("test",1,{gemini:{calls:2,intervalMs:60000},groq:{calls:2,intervalMs:60000},cloudflare:{calls:2,intervalMs:60000}});
const p={runId:"test",expiresAt:2000,personaSha256:"hash",providers:{gemini:{requestTokens:8000,totalTokens:16000},groq:{requestTokens:8000,totalTokens:16000},cloudflare:{requestTokens:8000,totalTokens:16000,neurons:1000}}};
test("approval is bound to run, persona, lifetime and aggregate budget",()=>{
 assert.throws(()=>readApprovedBudget(undefined,row,"hash",1000));
 assert.throws(()=>readApprovedBudget(JSON.stringify(p),row,"other",1000));
 assert.throws(()=>readApprovedBudget(JSON.stringify(p),row,"hash",2000));
 assert.throws(()=>readApprovedBudget(JSON.stringify({...p,providers:{...p.providers,groq:{requestTokens:8000,totalTokens:7999}}}),row,"hash",1000));
 assert.equal(readApprovedBudget(JSON.stringify(p),row,"hash",1000).runId,"test");
});
test("large inputs are blocked before dispatch and reserve includes completion",()=>{
 const i={systemInstruction:"あ".repeat(3000),contents:[],userText:"合成"};
 assert.ok(estimatedReservation(i)>9000);
 assert.equal(allowsVoiceRequest(p,"groq",i),false);
 assert.equal(allowsVoiceRequest(p,"groq",{...i,systemInstruction:"短い"}),true);
});

test("verified input upper bound applies only to the exact model and serialized input",async()=>{
 const {inputFingerprint,cloudflareReservation}=await import("../lib/voice-comparison-budget.ts");
 const input={systemInstruction:"あ".repeat(4000),contents:[],userText:"合成"};
 const q={...p,verifiedInputs:{[inputFingerprint("groq-a",input)]:{candidate:"groq-a" as const,inputTokensUpperBound:6000,evidence:"verified tokenizer version + template"}}};
 assert.equal(allowsVoiceRequest(q,"groq",input,"groq-a"),true);
 assert.equal(allowsVoiceRequest(q,"groq",input,"groq-b"),false);
 assert.equal(allowsVoiceRequest(q,"groq",{...input,userText:"変更"},"groq-a"),false);
 assert.equal(cloudflareReservation(8000),82);
});
test("GET approval availability reports expired and malformed approval without enabling requests",async()=>{
 const {approvalAvailability}=await import("../lib/voice-comparison-budget.ts");
 assert.equal(approvalAvailability("1",JSON.stringify(p),row,1000),null);
 assert.equal(approvalAvailability("1",JSON.stringify(p),row,2000),"approval_expired");
 assert.equal(approvalAvailability("1",undefined,row,1000),"approval_missing");
 assert.equal(approvalAvailability("0",JSON.stringify(p),row,1000),"disabled");
 assert.equal(approvalAvailability("1","null",row,1000),"approval_invalid");
 assert.equal(approvalAvailability("1",JSON.stringify({...p,runId:"different"}),row,1000),"approval_invalid");
});
