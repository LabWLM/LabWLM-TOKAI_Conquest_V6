# TOKAI Conquest V6

日本語 | [English](README.md#english)

## TOKAI Conquestとは？

Battlefield 6 Portalで遊べるカスタム・コンクエストです。拠点を占領し、長く守るほど、相手のチケットを減らす効果が大きくなります。

**遊ぶだけなら、ゲーム内のPortalで `19xfn` を検索してください。ダウンロードは不要です。**

GitHubの最新正式版は [ver261228](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) です。Portalの審査中はゲーム内に旧版が表示されることがあります。

[現在の課題](#現在の課題) · [更新履歴](#更新履歴) · [詳しい仕様と導入手順](docs/Portal-Guide-JA.md)

## 主な特徴

- **32対32のコンクエスト**　各軍1,500チケット、制限時間45分。標準BOTが空席を補います。
- **拠点の防衛**　拠点の価値は保持時間とともに上がり、180秒で最大になります。
- **分隊長支援**　分隊で獲得したポイントを使い、煙幕や砲撃を要請できます。地下のハーゲンタール基地ではどちらも使用できません。
- **9マップ**　リベレーションピーク、ベガス・ストリップ、ハーゲンタール基地の順に始まります。[全マップの順番と配置図](maps/README.md)

## プレイガイド（ver261228）

[![TOKAI CONQUEST 19xfn プレイガイド｜基本ルール・チーム移動・補給・分隊支援](docs/images/tokai-conquest-19xfn-ver261228-1440.png)](docs/images/tokai-conquest-19xfn-ver261228.png)

[高解像度版を開く（4,320 × 3,240 px）](docs/images/tokai-conquest-19xfn-ver261228.png)

## ダウンロード

| 目的 | 必要なもの |
| --- | --- |
| TOKAIで遊ぶ | ゲーム内検索コード `19xfn` |
| 自分のPortalに導入する・旧8マップ版から更新する | [9マップ導入パック（ZIP）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/TOKAI-Conquest-ver261228-9maps-Complete-Pack.zip)。ゲームルール、表示文字列、9面の配置、設定案内、編集用シーンを収録 |
| ver261220の9マップ版から更新する | [ルール更新用ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/tokai-conquest-ver261228-source.zip)。9面の配置はそのまま使えます |
| マップを編集する | [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) · [開発者向けガイド](docs/Portal-Guide-JA.md) |

## 自分のPortalで遊ぶには

1. 上のZIPを展開し、[Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences)でカスタムモードを開きます。新規導入時と旧8マップ版からの更新時は9面の配置を取り込みます。どの場合もハーゲンタール基地を3番目にします。
2. スクリプトマネージャーで同じ版の `script.ts` と `strings.json` を一緒に取り込みます。
3. 各軍32人、標準BOTの穴埋め、「カスタムロジックでチームを割り当てる」ONを確認します。
4. 下記の装備制限を設定して保存し、非公開の試合で動作を確認します。

> **配布後に追加した設定**　「兵科専用武器」をONにし、両軍で突撃兵の榴弾ランチャー「M320A1 HE」のみ使用禁止にします。この2項目はZIPの設定資料に含まれません。[設定の詳細](docs/Portal-Guide-JA.md#装備制限)

## 現在の課題

| 項目 | ver261228での状況 |
| --- | --- |
| 開幕シャッフル・途中参加 | 空席を使って順次移動します。両軍とも満員のままでは移動できません。大人数での初出撃後の所属は要確認です。 |
| HQでの手動チーム変更 | 自軍のチケットが相手より多く、移動先に空席がある場合に申請できます。案内と所属確認を改善しました。実機での操作結果は未確認です。 |
| 砲撃のダメージ | 8面でダメージ処理を模擬確認しました。各面で実際に体力が減るかは未確認です。 |
| 勝敗判定・終了表示 | 最終チケットを照合し、BF6標準画面に統一しました。実戦での勝者表示と次戦への移行は要確認です。 |
| メトロのチケット減少 | 3拠点の識別を改善しました。減算係数は従来どおりで、試合が長引く症状の解消は未確認です。 |

[既知の問題の詳細・旧版の症状・検証結果](docs/Known-Issues-JA.md)

## 更新履歴

- **2026年12月28日**　[ver261228](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) を正式リリース。開幕シャッフル、途中参加、手動移動、砲撃、拠点判定と終了処理を更新。ハーゲンタール基地を3番目に変更。同日、Portalの装備制限を追加申請。
- **2026年12月26日**　[旧9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete) と [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0) を公開。
- **2026年12月22日**　[ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) を正式リリース。当時は8マップ構成。

[詳しい変更履歴](CHANGELOG.md) · [過去のリリース一覧](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)

## クレジット・ライセンス

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- [Custom Conquest TemplateのTypeScript移植](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のライセンスと著作権表示を保持しています。第三者の著作物には各利用条件が適用されます。

---

## English

[日本語](README-JP.md)

### What is TOKAI Conquest?

TOKAI Conquest is a custom Conquest mode for Battlefield 6 Portal. Capture objectives and defend them to increase their value.

**Search Portal for `19xfn` to play. No download is needed.** The [latest GitHub release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) is ver261228. Portal may show the previous version during review.

### Features

- Two teams of 32, standard bot backfill, 1,500 tickets per side and a 45-minute time limit.
- Objective value increases over the first 180 seconds of control.
- Squad leaders can spend points on smoke and artillery, except on Hagental Base.
- [Nine maps](maps/README.md), with Hagental Base third in the rotation.

### Downloads

| Your goal | What you need |
| --- | --- |
| Play TOKAI | Search Portal for `19xfn` |
| Install or upgrade from eight maps | [Nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/TOKAI-Conquest-ver261228-9maps-Complete-Pack.zip) |
| Upgrade from the nine-map ver261220 pack | [Rules update](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/tokai-conquest-ver261228-source.zip) |
| Edit maps | [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) · [Developer guide](docs/Portal-Guide-EN.md) |

### How to start your own game

1. Follow the [installation guide](docs/Portal-Guide-EN.md). Import the matching rules and strings, and move Hagental Base to third.
2. Set two teams of 32, standard bot backfill and custom team assignment ON.
3. Enable class-locked weapons and disable only the M320A1 HE launcher for both teams. These settings were added after the ZIPs were published. Save and host a private test.

### Known issues

Full teams cannot exchange players. Check first deployment after a late join, HQ transfers, artillery damage, final scores and ticket loss on Operation Metro in online matches. [Symptoms, changes and outstanding checks](docs/Known-Issues-EN.md)

### Updates

- **December 28, 2026** — [ver261228](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) updates team transfers, artillery, objective detection, round endings and map order. The Portal equipment settings were submitted separately.
- **December 26** — [Nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete) and [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0).
- **December 22** — [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) for the original eight-map setup.

[All releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)

### Credits and license

TOKAI Conquest V6 — LabWLM. Conquest Template V16.1 — ViperStudiosAndy / andy6170. [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing license and copyright notice are retained. Third-party works remain subject to their own terms.
