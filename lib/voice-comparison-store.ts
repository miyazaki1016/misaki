import { attemptId, type Attempt, type AttemptResult, type BatchSnapshot, type BatchStore } from "./voice-comparison-execution.ts";
import { buildVoiceComparisonPlan, isRetiredVoiceCandidate, type VoiceTrial, type TrialState } from "./voice-comparison-plan.ts";

type Provider = VoiceTrial["provider"];
const providers = ["gemini","groq","cloudflare"] as const;
export type Budget = Record<Provider, { calls: number; intervalMs: number }>;
export type StoredBatch = {
  revision: number; runId: string; repetitions: 1 | 3; budget: Budget;
  states: Record<string, TrialState>; results: Record<string, AttemptResult>;
  spent: Record<Provider, number>; lastClaim: Partial<Record<Provider, number>>;
  blocked: Provider[]; claimedAt: number | null;
  assessment?: {scores: unknown; summary: unknown};
};
/** Single-row, durable atomic CAS. Must not use process-local state in production. */
export interface BatchRepository {
  read(): Promise<StoredBatch>;
  compareAndSet(expectedRevision: number, next: StoredBatch): Promise<boolean>;
}
export function newStoredBatch(runId: string, repetitions: 1 | 3, budget: Budget): StoredBatch {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(runId)) throw Error("invalid_run");
  buildVoiceComparisonPlan(repetitions);
  const limits = {gemini:24*repetitions,groq:48*repetitions,cloudflare:48*repetitions};
  for (const p of providers) {
    const b=budget[p];
    if (!Number.isSafeInteger(b?.calls) || b.calls<0 || b.calls>limits[p] ||
        !Number.isSafeInteger(b.intervalMs) || b.intervalMs<60_000) throw Error("invalid_budget");
  }
  return {revision:0,runId,repetitions,budget:structuredClone(budget),states:{},results:{},
    spent:{gemini:0,groq:0,cloudflare:0},lastClaim:{},blocked:[],claimedAt:null};
}
const eligible = (row:StoredBatch, attempt:Attempt) => {
  const expected=buildVoiceComparisonPlan(row.repetitions).find(t=>t.id===attempt.trial.id);
  return expected && JSON.stringify(expected)===JSON.stringify(attempt.trial) &&
    (attempt.kind==="reply" || attempt.kind==="analysis");
};
export class DurableVoiceBatchStore implements BatchStore {
  private readonly repo: BatchRepository;
  private readonly now: () => number;
  constructor(repo:BatchRepository, now=()=>Date.now()) { this.repo=repo; this.now=now; }
  async read():Promise<BatchSnapshot> {
    const r=await this.repo.read(), blocked=new Set(r.blocked), now=this.now();
    for (const p of providers) if (r.lastClaim[p]!==undefined && now-r.lastClaim[p]!<r.budget[p].intervalMs) blocked.add(p);
    return {states:r.states,blockedProviders:blocked,remainingCalls:Object.fromEntries(providers.map(p=>[p,r.budget[p].calls-r.spent[p]])) as Record<Provider,number>};
  }
  async claim(a:Attempt) {
    const r=await this.repo.read(), id=attemptId(a), p=a.trial.provider, now=this.now();
    if (r.assessment || isRetiredVoiceCandidate(a.trial.candidate) || !eligible(r,a) || Object.values(r.states).includes("in_flight") ||
        (r.states[id]!==undefined && r.states[id]!=="pending") || r.blocked.includes(p) ||
        r.spent[p]>=r.budget[p].calls || (r.lastClaim[p]!==undefined && now-r.lastClaim[p]!<r.budget[p].intervalMs) ||
        (a.kind==="analysis" && r.states[attemptId({trial:a.trial,kind:"reply"})]!=="succeeded")) return false;
    const next=structuredClone(r);next.revision++;next.states[id]="in_flight";next.spent[p]++;
    next.lastClaim[p]=now;next.claimedAt=now;
    return this.repo.compareAndSet(r.revision,next);
  }
  async finish(a:Attempt,result:AttemptResult) {
    const r=await this.repo.read(),id=attemptId(a),p=a.trial.provider;
    if(!eligible(r,a)||r.states[id]!=="in_flight")throw Error("invalid_finish");
    const next=structuredClone(r);next.revision++;next.states[id]=result.outcome==="success"&&result.status===200?"succeeded":"failed";
    next.results[id]=structuredClone(result);next.claimedAt=null;
    if(result.status===429 || result.status===403 || result.status===410 || (a.trial.candidate==="cloudflare-glm" && result.diagnostic==="timeout") || result.outcome==="not_configured" || result.reason==="usage_unconfirmed")next.blocked=[...new Set([...next.blocked,p])];
    if(!await this.repo.compareAndSet(r.revision,next))throw Error("finish_conflict");
  }
  async markUncertain(a:Attempt) {
    const r=await this.repo.read(),id=attemptId(a);
    if(!eligible(r,a)||r.states[id]!=="in_flight")return;
    const next=structuredClone(r);next.revision++;next.states[id]="uncertain";next.claimedAt=null;
    // Fail closed for this provider after an unconfirmed physical attempt.
    next.blocked=[...new Set([...next.blocked,a.trial.provider])];
    if(!await this.repo.compareAndSet(r.revision,next))throw Error("uncertain_conflict");
  }
}
