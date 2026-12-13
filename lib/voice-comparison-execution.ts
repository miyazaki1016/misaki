import { isRetiredVoiceCandidate, type VoiceTrial, type TrialState } from "./voice-comparison-plan.ts";
import type { ComparisonResult } from "./voice-comparison-provider.ts";

export type TaskKind = "reply" | "analysis";
export type Attempt = { trial: VoiceTrial; kind: TaskKind };
export type AttemptResult = Pick<ComparisonResult, "status" | "outcome"> & Partial<Omit<ComparisonResult,"status"|"outcome">> & { reason?: "budget_blocked" | "usage_unconfirmed" | "invalid_reply"; evidence?: unknown };
type Provider = VoiceTrial["provider"];
export type BatchSnapshot = {
  states: Readonly<Record<string, TrialState>>;
  blockedProviders: ReadonlySet<Provider>;
  remainingCalls: Readonly<Record<Provider, number>>;
};
/** Persistence must atomically claim, count and finish each physical attempt.
 * A crash leaves the attempt uncertain; no automatic resend.
 * This interface deliberately does not provide a volatile production implementation.
 */
export interface BatchStore {
  read(): Promise<BatchSnapshot>;
  claim(attempt: Attempt): Promise<boolean>;
  finish(attempt: Attempt, result: AttemptResult): Promise<void>;
  markUncertain(attempt: Attempt): Promise<void>;
}
export function attemptId(attempt: Attempt) { return `${attempt.trial.id}:${attempt.kind}`; }
/** One step per invocation. Claim must enforce provider budgets, pacing and compare-and-set across processes. */
export async function executeNextVoiceAttempt(plan: readonly VoiceTrial[], store: BatchStore,
  invoke: (attempt: Attempt) => Promise<AttemptResult>): Promise<"idle" | "claimed_elsewhere" | "recorded" | "uncertain"> {
  const snapshot = await store.read();
  if (Object.values(snapshot.states).includes("in_flight")) return "idle";
  const blocked = new Set(snapshot.blockedProviders);
  for (const provider of ["gemini","groq","cloudflare"] as const)
    if (snapshot.remainingCalls[provider] <= 0) blocked.add(provider);
  // Only analyze when this exact trial has a completed reply.
  let attempt: Attempt | undefined;
  for (const trial of plan) {
    if (isRetiredVoiceCandidate(trial.candidate) || blocked.has(trial.provider)) continue;
    const reply = snapshot.states[attemptId({trial,kind:"reply"})];
    const analysis = snapshot.states[attemptId({trial,kind:"analysis"})];
    if (reply === "succeeded" && (!analysis || analysis === "pending")) { attempt={trial,kind:"analysis"}; break; }
    if (!reply || reply === "pending") { attempt={trial,kind:"reply"}; break; }
  }
  if (!attempt) return "idle";
  if (!await store.claim(attempt)) return "claimed_elsewhere";
  try {
    const result = await invoke(attempt);
    await store.finish(attempt,result);
    return "recorded";
  } catch {
    await store.markUncertain(attempt);
    return "uncertain";
  }
}
