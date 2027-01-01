# TOKAI Conquest V6 開発版 Dev40

[正式版 ver270102](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102) · [標準BOTの出力](01_Portalアップロード用/標準BOT_通常用/) · [9面の配置](maps/README.md) · [修正先](00_機能別の修正先.md) · [検査結果](04_検査結果/標準BOT_通常用/latest.txt)

このブランチには、標準BOT用の分割ソースと自動テストを収録しています。開発中のチーム管理やマップ配置も含むため、公開版を導入する場合は上記の正式版をお使いください。7面は同名でも正式版と配置データが異なります。カスタムBOT用のソースと出力は従来の研究版を維持しています。

## 分隊長支援と勝敗表示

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

JB-2の演出は小さいままです。大人数での途中参加やHQ移動、補給のタイミング、出撃マップ表示は実戦での確認が必要です。満員のチーム間でBOTとの交換はできません。

## 標準BOT版の編集・検査

1. WindowsでNode.js 24とPortal SDK 2.1.3.0を用意し、環境変数 `PORTAL_SDK` にSDKの `tsconfig.json` があるフォルダーを指定します。
2. [Standard](02_ソースコード/Standard/) 内の68個のTypeScriptファイルと [strings.json](02_ソースコード/Standard/strings.json) を編集します。組み立ては [結合順](結合するtsファイル一覧.json) に従います。
3. 以下のコマンドをリポジトリの先頭フォルダーで実行します。

| コマンド | 動作 |
| --- | --- |
| `node 92_ビルドツール/build.cjs check standard` | 型、依存関係、文字列を検査して開発資料を生成 |
| `node 92_ビルドツール/build.cjs build standard` | 編集後の回帰試験を行い、合格後に2ファイルを出力 |
| `node 92_ビルドツール/build.cjs verify standard` | 配布時のハッシュと一致することも検査。未編集の状態で使用 |

実行後は [最新ログ](04_検査結果/標準BOT_通常用/latest.txt) の最終行を確認します。回帰試験に通常価格の支援48件、砲撃7件、勝敗やチーム管理の検査、64人・45分相当の模擬試合10戦を含みます。実機での描画やオンライン動作の確認は別途必要です。

Portalには、同じ出力フォルダー内の `script.ts` と `strings.json` をセットで取り込みます。標準BOT穴埋めは各軍32枠、カスタムチーム割り当てはONです。[操作手順と資料](00_はじめに.md) · [標準BOTの自動生成資料](03_開発資料/標準BOT_通常用/00_資料を検索.html) · [ファイル照合](SHA256.txt)

## English

Dev40 is the development branch. Use the [official release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102) to deploy the published rules. Seven layouts differ even though their file names match. For the standard bot profile, edit `02_ソースコード/Standard`, run `node 92_ビルドツール/build.cjs build standard` with Node.js 24 and the Portal SDK, and keep both generated files together. Regular squad costs apply. The custom bot research profile is unchanged.

## クレジット

- [petra（marituki）](https://github.com/marituki/-modified-by-petra-LabWLM-TOKAI_Conquest_V6/commit/e458bc6c475abcfcd15b11aecbd29625edba6136) — 勝敗表示の補正、補給箱投下、装甲輸送車投下、JB-2の実装をもとにLabWLMが統合。
- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物にはそれぞれの利用条件が適用されます。

同梱の TypeScript 5.9.3 には [ライセンス](93_同梱ライブラリ/typescript/LICENSE.txt) と [第三者の権利表示](93_同梱ライブラリ/typescript/ThirdPartyNoticeText.txt) が適用されます。
