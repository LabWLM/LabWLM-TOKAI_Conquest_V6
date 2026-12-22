# TOKAI Conquest V6　開発版 / Request35

**実機検証用です。** 満員時のチーム交換は検証中です。分隊支援は試験用に無償化し、発動時間を短縮しています。正式版の運用には [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) をお使いください。

## Portal に取り込む2ファイル

**同じ出力フォルダーの `script.ts` と `strings.json` をセットで使ってください。** 01・04・11 は内容が変わらなくても毎回両方を生成し、更新日時をミリ秒単位で揃えます。04 では複数の版が同じ日時になるため、フォルダー名も確認してください。

- 検査やテストが失敗した場合は、前回の出力を維持します。04 は全ての版が合格してから更新します。
- `01_Portalアップロード用` の各版のフォルダーには2ファイルだけを置いてください。別のファイルがある場合は保護のため更新を中止します。
- 日時はローカルで生成した直後のものです。GitHub からの取得やコピーで変わる場合があります。
- 出力処理のテストは `node 92_ビルドツール/publish.test.cjs` で実行できます。

## 表示文字列の確認

**03_開発資料を自動生成.bat** を実行すると、各版の「04_表示文字列の使用箇所.md」で、表示文とキーから元のファイル・行番号を辿れます。「00_資料を検索.html」でも検索できます。

[標準BOT_通常用](03_開発資料/標準BOT_通常用/04_表示文字列の使用箇所.md) ・ [カスタムBOT_研究用](03_開発資料/カスタムBOT_研究用/04_表示文字列の使用箇所.md)

01・02・03・04 の実行時に、対象の版ごとに結合後のコードと共通の 02_ソースコード/strings.json を照合します。

- **生成を止めるエラー**　JSONの構文ミス、キーの重複、コードで参照したキーの定義漏れを修正してください。
- **警告**　文中の {} と置換引数の数が違う場合、キーが動的に決まって特定できない場合、未使用候補がある場合も生成できます。
- コードに直接書いた表示文は別に記載します。静的解析では追えない参照や別の版で使うキーもあるため、未使用候補は自動削除しません。

## 操作ファイルの選び方

| 出力先 | Portal用script.tsファイルを生成 | ソースコードを検査 |
|---|---|---|
| [標準BOT_通常用](01_Portalアップロード用/標準BOT_通常用/) | **01** | **02** |
| [カスタムBOT_研究用](01_Portalアップロード用/カスタムBOT_研究用/) | **11** | **12** |

01 と 11 はどちらも `script.ts` と `strings.json` を生成します。Portal には同じフォルダーの2ファイルを使ってください。02 と 12 は検査のみで、出力を更新しません。

**03** は両BOT版の開発資料を生成します。**04** は両BOT版を配布時の原本と照合し、オフラインテストを実行します。

普段の開発では **01** を使います。**04** は配布時とコードが異なると停止するため、編集後の確認には **01** または **11** を使ってください。

[結合するtsファイル一覧.json](結合するtsファイル一覧.json) の順序は検査で固定しています。Request35 では新規ファイルの自動登録を行いません。

## 使う版を選ぶ

| 目的 | ブランチ | 内容 |
| --- | --- | --- |
| 通常プレイ・正式版の参照 | [最新正式版](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) | ver261220 · Portal コード `19xfn` |
| 開発・実機検証 | [開発版/Request35](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) | 日本語の分割開発環境。満員時のシャッフルを検証中 |
| 公開時の原本と比較 | [公開保存版/ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) | 公開時点のスクリプトと表示文字列 |
| 旧リリースの比較 | [source-history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) | 過去の配布物から復元した履歴 |

[正式版リリース](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) · [Commander版の別リポジトリ](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

## 標準BOT版で始める

1. [Request35のZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/archive/refs/heads/%E9%96%8B%E7%99%BA%E7%89%88/Request35.zip) を展開します。Windows、Node.js 24、EA Portal SDK 2.1.3.0 を用意し、環境変数 `PORTAL_SDK` に SDK の tsconfig.json があるフォルダを指定します。
2. [機能別の修正先](00_機能別の修正先.md) から [編集用ソース](02_ソースコード/) を開きます。開幕時の抽選は [Shuffle.ts](02_ソースコード/Players/Shuffle.ts) にあります。
3. `01_標準BOT_通常用_Portal用script.tsファイルを生成.bat` を実行します。最後に `PASS all checks` が出たら、[標準BOT版の出力](01_Portalアップロード用/標準BOT_通常用/) の script.ts と strings.json を同じ組で使います。

Portal 側で標準BOTの穴埋めを各軍32枠に設定し、試験時は「カスタムロジックでチームを割り当てる」をオンにします。[8マップの配置データと登録順](maps/README.md) を参照してください。SDK と Portal の設定は別途必要です。releases は旧版の参考資料です。

## 開発資料と検査

- [操作説明](00_はじめに.md) · [変数台帳](03_開発資料/標準BOT_通常用/01_変数台帳.md) · [引数仕様書](03_開発資料/標準BOT_通常用/02_引数仕様書.md) · [依存関係図](03_開発資料/標準BOT_通常用/03_依存関係図.md)
- 展開後に `03_開発資料` 内の各版の `00_資料を検索.html` をブラウザーで開くと、オフラインで検索できます。
- 変更前の照合には `04_全バージョンのscript.tsを生成・テスト.bat` を使います。[検査ログ](04_検査結果/) は実行時に更新されます。
- [カスタムBOT版](01_Portalアップロード用/カスタムBOT_研究用/) は研究用です。標準補充をオフにし、AIスポナー901・902が必要です。

## English summary

Request35 is a development build for testing team shuffling. Use the standard BOT profile for online tests. The custom BOT profile is experimental. For normal play, use [the stable release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220).

## クレジット

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物にはそれぞれの利用条件が適用されます。

同梱の TypeScript 5.9.3 には [ライセンス](93_同梱ライブラリ/typescript/LICENSE.txt) と [第三者の権利表示](93_同梱ライブラリ/typescript/ThirdPartyNoticeText.txt) が適用されます。
