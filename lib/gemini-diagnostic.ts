import { normalizeGeminiUsage } from "./gemini-usage-telemetry.ts";

export const diagnosticArms = ["minimal", "normal", "alternate"] as const;
export type DiagnosticArm = typeof diagnosticArms[number];
export const diagnosticModels = {
  minimal: "gemini-3.1-flash-lite",
  normal: "gemini-3.1-flash-lite",
  alternate: "gemini-3.8-flash",
} as const;

// Synthetic filler only; the real input token count is reported on success.
const filler = Array.from({ length: 180 }, (_, i) =>
  `Synthetic observation ${i + 1}: The imaginary garden has a stone path near a wooden bench. A small blue notebook contains a list of fictional plants, weather observations, walking routes, and weekly tasks. This passage is unrelated to the greeting and contains no personal details.`
).join("\n");
const greeting = "こんにちは。JSON形式で短い挨拶を返してください。";

function errorCategory(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const error = (value as { error?: { status?: unknown; message?: unknown } }).error;
  const status = error?.status;
  const allowed = ["UNAVAILABLE", "RESOURCE_EXHAUSTED", "INVALID_ARGUMENT", "UNAUTHENTICATED", "PERMISSION_DENIED", "NOT_FOUND", "INTERNAL", "DEADLINE_EXCEEDED"];
  return typeof status === "string" && allowed.includes(status) ? status : null;
}

export async function runGeminiDiagnostic(apiKey: string, arm: DiagnosticArm, timeoutMs = 15_000) {
  const model = diagnosticModels[arm];
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const body = {
    ...(arm === "normal" ? { systemInstruction: { parts: [{ text: filler }] } } : {}),
    contents: [{ role: "user", parts: [{ text: greeting }] }],
    generationConfig: { responseMimeType: "application/json" },
  };
  let status: number | null = null;
  let category: string | null = null;
  let usage = normalizeGeminiUsage(null);
  let generated = false;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    status = response.status;
    const data = await response.json().catch(() => null);
    category = errorCategory(data);
    usage = normalizeGeminiUsage(data?.usageMetadata);
    generated = response.ok && typeof data?.candidates?.[0]?.content?.parts?.[0]?.text === "string";
    if (response.ok && !generated) category = "EMPTY_OR_INVALID_RESPONSE";
  } catch {
    category = controller.signal.aborted ? "TIMEOUT" : "TRANSPORT_ERROR";
  } finally {
    clearTimeout(timeout);
  }
  return { arm, model, startedAt, status, category, generated, latencyMs: Math.round(performance.now() - start), usage };
}
