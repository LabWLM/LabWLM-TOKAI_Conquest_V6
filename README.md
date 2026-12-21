# TOKAI Conquest V6 · Portal ver261220

Battlefield 6 Portal で公開中の **TOKAI_Server_JPN CustomConquest ver261220**（コード `19xfn`）のソースです。

- [script.ts](src/script.ts) — ゲームルール
- [strings.json](src/strings.json) — 同じ版の表示文字列

この2ファイルは公式エクスポートに含まれる原本です。8マップの配置データとサーバー設定は含まれないため、この2ファイルだけでは公開環境を再現できません。

## 主な仕様

- 各陣営1,500チケットで開始します。BOTは標準の穴埋めを使用します。
- 開幕時に人間プレイヤーのシャッフルを試み、途中参加時は人間の人数差を基に所属を調整します。
- 手動のチーム移動は、自軍の残りチケットが相手より多い場合に申請できます。
- 分隊長は分隊ポイントを使って煙幕（1,500 pt）または砲撃（5,000 pt）を要請できます。

## 既知の制約

両チームがBOTを含めて満員の場合、開幕シャッフルで予定したチーム移動がすべて失敗することがあります。移動先が満員の場合、手動移動で出撃を解除してもチームが変わらないことがあります。途中参加時の振り分けも、出撃前に完了するとは限りません。

## クレジット

- TOKAI Conquest V6 — LabWLM
- Conquest Template V16.1 — ViperStudiosAndy / andy6170
- Andy氏のビジュアルスクリプトをTypeScriptに移植した[Custom Conquest Template](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice（[MIT License, Copyright (c) 2025 PlumRice](LICENSE)）

既存のMITライセンスと著作権表示を保持しています。第三者の著作物にはそれぞれの利用条件が適用されます。
