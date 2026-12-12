import {createHmac} from "node:crypto";
import {attemptId} from "./voice-comparison-execution.ts";
import {buildVoiceComparisonPlan} from "./voice-comparison-plan.ts";
import {assessVoiceCandidates,type OwnerAssessment} from "./voice-comparison-evaluation.ts";
import {scenarios} from "./voice-comparison-fixtures.ts";
import type {StoredBatch} from "./voice-comparison-store.ts";
export type MuseAssessment=OwnerAssessment & {analysisPassed:boolean};
export function blindBatch(row:StoredBatch,secret:string){
 if(!secret)throw Error("missing_blind_key");
 return buildVoiceComparisonPlan(row.repetitions).flatMap(trial=>{
   const reply=row.results[attemptId({trial,kind:"reply"})],analysis=row.results[attemptId({trial,kind:"analysis"})];
   if(reply?.outcome!=="success"||!reply.text)return [];
   const label=createHmac("sha256",secret).update(row.runId+":"+trial.id).digest("hex").slice(0,24);
   return [{trial,card:{label,scenario:trial.scenario,input:scenarios[trial.scenario].text,reply:reply.text,
       analysis:analysis?.outcome==="success"?analysis.evidence??null:null}}];
 }).sort((a,b)=>a.card.label.localeCompare(b.card.label));
}
export function finalizeMuseAssessment(row:StoredBatch,secret:string,value:unknown){
 const assignments=blindBatch(row,secret);
 if(!Array.isArray(value)||!assignments.length||value.length!==assignments.length||
   value.some(a=>!a||typeof a.label!=="string"||!Array.isArray(a.fatal)||typeof a.analysisPassed!=="boolean"||
    Object.keys(a).some(k=>!["label","score","fatal","analysisPassed"].includes(k))))throw Error("invalid_assessment");
 const assessments=value as MuseAssessment[];
 const analyzed=new Set(assignments.filter(a=>a.card.analysis!==null&&assessments.find(s=>s.label===a.card.label)?.analysisPassed).map(a=>a.trial.id));
 return assessVoiceCandidates(assignments,assessments,buildVoiceComparisonPlan(row.repetitions),analyzed);
}
