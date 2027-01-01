# TOKAI Conquest V6 導入ガイド · ver270102

[トップページ](../README-JP.md) · [English](Portal-Guide-EN.md) · [変更履歴](../CHANGELOG.md)

## ゲームの基本

両軍1,500チケット、45分。死亡と拠点の保持状況に応じてチケットが減ります。占領は18秒、中立化は24秒が基準です。保持した拠点は180秒で最大価値2に達します。弾薬補給所の再使用間隔は60秒です。

### 分隊支援の使い方

分隊長がガジェット2を構え、左クリックでメニューを開きます。カーソルで支援を選び、地点に白い点が出たら左クリックで確定します。メニューでは「キャンセル」、地点を選んでいる間は右クリックで通常の視点に戻れます。

| 分隊長支援 | 消費ポイント | 発動まで | 効果 |
| --- | ---: | ---: | --- |
| 補給箱投下 | 1,000 | 6秒 | 90秒間、周囲6mの味方を補給。同じプレイヤーは20秒間隔 |
| 煙幕支援 | 1,500 | 8秒 | 炸裂後に煙幕が広がります |
| 装甲輸送車投下 | 3,500 | 8秒 | 各軍同時に2台まで |
| 砲撃 | 5,000 | 初弾まで12秒 | 敵歩兵を対象に8発。終了時に要請者へ戦果を表示 |
| JB-2 | 10,000 | 10秒 | 敵歩兵と敵車両が対象 |

ハーゲンタール基地では補給箱だけを要請できます。

勝敗が決まった試合で、終了直前のチーム得点を最終チケットに基づく勝敗に合わせます。引き分け時は補正しません。砲撃によるキルを要請者に紐付け、砲撃終了時に本人の分隊スコア欄に「砲撃支援完了｜1 KILL」のように表示します。

[既知の問題と検証結果](Known-Issues-JA.md)

## 導入方法

### 1. プレイする

ゲーム内のPortalで `19xfn` を検索します。GitHubの公開とPortalの審査は別に進むため、エクスペリエンス名の末尾を確認してください。

### 2. 自分のPortalでホストする

