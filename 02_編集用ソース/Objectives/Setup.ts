function CapturePointSetup(Objective: any) {
  mod.SetCapturePointCapturingTime(Objective, mod.GetVariable(FlagCaptureTimeGlobalVar));
  mod.SetCapturePointNeutralizationTime(Objective, mod.GetVariable(FlagNeutralTimeGlobalVar));
  mod.EnableGameModeObjective(Objective, true);
  mod.SetMaxCaptureMultiplier(Objective, 3);
  if (mod.GetVariable(ConquestAssaultGlobalVar)) {
    mod.SetCapturePointOwner(Objective, mod.GetTeam(2));
  }
}
function ObjectiveVehicleSpawn(eventInfo: any) {
  mod.SetVariable(
    VehicleSpawnersGlobalVar,
    mod.Add(mod.Multiply(mod.Subtract(mod.GetObjId(eventInfo.eventCapturePoint), 200), 10), 600)
  );
  if (mod.Equals(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint), mod.GetTeam(1))) {
    for (
      let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar);
      iteratorVar < mod.Add(mod.GetVariable(VehicleSpawnersGlobalVar), 5);
      iteratorVar += 1
    ) {
      mod.SetVariable(iteratorGlobalVar, iteratorVar);
      setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar), true);
      setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar), 5), false);
    }
  } else if (mod.Equals(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint), mod.GetTeam(2))) {
    for (
      let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar);
      iteratorVar < mod.Add(mod.GetVariable(VehicleSpawnersGlobalVar), 5);
      iteratorVar += 1
    ) {
      mod.SetVariable(iteratorGlobalVar, iteratorVar);
      setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar), false);
      setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar), 5), true);
    }
  } else {
    for (
      let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar);
      iteratorVar < mod.Add(mod.GetVariable(VehicleSpawnersGlobalVar), 5);
      iteratorVar += 1
    ) {
      mod.SetVariable(iteratorGlobalVar, iteratorVar);
      setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar), false);
      setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar), 5), false);
    }
  }
}
function setVehicleSpawnerAutoSpawnIfValid(spawnerId: number, enabled: boolean) {
  const spawner = mod.GetVehicleSpawner(spawnerId);
  if (mod.IsValid(spawner)) mod.SetVehicleSpawnerAutoSpawn(spawner, enabled);
}
