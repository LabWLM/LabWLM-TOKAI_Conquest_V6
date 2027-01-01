export function OnPlayerEarnedKill(
  eventPlayer: mod.Player,
  eventOtherPlayer: mod.Player,
  eventDeathType: mod.DeathType,
  eventWeaponUnlock: mod.WeaponUnlock
) {
  if (deferBoundaryLifecycle(() =>
    OnPlayerEarnedKill(eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock))) return;
  const eventInfo = { eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock };
  let eventNum = 0;
  OnPlayerEarnedKill_Earn_Kill(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
  k81Observe("earned",eventOtherPlayer,eventPlayer);
}
export function OnPlayerEarnedKillAssist(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerEarnedKillAssist(eventPlayer, eventOtherPlayer))) return;
  const eventInfo = { eventPlayer, eventOtherPlayer };
  let eventNum = 2;
  OnPlayerEarnedKillAssist_Kill_assist(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnRevived(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
  const replay = () => OnRevived(eventPlayer, eventOtherPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  // The recipient guard is inside awardRevive. Patient recovery is independent.
  tickets.noteRevive();
  const eventInfo = { eventPlayer, eventOtherPlayer };
  if (mod.IsPlayerValid(eventPlayer))
    mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  const revivedLife = playerScores.life(eventPlayer);
  if (!revivedLife && mod.IsPlayerValid(eventPlayer)) {
    rememberFirstLife(eventPlayer, false);
    initialDeployment(eventPlayer);
  }
  if (revivedLife) {
    if (revivedLife.held || tickets.requestedSettlementRelease(eventPlayer, mod.GetObjId(eventPlayer))) {
      cancelInitial(eventPlayer);
      revivedLife.held = false;
    }
    slRevived(eventPlayer, revivedLife);
    revivedLife.syncCheck = undefined;
    revivedLife.suspectDeath = undefined;
    revivedLife.liveRelease = undefined;
    revivedLife.death = undefined;
    revivedLife.pendingTicketRelease = undefined;
  }
  playerScores.awardRevive(eventInfo);
}
export async function OnPlayerDied(
  eventPlayer: mod.Player,
  eventOtherPlayer: mod.Player,
  eventDeathType: mod.DeathType,
  eventWeaponUnlock: mod.WeaponUnlock
) {
  const replay = () => {
    void OnPlayerDied(eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock).catch(() =>
      roundFault("boundary_death"));
  };
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  const observed = playerScores.life(eventPlayer);
  if (observed && tickets.samplePair(observed)) return;
  if (observed?.pendingTicketRelease && !tickets.recentPair(observed.pendingTicketRelease.time))
    observed.pendingTicketRelease = undefined;
  // A late death notification can identify the same player but a different
  // deployment. Do not retire a visibly live soldier or consume a live release.
  if (
    observed &&
    !observed.death &&
    !observed.spawnOOB &&
    tickets.aliveState(eventPlayer) === true
  ) {
    if (observed.held || tickets.requestedSettlementRelease(eventPlayer, mod.GetObjId(eventPlayer))) return;
    observed.pendingTicketRelease = undefined;
    if (observed.liveRelease) {
      const { side, time } = observed.liveRelease;
      observed.liveRelease = undefined;
      if (tickets.recentPair(time)) void tickets.checkDelayedDeath(observed, side);
      return;
    }
    observed.suspectDeath = { side: initialTeam(eventPlayer), time: mod.GetMatchTimeElapsed() };
    return;
  }
  if (observed) observed.suspectDeath = undefined;
  if (observed?.oob) DisableOutOfBounds({ eventPlayer });
  k81Observe("died",eventPlayer,eventOtherPlayer);
  areaHit(eventPlayer, eventOtherPlayer, undefined, eventDeathType, true);
  slDeath(eventPlayer);
  tickets.noteDeath(eventPlayer);
  rememberFirstLife(eventPlayer, false);
  const life = playerScores.life(eventPlayer);
  // An apparently live release might belong to an old spawn. Do not debit
  // on death: a later revive must still cancel the confirmed pair.
  if (life?.liveRelease && !life.death) {
    const signal = life.liveRelease;
    if (!life.held && !life.spawnOOB && tickets.recentPair(signal.time) &&
        signal.side !== 0 && initialTeam(eventPlayer) === signal.side) {
      signal.confirmed = true;
    }
  }
  if (life) {
    life.death = {};
    life.spawnOOB = false;
    life.point = undefined;
    if (!mod.GetVariable(GameOngoingGlobalVar)) playerScores.endLife(mod.GetObjId(eventPlayer));
  }
  initialDeath(eventPlayer);
  const eventInfo = { eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock };
  mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), false);
  const pending = life?.pendingTicketRelease;
  if (pending && life === playerScores.life(eventPlayer) && !life.held) {
    life.pendingTicketRelease = undefined;
    finishScoreUndeploy(
      eventPlayer,
      mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar),
      life,
      pending.side
    );
  }
  await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}
// Confirmed live-release pairs belong to exactly one deployment. Keep the
// revive window open until a lifecycle boundary. Never charge a lone death.
export async function OnPlayerDamaged(
  eventPlayer: mod.Player,
  eventOtherPlayer: mod.Player,
  eventDamageType: mod.DamageType,
  eventWeaponUnlock: mod.WeaponUnlock
) {
  const eventInfo = { eventPlayer, eventOtherPlayer, eventDamageType, eventWeaponUnlock };
  k81Observe("damaged",eventPlayer,eventOtherPlayer);
  areaHit(eventPlayer, eventOtherPlayer, eventDamageType);
}
