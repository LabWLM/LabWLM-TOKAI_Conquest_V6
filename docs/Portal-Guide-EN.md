# TOKAI Conquest V6 installation guide · ver270102

[Home](../README.md#english) · [日本語](Portal-Guide-JA.md) · [Known issues](Known-Issues-EN.md)

Search for `19xfn` to play. Check the experience name because Portal review and GitHub publishing are separate.

## Rules

Each team starts with 1,500 tickets. Rounds last 45 minutes. Capture and neutralization take 18 and 24 seconds at base rates. Objective value reaches 2 after 180 seconds. Ammo stations have a 60-second cooldown.

With Gadget 2 equipped, the squad leader opens the menu with left click. Select a support option with the cursor. Left click when a white dot marks the target. Use Cancel in the menu or right click while aiming to return to first-person view.

A supply crate costs 1,000 squad points and lands after 6 seconds. Smoke costs 1,500 (8 seconds), an armored transport 3,500 (8 seconds), artillery 5,000 (12 seconds to the first of eight shells) and JB-2 10,000 (10 seconds). Only supply crates are available on Hagental Base. Artillery credits the requester and shows a private kill summary after the barrage.

## Installation

1. Extract the [nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/TOKAI-Conquest-ver270102-9maps-Complete-Pack.zip). Use the attached pack for settings and editable scenes.
2. Create a custom experience in [Portal](https://portal.battlefield.com/bf6/experiences). Follow `MAP/README.md` and load the matching Spatial JSON for each map.
3. Import `RULES/script.ts` and `RULES/strings.json` in Script Manager.
4. Follow `SETTINGS/Portal-settings-en.md`. Set two teams of 32, standard bot backfill and custom team assignment ON. The reference JSON is for inspection only.
5. Enable class-locked weapons and disable only M320A1 HE for both teams. Leave the other eight launchers enabled. The setup pack lists both settings.
6. Save and test a private match, including deployment, team changes, tickets and rotation.

Upgrading from ver261228 or the nine-map ver261220 pack only requires the [rules update](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver270102/tokai-conquest-ver270102-source.zip), moving Hagental Base to third and checking team and equipment settings. The layouts are unchanged. Edit the TSCN files in the Portal SDK 2.1.3.0 Godot 4.6.3 project and export Spatial JSON for Portal.

[Map manifest](../maps/layouts/LAYOUTS.tsv) · [Release index](../releases/README.md) · [Version history](../CHANGELOG.md)

## Credits and license

TOKAI Conquest V6 — LabWLM. Conquest Template V16.1 — ViperStudiosAndy / andy6170. [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](../LICENSE)). The existing MIT license and copyright notice are retained. Third-party works are subject to their own terms.

[petra (marituki)](https://github.com/marituki/-modified-by-petra-LabWLM-TOKAI_Conquest_V6/commit/e458bc6c475abcfcd15b11aecbd29625edba6136) contributed the basis for the result correction, supply crate, armored transport and JB-2. LabWLM adapted these features for TOKAI.
