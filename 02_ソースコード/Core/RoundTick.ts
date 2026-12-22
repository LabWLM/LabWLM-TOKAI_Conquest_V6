function OngoingGlobal_Update_Score_and_Time_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.Equals(mod.Modulo(mod.RoundToInteger(mod.GetMatchTimeElapsed()), 2), 0)
  );
  return newState;
}
async function OngoingGlobal_Update_Score_and_Time_Action() {
  const epoch = initialEpoch;
  roundStep("periodic_scoreboard", Scoreboard);
  ConquestAssaultWinCheck();
  // @ai evenBefore
  await mod.Wait(0.1);
  if (epoch !== initialEpoch || roundFinishing) return;
  // @ai evenAfter
  roundStep("periodic_music", NearEndMusic);
}
async function OngoingGlobal_Update_Score_and_Time(conditionState: any) {
  let newState = OngoingGlobal_Update_Score_and_Time_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  await OngoingGlobal_Update_Score_and_Time_Action();
}
function OngoingGlobal_Update_Score_and_Time1_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.Equals(mod.Modulo(mod.RoundToInteger(mod.GetMatchTimeElapsed()), 2), 1)
  );
  return newState;
}
async function OngoingGlobal_Update_Score_and_Time1_Action() {
  const epoch = initialEpoch;
  roundStep("periodic_scoreboard", Scoreboard);

  // @ai oddBefore
  await mod.Wait(0.1);
  if (epoch !== initialEpoch || roundFinishing) return;
  // @ai oddAfter
  roundStep("periodic_music", NearEndMusic);
}
async function OngoingGlobal_Update_Score_and_Time1(conditionState: any) {
  let newState = OngoingGlobal_Update_Score_and_Time1_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  await OngoingGlobal_Update_Score_and_Time1_Action();
}
