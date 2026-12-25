# TOKAI Conquest — development candidate ver261220 nine-map Integrated Fix r2

**Development/test candidate only. Not a production release; online engine behavior has not been verified.**

TOKAI Conquest is a custom Conquest mode for Battlefield 6 Portal. This isolated development branch combines fixes based on the saved nine-map standard-BOT rules. It is not the experimental Dev37 ruleset and does not modify the production branch or releases.

[Production information](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [Japanese README](README-JP.md) · [Detailed audit (Japanese)](docs/Review-JA.md)

- [Standard-BOT script.ts](01_Portalアップロード用/標準BOT_通常用/script.ts) and [strings.json](01_Portalアップロード用/標準BOT_通常用/strings.json): generated candidate pair.
- [Separated source modules](02_ソースコード/), [build tools](92_ビルドツール/), [tests](91_自動テスト/).
- [Nine matching map files](docs/Maps-JA.md), and [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0) for Godot editing.

The candidate improves team assignment and transfer checks, final score confirmation, standard result presentation, recovery from stale Metro layout identity, and an existing game-only support-map restriction. It does not solve human exchanges on a full 32:32 roster. Physical interaction callbacks, standard result visuals, Metro runtime behavior and support effects still need online validation. Persistent SDK score faults cannot guarantee a verified winner.

**Offline results:** 435 standard-BOT cases, ten simulated 64-player 45-minute rounds and 10/10 independent re-audit checks passed. The custom-BOT profile passed strict typing and dependency checks only; no custom generated release is included.

Use a separate unpublished test experience with matching rules, strings, maps and server settings. Do not use this candidate on the production experience before live verification. Installing the maps alone is not recommended.

Build with Node.js 24 LTS, the official Portal SDK 2.1.3.0 supplied separately, and bundled TypeScript 5.9.3:

    $env:PORTAL_SDK = "<path to official Portal SDK 2.1.3.0>"
    node 92_ビルドツール/build.cjs verify standard
    node 92_ビルドツール/build.cjs check custom

After editing the sources, run the standard build instead of comparing against the r2 release hashes.

2026-12-26: r2 fixes the independently reproduced two-team score write/readback race and stale map-identity recovery; r1 combined the earlier fixes.

[MIT license](LICENSE) · [SHA-256 manifest](SHA256.txt)
