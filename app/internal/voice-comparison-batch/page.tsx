"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../../../lib/supabase";
import styles from "../groq-voice-check/page.module.css";
type Card={label:string;scenario:string;input:string;reply:string;analysis:unknown};
type Snapshot={runId:string;planned:number;recorded:number;active:boolean;pending:number;waitMs:number;enabled:boolean;disabledReason:string|null;cards:Card[];assessment:unknown;measurements:unknown};
const endpoint="/api/internal/voice-comparison-batch";
async function call(method:"GET"|"POST",assessment?:string){
 const {data}=await supabase.auth.getSession();
 if(!data.session?.access_token)throw Error("所有者アカウントでログインしてください。");
 const r=await fetch(endpoint+(assessment===undefined?"":"?action=assessment"),{method,body:assessment,headers:{Authorization:`Bearer ${data.session.access_token}`},cache:"no-store"});
 if(!r.ok)throw Error("試験は利用できません。承認・保存先・接続設定を確認してください。");
 return r.json();
}
export default function VoiceComparisonBatch(){
 const [state,setState]=useState<Snapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const running=useRef(false),mounted=useRef(false);
 const [scores,setScores]=useState("");
 async function finalize(){
   if(!window.confirm("Museの採点を確定し、この試験を終了します。未実行項目は未実行のまま残ります。"))return;
   try{await call("POST",scores);setState(await call("GET"));setScores("");}catch(e){setError(e instanceof Error?e.message:"採点を確定できません。");}
 }
 useEffect(()=>{mounted.current=true;void call("GET").then(s=>{if(mounted.current)setState(s)}).catch(e=>{if(mounted.current)setError(e.message)});return()=>{mounted.current=false;running.current=false}},[]);
 async function start(){
   if(running.current)return;running.current=true;setBusy(true);setError("");
   try{
     while(running.current&&mounted.current){
       const current:Snapshot=await call("GET");
       if(!mounted.current||!running.current)break;setState(current);
       if(!current.enabled||current.active||!current.pending)break;
       const r=await call("POST");
       if(r.outcome==="uncertain"||r.outcome==="claimed_elsewhere")break;
       if(r.outcome==="idle")await new Promise(resolve=>setTimeout(resolve,Math.min(60000,Math.max(1000,current.waitMs))));
     }
     if(mounted.current)setState(await call("GET"));
   }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"試験を停止しました。");}
   finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 return <main className={styles.page}>
   <Link href="/internal/groq-voice-check">単発試験へ</Link><h1>美咲の一括比較</h1>
   <p>承認済みの合成試験だけを順次実行する。画面を閉じると停止し、保存済みの結果から再開する。</p>
   {error&&<p role="alert">{error}</p>}
   {state&&<><p>記録済み {state.recorded} / {state.planned} 件（返信・解析の合計）</p>
     <p>採点用の回答 {state.cards.length} 件</p>
     {!state.enabled&&<p role="alert">{state.disabledReason==="approval_expired"?"試験の承認期限が切れました。保存済みの記録は保持されています。":state.disabledReason==="disabled"?"試験は無効になっています。":"試験の承認設定を確認してください。"}</p>}
     <button disabled={busy||!state.enabled||state.active||!state.pending} onClick={()=>void start()}>一括試験を開始・再開</button>
     <button disabled={!busy} onClick={()=>{running.current=false}}>停止</button>
     {!state.pending&&<p>実行可能な項目はありません。欠測があれば合格ではありません。</p>}
     {state.active&&<p>実行中または結果未確定のため、二重送信を防止しています。</p>}
     <h2>Muse用ブラインドデータ</h2>
     <p>モデル名、トークン数、速度を含みません。採点は全記録確定後に行います。</p>
     <textarea readOnly rows={12} value={JSON.stringify(state.cards,null,2)} aria-label="ブラインド評価データ"/>
     {!state.assessment&&!busy&&!state.active&&state.cards.length>0&&<><h2>Museの採点結果を取り込む</h2>
       <p>各回答の label・score（1〜5）・fatal（即不合格理由の配列）・analysisPassed（解析評価）をJSON配列で貼り付ける。</p>
       <textarea rows={6} value={scores} onChange={e=>setScores(e.target.value)} aria-label="Muse採点JSON"/>
       <button disabled={!scores.trim()} onClick={()=>void finalize()}>採点確定・モデル開示</button></>}
     {state.assessment!=null&&<><h2>モデル別評価と測定結果</h2><textarea readOnly rows={12} value={JSON.stringify({evaluation:state.assessment,measurements:state.measurements},null,2)}/></>}
   </>}
 </main>;
}
