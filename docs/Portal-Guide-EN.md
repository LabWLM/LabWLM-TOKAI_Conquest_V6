# TOKAI Conquest V6: Portal editor and developer guide

[Home](../README.md#english) | [日本語ガイド](Portal-Guide-JA.md)
## What is TOKAI Conquest V6?

A custom Conquest game mode for Battlefield 6 Portal, designed to reward holding objectives as well as capturing them and to encourage squad cooperation. This repository distributes the published game rules and custom map layouts, so players can join TOKAI and creators can build their own matching Portal experiences.

- **Stable TOKAI rules release:** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220)
- **Latest map data:** [Map Pack v1.2.0 (nine maps)](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0), a separate prerelease.
- **Play TOKAI:** search for `19xfn` in Battlefield 6 Portal. No downloads are needed to join.

The experience now runs nine maps. LabWLM confirmed that Hagental Base was playable during the normal online hosting session on December 25, 2026 (JST). The known game issues below remain.

## Features and limitations

For problems only, see [Known issues](Known-Issues-EN.md).

These are the specifications implemented in the published ver261220 source, not a guarantee that every feature works. The right column distinguishes known behavior and remaining issues, based primarily on the December 25 normal online hosting session and its logs.

| Feature | Implemented specification | Runtime status and known issues |
| --- | --- | --- |
| Conquest and tickets | 1,500 tickets per team, 45-minute time limit, deduction for deaths and objective holding | Basic play confirmed. Slow ticket loss on Operation Metro was reported; a map-identification failure that suppresses deductions was reproduced in simulation, but the real-match cause remains unconfirmed |
| Objective value | Grows to 2 over 180 seconds of holding; difference reflected in ticket deduction and HUD indicators | Specification only; correct deduction and display on all maps not guaranteed |
| Capture / neutralization | 18 / 24-second base settings | Configuration values, not a per-map runtime verdict |
| Standard bots | Portal filler bots, Custom AI disabled in the published source | Published configuration; no guarantee of correct refill under every condition |
| Opening shuffle / late joins | Deployment locked during a 15-second participant collection; attempts to shuffle and balance human players | **Opening shuffle not achieved.** All 16 Team Move requests in the full-team log were rejected. Late-join balancing may not finish before deployment |
| Manual team transfers | Request when your team has more remaining tickets | **Reported unsuccessful.** No manual-input entry recorded in that session's log; cause not established |
| Squad points | Point management and HUD; support requests use points | Implemented specification; not a confirmed full runtime pass for all awards and spending |
| Ammo / match UI | Ammo stations (60-second cooldown), ticket/time UI and scoreboard | Implemented specification; not every resupply or display case individually verified |
| Winner determination / end screen | Determines outcome and displays the end screen | **Issue reported and reproduced in simulation.** Real-match cause not established; custom end-of-round HUD fix is a local candidate only |

Squad leader support:

| Support | Cost (spec) | Delay (spec) | Runtime status |
| --- | ---: | ---: | --- |
| Smoke | 1,500 points | 8 seconds | Specification; not a confirmed runtime pass under all conditions |
| Artillery | 5,000 points | 12 seconds to first impact | **Damage not achieved.** December 25 log: six requests, 48 impact FX, zero damage calls. Fix is a local candidate only |

Artillery is designed to affect friendlies as well; follow in-game warnings. Candidate artillery and custom end-of-round HUD fixes have not been published or validated in-game. The published source passed SDK 2.1.3.0 strict type-checking; neither that check nor simulation proves in-game success. Development-only features are not part of stable-version guarantees.

## Choose what to download

| Your goal | Package |
| --- | --- |
| Join the existing game | Search Portal for `19xfn`; download nothing |
| Use the game rules in your own Portal experience | [Download TOKAI rules ZIP (ver261220)](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261220/tokai-conquest-ver261220-source.zip) — paired TypeScript and Strings, no maps or server settings |
| Use latest map layouts with matching game rules | [Download nine-map ZIP](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/map-pack-v1.2.0/tokai-conquest-nine-map-pack-v1.2.0.zip) — nine Spatial JSON layouts and nine editable Godot TSCN scenes, checksums, name reference, and diagrams; no TOKAI rules, SDK assets or server settings |
| Edit historical seven-map Godot scenes and use matching code | [Historical v2.4.0 release](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0), not the current version |
| Develop or compare source | [Stable branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E6%9C%80%E6%96%B0%E6%AD%A3%E5%BC%8F%E7%89%88) · [Request35 development branch](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E9%96%8B%E7%99%BA%E7%89%88/Request35) · [Source history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) |

