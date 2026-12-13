import {createServerSupabase} from "../../../../lib/canonical-state";
import {loadGlobalPersonaForEvaluation} from "../../../../lib/persona/persona-store";
import {createAuthenticatedSupabase,getBearerToken} from "../../persona/evolution/_auth";
import {createVoiceBatchRepository} from "../../../../lib/voice-comparison-supabase";
import {buildVoiceComparisonPlan,isRetiredVoiceCandidate} from "../../../../lib/voice-comparison-plan";
import {attemptId} from "../../../../lib/voice-comparison-execution";
import {approvalAvailability,readApprovedBudget} from "../../../../lib/voice-comparison-budget";
import {runApprovedVoiceStep,voicePersonaHash} from "../../../../lib/voice-comparison-runner";
import {blindBatch,finalizeMuseAssessment} from "../../../../lib/voice-comparison-assessment";

export const runtime="nodejs";
export const maxDuration=25;
const json=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function authorized(request:Request){
  const owner=process.env.MISAKI_GROQ_VOICE_CHECK_OWNER_UID?.trim(),token=getBearerToken(request);
  if(!owner||!token)return false;
  const {data,error}=await createAuthenticatedSupabase(token).auth.getUser(token);
  return !error&&!!data.user&&!data.user.is_anonymous&&data.user.id===owner;
}
function repo(){return createVoiceBatchRepository(createServerSupabase());}
export async function GET(request:Request){
  try{
    if(!await authorized(request))return json({error:"unauthorized"},401);
    const row=await repo().read(),plan=buildVoiceComparisonPlan(row.repetitions);
    const statuses=Object.values(row.states);
    // Never expose model mapping, provider status, usage or timing to the evaluator.
    const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!secret)throw Error("missing_server_key");
    const cards=blindBatch(row,secret).map(x=>x.card);
    const pending=plan.filter(trial=>!isRetiredVoiceCandidate(trial.candidate)&&!row.blocked.includes(trial.provider)&&row.spent[trial.provider]<row.budget[trial.provider].calls&&
      ((!row.states[attemptId({trial,kind:"reply"})]||row.states[attemptId({trial,kind:"reply"})]==="pending")||
       (row.states[attemptId({trial,kind:"reply"})]==="succeeded"&&(!row.states[attemptId({trial,kind:"analysis"})]||row.states[attemptId({trial,kind:"analysis"})]==="pending"))));
    const waitMs=pending.length?Math.max(1000,Math.min(...pending.map(t=>Math.max(0,(row.lastClaim[t.provider]??0)+row.budget[t.provider].intervalMs-Date.now())))):0;
    const measurements=row.assessment?plan.map(trial=>({candidate:trial.candidate,scenario:trial.scenario,prompt:trial.prompt,repetition:trial.repetition,
      attempts:(["reply","analysis"] as const).map(kind=>{const id=attemptId({trial,kind}),r=row.results[id];return {kind,state:row.states[id]??"not_run",status:r?.status??null,latencyMs:r?.latencyMs??null,inputTokens:r?.inputTokens??null,outputTokens:r?.outputTokens??null,reasoningTokens:r?.reasoningTokens??null,totalTokens:r?.totalTokens??null,diagnostic:r?.diagnostic??null};})})):null;
    let disabledReason: string | null=approvalAvailability(process.env.MISAKI_VOICE_BATCH_ENABLED,process.env.MISAKI_VOICE_BATCH_APPROVAL,row);
    if(!disabledReason && !row.assessment && pending.length){
      try{
        const persona=await loadGlobalPersonaForEvaluation(createServerSupabase(),"1.0.0","chat");
        if(!persona)throw Error("persona_unavailable");
        readApprovedBudget(process.env.MISAKI_VOICE_BATCH_APPROVAL,row,voicePersonaHash(persona));
      }catch{disabledReason="approval_invalid";}
    }
    return json({measurements,pending:row.assessment?0:pending.length,waitMs,assessment:row.assessment?.summary??null,runId:row.runId,planned:plan.length*2,recorded:statuses.filter(x=>x==="succeeded"||x==="failed"||x==="uncertain").length,
      active:statuses.includes("in_flight"), cards, enabled:!disabledReason,disabledReason});
  }catch{return json({error:"batch_unavailable"},503);}
}
export async function POST(request:Request){
  try{
    if(!await authorized(request))return json({error:"unauthorized"},401);
    if(new URL(request.url).searchParams.get("action")==="assessment"){
      const repository=repo(),row=await repository.read();
      if(row.assessment||Object.values(row.states).includes("in_flight"))return json({error:"assessment_unavailable"},409);
      const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
      if(!secret)return json({error:"assessment_unavailable"},503);
      const body=await request.text();
      if(body.length>200000)return json({error:"invalid_assessment"},400);
      const scores=JSON.parse(body),summary=finalizeMuseAssessment(row,secret,scores);
      // Finalizing seals the run even when some cases could not be executed.
      const next={...row,revision:row.revision+1,assessment:{scores,summary}};
      if(!await repository.compareAndSet(row.revision,next))return json({error:"assessment_conflict"},409);
      return json({summary});
    }
    if(process.env.MISAKI_VOICE_BATCH_ENABLED!=="1"||!process.env.MISAKI_VOICE_BATCH_APPROVAL)return json({error:"batch_disabled"},403);
    // No request body, model selection or user-supplied text can cross this boundary.
    const persona=await loadGlobalPersonaForEvaluation(createServerSupabase(),"1.0.0","chat");
    if(!persona)return json({error:"persona_unavailable"},503);
    const outcome=await runApprovedVoiceStep(repo(),persona,process.env.MISAKI_VOICE_BATCH_APPROVAL,{
      gemini:process.env.GEMINI_API_KEY,groq:process.env.GROQ_API_KEY,
      cloudflareToken:process.env.CLOUDFLARE_WORKERS_AI_TOKEN,cloudflareAccount:process.env.CLOUDFLARE_ACCOUNT_ID,
    });
    return json({outcome});
  }catch{return json({error:"batch_unavailable"},503);}
}
