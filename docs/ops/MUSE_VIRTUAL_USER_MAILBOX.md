# 美咲 仮想ユーザー異常連携：常設郵便受け（マージ禁止）

所有者決定 2026-12-22。設定案件 [Issue #288](https://github.com/miyazaki1016/misaki/issues/288)、[着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/51011083329) NO_STRONG_MATCH / confirmed / success / 独立本文SHA一致。過去のPR #219のコメント連携・元URL重複防止を再利用するが、旧担当PR・旧タグには起動しない。Issue #239の従来巡回は停止のまま。

このブランチとその専用Draft PRは郵便受け専用。永続open、マージ・ready for review・本番反映・アプリ変更禁止。異常ごとの修正は別PR。対象Issueが指示・報告の正本、監査判断の原本はMuseの監査記録、郵便受けは起動合図。

## Museからの投稿形式
専用PRにトップレベルコメントを新規作成する。編集・既存コメントでは起動保証なし。所有者 miyazaki1016（1650881）の投稿のみ処理。
```text
[MUSE-DIRECTION]
Issue: https://github.com/miyazaki1016/misaki/issues/NNN
PR: 未作成（既存PRがある場合はそのURL）
HEAD: 未作成（既存PRがある場合は40桁SHA）
Source: 指示原本の直接URL
```
```text
[MUSE-REVIEW]
Issue: 対象Issue URL
PR: 修正PR URL
HEAD: 対象修正PRの40桁SHA
Result: PASS または FAIL（最終監査）
Source: 監査原本の直接URL
```
監査本文を直接郵便受けに置く場合はそのコメント自身を監査原本とし、監査根拠・最終判定を明記する。郵便受け自身を修正PRに指定してはならない。

## 受信後
最新版mainの運用文書、対象Issue本文の確定照合・独立SHA、既存PR・最新HEAD・CIを再取得する。原本の著者/対象/内容/HEADと一致する場合のみ処理。受信順を確認し同じ元URLを重複処理しない。返信不能・入口故障を優先。未処理対象は既存修正PRを再利用。FAILまたは旧HEADでは反映しない。最終監査PASSかつ対象HEADの必要CI全成功の通常修正のみ、既承認の統合・対象の非破壊的DB migrationを必要な順序で実行（現行定義と履歴照合、同一適用の再実行禁止、定義/権限読み返し）。#284先行、#285はDB先行が必要。仮想ユーザー実測はMuseのみ。実証アカウント操作、実モデル送信、権限拡大、破壊的変更、未承認通知・課金は禁止。
対象Issueへ段階別 [CHATGPT-REPORT] を証拠URL付きで1件ずつ残し、再取得する。元イベントURL＋段階で重複防止。CI合格、本番反映、実測合格を分離。補助の1時間巡回は未処理イベントだけ、イベント実行中・排他未確認なら競合処理しない。同じ異常の往復3回超は停止・記録。
設定と実際のイベント到達・原本取得・報告の疎通は別。疎通はMuseの非変更試験で確認する。