Use the distribution ZIP listed under Assets in Releases, not the GitHub-generated Source code archives. The TOKAI rules ZIP is based on the eight-map tag; byte-for-byte equivalence to the TS/Strings used in the current nine-map hosted experience has not been verified. Use a matching TS/Strings/map set. Server settings are separate; downloads alone are not a complete replica of the live experience.

## Installation

1. Extract the intended distribution ZIP and obtain a matching script/strings/layout set.
2. Create or duplicate your own experience in [Battlefield Portal](https://portal.battlefield.com/bf6/ja-jp/experiences). Choose the matching map and upload its `.spatial.json` to the level.
3. In Script Manager, import `script.ts` and its matching `strings.json`.
4. Set team composition and standard bot filling separately. Save only after confirming all imports. Host a test experience after Save completes.
5. To use the Map Pack in a match, obtain matching TS/Strings first, then upload the appropriate `.spatial.json` from `MAP/`. For editing in Godot, use the included `.tscn` scenes with official Portal SDK 2.1.3.0 (Godot 4.6.3) and the required SDK assets, which are not included. TSCN is not a direct Portal upload. The nine Spatial JSON layouts are unchanged from v1.1.0; SDK re-export comparison passed for nine scenes (seven exact, two structurally equivalent). There was no new GUI or online runtime test for this update. See the [release notes](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0).

**Using the layouts alone in live matches is not recommended.** TOKAI ammo boxes, interact points and custom objective behavior depend on matching script logic and object IDs (ObjID). Without that logic, functions such as ammo resupply may not work, and mixing versions can produce unexpected issues. Maintain the script/layout contract when editing maps.

[Map layouts, Japanese names and internal IDs](../maps/README.md) · [Checksums](../maps/layouts/SHA256.txt) · [Layout manifest](../maps/layouts/LAYOUTS.tsv). All nine layouts match the official nine-map export saved December 24, 2026, byte for byte. LabWLM confirmed playable Hagental Base during the December 25 normal online hosting session; this does not establish that every feature on all nine maps has been individually re-tested or that the known game issues are resolved.

## Repository and update history

`src/` holds the original published pair, `maps/` the latest map layouts, and `releases/` the distribution reference. See the [published source snapshot](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/tree/%E5%85%AC%E9%96%8B%E4%BF%9D%E5%AD%98%E7%89%88/ver261220) and [source history](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/source-history/VERSIONS.md) to compare revisions.

- **Dec 26, 2026 (JST):** [Map Pack v1.2.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.2.0) retained the nine Spatial JSON files and added nine editable Godot TSCN scenes. TOKAI rules ver261220 remains the Latest release.
- **Dec 26, 2026 (JST):** [Map Pack v1.1.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.1.0) published independently; the TOKAI rules Latest release remains ver261220. The December 25–26 map-data update revised six layouts, retained two, added Hagental, and added Japanese/internal map names.
- **Dec 22, 2026 (JST):** [ver261220](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/ver261220) stable game rules and strings published.
- **Aug 24, 2026 (JST):** [v2.5.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.5.0) provisional native Objective HUD release; [v2.4.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.4.0) historical stable ticket/night updates with seven maps; [Map Pack v1.0.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/map-pack-v1.0.0) seven Spatial JSON/TSCN pairs for v2.3.0; [v2.3.0](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/tag/v2.3.0) opening shuffle and late-join inversion.

[All releases](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases) · [Separate Commander repository](https://github.com/LabWLM/tokai-conquest-2.0-abbasid-commander)

## Credits and license

TOKAI Conquest V6 — LabWLM; Conquest Template V16.1 — ViperStudiosAndy / andy6170; [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](../LICENSE)). The existing MIT license and copyright notice are retained; third-party works are subject to their own terms.
