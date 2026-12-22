function OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo: any): boolean {
  const newState = mod.And(
    mod.NotEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1500),
    mod.Or(
      mod.Or(
        mod.And(
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1100),
            mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1200)
          ),
          mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(2))
        ),
        mod.And(
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1200),
            mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1300)
          ),
          mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(1))
        )
      ),
      mod.And(
        mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1300),
        mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1400)
      )
    )
  );
  return newState;
}
async function OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo: any) {
  if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar)))) {
    await OutOfBounds(eventInfo);
  }
}
async function OnPlayerEnterAreaTrigger_EnterArea(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo);
}
function OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo: any) {
  const p = eventInfo.eventPlayer;
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(eventInfo.eventAreaTrigger);
  if (id === 1500) {
    mod.SetVariable(mod.ObjectVariable(p, InvisibleWallTriggeredPlayerVar), false);
    return;
  }
  if (
    (id >= 1300 && id < 1400) ||
    (id >= 1100 && id < 1200 && mod.Equals(mod.GetTeam(p), mod.GetTeam(2))) ||
    (id >= 1200 && id < 1300 && mod.Equals(mod.GetTeam(p), mod.GetTeam(1))) ||
    !isRuntimeSoldierAvailable(p)
  ) {
    DisableOutOfBounds(eventInfo);
    return;
  }
  if (!mod.GetVariable(mod.ObjectVariable(p, OutOfBoundsPlayerVar))) return;
  let alive: boolean;
  try {
    alive = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive);
  } catch {
    roundFault("exit_alive_unavailable");
    return;
  }
  if (!alive) DisableOutOfBounds(eventInfo);
}
function OnPlayerExitAreaTrigger_Exit_Area(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}
function OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo: any): boolean {
  const newState = mod.Equals(mod.GetObjId(eventInfo.eventAreaTrigger), 1500);
  return newState;
}
async function OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), true);
  const p = eventInfo.eventPlayer;
  const position = mod.GetObjectPosition(p),
    v = mod.GetSoldierState(p, mod.SoldierStateVector.GetLinearVelocity);
  const x = mod.XComponentOf(v),
    z = mod.ZComponentOf(v),
    length = Math.sqrt(x * x + z * z);
  if (!Number.isFinite(length) || length < 0.0001) return;
  const rot = mod.GetObjectRotation(p),
    rx = mod.XComponentOf(rot),
    ry = mod.YComponentOf(rot);
  const angle = mod.RoundToInteger(rx) === 0 ? rx + ry : rx - ry;
  if (mod.GetSoldierState(p, mod.SoldierStateBool.IsVaulting)) {
    const epoch = initialEpoch,
      life = playerScores.life(p);
    await mod.Wait(0.35);
    if (
      epoch !== initialEpoch ||
      roundFinishing ||
      !life ||
      playerScores.life(p) !== life ||
      life.death ||
      life.held
    )
      return;
  }
  if (!mod.IsPlayerValid(p) || !mod.GetVariable(mod.ObjectVariable(p, InvisibleWallTriggeredPlayerVar))) return;
  const distance = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle) ? -5 : -0.6;
  const dest = mod.Add(position, mod.CreateVector((distance * x) / length, 0, (distance * z) / length));
  if ([angle, mod.XComponentOf(dest), mod.YComponentOf(dest), mod.ZComponentOf(dest)].every(Number.isFinite))
    mod.Teleport(p, dest, angle);
}
async function OnPlayerEnterAreaTrigger_Area_Trigger(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo);
}
function RepelLogic(Time: number, eventInfo: any) {
  if (mod.Equals(mod.RoundToInteger(mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))), 0)) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar),
      mod.Add(
        mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
        mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))
      )
    );
  } else {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar),
      mod.Subtract(
        mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
        mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))
      )
    );
  }
  if (
    mod.GreaterThan(
      mod.YComponentOf(
        mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50)))
      ),
      mod.YComponentOf(mod.GetObjectPosition(eventInfo.eventPlayer))
    )
  ) {
  } else {
  }
  mod.Teleport(
    eventInfo.eventPlayer,
    mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50))),
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar))
  );
}

