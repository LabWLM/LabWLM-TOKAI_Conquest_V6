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
  if (!q.late && !q.manual) shuffleAudit.firstDeploy(q, actual);
  void verifyFirstTeam(q, actual).catch(() => {});
  teamRecord(q, "deploy", !actual ? "unknown" : actual === (q.gateSide ?? q.target) ? "matched" : "changed", actual);
}

// Read only once, after the spawn animation. Never correct a live soldier or
// attribute a new life, a new round, or a manual request to the opening draw.
async function verifyFirstTeam(slot: InitialSlot, deployed: number) {
  const epoch = initialEpoch, life = playerScores.lifeById(slot.id);
  if (!life || life.death || life.held) return;
  await mod.Wait(2);
  if (initialEpoch !== epoch || roundFinishing || !preOpen || life !== playerScores.lifeById(slot.id) ||
      life.death || life.held || activeMove(slot.id) || !mod.IsPlayerValid(slot.player) ||
      life.pendingTicketRelease || life.liveRelease ||
      !mod.Equals(slot.player, life.player) || mod.GetObjId(slot.player) !== slot.id) return;
  const actual = initialTeam(slot.player);
  console.log("[P3POST40] " + JSON.stringify({
    t: teamTime(), id: slot.id, kind: slot.late ? "late" : "initial",
    gate: slot.gateSide, deployed, actual,
    result: !actual || !deployed ? "unknown" : actual === deployed ? "stable" : "changed"
  }));
}
