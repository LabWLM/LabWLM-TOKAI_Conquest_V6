# TOKAI Conquest V6 installation guide · ver261228

[Home](../README.md#english) · [日本語](Portal-Guide-JA.md) · [Known issues](Known-Issues-EN.md)

Search for `19xfn` to play. Check the experience name because Portal review and GitHub publishing are separate.

## Rules

Each team starts with 1,500 tickets. Rounds last 45 minutes. Capture and neutralization take 18 and 24 seconds at base rates. Objective value reaches 2 after 180 seconds. Ammo stations have a 60-second cooldown. Smoke costs 1,500 points and takes 8 seconds. Artillery costs 5,000 points and the first shell arrives after 12 seconds. Keep clear of the impact area. Neither support option is available on Hagental Base.

## Installation

1. Extract the [nine-map setup pack](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/TOKAI-Conquest-ver261228-9maps-Complete-Pack.zip). Use the attached pack for settings and editable scenes.
2. Create a custom experience in [Portal](https://portal.battlefield.com/bf6/experiences). Follow `MAP/README.md` and load the matching Spatial JSON for each map.
3. Import `RULES/script.ts` and `RULES/strings.json` in Script Manager.
4. Follow `SETTINGS/Portal-settings-en.md`. Set two teams of 32, standard bot backfill and custom team assignment ON. The reference JSON is for inspection only.
5. Enable class-locked weapons and disable only M320A1 HE for both teams. Leave the other eight launchers enabled. These Portal settings were added after publication and are missing from the ZIP guides and reference JSON.
6. Save and test a private match, including deployment, team changes, tickets and rotation.

Upgrading from the nine-map ver261220 pack only requires the [rules update](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/releases/download/ver261228/tokai-conquest-ver261228-source.zip), moving Hagental Base to third and checking team and equipment settings. The layouts are unchanged. Edit the TSCN files in the Portal SDK 2.1.3.0 Godot 4.6.3 project and export Spatial JSON for Portal.

[Map manifest](../maps/layouts/LAYOUTS.tsv) · [Release index](../releases/README.md) · [Version history](../CHANGELOG.md)

## Credits and license

TOKAI Conquest V6 — LabWLM. Conquest Template V16.1 — ViperStudiosAndy / andy6170. [Custom Conquest Template TypeScript port](https://github.com/link1345/bf6-custom-conquest-sample) — PlumRice ([MIT License, Copyright (c) 2025 PlumRice](../LICENSE)). The existing MIT license and copyright notice are retained. Third-party works are subject to their own terms.
