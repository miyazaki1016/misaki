import {createHash} from "node:crypto";
import type { ComparisonInput, ComparisonResult } from "./voice-comparison-provider.ts";
import type { StoredBatch } from "./voice-comparison-store.ts";
import type { VoiceTrial } from "./voice-comparison-plan.ts";

const providers=["gemini","groq","cloudflare"] as const;
type Provider=typeof providers[number];
export type ApprovedBudget = {
  runId:string; expiresAt:number; personaSha256:string;
  providers:Record<Provider,{requestTokens:number; totalTokens:number; neurons?:number}>;
  verifiedInputs?: Record<string,{candidate:VoiceTrial["candidate"]; inputTokensUpperBound:number; evidence:string}>;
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
      (provider==="cloudflare"&&(!safeInt(cap.neurons)||cloudflareReservation(cap.requestTokens)*row.budget[provider].calls>cap.neurons)))
      throw Error("budget_not_approved");
  }
  if(p.verifiedInputs!==undefined){
    if(!p.verifiedInputs||typeof p.verifiedInputs!=="object"||Array.isArray(p.verifiedInputs))throw Error("budget_not_approved");
    for(const [hash,v] of Object.entries(p.verifiedInputs)){
      if(!/^[a-f0-9]{64}$/.test(hash)||!v||!["gemini","groq-a","groq-b","cloudflare-glm","cloudflare-qwen"].includes(v.candidate)||
        !safeInt(v.inputTokensUpperBound)||typeof v.evidence!=="string"||!v.evidence.trim())throw Error("budget_not_approved");
    }
  }
  return p;
}
/** UI readiness, never a substitute for the POST authorization check. */
export function approvalAvailability(flag:string|undefined,raw:string|undefined,row:StoredBatch,now=Date.now()) {
  if(flag!=="1")return "disabled";
  if(!raw)return "approval_missing";
  try {
    const p=JSON.parse(raw);
    if(!p || p.runId!==row.runId || !safeInt(p.expiresAt))return "approval_invalid";
    if(p.expiresAt<=now)return "approval_expired";
    // Validate all budget fields; actual persona is checked separately by GET and POST.
    if(typeof p.personaSha256!=="string" || !p.personaSha256.trim())return "approval_invalid";
    readApprovedBudget(raw,row,p.personaSha256,now);
    return null;
  }catch{return "approval_invalid";}
}
/** Deliberately conservative guard: UTF-8 length plus framing reserve, not provider tokenization.
 * Do not interpret this as a provider quota guarantee; actual usage is independently checked.
 */
export function estimatedReservation(input:ComparisonInput) {
  return new TextEncoder().encode(JSON.stringify(input)).length+512+1200;
}
// Cloudflare published per-million rates: max input 5,500, max output 36,400
// across GLM and Qwen. Reserve the full output cap; account-specific free balance is separate.
export function cloudflareReservation(totalTokens:number) {
  const output=Math.min(1200,totalTokens);
  return Math.ceil(((totalTokens-output)*5500+output*36400)/1e6);
}
export function inputFingerprint(candidate:VoiceTrial["candidate"],input:ComparisonInput) {
  return createHash("sha256").update(JSON.stringify([candidate,input])).digest("hex");
}
export function allowsVoiceRequest(p:ApprovedBudget, provider:VoiceTrial["provider"], input:ComparisonInput,candidate?:VoiceTrial["candidate"]){
  const record=candidate?p.verifiedInputs?.[inputFingerprint(candidate,input)]:undefined;
  const reserve=record&&record.candidate===candidate?record.inputTokensUpperBound+1200:estimatedReservation(input);
  return reserve<=p.providers[provider].requestTokens;
}
export function usageWithinReservation(p:ApprovedBudget, provider:VoiceTrial["provider"], result:ComparisonResult) {
  return result.totalTokens!==null && result.totalTokens<=p.providers[provider].requestTokens;
}
