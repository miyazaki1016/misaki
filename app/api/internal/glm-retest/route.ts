import { timingSafeEqual } from "node:crypto";
import { createServerSupabase } from "../../../../lib/canonical-state";
import {
  glmRetestCases, glmRetestMaxTokens, isGlmRetestWindowOpen, runGlmRetestCase,
  type GlmRetestCaseId, type GlmRetestMaxTokens,
} from "../../../../lib/glm-retest";
import { loadGlobalPersonaForEvaluation } from "../../../../lib/persona/persona-store";

export const runtime = "nodejs";
export const maxDuration = 60;
const json = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GLM retest (Issue #261), approved 2026-12-14. One POST runs one fixed
 * case at one token cap (20s timeout in the provider). Gated by
 * MISAKI_DIAGNOSTIC_TOKEN plus a hard-coded expiry
 * (GLM_RETEST_EXPIRES_AT_UTC in lib/glm-retest.ts). No DB writes:
 * persona is a read, reply text is never returned (length only).
 *
 * Per-instance state is best-effort on serverless: it refuses a repeat
 * of the same case+cap and latches a stop after any 429 on the same
 * warm instance, but cannot guarantee it across instances. The caller
 * must still follow the approved plan (60s intervals, max 6 replies,
 * 1,800 only after finish_length with separate approval, stop on 429).
 */
const executed = new Set<string>();
let quotaStopped = false;

export async function POST(request: Request) {
  const expected = process.env.MISAKI_DIAGNOSTIC_TOKEN?.trim();
  const cloudflareToken = process.env.CLOUDFLARE_WORKERS_AI_TOKEN?.trim();
  const cloudflareAccount = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!expected || expected.length < 32 || !cloudflareToken || !cloudflareAccount
      || !isGlmRetestWindowOpen(Date.now())) {
    return json({ error: "disabled" }, 404);
  }
  const actual = request.headers.get("authorization") ?? "";
  const a = Buffer.from(actual);
  const b = Buffer.from(`Bearer ${expected}`);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: "unauthorized" }, 401);

  const params = new URL(request.url).searchParams;
  const caseId = params.get("case") as GlmRetestCaseId;
  const maxTokens = Number(params.get("maxTokens")) as GlmRetestMaxTokens;
  if (!(caseId in glmRetestCases) || !glmRetestMaxTokens.includes(maxTokens)) {
    return json({ error: "invalid_case_or_max_tokens" }, 400);
  }
  if (quotaStopped) return json({ error: "quota_stopped" }, 409);
  const stateKey = `${caseId}:${maxTokens}`;
  if (executed.has(stateKey)) return json({ error: "already_executed" }, 409);
  executed.add(stateKey);

  try {
    const persona = await loadGlobalPersonaForEvaluation(createServerSupabase(), "1.0.0", "chat");
    if (!persona) return json({ error: "persona_unavailable" }, 503);
    const result = await runGlmRetestCase(caseId, maxTokens, persona,
      { cloudflareToken, cloudflareAccount });
    if (result.outcome === "quota_stop") quotaStopped = true;
    console.log("GLM_RETEST", result);
    return json(result);
  } catch {
    return json({ error: "glm_retest_unavailable" }, 503);
  }
}
