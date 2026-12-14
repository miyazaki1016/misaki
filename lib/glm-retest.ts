import { buildVoiceComparisonInput, type VoicePrompt } from "./voice-comparison-input.ts";
import { runVoiceComparisonProvider } from "./voice-comparison-provider.ts";

/**
 * GLM retest (Issue #261), approved design 2026-12-14 (Issue #239
 * comment 7682572063). The initial voice run (voice-20261212-initial)
 * failed all 9 Cloudflare GLM replies: 1 hit the 1,200-token output cap
 * (daily/relevant/diverse, HTTP 200, outputTokens 1200) and 8 timed out
 * at the then 10s limit. PR #279 raised the GLM timeout to 20s.
 *
 * Retest scope is fixed server-side to exactly 3 of those cases:
 * the output-cap case plus two representative timeout cases. Each runs
 * once at 20s / 1,200 tokens; only a finish_length result may be rerun
 * once at 20s / 1,800 tokens (separate approval). Max 6 replies, no
 * analysis, stop on 429. Inputs are the same synthetic fixtures as the
 * initial run; no real conversation, memory, or DB writes.
 *
 * Hard-coded expiry so the route closes itself without env changes.
 */
export const GLM_RETEST_EXPIRES_AT_UTC = "2026-12-16T14:00:00Z";
export function isGlmRetestWindowOpen(nowMs: number) {
  return nowMs < Date.parse(GLM_RETEST_EXPIRES_AT_UTC);
}

export const glmRetestCases = {
  cap: { scenario: "daily", prompt: "relevant", load: "diverse", priorFailure: "finish_length" },
  "timeout-1": { scenario: "daily", prompt: "standard", load: "diverse", priorFailure: "timeout" },
  "timeout-2": { scenario: "action", prompt: "standard", load: "diverse", priorFailure: "timeout" },
} as const;
export type GlmRetestCaseId = keyof typeof glmRetestCases;
export const glmRetestMaxTokens = [1200, 1800] as const;
export type GlmRetestMaxTokens = typeof glmRetestMaxTokens[number];

export type GlmRetestResult = {
  caseId: GlmRetestCaseId;
  scenario: string;
  prompt: VoicePrompt;
  load: string;
  priorFailure: string;
  maxTokens: GlmRetestMaxTokens;
  startedAt: string;
  status: number | null;
  category: string | null;
  outcome: "success" | "failed" | "quota_stop" | "not_configured";
  finishReason: string | null;
  latencyMs: number;
  usage: { inputTokens: number | null; outputTokens: number | null; reasoningTokens: number | null; totalTokens: number | null };
  replyLength: number | null;
};

export async function runGlmRetestCase(
  caseId: GlmRetestCaseId,
  maxTokens: GlmRetestMaxTokens,
  persona: string,
  credentials: { cloudflareToken?: string; cloudflareAccount?: string },
  requestFetch: typeof fetch = fetch,
): Promise<GlmRetestResult> {
  const spec = glmRetestCases[caseId];
  const { input } = buildVoiceComparisonInput(persona, spec.scenario, spec.prompt, spec.load);
  const startedAt = new Date().toISOString();
  const r = await runVoiceComparisonProvider("cloudflare-glm", input, credentials, requestFetch, { maxTokens });
  return {
    caseId,
    scenario: spec.scenario,
    prompt: spec.prompt,
    load: spec.load,
    priorFailure: spec.priorFailure,
    maxTokens,
    startedAt,
    status: r.status,
    category: r.diagnostic ?? null,
    outcome: r.status === 429 ? "quota_stop" : r.outcome,
    finishReason: r.finishReason ?? null,
    latencyMs: r.latencyMs,
    usage: {
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      reasoningTokens: r.reasoningTokens,
      totalTokens: r.totalTokens,
    },
    replyLength: r.text ? r.text.length : null,
  };
}
