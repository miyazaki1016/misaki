import { GEMINI_CHAT_MODEL, generateGeminiJson, type GeminiJsonRequest } from "./gemini-json-generator.ts";
import { isRetiredVoiceCandidate, type VoiceTrial } from "./voice-comparison-plan.ts";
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
  finishReason?: string | null;
  diagnostic?: "retired_model" | "timeout" | "transport_error" | "http_error" | "finish_length" | "finish_other" | "reasoning_only" | "invalid_json" | "invalid_content";
};
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
const safeText = (v: unknown) => typeof v === "string" && v.trim() && !/<\/?think(?:ing)?\b/i.test(v) ? v : null;

/** Single attempt only; the caller must enforce durable provider budgets before dispatch. */
export async function runVoiceComparisonProvider(candidate: VoiceTrial["candidate"], input: ComparisonInput,
  credentials: Credentials, requestFetch: typeof fetch = fetch,
  options: { maxTokens?: number } = {}): Promise<ComparisonResult> {
  const start = performance.now();
  const result: ComparisonResult = { status: null, latencyMs: 0, inputTokens: null, outputTokens: null,
    reasoningTokens: null, totalTokens: null, retryAfter: null, outcome: "failed", text: null };
  const finish = () => ({ ...result, latencyMs: Math.max(0, Math.round(performance.now() - start)) });
  if (isRetiredVoiceCandidate(candidate)) { result.diagnostic = "retired_model"; return finish(); }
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
        signal: AbortSignal.timeout(candidate === "cloudflare-glm" ? 20_000 : 10_000),
        body: JSON.stringify({ model: comparisonModels[candidate], messages: [
          { role: "system", content: input.systemInstruction },
          ...input.contents.map(({role, parts}) => ({ role: role === "model" ? "assistant" : "user", content: parts.map(p => p.text).join("\n") })),
          { role: "user", content: input.userText },
        ], response_format: { type: "json_object" }, ...(cloudflare ? { max_tokens: options.maxTokens ?? 1200 } : { max_completion_tokens: options.maxTokens ?? 1200 }),
          ...(candidate === "groq-a" ? { reasoning_effort: "none", reasoning_format: "hidden" } :
            candidate === "groq-b" ? { reasoning_effort: "low", include_reasoning: false } : {}) }),
      });
      result.status = response.status;
      result.retryAfter = response.headers.get("retry-after")?.slice(0,128) ?? null;
      if (!response.ok) { result.diagnostic = "http_error"; return finish(); }
      const data = await response.json();
      result.inputTokens = count(data?.usage?.prompt_tokens);
      result.outputTokens = count(data?.usage?.completion_tokens);
      result.reasoningTokens = count(data?.usage?.completion_tokens_details?.reasoning_tokens);
      result.totalTokens = count(data?.usage?.total_tokens);
      const choice = data?.choices?.[0];
      result.finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
      result.text = choice?.finish_reason === "stop" ? safeText(choice?.message?.content) : null;
      if (!result.text) {
        if (choice?.finish_reason === "length") result.diagnostic = "finish_length";
        else if (choice?.finish_reason !== "stop") result.diagnostic = "finish_other";
        else if (!choice?.message?.content && (choice?.message?.reasoning_content || choice?.message?.reasoning || (result.reasoningTokens ?? 0) > 0)) result.diagnostic = "reasoning_only";
        else result.diagnostic = "invalid_content";
      }
    }
    if (result.text) {
      try {
        const parsed = JSON.parse(result.text);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) result.outcome = "success";
        else {result.text = null; result.diagnostic = "invalid_content";}
      } catch {result.text = null; result.diagnostic = "invalid_json";}
    }
  } catch (error) {
    result.text = null;
    result.diagnostic = error instanceof Error && ["TimeoutError","AbortError"].includes(error.name)
      ? "timeout" : result.status === 200 ? "invalid_json" : "transport_error";
  }
  if (result.outcome === "failed" && !result.diagnostic) result.diagnostic = result.status === null ? "transport_error" : result.status !== 200 ? "http_error" : "invalid_content";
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
