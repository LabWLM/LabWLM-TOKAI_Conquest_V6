# TOKAI Conquest V6
日本語 | [English](README.md#english)

## TOKAI Conquest とは

**Battlefield 6 Portal のカスタム・コンクエスト**です。通常のコンクエストを基に、拠点の占領だけでなく長時間維持することにも価値を持たせ、分隊で攻守を連携して勝利を目指せるゲームモードを開発しています。

このリポジトリでは、公開済みゲームルールのソースと、TOKAI用に調整したマップ配置データを配布しています。既存のTOKAIに参加することも、対応するファイルを利用して自分のPortalエクスペリエンスを作ることもできます。

| 現在の公開物 | バージョン |
| --- | --- |
| ゲーム本体の正式リリース | [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) · [⬇ ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) |
| 最新マップパック | [MAP PACK v1.1.0（9マップ）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) · [⬇ ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) |
| ゲーム内検索コード | **`19xfn`**（TOKAI_Server_JPN CustomConquest ver261220） |

**ゲームルールとマップ配置は別々に更新・配布しています。** 現在は9マップで運用しており、2026年12月25日（日本時間）の通常オンラインホストで、ハーゲンタール基地も問題なくプレイできたことをLabWLMが確認しています。以下の既知課題は引き続き残っています。

## 何ができるか

公開ソース ver261220 の主な仕様です。**コードに実装された仕様と、実際に確認できた動作は区別しています。** 右欄は2026年12月25日の通常オンラインホストの報告・ログを中心とする確認状況です。

| 機能 | 実装された仕様 | 動作確認・残存課題 |
| --- | --- | --- |
| コンクエスト・チケット | 両軍1,500チケット、試合時間45分。死亡と拠点の保持状況に応じた減算 | 基本のプレイは確認済み。ただしオペレーション・メトロでのチケット減算に不具合報告・模擬再現あり。実戦原因は未確定 |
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
| 自分のPortalでTOKAIのゲームルールを使いたい | [⬇ ゲーム本体 ver261220 ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) | 同一版の `script.ts` と `strings.json`。マップ配置・サーバー設定は別途必要 |
| 対応ソースと最新MAPを併用したい | [⬇ MAP PACK v1.1.0（9マップ） ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) | 9面の `.spatial.json`、名称対応表・チェックサム・ハーゲンタール基地の配置図。コード・Godot TSCNなし |
| 旧7マップ版のコードとGodot編集用データが必要 | [旧安定版 v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) | 当時のTS・Strings・7面のSpatial JSON / TSCNのセット。現行版とは別 |
| ソースを編集・比較・開発したい | [最新正式版](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | TS、Strings、マップ資料、分割開発用ソース。開発版は検証中 |

**[ゲーム本体のリリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) · [9マップパックのリリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) · [日本語マップ名・内部ID・配置ファイル一覧](maps/README.md)**

通常の導入には、GitHub Releases の **Assets にある配布用ZIP** を使用してください。GitHubが自動生成する Source code (zip / tar.gz) やブランチZIPは開発者向けのリポジトリアーカイブで、導入用一式ではありません。

## 導入・使い方

### 1. 既存のTOKAIに参加する

Battlefield 6 を起動し、Portalでエクスペリエンスコード `19xfn` を検索してください。ソースやマップをPCに入れる必要はありません。

### 2. 自分のPortalエクスペリエンスへ導入する

1. 使用する版を決め、リリースページから配布用ZIPをダウンロードして展開します。**同一版のTS・Stringsと、対応するマップのSpatial JSON** を揃えます。
2. [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences) で自分のカスタムエクスペリエンスを作成または複製します。使用するマップを選び、対応するレベルへ `.spatial.json` をアップロードします。
3. ルールエディターの Script Manager（スクリプトマネージャー）で `script.ts` と、同じ版の `strings.json` をインポートします。
4. チーム構成、標準BOTの穴埋めなどのサーバー設定を別途確認します。すべての導入と保存が成功し、エラーがないことを確認してください。
5. **保存完了後**、まず自分の試験用エクスペリエンスでホストし、初期化・チケット・出撃・拠点・マップ遷移を確認します。

> ver261220 のソース配布用ZIPにはマップ配置データとサーバー設定が含まれていません。9マップパックにはゲームロジックが入っていません。公開ソースZIPは8面時点のタグに基づくもので、現在の9面ホストで使われたTS・Stringsとのバイト一致は未確認です。**使用するマップに対応した同一版のTS・Stringsを揃えてください。** ダウンロードだけで現在の公開サーバーを同じ状態に復元できるとは限りません。

### 3. MAP PACK：対応ソースとの併用・Godotでの改変用

[MAP PACK v1.1.0 をダウンロード](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip)して展開します。実戦利用には上記の導入手順に従い、使用するマップに対応したTS・Stringsを揃えて、`MAP/` 内の `.spatial.json` をPortalへ取り込みます。

- [9マップ一覧（日本語名・内部ID・配置ファイル・登録順）](maps/README.md)
- [配置データのチェックサム](maps/layouts/SHA256.txt) · [名称対応表](maps/layouts/LAYOUTS.tsv)
- 個別ファイルが必要なら、一覧からファイルを開いて Download raw file を選びます。
- Godotで改変する場合は、対応するPortal SDKと `.tscn`（編集用シーン）が必要です。 `.tscn` はPortalに直接アップロードするものではありません。現公開v1.1.0にはTSCNを収録していません（追加版を検証中です）。

> **マップ単体での実戦利用は推奨しません。** TOKAIの弾薬箱、インタラクション、独自の拠点処理などはオブジェクトID（ObjID）や対応レイアウトを前提とするスクリプトと連動します。配置だけを取り込んでも補給などが動作せず、異なる版との混用で想定外の不具合が発生する恐れがあります。マップを改変する際もスクリプトとの対応を維持してください。

最新9面は2026年12月24日に保存された正式版の公式エクスポートとのバイト一致を確認しています。ハーゲンタール基地は12月25日の通常オンラインホストでプレイ確認済み（LabWLM報告）です。ただし、9面すべての機能を個別に再検証したことや、ゲーム全体の課題が解消したことを意味しません。配置・制約は[マップ資料](maps/README.md#ハーゲンタール基地-v10)を参照してください。

## リポジトリ構成・開発資料

| パス・ブランチ | 内容 |
| --- | --- |
| [src/script.ts](src/script.ts) | ver261220公開時点のゲームルール |
| [src/strings.json](src/strings.json) | 同じ版の表示文字列 |
| [maps/](maps/) | 最新9面の配置データ、日本語・内部名一覧、図・比較資料 |
| [releases/](releases/) | リポジトリ内の配布案内。実際のZIPは[GitHub Releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases) |
| [公開保存版/ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) | 公開時点の原本を保持 |
| [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | 日本語の分割開発環境。満員時のシャッフルなどを検証中 |
| [source-history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) | 過去の配布物から復元した版の履歴 |

[ブランチZIP（開発者向け）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/archive/refs/heads/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88.zip) · [ver261220の元ソース](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/e895e979cce158da910dbe79c8cc349dfd8f983f) · [Commander版の別リポジトリ](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

## アップデート履歴

公開・更新日（日本時間）。ゲーム本体とマップデータは別系列です。

| 日付 | バージョン・区分 | 主な変更 |
| --- | --- | --- |
| 2026-12-26 | [MAP PACK v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0)（マップ配布・Pre-release） | 最新9面のSpatial JSON、名称対応表、チェックサム、配置図の独立配布。ゲーム本体Latestはver261220を維持 |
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
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物には、それぞれの利用条件が適用されます。

---

## English

[日本語](README-JP.md)

### What is TOKAI Conquest V6?

A custom Conquest game mode for Battlefield 6 Portal, designed to reward holding objectives as well as capturing them and to encourage squad cooperation. This repository distributes the published game rules and custom map layouts, so players can join TOKAI and creators can build their own matching Portal experiences.

- **Stable game-code release:** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220)
- **Latest map data:** [Map Pack v1.1.0 (nine maps)](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0), a separate prerelease.
- **Play TOKAI:** search for `19xfn` in Battlefield 6 Portal. No downloads are needed to join.

The experience now runs nine maps. LabWLM confirmed that Hagental Base was playable without issue during the normal online hosting session on December 25, 2026 (JST). The known game issues below remain.

### Features and limitations

These are the specifications implemented in the published ver261220 source, not a guarantee that every feature works. The right column distinguishes known behavior and remaining issues, based primarily on the December 25 normal online hosting session and its logs.

| Feature | Implemented specification | Runtime status and known issues |
| --- | --- | --- |
| Conquest and tickets | 1,500 tickets per team, 45-minute time limit, deduction for deaths and objective holding | Basic play confirmed. Operation Metro ticket-deduction issue reported and reproduced in simulation; real-match cause not established |
| Objective value | Grows to 2 over 180 seconds of holding; difference reflected in ticket deduction and HUD indicators | Specification only; correct deduction and display on all maps not guaranteed |
| Capture / neutralization | 18 / 24-second base settings | Configuration values, not a per-map runtime verdict |
| Standard bots | Portal filler bots, Custom AI disabled in the published source | Published configuration; no guarantee of correct refill under every condition |
| Opening shuffle / late joins | Deployment locked during a 15-second participant collection; attempts to shuffle and balance human players | **Opening shuffle not achieved.** All 16 Team Move requests in the full-team log were rejected. Late-join balancing may not finish before deployment |
| Manual team transfers | Request when your team has more remaining tickets | **Reported unsuccessful.** No manual-input entry recorded in that session's log; cause not established |
| Squad points | Point management and HUD; support requests use points | Implemented specification; not a confirmed full runtime pass for all awards and spending |
| Ammo / match UI | Ammo stations (60-second cooldown), ticket/time UI and scoreboard | Implemented specification; not every resupply or display case individually verified |
| Winner determination / end screen | Determines outcome and displays the end screen | **Issue reported and reproduced in simulation.** Real-match cause not established; custom end-of-round HUD fix is a local candidate only |

Squad leader support:

| Support | Cost (spec) | Delay (spec) | Runtime status |
| --- | ---: | ---: | --- |
| Smoke | 1,500 points | 8 seconds | Specification; not a confirmed runtime pass under all conditions |
| Artillery | 5,000 points | 12 seconds to first impact | **Damage not achieved.** December 25 log: six requests, 48 impact FX, zero damage calls. Fix is a local candidate only |

Artillery is designed to affect friendlies as well; follow in-game warnings. Candidate artillery and custom end-of-round HUD fixes have not been published or validated in-game. The published source passed SDK 2.1.3.0 strict type-checking; neither that check nor simulation proves in-game success. Development-only features are not part of stable-version guarantees.

### Choose what to download

| Your goal | Package |
| --- | --- |
| Join the existing game | Search Portal for `19xfn`; download nothing |
| Use the game rules in your own Portal experience | [Download ver261220 source ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) — paired TypeScript and Strings, no maps or server settings |
| Use latest map layouts with matching game rules | [Download nine-map ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) — nine Spatial JSON layouts, checksums, Japanese/internal-name reference and Hagental diagrams, no code or Godot TSCN |
| Edit historical seven-map Godot scenes and use matching code | [Historical v2.4.0 release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0), not the current version |
| Develop or compare source | [Stable branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [Request35 development branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) · [Source history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) |

Use the manually uploaded Release ZIP from Assets, not the GitHub-generated Source code archives. The source ZIP is based on the eight-map tag; byte-for-byte equivalence to the TS/Strings used in the current nine-map hosted experience has not been verified. Use a matching TS/Strings/map set. Server settings are separate; downloads alone are not a complete replica of the live experience.

### Installation

1. Extract the intended manual Release ZIP and obtain a matching script/strings/layout set.
2. Create or duplicate your own experience in [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences). Choose the matching map and upload its `.spatial.json` to the level.
3. In Script Manager, import `script.ts` and its matching `strings.json`.
4. Set team composition and standard bot filling separately. Save only after confirming all imports. Host a test experience after Save completes.
5. To use the Map Pack in a match, obtain matching TS/Strings first, then upload the appropriate `.spatial.json` from `MAP/`. For editing in Godot, use the corresponding Portal SDK and `.tscn` scene. TSCN is not a direct Portal upload; v1.1.0 does not include TSCN (an updated pack is being checked).

**Using the layouts alone in live matches is not recommended.** TOKAI ammo boxes, interact points and custom objective behavior depend on matching script logic and object IDs (ObjID). Without that logic, functions such as ammo resupply may not work, and mixing versions can produce unexpected issues. Maintain the script/layout contract when editing maps.

[Map layouts, Japanese names and internal IDs](maps/README.md) · [Checksums](maps/layouts/SHA256.txt) · [Layout manifest](maps/layouts/LAYOUTS.tsv). All nine layouts match the official nine-map export saved December 24, 2026, byte for byte. LabWLM confirmed playable Hagental Base during the December 25 normal online hosting session; this does not establish that every feature on all nine maps has been individually re-tested or that the known game issues are resolved.

### Repository and update history

`src/` holds the original published pair, `maps/` the latest map layouts, and `releases/` the distribution reference. See the [published source snapshot](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) and [source history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) to compare revisions.

- **Dec 26, 2026 (JST):** [Map Pack v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) published independently; the game-code Latest release remains ver261220. The December 25–26 map-data update revised six layouts, retained two, added Hagental, and added Japanese/internal map names.
- **Dec 22, 2026 (JST):** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) stable game rules and strings published.
- **Aug 24, 2026 (JST):** [v2.5.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0) provisional native Objective HUD release; [v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) historical stable ticket/night updates with seven maps; [Map Pack v1.0.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.0.0) seven Spatial JSON/TSCN pairs for v2.3.0; [v2.3.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.3.0) opening shuffle and late-join inversion.

[All releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases) · [Separate Commander repository](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

### Credits and license

TOKAI Conquest V6 — LabWLM; Conquest Template V16.1 — ViperStudiosAndy / andy6170; [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing MIT license and copyright notice are retained; third-party works are subject to their own terms.
