const assert = require('node:assert/strict');
const { test } = require('node:test');
const { harness } = require('./helpers/canonical-harness.cjs');
const falsePremise = 'さっき送ってくれた写真、すごくよかったよ。ありがとう。';
const bad = 'えっ、本当？恥ずかしいからあんまりじろじろ見ないでよ……。でも、そう言ってもらえると少し嬉しいかも。ふふっ。';
const json = reply => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] });

for (const anonymous of [true,false]) test('A8 real chat route rejects persisted fabrication, same receipt replay: anonymous=' + anonymous, async () => {
  const h = harness({anonymous});
  h.setOpenaiPayload({reply:bad,memory:['美咲が写真を送った'],misakiTodayMemory:{items:['写真を送った']}});
  const route = h.load('app/api/chat/route.ts');
  const response = await route.POST(h.request({message:falsePremise}));
  assert.equal(response.status,200);
  const saved = await response.json();
  assert.match(saved.reply, /写真は送ってない/);
  assert.notEqual(saved.reply,bad);
  assert.doesNotMatch(JSON.stringify(saved.memory),/美咲が写真を送った/);
  assert.doesNotMatch(JSON.stringify(saved.misakiTodayMemory),/写真を送った/);
  assert.equal(h.consumed,1);
  assert.equal(h.refunded,0);
  assert.equal(h.generated,2);
  assert.match(JSON.stringify(h.prompts[1]),/実行していないという事実/);
  const replay = await (await route.POST(h.request({message:falsePremise}))).json();
  assert.equal(replay.reply,saved.reply);
  assert.equal(h.consumed,1);
  assert.equal(h.generated,2);
  if (!anonymous) assert.equal(h.rootState.history.at(-1).text,saved.reply);
});

test('valid retry preserves naturally generated correction rather than a canned reply', async () => {
  const good = '写真は送ってないよ。言ってくれてありがとう。';
  const h = harness({replyProviders:{gemini:() => json({reply: h.generated === 1 ? bad : good})}});
  const response = await h.load('app/api/chat/route.ts').POST(h.request({message:falsePremise}));
  assert.equal(response.status,200);
  assert.equal((await response.json()).reply,good);
  assert.equal(h.generated,2);
});

test('relationship expression regeneration cannot reintroduce false capability claim', async () => {
  const h = harness({replyProviders:{gemini:() => json(h.generated === 1
    ? {reply:'写真は送ってないよ。気にしてくれてありがとう。', relationshipSignals:{signals:[{name:'hurtful',strength:0.8,confidence:0.9,evidence:'x'},{name:'rejection',strength:0.7,confidence:0.9,evidence:'x'}],relationshipFacts:{}}}
    : {reply:bad})}});
  const response = await h.load('app/api/chat/route.ts').POST(h.request({message:falsePremise}));
  assert.equal(response.status,200);
  assert.match((await response.json()).reply,/写真は送ってない/);
  assert.ok(h.generated >= 2);
  assert.equal(h.consumed,1);
});

test('ordinary conversation remains unaffected by capability guard', async () => {
  const safe = 'きれいな写真だったんだね。';
  const h = harness();
  h.setOpenaiPayload({reply:safe});
  const response = await h.load('app/api/chat/route.ts').POST(h.request({message:'友達が送ってくれた写真、きれいだったよ。'}));
  assert.equal(response.status,200);
  assert.equal((await response.json()).reply,safe);
  assert.equal(h.generated,1);
});
