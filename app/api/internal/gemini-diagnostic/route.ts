import { createAuthenticatedSupabase, getBearerToken } from "../../persona/evolution/_auth";
import { diagnosticArms, runGeminiDiagnostic, type DiagnosticArm } from "../../../../lib/gemini-diagnostic";

export const runtime = "nodejs";
export const maxDuration = 25;
const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function authorize(request: Request) {
  const owner = process.env.MISAKI_GROQ_VOICE_CHECK_OWNER_UID?.trim();
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!owner || !key) return json({ error: "not_found" }, 404);
  const bearer = getBearerToken(request);
  if (!bearer) return json({ error: "unauthorized" }, 401);
  const { data, error } = await createAuthenticatedSupabase(bearer).auth.getUser(bearer);
  if (error || !data.user || data.user.is_anonymous || data.user.id !== owner) return json({ error: "unauthorized" }, 401);
  return { key };
}
export async function GET(request: Request) {
  const access = await authorize(request);
  return access instanceof Response ? access : json({ allowed: true });
}
export async function POST(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const arm = new URL(request.url).searchParams.get("arm");
  if (!diagnosticArms.includes(arm as DiagnosticArm)) return json({ error: "invalid_arm" }, 400);
  const result = await runGeminiDiagnostic(access.key, arm as DiagnosticArm);
  // Only fixed synthetic test metadata; never user content or raw provider errors.
  console.log("GEMINI_DIAGNOSTIC", result);
  return json(result);
}
