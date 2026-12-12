import type { ComparisonInput, ComparisonResult } from "./voice-comparison-provider.ts";
import type { StoredBatch } from "./voice-comparison-store.ts";
import type { VoiceTrial } from "./voice-comparison-plan.ts";

const providers=["gemini","groq","cloudflare"] as const;
type Provider=typeof providers[number];
export type ApprovedBudget = {
  runId:string; expiresAt:number; personaSha256:string;
  providers:Record<Provider,{requestTokens:number; totalTokens:number; neurons?:number}>;
};
const safeInt=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
export function readApprovedBudget(raw:string|undefined, row:StoredBatch, personaSha256:string, now=Date.now()):ApprovedBudget {
  if(!raw) throw Error("budget_not_approved");
  const p=JSON.parse(raw) as ApprovedBudget;
  if(p.runId!==row.runId||p.personaSha256!==personaSha256||!safeInt(p.expiresAt)||p.expiresAt<=now||p.expiresAt-now>86400000)
    throw Error("budget_not_approved");
  for(const provider of providers){
    const cap=p.providers?.[provider];
    if(!safeInt(cap?.requestTokens)||!safeInt(cap.totalTokens)||
      cap.requestTokens*row.budget[provider].calls>cap.totalTokens||
      (provider==="cloudflare"&&(!safeInt(cap.neurons)||Math.ceil(cap.requestTokens*36400/1e6)*row.budget[provider].calls>cap.neurons)))
      throw Error("budget_not_approved");
  }
  return p;
}
/** Deliberately conservative guard: UTF-8 length plus framing reserve, not provider tokenization.
 * Do not interpret this as a provider quota guarantee; actual usage is independently checked.
 */
export function estimatedReservation(input:ComparisonInput) {
  return new TextEncoder().encode(JSON.stringify(input)).length+512+1200;
}
export function allowsVoiceRequest(p:ApprovedBudget, provider:VoiceTrial["provider"], input:ComparisonInput){
  return estimatedReservation(input)<=p.providers[provider].requestTokens;
}
export function usageWithinReservation(p:ApprovedBudget, provider:VoiceTrial["provider"], result:ComparisonResult) {
  return result.totalTokens!==null && result.totalTokens<=p.providers[provider].requestTokens;
}
