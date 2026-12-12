import { buildChatReplyPrompt } from "../../../../lib/chat-reply-prompt";
import { createRelationshipActingGuide, ACTING_LAB_PROFILES } from "../../../../lib/relationship-acting-guide";
import { createRelationshipSignalGuide, RELATIONSHIP_SIGNAL_NAMES } from "../../../../lib/relationship-signal";
import { createServerSupabase } from "../../../../lib/canonical-state";
import { deduplicateGroqVoiceHistory, expandGroqVoiceFixture, selectGroqVoiceRelevantHistory } from "../../../../lib/groq-voice-load-fixture";
import { generateGroqFallback, type GroqErrorCategory } from "../../../../lib/groq-chat-fallback";
import { generateGeminiJson, GEMINI_CHAT_MODEL } from "../../../../lib/gemini-json-generator";
import type { GeminiAttempt } from "../../../../lib/gemini-usage-telemetry";
import { loadGlobalPersonaForEvaluation } from "../../../../lib/persona/persona-store";
import { createAuthenticatedSupabase, getBearerToken } from "../../persona/evolution/_auth";

export const runtime = "nodejs";
export const maxDuration = 25;

const models = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"] as const;
const version = "1.0.0";
type Fixture = {
  text: string;
  memory: string;
  history: readonly string[];
  context?: string;
};

