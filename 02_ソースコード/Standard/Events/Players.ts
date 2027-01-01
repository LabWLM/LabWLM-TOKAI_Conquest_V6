export function OnPlayerDeployed(eventPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerDeployed(eventPlayer))) return;
  if (mod.IsPlayerValid(eventPlayer)) {
    const id = mod.GetObjId(eventPlayer);
    if (!rememberRosterOwner(id, eventPlayer, () => OnPlayerDeployed(eventPlayer))) return;
    // Deploy can be the first authoritative registration after a confirmed exit.
    // Accept a consistent positive roster or direct lookup, never absence or conflict.
    if (squadScores.squadDeparted.has(id)) {
      const registration = rosterOwners.get(id);
      const active = corroboratedRosterOwner(id, readLeaveRoster());
      if (active && registration && sameRosterPlayer(active, eventPlayer) === true &&
          sameRosterPlayer(registration.player, eventPlayer) === true &&
          rosterOwners.get(id) === registration) squadScores.join(eventPlayer, id);
    }
    tickets.settlePendingDeaths(id, eventPlayer);
  }
  slDeploy(eventPlayer);
  openingHuman(eventPlayer);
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
  observeStandardDeploy(eventPlayer);
  firstTeamRead(eventPlayer);
  rememberFirstLife(eventPlayer, true);
  initialDeployment(eventPlayer);
  if (manualReadback.size) void movedDeployment(eventPlayer);
  const eventInfo = { eventPlayer };
  mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  void confirmManualClaimOnDeploy(eventPlayer);
  playerScores.initializeCounters(eventPlayer);
  void OnPlayerDeployed_Add_Equipment_Action(eventInfo).catch(() => roundFault("deploy_equipment"));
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
  const joinRegistration = { id, owner: rosterOwners.get(id), epoch: initialEpoch };
  squadScores.join(eventPlayer, id);
  try {
    openingJoins.set(id, { p: eventPlayer, t: teamTime() });
  } catch {}
  if (initialStarted && !joinAt.has(id)) {
    joinAt.set(id, teamTime());
    if (initialSlots.has(id)) seenAt.set(id, teamTime());
  }
  // rememberRosterOwner already retires a replaced handle. A duplicate Join
  // must not cancel an in-flight HQ transfer on the same handle.
  watchAdmission();
  admitLate(eventPlayer);
  const eventInfo = { eventPlayer, joinRegistration };
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}
const hqActiveReleaseProbes = new WeakSet<InitialSlot>();
export function OnPlayerUndeploy(eventPlayer: mod.Player) {
  const replay = () => OnPlayerUndeploy(eventPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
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
  // A delayed release from another life must not acknowledge a still-live soldier.
  if (life && !life.death && tickets.requestedSettlementRelease(eventPlayer, id)) {
    const pending = manualSlots.get(id);
    if (pending && manualDown(eventPlayer)) pending.veto = true;
    if (pending?.veto) return;
    if (pending?.phase === "requested" && (pending.atStation || tickets.aliveState(eventPlayer) !== false)) {
      // Every notification supersedes the previous probe, never the ACK deadline.
      // Same request/life: a duplicate callback must not reset the two-sample probe.
      if (hqActiveReleaseProbes.has(pending)) return;
      hqActiveReleaseProbes.add(pending);
      pending.releaseRevision = (pending.releaseRevision ?? 0) + 1;
      void confirmManualRelease(pending, life, marker, pending.releaseRevision).catch(() => moveLog(id, "release_unreadable"));
      return;
    }
  }
  if (!life) tickets.b20Release(eventPlayer, id);
  if (
    life &&
    (!life.ticketAI || mod.GetVariable(EnableCustomAIGlobalVar) !== true) &&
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
async function confirmManualRelease(slot: InitialSlot, life: ScoreLife, marker: ReturnType<typeof mod.ObjectVariable>, revision: number) {
  // Only a real release that outlived a short SDK state lag can acknowledge this
  // request. A duplicate for a previous life must not change the live marker.
  try {
  let absent = 0;
  for (const delay of [0.1, 0.2, 0.3, 0.3, 0.3, 0.3, 0.2]) {
    await mod.Wait(delay);
    if (slot.releaseRevision !== revision || slot.phase !== "requested" || !sameInitialLife(slot) ||
        playerScores.life(slot.player) !== life || life.death) return;
    if (manualDown(slot.player)) slot.veto = true;
    if (slot.veto) return;
    absent = manualReleased(slot) ? absent + 1 : 0;
    if (absent >= (slot.atStation ? 2 : 1)) {
      moveLog(slot.id, "release_confirmed", { by: slot.atStation ? "position_inventory" : "inactive" });
      finishScoreUndeploy(slot.player, marker, life);
      return;
    }
  }
  hqReleaseEvidence(slot, "stale_release");
  moveLog(slot.id, "stale_release");
  } finally { hqActiveReleaseProbes.delete(slot); }
}
function finishScoreUndeploy(
  eventPlayer: mod.Player,
  marker: ReturnType<typeof mod.ObjectVariable>,
  life: ScoreLife | undefined,
  releaseSide?: number
) {
  if (marker == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  mod.SetVariable(marker, false);
  slInterrupt(eventPlayer, "release");
  if (!life && lateSlots.has(id)) return;
  if ((initialStarted || collectingRoster) && !preOpen && !playerScores.hasLife(id) && !manualSlots.has(id) && !lateSlots.has(id))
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
  try { contributionAudit.invalidate(eventNumber); } catch {}
  if (owner && !pendingRosterLeaves.has(eventNumber))
    pendingRosterLeaves.set(eventNumber, { owner, misses: 0 });
}
// A notification may arrive after SetTeam has already been verified. Preserve
// the context, not an inferred cause. No admission, award or move from here.
export function OnPlayerSwitchTeam(eventPlayer: mod.Player, eventTeam: mod.Team) {
  try {
    if (!mod.IsPlayerValid(eventPlayer)) return;
    const id = mod.GetObjId(eventPlayer);
    try { contributionAudit.invalidate(id); } catch {}
    const current = activeMove(id);
    const recent = current ?? manualReadback.get(id) ?? deploymentAudit.get(id);
    const slot = recent && mod.Equals(recent.player, eventPlayer) ? recent : undefined;
    if (!slot && initialHuman(eventPlayer) !== true) return;
    const notice = mod.Equals(eventTeam, mod.GetTeam(1)) ? 1 : mod.Equals(eventTeam, mod.GetTeam(2)) ? 2 : 0;
    console.log("[P3SW40] " + JSON.stringify({
      t: teamTime(), wall: Date.now(), id, notice, actual: initialTeam(eventPlayer),
      context: slot?.manual ? "manual" : slot?.late ? "late" : slot ? "initial" : "none",
      phase: slot ? current ? slot.phase : "recent" : "none",
      target: slot?.target ?? 0, gated: !!slot?.gated, alive: tickets.aliveState(eventPlayer) ?? null
    }));
  } catch {}
}
