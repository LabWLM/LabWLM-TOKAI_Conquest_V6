async function OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo: any) {
  const epoch = initialEpoch;
  const current = () => epoch === initialEpoch && !roundFinishing && mod.IsPlayerValid(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar), -1);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
  // @ai botState
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
  await mod.Wait(1);
  if (current()) {
    const customAIState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
    if (customAIState !== undefined && customAIState !== null && mod.IsType(customAIState, mod.Types.Number)) {
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), false);
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    } else {
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    }
    if (
      mixObserve(
        eventInfo.eventPlayer,
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      ) === false
    ) {
      mod.SendErrorReport(mod.Message("Player Joined {}", eventInfo.eventPlayer));
      ensureOobUi(eventInfo.eventPlayer);
      await mod.Wait(5);
      if (current() && mod.GetVariable(GameOngoingGlobalVar)) {
        await mod.Wait(0.1);
        if (!current()) return;
        if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
          mod.SetAllObjectivesUIEnabled(true);
        }
        await FX_Reset(eventInfo);
      }
    }
  }
}
async function OnPlayerJoinGame_Sets_Scoreboard(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}

