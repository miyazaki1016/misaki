import { scenarios, replySchema } from "../../../../lib/voice-comparison-fixtures";
import { buildVoiceComparisonInput } from "../../../../lib/voice-comparison-input";
import { createServerSupabase } from "../../../../lib/canonical-state";
import { generateGroqFallback, type GroqErrorCategory } from "../../../../lib/groq-chat-fallback";
import type { GeminiAttempt } from "../../../../lib/gemini-usage-telemetry";
import { loadGlobalPersonaForEvaluation } from "../../../../lib/persona/persona-store";
import { createAuthenticatedSupabase, getBearerToken } from "../../persona/evolution/_auth";

export const runtime = "nodejs";
export const maxDuration = 25;

const models = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"] as const;
const version = "1.0.0";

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
  const prompt = searchParams.get("prompt") ?? "standard";
  const load = searchParams.get("load") ?? "short";
  if (!scenarioName || !Object.hasOwn(scenarios, scenarioName) || (variant !== "a" && variant !== "b") || (prompt !== "standard" && prompt !== "compact" && prompt !== "deduplicated" && prompt !== "relevant") || (load !== "short" && load !== "long" && load !== "diverse")) {
    return json({ error: "invalid_fixture" }, 400);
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
    const { input, historyCount, fixtureVersion } = buildVoiceComparisonInput(persona, scenarioName as keyof typeof scenarios, prompt, load);
    const raw = await generateGroqFallback(input, {
      apiKey,
      model: models[variant === "a" ? 0 : 1],
      telemetrySink: row => { observed = row; },
      structuredSchema: replySchema,
      onProviderError: category => { providerError = category; },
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
        providerError,
      });
      return json({
        error: "generation_failed",
        providerStatus: observed?.http_status ?? null,
        providerError,
        retryAfter: observed?.retry_after ?? null,
        usage,
      }, 502);
    }
    return json({ scenario: scenarioName, variant, personaVersion: version, fixtureVersion, prompt, historyCount, input: input.userText, reply: JSON.parse(raw).reply, usage });
  } catch {
    console.warn("GROQ_VOICE_CHECK_FAILED", { scenario: scenarioName, variant, stage: "unexpected" });
    return json({ error: "voice_check_unavailable" }, 503);
  }
}
