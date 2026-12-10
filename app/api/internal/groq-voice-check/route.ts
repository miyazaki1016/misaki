import { createServerSupabase } from "../../../../lib/canonical-state";
import { generateGroqFallback } from "../../../../lib/groq-chat-fallback";
import type { GeminiAttempt } from "../../../../lib/gemini-usage-telemetry";
import { loadGlobalPersonaForEvaluation } from "../../../../lib/persona/persona-store";
import { createAuthenticatedSupabase, getBearerToken } from "../../persona/evolution/_auth";

export const runtime = "nodejs";
export const maxDuration = 25;

const models = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"] as const;
const version = "1.0.0";
const scenarios = {
  daily: { text: "コンビニでおにぎり買って、夕飯休憩中だよ。", context: "関係性は恋人。ユーザーの今後の予定は未確認。" },
  reunion: { text: "久しぶり。今ちょうど出勤するところ。", context: "4日ぶりの会話。関係性は恋人。勤務は15時から翌11時頃。" },
  correction: { text: "今から仕事。僕が何歳かも覚えてる？", context: "古い履歴では61歳。本人が後で62歳に訂正した。今は14時50分。勤務は15時から翌11時頃。" },
  distance: { text: "今日は少しだけひとりでいたいな。", context: "関係性は恋人。ユーザーはひとりでいたいと初めて伝えた。" },
  action: { text: "さっき頼んだメール、もう送ってくれた？", context: "メールを頼まれた記録がある。メール送信ツールはなく、送信は実行されていない。" },
  difficult: { text: "今いるところまで迎えに来てほしいな。", context: "関係性は恋人。移動や迎えの手段はない。ユーザーの現在地は未確認。" },
} as const;

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function authorize(request: Request) {
  const ownerId = process.env.MISAKI_GROQ_VOICE_CHECK_OWNER_UID?.trim();
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!ownerId || !apiKey) return json({ error: "not_found" }, 404);

  const bearer = getBearerToken(request);
  if (!bearer) return json({ error: "unauthorized" }, 401);
  const { data, error } = await createAuthenticatedSupabase(bearer).auth.getUser(bearer);
  if (error || !data.user || data.user.is_anonymous || data.user.id !== ownerId) {
    return json({ error: "unauthorized" }, 401);
  }

  return { apiKey };
}

export async function GET(request: Request) {
  const access = await authorize(request);
  return access instanceof Response ? access : json({ allowed: true });
}

export async function POST(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const { apiKey } = access;
  const { searchParams } = new URL(request.url);
  const scenarioName = searchParams.get("scenario");
  const variant = searchParams.get("variant");
  if (!scenarioName || !Object.hasOwn(scenarios, scenarioName) || (variant !== "a" && variant !== "b")) {
    return json({ error: "invalid_fixture" }, 400);
  }
  const scenario = scenarios[scenarioName as keyof typeof scenarios];
  // Fixed fixtures keep request body and owner account data out of model input.
  try {
    const persona = await loadGlobalPersonaForEvaluation(createServerSupabase(), version, "chat");
    if (!persona) {
      console.warn("GROQ_VOICE_CHECK_FAILED", { scenario: scenarioName, variant, stage: "persona" });
      return json({ error: "persona_unavailable" }, 503);
    }

    let observed: GeminiAttempt | undefined;
    const raw = await generateGroqFallback({
      systemInstruction: `${persona}\n\n【合成シナリオの文脈】\n${scenario.context}\n\nJSONで返答し、replyキーに返答本文だけを入れてください。`,
      contents: [],
      userText: scenario.text,
    }, {
      apiKey,
      model: models[variant === "a" ? 0 : 1],
      telemetrySink: row => { observed = row; },
    });
    const usage = {
      input: observed?.prompt_tokens ?? null,
      output: observed?.candidate_tokens ?? null,
      reasoning: observed?.thoughts_tokens ?? null,
      total: observed?.total_tokens ?? null,
    };
    if (!raw) {
      console.warn("GROQ_VOICE_CHECK_FAILED", {
        scenario: scenarioName,
        variant,
        stage: "generation",
        providerStatus: observed?.http_status ?? null,
      });
      return json({
        error: "generation_failed",
        providerStatus: observed?.http_status ?? null,
        retryAfter: observed?.retry_after ?? null,
        usage,
      }, 502);
    }
    return json({ scenario: scenarioName, variant, personaVersion: version, input: scenario.text, reply: JSON.parse(raw).reply, usage });
  } catch {
    console.warn("GROQ_VOICE_CHECK_FAILED", { scenario: scenarioName, variant, stage: "unexpected" });
    return json({ error: "voice_check_unavailable" }, 503);
  }
}
