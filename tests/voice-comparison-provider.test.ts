import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRelationshipEvidence, runVoiceComparisonProvider, comparisonModels } from "../lib/voice-comparison-provider.ts";
const input = {systemInstruction:"synthetic", contents: [], userText:"合成"};
const credentials = {gemini:"stub", groq:"stub", cloudflareToken:"stub", cloudflareAccount:"a".repeat(32)};
const turn = {requestId:"synthetic", message:"好き。でも恋愛じゃない", reply:"わかった", savedAt:"2026-12-12T00:00:00Z"};
test("all five models use exactly one mocked request; missing credential makes none", async () => {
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
  assert.deepEqual((await compareRelationshipEvidence("cloudflare-qwen",turn,credentials,mock('{"evidence":[]}'))).evidence,[]);
  assert.equal((await compareRelationshipEvidence("groq-b",turn,credentials,mock('{"reply":"うん"}'))).outcome,"failed");
});
