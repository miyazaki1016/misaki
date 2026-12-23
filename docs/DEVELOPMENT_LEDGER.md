# 美咲 開発台帳

[総覧に戻る](IMPLEMENTATION_OVERVIEW.md) · [旧台帳・全文保存版](https://github.com/miyazaki1016/misaki/blob/fc1424ec1649fd73b1c6e89d2122cd7df5c13038/docs/DEVELOPMENT_LEDGER.md) · [旧運用索引・全文保存版](https://github.com/miyazaki1016/misaki/blob/fc1424ec1649fd73b1c6e89d2122cd7df5c13038/docs/DEVELOPMENT_OPERATIONS_INDEX.md)

**案件の状態・担当・次の一手を更新する場所はここ。** 状態を変える際は、確認日・PRやブランチ・該当ファイル・検証証拠を残す。main、本番、実機は別々に判定する。


## 2026-12-24｜#291 A9 保存済み返信の回収（隔離修正・監査前）
- [Issue #291](https://github.com/miyazaki1016/misaki/issues/291)、起点main `92bdcc5a609c62d206ae994d9c8909e7dd9b4320`、作業ブランチ `fix/291-pending-reply-recovery`。既存照合 [51252813156](https://github.com/miyazaki1016/misaki/actions/runs/51252813156) REVIEW_RECORDED / confirmed / success、独立SHA-256一致。候補#287/#50/#64判断を再利用。[Muse A9優先指示](https://github.com/miyazaki1016/misaki/issues/291#issuecomment-7980487821)。[9件目](https://github.com/miyazaki1016/misaki/issues/291#issuecomment-7995105182)。送信切断根因は未確定（Vercel保存期限外、今回のログ取得は403）。
- 既存receiptと正本の回復のみを呼ぶ専用history action、所有者・ID・本文・親hash・live root・忘却version・現行の会話ペア一致が条件。追加モデル/消費/返金/DB書込なし。通信断/不完全JSON・不確実な5xxから最大3回の確認、正本で置換し重複表示を回避、確認不能時はpending保持。無料枠上限でも専用確認を許可、新規生成は上限維持。実障害の送信根因の修正とは区別。
- ローカル純粋関数4件PASS、既存canonical harnessに匿名/登録済みの無消費・未完了/不一致・失効・削除回帰を追加（GitHub CI待ち）。git取得はSSL certificate problem、TLS検査を緩和せずGitHub連携で保存。main・本番・DB・設定・実会話変更なし。
- Draft [#292](https://github.com/miyazaki1016/misaki/pull/292) 初回HEAD `e764b8a61f5ad46032a0724f9846f64b54f94785` の統合CI [51376718134](https://github.com/miyazaki1016/misaki/actions/runs/51376718134) は527成功/19失敗（追加のA9純粋/サーバー回帰は成功）。18件は既存VMの新規helper未読込みと抽出sendMessageの依存追加、残1件はmain未変更の2026-09固定関係性テストが現時刻の減衰で失敗することをローカル実原本で再現。テストの時刻をfixtureに固定して5件PASS、関係性本体変更なし。VMの実helper配線・A9 UI実経路の隔離回帰、匿名2000文字保存上限の照合を追加。初回変更パス照合 [51376723087](https://github.com/miyazaki1016/misaki/actions/runs/51376723087) 要追加#131/#1、原本を確認、#44も当日quota同期の再利用をPR判断へ追加。
- 次: Draft PR最新HEADのCIと変更パス照合、Muse独立監査PASS後に既定承認範囲でmain反映。Museの3回連続クリーンを別途確認する。A7は採用モデル・上限・声テスト前提未確定、quotaFailure境界・既存migration・フラグは変更しない。#239再起動禁止。

## 2026-12-22｜#285 匿名返信の生成後500（隔離修正・Muse監査待ち）

- [Issue #285](https://github.com/miyazaki1016/misaki/issues/285) ／ [Draft PR #287](https://github.com/miyazaki1016/misaki/pull/287) ／ `fix/285-anonymous-revision-race`。着手前照合 [50990338156](https://github.com/miyazaki1016/misaki/actions/runs/50990338156) REVIEW_RECORDED/confirmed/success・最新本文SHA-256独立一致。起点main `000247101043258945aa6a743e094a12f898d714`。#284の認可修正と別。#286の台帳末尾とは別位置に記録し、共有コード・DB関数を上書きしない。
- [相関報告](https://github.com/miyazaki1016/misaki/issues/285#issuecomment-7939990674)：2件とも生成成功・complete RPC 400、postgres temporary state changed・返金。同一仮想ユーザーの直前解析成功時刻とwriter 200が近接、ただし個々のwriter所属は未確定。実証アカウント不接触。
- 旧コードで履歴loadのrevision更新だけでも500、真の履歴削除のCAS競合も再現。厳密に全意味状態が同一のCAS競合だけ同じreceipt・同じ封印結果で最大1回再試行。実編集/別タブ/期限/忘却の拒否を維持。匿名の利用枠確保後に既存認可guardのfenceを通って正本を取得し、同一IDの未完了receiptがある間は後段関係性writerを保留（放置receiptで永続停止しない10分上限）。後段pendingを保持・新しい完了起動を集約。既存ガードのロックを本番の関数定義で確認。新RPC二本はsecurity invoker、service_role限定、auth.users直接権限追加なし。
- 隔離PGlite（実writer・既存guardモデル）、履歴更新と真の競合、匿名継続・回復・期限・返金・登録済み回帰：ローカル全532件成功後に別タブ競合＋同一receipt再送テストを追加し対象4件成功、型検査・Next build成功。実SQL同時接続・実モデル・本番未検証。
- 次: Draft PRの最新HEAD必要CIと変更パス再照合、Muse独立最終監査PASS。#284/#286の先行反映を確認し、#285の新RPCはコードが依存するため監査・CI後に本番の定義/ACLとmigration履歴を照合し該当migrationのみ先に適用・読み返す。その後mainマージとVercel反映を記録し、Museの3人の複数ターン再実測・receipt/解析・3回異常なしを待つ。main・本番DB・実通知・課金・実証アカウント変更なし。#239従来巡回停止。

## Gemini 503の原因切り分け（2026-12-11）

- [Issue #272](https://github.com/miyazaki1016/misaki/issues/272) は親 #261 の軽量化・Groq予備を一時保留して障害を独立診断する。親の復帰位置は [Draft #271](https://github.com/miyazaki1016/misaki/pull/271) HEAD `851988173746e311e47a2283783feda12d93aa8b` の合成比較（実モデル品質未確認）。503診断後に復帰する。
- [Museの調査](https://github.com/miyazaki1016/misaki/issues/239#issuecomment-7615321539) は別モデル2回とも503、関係性アナライザーでも503、全387試行で429なし。入力サイズ単独の原因と断定しない。18時の通常会話成功は所有者報告で、本番API診断結果とは区別する。
- [着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/48750567302) 確定成功、依頼指紋一致。所有者限定の固定合成診断を通常経路と分離。A最小、B通常規模、C別モデル最小を1回ずつ10秒間隔でランダム順に実行。429で停止、秘密・本文を記録しない。Bの実入力トークンは成功応答で確認する。目標数との差は未測定。
- 次は模擬試験、Draft PRとCI、承認後に本番で少数試行。夜間の本試験は実枠と実測トークンを照合してから。設定変更・課金・通常会話の変更は対象外。Museへ実測を渡し判定を依頼する。

- 自動診断案を追加。GitHub Actions 毎時17分、72時間の固定窓、最大3回/時。専用のサーバー間トークンと開始時刻をVercel/GitHubに別途設定するまで無効。429等のランナー失敗後は後続を止める。通常の所有者認証を変更せず、APIキーをGitHubに複製しない。自動起動・本番設定は未承認。

- 12/12: #273 main `db63234a1fa347181ede9488e6f27592366654d6`・本番反映済み。自動診断は承認後に設定したが定期実行0件（他の定期棚卸しは成功）。[調査記録](https://github.com/miyazaki1016/misaki/issues/272#issuecomment-7627400097)。最新[着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/48827240013)成功・指紋一致。cron毎時23分への変更と手動起動専用の無通信確認jobをDraftで検証する。手動では実API jobを実行しない。既存の72時間窓、429停止、最大216試行、通常会話・DB・課金・認証設定を維持。mainマージ後に初回手動と定期実行を別々に確認する。本番マージ・実計測は未確認。

- 12/12 外部起動切替: [#272](https://github.com/miyazaki1016/misaki/issues/272)・[Muse指示](https://github.com/miyazaki1016/misaki/issues/239#issuecomment-7640750337)。着手前照合 [48910780251](https://github.com/miyazaki1016/misaki/actions/runs/48910780251) confirmed / success・指紋一致。#274手動成功、定期未観測。Cloudflare時計のみ＋GitHub明示live_probe、旧cron解除、共通排他・UTC時間枠・72h・429停止・最大216試行維持。外部起動手順と無通信テストを追加。main・外部設定・実API未実施。次はDraft CIと所有者承認。

## 通常返信のトークン最適化とGroq予備（2026-12-10）

- [Issue #261](https://github.com/miyazaki1016/misaki/issues/261) ／ `feat/261-groq-reply-fallback`。着手前照合は [REVIEW_RECORDED・confirmed・success](https://github.com/miyazaki1016/misaki/actions/runs/48570221743)。起点mainは `7be8181ec8e6f6475e7e01cc80c1a33f1456b286`。
- #100の直近発言二重掲載の削減案と、#260の人格版固定を再利用。#194の合成会話評価を複数モデル比較へ拡張する。通常返信のみ、Geminiの対象障害でGroqを最大1回呼ぶ。発話履歴内の直近発言と人格核を保持する。
- Nodeの模擬テストで、環境変数や外部サービスを使わずGeminiの503を連続3回、Groqの200・429・timeout・空応答・思考タグを再現できる。実機検証は別環境で行う。本番で有効化する前に追加SQL、採用モデル、キー、フラグの設定が必要。
- 残件は人格1.0.0の合成会話による盲検比較、プロンプト構成別と最適化前後のトークン実測、無料枠内に収まるかの確認、テストアカウントでの保存・利用枠の検証。実測後に追加短縮と採用モデルを判断する。
- 本番キーを用いる合成試験ルートを追加。登録済み・非匿名の所有者IDを `MISAKI_GROQ_VOICE_CHECK_OWNER_UID` で指定した場合のみ利用できる。固定された6場面と2モデルから1回ずつ呼び出し、個人データや会話保存には接続しない。人格1.0.0のDB共通モジュールを利用し、返答と使用トークンを返す。この試験経路は合成文脈を使うため、通常返信そのもののトークン合格判定には使わない。
- 追加範囲の[着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/48597701695)はREVIEW_RECORDED・confirmed・success。本番でのルート稼働、候補モデルの生成、独立レビューは未確認。
- [Museの条件付きPASS](https://github.com/miyazaki1016/misaki/issues/239#issuecomment-7594130707)を受け、通常チャットの経路を使う隔離試験を追加。通信とDBを模擬し、Gemini 503×3からGroq成功までの同一プロンプト、保存、利用回数、再送時の重複防止、テレメトリと人格版を検証。Groq 429、キー未設定、フラグOFF、安全性ブロック、Gemini成功時も比較。実サービスと本番テストアカウントでの試験は未完了。
- 通常返信を有効化する前に、所有者が `20261210000000_groq_reply_telemetry.sql` を本番Supabaseへ適用し、`provider`、`fallback_reason`、`retry_after` が揃うことを読み取りで確認する。その後に採用モデルを設定し、`MISAKI_GROQ_FALLBACK_ENABLED=1` を設定する。SQL未適用時はGroq行の記録ができないため有効化しない。停止時はフラグをOFFにして反映する。
- 所有者がスマホから試せる画面を `/internal/groq-voice-check` に追加。既存セッションを使い、サーバーが所有者を確認した場合だけフォームを表示する。認可チェック自体はモデルを呼ばない。固定シナリオの返答とトークン数を表示し、通常チャットにはリンクを追加しない。
- 予備試験の6場面で候補A・Bの返答を実機取得。記憶訂正はAが61歳を選ぶ回と62歳を選ぶ回があり、Bは訂正済みの年齢を想起できなかった回がある。行動確認・迎えの場面にも誤解を招く返答があり、採用判断は保留。
- 次の所有者試験では、人格1.0.0に加え、固定の会話履歴、長期記憶、恋人関係のガイドを通常返信と共通のテンプレートに渡す。通常経路のテンプレート本文および各埋め込みは移動前と一致。通常の動的な天気・生活情報は試験に含めない。試験条件は `structured-v1`。予備試験と区別して集計し、最適化前後のトークン実測・複数回のモデル比較は未完了。
- 軽量化を先行。所有者試験で同じモデル・固定入力の標準版／軽量版を選べる。固定の仕事・天気・情報経路・今日の記憶の指示を整理し、375文字・973 UTF-8バイト削減。人格、記憶、履歴、関係性、JSON契約は維持。通常返信の標準プロンプトは移動前と一致。Groqでのトークン実測と上限内への適合判定、追加削減は未完了。
- 候補Bの記憶訂正・短い合成試験は、標準版が入力4,565／合計4,700、軽量版が入力4,338／合計4,479。両方が62歳を回答。次の合成試験では履歴60件・長期記憶30件を同じ条件で送る。古い年齢と訂正の履歴は先頭、最新の年齢と勤務時間は長期記憶の末尾に固定。試験は通常会話の実測や1分間の利用枠の保証を代替しない。
- 長い合成試験で候補Bの軽量版は入力6,948・合計7,466で、62歳の訂正を保持。標準版は直後に429となり、単独のトークン数は未測定。次の選択肢は軽量版に加え、試験の根拠となる先頭の会話と直近6往復を保護し、完全一致の古い会話ペアだけを除く。記憶・人格は維持。反復を含む合成履歴の削減量を実会話全体へ外挿しない。
- 候補Bの反復あり合成履歴では、重複除去で60通から24通・入力6,948から5,516・合計7,466から5,643へ減少し、62歳を回答。次に完全一致の会話ペアがない合成履歴60通を用意し、長期記憶は同一の30件。重複除去が効かない条件で7,000トークン目安と上限を実測する。
- 反復なし60通のGroq候補Bは入力6,924・合計7,543、年齢の質問に未回答。合成試験専用の次候補は既知の訂正根拠、直近8往復、固定シナリオの明示キーワードと一致する古い往復を保持する。長期記憶30件は変更しない。実会話に適用する関連度判定ではなく、仮説検証用の選択方法。
- 関連履歴優先の候補Bは本番ログで400が2回、429が1回。従来はGroqのエラー詳細を破棄するため400の内訳は未特定。所有者合成試験に限り公式対応のstrict JSON Schemaを指定し、エラー分類を安全な列挙値で観測する。通常チャットのJSON Object Modeは維持。実モデルでの効果は未測定。

## エンジン仕様精査 A分類の文書修正（2026-12-04）

- [Issue #250](https://github.com/miyazaki1016/misaki/issues/250) ／ `docs/250-engine-review-a`。着手前照合は [REVIEW_RECORDED・confirmed・success](https://github.com/miyazaki1016/misaki/actions/runs/47312917183)。
- 文書修正の対象は指摘 #2・#16・#20・#21・#22。指摘 #1 は Muse による復元済み（`4f074285`）。差分とCIを確認して main へ反映し、[Issue #239](https://github.com/miyazaki1016/misaki/issues/239) で Muse に main の独立検証を依頼する。

## LP写真の差し替え（2026-12-04）

- [Issue #240](https://github.com/miyazaki1016/misaki/issues/240) ／ `feat/240-lp-photos`。承認済み6場面の素材を再利用。プロフィールとCTAのスマホ版は文面入りカードを再合成し、朝・仕事終わり・夜・一日の紹介はHTMLで文面を表示。
- [着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/47158844257) は REVIEW_RECORDED・confirmed・success。ローカルの既存テスト448件成功。
- 次はDraft PRの最新HEADのCIを確認し、[Issue #239](https://github.com/miyazaki1016/misaki/issues/239)からMuseの独立レビューへ渡す。main統合・本番反映は別工程。

## 本番チャット返信保存403（2026-12-04）

- [Issue #246](https://github.com/miyazaki1016/misaki/issues/246) ／ `fix/246-chat-save-auth-lock`。[着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/47241855725) は REVIEW_RECORDED・公開確定。Issue本文のSHA-256も一致。
- 9:54 JSTの2件はGemini HTTP 200の後、Supabaseの会話保存RPCが403（`permission denied for table users`）。保存RPC2本と感情適用RPCが共有する登録済みアカウント確認と行ロックを限定関数へ移した。
- 既存のPGliteフィクスチャで、Authテーブルに直接アクセスできない `service_role` での返信永続化・再試行・感情適用、および匿名・存在しないアカウントの拒否が成功。対象SQLは `supabase/migrations/20261204013000_lock_permanent_chat_account.sql`。
- 次はDraft PRの最新HEADのCIを確認する。本番DB適用は別途承認。適用後はスマホで返信と再読み込み後の履歴を確認する。

## iPhoneで返信時に過去履歴へ飛ぶ（2026-12-04）

- [Issue #248](https://github.com/miyazaki1016/misaki/issues/248) ／ `fix/248-chat-reply-scroll`。[着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/47259990404) は合格・公開確定・Issue本文のSHA-256一致。
- 過去履歴から末尾に戻った後も手動スクロール扱いが残り、返信描画に伴うスクロールイベントで末尾への追従が解除される経路を隔離テストで再現。末尾に戻った時点で手動スクロール扱いを解除した。
- ローカルのスクロール回帰テスト9件成功。Draft PRの最新CI確認後、本番反映の承認を待つ。iPhoneでは返信到着後に最新位置を保つことと、過去履歴の閲覧位置保持を確認する。

## チャット生成のGemini 503対策（2026-12-07）

- [Issue #253](https://github.com/miyazaki1016/misaki/issues/253) ／ [着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/47831925680) は公開確定・成功・依頼SHA-256一致。
- [PR #40](https://github.com/miyazaki1016/misaki/pull/40) の2秒・5秒リトライと [PR #61](https://github.com/miyazaki1016/misaki/pull/61) の実呼び出し計測を再利用。チャットで過負荷応答が続いた場合のみ Gemini 3.8 Flash に1回切り替え、次の生成は通常の Gemini 3.1 Flash-Lite から開始する。
- ローカルのGemini計測・回帰テスト8件成功。最新CI確認後に承認済みのmain統合へ進む。本番での実モデル切替と返信の成功は未確認。

## Geminiのモデル切替を撤去（2026-12-07）

- [Issue #255](https://github.com/miyazaki1016/misaki/issues/255) の指示で [PR #254](https://github.com/miyazaki1016/misaki/pull/254) の代替モデルへの切替を撤去。Gemini 3.1 Flash-Lite での2秒・5秒の再試行、チャット生成の40秒の時間枠、計測を維持する。
- [着手前照合](https://github.com/miyazaki1016/misaki/actions/runs/47834407999) は合格・公開確定。本文SHA-256一致。ローカルのGemini関連テスト8件成功。次はDraft PRのCIを確認する。

## 中断と再開のチェックポイント（正本）

親目的は [Issue #102](https://github.com/miyazaki1016/misaki/issues/102)。既存の忘れ物棚卸しを再利用し、「エンジン総点検」自体を未完了のまま追跡する。[中断・復帰の手順](WORK_RESUME.md)に従う。自動生成物は候補表示であり、この正本の状態を書き換えない。

初回確認：PR #66は忘却と再学習の実装・テストがある一方、原本では実モデル・本番受入が未完了。PR #100は匿名24時間記憶の設計資料。PR #101は記憶・自律性の監査・計画資料であり、すべて実装済みという証拠ではない。これらは今回再実験せず総点検の入口として再利用する。現在本番の動作は未確認。

<!-- work-resume:v1
{
  "checkpoints": [
    {
      "issue": 102,
      "goal": "エンジン総点検：埋もれた成果の所在・実装・本番利用と再開先を確認",
      "status": "active",
      "updated": "2026-11-12",
      "pause_reason": "",
      "blocked_by": [],
      "next": "既存migration・cron・Auth FKを追跡して匿名rootの物理保持／削除契約を確認し、PR #66とmainの差分から忘却情報の再浮上を防ぐ隔離テストを整理する。続いて感情v2のCAS競合と冪等性を確認する。",
      "completion": "重要エンジンの所在・実装・検証・main・本番利用・実機状態を根拠付きで分類し、未完了の全候補に再開先を残す。全件確認前に親Issueを閉じない。",
      "evidence": [
        "https://github.com/miyazaki1016/misaki/issues/102",
        "https://github.com/miyazaki1016/misaki/pull/66",
        "https://github.com/miyazaki1016/misaki/pull/100",
        "https://github.com/miyazaki1016/misaki/pull/101",
        "https://github.com/miyazaki1016/misaki/issues/102#issuecomment-6806161708"
      ],
      "stages": {
        "implementation": {
          "status": "unconfirmed",
          "evidence": []
        },
        "verification": {
          "status": "unconfirmed",
          "evidence": []
        },
        "main": {
          "status": "unconfirmed",
          "evidence": []
        },
        "production": {
          "status": "unconfirmed",
          "evidence": []
        },
        "device": {
          "status": "unconfirmed",
          "evidence": []
        }
      },
      "resumed": {
        "by": "美咲の総点検担当ソラ",
        "at": "2026-11-12T14:00:21+09:00",
        "from": "既存のエンジン総点検から匿名期限と忘却のコード境界確認を再開",
        "evidence": "https://github.com/miyazaki1016/misaki/issues/102#issuecomment-6815091619"
      }
    },
    {
      "issue": 232,
      "goal": "開発運用ルール残差分の統一と通常チャット連続実行検証",
      "status": "active",
      "updated": "2026-12-02",
      "pause_reason": "",
      "blocked_by": [],
      "next": "docs/232-continuous-work-residuals のDraft PRを確認し最新HEADのCI・受入を検証する。main・本番・DB・権限変更禁止。",
      "completion": "6項目の文書差分、最新HEAD CI、保存後原本再取得、連続実行証拠を確認する。",
      "evidence": [
        "https://github.com/miyazaki1016/misaki/issues/232",
        "https://github.com/miyazaki1016/misaki/actions/runs/46808343516",
        "https://github.com/miyazaki1016/misaki/issues/232#issuecomment-7334663751"
      ],
      "stages": {
        "implementation": {
          "status": "unconfirmed",
          "evidence": []
        },
        "verification": {
          "status": "unconfirmed",
          "evidence": []
        },
        "main": {
          "status": "unconfirmed",
          "evidence": []
        },
        "production": {
          "status": "not_applicable",
          "evidence": [
            "https://github.com/miyazaki1016/misaki/issues/232"
          ]
        },
        "device": {
          "status": "not_applicable",
          "evidence": [
            "https://github.com/miyazaki1016/misaki/issues/232"
          ]
        }
      }
    },
    {
      "issue": 244,
      "goal": "着手前照合と構想・思想継承の統合",
      "status": "review",
      "updated": "2026-12-04",
      "pause_reason": "",
      "blocked_by": [],
      "next": "最新HEADの必要CIとMuse独立レビューを確認し、指摘対応後に同じHEADを再検証する。",
      "completion": "両案件の必要CIとMuseレビュー合格、main統合後の棚卸し・着手前照合確認、窓口報告。",
      "evidence": [
        "https://github.com/miyazaki1016/misaki/issues/244",
        "https://github.com/miyazaki1016/misaki/actions/runs/47177389489",
        "https://github.com/miyazaki1016/misaki/pull/243",
        "https://github.com/miyazaki1016/misaki/pull/245"
      ]
    },
    {
      "issue": 258,
      "goal": "既存ダッシュボードの開発・構想・思想・研究の統合棚卸し",
      "status": "active",
      "updated": "2026-12-09",
      "blocked_by": [],
      "next": "Draft PRの最新HEADで必要CI・独立レビュー・受入試験を確認し、合格後に既存ダッシュボードと朝8時同期を検証する。",
      "completion": "両mainの反映、共有検索・ダッシュボード・朝8時同期の動作確認と証拠記録。",
      "evidence": [
        "https://github.com/miyazaki1016/misaki/issues/258",
        "https://github.com/miyazaki1016/misaki/actions/runs/48207208499"
      ]
    }
  ]
}
-->

## 全エンジン統合・本番受入（2026-11-19）

[Issue #201 の確認記録](https://github.com/miyazaki1016/misaki/issues/201#issuecomment-7001008277)から再開する。親 [#102](https://github.com/miyazaki1016/misaki/issues/102)、P0 [#200](https://github.com/miyazaki1016/misaki/issues/200)。

確認時点のmainとVercel本番は `0ee6f9f049a31f91156b0de34545470557244117`。[本番 READY](https://vercel.com/kishibojim/misaki/5Zpay79JVidarHBgn8wkXoxWfDC4)。ローカル回帰420/420、型検査、ビルド成功。同SHAのGitHub回帰CIは未確認。着手前照合は[成功](https://github.com/miyazaki1016/misaki/actions/runs/44467555727)。

PR #193 のDB変更5本が未適用。旧RPC撤去と登録確認時の期限切れデータ処理があるため、同等スキーマでの移行試験、Next・Edgeの協調切替、既存データと忘却状態の保全方法の確認から再開する。Body Clock v11と5分cronは稼働、感情回収は専用シークレットと定期起動が未設定。実Gemini、実Auth、Body Clock同時実行、感情回収、Safariの受入は未完了。親の完成条件は継続。

> 2026-12-04 追記：上記の「Body Clock v11と5分cronは稼働」は当時の記録。[エンジン台帳 §7 の後日の実測](ENGINE_LEDGER.md#7-自律行動body-clock)では、配送・試行記録は2026-09-26が最後で、2026-11-01以降は0件。現在のcron稼働や配送対象の有無は、この記録だけでは判別できない。

## 再開時に見る案件

| 案件 | 確認すること | 根拠・入口 |
| --- | --- | --- |
| ラウンジ・会話の再開地点 | 旧台帳の11/03記録と現在のmain／本番を照合 | [旧台帳の引き継ぎ](https://github.com/miyazaki1016/misaki/blob/fc1424ec1649fd73b1c6e89d2122cd7df5c13038/docs/DEVELOPMENT_LEDGER.md) · M-01 |
| 記憶・関係性の開発 | 詳細台帳と関連PRを起点に、実装済みと設計を分ける | [記憶・自律性の総覧](MEMORY_AUTONOMY_PUBLIC_OVERVIEW_20261030.md) |
| 旧監査・未統合資産 | 専用ブランチの詳細台帳を参照。ブランチ全体は統合しない | [詳細台帳](https://github.com/miyazaki1016/misaki/blob/docs/development-registry-audit-20261020/docs/DEVELOPMENT_REGISTRY.md) |

## 案件一覧

運用索引から引き継いだ下表は **2026-11-01時点の記録**。移管時に完了・本番・担当の受諾を再認定していない。更新時は個別の確認日を状態欄に添える。

| ID | 作業 | 記録上の状態 | 引き継ぎ先 | 証拠・所在 | 次の一手 |
| --- | --- | --- | --- | --- | --- |
| M-01 | ラウンジ→オープニング→チャット | 進行中・統合未判定 | 美咲担当ソラ | [旧台帳](https://github.com/miyazaki1016/misaki/blob/fc1424ec1649fd73b1c6e89d2122cd7df5c13038/docs/DEVELOPMENT_LEDGER.md) / `experiment/transparent-lounge-20261027` | 独立HTTPS実機検証の結果を受領し状態更新 |
| M-02 | 旧会話入力・性能計測 | 照合・採否未決 | 美咲担当ソラ | [CHAT_METRICS_PATH_20261101.md](audits/CHAT_METRICS_PATH_20261101.md) | 既存telemetryと旧計測の重複有無を担当へ引継ぎ |
| M-03 | 会話コンテキスト圧縮・旧migration | 高リスク・保全 | 美咲担当ソラ | [LEGACY_CODE_DIFF_20261101.md](audits/LEGACY_CODE_DIFF_20261101.md) | 旧migrationを取り込まず互換性判断待ち |
| M-04 | 外部AIレビュー用Preview | 保全・公開不可判断待ち | 美咲担当ソラ | [FEATURE_RECONCILIATION_20261101.md](audits/FEATURE_RECONCILIATION_20261101.md) | 公開範囲の確認待ち |
| M-05 | 旧監査証拠 | 保全 | 棚卸し担当ソラ | [LEGACY_AUDIT_FOLLOWUP_20261101.md](audits/LEGACY_AUDIT_FOLLOWUP_20261101.md) | 必要な証拠のみ索引化 |
| M-06 | 旧Safari・関係性診断ブランチ2件 | 整理候補・未削除 | 棚卸し担当ソラ | [BRANCH_TRIAGE_20261101.md](audits/BRANCH_TRIAGE_20261101.md) | 参照先確認後に削除可否を相談 |

## 直近の追加案件（2026-11-05確認）

| 案件 | 状態 | 次の一手・正本 |
| --- | --- | --- |
| チャット初期スクロール・履歴読み込み計測 | [Draft PR #151](https://github.com/miyazaki1016/misaki/pull/151)／未マージ・実機検証未了 | 最新CI・実機測定と所有者確認の安全性を照合。5秒遅延の改善効果は未測定 |
| 美咲のバックアップ・安全な復元 | [Issue #159](https://github.com/miyazaki1016/misaki/issues/159)／調査中・実装完了ではない | 既存手動チェックポイントの対象不足、Supabase設定、復元試験を調査。DB変更は未実施 |

## 更新手順

1. [最新の棚卸し結果](https://github.com/miyazaki1016/misaki/actions)から変化を拾う。結果が取得できないときは変化なしと扱わない。
2. 既存案件ID、PR・コミット、ブランチの詳細資料と照合する。新規案件には一意のIDと再開リンクを付ける。
3. 確認できた変化だけをこの台帳に反映する。設計・テスト・調査の長文は個別資料へ。完了の判定には実際の証拠を添える。

[運用索引](DEVELOPMENT_OPERATIONS_INDEX.md)は棚卸しが参照する案件IDと自動取得情報の互換入口。そこに状態・担当・次の一手を書き直さない。

<!-- INVENTORY_FACTS_START -->
## GitHub自動取得の事実（確認用）

> この欄はPRメタデータの記録であり、開発完了・本番反映の認定ではありません。

| PR | タイトル | 状態 | head SHA | 更新日時 |
| --- | --- | --- | --- | --- |
| #1 | 匿名会話と記憶をメール確認前に同じユーザーへ保存する | merged | `27e83d2366de22053a7f41d62b77cfe6d7a748a8` | 2026-11-24T09:11:45Z |
| #2 | 旧Safariに残った所有者不明の会話キャッシュを破棄する | merged | `0546426c9802665413ff47a16ad56f5cd7bb91b5` | 2026-11-24T09:12:03Z |
| #3 | GeminiのJSON解析失敗時に会話生成を自動再試行する | merged | `f93a9444565ce1029cd46c0d466456f651ee7c9e` | 2026-11-24T09:12:01Z |
| #4 | Safariで正常な匿名会話が消える可能性を防ぐ | merged | `6a4eb039d356fe81262e1c55f870f563eaf51404` | 2026-11-24T09:11:47Z |
| #5 | 記憶確認の質問でも直近の会話履歴を保持する | merged | `1fdd4d44a4ee53bcbda48e27d4065dc5f39cf7bc` | 2026-11-24T09:12:10Z |
| #6 | 記憶確認では直近の会話履歴を明示的に参照する | merged | `29d74e3483d4f06f5127364d7c5bdf528826301b` | 2026-11-24T09:12:14Z |
| #7 | 実機から会話履歴の受信状況を診断できるようにする | merged | `47f39994a79e68fa47cbe5234ba75ce2a19d5965` | 2026-11-24T09:11:57Z |
| #8 | 記憶確認時に直近会話を回答根拠として再提示する | merged | `475410541b700562e0f535484cb3fd02d9f76b1a` | 2026-11-24T09:12:08Z |
| #9 | 記憶回答の矛盾防止と診断コードを整理する | merged | `a06baac8110ded425c07e2122117e89460868405` | 2026-11-24T09:11:55Z |
| #10 | proxy再試行による利用回数の二重消費を防ぐ | merged | `7ba84c4d18e3f5b3ae012bd8b31eacebb0162f3a` | 2026-11-24T09:11:53Z |
| #11 | Safariで通信例外を美咲の発言として表示しない | merged | `08ee64b09567900a5abd8e557c74d3a8cd16961e` | 2026-11-24T09:12:12Z |
| #12 | 自発メッセージの表現タグを感情・行動判断から派生させる | merged | `9d2d6257e845b61f8e3b8b68db63eabf56bafc86` | 2026-11-24T09:11:43Z |
| #13 | 旧自発APIの独立タグ推論を廃止する | merged | `275529187bc54a7151de3aa06ed4c6b07362d1fd` | 2026-11-24T09:11:36Z |
| #14 | 自発メッセージの行動状態と表現タグの優先関係を調整する | merged | `693bb5822e1f0de7c409e844ae3f1285458af0ab` | 2026-11-24T09:12:18Z |
| #15 | sleepyを深夜の身体状態タグとして正式化する | merged | `d6bdfd46f09d52c2cc432a01e36af324ec63f5f5` | 2026-11-24T09:12:20Z |
| #16 | Body Clock claim RPCの実行エラーを修正する | merged | `df2daf89f604bf80fab4e720060861862bdd2f6f` | 2026-11-24T09:11:48Z |
| #17 | iPhoneで直前のチャットが消える同期競合を修正する | merged | `9bfa64985c390c0f2e0276d4e5b45c9071e4fb08` | 2026-11-24T09:12:05Z |
| #18 | 会話同期で同じチャットターンが二重保存されるのを防ぐ | merged | `017b94c1cf2c3f7d8340a3a59f572d1a012de5e5` | 2026-11-24T09:11:59Z |
| #19 | チャット返答失敗時に回数を戻してエラーを表示する | merged | `2cee1b7722cfe2e20d2b063226ba3d0b03522784` | 2026-11-24T09:11:51Z |
| #20 | ユーザーの仕事推測と美咲の仕事時間帯の矛盾を抑える | merged | `6f25eba602fca1183383588ad0183d4c4a16d37c` | 2026-11-24T09:12:16Z |
| #21 | 直近の実装・修正総覧を更新する | merged | `621dea871afc4dca517071cc79666d81cb69e29c` | 2026-11-24T09:11:40Z |
| #22 | 総覧を最新mainソースと再照合する | merged | `f6d8baf94d037057ec94deb87b156a713445d37f` | 2026-11-24T09:11:38Z |
| #23 | 旧ブラウザ自発メッセージ経路を削除する | merged | `242e1e8d1fac7dac1ff90e4d02a05c5f2afd6369` | 2026-11-24T09:12:22Z |
| #24 | 匿名セッションの一時切断で会話を消さない | merged | `5b6c276c1da9ea85615fda11a881e2b3802f08f7` | 2026-11-24T09:12:27Z |
| #25 | Gemini返答待ちにタイムアウトと診断ログを追加する | merged | `469578ea12663c594a32c62a05263b23e7190891` | 2026-11-24T09:12:28Z |
| #26 | チャット応答の工程別タイミングを計測する | merged | `ead9d6283b68579f6014e07bef46add2a41fb791` | 2026-11-24T09:12:32Z |
| #27 | 初対面から関係を育てる設定に切り替える | merged | `98675cd45ea3723150031ba6d89e90ceadae5a8c` | 2026-11-24T09:12:30Z |
| #28 | 総覧を関係成長・応答診断の最新状態へ更新する | merged | `1d9db32ea15fbea950ac46090cb6e1a8bc750001` | 2026-11-24T09:12:24Z |
| #29 | 美咲の根本状態をサーバー正本化する基礎工事 | merged | `685fbb7baee4a542555f939fabaecd674658c148` | 2026-11-25T04:48:08Z |
| #30 | 旧schema互換の先行maintenance/drain設備を独立追加 | open | `17449c7ec4e8ff50605ef931b04ae76584c6304f` | 2026-09-19T21:31:28Z |
| #31 | 関係時間v2: 内容理解から感情・行動・自発性まで統合 | open | `e2eb89df45e0cc315cbc7491b597b0bdc1cb5f64` | 2026-09-25T10:03:16Z |
| #32 | 統合検証: canonical memory × relationship life context | merged | `db5b6e17c77f94f54bb4764da3fcf01b764d313e` | 2026-10-02T08:11:21Z |
| #33 | 匿名history GETのauth raceを安全なno-opにする | merged | `368afb0dfbf9ea66837c83834d8fc24837813554` | 2026-11-25T04:53:06Z |
| #34 | 生活イベントを確認済みユーザープロフィール連動にする | merged | `610e50b6cd4d63ccdfcfd5aaf57516bb016468bb` | 2026-11-25T04:53:49Z |
| #35 | 移行仕上げ: 匿名history同期とJR 403ノイズを止める | merged | `f5424c06c92b3f51535dd44ec54ef0a25f790370` | 2026-11-25T04:53:09Z |
| #36 | 匿名history 5秒GETの発信元を実証して停止する | merged | `850e2acccef3722fc487dd17df687056b3b58911` | 2026-11-25T04:53:35Z |
| #37 | 5秒history GETの発信元をProductionで確定する | merged | `524596dedf44806da95c8d84e2096f2a5411440d` | 2026-11-25T04:53:32Z |
| #38 | 5秒history GETをEdge境界で捕捉する | merged | `e3a08db0c3dc97b297130a224919e73a69974c60` | 2026-11-25T04:53:28Z |
| #39 | 時刻表示の5秒history pollingを撤去する | merged | `829ee4671443140386043396ffb70c0a8a8daaae` | 2026-11-25T04:54:15Z |
| #40 | Gemini一時混雑を美咲の待機体験で吸収する | merged | `0c77bad036d4bef73c82983c3ae3f800943a1ee5` | 2026-11-25T04:53:25Z |
| #41 | 待機メッセージの縦崩れを直す | merged | `f3a613291569a60e471065372135cbee07373702` | 2026-11-25T04:53:19Z |
| #42 | 通常応答で忙しそう表示を出さない | merged | `1b77372a7e385a58f127d259a99e05e60cb8deb6` | 2026-11-25T04:54:05Z |
| #43 | Geminiタイムアウトを一度だけ自動再試行 | merged | `862cfa6c2ce6e45b7ccbc294270f3ba02548ed2a` | 2026-11-25T04:53:22Z |
| #44 | Sync free quota state with canonical history refresh | merged | `f67b388e965bb9bfb3f8d6820fd62e9d273123b6` | 2026-11-25T04:54:19Z |
| #45 | 美咲の演技研究室：Relationship Interpreter 基礎 | merged | `be15cfea6039ff9e44be1a34ceff48a882f09c18` | 2026-11-25T04:53:45Z |
| #46 | Add Relationship Engine v1 fully lease-fenced DB contract | merged | `e6bf2bc75aa5dd87e520724e5dbf3f4a5f0f6578` | 2026-11-25T04:53:59Z |
| #47 | Draft: connect canonical Relationship Engine v1 after chat save | merged | `42c8eba3c92e0cbaeb0825717f122e2fb3f7364a` | 2026-11-25T04:55:28Z |
| #48 | Hotfix Relationship Analyzer structured output | merged | `319865a5f9351899ef260754aaad2604623552d5` | 2026-11-25T04:53:56Z |
| #49 | Log Relationship processing exception name and message | merged | `7b68b97c3feae99d21f9f1dd937b29218b40997b` | 2026-11-25T04:55:31Z |
| #50 | Add temporary allowlisted Gemini failure diagnostics for Relationship Analyzer | merged | `42177230a0a3c8926689499ffb19de4f1044d8d7` | 2026-11-25T04:55:24Z |
| #51 | fix: Relationship Analyzer の polarity 整数 enum を削除 | merged | `68a2aebb98e5f800f7a6d334c815c2a7841b2873` | 2026-11-25T04:55:35Z |
| #52 | Remove temporary Relationship diagnostics | merged | `e4f870f0ab76271daee76882fbd1b3fefae3a9bb` | 2026-11-25T04:54:12Z |
| #53 | Fix Relationship Analyzer polarity transport | merged | `66bec2792d571c697aa891ff0142e78f4941456e` | 2026-11-25T04:53:16Z |
| #54 | Add temporary Relationship Analyzer stage diagnostics | merged | `0907d2ff24f6a584c032ece54f9289954ccbeb63` | 2026-11-25T04:53:52Z |
| #55 | Add Relationship evidence validation reason diagnostics | merged | `b8607f3e92fde63fbc37dab85a30d9945c8ad649` | 2026-11-25T04:54:02Z |
| #56 | Ignore ungrounded Relationship evidence candidates | merged | `ae0df66929f62bb804b37c35eebabb7e8c66b696` | 2026-11-25T04:53:13Z |
| #57 | Remove temporary Relationship Analyzer diagnostics | merged | `d41e673420637cd644587c5db42c38d432fd2e74` | 2026-11-25T04:54:09Z |
| #58 | Update Misaki overview for Relationship Engine v1.1 production | merged | `64253627bc5ee152c4b17389a6709e7481e9911b` | 2026-10-03T15:34:13Z |
| #59 | Update overview with Relationship Engine v1.1 production spec | merged | `4a59cbc7b163b199ffcf9f975a969cbc254cbfe2` | 2026-11-25T04:54:23Z |
| #60 | Document Relationship Engine v1.2 Stage and growth principles | open | `ed8359319181f20cf73aec87ab75c7a1405264f2` | 2026-10-04T04:42:23Z |
| #61 | Observe Gemini physical-call usage with server-only cost telemetry | merged | `e329b6c81bce3f5f54a5a6d5af14c3ebc40d2035` | 2026-11-25T04:55:14Z |
| #62 | Refresh Misaki landing page around relationship growth | merged | `9bfa0760f56b3d1c3bf6d07af056410afde975ec` | 2026-11-25T04:53:42Z |
| #63 | Fix mobile PWA section horizontal clipping | merged | `f65c3b2e56478634861e27193fbb5913ebfb84cb` | 2026-11-25T04:53:39Z |
| #64 | Do not let expired anonymous roots block relationship processing | merged | `63cf82a53600b0518c1d88e61df4b09665026e2d` | 2026-11-25T04:51:47Z |
| #65 | Retry transient Relationship Analyzer failures | merged | `90ac90bba86f716ccf46e50542097d1b81e23702` | 2026-11-25T04:52:57Z |
| #66 | Forget Control v1: canonical忘却と確認付き再学習 | merged | `b29e209b75ae714cedb6b5c7af9d33f3efed5686` | 2026-11-25T04:55:10Z |
| #67 | Relationship Identity v1: canonical persistence, continuity and migration audit | open | `9cbe2146d4a9ad09edd16100c27d950e95a8bcc4` | 2026-10-11T16:44:42Z |
| #68 | ci: manual-only isolated Gemini A/B dispatcher (no app changes) | merged | `7b8edbc79c9f1f798e3936504eb3f09b2d7bd9bd` | 2026-11-25T04:54:47Z |
| #69 | ci: add optional 20-pair isolated Gemini A/B run | merged | `f3b98d03475fdcc012a07de669cc628911e32239` | 2026-11-25T04:54:29Z |
| #70 | ci: select synthetic long-context Gemini A/B fixture | merged | `188502ff4b70f5c4fdfbec44cb47d86d99c055ab` | 2026-11-27T09:40:14Z |
| #71 | ci: pin HTTP and JSON diagnostics for manual Gemini A/B | merged | `76f066c05653374826f42c9ee1578719da975e2e` | 2026-11-25T04:54:35Z |
| #72 | ci: optional pacing for isolated Gemini A/B calls | merged | `266c6a1ce74bc6ba0889e41590004854386fab31` | 2026-11-25T04:54:50Z |
| #73 | ci: add manual synthetic conversation-quality A/B | merged | `5a8f52da62da8ffbeb16705d1d7e2d23f85d5743` | 2026-11-25T04:54:56Z |
| #74 | ci: add numeric-only quality failure diagnostics | merged | `ab805d88148c6880238918e858ca5261564c1bdc` | 2026-11-25T04:54:53Z |
| #75 | ci: pin quality A/B runner with explicit reply JSON schema | merged | `82848c976ef0f1602d4dc3f7c9556a91145f93a5` | 2026-11-25T04:54:59Z |
| #76 | ci: enable short-lived blinded synthetic reply artifacts | merged | `648e07cef9831c2d276b3cb2754ce49d53d2e27e` | 2026-11-25T04:54:32Z |
| #77 | ci: add manual long-history synthetic quality A/B option | merged | `efcf00c4beb7f8cc4a077a5ff0e4d455cd6f1409` | 2026-11-25T04:55:21Z |
| #78 | Test isolated conversation replay adapter | open | `a849bec92059d326940ffc358635164ea7d391c9` | 2026-10-13T05:11:00Z |
| #79 | docs: multi-character data scope inventory | open | `ad51dfe248fdf9a6903f4ff193f437bf04b2d80c` | 2026-10-13T07:41:29Z |
| #80 | docs: audit multi-character RPC callers | open | `83476dd2d347687c253a471557d9c27b82e1caf7` | 2026-10-13T08:54:39Z |
| #81 | docs: reconcile production source-of-truth and management drift | open | `ce8e41f47af98f766c75e1f27787d0b585c452a7` | 2026-10-14T00:31:07Z |
| #82 | chore: restore applied relationship RPC migration | merged | `4dd716a2c04c6864445cb8720a1921813bb50933` | 2026-11-25T04:47:53Z |
| #83 | test: compare canonical relationship acting instructions | open | `fd714bd8a82a4a48c9f33b368c35498aec6e65b5` | 2026-10-14T12:59:39Z |
| #84 | docs: 5軸成長速度とRelationship Engine思想の照合を総覧へ追記 | open | `8a7f467761f9c5b42be4bb375d616eec67d47c7c` | 2026-10-14T20:22:38Z |
| #85 | experiment: 5軸の中間成長を表現するInterpreter比較案（本番未接続） | open | `ef5bd23246a75b02a0df60302263f971de061843` | 2026-10-19T01:46:50Z |
| #86 | experiment: offline multi-turn conversation lab foundation (no Gemini/DB) | open | `f92250fc1ac79efa44c72468e00449d3fdc7ce6e` | 2026-10-20T11:36:42Z |
| #87 | design: shared Misaki conversation engine for production and tuning lab | open | `daded504b1d2834ed4d7b4a6d0758e89841aed74` | 2026-10-15T08:14:27Z |
| #88 | refactor: pure conversation history adapter (first shared engine seam) | open | `2ae90d70ff143c8de935f25ec12f291e9b82613a` | 2026-10-16T21:02:55Z |
| #89 | 美咲ラウンジ：24fps透過WebP自動表示＋縦型21秒OP接続 | merged | `fda55141d873e29190c14910725c397d7931dfae` | 2026-11-25T04:50:54Z |
| #90 | 美咲オープニングをiPhone画面いっぱいに固定表示 | merged | `47e97ab221c0a5325484f8af0a49d7f2da1b7843` | 2026-11-25T04:50:44Z |
| #91 | 美咲ラウンジ：縦画面いっぱいの比較用プレビューを追加 | merged | `002484b73898dfc1b312c3769801f178e6f50f64` | 2026-11-25T04:50:47Z |
| #92 | 美咲：縦画面ラウンジに「いつもの女の子」ショートカット比較版を追加 | merged | `dbbc1311cd867cd23ea6b09f0a0d753e3786649d` | 2026-11-25T04:50:51Z |
| #93 | ラウンジ：大きな下部ボタンを小さな左右矢印と初回スワイプ案内に置換 | merged | `48e20e0d232a489310290794396a06e83347f445` | 2026-11-25T04:50:33Z |
| #94 | WIP: Muse v3 約14秒透過アニメのラウンジ比較版 | merged | `eb12d7b9d70853519784f1fe8fc4104dccb36a61` | 2026-11-25T04:50:40Z |
| #95 | 美咲ラウンジ：iPhone確認済みのMuse 14秒透過アニメを正式採用 | merged | `1206082bafe848ff7b2261857c66de6708ef344e` | 2026-11-25T04:50:36Z |
| #96 | 美咲ラウンジ：オープニング終了・スキップから既存チャットへ接続 | merged | `c454ee11d3adc40548d87de4a0516f0491394749` | 2026-11-25T04:50:26Z |
| #97 | 美咲ラウンジ：チャット切替時に背景が一瞬映る問題を修正 | merged | `d804b0233133359a7894e608848c72fdabf9313e` | 2026-11-25T04:52:50Z |
| #98 | 緊急修正：ラウンジの全タップ無反応（JavaScript構文エラー） | merged | `213935de5e14d431fb38422a53a9ce844a8e8cc0` | 2026-11-25T04:52:43Z |
| #99 | 美咲：初回は空枠、会話後にアイコン表示＋匿名会話を翌日も保持 | merged | `44e8ec5eb2ab636b76926777b714ff803ebe8aa5` | 2026-11-25T04:50:29Z |
| #100 | 設計: 匿名の情報別24時間記憶とGemini軽量化の安全な実装順序 | open | `1e48f266cf40b51220bf9197006d8b939fb00b9e` | 2026-10-30T01:05:37Z |
| #101 | docs: 記憶・想い出・感情・自律日常の公開用計画資料を追加 | merged | `a4ea7b00da0f213bb865a40044b46d6973f859dd` | 2026-11-25T04:48:59Z |
| #103 | chore: 読み取り専用の開発忘れ物検出（両プロジェクト共通方式） | merged | `441779f88c0196a914079f238061c39c3159859d` | 2026-11-25T04:47:27Z |
| #104 | docs: 2026-11-01棚卸し・調査結果を台帳へ保存 | merged | `d411a319192f7b764d7bd639845f7256f7006903` | 2026-11-25T04:48:41Z |
| #105 | docs: 旧監査ブランチの追加調査を台帳へ記録 | merged | `897bf1c7e084ba88de75440c0d0e2042ead3be00` | 2026-11-25T04:48:45Z |
| #106 | docs: 未整理ブランチの保全・照合・整理候補を分類 | merged | `de42ab7cf5522a4d9878ec9c31ab83175f9402db` | 2026-11-25T04:48:11Z |
| #107 | docs: 旧ブランチとmainの機能単位照合を記録 | merged | `0fff17e7329d44826a301dd0ea9af8b461c3e743` | 2026-11-25T04:48:24Z |
| #108 | docs: 旧実験コードのmain照合記録 | merged | `397cecadd72d1888ad705ca856a2e852ce65342d` | 2026-11-25T04:48:49Z |
| #109 | docs: 旧テスト・計測コードのmain照合を記録 | merged | `5907add42bb8bb8a1cde67785fde69421b2f43b2` | 2026-11-25T04:49:34Z |
| #110 | docs: 開発台帳に旧テスト照合記録を追加 | merged | `c009c9229c4be89706d198850426b7ca92980eed` | 2026-11-25T04:48:52Z |
| #111 | docs: 現行処理経路と旧実験の追加照合 | merged | `4f537d806213caa6144131ac22e0d6ca250fda97` | 2026-11-25T04:48:31Z |
| #112 | Run read-only development inventory daily at 10:17 JST | merged | `289325326dd8f63ff611d54e8b7de2a57c9f8af7` | 2026-11-25T04:47:23Z |
| #113 | Correct main overview inventory status and daily schedule | merged | `025ac391080bbbe7515e6ed9243fb1134a83e21a` | 2026-11-25T04:48:28Z |
| #114 | Add concise development operations index linked from ledger | merged | `e8cea3154aaa508009b1f2a32c0ecead0abca80b` | 2026-11-25T04:49:03Z |
| #115 | Document inventory delta review and ledger update procedure | merged | `cf6d0b4ae8fcc1a5e729def41200b96638e67662` | 2026-11-25T04:48:37Z |
| #116 | Generate daily read-only inventory delta and ledger update candidates | merged | `b76e9ff9bdc1cc9ee92eed8d8e85cb3837910a28` | 2026-11-25T04:50:00Z |
| #117 | Allow read-only access to previous inventory Actions artifacts | merged | `bc869d342ea13e8ca08185ba58312746235393f6` | 2026-11-25T04:52:06Z |
| #118 | Preserve daily inventory when prior artifact returns HTTP 401 | merged | `3e05600ba66766641144c80545becf857e0e1699` | 2026-11-25T04:52:10Z |
| #119 | Diagnose HTTP 401 during inventory artifact comparison | merged | `2f51e7fa0de7701244cb4bcc599be4f4debf8d43` | 2026-11-25T04:52:13Z |
| #120 | Inventory phase 2: read-only triage and ledger review proposals | merged | `bb2d7f63c8208bad216b519fe8ddc46d7e6d14a3` | 2026-11-25T04:50:11Z |
| #121 | Fix malformed JSON and markdown in inventory triage artifacts | merged | `cd6491362319f7fdc2ce643a023f3cd53e3dff89` | 2026-11-25T04:52:19Z |
| #122 | Inventory phase 3: use PR metadata for review-only case hints | merged | `9a46c7d9178abada8d012696a5ca79fb10190fa1` | 2026-11-25T04:49:57Z |
| #123 | Inventory phase 3: bounded PR file evidence and maintenance triage | merged | `3577bab51e5d9fde11ef7f53f97407168659ac27` | 2026-11-25T04:50:04Z |
| #124 | Phase 4: establish safe ledger automation boundaries | merged | `95900b6fe269676614b0e55f84fd89ddeb7796fd` | 2026-11-25T04:50:08Z |
| #125 | Phase 4: scheduled review-only ledger update PRs | merged | `8dd57e4d28062bc2aa4cb1605235490743af8688` | 2026-11-25T04:50:22Z |
| #126 | Fix ledger facts table columns before first scheduled run | merged | `193d951417132f25fe39dacdc64945321232bc36` | 2026-11-25T04:52:29Z |
| #127 | Event-driven factual ledger proposals on PR changes and main updates | merged | `eed361d57293b2703527e4e9fad33753acff3728` | 2026-11-25T04:49:51Z |
| #128 | Add fail-closed checks before ledger automation writes | merged | `91557d9d07a940d7d2d4404c5539b0f924fe048a` | 2026-11-25T04:54:26Z |
| #129 | Add diagnostic artifact and explicit permission error for ledger automation | merged | `e8daca7a206b9324c1a240e4c4e4a360bfd1fe4f` | 2026-11-25T04:52:26Z |
| #130 | 美咲単独版：LP→ラウンジ→動画→既存チャットを接続 | merged | `0b5c808a4d6e2377c0ce2a18c3899b475395e650` | 2026-11-25T04:53:03Z |
| #131 | 匿名状態を保全して会話を復旧し、新規復旧受付だけを停止可能にする | merged | `6af9501cd6e691e85cf855d843586eba4f175559` | 2026-11-25T04:51:31Z |
| #132 | Fix inventory CI AttributeError when branch SHA is a string | merged | `958125d94dba310274fe4651796fa812c605a8ee` | 2026-11-25T04:52:16Z |
| #133 | docs: 競合AIコンパニオン研究とWork利用節約方針を総覧に反映 | merged | `7c02c3cf349db24f6e41e63acbd50c821c195754` | 2026-11-25T04:48:56Z |
| #134 | Add fail-closed PR promotion policy (review only) | merged | `9db5760f0024e6665a116b79a6f0085bfe3a2af6` | 2026-11-25T04:51:12Z |
| #135 | Run review-only promotion classification on PR updates | merged | `7014081f1cefa490db694139c147e36a10bbe18e` | 2026-11-25T04:51:08Z |
| #136 | Add open PR review handoff report to existing inventory | merged | `4caa708bac259ad2293c7a33ab9442b6b41a9bbf` | 2026-11-25T04:51:15Z |
| #137 | Show human approval route for every open PR in inventory | merged | `a695895d09ded7b11732fa7c1d78b43e3c87ba7c` | 2026-11-25T04:51:05Z |
| #138 | Prepare conservative Vercel build reduction (not enabled) | merged | `49d22ba30353ebe52d2c194a2e8c844bbc84e0e6` | 2026-11-25T04:48:00Z |
| #139 | Define full inventory, ledger and main index completion gates | merged | `5ddc61276a14fbedfa158b33c5c81d534a80bfc5` | 2026-11-25T04:47:46Z |
| #140 | iPhone全画面ラウンジの正式化と通常返信の発話状況を修正 | merged | `0ba21aabc7c0abb0fd1e629400a3e2376577db8d` | 2026-11-25T04:52:22Z |
| #141 | Complete reviewed ledger and main operations-index fact proposals | merged | `6e3df7b41bdce757191c0650a66fad977a8a198e` | 2026-11-25T04:47:43Z |
| #143 | fix: avoid proposal branch collisions on GitHub Actions reruns | merged | `4dfd89e9cf0f333b948e1f9eeba7112b94e73b65` | 2026-11-25T04:52:33Z |
| #145 | Inventory: report shared changed-file paths across work branches | merged | `16a3c9b95ff7559ef66aa4be942a20203cfe8dea` | 2026-11-25T04:47:50Z |
| #147 | Inventory: cross-reference branches, PR history and existing case IDs | merged | `9758a5c6f496eb6614f08485262f9c735bdc350c` | 2026-11-25T04:47:31Z |
| #148 | Inventory: compare exact code patch evidence across branches | merged | `8ab1c012268ad647a80cf5e7fd58f8e39167e2d6` | 2026-11-25T04:47:39Z |
| #149 | Inventory: ranked, evidence-only human review queue | merged | `d9d22481493f88fc93da426895defc29a5c5d0a8` | 2026-11-25T04:47:35Z |
| #150 | fix: reuse existing ledger facts PR on repeated inventory runs | merged | `b47d2a35d48f1df34c987b80fd8dc22dacd2778b` | 2026-11-25T04:47:56Z |
| #151 | WIP: チャット初期スクロールの追従制御（読み込み遅延調査・検証は未完了） | merged | `3ccc345375985e09836979f04617c0f7cc90d197` | 2026-11-25T04:51:41Z |
| #152 | fix: restore ledger facts workflow after invalid YAML merge | merged | `6e5dc7f5964229787069f60f2cd8114596003489` | 2026-11-25T04:52:36Z |
| #153 | feat: mobile GitHub Pages approval dashboard for Misaki and Amefuru | merged | `823e019139b3c3c66762a54e61ae938fe9c154b3` | 2026-11-25T04:49:48Z |
| #154 | docs: document Pages retry procedure after activation | merged | `445b5106d44a042820c20699ac535bfb1791f41f` | 2026-11-25T04:49:10Z |
| #155 | feat: show explicit owner decisions with question and recommendation | merged | `da1ea1eb9569ce1b414211dd2063c7b0187c70c4` | 2026-11-25T04:51:01Z |
| #156 | fix: remove JavaScript source accidentally rendered below approval dashboard | merged | `5733e11fb8e95c6a15d4b939fbc7c9e5f583262e` | 2026-11-25T04:51:34Z |
| #157 | docs: first-pass owner decision triage of 36 open PRs | merged | `aed0b7249c69eb057c2e761014cd386cc9fdea1f` | 2026-11-25T04:49:06Z |
| #158 | feat: prepare authenticated owner-only merge broker (disabled by default) | merged | `a3fa23884039f320803f947babbacad68d433954` | 2026-11-25T04:51:19Z |
| #160 | feat: show Solas handoff queue with copyable PR work instructions | merged | `b25d13349b005da467ca654ecb166cc70e67dbc6` | 2026-11-25T04:51:21Z |
| #161 | docs: unify development management and Sora handoff entrypoints | merged | `bb43cc89b3451bc7d27ab85a3c30db54f91b3794` | 2026-11-25T04:48:17Z |
| #162 | ci: stop automatic previews and skip documentation-only builds | merged | `9ef26156431126c48789016d18e501d56a37cc25` | 2026-11-25T04:48:04Z |
| #163 | docs: 総覧を短くし、案件管理を開発台帳へ集約 | merged | `e75d2702654619ad2f003954f3453f2a76603c6d` | 2026-11-25T04:49:30Z |
| #164 | docs: 開発総覧・運用索引を2026-11-05の最新案件へ更新 | merged | `79225eae87069f5b98dd538a1f4789c49f28005b` | 2026-11-25T04:49:20Z |
| #165 | docs: 美咲のバックアップ対象と安全な復元試験の設計 | open | `5ad808ba0f6bc51de1b4ed66bdf1922ae184e6b1` | 2026-11-05T09:18:03Z |
| #166 | feat(inventory): add searchable work-history index to Misaki daily audit | merged | `b3439dfc31c84e84bc6c1f294582f681d4daf28d` | 2026-11-25T04:51:25Z |
| #167 | 日本語開発履歴：コード・検証根拠の検索と過去結論の継続保存 | merged | `7e25439024253daa1fccef870e9dfe946ddfa4ac` | 2026-11-25T04:50:18Z |
| #168 | fix(history): 棚卸し中に更新されたPRのコミットを確実に取得 | merged | `1bb0eb939af96999692b28ea4e65b55dc3961b15` | 2026-11-25T04:52:03Z |
| #169 | fix(history): main統合とPRマージを区別し、検証条件の検索を補強 | merged | `b4b46c92dc4d11093b125fd92821299929e13b4c` | 2026-11-25T04:52:00Z |
| #170 | docs: require Japanese work-history review before any new development | merged | `afa7b9d94598bace5820034ad7a9b0c750b18520` | 2026-11-25T04:49:27Z |
| #171 | feat(history): 着手前に「以前の実装・検証」を自動提示して再利用判断を確認 | merged | `54e6017b56f435b28fb91a2d6932ca87b9f7bced` | 2026-11-25T04:49:37Z |
| #172 | docs(history): 着手前自動照合の実測と再利用判断を保存 | merged | `2f8ab3ed5c1c1c9a8de55a8514d17929eb5abcd2` | 2026-11-25T04:49:13Z |
| #173 | docs: 日本語開発履歴の引継ぎを通常チャット・Actions経由に対応 | merged | `b02e1e9161c1b46eba111c261bdafc69f54acaa5` | 2026-11-25T04:48:14Z |
| #175 | feat(history): Issueへ照合結果を返却し、引継ぎと検証・完成を分離 | merged | `ab90b75a222676fd3ede283bcf3dabcbc0532ee6` | 2026-11-25T04:48:34Z |
| #178 | docs: 自動照合の合格確認まで案件調査を開始しない | merged | `814dd54d8352b99e1ae1e738108c8d00f68e4d33` | 2026-11-25T04:49:23Z |
| #179 | docs: 照合待機から本題まで追加合図なしで継続する | merged | `e52257dee648a0b25104c5b8bd7fab79f4cc87ef` | 2026-11-25T04:49:17Z |
| #180 | feat(chat): iPhoneで履歴読み込み時間を確認する診断パネル | merged | `29f09d07a2c3b80eaa8300af6827851d127264cc` | 2026-11-25T04:50:14Z |
| #182 | feat(history): iPhone履歴読み込みのDB段階別計測 (#181) | open | `47801ceae351b67dda19c35f48b8a37d742f1f62` | 2026-11-10T17:10:21Z |
| #183 | feat(history): 中断した親目的と再開候補を既存台帳で追跡する | merged | `7c1b6217bdc87411f0e3bbfed143d905590c708e` | 2026-11-25T04:51:28Z |
| #186 | feat(history): 作業の再開待ちと復帰記録を引き継ぎに表示する | merged | `c4fd15dacfbbc8378b6451f3667f63db5dcaca98` | 2026-11-25T04:49:40Z |
| #190 | P0 期限切れ匿名rootの安全な物理削除 | merged | `054466c7cf6b9b6e1377a4bb56ffe7ce7bb44cb2` | 2026-11-25T04:55:02Z |
| #191 | P0 匿名会話履歴の推論入力に24時間期限を適用 | merged | `accf2ef33c01e0a45ee96bea543fde01350e87f2` | 2026-11-25T04:55:07Z |
| #192 | 美咲エンジン総点検とP0の検証結果を開発台帳に記録 | open | `2ca81a00aad79adad61c9c734ca487f9f7ff0e8e` | 2026-11-12T23:51:27Z |
| #193 | P0 統合 — 匿名個別記憶の24時間期限と感情v2の再開 | merged | `51172011f7fac44950a6aa68494771ecdfe2bd76` | 2026-11-25T04:55:17Z |
| #194 | test: add bounded synthetic context A/B quality evaluation (#184) | open | `12c882ac70085c687dec82cb5d15d68d225b4ff0` | 2026-11-27T07:35:27Z |
| #196 | 美咲の開発履歴で実装判断と検証根拠を検索できるようにする | merged | `251b93ccdbe49657907dd453f8b4530bb4471697` | 2026-11-25T04:49:54Z |
| #199 | 会話研究室：判断材料の選別・理由記録の純粋ロジック（第1段階） | open | `071270a15716a45bf558363d8ef35f1bef30c787` | 2026-11-22T07:09:19Z |
| #202 | docs: 全エンジンの本番照合結果と再開地点を記録 (#201) | merged | `63511e1302055dbf9157c4d0f657307bde67e647` | 2026-11-25T04:48:21Z |
| #203 | fix: preserve existing anonymous email checkpoints (#201) | merged | `f816d9b6fb3089ea3107756a8ec882e3fcc62ffa` | 2026-11-25T04:52:40Z |
| #205 | 美咲LPの見出し・会話例・FAQを更新 (#204) | merged | `1c3cc6efc58d1cf2241df26c0a9891ee062967e9` | 2026-11-25T04:50:58Z |
| #206 | チャットの履歴表示を高速化 (#181) | merged | `9362f082e4fa907b4e9b1902179f98e3e7ffebc2` | 2026-11-25T04:51:53Z |
| #208 | 履歴取得中にチャットのローディングを表示 (#207) | merged | `5272ad1a0c9ddfef04a948280dd3967b650d2c4c` | 2026-11-25T04:51:38Z |
| #209 | チャット初回ローディングのスタイルを安定化 (#207) | merged | `7c2c2e90971ffa7c17cd2ad5923a9492f6f73a77` | 2026-11-25T04:51:44Z |
| #211 | 初回のチャットに美咲の歓迎表示を復元 | merged | `763127f28480d5fdeaf13378c4768777473984df` | 2026-11-25T04:51:56Z |
| #213 | チャット上部の運転向け注意書きを削除 | merged | `f565adedc184b3b633c086e85853e48ad64a356f` | 2026-11-25T04:53:00Z |
| #215 | 期限切れの匿名チャットから5秒後に新しい会話へ移動 | merged | `e4237a363590beede7f90bff766a2140d53d293f` | 2026-11-25T04:51:50Z |
| #217 | ラウンジの案内文を変更 | merged | `a952950acc6ad9dcd4be7cced948058fadb60fac` | 2026-11-25T04:52:47Z |
| #219 | Draft: 美咲の会話成熟化3ブロック統合レビュー（#218） | merged | `6dec8e6ba75a34f83f9fc413f4300a53b6c92be4` | 2026-12-03T12:54:20Z |
| #221 | [Draft] #220 会話チューニングアプリ：プレビュー・最小契約・安全な反映設計 | open | `74780ba0100d629ec7046a097deaecb430b35a30` | 2026-11-21T14:23:30Z |
| #225 | 実装判断を着手前の自動照合に接続し履歴抽出を拡充 | merged | `a6dcd95428380468a12651dd822bb941396308db` | 2026-11-25T04:49:44Z |
| #228 | 着手前照合の最新原本再取得と再実行の改善 | merged | `2bcd0db6d68b26686bc8cad0e64a048e4a256d01` | 2026-11-25T04:52:54Z |
| #230 | #229 3ブロック隔離実行境界の分離 | merged | `3935c47dbde5f1f62a2c5cd9f6f4b90e93d0defe` | 2026-12-03T12:48:59Z |
| #233 | #232 開発運用ルールの統合と依存工程だけの待機 | merged | `bd2ee550f232b93e6709c5f57d20830fb10144b4` | 2026-12-02T01:47:56Z |
| #235 | #234 通常チャット自身による着手前SHA-256一致確認の標準化 | open | `2426ae16fc5490a846ea7060a39e055603be5c1f` | 2026-12-02T03:38:30Z |
| #236 | 開発運用ルール残差分の統一（#232） | merged | `051172830fe16e8f883b8b2364440ca469926c87` | 2026-12-02T04:27:37Z |
| #238 | #237 第四段階 4-1〜4-3：実経路アダプタと影実行の接続点 | merged | `1a90b3c7787e391adbbbe8f6f73b08862fd46ca3` | 2026-12-09T11:39:51Z |
| #241 | 美咲LPの承認済み写真6場面を差し替え | merged | `c4f5e43838ebd0585fd3f77d50a4bbb8f01c1cdf` | 2026-12-03T19:33:44Z |
| #243 | 美咲の構想・思想継承を既存の総覧と開発台帳につなぐ | open | `3d9cc8f2da85418767053ecabaf33eb1c01171e1` | 2026-12-08T01:59:07Z |
| #245 | 着手前照合と構想・思想継承を統合 | merged | `f0ea49c76ba74873046ef4d15671740b465856df` | 2026-12-08T01:44:14Z |
| #247 | 返信保存の403を修正｜登録済みアカウントの行ロックを限定 | merged | `5672d5ddb92bbe5fac693b9924288e7799631773` | 2026-12-04T01:29:23Z |
| #249 | iPhoneで返信表示時にチャット末尾への追従が切れる問題を修正 | merged | `7a18a8ded97a58f6e56a92c4dfe87ee629cd3d0c` | 2026-12-04T03:37:33Z |
| #251 | 美咲エンジン仕様精査 A分類の文書修正（全6件） | merged | `0e8863aa493b29ea0f21fc03ab50cacee1fe0584` | 2026-12-04T10:12:21Z |
| #254 | Gemini過負荷時にチャット返信を再試行し別モデルへ切り替える | merged | `12aa676553a8d80bb6477dd95dc0af2181670e49` | 2026-12-07T13:40:29Z |
| #256 | Geminiモデル切替を外して同一モデルのリトライを維持 | merged | `a7f550167ce4eecfecc87204d9078c7a3b6c1592` | 2026-12-07T13:51:39Z |
| #259 | 既存の棚卸しと履歴検索に構想・研究・中断案件を統合 | merged | `416e782d342378c006010de6b295da9fdc69b775` | 2026-12-10T01:38:37Z |
| #260 | #252 人格版のセッション固定とフォールバック記録 | merged | `5ed02242b4053773aa1fa93840273d86141328c1` | 2026-12-09T11:56:29Z |
| #262 | 通常返信のGemini障害に備えるGroq予備経路と再送 | merged | `90520aed579b29773372fc310d73518818e71f00` | 2026-12-10T17:25:20Z |
| #263 | 所有者向けにGroq合成試験の実行画面を追加 | merged | `994a71d3a712690a342a6e6e67ad1fa22967ab65` | 2026-12-10T17:38:00Z |
| #264 | Groq合成試験の失敗原因を所有者画面で区別する | merged | `d68f5e67ad8501c96749f5af5a615a57b6a2265e` | 2026-12-10T17:45:20Z |
| #265 | 通常返信のプロンプト形式でGroqの合成会話を比較する | merged | `9ecf12f0842db139ef43ee98d49f51f7a810a79a` | 2026-12-10T18:17:25Z |
| #266 | Groqの試験に履歴60通・記憶30件の合成入力を追加 | merged | `4ab1339fddc1089825b36e823fb5cbbe1009214e` | 2026-12-10T18:37:01Z |
| #267 | Groq合成試験で古い会話の完全一致重複を除いて比較する | merged | `35701be827dbabae90556171417268cc0e03d751` | 2026-12-10T18:52:26Z |
| #268 | Groq合成試験に反復なしの長い履歴を追加する | merged | `2a48ef90aca73f135d0c2c4e9cedd49b3c859e2d` | 2026-12-10T19:00:34Z |
| #269 | Groq合成試験で関連する古い履歴を優先して比較する | merged | `9fbda61089da2ed88c3ac664e73638ec0f1b309c` | 2026-12-11T08:02:00Z |
| #270 | Groq所有者試験のHTTP400を分類しJSON出力を厳密化する | merged | `382b543bbdf4357aaf02d5823c7f1ca718a1d73a` | 2026-12-11T08:09:19Z |
| #271 | Gemini: 標準版と関連履歴優先版の合成品質比較 | open | `851988173746e311e47a2283783feda12d93aa8b` | 2026-12-11T08:25:15Z |
| #273 | Gemini 503: 所有者専用の3条件比較診断 | merged | `c2a9883007a02b3a0d2c9b6d0fd3a00c3e2ce6e2` | 2026-12-11T09:15:26Z |
| #274 | Gemini 503: 定期起動再登録と手動無通信診断 | merged | `9de2437d554f2c5498e6f9a26d2559135af6a350` | 2026-12-11T17:07:58Z |
| #275 | Gemini 503診断を外部Cron起動へ切替 | merged | `d3685cd477ff8b60b63fd7f24c2af6828a562efc` | 2026-12-12T01:29:41Z |
| #277 | 声テストの一括比較：合成試験計画と再開境界 (#261) | merged | `7db854291f5747ae4963d5986ada55cb15d06b0a` | 2026-12-12T07:46:24Z |
| #278 | 声テストの予算判定を入力単位・モデル別に修正 (#261) | merged | `b133c17cda48c363759402639613a9c3dbcf8825` | 2026-12-12T07:57:59Z |
| #279 | #261 声テストの廃止候補停止・GLM失敗分類と承認期限表示 | merged | `19fcc3bc23a81fa02c2aa33e67cc7f431ab16d15` | 2026-12-13T23:15:07Z |
| #280 | #272 Gemini 503本番形状再現テストのinternal route | merged | `8b70a25624eb2eb217ac7457c47adc1f4bf24aee` | 2026-12-14T02:55:39Z |
| #281 | #261 GLM再試験のinternal routeと手動dispatchを追加 | merged | `8b195b2f3b10fa25723a9ce76a3010ceb51d007b` | 2026-12-14T03:01:40Z |
| #283 | #282 匿名チャット500：既存匿名認可ガードを復元 | merged | `c5828dea2ece3c8b7ee6a48891b0b86a3137c348` | 2026-12-22T04:47:07Z |
| #286 | #284 メール保存と関連RPCの既存認可ガード復元 | merged | `824dcb39402a27b7757bdf1bcdc0747725f6016f` | 2026-12-22T09:05:58Z |
| #287 | #285 匿名返信保存のrevision競合を分離しCASを維持 | merged | `912a179d8b3b4b34b981c88d717fc202a181f08a` | 2026-12-22T09:12:38Z |
| #289 | 【常設・マージ禁止】美咲 仮想ユーザー異常 Muse ⇄ ChatGPT 郵便受け | open | `29dc9843353dacf970519161ba42fd50414a128c` | 2026-12-23T16:13:17Z |
| #292 | #291 A9: 未着の保存済み返信を追加消費なく回収する | merged | `ff39d9d88e64b590849db5dcd98633ba1fbc7a66` | 2026-12-23T16:16:59Z |
<!-- INVENTORY_FACTS_END -->


### 2026-12-03 #231 / Draft PR #230 — afterTuning試験シーム分離
- 既存照合 run 46793050290（REVIEW_RECORDED / confirmed、独立SHA一致済み）を再利用。旧HEAD 9fc81dea の必要CI成功済み。
- prepare/runtimeからafterTuningを除去し、確定済み調律結果の実行境界とテスト専用one-passへ分離。既存5ケース保持、応答時の復元・呼出回数の回帰1件追加。
- 保存コミット: 9e3cb7dfb02b163fae1c6f72d150fd5580b28e68 / ed94b3462e4ed0fea06309040c7b75c75c7ac4d3 / a7c3f8d0bdae8953d025681932a0597351c86c8f / beca7f549af459c7f64fe7529e7bea150848fb16。新HEADのCIは未確認。次は最新HEADの必要CI確認後、版互換性試験。
- main・本番・DB・権限・実Gemini・実会話接続なし。

### 2026-12-03 #231 — 版互換性試験
- afterTuning分離HEAD e0d06c68 の統合回帰・棚卸し・昇格判定成功。PR再利用判断7件追加後、再照合 run 47060562278 成功。
- 既存6ケースを保持し、調律版変更時の契約不変、固定版の不変性と反復復元、無効版・別キャラ拒否の3ケース追加。固定vendor変更なし。
- テスト保存 53f02058b116706ae7d96cb5c123db76534d9f7b。最新HEAD CI未確認。次はCI成功後、正式返答検査独立化。実接続・main・本番・DB・権限変更なし。

### 2026-12-03 #231 — 正式返答検査独立化
- 版互換性HEAD 39f034a1 のCI4件成功（47060723635 / 47060722933 / 47060722902 / 47060722935）。
- 合成返答検査を純粋関数へ抽出、既存拒否条件と優先順位を維持。直接試験1件追加、既存9件保持。実モデルの意味判定保証ではない。
- 保存 84ecc1255c72c3d7b42ca5f6977e219bde0fdbe8 / 5c757ebe86a36484728bf3c46ddbfefce38da026 / ef866e28a07ec1e0dd2d07d697bc00073b95e3fa。最新CI待ち。次は認可境界整備。main・本番・DB・権限・実接続変更なし。

### 2026-12-03 #231 — 認可境界の隔離試験
- 旧HEAD 3601269 のCI4件成功。合成認可契約（所有者・キャラ・調律版・期限）と準備原本の同一性・改変検査を追加。既存10件保持、直接試験2件追加。
- 認可入力は現時点で任意、既存隔離経路互換のため。必須化・信頼済み認証主体との接続は未完了。実認証・実会話・main・本番・DB・権限変更なし。
- 保存 b4a608a967bb14006484da218c3e4c7fc7508789 / bd6e2895210d80bc3f59c3a19ed64947e39a32c8 / 27f31052cc00475aef1e1822e971433036dbd04f / 39dbb9076ed398025a0a88b5f7cf061dd8c9b882。最新CI待ち。

### 2026-12-03 #231 — 隔離認可必須化
- 旧HEAD b2c81f1 のCI4件成功（47061506070 / 47061506198 / 47061506060 / 47061506100）。両実行入口で明示的合成認可を必須化し、沈黙時も省略拒否。既存試験シームは復元前の合成認可を固定。13ケース目追加。
- 保存 827afec42b0267ff80087ce008e0d0ebb6cb75c1 / cd8f5cd524e7871ae1fafb28d2a4b6e75055f6b9 / 11bf630da31236ce1e13c435cf29e35a0a8b9d84。最新CI待ち。合成grantは呼出元提供であり実認証・信頼済み時刻・承認版の本番保証ではない。Muse独立レビュー未実施。main・本番・DB・権限変更なし。


## Issue #237 / Draft PR #238 — 第四段階 4-1（2026-12-03）

- 着手前照合: REVIEW_RECORDED / confirmed / success、独立SHA-256一致。https://github.com/miyazaki1016/misaki/actions/runs/47110579067
- PR #219・#230の隔離境界を再利用。4-1アダプタと単体テストを追加し保存後一致確認済み。TTL暫定60秒。実経路未接続。
- 検証用2ファイル削除済み。Draft PR: https://github.com/miyazaki1016/misaki/pull/238
- 観測対象HEAD: `72660cd4140f148a40a8c50df93aabd62bfd5b28`。CI観測: [{"name":"classify","status":"in_progress","conclusion":null},{"name":"preflight","status":"in_progress","conclusion":null},{"name":"regression","status":"queued","conclusion":null},{"name":"test","status":"in_progress","conclusion":null}]。Actions: [{"name":"Canonical relationship integration tests","status":"in_progress","conclusion":null,"url":"https://github.com/miyazaki1016/misaki/actions/runs/47127800045"},{"name":"PR promotion classification (review only)","status":"in_progress","conclusion":null,"url":"https://github.com/miyazaki1016/misaki/actions/runs/47127800008"}]。
- 台帳更新後のHEADは別途CI確認が必要。未実行・実行中・失敗は合格扱いしない。
- 残件: 最新HEADのCI、PR追加候補照合、Museレビュー、4-2・4-3。mainマージ、本番有効化、実Gemini、DB・権限変更は別承認。

### 2026-12-09 全エンジン完成の再開地点

- 親目的は [#102](https://github.com/miyazaki1016/misaki/issues/102)。人格 → 記憶 → 想い出 → 関係性 → 感情 → 生活情報 → 体内時計 → 自律行動 → 検証の順で、本番稼働と所有者の実機評価まで一つずつ進める。
- [#250](https://github.com/miyazaki1016/misaki/issues/250) の A分類6件は [#251](https://github.com/miyazaki1016/misaki/pull/251) までに main に反映済み。[Muse独立検証 PASS](https://github.com/miyazaki1016/misaki/issues/239#issuecomment-7408470452) を再利用する。
- 人格の [#252](https://github.com/miyazaki1016/misaki/issues/252) は [#237](https://github.com/miyazaki1016/misaki/issues/237) の4-3がmainに入ってから着手。今回の [Draft PR #238](https://github.com/miyazaki1016/misaki/pull/238) では4-2の準備済みターン一回消費と4-3の既定無効の影実行接続点を追加した。影実行は合成材料、隔離識別子、スタブ生成を使い、応答確定後に結果コードだけを記録する。ローカルの対象テスト20件成功。
- 次は最新PR HEADの必要CIとMuseの独立検証。同じHEADの検証完了後、main反映の承認を確認する。本番での影実行有効化、実Gemini、DB・権限・外部設定の変更は別承認。人格の本番DB適用は所有者レーン。

## 人格エンジンの版固定とフォールバック記録（2026-12-09）

- [#252](https://github.com/miyazaki1016/misaki/issues/252) ／ `feat/252-persona-session-pin`。3ブロック [#238](https://github.com/miyazaki1016/misaki/pull/238) を `eb1db96` でmain統合し、[着手前再照合](https://github.com/miyazaki1016/misaki/actions/runs/48293709623) がREVIEW_RECORDED・公開確定・本文SHA-256一致。
- 通常チャットで最終のやり取りから3時間の人格版を固定。登録は会話状態、匿名は既存の認証付き暗号化一時状態を使用。通常返答の実Gemini試行に人格の取得元と版を記録する。既存の人格本文とユーザー別進化は別工程。
- 次はDraftの最新HEADのCIとMuseの独立検証。本番DB適用は所有者レーン。適用後のDB実測と所有者の実機評価を経て人格の受入を判定する。


### 2026-12-12 #261 — 所有者限定声テストの一括比較
- #276 は所有者訂正で取消。503診断 #272 はGeminiのみ。声テストのCloudflare GLM/Qwen追加は #261 に統合。
- 最新依頼の着手前照合 run 48939164796：REVIEW_RECORDED / confirmed / success、独立SHA-256一致。main b76165ac72b4bbbbbf7d2646eb042594cbe47f95。
- 既存の声テストはGroq A/B専用の単発実行。合成フィクスチャと認可境界を再利用する。一括プラン初回60件、正式3反復180件を安定IDで定義。ローカル単体2件成功、保存 c0f192a44a7312c1705a17a0f9170846f6b8de52。
- 残件：Gemini/Cloudflareのアダプタと形式互換性、厳格なprovider別予算/停止・永続実行状態、管理者UI、盲検集計、必要CI、認証情報と実測。現段階は計画コードのみ、実API未実行、main/本番/DB/秘密/課金変更なし。
- 次の一手：既存routeの合成入力・人格版・出力検査を共通化し、providerアダプタを模擬試験で検証。実API開始は別途条件確認。


### #261 / Draft #277 — Muse追加条件の試験境界
- 再照合 48939534458：REVIEW_RECORDED・confirmed・success・独立SHA一致。5モデルの単発試験アダプタ、関係性Evidenceの既存プロンプト/パーサ再利用、盲検カードと即不合格判定、返信/解析別の一回消費契約を追加。模擬通信と関係性回帰を含むローカル74件成功。
- 実行制御は永続ストアの原子的claimを要求する契約まで。実ストア、予算/間隔/429停止の永続化、管理者UI、盲検採点確定・開示、実モデルの形式互換と関係性の意味評価は未完成。API呼出し・main/本番/DB/課金/秘密変更なし。Cloudflareモデル可否は未実測。
- 次：既存合成ルートの入力共通化、永続ストアとUIを安全に接続。最新HEADのCIと追加候補照合を確認して進む。

- 合成6場面、関連語、返答スキーマを既存単発ルートから共通ファイルへ移動（内容維持）、回帰1件追加。ローカル75件成功。保存4f4a1e28ec69664dab1e464c27052d01fa14e319。最新CIは台帳更新後のHEAD対象で確認する。残件は共通入力生成、原子的永続ストア・予算、UI、実測。実DB適用は所有者承認前に行わない。


### #261 / #277 — 共通入力・永続CAS
- 既存単発ルートと一括試験の入力生成を共通化、標準/関連履歴版で訂正素材保持を確認。永続CAS契約実装（同時20要求→1受付、提供元単位の呼出予算と60秒以上間隔、429/403停止、不確定停止、返信と解析の別消費）とSupabaseアダプタを模擬検証。ローカル79件成功。保存67c6072be14620db1a698744f4f5b8bbc08602f3。
- SQLは docs/sql/voice-comparison-state.proposed.sql の提案のみ（CLI/psqlなし、実DB未適用）。service_role限定、RLS有効、初期行なし。SQL実行試験・正式migration生成・DB適用は未実施。本番/秘密/課金/main変更なし、実モデル呼出しなし。
- 残件：モデル毎のトークン/neurons予算の確定、安全な実行ルートと管理者一括UI、採点確定・開示、SQLローカル試験・承認・実測。回数制御だけで無料枠保証とはしない。最新HEAD CI確認後に進む。


### #261 / #277 — 予算・実行ルート・Muse評価
- 再照合 48943243940（REVIEW_RECORDED/confirmed/success、独立SHA一致）。所有者採点からMuse盲検採点へ変更。承認済みrun/人格SHA/期限/提供元予算に拘束、入力UTF-8＋余裕量の保守的推定が予算超過なら実API未送信、実測使用量欠測/超過なら停止。推定は正確なtokenizerやアカウント無料枠保証ではない。Cloudflare neuronsは公開モデル料金の上側係数で予約。
- 所有者認証・既定無効の一括POST、既存単発画面からの導線、画面開放中の順次実行・停止/再開、Muse向け盲検JSON・全表示回答採点の取込・原子的確定後モデル別測定開示を追加。ローカル84件成功（API模擬・静的ルート境界含む）。保存3a529c697ed36b7073c2e20052e7a72b3b94accf。
- 残件：実SQL検証（CLI/psql未確認）、Next本番ビルド/実画面検証、アカウント固有の利用可能枠と実tokenizer上限確認、DB/秘密設定/有効化/実API別承認。設定なしでは実行不可。画面閉鎖後のバックグラウンド自動再開は未対応。main・本番・DB・秘密・課金・実API変更なし。

- HEAD 6495d1f3ff51a30ca1bda98cd7dd499a3a7d7707 の必要CI4件成功（48944037604/48944036170/48944036202/48944036169）、canonicalでnpm test・tsc・Next build成功。SQL提案のnull revision拒否とサービスロール限定/古いCAS拒否をPGlite隔離テストに追加（831e143833182bc26748689e55097e0ea9727d91、ローカル構文確認のみ、最新CI待ち）。実SQL適用・実API・本番は未確認。採用判断はMuse評価と実測後。

### #261 — 初回実測前の予算判定修正
- #277 main db3304e、本番READY、専用DBテーブル作成済み・RLS有効・行0。実API開始なし。人格chat7モジュール合計9,690 bytes。UTF-8保守見積だけではGroq 8,000 TPMを超過。現行入力単位のモデル別検証済み上界を承認設定に厳格に紐付ける（候補ID+入力SHA256、証拠必須、変更時はバイト見積へ戻る）。Cloudflare GLM/Qwenの公開最大入力/出力係数5500/36400、出力上限1200で分離予約。入力超過はその試験のみ欠測、429/403/使用量不明・超過では提供元停止。ローカル85件成功、cf2ca7aadb7a017b6345487748fb31f6c884beb4。
- 実モデル別tokenizer/テンプレートの上界とアカウント残量は依然未取得。環境にtiktoken/tokenizers/transformersなし、公開モデルのtokenizerが実提供元と一致することも未確認。承認済み実測・証拠なしで上限を緩和しない。実DB/本番/課金/秘密/実API変更なし。公式 https://console.groq.com/docs/rate-limits 、https://developers.cloudflare.com/workers-ai/platform/pricing/ 。最新CI確認後、必要な実測条件を提示。

### 2026-12-14 #261 — 一括声テスト失敗の切り分け・再発防止
- 着手前照合 run [49171806908](https://github.com/miyazaki1016/misaki/actions/runs/49171806908) REVIEW_RECORDED / confirmed / success。#278 統合済みmain 678ac6c138c1afff3a940098f5725ac1b42111c9 の既存合成入力・CAS・予算・盲検を再利用。
- 専用DB初回 run voice-20261212-initial rev35：17返信全失敗、解析0。Cloudflare Qwen 8件HTTP410（公式廃止2026-11-20）、GLM 8件約10秒/status null・1件200/入力4976/出力1200/合計6176/7568msだが有効返信なし。承認期限12/13 17:29 JST切れ。GLMの詳細原因は既存ログでは断定不能。
- 旧Qwen候補IDと過去結果を保持し選択/claim/送信の3層で再送除外。GLM送信タイムアウト20秒（route上限25秒、出力上限1200と予算据置）、HTTP/timeout/length/reasoning-only/JSON失敗を区別、GLM timeout・HTTP410は提供元停止。承認切れ表示と開始無効化。ローカル声テスト24件成功、実APIなし。Cloudflare新Qwenは同一IDへ混ぜず別run・別予算で検討。公式 https://developers.cloudflare.com/workers-ai/models/qwen3-30b-a3b-fp8/ 。
- 次：Draft最新HEADのCI・Museレビュー→所有者マージ承認→新承認・予算/候補確定、失敗17件は保持したまま安全な試験計画へ。本番・DB・秘密・課金・通常会話/記憶変更なし。診断 #272 は別案件。実測完了ではない。
- Draft #279 初回HEAD a62d70d42259977fbbd9d81b3fe56af18d26d2e9：canonical 49172255327 の513件成功、tscでテストのspread引数型TS2556、build未実行。preflight 49172255334 は追加候補#278/#241を要求、原本確認とPR本文判断追加済み。テスト引数を明示型推論可能な形へ修正し、最新HEAD再検証待ち。

## 2026-12-22｜#282 匿名初回返信のHTTP 500（P0、修正案レビュー予定）
- 目的・範囲：[Issue #282](https://github.com/miyazaki1016/misaki/issues/282)。本番DB・main・デプロイ・実証アカウント変更は禁止、巡回停止維持。
- 着手前照合：[50968015335](https://github.com/miyazaki1016/misaki/actions/runs/50968015335) NO_STRONG_MATCH／confirmed／success、Issue本文SHA-256独立一致。既存匿名の期限・復旧・登録経路を保持する（#131、#100等）。
- 本番 READY と main は 6aa0ec2a0d7b3556616392ba830e1f9c30155cc2。Vercel Hobbyのログ保存期限により該当時刻取得不可。Supabaseのpostgresログでは 02:24:08.598 UTC・02:26:55.327 UTC に permission denied for table users。service_role は auth.users のSELECT/UPDATEともfalse、両RPCおよび既存guardのEXECUTEはtrue。
- 原因：本番の complete_misaki_temporary_turn は既存サービス専用guardを使用しているが、20261006200002_forget_control_v1.sql の write_misaki_temporary_root 再定義が直接auth.usersをFOR UPDATEする旧処理へ戻していた。現在の本番writerも一致。既存guard migration 20260928032921 は本番に導入済み。直接権限追加や公開関数の昇格はしない。
- 修正：branch fix/282-anonymous-temporary-root-auth-guard。writerの認可行のみ既存guard呼び出しへ。guard未導入環境では明示的に停止する。SQL以外の本番経路は変更しない。ローカル隔離PGlite試験1件PASS（実際のservice_roleで修正前に権限エラー、修正後に初回receipt／未返金／再送同一、CAS、登録済み拒否、失効rootの再生成拒否、forget payload検証、権限非拡大）。実本番検証ではない。
- 次：Draft PRの最新HEADとCI・preflightを照合し、レビュー。DB適用は既存guardとwriter定義を再確認した上で別承認、承認後に新規匿名で1通・通常テストアカウントで回帰確認・同一request記録照合。復旧確定まで未完了。

## 2026-12-22｜#284 匿名メール保存500・全public RPCの認可棚卸し（Draft準備）
- [Issue #284](https://github.com/miyazaki1016/misaki/issues/284)、[照合 50988919008](https://github.com/miyazaki1016/misaki/actions/runs/50988919008) REVIEW_RECORDED/confirmed/success、本文指紋一致。#283/#1/#32の認可・同一ID・関係継続契約を再利用。
- 本番の5件の権限エラー（05:55:06.094/05:55:13.996/05:57:11.955/05:57:20.031/05:57:34.375 UTC）とVercel EMAIL CHECKPOINT ERROR 5件が0.2秒以内で一致。save_misaki_temporary_stateのwrapperは正常、委譲先unstampedが直接auth.usersをロックしていた。
- 公開関数の定義・実行権限を全件検索：直接auth.users参照は8関数。うちsecurity invokerかつservice_role専用の4関数（save_misaki_temporary_state_unstamped、edit_misaki_conversation_state、purge_expired_misaki_anonymous_root、finish_misaki_body_clock_delivery）を特定。残る4関数（apply_relationship_emotion_action_v2、get_relationship_time_context、record_relationship_chat_turn、save_anonymous_conversation_state）は既存definerかつservice_role専用なので本権限障害と区別し変更しない。認可補助関数3件も既存definer・service_role専用として維持。#283 writerは既存guard経由確認済み。これ以外の障害全般を否定する監査ではない。
- 修正案：本番原本の4定義で認可だけ既存匿名・永続guardへ変更。cleanupは不存在/永続のfalse、Body Clockは匿名/永続を既存guardで分類して不存在エラーを維持、他のエラーは再throw。公開関数はinvoker、権限拡大なし。定時処理や通知の有効化なし。#285は別再現条件のため本案件の修正に混ぜない。
- 開発用隔離PGlite試験PASS：4関数の修正前permission denied、修正後メールチェックポイント（未会話/会話後）、後続root refresh、同一ID正式化と新鮮な履歴/記憶/関係性保持、登録済み編集、失効purgeの既存境界、混合Body Clock保存と匿名期限非延長、認可失敗/権限非拡大。実メール・本番実測ではない。
- 次：Draft PR最新HEADのCIと照合、Museレビュー。mainマージ、本番DB適用、実メール、本番生成、実証アカウント変更なし。本番DB適用は別途所有者承認。
