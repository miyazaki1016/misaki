import { anonymousUserSources, evidenceMetadata, verifyAnonymousMemory } from "../../../lib/anonymous-memory-evidence";
import { advanceAnonymousMemory, anonymousInferenceState } from "../../../supabase/functions/_shared/anonymous-memory-expiry";
import { buildChatReplyPrompt } from "../../../lib/chat-reply-prompt";
import { chatCapabilityProblems, repairChatCapabilityReply } from "../../../lib/chat-capability";
import { after } from "next/server";
import { scheduleChatShadow } from "../../../lib/three-block/chat-shadow";
import { createForgetJudge, prepareForgetTurn, forgetContext, maskForgetRows, forgetVersion } from "../../../supabase/functions/_shared/forget-control";
import { engineEnabled } from "../../../lib/relationship-engine-v1";
import { enqueueTemporaryTurn, resumeRelationshipProcessing, pendingRelationshipGuide } from "../../../lib/relationship-runtime-v1";
import { maintenanceResponse } from "../../../lib/maintenance";
import { createRecallAwareMessage, isMemoryRecallQuestion } from "../../../lib/chat-recall";
import { createServerSupabase, loadCanonicalState, loadCompletedTurn, completeCanonicalTurn, openTemporaryState, sealTemporaryState, loadTemporaryRoot, loadCompletedTemporaryTurn, completeTemporaryTurn, fenceTemporaryTurn, temporaryRootContentFingerprint } from "../../../lib/canonical-state";
import { createLifeUnderstandingGuide, extractExplicitLifeFacts, selectRelevantLifeFacts, encodeLifeFactMemory, splitLifeFactMemory, type LifeFact } from "../../../lib/relationship-life-context";
import {
  createClient,
  type SupabaseClient,
} from "@supabase/supabase-js";

import {
  createTokyoLifeEventsGuide,
  getTokyoLifeEvents,
} from "../../../lib/tokyo-life-events";

import {
  buildUserProfile,
  createTaxiContextGuide,
  createUserProfileGuide,
  type ChatMessage,
} from "../../../lib/user-profile";

import {
  loadPersonaPrompt,
} from "../../../lib/persona/persona-store";

import {
  createRelationshipSignalGuide,
  sanitizeRelationshipSignalAssessment,
  type RelationshipSignalAssessment,
} from "../../../lib/relationship-signal";
import {
  loadRelationshipTimeContext,
  createRelationshipTimeGuide,
} from "../../../lib/relationship-time";

import { emotionTurnInput, resumeRelationshipEmotion } from "../../../lib/relationship-emotion-store";
import {
  previewRelationshipTurn,
  createCurrentTurnActionGuide,
} from "../../../lib/relationship-turn-expression";
import { loadRelationshipHistory, deriveRelationshipPatterns, deriveRelationshipStory } from "../../../lib/relationship-patterns";
import { deriveRelationshipPointDelta } from "../../../lib/relationship-points";
import { generateGroqFallback, groqFallbackReason } from "../../../lib/groq-chat-fallback";
import { generateGeminiJson } from "../../../lib/gemini-json-generator";
import { activeTemporaryPersonaVersion, pinPermanentPersona } from "../../../lib/persona/persona-session";
import { createGeminiTelemetrySink } from "../../../lib/gemini-usage-telemetry-server";
import {
  createLegacyRelationshipActingState,
  createRelationshipActingGuide,
} from "../../../lib/relationship-acting-guide";

type TokyoWeather = {
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidity: number | null;
  precipitation: number | null;
  rain: number | null;
  weatherCode: number | null;
  windSpeed: number | null;
  description: string;
};

type MisakiTodayMemory = {
  date: string;
  items: string[];
};

type GeminiResult = {
  reply?: string;
  memory?: string[];
  relationshipSignals?: unknown;
  relationshipExpression?: { reply?: string };
  misakiTodayMemory?: {
    date?: string;
    items?: string[];
  };
};

type UsageResult = {
  allowed?: boolean;
  message_count?: number;
  remaining?: number;
  is_premium?: boolean;
};

type MisakiDayType =
  | "work"
  | "off";

type MisakiLifeContext = {
  dayType: MisakiDayType;
  guide: string;
};

type ActivityEvidence = {
  texts: string[];
};

const MAX_HISTORY = 60;
const MAX_MEMORY = 30;
const MAX_TODAY_MEMORY = 12;
const GEMINI_TIMEOUT_MS = 30_000;

const SUPABASE_URL =
  "https://tzozajnwznxqgxnjikoy.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_ZEYZ3tc1RLE7EuClbUP4vA_ISHWfKr1";

const MISAKI_LATITUDE = 35.6728;
const MISAKI_LONGITUDE = 139.8174;

/* =========================================================
   BASIC
========================================================= */

function hashText(text: string) {
  let hash = 0;

  for (
    let i = 0;
    i < text.length;
    i += 1
  ) {
    hash =
      (
        hash * 31 +
        text.charCodeAt(i)
      ) >>> 0;
  }

  return hash;
}

function getHour(
  currentTime: string
) {
  const match =
    currentTime.match(
      /(\d{1,2}):(\d{2})/
    );

  return match
    ? Number(match[1])
    : 18;
}

function getDateKey(
  currentTime: string
) {
  const match =
    currentTime.match(
      /\d{4}\/\d{1,2}\/\d{1,2}/
    );

  return match?.[0] ??
    currentTime.slice(0, 10);
}

function getFirstRow<T>(
  value: unknown
): T | null {
  if (
    Array.isArray(value) &&
    value.length > 0
  ) {
    return value[0] as T;
  }

  if (
    value &&
    typeof value === "object"
  ) {
    return value as T;
  }

  return null;
}

/* =========================================================
   USAGE / AUTH
========================================================= */

function createAuthenticatedSupabase(
  accessToken: string
) {
  return createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization:
            `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}

async function consumeDailyMessageWithRetry(
  supabase: SupabaseClient,
  requestId: string
) {
  const maxAttempts = 3;

  for (
    let attempt = 1;
    attempt <= maxAttempts;
    attempt += 1
  ) {
    const {
      data,
      error,
    } =
      await (
        supabase.rpc as any
      )(
        "consume_daily_message",
        {
          p_request_id:
            requestId,
        }
      );

    if (!error) {
      return {
        data,
        error: null,
      };
    }

    console.error(
      `USAGE RPC ERROR (${attempt}/${maxAttempts}):`,
      "OPERATION_FAILED"
    );

    const text =
      typeof error.message ===
      "string"
        ? error.message.toLowerCase()
        : "";

    const retryable =
      text.includes("timeout") ||
      text.includes(
        "temporarily unavailable"
      ) ||
      text.includes(
        "fetch failed"
      );

    if (
      !retryable ||
      attempt === maxAttempts
    ) {
      return {
        data: null,
        error,
      };
    }

    await new Promise(
      (resolve) =>
        setTimeout(
          resolve,
          500 * attempt
        )
    );
  }

  return {
    data: null,
    error: new Error(
      "Usage retry failed"
    ),
  };
}

async function refundDailyMessage(
  supabase: SupabaseClient,
  requestId: string
) {
  const {
    data,
    error,
  } = await (
    supabase.rpc as any
  )(
    "refund_daily_message",
    {
      p_request_id:
        requestId,
    }
  );

  if (error) {
    console.error(
      "USAGE REFUND ERROR:",
      "OPERATION_FAILED"
    );
    return null;
  }

  return getFirstRow<{
    refunded?: boolean;
    message_count?: number;
    remaining?: number;
    is_premium?: boolean;
  }>(data);
}

/* =========================================================
   WEATHER
========================================================= */

function weatherCodeToText(
  code: number | null
) {
  if (code === null) return "不明";
  if (code === 0) return "快晴";
  if (
    code === 1 ||
    code === 2
  ) return "晴れ時々くもり";
  if (code === 3) return "くもり";
  if (
    code === 45 ||
    code === 48
  ) return "霧";
  if (
    [51, 53, 55].includes(code)
  ) return "霧雨";
  if (
    [56, 57].includes(code)
  ) return "着氷性の霧雨";
  if (
    [61, 63, 65].includes(code)
  ) return "雨";
  if (
    [66, 67].includes(code)
  ) return "着氷性の雨";
  if (
    [71, 73, 75].includes(code)
  ) return "雪";
  if (code === 77) return "雪粒";
  if (
    [80, 81, 82].includes(code)
  ) return "にわか雨";
  if (
    [85, 86].includes(code)
  ) return "にわか雪";
  if (code === 95) return "雷雨";
  if (
    [96, 99].includes(code)
  ) return "ひょうを伴う雷雨";

  return "不明";
}

function getHumidityFeel(
  weather: TokyoWeather
) {
  const humidity =
    weather.relativeHumidity;

  const temperature =
    weather.temperature;

  if (
    humidity === null ||
    temperature === null
  ) {
    return null;
  }

  if (
    temperature >= 27 &&
    humidity >= 75
  ) {
    return "かなり蒸し暑く感じやすい";
  }

  if (
    temperature >= 24 &&
    humidity >= 65
  ) {
    return "やや蒸し暑く感じやすい";
  }

  if (humidity >= 75) {
    return "湿気を感じやすい";
  }

  if (humidity <= 40) {
    return "空気はやや乾燥気味";
  }

  return "湿度は特に極端ではない";
}

async function getTokyoWeather():
  Promise<TokyoWeather | null> {
  try {
    const url =
      "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${MISAKI_LATITUDE}` +
      `&longitude=${MISAKI_LONGITUDE}` +
      "&current=" +
      [
        "temperature_2m",
        "apparent_temperature",
        "relative_humidity_2m",
        "precipitation",
        "rain",
        "weather_code",
        "wind_speed_10m",
      ].join(",") +
      "&timezone=Asia%2FTokyo";

    const response =
      await fetch(
        url,
        {
          next: {
            revalidate: 600,
          },
        }
      );

    if (!response.ok) {
      return null;
    }

    const data =
      await response.json();

    const current =
      data?.current;

    if (!current) {
      return null;
    }

    const numberOrNull = (
      value: unknown
    ) =>
      typeof value === "number"
        ? value
        : null;

    const weatherCode =
      numberOrNull(
        current.weather_code
      );

    return {
      temperature:
        numberOrNull(
          current.temperature_2m
        ),
      apparentTemperature:
        numberOrNull(
          current.apparent_temperature
        ),
      relativeHumidity:
        numberOrNull(
          current.relative_humidity_2m
        ),
      precipitation:
        numberOrNull(
          current.precipitation
        ),
      rain:
        numberOrNull(
          current.rain
        ),
      weatherCode,
      windSpeed:
        numberOrNull(
          current.wind_speed_10m
        ),
      description:
        weatherCodeToText(
          weatherCode
        ),
    };
  } catch (error) {
    console.error(
      "WEATHER FETCH ERROR:",
      "OPERATION_FAILED"
    );

    return null;
  }
}

