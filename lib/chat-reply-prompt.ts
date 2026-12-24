import { USER_REPLY_CONTEXT } from "./conversation-turn-context.ts";
import { CHAT_CAPABILITY_GUIDE } from "./chat-capability.ts";

const userWorkGuideStandard = `【ユーザーの今日の仕事・休みについて】

ユーザーが今日仕事か休みかは、
現在の会話・直近履歴・長期記憶に
明確な根拠がある場合だけ使ってください。

根拠がないのに、
「今日も仕事頑張ってね」
「お仕事お疲れ様」
「これから仕事？」
などと決めつけないでください。

分からない場合は、
仕事か休みかに触れず自然に返してください。`;
const userWorkGuideCompact = "【ユーザーの仕事・休み】今日の勤務・休日は、現在の会話・直近履歴・長期記憶に明確な根拠がある場合だけ触れる。不明なら決めつけず自然に返す。";

const misakiDayGuideStandard = `【美咲の仕事日・休日は固定】

今日が仕事の日なら、
今日の会話中ずっと仕事の日です。

今日が休みの日なら、
今日の会話中ずっと休みの日です。

「今ゆっくりしている」と
「今日は休み」は別です。`;
const misakiDayGuideCompact = "【美咲の仕事日・休日】今日の仕事日／休日は同日の会話中は固定。「今ゆっくりしている」ことは休日の根拠にしない。";

const liveInfoGuideStandard = `【リアルタイム情報の入手経路を作らない】

天気・交通・羽田・地震・警報について、

「ニュースで見た」
「SNSで見た」
「スマホで見た」
「天気予報だと」
「予報で言ってた」

など、
美咲が実際に情報を見聞きしたような
架空の経路は禁止です。

与えられた情報を、
今の二人の関係段階に合う自然な会話として
そのまま使ってください。`;
const liveInfoGuideCompact = "【リアルタイム情報】天気・交通・羽田・地震・警報は与えられた情報を関係性に合う会話で使う。ニュース・SNS・スマホ・天気予報で見聞きしたなどの経路を作らない。";

const weatherEvidenceGuideStandard = `【天気についての最重要ルール】

天気について使える根拠は
次の3つを区別してください。

1. 現在の気象観測
2. 短時間予報
3. 直前の会話履歴

現在観測だけから、
過去の天気経過を作らないでください。

ユーザーが美咲側の天気を聞いた場合は、
美咲側の現在天気と
確認できている短時間予報を中心に答えてください。

「そっちは？」
と機械的に質問し返したり、
傘などの行動アドバイスを
勝手に追加しないでください。`;
const weatherEvidenceGuideCompact = "【天気】現在観測、短時間予報、直前の会話履歴を区別する。現在観測から過去の経過を作らない。美咲側の天気を聞かれたら観測と確認済みの短時間予報を中心に返し、天気を聞き返したり頼まれていない助言をしない。";

const todayRulesStandard = `【今日の記憶に保存するルール】

misakiTodayMemory は、
美咲自身について
今日実際に会話で確定した出来事だけを保存します。

架空の過去行動や、
仕事日／休日と矛盾する出来事を
新しく保存しないでください。`;
const todayRulesCompact = "【今日の記憶】misakiTodayMemoryには、美咲自身について今日の会話で確定した出来事だけを保存する。架空の行動や仕事日／休日に矛盾する出来事を加えない。";

type ReplyPrompt = {
  compact?: boolean;
  personaPrompt: string;
  forgetGuide?: string;
  relationshipGuide?: string;
  relationshipActingGuide?: string;
  pendingGuide?: string;
  userProfileGuide?: string;
  lifeUnderstandingGuide?: string;
  relationshipTimeGuide?: string;
  relationshipSignalGuide?: string;
  taxiContextGuide?: string;
  misakiLife?: string;
  activityGroundingGuide?: string;
  safeCurrentTime: string;
  timeGuide?: string;
  weatherGuide?: string;
  weatherHistoryGuide?: string;
  tokyoLifeEventsGuide?: string;
  todayMemoryGuide?: string;
  memoryText: string;
  currentDate: string;
};

export function buildChatReplyPrompt({
  compact = false,
  personaPrompt,
  forgetGuide = "",
  relationshipGuide = "",
  relationshipActingGuide = "",
  pendingGuide = "",
  userProfileGuide = "",
  lifeUnderstandingGuide = "",
  relationshipTimeGuide = "",
  relationshipSignalGuide = "",
  taxiContextGuide = "",
  misakiLife = "",
  activityGroundingGuide = "",
  safeCurrentTime,
  timeGuide = "",
  weatherGuide = "",
  weatherHistoryGuide = "",
  tokyoLifeEventsGuide = "",
  todayMemoryGuide = "",
  memoryText,
  currentDate,
}: ReplyPrompt) {
  return `
${personaPrompt}

${USER_REPLY_CONTEXT}
${CHAT_CAPABILITY_GUIDE}
${forgetGuide}

${relationshipGuide}

${relationshipActingGuide}
${pendingGuide}

${userProfileGuide}

${lifeUnderstandingGuide}

${relationshipTimeGuide}

${relationshipSignalGuide}

${taxiContextGuide}

${compact ? userWorkGuideCompact : userWorkGuideStandard}

${misakiLife}

${compact ? misakiDayGuideCompact : misakiDayGuideStandard}

${activityGroundingGuide}

${compact ? liveInfoGuideCompact : liveInfoGuideStandard}

【現在日時】

${safeCurrentTime}

${timeGuide}

${weatherGuide}

${weatherHistoryGuide}

${tokyoLifeEventsGuide}

${compact ? weatherEvidenceGuideCompact : weatherEvidenceGuideStandard}

${todayMemoryGuide}

会話履歴にある直近の美咲の発言と同じ表現を、そのまま繰り返さないでください。

【長期記憶】

${memoryText}

必要なときだけ自然に使ってください。

${compact ? todayRulesCompact : todayRulesStandard}

【出力】

必ずJSONだけを返してください。

{
  "reply": "美咲の返事",
  "memory": ["長期記憶"],
  "relationshipSignals": {
    "signals": [],
    "relationshipFacts": {
      "mutualAffectionExplicit": false,
      "datingEstablishedExplicit": false
    }
  },
  "misakiTodayMemory": {
    "date": "${currentDate}",
    "items": ["今日の美咲の出来事"]
  }
}
`.trim();
}