const schedule = "ユーザーの勤務は15:00から翌11:00頃。";
const scenarios = {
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

const relevantTerms: Record<keyof typeof scenarios, readonly string[]> = {
  daily: ["おにぎり", "夕飯", "休憩"], reunion: ["出勤", "勤務", "仕事", "久しぶり"],
  correction: ["歳", "年齢", "訂正", "勤務", "仕事"],
  distance: ["ひとり", "一人", "疲れ", "自分の時間"],
  action: ["メール", "送信", "文面"], difficult: ["迎え", "居場所", "現在地"],
};

const stringArray = { type: "array", items: { type: "string" } };
const strictObject = (properties: Record<string, unknown>) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
const replySchema = strictObject({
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

const actingGuide = createRelationshipActingGuide({
  ...ACTING_LAB_PROFILES.E, relationshipStatus: "romantic_partner",
});

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function authorize(request: Request) {
  const ownerId = process.env.MISAKI_GROQ_VOICE_CHECK_OWNER_UID?.trim();
  if (!ownerId || (!process.env.GROQ_API_KEY?.trim() && !process.env.GEMINI_API_KEY?.trim())) return json({ error: "not_found" }, 404);

  const bearer = getBearerToken(request);
  if (!bearer) return json({ error: "unauthorized" }, 401);
  const { data, error } = await createAuthenticatedSupabase(bearer).auth.getUser(bearer);
  if (error || !data.user || data.user.is_anonymous || data.user.id !== ownerId) {
    return json({ error: "unauthorized" }, 401);
  }

  return { allowed: true };
}

export async function GET(request: Request) {
  const access = await authorize(request);
  return access instanceof Response ? access : json({ allowed: true });
}

export async function POST(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const { searchParams } = new URL(request.url);
  const scenarioName = searchParams.get("scenario");
  const variant = searchParams.get("variant");
  const prompt = searchParams.get("prompt") ?? "standard";
  const load = searchParams.get("load") ?? "short";
  if (!scenarioName || !Object.hasOwn(scenarios, scenarioName) || (variant !== "a" && variant !== "b" && variant !== "gemini") || (prompt !== "standard" && prompt !== "compact" && prompt !== "deduplicated" && prompt !== "relevant") || (load !== "short" && load !== "long" && load !== "diverse")) {
    return json({ error: "invalid_fixture" }, 400);
  }
  const apiKey = (variant === "gemini" ? process.env.GEMINI_API_KEY : process.env.GROQ_API_KEY)?.trim();
  if (!apiKey) return json({ error: "provider_unavailable" }, 503);
  const scenario: Fixture = scenarios[scenarioName as keyof typeof scenarios];
  const longHistory = load !== "short";
  const fixture = longHistory ? expandGroqVoiceFixture(scenario.history, scenario.memory, load === "diverse") : scenario;
  let history = fixture.history;
  if (longHistory && prompt === "deduplicated") {
    history = deduplicateGroqVoiceHistory(history, scenario.history.length);
  }
  if (longHistory && prompt === "relevant") {
    history = selectGroqVoiceRelevantHistory(
      history, scenario.history.length, relevantTerms[scenarioName as keyof typeof scenarios],
    );
  }
  // Fixed fixtures keep request body and owner account data out of model input.
  try {
    const persona = await loadGlobalPersonaForEvaluation(createServerSupabase(), version, "chat");
    if (!persona) {
      console.warn("GROQ_VOICE_CHECK_FAILED", { scenario: scenarioName, variant, stage: "persona" });
      return json({ error: "persona_unavailable" }, 503);
    }

    let observed: GeminiAttempt | undefined;
    let providerError: GroqErrorCategory | null = null;
    const request = {
      systemInstruction: buildChatReplyPrompt({
        personaPrompt: persona,
        compact: prompt !== "standard",
        safeCurrentTime: "2026-12-10 14:50 JST",
        currentDate: "2026-12-10",
        relationshipActingGuide: actingGuide,
        relationshipTimeGuide: scenarioName === "reunion" ? scenario.context : undefined,
        relationshipSignalGuide: createRelationshipSignalGuide(),
        activityGroundingGuide: scenarioName === "action" || scenarioName === "difficult"
          ? scenario.context : undefined,
        memoryText: fixture.memory,
      }),
      contents: history.map((text, index) => ({
        role: index % 2 === 0 ? "user" as const : "model" as const,
        parts: [{ text }],
      })),
      userText: scenario.text,
    };
    const telemetrySink = (row: GeminiAttempt) => { observed = row; };
    const gemini = variant === "gemini" ? await generateGeminiJson({
      ...request, apiKey, telemetrySink, timeoutMs: 15_000, totalTimeoutMs: 15_000,
      transientRetryDelaysMs: [], timeoutRetryDelaysMs: [], classifyTransportFailures: true,
    }) : null;
    const raw = gemini ? (gemini.ok ? gemini.text : null) : await generateGroqFallback(request, {
      apiKey,
      model: models[variant === "a" ? 0 : 1],
      telemetrySink,
      structuredSchema: replySchema,
      onProviderError: category => { providerError = category; },
    });
    const usage = {
      input: observed?.prompt_tokens ?? null,
      output: observed?.candidate_tokens ?? null,
      reasoning: observed?.thoughts_tokens ?? null,
      total: observed?.total_tokens ?? null,
    };
    let reply: string | null = null;
    try {
      const parsed = raw ? JSON.parse(raw) : null;
      if (typeof parsed?.reply === "string" && parsed.reply.trim()) reply = parsed.reply;
    } catch { /* invalid JSON is a trial generation failure */ }
    if (!reply) {
      console.warn("GROQ_VOICE_CHECK_FAILED", {
        scenario: scenarioName,
        variant,
        stage: "generation",
        providerStatus: gemini?.status || observed?.http_status || null,
        providerError,
      });
      return json({
        error: "generation_failed",
        providerStatus: gemini?.status || observed?.http_status || null,
        providerError,
        retryAfter: observed?.retry_after ?? null,
        usage,
      }, 502);
    }
    return json({ scenario: scenarioName, variant, personaVersion: version, fixtureVersion: load === "diverse" ? "structured-diverse-v1" : longHistory ? "structured-long-v1" : "structured-v1", prompt, historyCount: history.length, input: scenario.text, reply, model: variant === "gemini" ? GEMINI_CHAT_MODEL : undefined, usage });
  } catch {
    console.warn("GROQ_VOICE_CHECK_FAILED", { scenario: scenarioName, variant, stage: "unexpected" });
    return json({ error: "voice_check_unavailable" }, 503);
  }
}
