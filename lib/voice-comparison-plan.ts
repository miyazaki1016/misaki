/** Deterministic, network-free plan for the owner-only synthetic voice comparison. */
export const voiceCandidates = [
  { id: "gemini", provider: "gemini" },
  { id: "groq-a", provider: "groq" },
  { id: "groq-b", provider: "groq" },
  { id: "cloudflare-glm", provider: "cloudflare" },
  { id: "cloudflare-qwen", provider: "cloudflare" },
] as const;
export const voiceScenarios = ["daily", "reunion", "correction", "distance", "action", "difficult"] as const;
export const voicePrompts = ["standard", "relevant"] as const;
export type VoiceTrial = {
  id: string;
  candidate: typeof voiceCandidates[number]["id"];
  provider: typeof voiceCandidates[number]["provider"];
  scenario: typeof voiceScenarios[number];
  prompt: typeof voicePrompts[number];
  load: "diverse";
  repetition: number;
};
/** Retained in the historical plan for stable IDs, never dispatched. */
export const isRetiredVoiceCandidate = (candidate: VoiceTrial["candidate"]) => candidate === "cloudflare-qwen";
export function buildVoiceComparisonPlan(repetitions: 1 | 3): VoiceTrial[] {
  if (repetitions !== 1 && repetitions !== 3) throw new Error("invalid_repetitions");
  const trials: VoiceTrial[] = [];
  // Complete each pass across all models before starting the next repetition.
  for (let repetition = 1; repetition <= repetitions; repetition++) {
    for (const scenario of voiceScenarios) {
      for (const prompt of voicePrompts) {
        for (const { id: candidate, provider } of voiceCandidates) {
          trials.push({ id: `voice-v1:${candidate}:${scenario}:${prompt}:diverse:${repetition}`,
            candidate, provider, scenario, prompt, load: "diverse", repetition });
        }
      }
    }
  }
  return trials;
}
/** Uncertain in-flight requests are not retryable automatically. */
export type TrialState = "pending" | "in_flight" | "succeeded" | "failed" | "uncertain";
export function nextVoiceTrial(
  plan: readonly VoiceTrial[],
  states: Readonly<Record<string, TrialState>>,
  blockedProviders: ReadonlySet<VoiceTrial["provider"]>,
): VoiceTrial | undefined {
  if (plan.some(trial => states[trial.id] === "in_flight")) return undefined;
  return plan.find(trial => (states[trial.id] === undefined || states[trial.id] === "pending") &&
    !isRetiredVoiceCandidate(trial.candidate) && !blockedProviders.has(trial.provider));
}
