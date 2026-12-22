function interruptInitial(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  const id = mod.GetObjId(player);
  const slot = lateSlots.get(id) ?? initialSlots.get(id);
  if (slot?.phase === "requested" || slot?.phase === "ack" || slot?.phase === "sent") {
    slot.veto = true;
  } else {
    teamCancel(id, "manual");
    initialSlots.delete(id);
    if (slot?.late) lateFinish(slot, "manual");
  }
}
const movedHud = new Map<number, InitialSlot>();
function refreshMoveHud(slot: InitialSlot, reason: string) {
  if (readyAttackClosed || !mod.GetVariable(GameOngoingGlobalVar)) return;
  try {
    mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
    if (mod.GetVariable(EnableHeaderUIGlobalVar)) mod.SetAllObjectivesUIEnabled(true);
    moveLog(slot.id, "hud", { reason });
  } catch {
    moveLog(slot.id, "hud_error", { reason });
  }
}
async function movedDeployment(player: mod.Player) {
  if (!movedHud.size) return;
  try {
    const id = mod.GetObjId(player),
      slot = movedHud.get(id);
    if (!slot) return;
    movedHud.delete(id);
    if (!mod.Equals(slot.player, player) || initialHuman(player) !== true) return;
    const epoch = initialEpoch,
      life = playerScores.life(player);
    if (!life) return;
    await mod.Wait(0.5);
    if (
      epoch !== initialEpoch ||
      readyAttackClosed ||
      life !== playerScores.life(player) ||
      life.death ||
      life.held ||
      activeMove(id)
    )
      return;
    const side = initialTeam(player);
    moveLog(id, "deploy", { side, target: slot.target });
    if (side === slot.target) refreshMoveHud(slot, "deploy");
  } catch {}
}
async function manualTeamSwitch(player: mod.Player) {
  try {
    if (mod.GetVariable(GameOngoingGlobalVar) !== true || initialHuman(player) !== true) return;
    const id = mod.GetObjId(player);
    if (
      !Number.isInteger(id) ||
      id < 0 ||
      activeMove(id) ||
      mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true ||
      mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true
    )
      return;
    const from = initialTeam(player);
    if (!from) return;
    const target = 3 - from;
    const own = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(from), TeamScoreTeamVar));
    const other = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(target), TeamScoreTeamVar));
    const allow = Number.isFinite(own) && Number.isFinite(other) && own > other;
    moveLog(id, "E", { from, target, own, other, allow });
    if (!allow) return;
    const slot: InitialSlot = { id, player, target, phase: "running", manual: true };
    if (capacityBlock(slot, target, "manual_entry")) return;
    manualSlots.set(id, slot);
    try {
      for (let k = 0; k < 21 && !canMoveNow(id, false); k++) {
        await mod.Wait(0.25);
        if (
          manualSlots.get(id) !== slot ||
          !currentInitial(slot) ||
          initialTeam(player) !== from ||
          mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true ||
          mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true
        )
          return;
      }
      if (!canMoveNow(id, false)) {
        moveLog(id, "joining_timeout");
        return;
      }
      await assignManualTeam(slot);
    } finally {
      if (manualSlots.get(id) === slot) manualSlots.delete(id);
    }
  } catch {
    /* No speculative move on missing player or team state. */
  }
}
async function assignManualTeam(slot: InitialSlot) {
  try {
    const player = slot.player;
    if (!currentInitial(slot)) return;
    const source = initialTeam(player);
    if (!source || source === slot.target || !canMoveNow(slot.id, false)) return;
    const alive = mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive);
    if (alive === true) {
      if (!currentInitial(slot) || initialTeam(player) !== source) return;
      if (mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true) return;
      slot.source = source;
      slot.confirmedAI = false;
      if (capacityBlock(slot, slot.target, "manual_undeploy")) return;
      slot.phase = "requested";
      const requestTime = mod.GetMatchTimeElapsed();
      moveLog(slot.id, "request");
      mod.UndeployPlayer(player);
      const ackLimit = 2;
      for (let i = 0; i < 24; i++) {
        if (!sameInitialLife(slot)) return;
        if (manualSlots.get(slot.id)?.phase === "ack") break;
        if (mod.GetMatchTimeElapsed() - requestTime > ackLimit) break;
        await mod.Wait(0.1);
      }
      if (
        !sameInitialLife(slot) ||
        manualSlots.get(slot.id)?.phase !== "ack" ||
        slot.ackTime === undefined ||
        !(slot.ackTime >= requestTime && slot.ackTime - requestTime <= ackLimit)
      ) {
        moveLog(slot.id, "expired", { requestTime, ack: slot.ackTime });
        return;
      }
      await mod.Wait(0.5);
      if (!sameInitialLife(slot) || manualSlots.get(slot.id)?.phase !== "ack") return;
      const delta = mod.GetMatchTimeElapsed() - slot.ackTime;
      const marker = mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar));
      const actual = initialTeam(player);
      const target = mod.GetTeam(slot.target);
      const why = !(delta >= 0 && delta <= 1.1)
        ? "expired"
        : marker !== false
          ? "marker"
          : actual !== source
            ? "source_changed"
            : target == null
              ? "target_null"
              : "pass";
      if (slot.veto || why !== "pass" || !sameInitialLife(slot) || initialTeam(player) !== source) {
        moveLog(slot.id, "abort", { why, veto: !!slot.veto, delta, actual });
        return;
      }
      if (capacityBlock(slot, slot.target, "manual_set")) {
        slot.veto = true; // capacityBlock already notified the player.
        return;
      }
      slot.phase = "sent";
      movedHud.set(slot.id, slot);
      moveLog(slot.id, "set", { source, target: slot.target, delta });
      mod.SetTeam(player, target);
      for (let n = 0; n <= 4; n++) {
        if (!sameInitialLife(slot)) return;
        const after = initialTeam(player);
        if (after === slot.target || n === 4) {
          moveLog(slot.id, "verify", { after, target: slot.target });
          if (after === slot.target) refreshMoveHud(slot, "verify");
          return;
        }
        await mod.Wait(0.25);
      }
    }
  } catch {
    moveLog(slot.id, "exception", { phase: slot.phase });
  } finally {
    if (manualSlots.get(slot.id) === slot) {
      manualSlots.delete(slot.id);
      if (
        slot.phase !== "running" &&
        mod.IsPlayerValid(slot.player) &&
        initialTeam(slot.player) !== slot.target
      ) {
        movedHud.delete(slot.id);
        if (!slot.veto || slot.phase !== "ack") {
          try {
            mod.DisplayNotificationMessage(mod.Message(mod.stringkeys.move_unknown), slot.player);
          } catch {
            moveLog(slot.id, "notice_error");
          }
        }
      }
    }
  }
}
