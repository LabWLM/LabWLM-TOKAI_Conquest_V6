export async function OnPlayerInteract(eventPlayer: mod.Player, eventInteractPoint: mod.InteractPoint) {
  const point = mod.GetObjId(eventInteractPoint);
  // An old callback must not claim a new occupant's cooldown or first-life record.
  if ((point === 998 || point === 999 || point === AMMO_RESUPPLY_INTERACT_ID) &&
      obsoleteRosterActor(eventPlayer, squadScores.squadDeparted)) return;
  if (point === 998 || point === 999) {
    manualTeamInput(eventPlayer, point, "E_entry");
    rememberFirstLife(eventPlayer, false);
    if (initialSlots.size || lateSlots.size) interruptInitial(eventPlayer);
  }
  if (mod.GetVariable(GameOngoingGlobalVar) && point === AMMO_RESUPPLY_INTERACT_ID) {
    void resupplyPlayerAmmo(eventPlayer);
    return;
  }
  const eventInfo = { eventPlayer, eventInteractPoint };
  let eventNum = 13;
  await OnPlayerInteract_Team_Switcher_and_Repel_Logic(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
}
export function OnPlayerEnterAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
  const eventInfo = { eventPlayer, eventAreaTrigger };
  let eventNum = 14;
  OnPlayerEnterAreaTrigger_EnterArea(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
  OnPlayerEnterAreaTrigger_Area_Trigger(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerExitAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
  const eventInfo = { eventPlayer, eventAreaTrigger };
  OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}
async function OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo: any) {
  const point = mod.GetObjId(eventInfo.eventInteractPoint);
  if (point === 998 || point === 999) {
    if (mod.GetVariable(EnableTeamSwitchingGlobalVar)) await manualTeamSwitch(eventInfo.eventPlayer, point);
    else manualTeamInput(eventInfo.eventPlayer, point, "E_denied", "disabled");
    return;
  }
  if (
    mod.And(
      mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventInteractPoint), 700),
      mod.LessThan(mod.GetObjId(eventInfo.eventInteractPoint), 750)
    )
  ) {
    RepelLogic(
      mod.Divide(
        mod.DistanceBetween(
          mod.GetObjectPosition(eventInfo.eventPlayer),
          mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50)))
        ),
        8
      ),
      eventInfo
    );
  }
}
async function OnPlayerInteract_Team_Switcher_and_Repel_Logic(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo);
}
