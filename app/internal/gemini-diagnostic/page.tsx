"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabase";
import styles from "../groq-voice-check/page.module.css";

type Arm = "minimal" | "normal" | "alternate";
type Result = { arm: Arm; model: string; startedAt: string; status: number | null; category: string | null; generated: boolean; latencyMs: number; usage: { prompt_tokens: number | null; total_tokens: number | null } };
const labels: Record<Arm, string> = { minimal: "A：現行モデル・最小入力", normal: "B：現行モデル・通常規模の合成入力", alternate: "C：別モデル・最小入力" };
const endpoint = "/api/internal/gemini-diagnostic";

async function headers() {
  const { data } = await supabase.auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : null;
}
export default function GeminiDiagnosticPage() {
  const [allowed, setAllowed] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState("");
  const running = useRef(false);
  useEffect(() => {
    let canceled = false;
    void (async () => {
      try {
        const auth = await headers();
        const ok = auth && (await fetch(endpoint, { headers: auth, cache: "no-store" })).ok;
        if (!canceled) setAllowed(Boolean(ok));
      } catch { /* no access */ }
      finally { if (!canceled) setChecked(true); }
    })();
    return () => { canceled = true; };
  }, []);
  async function run() {
    if (running.current || !allowed || blocked) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    try {
      const auth = await headers();
      if (!auth) { setAllowed(false); return; }
      // One bounded block, randomized to reduce within-block time bias, with no retries.
      const order: Arm[] = ["minimal", "normal", "alternate"];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      for (let i = 0; i < order.length; i++) {
        const response = await fetch(`${endpoint}?arm=${order[i]}`, { method: "POST", headers: auth, cache: "no-store" });
        if (!response.ok) { setMessage("診断経路でエラーが発生しました。"); break; }
        const result: Result = await response.json();
        setResults(prev => [...prev, result]);
        if (result.status === 429) { setBlocked(true); setMessage("429を検出したため停止しました。利用枠を確認してください。"); break; }
        if (i < order.length - 1) await new Promise(resolve => setTimeout(resolve, 10_000));
      }
    } catch { setMessage("通信に失敗しました。"); }
    finally { setBusy(false); running.current = false; }
  }
  return <main className={styles.page}>
    <Link href="/chat">美咲のチャットへ</Link>
    <h1>Gemini 503 比較診断</h1>
    {!checked ? <p>確認中…</p> : !allowed ? <p>所有者アカウントでログインしてください。</p> : <>
      <p>固定の合成入力3条件をランダムな順序で1回ずつ、10秒間隔で送ります。実会話は使いません。429で停止します。</p>
      <div className={styles.form}><button disabled={busy || blocked} onClick={run}>{busy ? "診断中…" : "3条件を試す"}</button></div>
      {message && <p role="alert">{message}</p>}
      {results.length > 0 && <section className={styles.result}>
        <h2>結果（{results.length}件）</h2>
        <button onClick={async () => { try { await navigator.clipboard.writeText(JSON.stringify(results, null, 2)); setMessage("結果をコピーしました。"); } catch { setMessage("コピーできませんでした。"); } }}>結果をコピー</button>
        {results.map((row, i) => <div key={i}>
          <h3>{labels[row.arm]}</h3>
          <p>{row.model}・{new Date(row.startedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} JST</p>
          <p>HTTP {row.status ?? "不明"}・{row.category ?? (row.generated ? "応答あり" : "応答なし")}・{row.latencyMs} ms</p>
          <p>入力 {row.usage.prompt_tokens ?? "不明"}・合計 {row.usage.total_tokens ?? "不明"}</p>
        </div>)}
      </section>}
    </>}
  </main>;
}
