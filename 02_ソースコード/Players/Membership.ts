function replaceRosterOwner(id: number, player: mod.Player) {
  const old = rosterOwners.get(id);
  if (old) {
    finishPlayerLeave(id, old);
    leftOpening.delete(id);
  }
  rosterOwners.set(id, { player });
}
function adoptRosterOwner(id: number, player: mod.Player) {
  const queued = pendingRosterChanges.get(id);
  pendingRosterChanges.delete(id); // any replay can call the exported handler again
  replaceRosterOwner(id, player);
  for (const event of queued?.events ?? [])
    if (sameRosterPlayer(event.player, player) === true) roundStep("roster_owner_replay", event.run);
}
function rememberRosterOwner(id: number, player: mod.Player, run: () => void) {
  if (!Number.isInteger(id) || id < 0) return false;
  const old = rosterOwners.get(id);
  if (old === undefined && !pendingRosterChanges.has(id)) {
    rosterOwners.set(id, { player });
    return true;
  }
  if (old && sameRosterPlayer(old.player, player) === true) return true;
  // An old valid handle can still emit Join/Deploy after an ID was reused.
  // Only an incoming handle corroborated by the active roster can take over.
  const roster = readLeaveRoster();
  const active = corroboratedRosterOwner(id, roster);
  if (active && sameRosterPlayer(active, player) === true &&
      (!old || sameRosterPlayer(active, old.player) === false)) {
    adoptRosterOwner(id, player);
    return true;
  }
  // A genuine new Join can precede roster propagation. Keep its actions in
  // order until we can prove occupancy. Never replay them into a new round.
  let retry = pendingRosterChanges.get(id);
  if (!retry) {
    retry = { tries: 0, events: [] };
    pendingRosterChanges.set(id, retry);
  }
  if (retry.events.length < 8) retry.events.push({ player, run });
  return false;
}
function deferPendingRosterEvent(player: mod.Player, run: () => void) {
  if (!pendingRosterChanges.size || player == null) return false;
  let id: number;
  try { id = mod.GetObjId(player); } catch { return false; }
  const waiting = pendingRosterChanges.get(id);
  // Only actions from a known candidate with an earlier pending Join/Deploy
  // may join this FIFO; a random same-ID death does not establish occupancy.
  if (!waiting?.events.some(event => sameRosterPlayer(event.player, player) === true)) return false;
  return !rememberRosterOwner(id, player, run);
}
function pollPlayerLeaves() {
  if (!pendingRosterLeaves.size && !pendingRosterChanges.size) {
    rosterPollAt = undefined;
    rosterPollTicks = 0;
    return;
  }
  const now = teamTime();
  // At most one complete roster read per half match-second, or after 60 polls
  // if that clock has paused/failed. Do not count one brief omission twice.
  if (rosterPollAt !== undefined && !(Number.isFinite(now) && now >= rosterPollAt + 0.5) &&
      ++rosterPollTicks < 60) return;
  rosterPollAt = Number.isFinite(now) && now >= 0 ? now : rosterPollAt ?? 0;
  rosterPollTicks = 0;
  const roster = readLeaveRoster();
  for (const [id, change] of pendingRosterChanges) {
    if (++change.tries > 12) {
      pendingRosterChanges.delete(id);
      roundFault("roster_owner_unverified");
      continue;
    }
    const active = corroboratedRosterOwner(id, roster), old = rosterOwners.get(id);
    if (!active || (old && sameRosterPlayer(old.player, active) !== false)) continue;
    if (!change.events.some(event => sameRosterPlayer(event.player, active) === true)) continue;
    adoptRosterOwner(id, active);
  }
  for (const [id, queued] of pendingRosterLeaves) {
    if (rosterOwners.get(id) !== queued.owner) {
      pendingRosterLeaves.delete(id);
      continue;
    }
    if (roster === undefined || roster.has(id) || lookupRosterOwner(id) !== undefined) {
      queued.misses = 0;
      continue;
    }
    if (++queued.misses >= 2) finishPlayerLeave(id, queued.owner);
  }
}
function finishPlayerLeave(eventNumber: number, owner: RosterOwner) {
  if (rosterOwners.get(eventNumber) !== owner) return;
  pendingRosterLeaves.delete(eventNumber);
  rosterOwners.delete(eventNumber);
  tickets.settlePendingDeaths(eventNumber, undefined, true, true);
  dropOobUi(eventNumber);
  const late = lateSlots.get(eventNumber);
  if (late) lateFinish(late, "left");
  lateUnlocks.delete(eventNumber);
  squadScores.leave(eventNumber);
  tickets.b20Leave(eventNumber);
  // @ai leave
  mixSeen.delete(eventNumber);
  mixLast.delete(eventNumber);
  // @ai dropClass
  playerScores.endLife(eventNumber);
  seenAt.delete(eventNumber);
  joinAt.delete(eventNumber);
  deploymentAudit.delete(eventNumber);
  if (collectingRoster) leftOpening.add(eventNumber);
  teamCancel(eventNumber, "left");
  initialSlots.delete(eventNumber);
  manualSlots.delete(eventNumber);
  movedHud.delete(eventNumber);
  lateSlots.delete(eventNumber);
  enrolledIds.delete(eventNumber);
  earlyLife.delete(eventNumber);
  ammoResupplyLastUsedByPlayerId.delete(eventNumber);
}
