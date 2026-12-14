import { runGeminiDiagnostic } from "./gemini-diagnostic.ts";
import { generateGeminiJson, GEMINI_CHAT_MODEL, type GeminiJsonRequest } from "./gemini-json-generator.ts";
import { normalizeGeminiUsage, type GeminiUsage } from "./gemini-usage-telemetry.ts";
import { relationshipEvidenceRequest } from "./relationship-analyzer-v1.ts";
import { buildVoiceComparisonInput } from "./voice-comparison-input.ts";

/**
 * One-night production-shape reproduction test for Gemini 503s (Issue #272).
 * Synthetic input only. No DB writes, no telemetry sink, no reply text returned.
 * Caps: per slot control 1 + reply 3 + analysis 3 = 7 calls; 3 slots = 21.
 * A 429 anywhere stops everything (caller must not continue; the route also
 * latches a per-instance stop flag).
 */
export const reproSlots = [1, 2, 3] as const;
/**
 * Hard expiry baked into code instead of an env var: the Vercel env could
 * not be set from the Muse side and the diagnostic token value is not
 * available there either, so tonight's run must need no env addition and
 * no token handoff. After this instant the route answers 404; removing
 * the route entirely is the follow-up cleanup.
 */
export const REPRO_EXPIRES_AT_UTC = "2026-12-15T14:00:00Z";
export function isReproWindowOpen(nowMs: number): boolean {
  return nowMs < Date.parse(REPRO_EXPIRES_AT_UTC);
}
export type ReproSlot = typeof reproSlots[number];
export type ReproStage = "control" | "reply" | "analysis";
/** Approved order per slot: D->F, F->D, D->F. */
export const reproOrder: Record<ReproSlot, readonly ReproStage[]> = {
  1: ["control", "reply", "analysis"],
  2: ["reply", "analysis", "control"],
  3: ["control", "reply", "analysis"],
};

export type ReproAttempt = {
  stage: ReproStage;
  attempt: number;
  startedAt: string;
  status: number | null;
  category: string | null;
  generated: boolean;
  latencyMs: number;
  usage: GeminiUsage;
};

export type ReproStageResult = {
  slot: ReproSlot;
  stage: ReproStage;
  model: string;
  attempts: ReproAttempt[];
  /** Final outcome of the stage. "not_run" is never returned by a stage call. */
  outcome: "success" | "failed" | "quota_stop";
  /** Reply stage only: whether a usable reply exists for the analysis stage. */
  replyAvailable?: boolean;
};

