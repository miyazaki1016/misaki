// GLM retest caller (Issue #261). Dispatch once per case, at least 60s
// apart: cap/1200, timeout-1/1200, timeout-2/1200. A 1800 rerun is only
// for a case whose 1200 result was finish_length, with separate approval.
// The diagnostic token comes from the workflow secret and is never logged.
import { writeFileSync, appendFileSync } from "node:fs";

const token = process.env.MISAKI_DIAGNOSTIC_TOKEN;
const caseId = process.env.GLM_CASE;
const maxTokens = process.env.GLM_MAX_TOKENS;
if (!token || !caseId || !maxTokens) {
  console.error("missing required env");
  process.exit(1);
}

const url = `https://misaki38-ai.com/api/internal/glm-retest?case=${encodeURIComponent(caseId)}&maxTokens=${encodeURIComponent(maxTokens)}`;
let result;
try {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.json().catch(() => null);
  result = { httpStatus: response.status, ...(body ?? { error: "invalid_response" }) };
} catch (error) {
  result = { httpStatus: null, error: error?.name === "TimeoutError" ? "caller_timeout" : "transport_error" };
}

writeFileSync("glm-retest-results.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `## GLM retest ${caseId} / ${maxTokens}\n\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\`\n`);
}
if (result.outcome === "quota_stop") {
  console.error("429 quota_stop: do not dispatch further cases");
  process.exit(2);
}