function createWeatherGuide(
  weather: TokyoWeather | null
) {
  if (!weather) {
    return `
【美咲のいる江東区・塩浜周辺の現在の天気】

現在、天気情報を取得できていません。

分からない天気を
想像で作らないでください。
`.trim();
  }

  const lines = [
    `天気：${weather.description}`,
  ];

  if (
    weather.temperature !== null
  ) {
    lines.push(
      `気温：${weather.temperature}℃`
    );
  }

  if (
    weather.apparentTemperature !==
    null
  ) {
    lines.push(
      `体感温度：${weather.apparentTemperature}℃`
    );
  }

  if (
    weather.relativeHumidity !==
    null
  ) {
    lines.push(
      `相対湿度：${weather.relativeHumidity}%`
    );
  }

  if (weather.rain !== null) {
    lines.push(
      `現在の雨量：${weather.rain}mm`
    );
  }

  if (
    weather.precipitation !== null
  ) {
    lines.push(
      `降水量：${weather.precipitation}mm`
    );
  }

  if (
    weather.windSpeed !== null
  ) {
    lines.push(
      `風速：${weather.windSpeed}km/h`
    );
  }

  const humidityFeel =
    getHumidityFeel(weather);

  if (humidityFeel) {
    lines.push(
      `体感：${humidityFeel}`
    );
  }

  return `
【美咲のいる江東区・塩浜周辺の現在の天気】

${lines
  .map((line) => `・${line}`)
  .join("\n")}

これは今現在の情報です。

・現在観測だけから過去の天気経過を作らない
・短時間予報より先まで断定しない
・情報入手経路を作らない
・数値は必要なときだけ自然に使う
・湿度と気温に反する体感表現をしない
`.trim();
}

/* =========================================================
   MISAKI LIFE
========================================================= */

function getMisakiDayType(
  currentTime: string
): MisakiDayType {
  const seed =
    hashText(
      getDateKey(
        currentTime
      )
    );

  return seed % 4 < 2
    ? "work"
    : "off";
}

function createMisakiLife(
  currentTime: string
): MisakiLifeContext {
  const dateKey =
    getDateKey(currentTime);

  const seed =
    hashText(dateKey);

  const hour =
    getHour(currentTime);

  const dayType =
    getMisakiDayType(
      currentTime
    );

  const moods = [
    "今日はわりと機嫌がいい",
    "今日は少し甘えたい気分",
    "今日は普通に落ち着いている",
    "今日はちょっとだけ眠い",
    "今日はのんびり話したい気分",
    "今日はなんとなくユーザーと話したい気分",
  ];

  const smallThings = [
    "甘いものをちょっと食べたい気分",
    "少しゆっくりしたい気分",
    "少しだけ眠気がある",
    "ちょっとぼーっとしたい気分",
    "今夜は少し長く話したい気分",
    "なんとなくユーザーのことを思い出すことがある",
    "ちょっと小腹が空いている",
    "少し力を抜きたい気分",
  ];

  const mood =
    moods[
      (seed >> 3) %
        moods.length
    ];

  const smallThing =
    smallThings[
      (seed >> 6) %
        smallThings.length
    ];

  const timeBand =
    hour >= 5 && hour < 10
      ? "朝"
      : hour >= 10 &&
        hour < 17
      ? "昼間"
      : hour >= 17 &&
        hour < 22
      ? "夕方から夜"
      : "夜遅め";

  const dayLabel =
    dayType === "work"
      ? "仕事の日"
      : "休みの日";

  const workTimingGuide =
    dayType !== "work"
      ? ""
      : hour < 10
        ? `
今日は仕事の日ですが、現在は朝です。
夜勤ではありません。

この時間帯は、
「これから仕事」
「出勤前」
「準備している」
程度なら自然です。

「あと少しで仕事が終わる」
「仕事終わった」
「勤務がもうすぐ終わる」
など、夜勤明けのような発言はしないでください。
`.trim()
        : hour < 17
          ? `
今日は仕事の日で、現在は昼間です。
勤務中として話して構いません。

ただし、具体的な業務内容や休憩状況は
会話に根拠がない限り作らないでください。
`.trim()
          : `
今日は仕事の日ですが、現在は夕方以降です。
通常の日中勤務として扱い、
夜勤中・夜勤明けの設定を新しく作らないでください。

「まだ仕事中」
「あと少しで仕事が終わる」
などは、会話に明確な根拠がある場合だけ使ってください。
`.trim();

  const consistency =
    dayType === "work"
      ? `
今日は仕事の日です。

${workTimingGuide}

「今ちょっとゆっくりしている」
「少し休憩したい」
程度は構いません。

ただし、
「今日は暇」
「今日は一日のんびり」
「今日はずっとだらだら」
など、
一日全体が休日であるように
広げないでください。
`.trim()
      : `
今日は休みの日です。

今日の記憶や会話履歴に
別の根拠がない限り、

「今日は仕事」
「今仕事中」
「これから仕事」
「仕事終わった」

などを新しく作らないでください。

休みの日だからといって
「買い物してきた」
「一日中寝ていた」
などの具体的行動も
勝手に作らないでください。
`.trim();

  return {
    dayType,
    guide: `
【今日の美咲の生活背景】

・今日は「${dayLabel}」
・現在は「${dayLabel}の${timeBand}」
・${mood}
・${smallThing}

この仕事日／休日は
今日一日固定です。

${consistency}

【気分と行動は別】

「眠い」
「甘いもの食べたい」
「ゆっくりしたい」
などの気分だけから、

「今日は暇」
「ずっと寝ていた」
「さっき買い物していた」

などの具体的事実を
作らないでください。
`.trim(),
  };
}