type Deps = {
  requestFetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const RETRYABLE = new Set([502, 503, 504]);
const TRANSIENT_WAITS_MS = [2_000, 5_000];
const TIMEOUT_WAIT_MS = 2_000;
const MAX_ATTEMPTS = 3;

function categoryOf(status: number | null, transportFailure?: string): string | null {
  if (transportFailure === "timeout") return "TIMEOUT";
  if (transportFailure === "network") return "TRANSPORT_ERROR";
  if (status === 503) return "UNAVAILABLE";
  if (status === 429) return "RESOURCE_EXHAUSTED";
  if (status !== null && status >= 500) return "INTERNAL";
  if (status !== null && status >= 400) return "HTTP_ERROR";
  return null;
}

type StageInput = Pick<GeminiJsonRequest, "systemInstruction" | "contents" | "userText" | "responseSchema">;

/**
 * Runs one stage with production retry timing but a hard cap of 3 physical
 * attempts and an immediate stop on 429. The shared adapter's own retries are
 * disabled so attempt counting here is exact; the request body each attempt
 * is identical to production's.
 */
async function runStage(
  stage: "reply" | "analysis",
  slot: ReproSlot,
  apiKey: string,
  input: StageInput,
  perAttemptTimeoutMs: number,
  totalTimeoutMs: number | undefined,
  deps: Deps,
): Promise<{ result: ReproStageResult; text: string | null }> {
  const sleep = deps.sleep ?? realSleep;
  const now = deps.now ?? Date.now;
  const attempts: ReproAttempt[] = [];
  const deadline = totalTimeoutMs === undefined ? Infinity : now() + totalTimeoutMs;
  let transientWaits = 0;
  let text: string | null = null;
  let outcome: ReproStageResult["outcome"] = "failed";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    const startedAt = new Date(now()).toISOString();
    const start = now();
    let usage = normalizeGeminiUsage(null);
    const response = await generateGeminiJson({
      ...input,
      apiKey,
      requestFetch: deps.requestFetch,
      timeoutMs: Math.min(perAttemptTimeoutMs, Math.max(1, remaining)),
      transientRetryDelaysMs: [],
      timeoutRetryDelaysMs: [],
      classifyTransportFailures: true,
      // In-memory collector only; never the production DB sink.
      telemetrySink: (row) => { usage = normalizeGeminiUsage({
        promptTokenCount: row.prompt_tokens, candidatesTokenCount: row.candidate_tokens,
        thoughtsTokenCount: row.thoughts_tokens, totalTokenCount: row.total_tokens,
        cachedContentTokenCount: row.cached_tokens,
      }); },
    }).catch(() => null);
    const latencyMs = Math.max(0, Math.round(now() - start));
    if (!response) {
      attempts.push({ stage, attempt, startedAt, status: null, category: "TRANSPORT_ERROR", generated: false, latencyMs, usage });
      break;
    }
    const generated = response.ok && typeof response.text === "string" && response.text.trim().length > 0;
    attempts.push({
      stage, attempt, startedAt,
      status: response.status === 0 ? null : response.status,
      category: generated ? null : categoryOf(response.status === 0 ? null : response.status, response.transportFailure),
      generated, latencyMs, usage,
    });
    if (response.status === 429) { outcome = "quota_stop"; break; }
    if (generated) { outcome = "success"; text = response.text; break; }
    if (attempt === MAX_ATTEMPTS) break;
    const isTimeout = response.transportFailure === "timeout";
    if (!isTimeout && !RETRYABLE.has(response.status)) break;
    const wait = isTimeout ? TIMEOUT_WAIT_MS : TRANSIENT_WAITS_MS[Math.min(transientWaits++, TRANSIENT_WAITS_MS.length - 1)];
    if (now() + wait >= deadline) break;
    await sleep(wait);
  }
  return { result: { slot, stage, model: GEMINI_CHAT_MODEL, attempts, outcome }, text };
}

export async function runReproControl(slot: ReproSlot, apiKey: string, deps: Deps = {}): Promise<ReproStageResult> {
  // D: legacy normal filler diagnostic, measured with the same 30s deadline
  // as the production reply first attempt (not the old 15s).
  const fetchImpl = deps.requestFetch;
  const originalFetch = globalThis.fetch;
  if (fetchImpl) globalThis.fetch = fetchImpl;
  try {
    const r = await runGeminiDiagnostic(apiKey, "normal", 30_000);
    return {
      slot, stage: "control", model: r.model,
      attempts: [{
        stage: "control", attempt: 1, startedAt: r.startedAt, status: r.status,
        category: r.category, generated: r.generated, latencyMs: r.latencyMs, usage: r.usage,
      }],
      outcome: r.status === 429 ? "quota_stop" : r.generated ? "success" : "failed",
    };
  } finally {
    if (fetchImpl) globalThis.fetch = originalFetch;
  }
}

/** F reply: production shape — no responseSchema, no maxOutputTokens. */
export async function runReproReply(
  slot: ReproSlot, apiKey: string, persona: string, deps: Deps = {},
): Promise<{ result: ReproStageResult; replyText: string | null; userText: string }> {
  const { input } = buildVoiceComparisonInput(persona, "daily", "standard", "diverse");
  const { result, text } = await runStage("reply", slot, apiKey, input, 30_000, 40_000, deps);
  let replyText: string | null = null;
  if (result.outcome === "success" && text) {
    try {
      const parsed = JSON.parse(text);
      replyText = typeof parsed?.reply === "string" && parsed.reply.trim() ? parsed.reply : text;
    } catch { replyText = text; }
  }
  result.replyAvailable = replyText !== null;
  return { result, replyText, userText: input.userText };
}

/** F analysis: production evidence request — schema is sent, 10s per attempt. */
export async function runReproAnalysis(
  slot: ReproSlot, apiKey: string, userText: string, replyText: string, deps: Deps = {},
): Promise<ReproStageResult> {
  const turn = {
    requestId: `gemini-repro-slot-${slot}`,
    message: userText,
    reply: replyText,
    savedAt: new Date((deps.now ?? Date.now)()).toISOString(),
  };
  const { result } = await runStage("analysis", slot, apiKey, relationshipEvidenceRequest(turn), 10_000, undefined, deps);
  return result;
}