1. [9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/TOKAI-Conquest-ver270102-9maps-Complete-Pack.zip)を展開します。GitHubの自動生成アーカイブには設定案内や編集用TSCNが含まれません。
2. [Portal](https://portal.battlefield.com/bf6/ja-jp/experiences)でカスタムモードを作成し、`MAP/README.md` の順に9面を登録して、各面に対応するSpatial JSONを取り込みます。
3. スクリプトマネージャーで `RULES/script.ts` と `RULES/strings.json` を取り込みます。
4. `SETTINGS/Portal-settings-ja.md` に従い、両軍32人、標準BOT穴埋め、カスタムチーム割り当てONを確認します。`experience-settings.reference.json` は設定の参照用です。
5. [装備制限](#装備制限)を設定します。
6. 保存後にエラーがないことを確認し、非公開の試合で出撃、移動、拠点、チケット、次のマップへの移行を確認します。

旧9面版を導入済みなら[ルール更新用ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/tokai-conquest-ver270102-source.zip)の2点を取り込み、ハーゲンタール基地を3番目に移します。チーム設定と以下の装備制限も確認してください。

#### 装備制限

9マップ導入パックの設定案内と参照用JSONに反映しています。Portalでは次の2項目を確認します。

| Portalの項目 | 設定 | 公式出力での確認箇所 |
| --- | --- | --- |
| 兵科専用武器 | ON | `mutators.EnableClassLockedWeaponLoadouts = true` |
| 突撃兵のM320A1 HE | 両軍で使用禁止 | `assetRestrictions.U_M320HE = false` |

両軍を選択して、榴弾型だけを禁止します。煙幕・焼夷など、ほかのランチャー8種は許可のままにします。兵科専用武器とカスタムチーム割り当ては別の設定です。

### 3. MAP PACK：対応ソースとの併用・Godotでの改変用

[MAP PACK v1.2.0 をダウンロード](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip)して展開します。実戦利用には上記の導入手順に従い、使用するマップに対応したTS・Stringsを揃えて、`MAP/` 内の `.spatial.json` をPortalへ取り込みます。

- [9マップ一覧（日本語名・内部ID・配置ファイル・登録順）](../maps/README.md)
- [配置データのチェックサム](../maps/layouts/SHA256.txt) · [名称対応表](../maps/layouts/LAYOUTS.tsv)
- 個別ファイルが必要なら、一覧からファイルを開いて Download raw file を選びます。
- Godotで改変する場合は、v1.2.0に収録された `.tscn`（編集用シーン）を使用します。公式Portal SDK 2.1.3.0（Godot 4.6.3）と必要なSDKアセットを別途用意してください。`.tscn` はPortalに直接アップロードするものではありません。
- v1.2.0の9面のSpatial JSONはv1.1.0と同一です。TSCNのSDK再出力比較は7面完全一致、残り2面は構造一致です。詳しくは[リリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)を参照してください。TSCN追加後の新たなGUI・オンライン実機試験は未実施です。

> **マップ単体での実戦利用は推奨しません。** TOKAIの弾薬箱、インタラクション、独自の拠点処理などはオブジェクトID（ObjID）や対応レイアウトを前提とするスクリプトと連動します。配置だけを取り込んでも補給などが動作せず、異なる版との混用で想定外の不具合が発生する恐れがあります。マップを改変する際もスクリプトとの対応を維持してください。

最新9面は2027年1月2日に保存されたver270102の公式エクスポートとのバイト一致を確認しています。ハーゲンタール基地は12月25日の通常オンラインホストでプレイ確認済み（LabWLM報告）です。ただし、9面すべての機能を個別に再検証したことや、ゲーム全体の課題が解消したことを意味しません。配置・制約は[マップ資料](../maps/README.md#ハーゲンタール基地-v10)を参照してください。

## リポジトリ構成・開発資料

| パス・ブランチ | 内容 |
| --- | --- |
| [src/script.ts](../src/script.ts) | ver270102のゲームルール |
| [src/strings.json](../src/strings.json) | 同じ版の表示文字列 |
| [maps/](../maps/) | 最新9面の配置データ、日本語・内部名一覧、図・比較資料 |
| [releases/](../releases/) | リポジトリ内の配布案内。実際のZIPは[GitHub Releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases) |
| [公開保存版/ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) | 公開時点の原本を保持 |
| [開発版/Dev40](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Dev40) | 開発用の標準BOT分割ソースと自動テスト |
| [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | 旧開発版の分割ソース。ver270102の導入には上記の正式版を使用 |
| [source-history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) | 過去の配布物から復元した版の履歴 |

[ブランチZIP（開発者向け）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/archive/refs/heads/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88.zip) · [ver261220の元ソース](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/e895e979cce158da910dbe79c8cc349dfd8f983f) · [Commander版の別リポジトリ](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

## アップデート履歴

公開・更新日（日本時間）。TOKAIルールファイルとマップデータは別系列です。

| 日付 | バージョン・区分 | 主な変更 |
| --- | --- | --- |
| 2027-01-02 | [ver270102](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102)（正式） | 分隊支援、砲撃の戦果、勝敗表示を更新。9面の配置と順番を維持 |
| 2026-12-28 | [ver261228](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228)（正式） | [チーム編成・砲撃・拠点判定・試合終了・ローテーション更新](../CHANGELOG.md) |
| 2026-12-26 | [9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete)（注意事項あり・Pre-release） | 12月24日保存9面版のルール・配置・編集用TSCN・サーバー設定案内を一式化。未公開修正候補なし |
| 2026-12-26 | [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)（マップ配布・Pre-release） | 正式9面のSpatial JSONを維持し、Godot編集用のTSCNを9面分追加。ルールファイルの当時の正式版はver261220 |
| 2026-12-26 | [MAP PACK v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0)（マップ配布・Pre-release） | 最新9面のSpatial JSON、名称対応表、チェックサム、配置図の独立配布。ルールファイルの当時の正式版はver261220 |
| 2026-12-25〜26 | [9マップ更新](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/commit/f6e4c3d5e57832689c5a0a4461d05274e593f220)・[名称一覧更新](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/commit/1babf20995d8c182c6b787832b398d71d019564c) | 6面更新・2面据置、ハーゲンタール基地を追加。日本語名と内部IDを併記。コード変更なし |
| 2026-12-22 | [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220)（正式） | 標準BOT・1,500チケット・分隊支援などの正式ゲームルールとStringsを公開 |
| 2026-08-24 | [v2.5.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0)（暫定Pre-release） | SDK 1.4.2の標準Objective HUDへ移行。旧7面のデータはv2.4.0と同一 |
| 2026-08-24 | [v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0)（旧安定版） | 死亡チケット精算・夜戦の調整、7面の配置・Godot編集データ収録 |
| 2026-08-24 | [MAP PACK v1.0.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.0.0)（旧マップ配布） | v2.3.0向け7面のSpatial JSONとTSCNを別配布 |
| 2026-08-24 | [v2.3.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.3.0) | 開幕シャッフル・途中参加者のチーム反転を追加 |

旧版の導入条件・検証結果・その他の履歴は[全リリース一覧](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)と[ソース履歴](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md)を参照してください。

## クレジット・ライセンス

- TOKAI Conquest V6 — LabWLM
- [petra（marituki）](https://github.com/marituki/-modified-by-petra-LabWLM-TOKAI_Conquest_V6/commit/e458bc6c475abcfcd15b11aecbd29625edba6136) — 勝敗表示の補正、補給箱投下、装甲輸送車投下、JB-2の実装をもとにLabWLMが統合。
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](../LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物には、それぞれの利用条件が適用されます。
