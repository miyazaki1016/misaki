import { readFileSync, appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const HOUR = 3600_000;
export function decide({ runs, totalCount, start, now, runId, runNumber }) {
  if (!Number.isFinite(start) || now < start || now >= start + 72 * HOUR)
    return "outside approved window";
  if (!Array.isArray(runs) || totalCount !== runs.length)
    throw new Error("Incomplete run history");
  if (!Number.isSafeInteger(runNumber) || runNumber < 1)
    throw new Error("Invalid run number");
  const current = runs.find(r => String(r.id) === runId);
  if (!current || current.run_number !== runNumber) throw new Error("Current run absent from history");
  if (runs.some(r => !Number.isSafeInteger(r.run_number) || !Number.isFinite(Date.parse(r.created_at))))
    throw new Error("Invalid run history");
  if (Date.parse(current.created_at) < start) return "run created outside approved window";
  const prior = runs.filter(r => String(r.id) !== runId && r.run_number < runNumber &&
    Date.parse(r.created_at) >= start);
  if (prior.length >= 72) return "run limit reached";
  if (prior.some(r => r.status !== "completed" || !["success", "skipped"].includes(r.conclusion)))
    return "prior failure or unfinished run";
  // Conservatively count even dry runs/skipped runs. Also protect delayed runs
  // whose execution crossed an hour boundary. Use fixed UTC hour slots.
  if (prior.some(r => {
    const times = [r.created_at, r.run_started_at, r.updated_at].map(Date.parse);
    if (times.some(t => !Number.isFinite(t))) throw new Error("Incomplete run timestamps");
    return Math.max(...times) >= Math.floor(now / HOUR) * HOUR;
  })) return "hourly slot already used";
  return "run";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const payload = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const result = decide({runs: payload.workflow_runs, totalCount: payload.total_count,
    start: Date.parse(process.env.START), now: Date.now(), runId: process.env.RUN_ID,
    runNumber: Number(process.env.RUN_NUMBER)});
  console.log("Diagnostic gate:", result);
  if (result === "run") appendFileSync(process.env.GITHUB_OUTPUT, "run=true\n");
}
