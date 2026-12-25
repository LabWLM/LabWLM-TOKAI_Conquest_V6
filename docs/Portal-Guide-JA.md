# TOKAI Conquest V6：Portalエディター・開発者向けガイド
[トップページ](../README-JP.md) | [English guide](Portal-Guide-EN.md)
## TOKAI Conquest とは

**Battlefield 6 Portal のカスタム・コンクエスト**です。通常のコンクエストを基に、拠点の占領だけでなく長時間維持することにも価値を持たせ、分隊で攻守を連携して勝利を目指せるゲームモードを開発しています。

このリポジトリでは、公開済みゲームルールのソースと、TOKAI用に調整したマップ配置データを配布しています。既存のTOKAIに参加することも、対応するファイルを利用して自分のPortalエクスペリエンスを作ることもできます。

| 現在の公開物 | バージョン |
| --- | --- |
| **自分のPortalへの導入用一式** | [9マップ導入パック（注意事項あり）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete) · [⬇ ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220-9maps-complete/TOKAI-Conquest-ver261220-9maps-Complete-Pack.zip) |
| 旧正式ルールファイル（12月22日公開） | [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) · [⬇ ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) |
| 最新マップパック | [MAP PACK v1.2.0（9マップ）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0) · [⬇ ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) |
| ゲーム内検索コード | **`19xfn`**（TOKAI_Server_JPN CustomConquest ver261220） |

**9マップ導入パックには、対応するルール・マップ・サーバー設定案内をまとめました。** 改変用の独立MAP PACKも維持しています。現在は9マップで運用しており、2026年12月25日（日本時間）の通常オンラインホストで、ハーゲンタール基地をプレイできたことをLabWLM本人が確認しています。以下の既知課題は引き続き残っています。

## 何ができるか

不具合だけを確認する場合は、[現在の課題](Known-Issues-JA.md)をご覧ください。

公開ソース ver261220 の主な仕様です。**コードに実装された仕様と、実際に確認できた動作は区別しています。** 右欄は2026年12月25日の通常オンラインホストの報告・ログを中心とする確認状況です。

| 機能 | 実装された仕様 | 動作確認・残存課題 |
| --- | --- | --- |
| コンクエスト・チケット | 両軍1,500チケット、試合時間45分。死亡と拠点の保持状況に応じた減算 | 基本のプレイは確認済み。ただしオペレーション・メトロのチケット減算が遅いとの報告あり。マップ識別失敗時に減算が抑制される条件を模擬再現したが、実戦原因は未確定 |
| 拠点の価値 | 保持時間で価値が上がり180秒で最大2。両軍差をチケット減算に反映するゲージ・数値表示 | 仕様を記載。全マップの減算・表示の正常性を保証しない |
| 占領・中立化 | 占領18秒、中立化24秒を基準に設定 | 仕様値。各マップの時間の正常性は個別に未判定 |
| 標準BOT | Portalの標準BOTによる穴埋め。公開ソースでは独自Custom AIを無効化 | 公開版の設定。補充や人数維持の全条件の動作を保証しない |
| 開幕シャッフル・途中参加 | 出撃禁止中の15秒間に参加者を収集し、シャッフルと途中参加者の人数調整を試みる | **開幕シャッフル未達**。満員条件のログで移動要求16件すべてが拒否。途中参加時も振り分けが初出撃に間に合わない場合がある |
| 手動チーム移動 | 自軍チケットが相手より多い場合に移動を申請する設計 | **不成立の報告あり**。当該ホストのログに手動操作の入口の記録がなく、原因未確定 |
| 分隊ポイント | 分隊の行動に応じたポイント管理・HUD表示、支援要請への利用 | 実装仕様。今回のホストで全加点・消費の正常性を確認したとは扱わない |
| 弾薬・試合UI | 対応マップの弾薬補給所（60秒の再使用間隔）、チケット・時計・スコアボード | 実装仕様。すべての補給・表示の動作は個別に未判定 |
| 勝敗判定・終了画面 | 試合終了時に勝敗を判定し、終了画面を表示する設計 | **不具合報告・模擬再現あり**。実戦原因は未確定。独自終了HUDの修正はローカル候補のみ |

分隊長支援の仕様と動作確認：

| 支援 | 消費ポイント（仕様） | 発動まで（仕様） | 動作確認・残存課題 |
| --- | ---: | ---: | --- |
| 煙幕 | 1,500 pt | 8秒 | 仕様を記載。今回のホストで全条件の動作確認なし |
| 砲撃 | 5,000 pt | 初弾まで12秒 | **ダメージ未達**。12月25日のログでは6要請・48着弾FXに対してダメージ付与呼出0件。修正はローカル候補のみ |

