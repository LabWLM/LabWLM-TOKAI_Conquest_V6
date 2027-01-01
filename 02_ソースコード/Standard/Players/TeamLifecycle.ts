function cancelInitial(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  try {
    const id = mod.GetObjId(player);
    const slot = activeMove(id);
    if (!slot || !mod.Equals(slot.player, player)) return;
    // Once sent, only readback, expiry or a confirmed exit can release this gate.
    // An old deploy/revive notification is not evidence that SetTeam finished.
    if (slot.manual && slot.phase === "sent" && slot.gated) return;
    teamCancel(id, "life_or_join_changed");
    if (initialSlots.get(id) === slot) initialSlots.delete(id);
    if (manualSlots.get(id) === slot) {
      releaseTeamGate(slot, "manual_cancelled");
      manualSlots.delete(id);
    }
    if (lateSlots.get(id) === slot) lateFinish(slot, "life_or_join_changed");
  } catch {
    // An unreadable ID or stale player event must not cancel other actors.
  }
}
function initialDeath(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  let replay = false;
  try {
    const slot = activeMove(mod.GetObjId(player));
    if (slot?.manual && mod.Equals(slot.player, player)) moveLog(slot.id, "death", { phase: slot.phase });
    replay = slot?.phase === "ack" && sameInitialLife(slot) && mod.Equals(slot.player, player);
  } catch {
    /* uncertain identity: cancel only */
  }
  cancelInitial(player);
  if (replay && mod.IsPlayerValid(player)) tickets.settle(undefined, { eventPlayer: player, replay: true });
}
function initialDeployment(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  try {
    if (!mod.IsPlayerValid(player)) return;
    const slot = activeMove(mod.GetObjId(player));
    if (!slot || !mod.Equals(slot.player, player)) return;
    if (slot.late) {
      lateFinish(slot, "already_deployed");
      return;
    }
  } catch {
    return; /* unknown actor: do not cancel by ID */
  }
  cancelInitial(player);
}
function initialUndeployed(player: mod.Player): boolean {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return false;
  try {
    const slot = activeMove(mod.GetObjId(player));
    if (slot?.phase === "ack" && sameInitialLife(slot) && mod.Equals(slot.player, player)) return true;
    if (slot && slot.phase === "requested" && sameInitialLife(slot) && mod.Equals(slot.player, player)) {
      slot.phase = "ack";
      if (slot.manual) {
        try {
          mod.SetVariable(mod.ObjectVariable(player, InvisibleWallTriggeredPlayerVar), false);
          DisableOutOfBounds({ eventPlayer: player });
        } catch {
          slot.veto = true;
        }
      }
      slot.ackTime = mod.GetMatchTimeElapsed();
      if (slot.manual) moveLog(slot.id, "ack", { veto: !!slot.veto });
      return true;
    }
  } catch {
    /* fall through to the original P3 handler */
  }
  cancelInitial(player);
  return false;
}

function resetTeamMoves(boundaryAlreadyFresh: boolean) {
  // The engine has already rolled over: never issue per-player unlocks for old handles.
  if (!boundaryAlreadyFresh) roundStep("late_end", lateEnd);
  roundStep("close_end", closeOpening);
  carriedTeamClaims.clear();
  manualSlots.clear();
  manualReadback.clear();
  seenAt.clear();
  joinAt.clear();
  deploymentAudit.clear();
  lateSlots.clear();
  enrolledIds.clear();
  earlyLife.clear();
  startRosterKnown = false;
  resetTeamPoints();
}
