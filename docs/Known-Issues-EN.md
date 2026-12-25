# Known issues

[Home](../README.md#english) | [日本語](Known-Issues-JA.md)

Based on the December 25, 2026 online match and subsequent simulated tests. These issues remain unresolved in the published ver261220 release.

## Opening and late-join team balancing

- **Symptom:** Opening shuffles or late-join team assignments may fail.
- **Evidence:** All 16 opening team-move requests were rejected with full teams. Late-join balancing can also fail to finish before deployment.
- **Fix status:** Unresolved; investigation includes the full-team transfer restrictions.

## Manual team changes

- **Symptom:** Requests to change teams may fail.
- **Evidence:** Failure was reported. The session log did not record the start of the manual request, so the cause is unconfirmed.
- **Fix status:** Under investigation, including full-team restrictions.

## Artillery damage

- **Symptom:** Impact effects appear without damage.
- **Evidence:** Six requests produced 48 impact effects but no damage calls because of a map restriction.
- **Fix status:** A local candidate passed simulated testing. It has not been published or tested in-game.

## Match results and end screens

- **Symptom:** Incorrect-looking results and two different end screens were reported.
- **Evidence:** Simulated score-sync failures reproduced incorrect result displays; an incorrect timer reading reproduced premature match ending. The real-match cause remains unconfirmed.
- **Fix status:** A candidate removing the custom end screen passed simulated tests but has not been published. Result determination still needs improvement.

## Operation Metro ticket loss

- **Symptom:** Ticket loss was reported to be unusually slow.
- **Evidence:** The three-objective layout can make ticket loss slower by design. A map-identification failure that suppresses objective-related deductions was also reproduced in simulation. The real-match cause is unconfirmed.
- **Fix status:** Under investigation.

[Detailed features and installation instructions](Portal-Guide-EN.md)
