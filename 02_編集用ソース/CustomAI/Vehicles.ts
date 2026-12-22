function OnPlayerExitVehicle_AI_Exit_Vehicle_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnPlayerExitVehicle_AI_Exit_Vehicle_Action(eventInfo: any) {
  await mod.Wait(3);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
    await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  }
}
async function OnPlayerExitVehicle_AI_Exit_Vehicle(conditionState: any, eventInfo: any) {
  let newState = OnPlayerExitVehicle_AI_Exit_Vehicle_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerExitVehicle_AI_Exit_Vehicle_Action(eventInfo);
}
function OnPlayerEnterVehicle_AI_Enter_Vehicle_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnPlayerEnterVehicle_AI_Enter_Vehicle_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  await mod.Wait(1);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, StartPositionPlayerVar),
      mod.GetObjectPosition(eventInfo.eventPlayer)
    );
  }
  await mod.Wait(15);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    if (
      isRuntimeSoldierAvailable(eventInfo.eventPlayer) &&
      mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle)
    ) {
      if (
        mod.LessThan(
          mod.DistanceBetween(
            mod.GetObjectPosition(eventInfo.eventPlayer),
            mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, StartPositionPlayerVar))
          ),
          3
        )
      ) {
        mod.ForcePlayerExitVehicle(eventInfo.eventPlayer, mod.GetVehicleFromPlayer(eventInfo.eventPlayer));
      }
    }
  }
}
async function OnPlayerEnterVehicle_AI_Enter_Vehicle(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterVehicle_AI_Enter_Vehicle_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterVehicle_AI_Enter_Vehicle_Action(eventInfo);
}
async function AI_VehicleDeploy(Distance: number, eventInfo: any) {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
  if (mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle)) return;
  const epoch = initialEpoch,
    life = playerScores.life(eventInfo.eventPlayer);
  if (!mod.LessThan(mod.RandomReal(0, 100), mod.GetVariable(AIVehicleSpawnChanceGlobalVar))) return;
  await mod.Wait(0.2);
  if (
    epoch !== initialEpoch ||
    !isRuntimeSoldierAvailable(eventInfo.eventPlayer) ||
    playerScores.life(eventInfo.eventPlayer) !== life
  )
    return;
  mod.SetVariable(
    tempGlobalVar,
    modlib.FilteredArray(mod.GetAllVehicles(), (currentArrayElement: any) =>
      mod.LessThan(mod.CountOf(mod.GetAllPlayersInVehicle(currentArrayElement)), 2)
    )
  );
  const availableVehicles = modlib.FilteredArray(mod.GetVariable(tempGlobalVar), (currentArrayElement: any) =>
    mod.LessThan(
      mod.DistanceBetween(
        mod.GetVehicleState(currentArrayElement, mod.VehicleStateVector.VehiclePosition),
        mod.GetObjectPosition(eventInfo.eventPlayer)
      ),
      Distance
    )
  );
  if (mod.GreaterThan(mod.CountOf(availableVehicles), 0)) {
    mod.SetVariable(tempGlobalVar, mod.RandomValueInArray(availableVehicles));
  }
  const selectedVehicle = mod.GetVariable(tempGlobalVar);
  if (
    selectedVehicle !== undefined &&
    selectedVehicle !== null &&
    mod.IsType(selectedVehicle, mod.Types.Vehicle)
  ) {
    sprintRetire(eventInfo.eventPlayer, true);
    if (revivePaused(eventInfo.eventPlayer)) return;
    mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
    mod.ForcePlayerToSeat(eventInfo.eventPlayer, mod.GetVariable(tempGlobalVar), -1);
  }
}
