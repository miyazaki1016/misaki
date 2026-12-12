import { normalizeGeminiUsage, observeGeminiAttempt, type GeminiTelemetrySink } from "./gemini-usage-telemetry.ts";

export type GeminiJsonRequest = {
  apiKey: string;
  requestFetch?: typeof fetch;
  maxOutputTokens?: number;
  systemInstruction: string;
  contents: Array<{
    role: "user" | "model";
    parts: Array<{ text: string }>;
  }>;
  userText: string;
  timeoutMs?: number;
  transientRetryDelaysMs?: number[];
  timeoutRetryDelaysMs?: number[];
  totalTimeoutMs?: number;
  responseSchema?: Record<string, unknown>;
  telemetrySink?: GeminiTelemetrySink;
  classifyTransportFailures?: boolean;
};

export type GeminiJsonResponse = {
  ok: boolean;
  status: number;
  text: string | null;
  data: unknown;
  model: string;
  transportFailure?: "timeout" | "network";
  quotaFailure?: boolean;
};

const MODEL = "gemini-3.1-flash-lite";

/** Retry bodies were previously discarded. Observe a bounded clone off the retry path. */
function retryUsage(response: Response) {
  const unknown = normalizeGeminiUsage(null);
  try {
    const clone = response.clone();
    const reader = clone.body?.getReader();
    if (!reader) return Promise.resolve(unknown);
    return new Promise<ReturnType<typeof normalizeGeminiUsage>>(resolve => {
      let finished = false;
      const finish = (usage: ReturnType<typeof normalizeGeminiUsage>) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve(usage);
        void reader.cancel().catch(() => {});
      };
      const timer = setTimeout(() => finish(unknown), 2_000);
      void (async () => {
        const decoder = new TextDecoder();
        let body = "";
        try {
          while (!finished) {
            const { done, value } = await reader.read();
            if (done) { body += decoder.decode(); finish(normalizeGeminiUsage(JSON.parse(body)?.usageMetadata)); return; }
            body += decoder.decode(value, { stream: true });
            if (body.length > 1_000_000) { finish(unknown); return; }
          }
        } catch { finish(unknown); }
      })();
    });
  } catch { return Promise.resolve(unknown); }
}

export async function generateGeminiJson(
  request: GeminiJsonRequest
): Promise<GeminiJsonResponse> {
  const generationConfig: Record<string, unknown> = {
    responseMimeType: "application/json",
  };
  if (request.responseSchema) generationConfig.responseSchema = request.responseSchema;
  if (request.maxOutputTokens !== undefined) generationConfig.maxOutputTokens = request.maxOutputTokens;

  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: request.systemInstruction }],
    },
    contents: [
      ...request.contents,
      {
        role: "user",
        parts: [{ text: request.userText }],
      },
    ],
    generationConfig,
  });

  const transientRetryDelaysMs =
    request.transientRetryDelaysMs ?? [2_000, 5_000];
  const timeoutRetryDelaysMs =
    request.timeoutRetryDelaysMs ?? [2_000];
  let transientAttempt = 0;
  let timeoutAttempt = 0;
  let physicalAttempt = 0;
  let quotaFailure = false;
  const deadline = request.totalTimeoutMs === undefined ? Infinity : performance.now() + request.totalTimeoutMs;

  while (true) {
    const attemptNo = ++physicalAttempt;
    const occurredAt = new Date().toISOString();
    const startedAt = performance.now();
    let httpLatencyMs: number | null = null;
    const observe = (status: number | null, success: boolean, metadata?: unknown, usage?: ReturnType<typeof retryUsage>) =>
      observeGeminiAttempt(request.telemetrySink, {
        ...normalizeGeminiUsage(metadata), model: MODEL, attempt_no: attemptNo,
        http_status: status, success, latency_ms: httpLatencyMs ?? Math.max(0, Math.round(performance.now() - startedAt)),
        occurred_at: occurredAt,
      }, usage);
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Math.min(request.timeoutMs ?? 30_000, Math.max(1, deadline - performance.now()))
    );

    let response: Response;
    try {
      response = await (request.requestFetch ?? fetch)(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${request.apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body,
        }
      );
      httpLatencyMs = Math.max(0, Math.round(performance.now() - startedAt));
    } catch (error) {
      clearTimeout(timeout);
      observe(null, false);
      if (
        error instanceof Error &&
        error.name === "AbortError" &&
        timeoutAttempt < timeoutRetryDelaysMs.length &&
        performance.now() + timeoutRetryDelaysMs[timeoutAttempt] < deadline
      ) {
        const delayMs = timeoutRetryDelaysMs[timeoutAttempt++];
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      const transportFailure = controller.signal.aborted ? "timeout" : error instanceof TypeError ? "network" : null;
      if (request.classifyTransportFailures && transportFailure) {
        return { ok: false, status: 0, text: null, data: null, model: MODEL, transportFailure, quotaFailure };
      }
      throw error;
    }

    if (response.status === 429) quotaFailure = true;
    const retryable = [429, 502, 503, 504].includes(response.status) ||
      (request.classifyTransportFailures && response.status >= 500 && response.status <= 599);
    if (
      retryable &&
      transientAttempt < transientRetryDelaysMs.length &&
      performance.now() + transientRetryDelaysMs[transientAttempt] < deadline
    ) {
      clearTimeout(timeout);
      if (request.telemetrySink) observe(response.status, response.ok, undefined, retryUsage(response));
      const delayMs = transientRetryDelaysMs[transientAttempt++];
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    if (request.totalTimeoutMs === undefined) clearTimeout(timeout);
    let data: any;
    try { data = await response.json(); }
    catch (error) {
      observe(response.status, response.ok);
      if (request.classifyTransportFailures && !response.ok) {
        return { ok: false, status: response.status, text: null, data: null, model: MODEL, quotaFailure };
      }
      if (request.classifyTransportFailures && controller.signal.aborted) {
        return { ok: false, status: 0, text: null, data: null, model: MODEL, transportFailure: "timeout", quotaFailure };
      }
      throw error;
    }
    finally { clearTimeout(timeout); }
    observe(response.status, response.ok, data?.usageMetadata);
    const text =
      typeof data?.candidates?.[0]?.content?.parts?.[0]?.text === "string"
        ? data.candidates[0].content.parts[0].text
        : null;

    return {
      ok: response.ok,
      status: response.status,
      text,
      data,
      model: MODEL,
      ...(request.classifyTransportFailures && quotaFailure ? { quotaFailure } : {}),
    };
  }
}

export const GEMINI_CHAT_MODEL = MODEL;
