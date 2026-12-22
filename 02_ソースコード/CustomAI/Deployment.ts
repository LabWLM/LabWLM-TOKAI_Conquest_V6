async function AI_Deploy(eventInfo: any) {
  await AI_ObjectiveSpawn(eventInfo);
  await mod.Wait(0.1);
  await AI_Scouting(eventInfo.eventPlayer, eventInfo);
}
async function AI_ObjectiveSpawn(eventInfo: any) {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
  if (mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))) {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar), mod.EmptyArray());
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar),
      modlib.FilteredArray(mod.GetAllCapturePoints(), (point: mod.CapturePoint) => {
        const actor = eventInfo.eventPlayer;
        if (!mod.Equals(mod.GetTeam(actor), mod.GetCurrentOwnerTeam(point)) || skipPoint(actor, point, true))
          return false;
        const enemy = nearestLiving(
          mod.GetObjectPosition(point),
          mod.GetVariable(mod.ObjectVariable(mod.GetTeam(actor), OtherTeamTeamVar)),
          actor
        );
        return !!enemy && enemy.distance > 40;
      })
    );
    if (
      mod.GreaterThan(
        mod.CountOf(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar))),
        0
      )
    ) {
      if (
        mod.And(
          mod.GetVariable(ConquestAssaultGlobalVar),
          mod.Equals(mod.GetTeam(2), mod.GetTeam(eventInfo.eventPlayer))
        )
      ) {
        mod.Teleport(
          eventInfo.eventPlayer,
          mod.GetObjectPosition(
            mod.RandomValueInArray(
              mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar))
            )
          ),
          1
        );
        await AI_VehicleDeploy(60, eventInfo);
      } else if (mod.LessThan(mod.RoundToInteger(mod.RandomReal(0, 5)), 5)) {
        mod.Teleport(
          eventInfo.eventPlayer,
          mod.GetObjectPosition(
            mod.RandomValueInArray(
              mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar))
            )
          ),
          1
        );
        await AI_VehicleDeploy(60, eventInfo);
      } else {
        await AI_VehicleDeploy(150, eventInfo);
      }
    } else {
      if (
        mod.And(
          mod.GetVariable(ConquestAssaultGlobalVar),
          mod.Equals(mod.GetTeam(2), mod.GetTeam(eventInfo.eventPlayer))
        )
      ) {
        mod.UndeployPlayer(eventInfo.eventPlayer);
      } else {
        await AI_VehicleDeploy(150, eventInfo);
      }
    }
  }
}
