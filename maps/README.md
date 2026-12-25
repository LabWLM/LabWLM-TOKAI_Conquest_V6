# TOKAI Conquest ver261220 の最新9マップ配置データ

[MAP PACK v1.2.0（9マップ・Godot編集データ）をダウンロード](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) · [リリースノート](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)

[配置ファイル一覧](layouts/) · [SHA-256](layouts/SHA256.txt) · [日本語名・内部ID一覧（TSV）](layouts/LAYOUTS.tsv)

Dev36の配置を基に6面を更新し、9面目にハーゲンタール基地を追加しました。下表は2026年12月24日に保存された正式9マップ版（ver261220）の公式エクスポートと照合した実際の登録順です。全9点の配置ファイルのバイト列が一致しています。日本語名は2026年12月25日に日本語Portalのマップローテーション画面で直接確認し、SDK 2.1.3の内部IDと照合しました。Portal で対応するマップを選び、各行の .spatial.json を読み込んでください。個別に保存する場合は GitHub の「Download raw file」を使用します。

| 順番 | 日本語マップ名（Portal表示） | 内部マップID | Portal投入用 |
| ---: | --- | --- | --- |
| 1 | リベレーションピーク | MP_Capstone | [Lab_MP_Capstone_1.6.spatial.json](layouts/Lab_MP_Capstone_1.6.spatial.json) |
| 2 | ベガス・ストリップ | MP_Paradise | [Lab_MP_Paradise_1.3.spatial.json](layouts/Lab_MP_Paradise_1.3.spatial.json) |
| 3 | カイロ・バザール | MP_Plaza | [Lab_MP_Plaza_1.1.spatial.json](layouts/Lab_MP_Plaza_1.1.spatial.json) |
| 4 | エンパイア・ステート | MP_Aftermath | [Lab_MP_Aftermath_1.3.spatial.json](layouts/Lab_MP_Aftermath_1.3.spatial.json) |
| 5 | カイロ包囲戦 | MP_Abbasid | [Lab_MP_Abbasid_2.2.4.spatial.json](layouts/Lab_MP_Abbasid_2.2.4.spatial.json) |
| 6 | イーストウッド | MP_Eastwood | [Lab_mp_eastwood_1.3.spatial.json](layouts/Lab_mp_eastwood_1.3.spatial.json) |
| 7 | イベリア攻勢 | MP_Battery | [Lab_MP_Iberian_1.3.spatial.json](layouts/Lab_MP_Iberian_1.3.spatial.json) |
| 8 | BELLUM1988のオペレーション・メトロ | MP_Aftermath_Portal | [Lab_MP_Metro_1.0.spatial.json](layouts/Lab_MP_Metro_1.0.spatial.json) |
| 9 | ハーゲンタール基地 | MP_Subsurface | [Lab_MP_Subsurface_1.0.spatial.json](layouts/Lab_MP_Subsurface_1.0.spatial.json) |

## ハーゲンタール基地 v1.0

[C拠点の入口と補給位置](Hagental-C.png) · [迂回路と追加遮蔽](Hagental-Bypass-1.0.png) · Andy V16.1 の5拠点版を使用。ハーゲンタール基地を含む正式9マップ版に対応した script.ts と strings.json を併用してください。今回のマップ更新ではブランチの src/script.ts と src/strings.json を変更していません。従来の8面向け公開ソースと新しい9面の配置を未確認のまま混在させないでください。

A・B・D・E は旗から水平約1.5〜1.6mに各1箱。Cは中央の瓦礫を避け、旗から水平約8.6mの両側で防壁の内側に各1箱。Cの外周はコンクリート壁とヘスコ防壁で囲み、通常入口4か所（主通路2、側道2、各幅約3m）と土嚢の副入口2か所（高さ約1.2m）を設けました。図の黄色は通常進入、橙色は乗り越え想定です。占領範囲は変更していないため、外壁の外にも判定が残る部分があります。側道の入口付近には約0.65mの下り段差があります。Cの要塞部分は180度回転対称です。北・南の迂回路には地形に合わせ、各3組（各6基、計12基）のヘスコ防壁を追加しました。迂回路図の線は推定経路です。標準BOTの通行は実機未確認です。煙幕と砲撃は使用禁止です。実機で補給操作、通行、射線、赤字表示を確認してください。

## Dev37 の変更

HQに追加登録した既存の兵器スポナーは両軍合計34基です。下表は各陣営の登録数です。車種・座標・自動スポーン・再出現時間は変更していません。

| マップ | 片軍の追加数 | 車種 |
|---|---:|---|
| Abbasid | 3 | 戦車、IFV 2台 |
| Capstone | 6 | 戦車、IFV、対空戦車、ヘリ、固定翼機2機 |
| Eastwood | 5 | 戦車、IFV、対空戦車、ヘリ2機 |
| Iberian | 2 | 戦車、IFV |
| Plaza | 1 | IFV |

