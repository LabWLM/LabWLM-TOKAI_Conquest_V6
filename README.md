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

**ゲームルールとマップ配置は別々に更新・配布しています。** 現在の正式ソースZIPは8マップ時点のもので、最新9面すべてとの互換性は確認されていません。

## 何ができるか

公開ソース ver261220 の主な仕様です。

| 機能 | 内容 |
| --- | --- |
| コンクエスト | 両軍1,500チケット、試合時間45分。死亡と拠点の保持状況に応じてチケットが減少 |
| 拠点の価値 | 拠点を保持し続けると価値が上がり、180秒で最大2。保持価値の両軍差をチケット減算に反映し、ゲージと数値を表示 |
| 占領・中立化 | 占領18秒、中立化24秒を基準に設定 |
| 標準BOT | Portalの標準BOTによる穴埋め。正式版では独自Custom AIを無効化 |
| チーム振り分け | 開幕に出撃を禁止して15秒間参加者を収集した後、シャッフルを試みる。途中参加者も人間の人数差に応じて振り分けを試みる |
| 手動チーム移動 | 自軍の残りチケットが相手より多い場合に、チーム移動を申請可能 |
| 分隊ポイント | 分隊の行動に応じたポイントを管理・HUD表示し、分隊長による支援要請に使用 |
| 弾薬・試合UI | 対応マップの弾薬補給所（60秒の再使用間隔）、チケット・時計・スコアボード・終了画面など |

分隊長支援の仕様：

| 支援 | 消費ポイント | 受付から発動まで |
| --- | ---: | ---: |
| 煙幕 | 1,500 pt | 8秒 |
| 砲撃 | 5,000 pt | 初弾まで12秒 |

砲撃は味方にも被害を与える仕様です。退避警告が出たら範囲から離れてください。支援の実行可否はマップとゲームの状態に依存します。

> **既知の制約:** BOTを含め満員のチーム間では、開幕シャッフルや手動移動が成立しない場合があります。途中参加時の振り分けも初出撃に間に合わない場合があります。正式ソースはSDK 2.1.3.0のstrict型検査済みですが、公開時に新規の実機再試験はしていません。開発中のCustom AI・試験機能を正式版の動作保証に含めません。

## 目的に応じて必要なファイルを選ぶ

