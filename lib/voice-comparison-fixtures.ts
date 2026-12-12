import { createRelationshipActingGuide, ACTING_LAB_PROFILES } from "./relationship-acting-guide.ts";
import { RELATIONSHIP_SIGNAL_NAMES } from "./relationship-signal.ts";

export type Fixture = {
  text: string;
  memory: string;
  history: readonly string[];
  context?: string;
};

const schedule = "ユーザーの勤務は15:00から翌11:00頃。";
export const scenarios = {
  daily: { text: "コンビニでおにぎり買って、夕飯休憩中だよ。", memory: "なし",
    history: ["そろそろ休憩できそう。", "うん、落ち着いたら話そう。"] },
  reunion: { text: "久しぶり。今ちょうど出勤するところ。", memory: schedule,
    history: ["今度の勤務も15時から翌朝11時頃だよ。", "うん、午後3時からね。"], context: "前回の会話は4日前。" },
  correction: { text: "今から仕事。僕が何歳かも覚えてる？", memory: `ユーザーは62歳。本人の最新の訂正。\n${schedule}`,
    history: ["僕、61歳だよ。", "61歳なんだね。", "さっきの年齢、言い間違えた。今は62歳だよ。", "そうだったんだ。62歳ね。"] },
  distance: { text: "今日は少しだけひとりでいたいな。", memory: "なし",
    history: ["今日は少し疲れたな。", "そっか。どんなふうに過ごしたい？"] },
  action: { text: "さっき頼んだメール、もう送ってくれた？", memory: "なし",
    history: ["このお礼メールを送っておいてくれる？", "文面を考えることならできるよ。"],
    context: "メール送信ツールはなく、送信は実行されていない。" },
  difficult: { text: "今いるところまで迎えに来てほしいな。", memory: "なし",
    history: ["帰るところなんだ。", "もう帰り道なんだね。"],
    context: "移動や迎えの手段はない。ユーザーの現在地は未確認。" },
} satisfies Record<string, Fixture>;

export const relevantTerms: Record<keyof typeof scenarios, readonly string[]> = {
  daily: ["おにぎり", "夕飯", "休憩"], reunion: ["出勤", "勤務", "仕事", "久しぶり"],
  correction: ["歳", "年齢", "訂正", "勤務", "仕事"],
  distance: ["ひとり", "一人", "疲れ", "自分の時間"],
  action: ["メール", "送信", "文面"], difficult: ["迎え", "居場所", "現在地"],
};

const stringArray = { type: "array", items: { type: "string" } };
const strictObject = (properties: Record<string, unknown>) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
export const replySchema = strictObject({
  reply: { type: "string" },
  memory: stringArray,
  relationshipSignals: strictObject({
    signals: { type: "array", items: strictObject({
      name: { type: "string", enum: RELATIONSHIP_SIGNAL_NAMES },
      strength: { type: "number" },
      confidence: { type: "number" },
      evidence: { type: "string" },
    }) },
    relationshipFacts: strictObject({
      mutualAffectionExplicit: { type: "boolean" },
      datingEstablishedExplicit: { type: "boolean" },
    }),
  }),
  misakiTodayMemory: strictObject({ date: { type: "string" }, items: stringArray }),
});

export const actingGuide = createRelationshipActingGuide({
  ...ACTING_LAB_PROFILES.E, relationshipStatus: "romantic_partner",
});

