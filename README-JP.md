# TOKAI Conquest V6

日本語 | [English](README.md#english)

## TOKAI Conquestとは？

Battlefield 6 Portalで遊べるカスタム・コンクエストです。拠点を占領するだけでなく、長く守ることにも価値を持たせ、分隊で協力して勝利を目指すゲームモードです。

**遊ぶだけなら、ゲーム内Portalで `19xfn` を検索してください。ダウンロードは不要です。**

[詳しい仕様・導入手順はこちら](docs/Portal-Guide-JA.md)

## 主な特徴

- 拠点を長く維持すると、その価値が高まり、敵チームのチケットを減らす効果も変わります。
- プレイヤーが少ないときはBOTで人数を補う設定です。
- 分隊の活動でポイントを獲得し、分隊長が煙幕や砲撃を要請する仕組みがあります。
- 現在は9マップで運用しています。ハーゲンタール基地は12月25日にLabWLM本人のオンラインホストでプレイを確認しました。

[9マップ一覧](maps/README.md)

## ダウンロード

| 目的 | 必要なもの |
| --- | --- |
| TOKAIで遊ぶ | ゲーム内検索コード `19xfn` |
| 自分のPortalで遊ぶ | [9マップ導入パック（ZIP）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220-9maps-complete/TOKAI-Conquest-ver261220-9maps-Complete-Pack.zip)：TOKAIルールファイル・9マップ・サーバー設定の導入案内 |
| ゲームやマップを改変する | [MAP PACK v1.2.0（マップ編集用）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip)・[開発者向けガイド](docs/Portal-Guide-JA.md) |

導入パック1つに必要なルールファイル・対応マップ・設定案内をまとめています。マップだけでの実戦利用はおすすめしません。既知の課題が残っているため、[公開時の注意事項](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete)をご確認ください。

## 自分のPortalで遊ぶには

1. 9マップ導入パックをダウンロードして展開します。
2. [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences)で自分のゲームを作り、同梱ファイルと設定案内に従って導入します。
3. 保存してから、まず試験用のゲームをホストして動作を確認します。

詳しい取り込み方法やマップ編集、開発資料は[Portalエディター・開発者向けガイド](docs/Portal-Guide-JA.md)にまとめています。

## 現在の課題

開幕・途中参加時のチーム振り分け、手動でのチーム変更、砲撃のダメージ、勝敗判定・終了表示、オペレーション・メトロのチケット減少に課題が残っています。[詳しい確認状況](docs/Known-Issues-JA.md)

## 更新履歴

- **TOKAIルールファイル（12月22日）：** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220)を正式公開。
- **導入パック（12月26日）：** [9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete)を注意事項付きで公開。
- **マップ（12月26日）：** [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)を公開。9マップと編集用ファイルを収録。
- [過去のリリース・更新履歴](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)

## クレジット・ライセンス

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- [Custom Conquest TemplateのTypeScript移植](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のライセンスと著作権表示を保持しています。第三者の著作物には各利用条件が適用されます。