| 目的 | ダウンロード・参照先 | 用途・収録内容 |
| --- | --- | --- |
| 既存のTOKAIで遊びたい | ゲーム内Portalで `19xfn` を検索 | ファイルの取得・導入は不要 |
| 自分のPortalでTOKAIのゲームルールを使いたい | [⬇ ゲーム本体 ver261220 ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) | 同一版の `script.ts` と `strings.json`。マップ配置・サーバー設定は別途必要 |
| 最新のマップ配置だけを使いたい | [⬇ MAP PACK v1.1.0（9マップ） ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) | 9面の `.spatial.json`、名称対応表・チェックサム・ハーゲンタール基地の配置図。コード・Godot TSCNなし |
| 旧7マップ版のコードと編集用データが必要 | [旧安定版 v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) | 当時のTS・Strings・7面のSpatial JSON / TSCNのセット。現行版とは別 |
| ソースを編集・比較・開発したい | [最新正式版](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | TS、Strings、マップ資料、分割開発用ソース。開発版は検証中 |

**[ゲーム本体のリリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) · [9マップパックのリリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) · [日本語マップ名・内部ID・配置ファイル一覧](maps/README.md)**

通常の導入には、GitHub Releases の **Assets にある手動配布ZIP** を使用してください。GitHubが自動生成する Source code (zip / tar.gz) やブランチZIPは開発者向けのリポジトリアーカイブで、導入用一式ではありません。

## 導入・使い方

### 1. 既存のTOKAIに参加する

Battlefield 6 を起動し、Portalでエクスペリエンスコード `19xfn` を検索してください。ソースやマップをPCに入れる必要はありません。

### 2. 自分のPortalエクスペリエンスへ導入する

1. 使用する版を決め、手動配布ZIPを展開します。**同一版のTS・Stringsと、対応するマップのSpatial JSON** を揃えます。
2. [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences) で自分のカスタムエクスペリエンスを作成または複製します。使用するマップを選び、対応するレベルへ `.spatial.json` をアップロードします。
3. ルールエディターの Script Manager（スクリプトマネージャー）で `script.ts` と、同じ版の `strings.json` をインポートします。
4. チーム構成、標準BOTの穴埋めなどのサーバー設定を別途確認します。すべての導入と保存が成功し、エラーがないことを確認してください。
5. **保存完了後**、まず自分の試験用エクスペリエンスでホストし、初期化・チケット・出撃・拠点・マップ遷移を確認します。

> ver261220 の手動ソースZIPには8マップの配置データとサーバー設定が含まれていません。9マップパックにはゲームロジックが入っていません。9マップで運用する場合は**対応する9マップ版のTS・Stringsを別途用意**し、旧8マップ用の公開ソースとの混用は避けてください。ダウンロードだけで現在の公開サーバーを同じ状態に復元できるものではありません。

### 3. マップ配置だけを利用する

[MAP PACK v1.1.0 をダウンロード](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip)して展開し、`MAP/` 内から使用するマップの `.spatial.json` をPortal上の対応するマップへ取り込みます。

- [9マップ一覧（日本語名・内部ID・配置ファイル・登録順）](maps/README.md)
- [配置データのチェックサム](maps/layouts/SHA256.txt) · [名称対応表](maps/layouts/LAYOUTS.tsv)
- 個別ファイルが必要なら、一覧からファイルを開いて Download raw file を選びます。
- `.tscn` はGodot編集用のファイルのため、Portalに直接アップロードしません。今回の9マップZIPには含まれていません。

最新9面は2026年12月24日に保存された正式版の公式エクスポートとのバイト一致を確認しています。配布に伴うマップ全体の実機再検証は未実施です。ハーゲンタール基地の配置・制約は[マップ資料](maps/README.md#ハーゲンタール基地-v10)を参照してください。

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

### Features and limitations

The published ver261220 source specifies 1,500 tickets per team, a 45-minute time limit, and objective-holding value that grows to 2 over 180 seconds. Ticket loss reflects the difference in held objective value, with corresponding HUD indicators. Base capture and neutralization settings are 18 and 24 seconds. The experience uses standard Portal filler bots, not Custom AI. Other features include an opening deployment lock and human-team shuffle attempt, late-join balancing, manual team-switch requests when your team has more remaining tickets, squad points, ammo stations (60-second cooldown), score/time UI and an end screen.

Squad leaders can request smoke (1,500 points, 8-second delay) or artillery (5,000 points, 12 seconds to first impact). Artillery can harm friendlies. Support depends on the map and game state. Full teams can prevent shuffling and manual transfers; late-join balancing may not finish before the first deployment. The published source passed SDK 2.1.3.0 strict type-checking; no new runtime test was performed for publication. Development-only features are not part of stable-version guarantees.

### Choose what to download

| Your goal | Package |
| --- | --- |
| Join the existing game | Search Portal for `19xfn`; download nothing |
| Use the game rules in your own Portal experience | [Download ver261220 source ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) — paired TypeScript and Strings, no maps or server settings |
| Use latest map layouts | [Download nine-map ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) — nine Spatial JSON layouts, checksums, Japanese/internal-name reference and Hagental diagrams, no code or Godot TSCN |
| Edit historical seven-map Godot scenes and use matching code | [Historical v2.4.0 release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0), not the current version |
| Develop or compare source | [Stable branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [Request35 development branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) · [Source history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) |

Use the manually uploaded Release ZIP from Assets, not the GitHub-generated Source code archives. The source ZIP was published for eight maps; it is not a complete install for the new nine-map layouts. Use only a matching TS/Strings/map set, and obtain a compatible nine-map core pair separately if using the current Map Pack. Server settings are separate.

### Installation

1. Extract the intended manual Release ZIP and obtain a matching script/strings/layout set.
2. Create or duplicate your own experience in [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences). Choose the matching map and upload its `.spatial.json` to the level.
3. In Script Manager, import `script.ts` and its matching `strings.json`.
4. Set team composition and standard bot filling separately. Save only after confirming all imports. Host a test experience after Save completes.
5. If you only need layouts, extract the map pack and use the desired file from `MAP/`. Godot `.tscn` is not a direct Portal upload and is absent from the new map pack.

[Map layouts, Japanese names and internal IDs](maps/README.md) · [Checksums](maps/layouts/SHA256.txt) · [Layout manifest](maps/layouts/LAYOUTS.tsv). All nine layouts match the official nine-map export saved December 24, 2026, byte for byte; new in-game validation was not performed for distribution.

### Repository and update history

`src/` holds the original published pair, `maps/` the latest map layouts, and `releases/` the distribution reference. See the [published source snapshot](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) and [source history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) to compare revisions.

- **Dec 26, 2026 (JST):** [Map Pack v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) published independently; the game-code Latest release remains ver261220. The December 25–26 map-data update revised six layouts, retained two, added Hagental, and added Japanese/internal map names.
- **Dec 22, 2026 (JST):** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) stable game rules and strings published.
- **Aug 24, 2026 (JST):** [v2.5.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0) provisional native Objective HUD release; [v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) historical stable ticket/night updates with seven maps; [Map Pack v1.0.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.0.0) seven Spatial JSON/TSCN pairs for v2.3.0; [v2.3.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.3.0) opening shuffle and late-join inversion.

[All releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases) · [Separate Commander repository](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

### Credits and license

TOKAI Conquest V6 — LabWLM; Conquest Template V16.1 — ViperStudiosAndy / andy6170; [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing MIT license and copyright notice are retained; third-party works are subject to their own terms.
