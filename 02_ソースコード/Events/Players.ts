export function OnPlayerDeployed(eventPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerDeployed(eventPlayer))) return;
  if (mod.IsPlayerValid(eventPlayer)) {
    const id = mod.GetObjId(eventPlayer);
    if (!rememberRosterOwner(id, eventPlayer, () => OnPlayerDeployed(eventPlayer))) return;
    tickets.settlePendingDeaths(id, eventPlayer);
  }
  slDeploy(eventPlayer);
  openingHuman(eventPlayer);
  // @ai newLife
  if (mod.IsPlayerValid(eventPlayer)) {
    const b20Id = mod.GetObjId(eventPlayer);
    tickets.beginTicketLife(b20Id);
    if (playerScores.lifeById(b20Id)?.oob) DisableOutOfBounds({ eventPlayer });
    playerScores.beginLife(b20Id, {
      player: eventPlayer,
      held: false,
      ticketAI: initialHuman(eventPlayer) === false
    });
    mod.SetVariable(mod.ObjectVariable(eventPlayer, IgnoreOOBPlayerVar), false);
  }
  // @standard classEvent
  observeStandardDeploy(eventPlayer);
  // @end
  firstTeamRead(eventPlayer);
  rememberFirstLife(eventPlayer, true);
  initialDeployment(eventPlayer);
  if (movedHud.size) void movedDeployment(eventPlayer);
  const eventInfo = { eventPlayer };
  mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventPlayer);
  void OnPlayerDeployed_Add_Equipment_Action(eventInfo).catch(() => roundFault("deploy_equipment"));
  // @ai reviveKit
  void OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo).catch(() => roundFault("oob_deploy"));
}
export async function OnPlayerJoinGame(eventPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => {
    void OnPlayerJoinGame(eventPlayer).catch(() => roundFault("boundary_join"));
  })) return;
  if (eventPlayer == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  if (!rememberRosterOwner(id, eventPlayer, () => {
    void OnPlayerJoinGame(eventPlayer).catch(() => roundFault("join_owner_replay"));
  })) return;
  squadScores.join(eventPlayer, id);
  try {
    openingJoins.set(id, { p: eventPlayer, t: teamTime() });
  } catch {}
  if (initialStarted && !joinAt.has(id)) {
    joinAt.set(id, teamTime());
    if (initialSlots.has(id)) seenAt.set(id, teamTime());
  }
  const preSlot = initialSlots.get(id) ?? lateSlots.get(id);
  if (!preSlot || !mod.Equals(preSlot.player, eventPlayer)) cancelInitial(eventPlayer);
  admitLate(eventPlayer);
  const eventInfo = { eventPlayer };
  if (mod.IsPlayerValid(eventPlayer)) ammoResupplyLastUsedByPlayerId.delete(mod.GetObjId(eventPlayer));
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}
export function OnPlayerUndeploy(eventPlayer: mod.Player) {
  const replay = () => OnPlayerUndeploy(eventPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  // @ai retire
  if (eventPlayer == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  if (!Number.isInteger(id) || id < 0) return;
  const marker = mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar);
  if (marker == null || !mod.IsPlayerValid(eventPlayer)) return;
  let life: ScoreLife | undefined;
  try {
    life = playerScores.life(eventPlayer);
  } catch {
    return;
  }
  if (!life && playerScores.hasLife(id)) return; // obsolete actor for a reused ID
  if (life && tickets.samplePair(life)) return;
  if (!life) tickets.b20Release(eventPlayer, id);
  if (
    life &&
    // @standard ticketOwner
    (!life.ticketAI || mod.GetVariable(EnableCustomAIGlobalVar) !== true) &&
    // @end
    !life.death &&
    !life.spawnOOB &&
    !tickets.requestedSettlementRelease(eventPlayer, id)
  ) {
    const alive = tickets.aliveState(eventPlayer);
    const side = initialTeam(eventPlayer);
    const death = life.suspectDeath;
    life.suspectDeath = undefined;
    if (death && death.side === side && tickets.recentPair(death.time)) {
      if (alive === false) {
        life.death = {};
        finishScoreUndeploy(eventPlayer, marker, life);
      } else {
        void tickets.checkDelayedDeath(life, side);
      }
      return;
    }
    if (!mod.GetVariable(GameOngoingGlobalVar)) return;
    const time = mod.GetMatchTimeElapsed();
    if (alive === true) {
      life.pendingTicketRelease = undefined;
      life.liveRelease = { side, time };
      tickets.noteRelease("live");
      return;
    }
    if (!life.pendingTicketRelease || !tickets.recentPair(life.pendingTicketRelease.time)) {
      life.pendingTicketRelease = { side, time };
      tickets.noteRelease("pending");
    } else tickets.noteRelease("missing");
    return;
  }
  finishScoreUndeploy(eventPlayer, marker, life);
}
function finishScoreUndeploy(
  eventPlayer: mod.Player,
  marker: ReturnType<typeof mod.ObjectVariable>,
  life: ScoreLife | undefined,
  releaseSide?: number
) {
  if (marker == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  // @ai release
  mod.SetVariable(marker, false);
  slInterrupt(eventPlayer, "release");
  if (!life && lateSlots.has(id)) return;
  if (initialStarted && !preOpen && !playerScores.hasLife(id) && !manualSlots.has(id) && !lateSlots.has(id))
    return;
  rememberFirstLife(eventPlayer, false);
  const eventInfo = { eventPlayer, releaseSide };
  if (life) {
    life.point = undefined;
    if (life.death || life.spawnOOB) {
      if (life.oob) DisableOutOfBounds(eventInfo);
      mod.SetVariable(mod.ObjectVariable(eventPlayer, OutOfBoundsPlayerVar), false);
      mod.SetVariable(mod.ObjectVariable(eventPlayer, InvisibleWallTriggeredPlayerVar), false);
    }
  }
  if (initialUndeployed(eventPlayer)) {
    tickets.noteRelease("initial");
    if (life) life.held = true;
    mod.SetVariable(mod.ObjectVariable(eventPlayer, OnPointPlayerVar), false);
    return;
  }
  if (life && mod.IsPlayerValid(eventPlayer)) tickets.settle(undefined, eventInfo);
}
export function OnPlayerLeaveGame(eventNumber: number) {
  if (deferBoundaryLifecycle(() => OnPlayerLeaveGame(eventNumber))) return;
  // The engine reports only an ID. Keep the current occupant until two complete
  // snapshots say the ID is absent; repeats never count as roster evidence.
  const owner = rosterOwners.get(eventNumber);
  if (owner && !pendingRosterLeaves.has(eventNumber))
    pendingRosterLeaves.set(eventNumber, { owner, misses: 0 });
}
