function OnPlayerEnterCapturePoint_AI_Find_New_Objective_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  const newState = mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
  );
  return newState;
}
async function OnPlayerEnterCapturePoint_AI_Find_New_Objective_Action(eventInfo: any) {
  if (
    mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint))
  ) {
    await mod.Wait(1.5);
    if (revivePaused(eventInfo.eventPlayer)) return;
    if (skipPoint(eventInfo.eventPlayer, eventInfo.eventCapturePoint)) return;
    if (activeContestByPoint(eventInfo.eventCapturePoint) && keepDefense(eventInfo.eventPlayer)) return;
    const target = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_TargetPlayerVar));
    if (target !== undefined && target !== null && mod.IsType(target, mod.Types.CapturePoint)) {
      if (
        mod.Equals(
          eventInfo.eventCapturePoint,
          mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_TargetPlayerVar))
        )
      ) {
        if (
          isRuntimeSoldierAvailable(eventInfo.eventPlayer) &&
          mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAlive)
        ) {
          sprintRetire(eventInfo.eventPlayer, true);
          mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
          if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
            mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
          } else {
            mod.AIDefendPositionBehavior(
              eventInfo.eventPlayer,
              mod.GetObjectPosition(
                mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_TargetPlayerVar))
              ),
              0,
              20
            );
          }
        }
      }
    }
  } else {
    await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  }
}
async function OnPlayerEnterCapturePoint_AI_Find_New_Objective(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterCapturePoint_AI_Find_New_Objective_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterCapturePoint_AI_Find_New_Objective_Action(eventInfo);
}
function OnAIMoveToFailed_AI_Retry_Move_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnAIMoveToFailed_AI_Retry_Move_Action(eventInfo: any) {
  if (defenseOrders.size)
    try {
      const id = mod.GetObjId(eventInfo.eventPlayer),
        o = defenseOrders.get(id);
      if (o && playerScores.lifeById(id) === o.life) {
        defenseOrders.delete(id);
        defenseFailed.set(id, { life: o.life, until: mod.GetMatchTimeElapsed() + 3 });
      }
    } catch (error) {
      defenseFault("failed", error);
    }
  await AI_MoveFail(eventInfo);
}
async function OnAIMoveToFailed_AI_Retry_Move(conditionState: any, eventInfo: any) {
  let newState = OnAIMoveToFailed_AI_Retry_Move_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnAIMoveToFailed_AI_Retry_Move_Action(eventInfo);
}
function OnAIMoveToSucceeded_AI_Reach_Target_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnAIMoveToSucceeded_AI_Reach_Target_Action(eventInfo: any) {
  if (keepDefense(eventInfo.eventPlayer)) return;
  if (
    mod.And(
      mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))),
      mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar)))
    )
  ) {
    await AI_MoveFail(eventInfo);
  } else {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  }
}
async function OnAIMoveToSucceeded_AI_Reach_Target(conditionState: any, eventInfo: any) {
  let newState = OnAIMoveToSucceeded_AI_Reach_Target_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnAIMoveToSucceeded_AI_Reach_Target_Action(eventInfo);
}
async function AI_MoveFail(eventInfo: any) {
  if (revivePaused(eventInfo.eventPlayer)) return;
  sprintRetire(eventInfo.eventPlayer, true);
  if (mod.LessThan(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar)), 2)) {
    mod.AIDefendPositionBehavior(eventInfo.eventPlayer, mod.GetObjectPosition(eventInfo.eventPlayer), 5, 20);
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar)), 1)
    );
    const epoch = initialEpoch,
      life = playerScores.life(eventInfo.eventPlayer);
    await mod.Wait(3);
    if (
      epoch === initialEpoch &&
      mod.IsPlayerValid(eventInfo.eventPlayer) &&
      playerScores.life(eventInfo.eventPlayer) === life &&
      (!eventInfo.captureCurrent || eventInfo.captureCurrent())
    ) {
      if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar)))) {
        await AI_Scouting(eventInfo.eventPlayer, eventInfo);
      }
    }
  } else {
    mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
  }
}

