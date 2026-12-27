# TOKAI Conquest V6 · ver261228

日本語 | [English](README.md#english)

**遊ぶには、Battlefield 6 のPortalで `19xfn` を検索してください。** ダウンロードは不要です。参加時にエクスペリエンス名の末尾でバージョンを確認できます。

TOKAI Conquestは、拠点を長く守るほど有利になる32対32のコンクエストです。各軍1,500チケット、制限時間45分。空席には標準BOTが入り、分隊長は分隊ポイントを使って煙幕や砲撃を要請できます。

## ver261228 の変更点

- **チーム分け**　試合開始前から開幕15秒にかけて、空席を使って人間プレイヤーを順次振り分けます。最初から32対32が続く場合は入れ替わりません。
- **途中参加と手動移動**　空席待ちや所属確認中の案内を追加しました。HQのチーム変更地点では4m以内でチケット差による移動可否が分かります。
- **分隊長の砲撃**　範囲ダメージ処理をカイロ包囲戦から使用可能な全8面に拡大しました。ハーゲンタール基地では砲撃と煙幕を使えません。
- **試合進行**　マップ切替時の拠点判定と終了時のチケット照合を見直し、BF6標準の結果画面に統一しました。
- **マップ順**　リベレーションピーク → ベガス・ストリップ → **ハーゲンタール基地** の順で始まります。

[変更履歴](CHANGELOG.md) · [9マップ一覧と配置図](maps/README.md) · [検証結果と制限](docs/Known-Issues-JA.md)

## 自分のPortalに導入する

| 利用状況 | ダウンロード | 作業 |
| --- | --- | --- |
| 新規導入・旧8マップ版から更新 | [9マップ導入パック](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/TOKAI-Conquest-ver261228-9maps-Complete-Pack.zip) | ルール、9面の配置、設定ガイド、編集用Godotシーンを収録 |
| ver261220の9マップ版を導入済み | [ルール更新用ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/tokai-conquest-ver261228-source.zip) | ルール2点を同時に更新し、ハーゲンタール基地を3番目に移動。配置の再取込は不要 |

[Portalエディター](https://portal.battlefield.com/bf6/ja-jp/experiences)のスクリプトマネージャーで `script.ts` と `strings.json` を取り込みます。2陣営各32人、標準BOTの穴埋め、**「カスタムロジックでチームを割り当てる」ON** を確認してください。

[導入・編集の手順](docs/Portal-Guide-JA.md) · [正式リリースと照合用ハッシュ](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228) · [過去の配布物](releases/README.md)

## クレジット・ライセンス

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- [Custom Conquest TemplateのTypeScript移植](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のライセンスと著作権表示を保持しています。第三者の著作物には各利用条件が適用されます。

---

## English

[日本語](README-JP.md)

Search for **`19xfn`** in Battlefield 6 Portal to play. Check the version in the experience name. Each side starts with 1,500 tickets in a 45-minute, 32v32 round. Holding objectives increases their value. Squad leaders can request smoke and artillery.

### What's new in ver261228

- Players can move into open slots before the start and during the opening 15 seconds. Two full teams cannot swap players. Late joiners and players at HQ get clearer team transfer messages.
- Artillery now requests area damage on all eight eligible maps. Smoke and artillery remain disabled on Hagental Base, which moves from ninth to third in the rotation.
- Objective detection and final ticket checks have been revised. The game uses the standard BF6 results screen.

### Downloads

For a new installation or an upgrade from eight maps, use the [nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/TOKAI-Conquest-ver261228-9maps-Complete-Pack.zip). If you already run the nine-map ver261220 pack, download the [rules update](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/tokai-conquest-ver261228-source.zip), import both files and move Hagental Base to third place. Enable custom team assignment and standard bot backfill for two teams of 32.

[Installation guide](docs/Portal-Guide-EN.md) · [Test coverage and limitations](docs/Known-Issues-EN.md) · [Release notes](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261228)

### Credits and license

TOKAI Conquest V6 — LabWLM. Conquest Template V16.1 — ViperStudiosAndy / andy6170. [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](LICENSE)). The existing license and copyright notice are retained. Third-party works remain subject to their own terms.
