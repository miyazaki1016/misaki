// Manual one-slot runner for the Gemini 503 reproduction test (Issue #272).
// Calls the production internal route stage by stage with the existing
// diagnostic token (GitHub secret MISAKI_DIAGNOSTIC_TOKEN), so no token
// value ever needs to change hands. The token is never logged.
//
// Order (approved design):
//   control-first: control -> 10s -> reply -> analysis (only if reply ok)
//   reply-first:   reply -> analysis (only if reply ok) -> 10s -> control
// A 429 (outcome "quota_stop") stops all remaining stages immediately.
// Results are written to gemini-repro-results.json after every stage and
// appended to the job summary when GITHUB_STEP_SUMMARY is set.
import { appendFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const ENDPOINT = "https://misaki38-ai.com/api/internal/gemini-repro";
const RESULT_FILE = "gemini-repro-results.json";
const STAGE_TIMEOUT_MS = 60_000;
const GAP_MS = 10_000;

export function stagePlan(order) {
  if (order === "control-first") return ["control", "reply", "analysis"];
  if (order === "reply-first") return ["reply", "analysis", "control"];
  throw new Error(`invalid order: ${order}`);
}

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runSlot({ slot, order, token, fetchImpl = fetch, sleep = realSleep, onStage }) {
  if (![1, 2, 3].includes(slot)) throw new Error(`invalid slot: ${slot}`);
  if (!token || token.length < 32) throw new Error("diagnostic token missing or too short");
  const results = [];
  let replyOk = false;
  let stopped = false;
  for (const [index, stage] of stagePlan(order).entries()) {
    if (stopped) break;
    if (stage === "analysis" && !replyOk) {
      results.push({ slot, stage, outcome: "not_run", reason: "reply_not_available" });
      await onStage?.(results);
      continue;
    }
    // 10s gap before the second group: control-first waits before reply,
    // reply-first waits before control. Reply->analysis runs back to back,
    // matching the production sequence.
    const needsGap = (order === "control-first" && stage === "reply") ||
      (order === "reply-first" && stage === "control");
    if (needsGap && index > 0) await sleep(GAP_MS);

    let row;
    try {
      const res = await fetchImpl(`${ENDPOINT}?slot=${slot}&stage=${stage}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(STAGE_TIMEOUT_MS),
      });
      const body = await res.json().catch(() => null);
      row = body && typeof body === "object"
        ? { slot, stage, httpStatus: res.status, ...body }
        : { slot, stage, httpStatus: res.status, outcome: "failed", error: "invalid_response" };
    } catch (error) {
      row = {
        slot, stage, httpStatus: null, outcome: "failed",
        error: error?.name === "TimeoutError" ? "stage_timeout" : "transport_error",
      };
    }
    results.push(row);
    await onStage?.(results);
    if (stage === "reply") replyOk = row.outcome === "success" && row.replyAvailable !== false;
    if (row.outcome === "quota_stop") stopped = true;
  }
  return results;
}

async function main() {
  const slot = Number(process.env.REPRO_SLOT);
  const order = process.env.REPRO_ORDER ?? "";
  const token = process.env.MISAKI_DIAGNOSTIC_TOKEN ?? "";
  const persist = async (results) => {
    await writeFile(RESULT_FILE, JSON.stringify({ slot, order, results }, null, 2));
  };
  let results;
  try {
    results = await runSlot({ slot, order, token, onStage: persist });
  } catch (error) {
    console.error("Repro runner stopped:", error instanceof Error ? error.message : "unknown failure");
    process.exitCode = 1;
    return;
  }
  await persist(results);
  for (const row of results) console.log(JSON.stringify(row));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = results.map((r) =>
      `| ${r.stage} | ${r.outcome ?? "-"} | ${r.httpStatus ?? "-"} | ${(r.attempts ?? []).map((a) => `${a.status ?? "null"}/${a.category ?? "ok"}`).join(", ") || "-"} |`);
    await appendFile(process.env.GITHUB_STEP_SUMMARY, [
      `## Gemini 503 repro slot ${slot} (${order})`, "",
      "| stage | outcome | http | attempts (status/category) |",
      "|---|---|---|---|", ...lines, "",
    ].join("\n"));
  }
  if (results.some((r) => r.outcome === "quota_stop")) {
    console.error("429 quota_stop: remaining stages were not run.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
