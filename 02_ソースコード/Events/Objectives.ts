export function OnCapturePointCaptured(eventCapturePoint: mod.CapturePoint) {
  if (deferBoundaryLifecycle(() => OnCapturePointCaptured(eventCapturePoint))) return;
  const eventInfo = { eventCapturePoint };
  let eventNum = 0;
  void OnCapturePointCaptured_On_Capture(
    modlib.getCapturePointCondition(eventCapturePoint, eventNum++),
    eventInfo
  ).catch(() => roundFault("capture_action"));
}
export function OnCapturePointLost(eventCapturePoint: mod.CapturePoint) {
  if (deferBoundaryLifecycle(() => OnCapturePointLost(eventCapturePoint))) return;
  const eventInfo = { eventCapturePoint };
  let eventNum = 1;
  void OnCapturePointLost_Neutralised_Capturepoint(
    modlib.getCapturePointCondition(eventCapturePoint, eventNum++),
    eventInfo
  ).catch(() => roundFault("loss_action"));
}
export function OnPlayerEnterCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
  const eventInfo = { eventPlayer, eventCapturePoint };
  const life = playerScores.life(eventPlayer);
  if (
    life &&
    !life.held &&
    mod.GetVariable(GameOngoingGlobalVar) &&
    isRuntimeSoldierAvailable(eventPlayer) &&
    mod.GetSoldierState(eventPlayer, mod.SoldierStateBool.IsAlive)
  )
    life.point = mod.GetObjId(eventCapturePoint);
  let eventNum = 10;
  OnPlayerEnterCapturePoint_CapturePoint_UI(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
  // @ai onPoint
}
export function OnPlayerExitCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
  const eventInfo = { eventPlayer, eventCapturePoint };
  const life = playerScores.life(eventPlayer);
  if (life && life.point === mod.GetObjId(eventCapturePoint)) life.point = undefined;
  let eventNum = 12;
  OnPlayerExitCapturePoint_Remove_CapturePoint_UI(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
}
