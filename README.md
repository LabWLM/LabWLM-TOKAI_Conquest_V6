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

---

## English

[日本語](README-JP.md)

### What is TOKAI Conquest?

A custom Conquest mode for Battlefield 6 Portal. Holding objectives matters as well as capturing them, and squads can work together to win.

**To play, search for `19xfn` in Portal. No download is needed.**

[Detailed features and installation instructions](docs/Portal-Guide-EN.md)

### Features

- Holding objectives for longer changes how strongly they affect enemy tickets.
- Built-in bots fill empty player slots.
- Squads earn points that their leaders can use to request smoke or artillery support.
- The game currently runs nine maps. LabWLM confirmed that Hagental Base was playable in an online hosted match on December 25.

[Map list](maps/README.md)

### Downloads

| Your goal | What you need |
| --- | --- |
| Play TOKAI | Search Portal for `19xfn` |
| Run your own experience | [Nine-map setup pack (ZIP)](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220-9maps-complete/TOKAI-Conquest-ver261220-9maps-Complete-Pack.zip) — TOKAI rules files, nine maps and server setup instructions |
| Edit the rules or maps | [Map Pack v1.2.0 (map editing)](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) · [Portal editor and developer guide](docs/Portal-Guide-EN.md) |

The setup pack contains the rules, matching maps and server setup instructions. Using the maps alone in a match is not recommended. Known issues remain; read the [release notes and cautions](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete).

### How to start your own game

1. Download and extract the nine-map setup pack.
2. Create your own experience at [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences) and follow the included files and setup instructions.
3. Save first, then host a test match to check that it works.

See the [Portal editor and developer guide](docs/Portal-Guide-EN.md) for detailed instructions.

### Known issues

Opening and late-join team balancing, manual team changes, artillery damage, match results and end screens, and ticket loss on Operation Metro still have issues. See the [detailed status](docs/Known-Issues-EN.md).

### Updates

- **TOKAI rules (Dec 22):** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220), official release.
- **Setup pack (Dec 26):** [Nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete), released with cautions.
- **Maps (Dec 26):** [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0), including nine maps and editable scene files.
- [All releases and past updates](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases).

### Credits and license

TOKAI Conquest V6 — LabWLM; Conquest Template V16.1 — ViperStudiosAndy / andy6170; [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing license and copyright notice are retained; third-party works remain subject to their own terms.
