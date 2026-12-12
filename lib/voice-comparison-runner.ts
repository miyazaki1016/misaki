import {createHash} from "node:crypto";
import {buildVoiceComparisonInput} from "./voice-comparison-input.ts";
import {runVoiceComparisonProvider,compareRelationshipEvidence} from "./voice-comparison-provider.ts";
import {relationshipEvidenceRequest} from "./relationship-analyzer-v1.ts";
import {attemptId,executeNextVoiceAttempt,type AttemptResult} from "./voice-comparison-execution.ts";
import {DurableVoiceBatchStore,type BatchRepository} from "./voice-comparison-store.ts";
import {buildVoiceComparisonPlan} from "./voice-comparison-plan.ts";
import {readApprovedBudget,allowsVoiceRequest,usageWithinReservation} from "./voice-comparison-budget.ts";

export const voicePersonaHash=(text:string)=>createHash("sha256").update(text).digest("hex");
type Credentials=Parameters<typeof runVoiceComparisonProvider>[2];
export async function runApprovedVoiceStep(repo:BatchRepository,persona:string,rawApproval:string|undefined,credentials:Credentials,requestFetch?:typeof fetch,now=()=>Date.now()){
  const initial=await repo.read();
  const approval=readApprovedBudget(rawApproval,initial,voicePersonaHash(persona),now());
  const store=new DurableVoiceBatchStore(repo,now);
  return executeNextVoiceAttempt(buildVoiceComparisonPlan(initial.repetitions),store,async attempt=>{
    // Recheck the authorized snapshot after claim, before physical I/O.
    const row=await repo.read();
    readApprovedBudget(rawApproval,row,voicePersonaHash(persona),now());
    if(row.runId!==initial.runId)throw Error("batch_changed");
    const trial=attempt.trial;
    const {input}=buildVoiceComparisonInput(persona,trial.scenario,trial.prompt,trial.load);
    let result:AttemptResult;
    if(attempt.kind==="reply"){
      if(!allowsVoiceRequest(approval,trial.provider,input,trial.candidate))return {status:null,outcome:"failed",reason:"budget_blocked"};
      const r=await runVoiceComparisonProvider(trial.candidate,input,credentials,requestFetch);
      result=r;
      if(r.outcome==="success"){
        try {
          const parsed=JSON.parse(r.text??"");
          if(typeof parsed.reply!=="string"||!parsed.reply.trim())throw Error("invalid_reply");
          result={...r,text:parsed.reply};
        }catch{result={...r,text:null,outcome:"failed",reason:"invalid_reply"};}
      }
      if(r.status===200&&!usageWithinReservation(approval,trial.provider,r))result={...result,outcome:"failed",reason:"usage_unconfirmed"};
    }else{
      const reply=row.results[attemptId({trial,kind:"reply"})]?.text;
      if(!reply)throw Error("reply_missing");
      const turn={requestId:trial.id,message:input.userText,reply,savedAt:"2026-12-10T05:50:00Z"};
      if(!allowsVoiceRequest(approval,trial.provider,relationshipEvidenceRequest(turn),trial.candidate))return {status:null,outcome:"failed",reason:"budget_blocked"};
      const r=await compareRelationshipEvidence(trial.candidate,turn,credentials,requestFetch);
      result={...r,text:null};
      if(r.status===200&&!usageWithinReservation(approval,trial.provider,r))result={...result,outcome:"failed",reason:"usage_unconfirmed"};
    }
    return result;
  });
}
