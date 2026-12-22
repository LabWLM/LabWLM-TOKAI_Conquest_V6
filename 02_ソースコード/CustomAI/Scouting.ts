async function AI_Scouting(Player: any, eventInfo: any) {
  const epoch = initialEpoch,
    life = playerScores.life(Player);
  if (eventInfo?.captureCurrent && !eventInfo.captureCurrent()) return;
  if (revivePaused(Player)) return;
  if (!isRuntimeSoldierAvailable(Player)) return;
  if (!mod.GetSoldierState(Player, mod.SoldierStateBool.IsAlive)) return;
  if (mod.GetSoldierState(Player, mod.SoldierStateBool.IsInVehicle)) return;
  if (keepDefense(Player)) return;
  const scoutingEventInfo =
    eventInfo !== undefined && eventInfo !== null && typeof eventInfo === "object"
      ? { ...eventInfo, eventPlayer: Player }
      : { eventPlayer: Player };
  const enemyCapturePoints = modlib.FilteredArray(
    mod.GetAllCapturePoints(),
    (point: any) =>
      !skipPoint(Player, point) && mod.NotEqualTo(mod.GetTeam(Player), mod.GetCurrentOwnerTeam(point))
  );
  if (mod.CountOf(enemyCapturePoints) === 0) {
    const defensiveCandidates = modlib.FilteredArray(
      mod.GetAllCapturePoints(),
      (point: any) =>
        !skipPoint(Player, point) &&
        mod.And(
          mod.Equals(mod.GetTeam(Player), mod.GetCurrentOwnerTeam(point)),
          mod.LessThan(mod.DistanceBetween(mod.GetObjectPosition(Player), mod.GetObjectPosition(point)), 550)
        )
    );
    if (mod.CountOf(defensiveCandidates) > 0) {
      const target = mod.RandomValueInArray(defensiveCandidates);
      if (mod.IsValid(target)) {
        mod.SetVariable(mod.ObjectVariable(Player, AI_TargetPlayerVar), target);
        sprintRetire(Player, true);
        mod.AIDefendPositionBehavior(Player, mod.GetObjectPosition(target), 0, 30);
      }
    } else {
      await AI_MoveFail(scoutingEventInfo);
    }
  } else {
    const attackCandidates = modlib.FilteredArray(enemyCapturePoints, (point: any) =>
      mod.LessThan(mod.DistanceBetween(mod.GetObjectPosition(Player), mod.GetObjectPosition(point)), 550)
    );
    if (mod.CountOf(attackCandidates) > 0) {
      const target = mod.RandomValueInArray(attackCandidates);
      if (mod.IsValid(target)) {
        mod.SetVariable(mod.ObjectVariable(Player, AI_TargetPlayerVar), target);
        sprintMoveTo(Player, mod.GetObjectPosition(target));
      }
    } else {
      await AI_MoveFail(scoutingEventInfo);
    }
  }
  if (
    epoch !== initialEpoch ||
    !mod.IsPlayerValid(Player) ||
    life !== playerScores.life(Player) ||
    (eventInfo?.captureCurrent && !eventInfo.captureCurrent())
  )
    return;
  if (sprintManaged(Player)) return; // Keep the legacy speed branch for any other actor types.
  const enemyTeam = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(Player), OtherTeamTeamVar));
  if (enemyTeam !== undefined && enemyTeam !== null && mod.IsType(enemyTeam, mod.Types.Team)) {
    const closestEnemy = nearestLiving(mod.GetObjectPosition(Player), enemyTeam, Player);
    if (closestEnemy && closestEnemy.distance > 30) {
      mod.AISetMoveSpeed(Player, mod.MoveSpeed.Sprint);
    } else {
      if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(Player), NecromorphsTeamVar))) {
        mod.AISetMoveSpeed(Player, mod.MoveSpeed.Sprint);
      } else {
        mod.AISetMoveSpeed(Player, mod.MoveSpeed.InvestigateRun);
      }
    }
  }
}

