const OPEN_ROSTER_SECONDS = 15;
const OPEN_SETTLE = 2,
  JOIN_SETTLE = 5;
const seenAt = new Map<number, number>(),
  joinAt = new Map<number, number>();
const deploymentAudit = new Map<number, InitialSlot>();
let collectingRoster = false;
const leftOpening = new Set<number>();
let preOpen = false;
function canMoveNow(id: number, opening: boolean) {
  const t = (opening ? seenAt : joinAt).get(id);
  return t === undefined || teamTime() - t >= (opening ? OPEN_SETTLE : JOIN_SETTLE);
}
function firstTeamRead(p: mod.Player) {
  if (!deploymentAudit.size || !mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p),
    q = deploymentAudit.get(id);
  if (!q || !mod.Equals(p, q.player)) return;
  deploymentAudit.delete(id);
  const actual = initialTeam(p);
  teamRecord(q, "deploy", !actual ? "unknown" : actual === q.target ? "matched" : "changed", actual);
}
