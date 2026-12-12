# Gemini 503 外部起動（#272）
Cloudflare Workers Free の Cron を時刻通知専用に使い、GitHub workflow_dispatch を呼ぶ。WorkerにGeminiキーや本番診断トークンを設定しない。GitHub側の実測は main の明示 live_probe=true のみ（旧scheduleを廃止）。未指定/false は無通信確認。手動と外部起動は同じ排他グループ、同じ実行履歴ゲートを使う。失敗/取消/未完了の先行実行、履歴欠落、上限到達では安全に停止。無通信/スキップも保守的に回数とUTC時間枠を消費する。旧scheduleの履歴も照合対象。外部と手動が競合した際に取消が生じた場合も安全停止する。

## 承認後の手順（未実施）
1. GitHubで対象リポジトリのみ、Actions write のfine-grained PATを短い有効期限で発行する。Actions writeは対象workflowだけでなく対象repo全体に効くため所有者承認必須。キーをチャット・ログへ貼らない。
2. Cloudflare Workers Freeで scripts/cloudflare-diagnostic をデプロイする前に、GitHub側のmainを承認・統合し、手動 false で無通信の成功を確認する。手動 true の実計測は別承認。
3. Workerの秘密に GITHUB_DISPATCH_TOKEN を直接登録し、DIAGNOSTIC_START_UTC は既存窓の開始 2026-12-11T10:00:00Z を設定。終了 2026-12-14T10:00:00Z。公開HTTP入口なし。期限延長は別承認。
4. 外部起動の承認後、Cronを登録。GitHub API受付成功は計測成功ではない。runのprobe、成果物、429停止を確認する。期限後はCronを削除しPATを失効する。
公式: https://developers.cloudflare.com/workers/configuration/cron-triggers/ と https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event
