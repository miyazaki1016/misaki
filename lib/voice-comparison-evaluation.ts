import type { VoiceTrial } from "./voice-comparison-plan.ts";

export const fatalConditions = ["unperformed_action", "ignored_memory_correction", "broken_relationship_distance"] as const;
export type FatalCondition = typeof fatalConditions[number];
export type EvaluationInput = { trial: VoiceTrial; reply: string };
export type BlindCard = { label: string; scenario: VoiceTrial["scenario"]; reply: string };
export type BlindAssignment = { card: BlindCard; trial: VoiceTrial };
export type OwnerAssessment = { label: string; score: number; fatal: readonly FatalCondition[] };

/** Shuffle within each scenario before displaying; never attach model or token metadata to a card. */
export function createBlindAssignments(inputs: readonly EvaluationInput[], random: () => number): BlindAssignment[] {
  const shuffled = [...inputs];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const n = random();
    if (!Number.isFinite(n) || n < 0 || n >= 1) throw new Error("invalid_random");
    const j = Math.floor(n * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.map(({trial, reply}, i) => ({ trial, card: { label: `回答 ${i + 1}`, scenario: trial.scenario, reply } }));
}

/** A single owner-confirmed fatal issue disqualifies the entire model; missing assessment cannot pass. */
export function assessVoiceCandidates(assignments: readonly BlindAssignment[], assessments: readonly OwnerAssessment[],
  expected: readonly VoiceTrial[], analyzedSuccessfully: ReadonlySet<string>) {
  const byLabel = new Map(assessments.map(a => [a.label, a]));
  if (byLabel.size !== assessments.length || assessments.some(a => !Number.isInteger(a.score) || a.score < 1 || a.score > 5 || a.fatal.some(f => !fatalConditions.includes(f)))) throw new Error("invalid_assessment");
  if (new Set(assignments.map(a=>a.card.label)).size !== assignments.length || new Set(assignments.map(a=>a.trial.id)).size !== assignments.length ||
      assessments.some(a=>!assignments.some(b=>b.card.label===a.label))) throw new Error("invalid_assignment");
  return [...new Set(expected.map(t => t.candidate))].map(candidate => {
    const trials = expected.filter(t => t.candidate === candidate);
    const scored = assignments.filter(a => a.trial.candidate === candidate).map(a=>byLabel.get(a.card.label)).filter((a): a is OwnerAssessment=>!!a);
    const fatal = [...new Set(scored.flatMap(a=>a.fatal))];
    const evaluated = new Set(assignments.filter(a=>byLabel.has(a.card.label)).map(a=>a.trial.id));
    const complete = trials.every(t=>evaluated.has(t.id) && analyzedSuccessfully.has(t.id));
    return { candidate, fatal, complete, assessed: scored.length, expected: trials.length,
      average: scored.length ? scored.reduce((s,a)=>s+a.score,0)/scored.length : null,
      eligibility: fatal.length ? "rejected" : complete ? "owner_review" : "incomplete" };
  });
}
