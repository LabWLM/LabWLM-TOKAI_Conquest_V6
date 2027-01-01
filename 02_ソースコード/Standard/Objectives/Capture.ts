function OnCapturePointCaptured_On_Capture_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(GameOngoingGlobalVar);
  return newState;
}
const captureWork = new Map<number, object>();
async function OnCapturePointCaptured_On_Capture_Action(eventInfo: any) {
  const caEpoch=initialEpoch;
  pressure.ownershipChanged(eventInfo.eventCapturePoint, true);
  playerScores.scoreObjective(eventInfo.eventCapturePoint, true, caEpoch);
  const point = eventInfo.eventCapturePoint,
    epoch = initialEpoch;
  const id = mod.GetObjId(point),
    token = {};
  captureWork.set(id, token);
  try {
    const owner = mod.GetCurrentOwnerTeam(point);
    const current = () =>
      epoch === initialEpoch &&
      !roundFinishing &&
      captureWork.get(id) === token &&
      mod.IsValid(point) &&
      mod.Equals(owner, mod.GetCurrentOwnerTeam(point));
    await mod.Wait(0.2);
    if (!current()) return;
    roundStep("capture_score", Scoreboard);
    const players = mod.GetPlayersOnPoint(point);
    const listeners: { player: mod.Player; life?: ScoreLife }[] = [];
    for (const index of portalIndices(mod.CountOf(players))) {
      try {
        const player = portalValue<mod.Player>(players, index);
        if (mod.IsPlayerValid(player) && mod.Equals(mod.GetTeam(player), owner))
          listeners.push({ player, life: playerScores.life(player) });
      } catch {
        roundFault("capture_roster");
      }
    }
    for (const { player, life } of listeners) {
      if (!current()) return;
      try {
        const captureCurrent = () =>
          current() &&
          mod.IsPlayerValid(player) &&
          playerScores.life(player) === life &&
          mod.Equals(mod.GetTeam(player), owner);
        if (!captureCurrent()) continue;
        roundStep("capture_sound", () => mod.PlaySound(mod.GetVariable(CapturedSoundGlobalVar), 0.6, player));
      } catch {
        roundFault("capture_player");
      }
    }
    if (!current()) return;
    ObjectiveVehicleSpawn(eventInfo);
    const captureFlag = getCaptureVoiceFlag(eventInfo.eventCapturePoint);
    if (mod.GetVariable(EnableVOGlobalVar) && captureFlag !== undefined && captureFlag !== null) {
      mod.PlayVO(
        mod.GetVariable(VO1GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveCaptured,
        captureFlag,
        mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint)
      );
      mod.PlayVO(
        mod.GetVariable(VO2GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveCapturedEnemy,
        captureFlag,
        mod.GetVariable(
          mod.ObjectVariable(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint), OtherTeamTeamVar)
        )
      );
    }
  } finally {
    if (captureWork.get(id) === token) captureWork.delete(id);
  }
}
async function OnCapturePointCaptured_On_Capture(conditionState: any, eventInfo: any) {
  let newState = OnCapturePointCaptured_On_Capture_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnCapturePointCaptured_On_Capture_Action(eventInfo);
}
function OnCapturePointLost_Neutralised_Capturepoint_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(GameOngoingGlobalVar);
  return newState;
}
async function OnCapturePointLost_Neutralised_Capturepoint_Action(eventInfo: any) {
  const caEpoch=initialEpoch;
  pressure.ownershipChanged(eventInfo.eventCapturePoint, false);
  const epoch = initialEpoch;
  roundStep("loss_generation", () => captureWork.delete(mod.GetObjId(eventInfo.eventCapturePoint)));
  playerScores.scoreObjective(eventInfo.eventCapturePoint, false, caEpoch);
  await mod.Wait(0.2);
  if (epoch !== initialEpoch || roundFinishing) return;
  Scoreboard();
  const captureFlag = getCaptureVoiceFlag(eventInfo.eventCapturePoint);
  if (captureFlag !== undefined && captureFlag !== null) {
    if (mod.NotEqualTo(mod.GetPreviousOwnerTeam(eventInfo.eventCapturePoint), mod.GetTeam(0))) {
      mod.PlayVO(
        mod.GetVariable(VO3GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveNeutralised,
        captureFlag,
        mod.GetOwnerProgressTeam(eventInfo.eventCapturePoint)
      );
      mod.PlayVO(
        mod.GetVariable(VO4GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveLost,
        captureFlag,
        mod.GetPreviousOwnerTeam(eventInfo.eventCapturePoint)
      );
    } else {
      mod.PlayVO(
        mod.GetVariable(VO3GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveCapturing,
        captureFlag,
        mod.GetOwnerProgressTeam(eventInfo.eventCapturePoint)
      );
    }
  }
  ObjectiveVehicleSpawn(eventInfo);
}
async function OnCapturePointLost_Neutralised_Capturepoint(conditionState: any, eventInfo: any) {
  let newState = OnCapturePointLost_Neutralised_Capturepoint_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnCapturePointLost_Neutralised_Capturepoint_Action(eventInfo);
}
