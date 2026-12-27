# ver261228 test coverage and limitations

[Guide](Portal-Guide-EN.md) · [日本語](Known-Issues-JA.md)

All 273 local simulation checks passed. The exported rules and nine layouts match the distribution. Large online matches still need verification.

- Opening shuffle depends on real vacancies. In simulation, ten people moved as teams grew from 19v15 to 32v32. No one moved when both sides stayed full. Check team membership again after deployment.
- Manual transfers require a ticket lead and a vacant opposing slot.
- Area damage calls occurred eight times per eligible map in simulation and zero times on Hagental Base. Actual damage on all eight maps, including friendly damage, remains unverified. Leave the impact area when warned.
- Check the three objectives on Operation Metro after rotation. Compare final tickets with the standard BF6 winner screen and check the next round. Persistent game-side write failures can prevent synchronization.
