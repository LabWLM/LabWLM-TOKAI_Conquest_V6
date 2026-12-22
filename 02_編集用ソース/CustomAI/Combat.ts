function OnPlayerDamaged_AI_Target_Shooter_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  const newState = mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.And(
      mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))),
      mod.And(
        mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer)),
        mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
      )
    )
  );
  return newState;
}
async function OnPlayerDamaged_AI_Target_Shooter_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  defenseInterrupt(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), true);
  mod.AISetTarget(eventInfo.eventPlayer, eventInfo.eventOtherPlayer);
  if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
    mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.Sprint);
    mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
  } else {
    mod.AIDefendPositionBehavior(eventInfo.eventPlayer, mod.GetObjectPosition(eventInfo.eventPlayer), 0, 15);
    mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.InvestigateRun);
    if (
      !reviveSlots.has(mod.GetObjId(eventInfo.eventPlayer)) ||
      mod.IsInventorySlotActive(eventInfo.eventPlayer, mod.InventorySlots.PrimaryWeapon) === true ||
      mod.IsInventorySlotActive(eventInfo.eventPlayer, mod.InventorySlots.SecondaryWeapon) === true
    )
      mod.AIForceFire(eventInfo.eventPlayer, 2);
  }
  await mod.Wait(10);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))) {
      await AI_Scouting(eventInfo.eventPlayer, eventInfo);
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
    }
  }
}
async function OnPlayerDamaged_AI_Target_Shooter(conditionState: any, eventInfo: any) {
  let newState = OnPlayerDamaged_AI_Target_Shooter_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerDamaged_AI_Target_Shooter_Action(eventInfo);
}
function OnPlayerEarnedKill_AI_Target_Shooter_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  const newState = mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
  );
  return newState;
}
async function OnPlayerEarnedKill_AI_Target_Shooter_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
}
async function OnPlayerEarnedKill_AI_Target_Shooter(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKill_AI_Target_Shooter_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEarnedKill_AI_Target_Shooter_Action(eventInfo);
}
function OnPlayerEarnedKillAssist_AI_Target_Shooter_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  return mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.And(
      mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer)),
      mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
    )
  );
}
async function OnPlayerEarnedKillAssist_AI_Target_Shooter_Action(eventInfo: any) {
  await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
}
async function OnPlayerEarnedKillAssist_AI_Target_Shooter(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKillAssist_AI_Target_Shooter_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEarnedKillAssist_AI_Target_Shooter_Action(eventInfo);
}
// ClosestPlayerTo may return an invalid handle. Never dereference it or use the casualty itself.
function nearestLiving(origin: mod.Vector, team: mod.Team, actor: mod.Player) {
  try {
    const player = mod.ClosestPlayerTo(origin, team);
    if (
      !mod.IsPlayerValid(player) ||
      mod.GetObjId(player) === mod.GetObjId(actor) ||
      !mod.Equals(mod.GetTeam(player), team) ||
      !isRuntimeSoldierAvailable(player) ||
      mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true
    )
      return;
    const position = mod.GetObjectPosition(player);
    const distance = mod.DistanceBetween(origin, position);
    if (Number.isFinite(distance) && distance >= 0) return { player, position, distance };
  } catch {
    return;
  }
}
function hasNearbyRescuer(actor: mod.Player) {
  try {
    const origin = mod.GetObjectPosition(actor),
      team = mod.GetTeam(actor);
    const nearest = nearestLiving(origin, team, actor);
    if (nearest) return nearest.distance <= 20;
    // Self/invalid may hide another ally. This bounded fallback runs only for custom AI deaths.
    const all = mod.GetAllPlayers();
    for (const i of portalIndices(mod.CountOf(all))) {
      try {
        const p = portalValue<mod.Player>(all, i);
        if (
          mod.IsPlayerValid(p) &&
          mod.GetObjId(p) !== mod.GetObjId(actor) &&
          mod.Equals(mod.GetTeam(p), team) &&
          isRuntimeSoldierAvailable(p) &&
          mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === true &&
          mod.DistanceBetween(origin, mod.GetObjectPosition(p)) <= 20
        )
          return true;
      } catch {
        continue;
      }
    }
    return false;
  } catch {
    return true; // Unreadable casualty position: do not shorten its revive window.
  }
}
