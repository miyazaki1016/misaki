import assert from "node:assert/strict";
import { test } from "node:test";
import { deduplicateGroqVoiceHistory, expandGroqVoiceFixture, selectGroqVoiceRelevantHistory } from "../lib/groq-voice-load-fixture.ts";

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

test("deduplication keeps correction evidence, recent exchanges and non-identical older replies", () => {
  const evidence = ["61歳。", "うん。", "訂正、62歳。", "了解。"];
  const repeated = ["散歩した。", "いいね。"];
  const distinct = ["散歩した。", "どこへ？"];
  const recent = Array.from({ length: 6 }, () => repeated).flat();
  const full = [...evidence, ...repeated, ...distinct, ...recent];
  assert.deepEqual(deduplicateGroqVoiceHistory(full, evidence.length), [...evidence, ...distinct, ...recent]);
});

test("diverse history fills 60 messages without exact repeated exchanges", () => {
  const evidence = ["61歳だよ。", "61歳なんだね。", "訂正する、62歳。", "62歳だね。"];
  const current = "本人が62歳に訂正。\n勤務は15時から。";
  const diverse = expandGroqVoiceFixture(evidence, current, true);
  const repeated = expandGroqVoiceFixture(evidence, current);
  assert.equal(diverse.history.length, 60);
  assert.deepEqual(diverse.history.slice(0, evidence.length), evidence);
  assert.equal(diverse.memory, repeated.memory);
  assert.deepEqual(deduplicateGroqVoiceHistory(diverse.history, evidence.length), diverse.history);
});

test("relevant history retains the evidence, matching older exchanges and recent eight exchanges", () => {
  const evidence = ["61歳。", "うん。", "訂正、62歳。", "了解。"];
  const relevant = ["勤務は15時から。", "午後から出勤ね。"];
  const irrelevant = ["散歩した。", "いいね。"];
  const recent = Array.from({ length: 8 }, (_, i) => [`話題${i}`, `返事${i}`]).flat();
  const full = [...evidence, ...irrelevant, ...relevant, ...recent];
  assert.deepEqual(selectGroqVoiceRelevantHistory(full, evidence.length, ["勤務", "歳"]),
    [...evidence, ...relevant, ...recent]);
  assert.deepEqual(selectGroqVoiceRelevantHistory(evidence, evidence.length, ["歳"]), evidence);
});
