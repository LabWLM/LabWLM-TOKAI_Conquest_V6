function ConquestAssaultWinCheck() {
  try {
    if (!mod.GetVariable(ConquestAssaultGlobalVar) || !(mod.GetMatchTimeElapsed() > 120)) return;
    const defenders = mod.GetTeam(2);
    if (mod.GetVariable(mod.ObjectVariable(defenders, FlagsTeamVar)) !== 0) return;
    const all = mod.GetAllPlayers();
    for (const i of portalIndices(mod.CountOf(all))) {
      const p = portalValue<mod.Player>(all, i);
      if (!mod.IsPlayerValid(p)) return;
      if (!mod.Equals(defenders, mod.GetTeam(p))) continue;
      // A missing marker can predate our deploy event. Only explicit absence is conclusive.
      if (mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) === false) continue;
      if (mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== false) return;
    }
    if (mod.GetVariable(mod.ObjectVariable(defenders, TeamScoreTeamVar)) > 0) tickets.setScore(defenders, 0);
  } catch {
    // An unreadable soldier is not evidence of elimination. Re-evaluate next even tick.
    if (!assaultReadFault) roundFault("assault_deferred");
    assaultReadFault = true;
  }
}
let assaultReadFault = false;
