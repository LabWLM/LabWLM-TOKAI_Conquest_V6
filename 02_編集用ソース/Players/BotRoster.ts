type MixSeen = { p: mod.Player; ai: boolean; slot: number };
const mixSeen = new Map<number, MixSeen>();
function mixReset() {
  mixSeen.clear();
  resetBotSamples();
}
function mixObserve(p: mod.Player, ai: boolean, slot?: number) {
  try {
    if (readyAttackClosed || typeof ai !== "boolean") return ai;
    const id = mod.GetObjId(p),
      old = mixSeen.get(id);
    if (slot === undefined && old && mod.Equals(old.p, p)) return ai;
    mixSeen.set(id, { p, ai, slot: slot ?? -1 });
  } catch {}
  return ai;
}
// @standard roster
const P3_ROSTER_TARGET = 64;
function observeStandardDeploy(player: mod.Player) {
  if (readyAttackClosed || !mod.IsPlayerValid(player)) return;
  const id = mod.GetObjId(player);
  if (!Number.isInteger(id) || id < 0) return;
  const ai = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
  const c = mod.SoldierClass;
  const slot = ai === true
    ? [c.Assault, c.Engineer, c.Support, c.Recon].findIndex(role => mod.IsSoldierClass(player, role) === true)
    : -1;
  mixObserve(player, ai, slot);
  if (ai === false) ensureOobUi(player);
}
// @end
