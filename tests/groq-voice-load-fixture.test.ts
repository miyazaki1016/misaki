import assert from "node:assert/strict";
import { test } from "node:test";
import { expandGroqVoiceFixture } from "../lib/groq-voice-load-fixture.ts";

test("long Groq fixture fills 60 history messages and 30 memories while preserving correction evidence", () => {
  const history = ["61歳だよ。", "61歳なんだね。", "訂正するよ。62歳。", "62歳だね。"];
  const current = "本人の最新の訂正は62歳。\n勤務は15時から。";
  const first = expandGroqVoiceFixture(history, current);
  assert.equal(first.history.length, 60);
  assert.deepEqual(first.history.slice(0, 4), history);
  assert.equal(first.memory.split("\n").length, 30);
  assert.deepEqual(first.memory.split("\n").slice(-2), ["・本人の最新の訂正は62歳。", "・勤務は15時から。"]);
  assert.deepEqual(first, expandGroqVoiceFixture(history, current));
});
