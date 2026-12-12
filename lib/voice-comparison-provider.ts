import { GEMINI_CHAT_MODEL, generateGeminiJson, type GeminiJsonRequest } from "./gemini-json-generator.ts";
import type { VoiceTrial } from "./voice-comparison-plan.ts";
import { parseRelationshipEvidenceResponse, relationshipEvidenceRequest } from "./relationship-analyzer-v1.ts";
import type { Turn } from "./relationship-engine-v1.ts";

export type ComparisonInput = Pick<GeminiJsonRequest, "systemInstruction" | "contents" | "userText" | "responseSchema">;
type Credentials = { gemini?: string; groq?: string; cloudflareToken?: string; cloudflareAccount?: string };
export const comparisonModels = {
  gemini: GEMINI_CHAT_MODEL,
  "groq-a": "qwen/qwen3.8-27b",
  "groq-b": "openai/gpt-oss-120b",
  "cloudflare-glm": "@cf/zai-org/glm-4.7-flash",
  "cloudflare-qwen": "@cf/qwen/qwen3-30b-a3b-fp8",
} as const;
export type ComparisonResult = {
  status: number | null; latencyMs: number; inputTokens: number | null;
  outputTokens: number | null; reasoningTokens: number | null; totalTokens: number | null;
  retryAfter: string | null; outcome: "success" | "failed" | "not_configured";
  text: string | null;
};
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
const safeText = (v: unknown) => typeof v === "string" && v.trim() && !/<\/?think(?:ing)?\b/i.test(v) ? v : null;

/** Single attempt only; the caller must enforce durable provider budgets before dispatch. */
export async function runVoiceComparisonProvider(candidate: VoiceTrial["candidate"], input: ComparisonInput,
  credentials: Credentials, requestFetch: typeof fetch = fetch): Promise<ComparisonResult> {
  const start = performance.now();
  const result: ComparisonResult = { status: null, latencyMs: 0, inputTokens: null, outputTokens: null,
    reasoningTokens: null, totalTokens: null, retryAfter: null, outcome: "failed", text: null };
  const finish = () => ({ ...result, latencyMs: Math.max(0, Math.round(performance.now() - start)) });
  try {
    if (candidate === "gemini") {
      if (!credentials.gemini) { result.outcome = "not_configured"; return finish(); }
      const response = await generateGeminiJson({ ...input, apiKey: credentials.gemini,
        requestFetch, maxOutputTokens: 1200, timeoutMs: 10_000, totalTimeoutMs: 10_000, transientRetryDelaysMs: [], timeoutRetryDelaysMs: [],
        classifyTransportFailures: true, telemetrySink: row => {
          result.status = row.http_status; result.inputTokens = row.prompt_tokens;
          result.outputTokens = row.candidate_tokens; result.reasoningTokens = row.thoughts_tokens;
          result.totalTokens = row.total_tokens;
        } });
      result.status = response.status || null;
      result.text = response.ok ? safeText(response.text) : null;
    } else {
      const cloudflare = candidate.startsWith("cloudflare-");
      const key = cloudflare ? credentials.cloudflareToken : credentials.groq;
      const account = credentials.cloudflareAccount;
      if (!key || (cloudflare && (!account || !/^[a-f0-9]{32}$/i.test(account)))) {
        result.outcome = "not_configured"; return finish();
      }
      const endpoint = cloudflare
        ? `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`
        : "https://api.groq.com/openai/v1/chat/completions";
      const response = await requestFetch(endpoint, {
        method: "POST", redirect: "error", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ model: comparisonModels[candidate], messages: [
          { role: "system", content: input.systemInstruction },
          ...input.contents.map(({role, parts}) => ({ role: role === "model" ? "assistant" : "user", content: parts.map(p => p.text).join("\n") })),
          { role: "user", content: input.userText },
        ], response_format: { type: "json_object" }, ...(cloudflare ? { max_tokens: 1200 } : { max_completion_tokens: 1200 }),
          ...(candidate === "groq-a" ? { reasoning_effort: "none", reasoning_format: "hidden" } :
            candidate === "groq-b" ? { reasoning_effort: "low", include_reasoning: false } : {}) }),
      });
      result.status = response.status;
      result.retryAfter = response.headers.get("retry-after")?.slice(0,128) ?? null;
      if (!response.ok) return finish();
      const data = await response.json();
      result.inputTokens = count(data?.usage?.prompt_tokens);
      result.outputTokens = count(data?.usage?.completion_tokens);
      result.reasoningTokens = count(data?.usage?.completion_tokens_details?.reasoning_tokens);
      result.totalTokens = count(data?.usage?.total_tokens);
      const choice = data?.choices?.[0];
      result.text = choice?.finish_reason === "stop" ? safeText(choice?.message?.content) : null;
    }
    if (result.text) {
      const parsed = JSON.parse(result.text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) result.outcome = "success";
      else result.text = null;
    }
  } catch { result.text = null; }
  return finish();
}

/** Same evidence prompt/parser as production; no canonical write-path is invoked. */
export async function compareRelationshipEvidence(candidate: VoiceTrial["candidate"], turn: Turn,
  credentials: Credentials, requestFetch?: typeof fetch) {
  const result = await runVoiceComparisonProvider(candidate, relationshipEvidenceRequest(turn), credentials, requestFetch);
  if (result.outcome !== "success" || !result.text) return { ...result, evidence: null };
  try { return { ...result, evidence: parseRelationshipEvidenceResponse(result.text, turn) }; }
  catch { return { ...result, outcome: "failed" as const, text: null, evidence: null }; }
}
