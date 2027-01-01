# TOKAI Conquest V6

日本語 | [English](README.md#english)

## TOKAI Conquestとは？

Battlefield 6 Portalで遊べるカスタム・コンクエストです。拠点を占領し、長く守るほど、相手のチケットを減らす効果が大きくなります。

**遊ぶだけなら、ゲーム内のPortalで `19xfn` を検索してください。ダウンロードは不要です。**

GitHubの最新正式版は [ver270102](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102) です。Portalの審査中はゲーム内に旧版が表示されることがあります。

[現在の課題](#現在の課題) · [更新履歴](#更新履歴) · [詳しい仕様と導入手順](docs/Portal-Guide-JA.md)

## 主な特徴

- **32対32のコンクエスト**　各軍1,500チケット、制限時間45分。標準BOTが空席を補います。
- **拠点の防衛**　拠点の価値は保持時間とともに上がり、180秒で最大になります。
- **分隊長支援**　補給箱、煙幕、装甲輸送車、砲撃、JB-2を分隊ポイントで要請できます。
- **9マップ**　リベレーションピーク、ベガス・ストリップ、ハーゲンタール基地の順に始まります。[全マップの順番と配置図](maps/README.md)

## 分隊支援の使い方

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

[旧版のプレイガイド画像（ver261228）](docs/images/tokai-conquest-19xfn-ver261228.png) の支援操作は旧仕様です。

## ダウンロード

| 目的 | 必要なもの |
| --- | --- |
| TOKAIで遊ぶ | ゲーム内検索コード `19xfn` |
| 自分のPortalに導入する・旧8マップ版から更新する | [9マップ導入パック（ZIP）](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/TOKAI-Conquest-ver270102-9maps-Complete-Pack.zip)。ゲームルール、表示文字列、9面の配置、設定案内、編集用シーンを収録 |
| ver261228・ver261220の9マップ版から更新する | [ルール更新用ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/tokai-conquest-ver270102-source.zip)。9面の配置はそのまま使えます |
| マップを編集する | [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) · [開発者向けガイド](docs/Portal-Guide-JA.md) |

## 自分のPortalで遊ぶには

1. 上のZIPを展開し、[Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences)でカスタムモードを開きます。新規導入時と旧8マップ版からの更新時は9面の配置を取り込みます。どの場合もハーゲンタール基地を3番目にします。
2. スクリプトマネージャーで同じ版の `script.ts` と `strings.json` を一緒に取り込みます。
3. 各軍32人、標準BOTの穴埋め、「カスタムロジックでチームを割り当てる」ONを確認します。
4. 下記の装備制限を設定して保存し、非公開の試合で動作を確認します。

> **装備制限**　「兵科専用武器」をONにし、両軍で突撃兵の榴弾ランチャー「M320A1 HE」だけを使用禁止にします。[設定の詳細](docs/Portal-Guide-JA.md#装備制限)

## 現在の課題

| 項目 | ver270102での状況 |
| --- | --- |
| 開幕シャッフル・途中参加 | 空席を使って順次移動します。両軍とも満員のままでは移動できません。大人数での初出撃後の所属は要確認です。 |
| HQでの手動チーム変更 | 自軍のチケットが相手より多く、移動先に空席がある場合に申請できます。案内と所属確認を改善しました。実機での操作結果は未確認です。 |
| 砲撃・勝敗表示・追加支援 | 試験版で動作確認。通常価格での統合後はオフライン検査までです。 |
| JB-2 | ダメージ処理に比べて着弾時の演出が小さく、次回の改善対象です。 |
| メトロのチケット減少 | 3拠点の識別を改善しました。減算係数は従来どおりで、試合が長引く症状の解消は未確認です。 |

[既知の問題の詳細・旧版の症状・検証結果](docs/Known-Issues-JA.md)

## 更新履歴

- **2027年1月2日**　[ver270102](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102)　勝敗表示を補正し、支援3種と砲撃の戦果表示を追加。[開発版/Dev40](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Dev40) も更新。
- **2026年12月28日**　[ver261228](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) を正式リリース。開幕シャッフル、途中参加、手動移動、砲撃、拠点判定と終了処理を更新。ハーゲンタール基地を3番目に変更。同日、Portalの装備制限を追加申請。
- **2026年12月26日**　[旧9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete) と [MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0) を公開。
- **2026年12月22日**　[ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) を正式リリース。当時は8マップ構成。

[詳しい変更履歴](CHANGELOG.md) · [過去のリリース一覧](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)

## クレジット・ライセンス

- TOKAI Conquest V6 — LabWLM
- [petra（marituki）](https://github.com/marituki/-modified-by-petra-LabWLM-TOKAI_Conquest_V6/commit/e458bc6c475abcfcd15b11aecbd29625edba6136) — 勝敗表示の補正、補給箱投下、装甲輸送車投下、JB-2の実装をもとにLabWLMが統合。
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- [Custom Conquest TemplateのTypeScript移植](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のライセンスと著作権表示を保持しています。第三者の著作物には各利用条件が適用されます。

---

## English

[日本語](README-JP.md)

### What is TOKAI Conquest?

TOKAI Conquest is a custom Conquest mode for Battlefield 6 Portal. Capture objectives and defend them to increase their value.

**Search Portal for `19xfn` to play. No download is needed.** The [latest GitHub release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102) is ver270102. Portal may show the previous version during review.

### Features

- Two teams of 32, standard bot backfill, 1,500 tickets per side and a 45-minute time limit.
- Objective value increases over the first 180 seconds of control.
- Squad leaders can request supply crates, smoke, armored transports, artillery and JB-2.
- [Nine maps](maps/README.md), with Hagental Base third in the rotation.

With Gadget 2 equipped, the squad leader opens the menu with left click. Select a support option with the cursor. Left click when a white dot marks the target. Use Cancel in the menu or right click while aiming to return to first-person view.

A supply crate costs 1,000 squad points and lands after 6 seconds. Smoke costs 1,500 (8 seconds), an armored transport 3,500 (8 seconds), artillery 5,000 (12 seconds to the first of eight shells) and JB-2 10,000 (10 seconds). Only supply crates are available on Hagental Base. Artillery credits the requester and shows a private kill summary after the barrage.

### Downloads

| Your goal | What you need |
| --- | --- |
| Play TOKAI | Search Portal for `19xfn` |
| Install or upgrade from eight maps | [Nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/TOKAI-Conquest-ver270102-9maps-Complete-Pack.zip) |
| Upgrade from the ver261228 or the nine-map ver261220 pack | [Rules update](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/tokai-conquest-ver270102-source.zip) |
| Edit maps | [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) · [Developer guide](docs/Portal-Guide-EN.md) |

### How to start your own game

1. Follow the [installation guide](docs/Portal-Guide-EN.md). Import the matching rules and strings, and move Hagental Base to third.
2. Set two teams of 32, standard bot backfill and custom team assignment ON.
3. Enable class-locked weapons and disable only the M320A1 HE launcher for both teams. Save and host a private test.

### Known issues

Test builds showed both win and loss screens, ammo replenishment, vehicle boarding, JB-2 damage processing and artillery credit. The merged release with regular squad costs passed offline checks. Full online coverage of all nine maps is pending. The small JB-2 effect remains for a future update.

Full teams cannot exchange players. Check first deployment after a late join, HQ transfers, artillery damage, final scores and ticket loss on Operation Metro in online matches. [Symptoms, changes and outstanding checks](docs/Known-Issues-EN.md)

### Updates

- **January 2, 2027** — [ver270102](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver270102) updates round results, squad support and artillery credit. [Development branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Dev40)
- **December 28, 2026** — [ver261228](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) updates team transfers, artillery, objective detection, round endings and map order. The Portal equipment settings were submitted separately.
- **December 26** — [Nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220-9maps-complete) and [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0).
- **December 22** — [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) for the original eight-map setup.

[All releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases)

### Credits and license

TOKAI Conquest V6 — LabWLM. Conquest Template V16.1 — ViperStudiosAndy / andy6170. [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing license and copyright notice are retained. Third-party works remain subject to their own terms.

[petra (marituki)](https://github.com/marituki/-modified-by-petra-LabWLM-TOKAI_Conquest_V6/commit/e458bc6c475abcfcd15b11aecbd29625edba6136) contributed the basis for the result correction, supply crate, armored transport and JB-2. LabWLM adapted these features for TOKAI.
