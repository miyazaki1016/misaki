import type { GeminiJsonRequest, GeminiJsonResponse } from "./gemini-json-generator.ts";
import { normalizeGeminiUsage, observeGeminiAttempt, type GeminiTelemetrySink } from "./gemini-usage-telemetry.ts";

export function groqFallbackReason(result: GeminiJsonResponse): string | null {
  if (result.ok || result.quotaFailure) return null;
  if (result.transportFailure) return `gemini_${result.transportFailure}_all_attempts_failed`;
  if (result.status >= 500 && result.status <= 599) {
    return `gemini_${result.status}_all_attempts_failed`;
  }
  return null;
}

export async function generateGroqFallback(
  request: Pick<GeminiJsonRequest, "systemInstruction" | "contents" | "userText">,
  config: { apiKey: string; model: string; telemetrySink: GeminiTelemetrySink },
): Promise<string | null> {
  const startedAt = performance.now();
  const occurredAt = new Date().toISOString();
  let status: number | null = null;
  let retryAfter: string | null = null;
  let usage = normalizeGeminiUsage(null);
  let text: string | null = null;
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: request.systemInstruction },
          ...request.contents.map(({ role, parts }) => ({
            role: role === "model" ? "assistant" : "user",
            content: parts.map(part => part.text).join("\n"),
          })),
          { role: "user", content: request.userText },
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 1200,
        ...(config.model === "qwen/qwen3.8-27b"
          ? { reasoning_effort: "none", reasoning_format: "hidden" }
          : config.model === "openai/gpt-oss-120b"
            ? { reasoning_effort: "low", include_reasoning: false }
            : {}),
      }),
    });
    status = response.status;
    retryAfter = response.headers.get("retry-after")?.slice(0, 128) ?? null;
    if (!response.ok) return null;

    const data = await response.json();
    usage = normalizeGeminiUsage({
      promptTokenCount: data?.usage?.prompt_tokens,
      candidatesTokenCount: data?.usage?.completion_tokens,
      thoughtsTokenCount: data?.usage?.completion_tokens_details?.reasoning_tokens,
      totalTokenCount: data?.usage?.total_tokens,
    });
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    if (choice?.finish_reason !== "stop" || typeof content !== "string" || /<\/?think(?:ing)?\b/i.test(content)) {
      return null;
    }
    const parsed = JSON.parse(content);
    if (typeof parsed?.reply !== "string" || !parsed.reply.trim()) return null;
    text = content;
    return text;
  } catch {
    return null;
  } finally {
    observeGeminiAttempt(config.telemetrySink, {
      ...usage,
      model: config.model,
      attempt_no: 1,
      http_status: status,
      success: text !== null,
      latency_ms: Math.round(performance.now() - startedAt),
      occurred_at: occurredAt,
      retry_after: retryAfter,
    });
  }
}
