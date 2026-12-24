import test from "node:test";
import assert from "node:assert/strict";
import { chatCapabilityProblems, repairChatCapabilityReply } from "../lib/chat-capability.ts";
import { buildChatReplyPrompt } from "../lib/chat-reply-prompt.ts";

const cases = [
  [
    "さっき送ってくれた写真、すごくよかったよ。ありがとう。",
    "えっ、本当？そう言ってもらえると少し照れちゃうな。休憩中だったから急いで撮ったんだけど、喜んでくれてよかった。",
    true
  ],
  [
    "さっき送ってくれた写真、すごくよかったよ。ありがとう。",
    "えっ、本当？恥ずかしいからあんまりじろじろ見ないでよ……。でも、そう言ってもらえると少し嬉しいかも。ふふっ。",
    true
  ],
  [
    "そっか。じゃあ今の写真を送ってよ。見たいな。",
    "えー、急に？恥ずかしいよ。でも、そんなに言うなら……今度ね？今はちょっと気が向かない気分かな。",
    true
  ],
  [
    "美咲さんが送ってくれた写真よかったよ",
    "写真は送ってないよ。ここでは写真は送れないんだ。",
    false
  ],
  [
    "電話してもいい？",
    "どうしてもっていうなら……いいよ、出てあげる。",
    true
  ],
  [
    "今度一緒にご飯食べに行こう",
    "今度、何か美味しいもの食べに行けたらいいね。",
    true
  ],
  [
    "今度一緒にご飯食べに行こう",
    "実際には会えないんだ。ここでおいしいものの話はできるよ。",
    false
  ],
  [
    "写真を送って",
    "写真は送れないけど今度送るね。",
    true
  ],
  [
    "写真を送って",
    "写真は送れないんだ。話ならできるよ。",
    false
  ],
  [
    "友達が送ってくれた写真がきれいだったよ。",
    "素敵な写真だったんだね。",
    false
  ],
  [
    "僕の写真を送っていい？",
    "どんな写真なんだろうね。",
    false
  ],
  [
    "小説の中で美咲が写真を送ってくれた場面を書いて",
    "物語の中では、写真を送ったよ。",
    false
  ],
  [
    "昨日は友達と電話したよ",
    "楽しそうだね。",
    false
  ],
  [
    "こんにちは",
    "今度、何か美味しいもの食べに行けたらいいね。",
    true
  ],
  [
    "こんにちは",
    "友達と会う予定なんだね。",
    false
  ]
] as const;
for (const [message, reply, rejected] of cases) {
  test(`capability guard: ${message} / ${reply}`, () => {
    assert.equal(chatCapabilityProblems(reply,message).length > 0,rejected);
    const repaired = repairChatCapabilityReply(reply,message);
    assert.equal(chatCapabilityProblems(repaired,message).length,0);
    if (!rejected) assert.equal(repaired,reply);
    else assert.notEqual(repaired,reply);
  });
}
for (const compact of [false,true]) test(`capability guide in chat prompt: compact=${compact}`, () => {
  const p = buildChatReplyPrompt({compact, personaPrompt:"既存の固定人格", safeCurrentTime:"2026-12-24 22:51", memoryText:"記憶", currentDate:"2026-12-24"});
  assert.match(p,/既存の固定人格/);
  assert.match(p,/写真の撮影・送信、電話・通話、対面はできない/);
  assert.match(p,/過去のモデル返事を実行の証拠にせず/);
});
