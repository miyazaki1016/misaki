import { timingSafeEqual } from "node:crypto";
import { diagnosticArms, runGeminiDiagnostic, type DiagnosticArm } from "../../../../../lib/gemini-diagnostic";

export const runtime = "nodejs";
export const maxDuration = 25;
const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const expected = process.env.MISAKI_DIAGNOSTIC_TOKEN?.trim();
  const start = Date.parse(process.env.MISAKI_DIAGNOSTIC_START_UTC ?? "");
  const key = process.env.GEMINI_API_KEY?.trim();
  const now = Date.now();
  if (!expected || expected.length < 32 || !key || !Number.isFinite(start) || now < start || now >= start + 72 * 3600_000) {
    return json({ error: "disabled" }, 404);
  }
  const actual = request.headers.get("authorization") ?? "";
  const a = Buffer.from(actual);
  const b = Buffer.from(`Bearer ${expected}`);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: "unauthorized" }, 401);
  const arm = new URL(request.url).searchParams.get("arm");
  if (!diagnosticArms.includes(arm as DiagnosticArm)) return json({ error: "invalid_arm" }, 400);
  const result = await runGeminiDiagnostic(key, arm as DiagnosticArm);
  console.log("GEMINI_DIAGNOSTIC_SCHEDULED", result);
  return json(result);
}
