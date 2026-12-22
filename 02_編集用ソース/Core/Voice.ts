function OngoingGlobal_VO_Low_Time_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(mod.GetVariable(EnableVOGlobalVar), mod.LessThanEqualTo(mod.GetMatchTimeRemaining(), 300))
  );
  return newState;
}
function OngoingGlobal_VO_Low_Time_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.TimeLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.TimeLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
}
function OngoingGlobal_VO_Low_Time(conditionState: any) {
  let newState = OngoingGlobal_VO_Low_Time_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Low_Time_Action();
}
function OngoingGlobal_VO_Winning_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.GreaterThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar))
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Winning_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidWinning,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidLosing,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
}
function OngoingGlobal_VO_Winning(conditionState: any) {
  let newState = OngoingGlobal_VO_Winning_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Winning_Action();
}
function OngoingGlobal_VO_Winning1_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.GreaterThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar))
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Winning1_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidWinning,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidLosing,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
}
function OngoingGlobal_VO_Winning1(conditionState: any) {
  let newState = OngoingGlobal_VO_Winning1_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Winning1_Action();
}
function OngoingGlobal_VO_Low_Tickets_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.LessThanEqualTo(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Low_Tickets_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountFriendlyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountEnemyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
}
function OngoingGlobal_VO_Low_Tickets(conditionState: any) {
  let newState = OngoingGlobal_VO_Low_Tickets_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Low_Tickets_Action();
}
function OngoingGlobal_VO_Low_Tickets1_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.LessThanEqualTo(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Low_Tickets1_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountFriendlyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountEnemyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
}
function OngoingGlobal_VO_Low_Tickets1(conditionState: any) {
  let newState = OngoingGlobal_VO_Low_Tickets1_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Low_Tickets1_Action();
}
function FlagCalls() {
  mod.SetVariable(FlagAnnounceGlobalVar, mod.EmptyArray());
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Alpha)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Bravo)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Charlie)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Delta)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Echo)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Foxtrot)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Golf)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Hotel)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.India)
  );
}
function getCaptureVoiceFlag(capturePoint: any): any {
  if (capturePoint === undefined || capturePoint === null) return undefined;
  const capturePointId = mod.GetObjId(capturePoint);
  if (typeof capturePointId !== "number" || !Number.isInteger(capturePointId)) return undefined;
  return valueInArrayIfPresent(mod.GetVariable(FlagAnnounceGlobalVar), capturePointId - 200);
}

