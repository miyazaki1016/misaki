import { writeFile } from "node:fs/promises";
import { randomInt } from "node:crypto";
const token = process.env.MISAKI_DIAGNOSTIC_TOKEN;
const start = Date.parse(process.env.MISAKI_DIAGNOSTIC_START_UTC ?? "");
const active = Number.isFinite(start) && Date.now() >= start && Date.now() < start + 72 * 3600_000;
if (!active || !token || token.length < 32) {
  console.log("Diagnostic disabled or outside the approved window.");
  process.exit(0);
}
const arms = ["minimal", "normal", "alternate"];
for (let i = arms.length - 1; i > 0; i--) {
  const j = randomInt(i + 1);
  [arms[i], arms[j]] = [arms[j], arms[i]];
}
const results = [];
try {
  for (const [i, arm] of arms.entries()) {
    if (Date.now() >= start + 72 * 3600_000) throw new Error("Approved window ended");
    const res = await fetch("https://misaki38-ai.com/api/internal/gemini-diagnostic/scheduled?arm=" + arm, {
      method: "POST", headers: { Authorization: "Bearer " + token }, redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error("Diagnostic endpoint rejected request: HTTP " + res.status);
    const row = await res.json();
    if (row.arm !== arm || !("status" in row)) throw new Error("Invalid diagnostic response");
    results.push(row);
    // Persist after each trial, including quota failure.
    await writeFile("gemini-diagnostic-results.json", JSON.stringify(results, null, 2));
    console.log(JSON.stringify(row));
    if (row.status === 429) throw new Error("429: halt subsequent scheduled runs");
    if (i < arms.length - 1) await new Promise(resolve => setTimeout(resolve, 10_000));
  }
} catch (error) {
  console.error("Diagnostic stopped.", error instanceof Error ? error.message : "unknown failure");
  process.exitCode = 1;
}
