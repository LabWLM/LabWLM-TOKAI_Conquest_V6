async function OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo: any) {
  const registration = eventInfo.joinRegistration as {id: number; owner: RosterOwner | undefined; epoch: number} | undefined;
  const sameRegistration = () => registration !== undefined && registration.owner !== undefined &&
    registration.epoch === initialEpoch && rosterOwners.get(registration.id) === registration.owner;
  if (!sameRegistration()) return;
  const activeRegistration = () => sameRegistration() && !roundFinishing;
  const current = () => activeRegistration() && mod.IsPlayerValid(eventInfo.eventPlayer) && activeRegistration();
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar), -1);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
  await mod.Wait(1);
  if (current()) {
    const customAIState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
    if (customAIState !== undefined && customAIState !== null && mod.IsType(customAIState, mod.Types.Number)) {
      if (!activeRegistration()) return;
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), false);
      if (!activeRegistration()) return;
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    } else {
      if (!activeRegistration()) return;
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    }
    if (!activeRegistration()) return;
    if (
      mixObserve(
        eventInfo.eventPlayer,
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      ) === false
    ) {
      if (!activeRegistration()) return;
      mod.SendErrorReport(mod.Message("Player Joined {}", eventInfo.eventPlayer));
      if (!activeRegistration()) return;
      ensureOobUi(eventInfo.eventPlayer);
      if (!activeRegistration()) return;
      await mod.Wait(5);
      if (current() && mod.GetVariable(GameOngoingGlobalVar)) {
        if (!activeRegistration()) return;
        await mod.Wait(0.1);
        if (!current()) return;
        if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
          if (!activeRegistration()) return;
          mod.SetAllObjectivesUIEnabled(true);
        }
        if (!activeRegistration()) return;
        await FX_Reset(eventInfo, activeRegistration);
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

