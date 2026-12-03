# 美咲：過去作業・検証の履歴索引

**新規着手時は担当AIが依頼文で[自動照合](WORK_HISTORY_PREFLIGHT.md)を実行すること。** 過去のコード・数値・未解決事項を確認し、再利用判断を記録してから進める。手動検索だけで済ませない。

## 日本語開発履歴（コード・検証根拠付き）

[📚 両プロジェクトをスマートフォンで検索](https://miyazaki1016.github.io/misaki/history.html) ／ [全案件・根拠資料](https://github.com/miyazaki1016/misaki/blob/development-history/docs/work-history/README.md) ／ [更新・着手前検索・確度・制約](WORK_HISTORY_OPERATIONS.md)

本文抜粋の既存索引を残し、実コード・差分・テスト・Actions・関連資料を案件単位に整理する履歴を追加しました。重要結論と過去版は保存し、本番反映とは分けて扱います。

> 2026-11-09。「ブランチがある」だけでなく、「そのブランチで何を試したか」を探すための入口。**本番の完了状況の正本ではない**。

## 全PRと作業ブランチの内容を探す

[美咲 Development inventory（GitHub Actions）](https://github.com/miyazaki1016/misaki/actions/workflows/development-inventory.yml) → 最新の成功した**スケジュール／手動／main push**の実行 → Artifacts `development-inventory` → **`work-history.md`**。

`work-history.md` には、全PR（open/closed/merged）のタイトル、PR本文冒頭の説明、当時の作業ブランチ、PRリンク、および全現存ブランチとPR関連履歴を記録する。ブラウザーのページ内検索でキーワードを探せる。従来の棚卸しで蓄積した `report.json` を読み取るので、別のAPI権限・スケジュールは追加しない。**mainへの統合後の次回棚卸しから生成**され、成果物は従来どおり30日保存。

**注意：** PRの説明の抜粋は作者の申告であり、実験結果の保証や本番反映の認定ではない。結論は原本のPR・コード差分・CIログと照合する。PRがないブランチの作業内容は自動で推定しない。

## 分野別の過去作業の入口

| 分野 | 詳細を探す場所 | 意味 |
| --- | --- | --- |
| 美咲全体の実装・構想 | [実装総覧](IMPLEMENTATION_OVERVIEW.md) | 長期の機能全体像 |
| 開発中案件・担当・次の一手 | [開発台帳](DEVELOPMENT_LEDGER.md) | 今の判断・引継ぎの正本 |
| 記憶・自律性 | [記憶・自律性の総覧](MEMORY_AUTONOMY_PUBLIC_OVERVIEW_20261030.md) | 過去の設計と既存実装の照合 |
| ラウンジ・演出 | [ラウンジ開発記録](LOUNGE_VIDEO_INTEGRATION_LEDGER_20261029.md) | 既存演出の履歴 |
| 関係性エンジン | [引継ぎ資料](RELATIONSHIP_ENGINE_V1_WORK_HANDOFF.md) | 設計・作業の起点 |
| 会話表示と履歴 | [PR #151](https://github.com/miyazaki1016/misaki/pull/151) | 過去の表示改善・計測。現状はPRから再確認 |
| 記憶バックアップ／安全な復元 | [Issue #159](https://github.com/miyazaki1016/misaki/issues/159) | 要求と未解決事項。実装済みとは限らない |
| 全ブランチの内容・差分 | [棚卸し](https://github.com/miyazaki1016/misaki/actions/workflows/development-inventory.yml) | ブランチとPRを照合 |
| 詳細な旧監査 | [旧開発資産台帳](https://github.com/miyazaki1016/misaki/blob/docs/development-registry-audit-20261020/docs/DEVELOPMENT_REGISTRY.md) | 未統合ブランチの原本。ブランチごと取り込まない |

## 他プロジェクトとの共通運用

- [アメふる／サキくるの履歴索引](https://github.com/miyazaki1016/emergencyalert/blob/main/docs/WORK_HISTORY_INDEX.md)
- [美咲 × アメふる 開発管理総覧](DEVELOPMENT_MANAGEMENT_OVERVIEW.md)
- 両プロジェクトとも履歴索引は**過去の検索**、開発台帳は**現時点の意思決定**、既存のPR・Actions・本番記録は**事実の確認**として使う。

## 引継ぎの際の約束

1. 新規着手前に `work-history.md` と本索引を検索し、同種の実装・検証がないか調べる。
2. 該当するPR・研究ブランチ・CI・関連資料を確認してから、既存成果を流用する。
3. **mainにある／ブランチにある／本番にある／実機で動いた**を別々に扱う。
4. 新しい重要な検証結果は、単なるPRタイトルだけでなく、ここに**数値・前提・結論・一次証拠リンク**を追記して再発見できるようにする。

## 構想の根拠を探す

[構想・思想の継承](IMPLEMENTATION_OVERVIEW.md#構想思想の継承)の対応表から、旧総覧の固定行と各領域の判断記録に戻れる。関連する調査・検証は、ラウンジと発話場面 [#140](https://github.com/miyazaki1016/misaki/pull/140)、会話の隔離試験 [#230](https://github.com/miyazaki1016/misaki/pull/230)、記憶の監査・忘却・匿名期限 [#101](https://github.com/miyazaki1016/misaki/pull/101)・[#66](https://github.com/miyazaki1016/misaki/pull/66)・[#193](https://github.com/miyazaki1016/misaki/pull/193)、関係性の設計・比較・関係時間 [#84](https://github.com/miyazaki1016/misaki/pull/84)・[#85](https://github.com/miyazaki1016/misaki/pull/85)・[#31](https://github.com/miyazaki1016/misaki/pull/31)を入口とする。

既存棚卸しはPR名・説明・変更ファイル・テスト・証拠リンクから案件を探せる。再開候補は実行対象の台帳にある `work-resume:v1` から生成し、mainの日次結果がDraftブランチ上のチェックポイントまで読んだとは扱わない。構想本文の個々の決定・提案・保留を分類し、実装との整合差まで検出する処理は未確認。必要になれば抽出対象・確認方法を別案件で検討する。 [既存棚卸しのトリガーと実行範囲](https://github.com/miyazaki1016/misaki/blob/17111257b877ad99517819f6083c041cf2a28880/.github/workflows/development-inventory.yml) · [既存の履歴収集](https://github.com/miyazaki1016/misaki/blob/17111257b877ad99517819f6083c041cf2a28880/scripts/development_history_evidence.py) · [台帳の再開候補生成](https://github.com/miyazaki1016/misaki/blob/17111257b877ad99517819f6083c041cf2a28880/scripts/development_resume.py)
