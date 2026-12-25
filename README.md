# TOKAI Conquest V6

日本語 | [English](README.md#english)

## TOKAI Conquestとは？

Battlefield 6 Portalで遊べるカスタム・コンクエストです。拠点を占領するだけでなく、長く守ることにも価値を持たせ、分隊で協力して勝利を目指すゲームモードです。

**遊ぶだけなら、ゲーム内Portalで `19xfn` を検索してください。ダウンロードは不要です。**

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
| 自分のPortalで遊ぶ | [ゲーム本体 ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) ＋ [MAP PACK v1.1.0（9マップ）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) |
| ゲームやマップを改変する | [Portalエディター・開発者向けガイド](docs/Portal-Guide-JA.md) |

自分のPortalで動かすには、ゲーム本体と対応するマップの両方が必要です。マップだけでの実戦利用はおすすめしません。組み合わせは[導入ガイド](docs/Portal-Guide-JA.md#導入使い方)で確認してください。

## 自分のPortalで遊ぶには

1. 使用するファイルをダウンロードして展開します。
2. [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences)で自分のゲームを作り、対応するファイルを取り込みます。
3. 保存してから、まず試験用のゲームをホストして動作を確認します。

詳しい取り込み方法やマップ編集、開発資料は[Portalエディター・開発者向けガイド](docs/Portal-Guide-JA.md)にまとめています。

## 現在の課題

開幕・途中参加時のチーム振り分け、手動でのチーム変更、砲撃のダメージ、勝敗判定・終了表示、オペレーション・メトロのチケット減少に課題が残っています。[詳しい確認状況](docs/Portal-Guide-JA.md#何ができるか)

## 更新履歴

- **ゲーム本体（12月22日）：** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220)を正式公開。
- **マップ（12月26日）：** [MAP PACK v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0)を公開。ハーゲンタール基地を追加し、全9マップに。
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
| Run your own experience | [Game rules ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) + [Map Pack v1.1.0 (nine maps)](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.1.0/tokai-conquest-nine-map-pack-v1.1.0.zip) |
| Edit the rules or maps | [Portal editor and developer guide](docs/Portal-Guide-EN.md) |

To run TOKAI in your own experience, you need both the game rules and matching maps. Using the maps alone in a match is not recommended. Check compatibility in the [installation guide](docs/Portal-Guide-EN.md#installation).

### How to start your own game

1. Download and extract the matching files.
2. Create your own experience at [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences) and import the files.
3. Save first, then host a test match to check that it works.

See the [Portal editor and developer guide](docs/Portal-Guide-EN.md) for detailed instructions.

### Known issues

Opening and late-join team balancing, manual team changes, artillery damage, match results and end screens, and ticket loss on Operation Metro still have issues. See the [detailed status](docs/Portal-Guide-EN.md#features-and-limitations).

### Updates

- **Game rules (Dec 22):** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220), official release.
- **Maps (Dec 26):** [Map Pack v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0), adding Hagental Base for nine maps in total.
- [All releases and past updates](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases).

### Credits and license

TOKAI Conquest V6 — LabWLM; Conquest Template V16.1 — ViperStudiosAndy / andy6170; [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing license and copyright notice are retained; third-party works remain subject to their own terms.