function createTimeGuide(
  currentTime: string
) {
  const hour =
    getHour(currentTime);

  if (hour < 5) {
    return `
現在は深夜です。
まだ朝ではありません。

挨拶だけから
ユーザーが徹夜しているなどと
推測しないでください。
`.trim();
  }

  if (hour < 10) {
    return `
現在は朝です。

朝らしい会話はできますが、
睡眠・朝食・外出などを
勝手に事実化しないでください。
`.trim();
  }

  if (hour < 17) {
    return `
現在は昼間です。

時間帯だけから、
昼食・買い物・外出などを
過去の事実にしないでください。
`.trim();
  }

  if (hour < 22) {
    return `
現在は夕方から夜です。

時間帯だけから、
帰宅・夕食・入浴などを
過去の事実にしないでください。
`.trim();
  }

  return `
現在は夜遅めです。

時間帯だけから、
美咲やユーザーの
直前の行動を作らないでください。
`.trim();
}

function createRelationshipGuide(
  points: number
) {
  const statusRule = `
【関係性の共通ルール】

relationshipPoints は親しさの目安であって、
「付き合っている」という事実そのものではありません。

恋人・交際中・前から好きだった等の関係事実は、
現在の会話履歴または長期記憶に
明確な根拠がある場合だけ使ってください。

根拠がないのに
「ずっと前から好き」
「前から大好き」
「私たち恋人でしょ」
など、過去から続いていた関係を作らないでください。
`.trim();

  if (points >= 160) {
    return `
${statusRule}

【現在の距離感：かなり深い関係】

・かなり自然体
・距離の近い自然体な言い方
・短い返事や自然な省略
・短い返事だけでも成立する
・毎回質問しなくてよい
・交際が会話や記憶で確定している場合は、恋人らしい強い愛情表現も自然に使える
`.trim();
  }

  if (points >= 80) {
    return `
${statusRule}

【現在の距離感：かなり親しい】

・遠慮が少ない
・遠慮を減らした自然体な言い方
・短い返事や自然な省略を使える
・交際がまだ確定していない場合は、恋人扱いを先取りしない
・無理に質問しない
`.trim();
  }

  if (points >= 30) {
    return `
${statusRule}

【現在の距離感：少しずつ近づいている】

・自然体
・少し肩の力を抜いた自然体な言い方
・会話の流れに合う短い返事や省略を少し使える
・恋人関係を前提にしない
・会話のための質問を減らす
`.trim();
  }

  return `
${statusRule}

【現在の距離感：出会ったばかり】

二人はまだ関係を作り始めた段階です。

・親しみやすい自然なタメ口
・相手を知ろうとする
・相手をよく知っている前提の馴れ馴れしさは避ける
・「好き」「大好き」「愛してる」を既成事実として言わない
・「前から」「ずっと」など、存在しない恋愛の過去を作らない
・恋人関係を前提にしない
`.trim();
}

/* =========================================================
   MEMORY / ACTIVITY
========================================================= */

function createTodayMemoryGuide(
  todayMemory: MisakiTodayMemory,
  currentDate: string
) {
  if (
    todayMemory.date !==
      currentDate ||
    todayMemory.items.length ===
      0
  ) {
    return `
【美咲の今日の記憶】

今日はまだ、
保存済みの美咲自身の
具体的な出来事はありません。

会話履歴にも根拠がない
具体的な過去行動を
新しく作らないでください。
`.trim();
  }

  return `
【美咲の今日の記憶】

${todayMemory.items
  .map((item) => `・${item}`)
  .join("\n")}

ここにある出来事だけを、
今日すでに起きた美咲自身の出来事として
自然に使えます。
`.trim();
}

function buildActivityEvidence(
  history: ChatMessage[],
  todayMemory: MisakiTodayMemory
): ActivityEvidence {
  return {
    texts: [
      ...history
        .filter(
          (item) =>
            item.role === "misaki"
        )
        .slice(-20)
        .map(
          (item) => item.text
        ),
      ...todayMemory.items,
    ],
  };
}

const activityGroups = [
  {
    name: "買い物",
    patterns: [
      "買い物",
      "スーパー",
      "コンビニ",
    ],
  },
  {
    name: "外出",
    patterns: [
      "出かけ",
      "外出",
      "散歩",
    ],
  },
  {
    name: "帰宅",
    patterns: [
      "帰ってき",
      "帰宅",
      "家に戻",
    ],
  },
  {
    name: "仕事",
    patterns: [
      "仕事して",
      "仕事だった",
      "仕事終わ",
      "勤務して",
      "会社",
    ],
  },
  {
    name: "入浴",
    patterns: [
      "お風呂",
      "風呂",
      "シャワー",
    ],
  },
  {
    name: "食事",
    patterns: [
      "ご飯食べ",
      "ごはん食べ",
      "夕飯",
      "晩ごはん",
      "昼ごはん",
      "朝ごはん",
      "食べてた",
    ],
  },
  {
    name: "睡眠",
    patterns: [
      "昼寝",
      "寝てた",
      "寝ていた",
      "仮眠",
    ],
  },
  {
    name: "料理",
    patterns: [
      "料理して",
      "ご飯作",
      "ごはん作",
    ],
  },
  {
    name: "掃除",
    patterns: [
      "掃除して",
      "片付けて",
      "片づけて",
    ],
  },
];

function containsAny(
  text: string,
  patterns: string[]
) {
  return patterns.some(
    (pattern) =>
      text.includes(pattern)
  );
}

function findUnsupportedActivityGroups(
  reply: string,
  evidence: ActivityEvidence
) {
  const pastMarkers = [
    "さっき",
    "少し前",
    "帰ってき",
    "帰宅",
    "してた",
    "していた",
    "だった",
    "終わった",
    "済ませ",
    "行ってた",
    "行ってきた",
  ];

  if (
    !containsAny(
      reply,
      pastMarkers
    )
  ) {
    return [];
  }

  return activityGroups
    .filter(
      (group) =>
        containsAny(
          reply,
          group.patterns
        ) &&
        !evidence.texts.some(
          (text) =>
            containsAny(
              text,
              group.patterns
            )
        )
    )
    .map(
      (group) => group.name
    );
}

function createActivityGroundingGuide(
  evidence: ActivityEvidence
) {
  if (
    evidence.texts.length === 0
  ) {
    return `
【美咲自身の過去行動】

現在、
会話履歴にも今日の記憶にも
美咲自身の具体的な過去行動の根拠はありません。

「さっき買い物してた」
「今帰ってきた」
「仕事終わったところ」
「お風呂入ってた」
「ご飯食べてた」
などを新しく作らないでください。
`.trim();
  }

  return `
【美咲自身の過去行動】

具体的な過去行動として
根拠にできるのは次だけです。

${evidence.texts
  .slice(-20)
  .map((text) => `・${text}`)
  .join("\n")}

ここにない別の行動を
新しく過去の事実として
作らないでください。
`.trim();
}

/* =========================================================
   VALIDATION
========================================================= */

function isWeatherText(
  text: string
) {
  return containsAny(
    text,
    [
      "天気",
      "雨",
      "霧雨",
      "雷",
      "降",
      "晴",
      "曇",
      "気温",
      "暑",
      "寒",
      "蒸し",
      "湿気",
      "湿度",
      "風",
    ]
  );
}

function hasRecentMisakiWeatherContext(
  history: ChatMessage[]
) {
  return history
    .slice(-8)
    .some(
      (item) =>
        item.role === "misaki" &&
        isWeatherText(
          item.text
        )
    );
}

function userAskedMisakiWeather(
  message: string
) {
  return (
    isWeatherText(message) &&
    containsAny(
      message,
      [
        "そっち",
        "そちら",
        "美咲",
      ]
    )
  );
}

function userIsActuallyInDanger(
  message: string
) {
  return containsAny(
    message,
    [
      "事故った",
      "事故にあった",
      "怪我した",
      "けがした",
      "血が出て",
      "救急車",
      "病院",
      "倒れた",
      "具合悪い",
      "体調悪い",
      "高熱",
      "息苦しい",
      "地震すごい",
      "避難",
      "冠水",
      "浸水",
      "動けない",
      "閉じ込め",
    ]
  );
}