砲撃は味方にも被害を与える設計ですが、現行の不具合が解消したわけではありません。退避警告には従ってください。

> 正式公開ソースはSDK 2.1.3.0のstrict型検査済みです。砲撃・独自終了HUDの修正候補は公開版に未反映で、修正後の実機検証も未実施です。型検査・模擬試験の結果は実機での動作保証ではありません。開発中のCustom AI・試験機能も正式版の動作保証に含めないものとします。

## 目的に応じて必要なファイルを選ぶ

| 目的 | ダウンロード・参照先 | 用途・収録内容 |
| --- | --- | --- |
| 既存のTOKAIで遊びたい | ゲーム内Portalで `19xfn` を検索 | ファイルの取得・導入は不要 |
| 自分のPortalでTOKAIのゲームルールを使いたい | [⬇ 9マップ導入パック ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220-9maps-complete/TOKAI-Conquest-ver261220-9maps-Complete-Pack.zip) | 同じ保存版のルールファイル、9マップ、設定案内、Godot編集用TSCN。既知の課題あり |
| 対応ソースと最新MAPを併用したい | [⬇ MAP PACK v1.2.0（9マップ） ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) | 9面の `.spatial.json` と対応するGodot編集用 `.tscn`、名称対応表・チェックサム・配置図。TOKAIルールファイル・SDK本体・サーバー設定は含まない |
| 旧7マップ版のコードとGodot編集用データが必要 | [旧安定版 v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) | 当時のTS・Strings・7面のSpatial JSON / TSCNのセット。現行版とは別 |
| ソースを編集・比較・開発したい | [最新正式版](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | TS、Strings、マップ資料、分割開発用ソース。開発版は検証中 |

**[9マップ導入パックの注意事項](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete) · [9マップパックのリリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0) · [日本語マップ名・内部ID・配置ファイル一覧](../maps/README.md)**

通常の導入には、GitHub Releases の **Assets にある配布用ZIP** を使用してください。GitHubが自動生成する Source code (zip / tar.gz) やブランチZIPは開発者向けのリポジトリアーカイブで、導入用一式ではありません。

## 導入・使い方

### 1. 既存のTOKAIに参加する

Battlefield 6 を起動し、Portalでエクスペリエンスコード `19xfn` を検索してください。ソースやマップをPCに入れる必要はありません。

### 2. 自分のPortalエクスペリエンスへ導入する

1. [9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220-9maps-complete/TOKAI-Conquest-ver261220-9maps-Complete-Pack.zip)をダウンロードして展開します。ルールファイル・マップ・サーバー設定の導入案内が揃っています。
2. [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences) で自分のカスタムエクスペリエンスを作成または複製します。`MAP/README.md` の登録順に従い、9面の対応する各 `.spatial.json` をアップロードします。
3. ルールエディターの Script Manager（スクリプトマネージャー）で `RULES/script.ts` と `RULES/strings.json` をインポートします。
4. 同梱の `SETTINGS/Portal-settings-ja.md` で32人×2陣営、標準BOTの穴埋め等の設定を確認します。設定参照JSONは直接インポート用ではありません。すべての導入と保存が成功し、エラーがないことを確認してください。
5. **保存完了後**、まず自分の試験用エクスペリエンスでホストし、初期化・チケット・出撃・拠点・マップ遷移を確認します。

> 9マップ導入パックは2026年12月24日に保存した正式9面版のルール・表示文字列・配置データとバイト一致します。12月25日のホストで実際に使われたコードのハッシュは未照合で、[既知の課題](Known-Issues-JA.md)が残っています。未公開修正候補は入っていません。サーバー設定は公式保存値を参照する案内で、体験JSONの一括インポートではありません。一部UIの名称対応やホスト時の設定は未確認です。旧ver261220ルールZIPは8面時点の履歴として保持し、9面の導入には新しい一式を推奨します。

### 3. MAP PACK：対応ソースとの併用・Godotでの改変用

[MAP PACK v1.2.0 をダウンロード](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip)して展開します。実戦利用には上記の導入手順に従い、使用するマップに対応したTS・Stringsを揃えて、`MAP/` 内の `.spatial.json` をPortalへ取り込みます。

- [9マップ一覧（日本語名・内部ID・配置ファイル・登録順）](../maps/README.md)
- [配置データのチェックサム](../maps/layouts/SHA256.txt) · [名称対応表](../maps/layouts/LAYOUTS.tsv)
- 個別ファイルが必要なら、一覧からファイルを開いて Download raw file を選びます。
- Godotで改変する場合は、v1.2.0に収録された `.tscn`（編集用シーン）を使用します。公式Portal SDK 2.1.3.0（Godot 4.6.3）と必要なSDKアセットを別途用意してください。`.tscn` はPortalに直接アップロードするものではありません。
- v1.2.0の9面のSpatial JSONはv1.1.0と同一です。TSCNのSDK再出力比較は7面完全一致、残り2面は構造一致です。詳しくは[リリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)を参照してください。TSCN追加後の新たなGUI・オンライン実機試験は未実施です。

> **マップ単体での実戦利用は推奨しません。** TOKAIの弾薬箱、インタラクション、独自の拠点処理などはオブジェクトID（ObjID）や対応レイアウトを前提とするスクリプトと連動します。配置だけを取り込んでも補給などが動作せず、異なる版との混用で想定外の不具合が発生する恐れがあります。マップを改変する際もスクリプトとの対応を維持してください。

最新9面は2026年12月24日に保存された正式版の公式エクスポートとのバイト一致を確認しています。ハーゲンタール基地は12月25日の通常オンラインホストでプレイ確認済み（LabWLM報告）です。ただし、9面すべての機能を個別に再検証したことや、ゲーム全体の課題が解消したことを意味しません。配置・制約は[マップ資料](../maps/README.md#ハーゲンタール基地-v10)を参照してください。

## リポジトリ構成・開発資料

| パス・ブランチ | 内容 |
| --- | --- |
| [src/script.ts](../src/script.ts) | ver261220公開時点のゲームルール |
| [src/strings.json](../src/strings.json) | 同じ版の表示文字列 |
| [maps/](../maps/) | 最新9面の配置データ、日本語・内部名一覧、図・比較資料 |
| [releases/](../releases/) | リポジトリ内の配布案内。実際のZIPは[GitHub Releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases) |
| [公開保存版/ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) | 公開時点の原本を保持 |
| [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | 日本語の分割開発環境。満員時のシャッフルなどを検証中 |
| [source-history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) | 過去の配布物から復元した版の履歴 |

[ブランチZIP（開発者向け）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/archive/refs/heads/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88.zip) · [ver261220の元ソース](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/e895e979cce158da910dbe79c8cc349dfd8f983f) · [Commander版の別リポジトリ](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

## アップデート履歴

公開・更新日（日本時間）。TOKAIルールファイルとマップデータは別系列です。

| 日付 | バージョン・区分 | 主な変更 |
| --- | --- | --- |
| 2026-12-26 | [9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete)（注意事項あり・Pre-release） | 12月24日保存9面版のルール・配置・編集用TSCN・サーバー設定案内を一式化。未公開修正候補なし |
| 2026-12-26 | [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)（マップ配布・Pre-release） | 正式9面のSpatial JSONを維持し、Godot編集用のTSCNを9面分追加。ルールファイルの正式版Latestはver261220を維持 |
| 2026-12-26 | [MAP PACK v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0)（マップ配布・Pre-release） | 最新9面のSpatial JSON、名称対応表、チェックサム、配置図の独立配布。ルールファイルの正式版Latestはver261220を維持 |
| 2026-12-25〜26 | [9マップ更新](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/commit/f6e4c3d5e57832689c5a0a4461d05274e593f220)・[名称一覧更新](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/commit/1babf20995d8c182c6b787832b398d71d019564c) | 6面更新・2面据置、ハーゲンタール基地を追加。日本語名と内部IDを併記。コード変更なし |
| 2026-12-22 | [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220)（正式） | 標準BOT・1,500チケット・分隊支援などの正式ゲームルールとStringsを公開 |
| 2026-08-24 | [v2.5.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0)（暫定Pre-release） | SDK 1.4.2の標準Objective HUDへ移行。旧7面のデータはv2.4.0と同一 |
| 2026-08-24 | [v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0)（旧安定版） | 死亡チケット精算・夜戦の調整、7面の配置・Godot編集データ収録 |
| 2026-08-24 | [MAP PACK v1.0.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.0.0)（旧マップ配布） | v2.3.0向け7面のSpatial JSONとTSCNを別配布 |
| 2026-08-24 | [v2.3.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.3.0) | 開幕シャッフル・途中参加者のチーム反転を追加 |

旧版の導入条件・検証結果・その他の履歴は[全リリース一覧](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)と[ソース履歴](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md)を参照してください。

## クレジット・ライセンス

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](../LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物には、それぞれの利用条件が適用されます。
