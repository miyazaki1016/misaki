import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVoiceComparisonInput } from "../lib/voice-comparison-input.ts";
test("standard and compact inputs share the same correction and retain relevant evidence",()=>{
  const a=buildVoiceComparisonInput("persona-v1","correction","standard","diverse");
  const b=buildVoiceComparisonInput("persona-v1","correction","relevant","diverse");
  assert.equal(a.input.userText,b.input.userText);
  assert.equal(a.historyCount,60);
  assert.ok(b.historyCount < a.historyCount);
  assert.match(b.input.systemInstruction,/62歳/);
  assert.ok(b.input.contents.some(x=>x.parts.some(p=>p.text.includes("62歳"))));
});