- ParadiseはHQの既存登録を各10基とも維持し、E屋上の追加床だけを除去しました。軽輸送車やバイクを含め、自動スポーンも有効です。
- CapstoneはAに近いTeam1のA出撃地点8か所を地形の陰に移しました。Team2の出撃地点とDの対空車両は従来どおりです。
- PlazaのTeam2の名前にLeopardを含むスポナーは実際の車種がFlyer60のため登録対象外です。AftermathとMetroには車両スポナーがありません。
- 実機では開幕の無人車両の配置、出撃画面での選択、破壊後の再出現を別々に確認してください。HQへの登録だけでは車種ごとの表示や搭乗可否を保証できません。

このディレクトリはPortal投入用の配置資料です。2026年12月26日公開の[MAP PACK v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0)には同じ9面のSpatial JSONとGodot編集用TSCNを収録しています。Godotで編集するには公式Portal SDK 2.1.3.0（Godot 4.6.3）とSDKアセットを別途用意してください。TOKAIルールファイル、ゲーム本体の地形や建物、サーバー設定は含みません。TSCNのSDK再出力を照合済みですが、新たな実機試験は未実施です。

## 旧版の資料

TOKAI Conquest 2.4.0と2.5.0の手動Release ZIPには、同一内容の7組のMAPファイルが収録されています。各組は、Portalアップロード用の `.spatial.json` とGodot編集用の `.tscn` です。

## 旧版の静的比較資料 / Historical static comparison

下の比較表と各詳細ページには旧版のバージョン・ファイル名を記載しています。現在の配布ファイル名・版は冒頭の9マップ一覧を参照してください。

各詳細ページの比較ラベルは **比較に使用したAndy加工用TSCN（SDK 1.4.1収録）** です。比較対象はSDK 1.4.1収録ディレクトリにあるAndy加工用TSCNであり、別に配布されたAndy V12一式ではありません。同一内容のTSCNはSDK 1.4.2にも収録されています。また、SDK収録ディレクトリには対応する `.spatial.json` がありません。

このため、各ページの「基準データからの変更」はTSCNで確認できる静的構造差だけを記載します。実機上の効果や変更意図を示すものではなく、実行時事象を説明するものでもありません。Andy基準との比較と、過去のTOKAI版から現行版への比較は別項目にしています。

On each map page, the baseline is the Andy editing TSCN included with SDK 1.4.1. This is not the separate Andy V12 package; the same TSCN is also included with SDK 1.4.2, and the SDK directories contain no matching spatial JSON. The listed changes are static TSCN structure differences only; they do not claim gameplay effects or intent and do not explain runtime behavior. Historical TOKAI comparisons are listed separately.

| マップ | 内部名 | 版 | 拠点 | 案内 |
| --- | --- | --- | --- | --- |
| Abbasid | `MP_Abbasid` | 2.2.3 | A～E（5拠点） | [詳細](abbasid.md) |
| Aftermath | `MP_Aftermath` | 1.2 | A～E（5拠点） | [詳細](aftermath.md) |
| Capstone | `MP_Capstone` | 1.5 | A～F（6拠点） | [詳細](capstone.md) |
| Eastwood | `MP_Eastwood` | 1.2 | A～E（5拠点） | [詳細](eastwood.md) |
| Iberian（イベリア攻勢） | `MP_Battery` | 1.2 | A～E（5拠点） | [詳細](iberian.md) |
| Metro | `MP_Aftermath_Portal` | 1.0 | A～C（3拠点） | [詳細](metro.md) |
| Plaza（カイロ・バザール） | `MP_Plaza` | 1.0 | A～E（5拠点） | [詳細](plaza.md) |

## 共通の導入方法

1. 使用するマップの `.spatial.json` を対応するPortal MAPへアップロードします。
2. Script Managerで、使用する版の基幹 `.ts` をインポートします。
3. 続けて、同じ版の `.Strings.json` をインポートします。
4. 3ファイルが揃ったことを確認して保存します。

保存完了前にホストしないでください。`.tscn` はGodot編集用であり、Portalへはアップロードしません。異なる版の基幹ファイル、異なるマップの組、または過去のSeven Map Packの組を混在させないでください。

2.4.0は静的検証に合格していますが、公開時に新規の実機試験セッションは実施していません。2.5.0の実機試験では、Capstoneの拠点A～FとIberianが合格しています。残る5マップは、前のマップの戦闘エリア、境界、HQが次のマップへ残るサーバー側のマップローテーション事象により、`TEST ENVIRONMENT BLOCKED / SUSPENDED`です。これは各マップまたは2.5.0の機能不合格とは判定していません。静的検証の合格は、実機試験の合格を意味しません。

## English summary

The v2.4.0 and v2.5.0 manual Release ZIPs contain the same seven MAP pairs. Upload one matching `.spatial.json` to the Portal MAP, then import the same-version TypeScript and Strings JSON files. `.tscn` files are for Godot editing only. Do not mix versions, MAP pairs, or the historical Seven Map Pack with this set.

v2.4.0 passed static validation, but no new runtime session was performed at publication. For v2.5.0, runtime testing passed for Capstone objectives A–F and Iberian. Testing of the other five maps is `TEST ENVIRONMENT BLOCKED / SUSPENDED` by the documented server-side map-rotation carry-over condition, not by a confirmed functional failure of those maps or v2.5.0. Static validation does not equal runtime approval.

[トップページ](../README-JP.md) / [Landing page](../README.md) / [2.4.0 Release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) / [2.5.0 Release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0)
