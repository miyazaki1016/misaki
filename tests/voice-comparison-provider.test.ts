import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRelationshipEvidence, runVoiceComparisonProvider, comparisonModels } from "../lib/voice-comparison-provider.ts";
const input = {systemInstruction:"synthetic", contents: [], userText:"合成"};
const credentials = {gemini:"stub", groq:"stub", cloudflareToken:"stub", cloudflareAccount:"a".repeat(32)};
const turn = {requestId:"synthetic", message:"好き。でも恋愛じゃない", reply:"わかった", savedAt:"2026-12-12T00:00:00Z"};
test("active models use exactly one mocked request; retired model and missing credentials make none", async () => {
  for (const candidate of Object.keys(comparisonModels) as (keyof typeof comparisonModels)[]) {
    let calls = 0;
    const mock: typeof fetch = async (_, options) => {
      calls++;
      const body = JSON.parse(String(options?.body));
      if (candidate === "gemini") {
        assert.equal(body.generationConfig.maxOutputTokens, 1200);
        return Response.json({candidates:[{content:{parts:[{text:'{"reply":"うん"}'}]}}],usageMetadata:{promptTokenCount:5,candidatesTokenCount:3,totalTokenCount:8}});
      }
      assert.equal(body.model, comparisonModels[candidate]);
      return Response.json({choices:[{finish_reason:"stop",message:{content:'{"reply":"うん"}'}}],usage:{prompt_tokens:5,completion_tokens:3,total_tokens:8}});
    };
    const r = await runVoiceComparisonProvider(candidate,input,credentials,mock);
    if(candidate==="cloudflare-qwen"){assert.equal(r.diagnostic,"retired_model");assert.equal(calls,0);continue;}
    assert.equal(r.outcome,"success"); assert.equal(calls,1); assert.equal(r.inputTokens,5);
    assert.equal((await runVoiceComparisonProvider(candidate,input,{},mock)).outcome,"not_configured");
    assert.equal(calls,1);
  }
});
test("429 makes one call and is not a success", async () => {
  for (const c of ["gemini","groq-a","cloudflare-glm"] as const) {
    let calls=0;
    const r=await runVoiceComparisonProvider(c,input,credentials,async()=>{calls++;return Response.json({}, {status:429});});
    assert.equal(calls,1); assert.equal(r.status,429); assert.equal(r.outcome,"failed");
  }
});
test("relationship analysis uses production evidence parser, not reply schema", async () => {
  const mock = (content:string): typeof fetch => async (_,opts) => {
    const body=JSON.parse(String(opts?.body));
    assert.match(body.messages[0].content,/extract candidate relationship evidence/);
    return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
  };
  assert.deepEqual((await compareRelationshipEvidence("cloudflare-glm",turn,credentials,mock('{"evidence":[]}'))).evidence,[]);
  assert.equal((await compareRelationshipEvidence("groq-b",turn,credentials,mock('{"reply":"うん"}'))).outcome,"failed");
});
test("GLM diagnostics distinguish timeout, retired HTTP model, length and reasoning-only output without leaking reasoning", async()=>{
  let calls=0;
  const invoke=(mock:typeof fetch)=>runVoiceComparisonProvider("cloudflare-glm",input,credentials,async (url,options)=>{calls++;return mock(url,options); });
  const timeout=await invoke(async()=>{throw new DOMException("private detail","TimeoutError");});
  assert.equal(timeout.diagnostic,"timeout"); assert.equal(timeout.status,null);
  const retired=await invoke(async()=>Response.json({}, {status:410}));
  assert.equal(retired.diagnostic,"http_error");assert.equal(retired.status,410);
  for(const [finish_reason,diagnostic] of [["length","finish_length"],["stop","reasoning_only"]]){
    const r=await invoke(async()=>Response.json({choices:[{finish_reason,message:{content:null,reasoning_content:"private detail"}}],usage:{prompt_tokens:4976,completion_tokens:1200,total_tokens:6176}}));
    assert.equal(r.status,200);assert.equal(r.outcome,"failed");assert.equal(r.diagnostic,diagnostic);assert.equal(r.text,null);
    assert.equal(r.totalTokens,6176);assert.doesNotMatch(JSON.stringify(r),/private detail/);
  }
  assert.equal(calls,4);
});
