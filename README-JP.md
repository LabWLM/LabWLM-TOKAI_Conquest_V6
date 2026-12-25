# TOKAI Conquest V6 · Portal ver261220

Battlefield 6 Portal の **TOKAI_Server_JPN CustomConquest ver261220**（コード `19xfn`）のソースです。

**最新正式版　ver261220**　[ソースZIPをダウンロード](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) · [リリース一覧](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)

## 最新マップパック（9マップ）

### [⬇️ MAP PACK v1.1.0（9マップ）をダウンロード / Download ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip)

[配布ページ・リリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) · [日本語マップ名・内部ID・配置ファイル一覧](maps/README.md)

Portal用のSpatial JSON 9面（ハーゲンタール基地を含む）とチェックサムを収録。ゲーム本体の script.ts / strings.json は別配布です。Godot TSCNは含みません。

**Map pack only:** Nine Spatial JSON layouts and checksums; game scripts/strings are separate. No Godot TSCN files included.

## 使う版を選ぶ

| 目的 | ブランチ | 内容 |
| --- | --- | --- |
| 通常プレイ・正式版の参照 | [最新正式版](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) | ver261220 · Portal コード `19xfn` |
| 開発・実機検証 | [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | 日本語の分割開発環境。満員時のシャッフルを検証中 |
| 公開時の原本と比較 | [公開保存版/ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) | 公開時点のスクリプトと表示文字列 |
| 旧リリースの比較 | [source-history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) | 過去の配布物から復元した履歴 |

[正式版リリース](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) · [Commander版の別リポジトリ](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

## 遊ぶには

Battlefield 6 の Portal でエクスペリエンスコード `19xfn` を検索してください。

## 開発用ファイル

- [script.ts](src/script.ts) — ゲームルール
- [strings.json](src/strings.json) — 同じ版の表示文字列
- [最新9マップの配置データと登録順](maps/README.md) — Portal 用 .spatial.json
- [ブランチZIP（従来のソースと最新9マップ配置）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/archive/refs/heads/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88.zip)

src のスクリプト・表示文字列は従来の公開時原本のままです。maps は2026年12月24日の正式9マップ版の公式エクスポートと一致する最新配置へ更新しました。今回の変更はマップパッケージのみで、ゲームロジックは更新していません。9マップ版の運用には、それに対応した script.ts / strings.json を別途用意してください。公開時のリリースZIPはソースのみです。サーバー設定は別途必要です。

## 主な仕様

- 各陣営1,500チケットで開始します。BOTは標準の穴埋めを使用します。
- 開幕時に人間プレイヤーのシャッフルを試み、途中参加時は人間の人数差を基に所属を調整します。
- 手動のチーム移動は、自軍の残りチケットが相手より多い場合に申請できます。
- 分隊長は分隊ポイントを使って煙幕（1,500 pt）または砲撃（5,000 pt）を要請できます。

| 分隊支援 | 消費ポイント | 要請受付から発動まで |
| --- | ---: | ---: |
| 煙幕 | 1,500 pt | 8秒 |
| 砲撃 | 5,000 pt | 初弾まで12秒 |

砲撃は味方にも被害を与えます。退避警告が表示されたら着弾範囲から離れてください。

## 既知の制約

両チームがBOTを含めて満員の場合、開幕シャッフルで予定したチーム移動がすべて失敗することがあります。移動先が満員の場合、手動移動で出撃を解除してもチームが変わらないことがあります。途中参加時の振り分けも、出撃前に完了するとは限りません。

## 過去のバージョン

[旧安定版 v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) と [プレリリース v2.5.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0) の配布物には旧7マップが含まれます。各版のスクリプトとマップは同じ配布物の組み合わせで使用してください。

[マップ資料](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88/maps) · [過去の配布ソース履歴](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) · [ver261220 の元ソース](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/e895e979cce158da910dbe79c8cc349dfd8f983f)

## English summary

**ver261220** is the current stable release. Search for `19xfn` in Battlefield 6 Portal to play. The download contains the original TypeScript rules and matching strings. The [nine updated map layouts](maps/README.md) match the official nine-map export saved on December 24, 2026. This map-only update leaves the previously published TypeScript and strings unchanged; use a matching nine-map core pair separately. The original release ZIP omits maps. Configure server settings separately.

Squad leaders can spend 1,500 points on smoke (8 seconds) or 5,000 on artillery (12 seconds to first impact). Artillery can hit friendlies. Full teams can prevent shuffling and manual transfers. Late joiners may change teams on first deployment.

## クレジット

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物にはそれぞれの利用条件が適用されます。