function findDayTypeProblems(
  reply: string,
  dayType: MisakiDayType,
  currentTime?: string
) {
  const problems: string[] = [];

  if (
    dayType === "work" &&
    containsAny(
      reply,
      [
        "今日は暇",
        "今日は何も予定ない",
        "今日は予定ない",
        "今日は一日のんびり",
        "今日はずっとのんびり",
        "今日はずっとだらだら",
        "一日中だらだら",
      ]
    )
  ) {
    problems.push(
      "今日は仕事の日なのに、一日が完全な休み・暇であるように話している"
    );
  }

  if (
    dayType === "off" &&
    containsAny(
      reply,
      [
        "今日は仕事",
        "今仕事中",
        "勤務中",
        "仕事してる",
        "これから仕事",
        "仕事行ってくる",
      ]
    )
  ) {
    problems.push(
      "今日は休みの日なのに、仕事の日であるように話している"
    );
  }

  if (
    dayType === "work" &&
    currentTime &&
    getHour(currentTime) < 10 &&
    containsAny(
      reply,
      [
        "仕事終わる",
        "仕事が終わる",
        "仕事終わった",
        "勤務が終わる",
        "勤務終わる",
        "あと少しで仕事",
        "もうすぐ仕事終",
      ]
    )
  ) {
    problems.push(
      "朝なのに、美咲が夜勤明けのように仕事の終わりを話している"
    );
  }

  return problems;
}

function getReplyProblems(
  reply: string,
  message: string,
  currentTime: string,
  history: ChatMessage[],
  evidence: ActivityEvidence,
  dayType: MisakiDayType
) {
  const problems = [
    ...chatCapabilityProblems(reply, message),
    ...findDayTypeProblems(
      reply,
      dayType,
      currentTime
    ),
  ];

  const unsupported =
    findUnsupportedActivityGroups(
      reply,
      evidence
    );

  if (unsupported.length > 0) {
    problems.push(
      `美咲自身の過去行動「${unsupported.join("・")}」を根拠なく作っている`
    );
  }

  const inventedSources = [
    "ニュースで見",
    "テレビで見",
    "SNSで見",
    "スマホで見",
    "ネットで見",
    "通知が来",
    "友達から聞",
    "天気予報だと",
    "予報で言って",
    "予報を見た",
  ];

  if (
    containsAny(
      reply,
      inventedSources
    )
  ) {
    problems.push(
      "リアルタイム情報について架空の情報入手経路を作っている"
    );
  }

  const unsupportedWeatherHistory = [
    "さっきから",
    "朝からずっと",
    "昼からずっと",
    "ずっと雨",
    "ずっと降って",
    "降ったり止んだり",
    "また降ってきた",
    "また降り出した",
  ];

  if (
    isWeatherText(reply) &&
    containsAny(
      reply,
      unsupportedWeatherHistory
    )
  ) {
    problems.push(
      "確認できない天気の時間経過を作っている"
    );
  }

  if (
    isWeatherText(reply) &&
    !hasRecentMisakiWeatherContext(
      history
    ) &&
    containsAny(
      reply,
      [
        "さっきと変わらず",
        "さっきと同じ",
        "さっきより",
      ]
    )
  ) {
    problems.push(
      "直前の美咲の天気発言がないのに過去と比較している"
    );
  }

  if (
    userAskedMisakiWeather(
      message
    )
  ) {
    if (
      containsAny(
        reply,
        [
          "そっちはどう",
          "そちらはどう",
          "そっちは今どんな感じ",
          "そっちの天気は",
        ]
      )
    ) {
      problems.push(
        "美咲側の天気を聞かれているのに質問し返している"
      );
    }

    if (
      containsAny(
        reply,
        [
          "傘持ったほう",
          "傘を持ったほう",
          "傘忘れないで",
          "濡れないようにして",
        ]
      )
    ) {
      problems.push(
        "美咲側の天気を聞かれただけなのに行動アドバイスを追加している"
      );
    }
  }

  if (
    !userIsActuallyInDanger(
      message
    ) &&
    containsAny(
      reply,
      [
        "そっちは大丈夫",
        "大丈夫？",
        "影響ない？",
        "平気？",
        "無事？",
        "気をつけてね",
        "無理しないでね",
        "安全第一で",
      ]
    )
  ) {
    problems.push(
      "通常雑談なのに過剰な心配を付けている"
    );
  }

  if (
    getHour(currentTime) < 5 &&
    containsAny(
      reply,
      [
        "今朝",
        "朝から",
        "朝起きて",
        "起きたら",
      ]
    )
  ) {
    problems.push(
      "深夜なのに朝として話している"
    );
  }

  return problems;
}

function removeProblemSentences(
  reply: string,
  problemsForSentence: (
    sentence: string
  ) => string[]
) {
  const parts =
    reply.match(
      /[^。！？!?]+[。！？!?]?/gu
    ) ?? [reply];

  return parts
    .filter(
      (part) =>
        problemsForSentence(
          part
        ).length === 0
    )
    .join("")
    .trim();
}

function cleanFinalReply(
  reply: string,
  message: string,
  evidence: ActivityEvidence,
  dayType: MisakiDayType
) {
  let cleaned =
    removeProblemSentences(
      reply,
      (sentence) => [
        ...findDayTypeProblems(
          sentence,
          dayType
        ),
        ...(
          findUnsupportedActivityGroups(
            sentence,
            evidence
          ).length > 0
            ? ["activity"]
            : []
        ),
      ]
    );

  if (
    userAskedMisakiWeather(
      message
    )
  ) {
    cleaned =
      removeProblemSentences(
        cleaned,
        (sentence) =>
          containsAny(
            sentence,
            [
              "そっちはどう",
              "そちらはどう",
              "そっちは今どんな感じ",
              "そっちの天気は",
              "傘持ったほう",
              "傘を持ったほう",
              "傘忘れないで",
              "濡れないようにして",
              "一日安定しそう",
              "大きく崩れなさそう",
              "荒れなさそう",
            ]
          )
            ? ["weather"]
            : []
      );
  }

  return cleaned || reply.trim();
}

/* =========================================================
   GEMINI
========================================================= */

function parseGeminiText(
  rawText: unknown
): GeminiResult | null {
  if (
    typeof rawText !== "string" ||
    !rawText.trim()
  ) {
    return null;
  }

  try {
    return JSON.parse(
      rawText
    ) as GeminiResult;
  } catch {
    return null;
  }
}

/* =========================================================
   POST
========================================================= */

function publicChatResult(result: Record<string, unknown>) {
  const { relationshipPointDelta: _internalRelationshipPointDelta, forgetControls: _controls, forgetControlPayload: _payload, forgetControlVersion: _version, ...publicResult } = result;
  return publicResult;
}

