"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../../../lib/supabase";
import styles from "./page.module.css";

const endpoint = "/api/internal/groq-voice-check";
const scenarios = [
  ["daily", "日常会話"], ["reunion", "久しぶりの再会"],
  ["correction", "記憶の訂正"], ["distance", "関係性と距離感"],
  ["action", "行動の確認"], ["difficult", "難しい頼み"],
] as const;
const usageLabels = { input: "入力", output: "出力", reasoning: "推論", total: "合計" } as const;

type Result = {
  fixtureVersion?: string;
  variant?: string;
  scenario?: string;
  model?: string;
  prompt?: "standard" | "compact" | "deduplicated" | "relevant";
  historyCount?: number;
  input: string;
  reply: string;
  usage: Record<keyof typeof usageLabels, number | null>;
};

function trialError(data: { error?: string; providerStatus?: number | null; providerError?: string | null }, provider: string) {
  if (data.error === "persona_unavailable") return "試験用の人格設定を取得できませんでした。";
  if (data.error === "provider_unavailable") return "選択したモデルを利用できません。";
  if (data.error !== "generation_failed") return "試験処理でエラーが発生しました。";
  if (data.providerStatus === 429) return `${provider}の利用上限に達しました。少し待ってから試してください。`;
  if (data.providerError === "json_validation") return "GroqのJSON形式の検証に失敗しました（HTTP 400）。";
  if (data.providerStatus === 200) return `${provider}の返答が試験用の形式に合いませんでした。`;
  if (typeof data.providerStatus === "number") return `${provider}からエラーが返りました（HTTP ${data.providerStatus}）。`;
  return `${provider}から応答が届きませんでした。`;
}

async function sessionHeaders(): Promise<HeadersInit | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export default function GroqVoiceCheckPage() {
  const [access, setAccess] = useState<"checking" | "allowed" | "denied" | "unavailable">("checking");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [geminiResults, setGeminiResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const running = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    async function checkAccess() {
      try {
        const headers = await sessionHeaders();
        if (controller.signal.aborted) return;
        if (!headers) { setAccess("denied"); return; }
        const response = await fetch(endpoint, { headers, signal: controller.signal, cache: "no-store" });
        setAccess(response.ok ? "allowed" : response.status === 401 ? "denied" : "unavailable");
      } catch {
        if (!controller.signal.aborted) setAccess("unavailable");
      }
    }
    void checkAccess();
    return () => controller.abort();
  }, []);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || access !== "allowed") return;
    const form = new FormData(event.currentTarget);
    const input = new URLSearchParams({
      scenario: String(form.get("scenario")),
      variant: String(form.get("variant")),
      prompt: String(form.get("prompt")),
      load: String(form.get("load")),
    });

    running.current = true;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const headers = await sessionHeaders();
      if (!headers) { setAccess("denied"); return; }
      const response = await fetch(`${endpoint}?${input}`, {
        method: "POST", headers, cache: "no-store",
      });
      const data = await response.json();
      if (response.status === 401) { setAccess("denied"); return; }
      if (!response.ok) {
        setError(trialError(data, input.get("variant") === "gemini" ? "Gemini" : "Groq"));
        return;
      }
      setResult(data);
      if (data.variant === "gemini") setGeminiResults(previous => [...previous.filter(item => item.scenario === data.scenario && item.fixtureVersion === data.fixtureVersion && item.prompt !== data.prompt), data]);
    } catch {
      setError("通信に失敗しました。");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <Link href="/chat">美咲のチャットへ</Link>
      <h1>美咲の話し方を試す</h1>
      {access === "checking" && <p role="status">アカウントを確認中…</p>}
      {access === "denied" && <p>いつもの所有者アカウントでログインし、このページを開き直してください。</p>}
      {access === "unavailable" && <p>いまは試験を利用できません。</p>}
      {access === "allowed" && (
        <>
          <p>固定の合成会話を1回送信します。</p>
          <form onSubmit={run}>
            <fieldset disabled={busy} className={styles.form}>
              <label>会話の場面
                <select name="scenario" defaultValue="daily">
                  {scenarios.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
                </select>
              </label>
              <label>比較候補
                <select name="variant" defaultValue="a">
                  <option value="a">候補 A</option>
                  <option value="b">候補 B</option>
                  <option value="gemini">Gemini（通常返信モデル）</option>
                </select>
              </label>
              <label>プロンプト
                <select name="prompt" defaultValue="relevant">
                  <option value="relevant">軽量版＋関連する履歴を優先</option>
                  <option value="compact">軽量版</option>
                  <option value="deduplicated">軽量版＋履歴の重複を除く</option>
                  <option value="standard">標準版</option>
                </select>
              </label>
              <label>履歴と記憶
                <select name="load" defaultValue="diverse">
                  <option value="diverse">長い履歴・反復なし（60通）と記憶30件</option>
                  <option value="long">長い履歴（60件）・記憶30件</option>
                  <option value="short">短い履歴と記憶</option>
                </select>
              </label>
              <button type="submit">{busy ? "返答を待っています…" : "試験を実行"}</button>
            </fieldset>
          </form>
          {error && <p role="alert">{error}</p>}
          {result && (
            <section className={styles.result} aria-live="polite">
              <h2>試験結果</h2>
              {result.model && <p>モデル：{result.model}</p>}
              {result.fixtureVersion && <p>{result.prompt === "relevant" ? "軽量版＋関連する履歴を優先" : result.prompt === "deduplicated" ? "軽量版＋履歴の重複を除く" : result.prompt === "compact" ? "軽量版" : "標準版"}・{result.fixtureVersion === "structured-diverse-v1" ? "長い履歴・反復なし" : result.fixtureVersion === "structured-long-v1" ? "長い履歴と記憶" : "短い履歴と記憶"}</p>}
              {typeof result.historyCount === "number" && <p>送信した履歴：{result.historyCount}通</p>}
              <dl>
                <dt>合成入力</dt><dd>{result.input}</dd>
                <dt>返答</dt><dd>{result.reply}</dd>
              </dl>
              <h3>トークン数</h3>
              <dl className={styles.usage}>
                {Object.entries(usageLabels).map(([key, label]) => (
                  <div key={key}><dt>{label}</dt><dd>{result.usage[key as keyof typeof usageLabels] ?? "不明"}</dd></div>
                ))}
              </dl>
            </section>
          )}
          {geminiResults.some(item => item.prompt === "standard") && geminiResults.some(item => item.prompt === "relevant") && (() => {
            const standard = geminiResults.find(item => item.prompt === "standard")!;
            const relevant = geminiResults.find(item => item.prompt === "relevant")!;
            return <section className={styles.result}>
              <h2>Gemini比較（同じ合成入力・履歴条件）</h2>
              <p>{standard.input}</p>
              {[standard, relevant].map(item => <div key={item.prompt}>
                <h3>{item.prompt === "standard" ? "標準版" : "関連履歴優先の軽量版"}</h3>
                <p>{item.reply}</p>
                <p>履歴 {item.historyCount}通・入力 {item.usage.input ?? "不明"}・合計 {item.usage.total ?? "不明"}</p>
              </div>)}
              {standard.usage.input !== null && relevant.usage.input !== null && standard.usage.input > 0 && <p>入力削減率：{((1 - relevant.usage.input / standard.usage.input) * 100).toFixed(1)}%</p>}
            </section>;
          })()}
        </>
      )}
    </main>
  );
}
