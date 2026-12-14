import { timingSafeEqual } from "node:crypto";
import { createServerSupabase } from "../../../../lib/canonical-state";
import {
  reproOrder, reproSlots, runReproAnalysis, runReproControl, runReproReply,
  type ReproSlot, type ReproStage,
} from "../../../../lib/gemini-repro";
import { loadGlobalPersonaForEvaluation } from "../../../../lib/persona/persona-store";

export const runtime = "nodejs";
export const maxDuration = 60;
const json = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * One-night Gemini 503 reproduction test (Issue #272), approved 2026-12-14.
 * One POST runs one stage of one slot (control / reply / analysis), so each
 * request stays within 60s. Caps: 3 slots x (1 + 3 + 3) = 21 calls max.
 * Gated by MISAKI_DIAGNOSTIC_TOKEN plus an explicit expiry
 * MISAKI_REPRO_UNTIL_UTC (must be within 48h). No DB writes: persona is a
 * read, telemetry sink is in-memory, reply text is held only in module
 * memory between the reply and analysis stages and never returned.
 *
 * Per-instance state below is best-effort on serverless: it refuses a repeat
 * of the same slot+stage and latches a stop after any 429 on the same warm
 * instance, but cannot guarantee it across instances. The caller must still
 * follow the approved schedule and stop on 429.
 */
const executed = new Set<string>();
const pendingReplies = new Map<number, { userText: string; replyText: string }>();
let quotaStopped = false;

export async function POST(request: Request) {
  const expected = process.env.MISAKI_DIAGNOSTIC_TOKEN?.trim();
  const until = Date.parse(process.env.MISAKI_REPRO_UNTIL_UTC ?? "");
  const key = process.env.GEMINI_API_KEY?.trim();
  const now = Date.now();
  if (!expected || expected.length < 32 || !key || !Number.isFinite(until) ||
      now >= until || until - now > 48 * 3600_000) {
    return json({ error: "disabled" }, 404);
  }
  const actual = request.headers.get("authorization") ?? "";
  const a = Buffer.from(actual);
  const b = Buffer.from(`Bearer ${expected}`);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: "unauthorized" }, 401);

  const params = new URL(request.url).searchParams;
  const slot = Number(params.get("slot")) as ReproSlot;
  const stage = params.get("stage") as ReproStage;
  if (!reproSlots.includes(slot) || !reproOrder[slot].includes(stage)) {
    return json({ error: "invalid_slot_or_stage" }, 400);
  }
  if (quotaStopped) return json({ error: "quota_stopped" }, 409);
  const stateKey = `${slot}:${stage}`;
  if (executed.has(stateKey)) return json({ error: "already_executed" }, 409);
  if (stage === "analysis" && !pendingReplies.has(slot)) {
    return json({ error: "reply_not_available" }, 409);
  }
  executed.add(stateKey);

  try {
    let result;
    if (stage === "control") {
      result = await runReproControl(slot, key);
    } else if (stage === "reply") {
      const persona = await loadGlobalPersonaForEvaluation(createServerSupabase(), "1.0.0", "chat");
      if (!persona) return json({ error: "persona_unavailable" }, 503);
      const reply = await runReproReply(slot, key, persona);
      if (reply.replyText) pendingReplies.set(slot, { userText: reply.userText, replyText: reply.replyText });
      result = reply.result;
    } else {
      const pending = pendingReplies.get(slot)!;
      pendingReplies.delete(slot);
      result = await runReproAnalysis(slot, key, pending.userText, pending.replyText);
    }
    if (result.outcome === "quota_stop") quotaStopped = true;
    console.log("GEMINI_REPRO", result);
    return json(result);
  } catch {
    return json({ error: "repro_unavailable" }, 503);
  }
}
