function OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo: any): boolean {
  if (!playerScores.validPair(eventInfo)) return false;
  const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer));
  return newState;
}

function OnPlayerEarnedKill_Earn_Kill(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo);
  if (!newState) {
    return;
  }
  playerScores.awardKill(eventInfo);
}
function OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo: any): boolean {
  if (!playerScores.validPair(eventInfo)) return false;
  const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer));
  return newState;
}

function OnPlayerEarnedKillAssist_Kill_assist(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo);
  if (!newState) {
    return;
  }
  playerScores.awardAssist(eventInfo);
}

function OnRevived_Revive_Counter(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  playerScores.awardRevive(eventInfo);
}
async function OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo: any) {
  const life = playerScores.life(eventInfo.eventPlayer);
  const death = life?.death;
  const current = () =>
    !!life &&
    !!death &&
    life.death === death &&
    !life.held &&
    playerScores.life(eventInfo.eventPlayer) === life;
  await mod.Wait(0.1);
  if (!current()) return;
  if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar))) {
    DisableOutOfBounds(eventInfo);
  }
  // @ai bleedout
}
async function OnPlayerDied_CustomAI_Score_Tracking(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}