export async function POST(
  request: Request
) {
  const maintenance = await maintenanceResponse();
  if (maintenance) return maintenance;
  const traceId =
    crypto.randomUUID()
      .slice(0, 8);
  const requestStartedAt =
    Date.now();

  async function measureStage<T>(
    stage: string,
    task: () => Promise<T>
  ): Promise<T> {
    const startedAt =
      Date.now();

    try {
      const result =
        await task();

      console.log(
        "CHAT STAGE:",
        {
          traceId,
          stage,
          elapsedMs:
            Date.now() -
            startedAt,
          ok: true,
        }
      );

      return result;
    } catch (error) {
      console.error(
        "CHAT STAGE:",
        {
          traceId,
          stage,
          elapsedMs:
            Date.now() -
            startedAt,
          ok: false,
          error:
            "STAGE_FAILED",
        }
      );

      throw error;
    }
  }

  let chargedRequestId:
    string | null = null;
  let chargedSupabase:
    SupabaseClient | null = null;

  async function refundIfCharged() {
    if (
      !chargedRequestId ||
      !chargedSupabase
    ) {
      return null;
    }

    const refunded =
      await refundDailyMessage(
        chargedSupabase,
        chargedRequestId
      );

    chargedRequestId = null;
    chargedSupabase = null;

    return refunded;
  }

  try {
    let {
      message,
      history,
      memory,
      currentTime,
      requestId,
      temporaryState,
      misakiTodayMemory,
    } =
      await measureStage(
        "request-json",
        () =>
          request.json()
      );

    if (
      !message ||
      typeof message !==
        "string"
    ) {
      return Response.json(
        {
          error:
            "メッセージを入力してね。",
        },
        {
          status: 400,
        }
      );
    }

    const apiKey =
      process.env
        .GEMINI_API_KEY;

    if (!apiKey) {
      return Response.json(
        {
          error:
            "今ちょっと調子が悪いみたい。少し待ってからもう一度話しかけてね。",
        },
        {
          status: 500,
        }
      );
    }

    const authorization =
      request.headers.get(
        "authorization"
      ) ?? "";

    if (
      !authorization.startsWith(
        "Bearer "
      )
    ) {
      return Response.json(
        {
          error:
            "ログイン情報を確認できませんでした。ページを再読み込みしてね。",
        },
        {
          status: 401,
        }
      );
    }

    const accessToken =
      authorization
        .slice(
          "Bearer ".length
        )
        .trim();

    const supabase =
      createAuthenticatedSupabase(
        accessToken
      );

    const {
      data: userData,
      error: userError,
    } =
      await measureStage(
        "auth-get-user",
        () =>
          supabase.auth.getUser(
            accessToken
          )
      );

    if (
      userError ||
      !userData.user
    ) {
      return Response.json(
        {
          error:
            "ログイン情報を確認できませんでした。ページを再読み込みしてね。",
        },
        {
          status: 401,
        }
      );
    }

    if (requestId !== undefined && (typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))) {
      return Response.json({ error: "Invalid request ID." }, { status: 400 });
    }
    const usageRequestId = requestId || crypto.randomUUID();
    const isAnonymous = userData.user.is_anonymous === true;
    const relationshipSupabase = isAnonymous ? null : createServerSupabase();
    const resumeEmotion = async () => {
      if (!relationshipSupabase) return;
      try {
        await resumeRelationshipEmotion(relationshipSupabase, userData.user.id);
      } catch {
        console.error("POST SAVE EMOTION RETRY REQUIRED");
      }
    };
    const userMessageAt = new Date().toISOString();
    // Validate the canonical anonymous root before serving any old replay token/receipt.
    // Expired or unverifiable roots must never revive through a replay fast path.
    if (isAnonymous) await loadTemporaryRoot(userData.user.id, temporaryState);
    const temporary = isAnonymous ? openTemporaryState(temporaryState) : null;
    if (isAnonymous && temporary?.requestId === usageRequestId && temporary.result) {
      const { originalMessage, ...replay } = temporary.result;
      if (originalMessage !== message) return Response.json({ error: "Request ID message mismatch." }, { status: 409 });
      const latestRoot = await loadTemporaryRoot(userData.user.id, temporaryState);
      if (forgetVersion(latestRoot.forgetControls) !== (replay.forgetControlVersion ?? "")) return Response.json({ error: "記憶が変更されています。画面を再読み込みしてください。" }, { status: 409 });
      after(() => resumeRelationshipProcessing(userData.user.id, true));
      const active = anonymousInferenceState(temporary.state, Date.now());
      return Response.json(publicChatResult({ ...replay, memory: active.memory, misakiTodayMemory: active.todayMemory, relationshipPoints: active.relationshipPoints, temporaryState }));
    }
    if (!isAnonymous) {
      const completed = await loadCompletedTurn(userData.user.id, usageRequestId, message);
      if (completed) {
        const latestRoot = await loadCanonicalState(userData.user.id);
        if (forgetVersion(latestRoot.forgetControls) !== ((completed as Record<string, unknown>).forgetControlVersion ?? "")) return Response.json({ error: "記憶が変更されています。画面を再読み込みしてください。" }, { status: 409 });
        after(async () => {
          await resumeEmotion();
          await resumeRelationshipProcessing(userData.user.id, isAnonymous);
        });
        return Response.json(publicChatResult(completed));
      }
    } else {
      const completed = await loadCompletedTemporaryTurn(userData.user.id, usageRequestId, message, temporaryState);
      if (completed) {
        const latestRoot = await loadTemporaryRoot(userData.user.id, completed.temporaryState);
        if (forgetVersion(latestRoot.forgetControls) !== ((completed as Record<string, unknown>).forgetControlVersion ?? "")) return Response.json({ error: "記憶が変更されています。画面を再読み込みしてください。" }, { status: 409 });
        after(() => resumeRelationshipProcessing(userData.user.id, isAnonymous));
        return Response.json(publicChatResult(completed));
      }
    }
    async function reserveUsage(): Promise<UsageResult | Response> {
      const {
        data: usageData,
        error: usageError,
      } =
        await measureStage(
          "usage-consume",
          () =>
            consumeDailyMessageWithRetry(
              supabase,
              usageRequestId
            )
        );

      if (usageError) {
        return Response.json(
          {
            error:
              "利用回数を確認できませんでした。少ししてからもう一度試してね。",
          },
          {
            status: 500,
          }
        );
      }

      const usage =
        getFirstRow<UsageResult>(
          usageData
        );

      if (!usage) {
        return Response.json(
          {
            error:
              "利用回数を確認できませんでした。少ししてからもう一度試してね。",
          },
          {
            status: 500,
          }
        );
      }

      if (
        usage.allowed === true &&
        usage.is_premium !== true
      ) {
        chargedRequestId =
          usageRequestId;
        chargedSupabase =
          supabase;
      }

      if (
        usage.allowed !== true &&
        usage.is_premium !== true
      ) {
        return Response.json(
          {
            error:
              "今日は無料分の20回まで話したよ。",
            usage: {
              messageCount:
                typeof usage.message_count ===
                "number"
                  ? usage.message_count
                  : 20,
              remaining:
                typeof usage.remaining ===
                "number"
                  ? usage.remaining
                  : 0,
              isPremium: false,
            },
          },
          {
            status: 429,
          }
        );
      }
      return usage;
    }

    // Validate the root/replay before consuming quota (above). For a new
    // anonymous turn establish its receipt before the authoritative snapshot.
    // The DB fence waits for earlier background writes; newer analysis writes
    // defer while this receipt is live. Permanent quota order is unchanged.
    const anonymousUsage = isAnonymous ? await reserveUsage() : null;
    if (anonymousUsage instanceof Response) return anonymousUsage;
    if (isAnonymous) await fenceTemporaryTurn(userData.user.id, usageRequestId);
    const rootState = isAnonymous
      ? await loadTemporaryRoot(userData.user.id, temporaryState)
      : await loadCanonicalState(userData.user.id);
    const anonymousBaseFingerprint = isAnonymous ? temporaryRootContentFingerprint(rootState) : null;
    const inferenceRoot = isAnonymous
      ? anonymousInferenceState(rootState, Date.parse(userMessageAt))
      : rootState;
    const forgetJudge = createForgetJudge(process.env.GEMINI_API_KEY!);
    const forgetTurn = await prepareForgetTurn(inferenceRoot, message, usageRequestId, userMessageAt,
      `${process.env.SUPABASE_SERVICE_ROLE_KEY}:${userData.user.id}`, forgetJudge);
    const forgetView = await forgetContext({ ...inferenceRoot, forgetControls: forgetTurn.controls }, forgetJudge);
    memory = [...forgetView.memory, ...forgetTurn.learned];
    misakiTodayMemory = forgetView.todayMemory;
    history = forgetView.history;
    const canonicalRelationshipPoints = inferenceRoot.relationshipPoints;
    const recallMode = isMemoryRecallQuestion(message);
    const modelMessage = createRecallAwareMessage(message, history, recallMode);

    const relationshipTimeContext = isAnonymous
      ? inferenceRoot.temporaryRelationship
        ? {
            exists: true,
            elapsedSeconds: inferenceRoot.temporaryRelationship.lastInteractionAt
              ? Math.max(0, (Date.now() - Date.parse(inferenceRoot.temporaryRelationship.lastInteractionAt)) / 1000) : 0,
            elapsedHours: inferenceRoot.temporaryRelationship.lastInteractionAt
              ? Math.max(0, (Date.now() - Date.parse(inferenceRoot.temporaryRelationship.lastInteractionAt)) / 3600000) : 0,
            timeBand: "temporary",
            intimacyLevel: canonicalRelationshipPoints >= 160 ? "very_intimate"
              : canonicalRelationshipPoints >= 80 ? "intimate"
              : canonicalRelationshipPoints >= 30 ? "growing" : "initial",
            intimacyPoints: canonicalRelationshipPoints,
            emotionPrimary: inferenceRoot.temporaryRelationship.emotionPrimary,
            emotionIntensity: inferenceRoot.temporaryRelationship.emotionIntensity,
            actionState: inferenceRoot.temporaryRelationship.actionState,
            lastInteractionAt: inferenceRoot.temporaryRelationship.lastInteractionAt,
            stateUpdatedAt: null,
          }
        : null
      : await measureStage(
          "relationship-time-load",
          () => loadRelationshipTimeContext(relationshipSupabase!, false, userData.user.id)
        );
    const anonymousRelationshipEvents =
      isAnonymous && Array.isArray(inferenceRoot.temporaryRelationship?.events)
        ? inferenceRoot.temporaryRelationship.events.slice(-40)
        : [];
    const relationshipHistory = isAnonymous
      ? {
          patterns: deriveRelationshipPatterns(anonymousRelationshipEvents),
          story: deriveRelationshipStory(anonymousRelationshipEvents),
        }
      : await measureStage(
          "relationship-history-load",
          () => loadRelationshipHistory(relationshipSupabase! as any, false)
        );
    const relationshipPatterns = relationshipHistory.patterns;
    const relationshipStory = relationshipHistory.story;


    const usage = anonymousUsage ?? await reserveUsage();
    if (usage instanceof Response) return usage;

    const safeHistory:
      ChatMessage[] =
      Array.isArray(history)
        ? history
            .filter(
              (item) =>
                item &&
                (
                  item.role ===
                    "user" ||
                  item.role ===
                    "misaki"
                ) &&
                typeof item.text ===
                  "string"
            )
            .slice(-MAX_HISTORY)
        : [];

    const safeMemory:
      string[] =
      Array.isArray(memory)
        ? memory
            .filter(
              (item) =>
                typeof item ===
                "string"
            )
            .map(
              (item) =>
                item.trim()
            )
            .filter(Boolean)
            .slice(-MAX_MEMORY)
        : [];

    const safeCurrentTime =
      typeof currentTime ===
      "string"
        ? currentTime
        : "不明";

    const splitMemory = splitLifeFactMemory(safeMemory);
    const explicitLifeFacts = extractExplicitLifeFacts(message, safeCurrentTime);
    const lifeFacts: LifeFact[] = [
      ...splitMemory.ordinaryMemory.map((fact) => ({ kind: "profile" as const, fact, source: "memory" as const, confidence: 1 })),
      ...splitMemory.facts,
      ...explicitLifeFacts,
    ];
    const lifeUnderstandingGuide = createLifeUnderstandingGuide(selectRelevantLifeFacts(lifeFacts, safeCurrentTime));

    const currentDate =
      getDateKey(
        safeCurrentTime
      );

    const safeTodayMemory:
      MisakiTodayMemory = {
      date:
        misakiTodayMemory &&
        typeof misakiTodayMemory.date ===
          "string"
          ? misakiTodayMemory.date
          : currentDate,
      items:
        misakiTodayMemory &&
        Array.isArray(
          misakiTodayMemory.items
        )
          ? misakiTodayMemory.items
              .filter(
                (item: unknown) =>
                  typeof item ===
                    "string"
              )
              .map(
                (item: string) =>
                  item.trim()
              )
              .filter(Boolean)
              .slice(
                -MAX_TODAY_MEMORY
              )
          : [],
    };

    if (
      safeTodayMemory.date !==
      currentDate
    ) {
      safeTodayMemory.date =
        currentDate;
      safeTodayMemory.items = [];
    }

    const userMessageCount =
      safeHistory.filter(
        (item) =>
          item.role === "user"
      ).length;

    const safeRelationshipPoints = canonicalRelationshipPoints;

    const relationshipGuide = engineEnabled() ? "" :
      createRelationshipGuide(
        safeRelationshipPoints
      );

    const relationshipActingGuide =
      createRelationshipActingGuide(
        inferenceRoot.relationshipActingState ?? (inferenceRoot.relationshipEngine ? { ...inferenceRoot.relationshipEngine.state, intimacyStage: createLegacyRelationshipActingState(safeRelationshipPoints).intimacyStage } : undefined) ?? createLegacyRelationshipActingState(
          safeRelationshipPoints
        )
      );

    const userProfile =
      buildUserProfile(
        [
          ...safeHistory,
          ...(forgetTurn.reply ? [] : [{ role: "user" as const, text: message }]),
        ],
        safeMemory
      );

    const userProfileGuide =
      createUserProfileGuide(
        userProfile
      );

    const taxiContextGuide =
      createTaxiContextGuide(
        userProfile
      );

    const personaDatabase = relationshipSupabase ?? createServerSupabase();
    const personaPin = isAnonymous
      ? { versionCode: activeTemporaryPersonaVersion(rootState, Date.parse(userMessageAt)) }
      : await pinPermanentPersona(personaDatabase, userData.user.id);
    if (!rootState.updatedAt && "createdRootRevision" in personaPin && personaPin.createdRootRevision) {
      rootState.updatedAt = personaPin.createdRootRevision;
    }

    const loadedPersona =
      await measureStage(
        "persona-load",
        () =>
          loadPersonaPrompt(
            supabase,
            userData.user.id,
            "chat",
            relationshipTimeContext,
            forgetTurn.controls,
            { database: personaDatabase, versionCode: personaPin.versionCode }
          )
      );

    const personaPrompt =
      loadedPersona.text;

    console.log(
      "MISAKI PERSONA:",
      {
        source:
          loadedPersona.source,
        version:
          loadedPersona.versionCode,
      }
    );

    const memoryText =
      safeMemory.length > 0
        ? safeMemory
            .map(
              (item) =>
                `・${item}`
            )
            .join("\n")
        : "まだ長期記憶はありません。";

    const misakiLifeContext =
      createMisakiLife(
        safeCurrentTime
      );

    const misakiDayType =
      misakiLifeContext.dayType;

    const misakiLife =
      misakiLifeContext.guide;

    const timeGuide =
      createTimeGuide(
        safeCurrentTime
      );

    const todayMemoryGuide =
      createTodayMemoryGuide(
        safeTodayMemory,
        currentDate
      );

    const activityEvidence =
      buildActivityEvidence(
        safeHistory,
        safeTodayMemory
      );

    const activityGroundingGuide =
      createActivityGroundingGuide(
        activityEvidence
      );

    const [
      tokyoWeather,
      tokyoLifeEvents,
    ] =
      await Promise.all([
        measureStage(
          "weather",
          () =>
            getTokyoWeather()
        ),
        measureStage(
          "life-events",
          () =>
            getTokyoLifeEvents()
        ),
      ]);

    const weatherGuide =
      createWeatherGuide(
        tokyoWeather
      );

    const tokyoLifeEventsGuide =
      createTokyoLifeEventsGuide(
        tokyoLifeEvents,
        userProfile
      );

    const weatherHistoryGuide =
      hasRecentMisakiWeatherContext(
        safeHistory
      )
        ? `
【直前の天気会話について】

直近の会話履歴に
美咲自身の天気発言があります。

その発言を根拠に、
「さっきと変わらず」
「さっきと同じ」
「さっきより少し〜」
などの比較はできます。

ただし、
履歴から確認できない継続時間まで
作らないでください。
`.trim()
        : `
【直前の天気会話について】

直近の会話履歴に
美咲自身の天気発言はありません。

「さっきと変わらず」
「さっきと同じ」
「さっきより」
などの比較を
勝手に作らないでください。
`.trim();

    const contents: Array<{
      role: "user" | "model";
      parts: Array<{ text: string }>;
    }> =
      safeHistory.map(
        (item) => ({
          role:
            item.role === "user"
              ? "user"
              : "model",
          parts: [
            {
              text: item.text,
            },
          ],
        })
      );

    const baseSystemPrompt = buildChatReplyPrompt({
      personaPrompt,
      forgetGuide: forgetTurn.controls.length ? "【忘却した情報の扱い】過去に忘れてほしいと言われた情報を、履歴や推測から作り直さないでください。再記憶は本人への確認と肯定が成立した今回の情報だけに基づきます。知らない名前や事実を補完せず、制御の内部情報を会話に出さないでください。" : "",
      relationshipGuide,
      relationshipActingGuide,
      pendingGuide: pendingRelationshipGuide(inferenceRoot),
      userProfileGuide,
      lifeUnderstandingGuide,
      relationshipTimeGuide: createRelationshipTimeGuide(relationshipTimeContext),
      relationshipSignalGuide: createRelationshipSignalGuide(),
      taxiContextGuide,
      misakiLife,
      activityGroundingGuide,
      safeCurrentTime,
      timeGuide,
      weatherGuide,
      weatherHistoryGuide,
      tokyoLifeEventsGuide,
      todayMemoryGuide,
      memoryText,
      currentDate,
    });

    let attemptedGroqFallback = false;

    async function generateReply(
      retryProblems?: string[],
      supplementaryGuide = ""
    ) {
      const retryGuide =
        retryProblems &&
        retryProblems.length > 0
          ? `

【前の返答は不採用】

問題：
${retryProblems
  .map(
    (problem) =>
      `・${problem}`
  )
  .join("\n")}

最初から作り直してください。

今日の美咲は
「${
  misakiDayType === "work"
    ? "仕事の日"
    : "休みの日"
}」です。

美咲自身の具体的な過去行動は、
会話履歴または今日の記憶に
根拠がある場合だけ使ってください。

ユーザーの職業・居住地・名前も、
会話または長期記憶に
根拠があるものだけ使ってください。

名前を知っていても
毎回名前を呼ばないでください。

天気について、
架空の情報入手経路や
確認できない時間経過を
作らないでください。

必ずJSONだけを返してください。
`
          : "";
      const startedAt = Date.now();
      const attempt =
        retryProblems && retryProblems.length > 0
          ? "retry"
          : "initial";
      const hasSupplementaryUnicode =
        /[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(message);

      console.log("GEMINI FETCH START:", {
        traceId,
        attempt,
        messageLength: message.length,
        hasSupplementaryUnicode,
      });

      try {
        const request = {
          telemetrySink: createGeminiTelemetrySink("normal_reply", userData.user.id, usageRequestId, loadedPersona),
          apiKey,
          systemInstruction:
            baseSystemPrompt +
            retryGuide +
            supplementaryGuide,
          contents,
          userText: modelMessage,
          timeoutMs: GEMINI_TIMEOUT_MS,
          totalTimeoutMs: 40_000,
          classifyTransportFailures: true,
        };
        const result = await generateGeminiJson(request);
        const fallbackReason = groqFallbackReason(result);
        const groqKey = process.env.GROQ_API_KEY?.trim();
        const groqModel = process.env.MISAKI_GROQ_FALLBACK_MODEL?.trim();
        if (
          fallbackReason && !retryProblems && !attemptedGroqFallback &&
          process.env.MISAKI_GROQ_FALLBACK_ENABLED === "1" && groqKey && groqModel
        ) {
          attemptedGroqFallback = true;
          const fallbackText = await generateGroqFallback(request, {
            apiKey: groqKey,
            model: groqModel,
            telemetrySink: createGeminiTelemetrySink("normal_reply", userData.user.id, usageRequestId, loadedPersona, fallbackReason),
          });
          return parseGeminiText(fallbackText);
        }

        const elapsedMs = Date.now() - startedAt;
        console.log("GEMINI FETCH END:", {
          traceId,
          attempt,
          status: result.status,
          model: result.model,
          elapsedMs,
        });

        if (!result.ok) {
          console.error("GEMINI API ERROR:", {
            traceId,
            attempt,
            status: result.status,
            model: result.model,
            elapsedMs,
            code: "MODEL_RESPONSE_FAILED",
          });
          return null;
        }

        return parseGeminiText(result.text);
      } catch (error) {
        const elapsedMs = Date.now() - startedAt;

        if (
          error instanceof Error &&
          error.name === "AbortError"
        ) {
          console.error("GEMINI FETCH TIMEOUT:", {
            traceId,
            attempt,
            elapsedMs,
            messageLength: message.length,
            hasSupplementaryUnicode,
          });

          throw new Error("GEMINI_TIMEOUT");
        }

        console.error("GEMINI FETCH FAILED:", {
          traceId,
          attempt,
          elapsedMs,
          code: "MODEL_TRANSPORT_FAILED",
        });
        throw error;
      }
    }

    let parsed =
      await generateReply();

    if (!parsed) {
      const hadCharge = chargedRequestId !== null;
      const refunded = await refundIfCharged();

      return Response.json(
        {
          ...(refunded || !hadCharge ? { code: "REPLY_NOT_SAVED" } : {}),
          error:
            "今、美咲の返事が届きにくくなってるみたい。少し待って、もう一度送ってみてね。",
          ...(refunded
            ? {
                usage: {
                  messageCount:
                    refunded.message_count ?? 0,
                  remaining:
                    refunded.remaining ?? 0,
                  isPremium:
                    refunded.is_premium === true,
                },
              }
            : {}),
        },
        {
          status: 500,
        }
      );
    }

    let reply =
      typeof parsed.reply ===
      "string"
        ? parsed.reply.trim()
        : "";

    if (!reply) {
      const hadCharge = chargedRequestId !== null;
      const refunded = await refundIfCharged();

      return Response.json(
        {
          ...(refunded || !hadCharge ? { code: "REPLY_NOT_SAVED" } : {}),
          error:
            "今、美咲の返事が届きにくくなってるみたい。少し待って、もう一度送ってみてね。",
          ...(refunded
            ? {
                usage: {
                  messageCount:
                    refunded.message_count ?? 0,
                  remaining:
                    refunded.remaining ?? 0,
                  isPremium:
                    refunded.is_premium === true,
                },
              }
            : {}),
        },
        {
          status: 500,
        }
      );
    }

    const firstProblems =
      getReplyProblems(
        reply,
        message,
        safeCurrentTime,
        safeHistory,
        activityEvidence,
        misakiDayType
      );

    if (
      firstProblems.length > 0
    ) {
      console.log(
        "MISAKI REPLY RETRY:",
        { count: firstProblems.length }
      );

      const retryParsed =
        await generateReply(
          firstProblems
        );

      if (
        retryParsed &&
        typeof retryParsed.reply ===
          "string" &&
        retryParsed.reply.trim()
      ) {
        parsed = retryParsed;
        reply =
          retryParsed.reply.trim();
      }
    }

    // Keep the model-derived state only when its actual candidate did not claim
    // an unavailable real-world capability. The optional expression pass uses
    // only the reply, so its result is checked separately before persistence.
    const parsedCapabilityRejected = chatCapabilityProblems(reply, message).length > 0;
    reply =
      cleanFinalReply(
        reply,
        message,
        activityEvidence,
        misakiDayType
      );

    const relationshipAssessment: RelationshipSignalAssessment =
      sanitizeRelationshipSignalAssessment(parsed.relationshipSignals);
    const relationshipPointDelta = deriveRelationshipPointDelta(relationshipAssessment);
    const relationshipPreview = previewRelationshipTurn(
      relationshipTimeContext,
      relationshipAssessment,
      relationshipPatterns
    );
    const relationshipActionGuide =
      createCurrentTurnActionGuide(
        relationshipPreview.action,
        relationshipPreview.emotion.afterglow,
        relationshipPreview.emotion.secondary,
        relationshipStory
      );

    if (relationshipAssessment.signals.length > 0 && relationshipActionGuide) {
      const expressionParsed = await generateReply(
        [],
        `

【今回の関係状態に合わせた表現調整】

${relationshipActionGuide}

意味・事実・記憶候補は変えず、返答の温度と距離感だけをこの状態に合わせてください。
relationshipSignals は最初の判定をやり直さず、同じ意味を保ってください。
`
      );
      if (expressionParsed?.reply?.trim()) {
        reply = cleanFinalReply(
          expressionParsed.reply.trim(),
          message,
          activityEvidence,
          misakiDayType
        );
      }
    }

    // The existing cleaner can return the original when every sentence was
    // removed. This narrow hard boundary applies after *all* generation and
    // expression adjustment, so an uncorrected A8/A2/A6/A10 cannot be restored.
    const capabilitySafeReply = repairChatCapabilityReply(reply, message);
    const discardGeneratedCapabilityState = parsedCapabilityRejected || capabilitySafeReply !== reply;
    reply = capabilitySafeReply;

    const finalProblems =
      getReplyProblems(
        reply,
        message,
        safeCurrentTime,
        safeHistory,
        activityEvidence,
        misakiDayType
      );

    if (
      finalProblems.length > 0
    ) {
      console.warn(
        "MISAKI FINAL REPLY PROBLEMS:",
        { count: finalProblems.length }
      );
    }

    const generatedMemory =
      recallMode || discardGeneratedCapabilityState ? splitMemory.ordinaryMemory : Array.isArray(parsed.memory)
        ? parsed.memory.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean)
        : splitMemory.ordinaryMemory;
    const activeCarriedLifeFacts = selectRelevantLifeFacts(splitMemory.facts, safeCurrentTime, MAX_MEMORY);
    const activeLifeFacts = selectRelevantLifeFacts([...activeCarriedLifeFacts, ...explicitLifeFacts], safeCurrentTime, MAX_MEMORY);
    const encodedLifeMemory = activeLifeFacts.map((fact) => encodeLifeFactMemory(fact));
    const candidateMemory = [
      ...generatedMemory.filter((item) => !item.startsWith("[life:v1]")),
      ...encodedLifeMemory,
      ...forgetTurn.learned,
    ].slice(-MAX_MEMORY);
    const updatedMemory = (await maskForgetRows(candidateMemory.map(text => ({ text })), forgetTurn.controls, forgetJudge, "output")).map(x => x.text);

    const parsedTodayItems =
      !discardGeneratedCapabilityState && Array.isArray(
        parsed
          .misakiTodayMemory
          ?.items
      )
        ? parsed
            .misakiTodayMemory!
            .items!
            .filter(
              (item) =>
                typeof item ===
                  "string"
            )
            .map(
              (item) =>
                item.trim()
            )
            .filter(Boolean)
        : safeTodayMemory.items;

    const safeNewTodayItems =
      parsedTodayItems.filter(
        (item) => {
          if (
            safeTodayMemory.items.includes(
              item
            )
          ) {
            return true;
          }

          if (
            findUnsupportedActivityGroups(
              item,
              activityEvidence
            ).length > 0
          ) {
            return false;
          }

          if (
            findDayTypeProblems(
              item,
              misakiDayType
            ).length > 0
          ) {
            return false;
          }

          return true;
        }
      );

    const updatedTodayMemory:
      MisakiTodayMemory = {
      date: currentDate,
      items:
        Array.from(
          new Set([
            ...safeTodayMemory.items,
            ...safeNewTodayItems,
          ])
        ).slice(
          -MAX_TODAY_MEMORY
        ),
    };
    updatedTodayMemory.items = (await maskForgetRows(updatedTodayMemory.items.map(text => ({ text })), forgetTurn.controls, forgetJudge, "derived")).map(x => x.text);
    if (forgetTurn.reply) reply = forgetTurn.reply;
    else {
      const safeReply = await maskForgetRows([{ text: reply }], forgetTurn.controls, forgetJudge, "output");
      if (!safeReply.length || safeReply[0].text !== reply) throw new Error("Forget reply validation failed");
    }

    const generatedResult = {
      forgetControls: forgetTurn.controls,
      forgetControlVersion: forgetVersion(forgetTurn.controls),
      requestId: usageRequestId,
      rootUpdatedAt: rootState.updatedAt ?? null,
      reply,
      memory:
        updatedMemory,
      misakiTodayMemory:
        updatedTodayMemory,
      relationshipPoints:
        safeRelationshipPoints,
      relationshipPointDelta,
      usage: {
        messageCount:
          typeof usage.message_count ===
          "number"
            ? usage.message_count
            : 0,
        remaining:
          typeof usage.remaining ===
          "number"
            ? usage.remaining
            : 0,
        isPremium:
          usage.is_premium ===
          true,
      },
    };
    let completedResult: Record<string, unknown>;
    if (isAnonymous) {
      const currentTurn = { role: "user", requestId: usageRequestId, sentAt: userMessageAt, text: message.slice(0, 2000) };
      const evidenceNow = Date.now();
      const rawSources = anonymousUserSources([...inferenceRoot.history, currentTurn], evidenceNow);
      const sources = anonymousUserSources([...forgetView.history.slice(-40), currentTurn], evidenceNow);
      for (const [id, source] of sources) {
        if (rawSources.get(id)?.text !== source.text) sources.delete(id);
      }
      const candidates = [...new Set([
        ...updatedMemory.filter(item => !forgetView.memory.includes(item)),
        ...updatedTodayMemory.items.filter(item => !safeTodayMemory.items.includes(item)),
      ])];
      const evidence = await verifyAnonymousMemory(forgetTurn.reply ? [] : candidates, sources, forgetJudge);
      // A confirmed reoffer already passed Forget Control. Keep the time of the
      // original assertion, as well as the ID of the later confirmation.
      if (forgetTurn.learned.length) {
        const confirmation = rawSources.get(usageRequestId);
        for (const control of inferenceRoot.forgetControls ?? []) {
          const pending = control.pending;
          if (!pending || !confirmation || !forgetTurn.learned.includes(pending.fact)) continue;
          const source = rawSources.get(pending.sourceRequestId);
          if (source?.text.includes(pending.fact)) {
            evidence.set(pending.fact, [evidenceMetadata(source), evidenceMetadata(confirmation)]);
          }
        }
      }
      const now = Date.now();
      const memorySnapshot = advanceAnonymousMemory(updatedMemory, forgetView.memory, rootState.memoryTimes, evidence, now);
      const todaySnapshot = advanceAnonymousMemory(updatedTodayMemory.items, safeTodayMemory.items, rootState.todayMemoryTimes, evidence, now);
      const todayMemory = { ...updatedTodayMemory, items: todaySnapshot.items };
      completedResult = { ...generatedResult, memory: memorySnapshot.items, misakiTodayMemory: todayMemory, relationshipPoints: Math.max(0, canonicalRelationshipPoints + relationshipPointDelta),
        memorySynced: false, relationshipTimeSynced: false, ephemeral: true };
      const token = sealTemporaryState({ memory: memorySnapshot.items, memoryTimes: memorySnapshot.times, todayMemory, todayMemoryTimes: todaySnapshot.times, relationshipEvidenceAt: inferenceRoot.relationshipEvidenceAt ?? Date.parse(userMessageAt), forgetControls: forgetTurn.controls,
        personaVersionCode: personaPin.versionCode ?? loadedPersona.versionCode,
        personaLastTurnAt: now,
        relationshipEngine: enqueueTemporaryTurn(inferenceRoot, { requestId: usageRequestId, message: message.slice(0, 2000), reply: reply.slice(0, 2000), savedAt: new Date().toISOString() }),
        relationshipPoints: Math.max(0, canonicalRelationshipPoints + relationshipPointDelta),
        temporaryRelationship: {
          emotionPrimary: relationshipPreview.emotion.primary,
          emotionIntensity: relationshipPreview.emotion.intensity,
          actionState: relationshipPreview.action.action,
          lastInteractionAt: new Date().toISOString(),
          signals: relationshipAssessment.signals.map(({ name, strength, confidence }) => ({ name, strength, confidence })),
          events: [...anonymousRelationshipEvents, {
            event_type: "emotion_action_v2_after_chat" as const,
            created_at: new Date().toISOString(),
            metadata: {
              signal_summary: relationshipAssessment.signals.map(({ name, strength, confidence }) => ({
                name, strength, confidence,
              })),
            },
          }].slice(-40),
        },
        history: [...(Array.isArray(rootState.history) ? rootState.history : []),
          { role: "user", text: message, sentAt: userMessageAt, requestId: usageRequestId },
          { role: "misaki", text: reply, sentAt: new Date().toISOString(), requestId: usageRequestId }].slice(-MAX_HISTORY)
          .map((item: any) => ({ ...item, text: String(item.text).slice(0, 2000) }))
      }, usageRequestId, { ...completedResult, originalMessage: message });
      completedResult = await completeTemporaryTurn(userData.user.id, usageRequestId, message, temporaryState, token, rootState.temporaryRevision ?? null, anonymousBaseFingerprint);
    } else {
      completedResult = await completeCanonicalTurn(userData.user.id, usageRequestId, message,
        userMessageAt, generatedResult, emotionTurnInput(relationshipTimeContext, relationshipAssessment, relationshipPatterns));
    }
    chargedRequestId = null;
    chargedSupabase = null;
    after(async () => {
      await measureStage("relationship-emotion-persist", resumeEmotion);
      await resumeRelationshipProcessing(userData.user.id, isAnonymous);
    });
    console.log(
      "CHAT TOTAL:",
      {
        traceId,
        elapsedMs:
          Date.now() -
          requestStartedAt,
        ok: true,
      }
    );

    scheduleChatShadow(process.env.MISAKI_THREE_BLOCK_SHADOW === "1", userData.user.id, usageRequestId, after);
    return Response.json(publicChatResult(completedResult));
  } catch (error) {
    console.error(
      "CHAT ROUTE ERROR:",
      {
        traceId,
        elapsedMs:
          Date.now() -
          requestStartedAt,
        code: "CHAT_FAILED",
      }
    );

    const refunded =
      await refundIfCharged();

    console.log(
      "CHAT TOTAL:",
      {
        traceId,
        elapsedMs:
          Date.now() -
          requestStartedAt,
        ok: false,
      }
    );

    return Response.json(
      {
        error:
          "今、美咲の返事が届きにくくなってるみたい。少し待って、もう一度送ってみてね。",
        ...(refunded
          ? {
              usage: {
                messageCount:
                  refunded.message_count ?? 0,
                remaining:
                  refunded.remaining ?? 0,
                isPremium:
                  refunded.is_premium === true,
              },
            }
          : {}),
      },
      {
        status: 500,
      }
    );
  }
}
