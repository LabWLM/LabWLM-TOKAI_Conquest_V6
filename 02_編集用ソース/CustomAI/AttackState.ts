let activeReadyAttackLoops: number[] = [];
function clearFinishedReadyAttackLoop(player: any) {
  const playerId = mod.IsPlayerValid(player) ? mod.GetObjId(player) : -1;
  const loopState =
    playerId >= 0
      ? mod.GetVariable(mod.ObjectVariable(player, LoopRunningAIReadyForAttackPlayerVar))
      : undefined;
  if (
    playerId >= 0 &&
    !activeReadyAttackLoops.includes(playerId) &&
    loopState !== undefined &&
    loopState !== null &&
    mod.Equals(loopState, 1)
  ) {
    mod.SetVariable(mod.ObjectVariable(player, LoopRunningAIReadyForAttackPlayerVar), 0);
  }
}

async function OnSpawnerSpawned_AI_Scout_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), true);
  if (mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(1))) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, botIDPlayerVar),
      mod.Multiply(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NameIndexTeamVar)),
        10
      )
    );
  } else {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, botIDPlayerVar),
      mod.Multiply(
        mod.Add(
          mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NameIndexTeamVar)),
          mod.CountOf(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), BotNamesTeamVar)))
        ),
        10
      )
    );
  }
  await mod.Wait(0.5);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    mod.SetPlayerIncomingDamageFactor(eventInfo.eventPlayer, 0.5);
    if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 1)) {
      mod.EnableInputRestriction(eventInfo.eventPlayer, mod.RestrictedInputs.Zoom, true);
    }
    await AI_Deploy(eventInfo);
  }
}
async function OnSpawnerSpawned_AI_Scout(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnSpawnerSpawned_AI_Scout_Action(eventInfo);
}
function OnSpawnerSpawned_AI_Ready_For_Attack_Condition(eventInfo: any): boolean {
  const newState = mod.And(
    mod.LessThanEqualTo(mod.GetVariable(MaxCustomAIGlobalVar), 70),
    mod.NotEqualTo(
      mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, LoopRunningAIReadyForAttackPlayerVar)),
      1
    )
  );
  return newState;
}
async function OnSpawnerSpawned_AI_Ready_For_Attack_Action(eventInfo: any) {
  const epoch = initialEpoch;
  const roundLoops = activeReadyAttackLoops;
  const current = () =>
    !readyAttackClosed && epoch === initialEpoch && mod.IsPlayerValid(eventInfo.eventPlayer);
  if (!current()) return;
  const playerId = mod.GetObjId(eventInfo.eventPlayer);
  roundLoops.push(playerId);
  try {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, LoopRunningAIReadyForAttackPlayerVar), 1);
    await mod.Wait(mod.RandomReal(2, 3));
    while (current()) {
      if (
        isRuntimeSoldierAvailable(eventInfo.eventPlayer) &&
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAlive)
      ) {
        if (mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))) {
          const enemy = nearestLiving(
            mod.GetObjectPosition(eventInfo.eventPlayer),
            mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), OtherTeamTeamVar)),
            eventInfo.eventPlayer
          );
          if (enemy && enemy.distance < 25) {
            defenseInterrupt(eventInfo.eventPlayer);
            mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), true);
            mod.AISetTarget(eventInfo.eventPlayer, enemy.player);
            if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
              mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.Sprint);
              mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
            } else {
              mod.AIDefendPositionBehavior(eventInfo.eventPlayer, enemy.position, 10, 25);
              mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.InvestigateRun);
            }
            await mod.Wait(15);
            if (!current()) return;
            const inAction = isRuntimeSoldierAvailable(eventInfo.eventPlayer)
              ? mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))
              : undefined;
            if (inAction !== undefined && inAction !== null && mod.Not(inAction)) {
              mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), false);
              await AI_Scouting(eventInfo.eventPlayer, eventInfo);
              if (!current()) return;
            }
          } else {
            mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), false);
          }
        }
      }
      await mod.Wait(1.5);
    }
  } finally {
    if (current()) {
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, LoopRunningAIReadyForAttackPlayerVar), 0);
    }
    const activeIndex = roundLoops.indexOf(playerId);
    if (activeIndex >= 0) roundLoops.splice(activeIndex, 1);
  }
}
async function OnSpawnerSpawned_AI_Ready_For_Attack(conditionState: any, eventInfo: any) {
  let newState = OnSpawnerSpawned_AI_Ready_For_Attack_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnSpawnerSpawned_AI_Ready_For_Attack_Action(eventInfo);
}
