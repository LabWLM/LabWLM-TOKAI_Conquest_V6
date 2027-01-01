# Known issues and fixes · ver270102

[Home](../README.md#english) · [Guide](Portal-Guide-EN.md) · [日本語](Known-Issues-JA.md)

Test builds showed both win and loss screens, ammo replenishment, vehicle boarding, JB-2 damage processing and artillery credit. The merged release with regular squad costs passed offline checks. Full online coverage of all nine maps is pending. The small JB-2 effect remains for a future update.

Players reported a damaged deployment map and an ammo station going on cooldown before interaction in a test build. The cause and reproducibility on this release remain unknown. Full teams cannot swap players. Large late joins, HQ transfers and Metro ticket loss need further online checks.

## Historical report for ver261228

Updated December 28, 2026. The [previous report](https://github.com/LabWLM/LabWLM-TOKAI_Conquest_V6/blob/5aa236bb276f770007c7f5b52c7a6b0f67764353/docs/Known-Issues-EN.md) covers the December 25 online session and follow-up simulations. All 273 local checks passed on ver261228. Large online matches still need verification.

## Opening shuffle and late joins

All 16 opening transfer requests failed in the previous full match. Late joiners could deploy before assignment. The new logic looks for vacancies before the start and during the first 15 seconds. It tracks pending moves and leaves backfill bots in place.

Simulations confirmed 10 transfers when 19v15 filled to 32v32 in six seconds, zero when both teams stayed full, and eight when one bot left at eight seconds without replacement. Check membership after first deployment.

## Manual team changes

The earlier failed transfer had no recorded interaction entry, so the cause is unknown. Check the new HQ prompt within four metres and verify the team after deployment. Moving requires a ticket lead and a vacancy on the losing side.

## Artillery damage

The previous session recorded six requests, 48 impact effects and zero area damage calls. Only Siege of Cairo had explicit area damage. Simulations now show eight calls on each eligible map and zero on Hagental Base. Actual damage, including friendly damage, remains unverified. Leave the impact area when warned.

## Match results

Players reported inconsistent winner displays and duplicate end screens. Simulations reproduced score synchronization errors and early endings from clock misreads. The live cause remains unconfirmed. The update checks both final scores, retries writes and uses the standard BF6 results screen. Verify the winner and the next round. Persistent write failures can still prevent synchronization.

## Operation Metro ticket loss

Players reported slow ticket loss. An unidentified layout can suspend objective deductions. The update checks multiple anchors and can identify Metro even when A is unreadable. Death deductions remain active. In a ten-minute simulation with fixed ownership and no deaths, the losing side had 1,048 tickets left at 2–1 and 277 at 3–0. The coefficient remains unchanged. Check all three objectives and actual round duration after rotation.
