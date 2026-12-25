function rememberFirstLife(p: mod.Player, deploy: boolean) {
  if (!initialStarted || !startRosterKnown) return;
  try {
    const id = mod.GetObjId(p);
    if (enrolledIds.has(id)) return;
    if (collectingRoster) {
      openingMember(p, "life_first", true);
      return;
    }
    earlyLife.set(id, deploy && !earlyLife.has(id) ? p : null);
  } catch {
    /* unknown identity is never admitted here */
  }
}
const lateUnlocks = new Map<number, InitialSlot>();
let lateToken = 0;
function lateLog(slot: InitialSlot, event: string, reason: string) {
  try {
    console.log(
      "[P3GATE] " +
        JSON.stringify({
          t: teamTime(),
          id: slot.id,
          n: slot.token,
          event,
          reason,
          from: slot.source ?? 0,
          to: slot.target,
          actual: initialTeam(slot.player)
        })
    );
  } catch {}
}
function lateUnlock(slot: InitialSlot, reason: string) {
  if (lateUnlocks.get(slot.id) !== slot) return;
  try {
    if (!mod.IsPlayerValid(slot.player) || mod.GetObjId(slot.player) !== slot.id) {
      lateUnlocks.delete(slot.id);
      lateLog(slot, "discard", "invalid_actor");
      return;
    }
    mod.EnablePlayerDeploy(slot.player, true);
    lateUnlocks.delete(slot.id);
    lateLog(slot, "allow", reason);
  } catch {
    if (!slot.retry) lateLog(slot, "retry", reason);
    slot.retry = teamTime() + 0.5;
  }
}
function lateWatch() {
  if (preOpen) { try { watchTeamPoints(teamTime()); } catch {} }
  if (!lateSlots.size && !lateUnlocks.size) return;
  const t = teamTime();
  for (const slot of lateSlots.values()) {
    if (!initialStarted || !Number.isFinite(t) || slot.until === undefined || t >= slot.until)
      lateFinish(slot, slot.reason ?? "timeout");
  }
  for (const slot of lateUnlocks.values()) if (!slot.retry || !(t < slot.retry)) lateUnlock(slot, "retry");
}
function lateFinish(slot: InitialSlot, reason: string) {
  if (lateSlots.get(slot.id) !== slot) return;
  lateSlots.delete(slot.id);
  teamRecord(slot, "result", reason, initialTeam(slot.player));
  if (slot.gated) {
    slot.gated = false;
    lateUnlocks.set(slot.id, slot);
    lateUnlock(slot, reason);
  }
}
function lateEnd() {
  for (const q of lateSlots.values()) lateFinish(q, "round_end");
  for (const q of lateUnlocks.values()) void lateFinalRetry(q);
}
async function lateFinalRetry(q: InitialSlot) {
  for (let i = 0; i < 6 && lateUnlocks.get(q.id) === q; i++) {
    lateUnlock(q, "round_end");
    if (lateUnlocks.get(q.id) !== q) return;
    try {
      await mod.Wait(0.25);
    } catch {}
  }
}
function lateGate(slot: InitialSlot) {
  lateUnlocks.delete(slot.id);
  slot.gated = true;
  mod.EnablePlayerDeploy(slot.player, false);
  lateLog(slot, "block", "joined");
}
function allowOpening() {
  mod.EnableAllPlayerDeploy(true);
  for (const q of lateSlots.values())
    if (q.gated)
      try {
        lateGate(q);
      } catch {
        lateFinish(q, "reblock_failed");
      }
  return true;
}
function admitLate(player: mod.Player) {
  if (!initialStarted || !startRosterKnown) return;
  try {
    if (!mod.IsPlayerValid(player)) return;
    const id = mod.GetObjId(player);
    if (!Number.isInteger(id) || id < 0 || enrolledIds.has(id)) return;
    if (collectingRoster) {
      openingMember(player, "join");
      return;
    }
    enrolledIds.add(id);
    const prior = earlyLife.has(id);
    earlyLife.delete(id);
    if (activeMove(id) || initialHuman(player) === false) return;
    const slot: InitialSlot = {
      id,
      player,
      target: 0,
      late: true,
      phase: "queued",
      origin: "predeploy",
      source: initialTeam(player),
      token: ++lateToken,
      epoch: initialEpoch,
      until: teamTime() + 15
    };
    if (prior || playerScores.hasLife(id)) {
      teamRecord(slot, "result", "already_deployed");
      return;
    }
    if (initialHuman(player) === undefined) lateLog(slot, "unknown", "no_gate");
    lateSlots.set(id, slot);
    void decideLate(slot);
  } catch {}
}
// Balance human players only. Capacity is checked separately.
function lateTarget(slot: InitialSlot, source: number): number {
  const roster = mod.AllPlayers(),
    seen = new Set<number>();
  const counts = [0, 0, 0];
  const possible = [0, 0, 0];
  let self = false;
  for (const index of portalIndices(mod.CountOf(roster))) {
    const p = portalValue<mod.Player>(roster, index);

    if (!mod.IsPlayerValid(p)) continue;
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0 || seen.has(id)) continue;
    seen.add(id);
    if (id === slot.id) {
      if (!mod.Equals(p, slot.player) || initialTeam(p) !== source) return 0;
      self = true;
      // Count everyone except the joining player, including proven pending arrivals.
      continue;
    }
    const move = activeMove(id);
    if (
      move &&
      !move.veto &&
      move.confirmedAI === false &&
      move.target &&
      sameInitialLife(move) &&
      mod.Equals(move.player, p)
    ) {
      counts[move.target]++;
      continue;
    }
    const human = initialHuman(p);
    if (human === false) continue;
    const team = initialTeam(p);
    if (!team) {
      possible[1]++;
      possible[2]++;
    } else if (human === undefined) possible[team]++;
    else counts[team]++;
  }
  if (!self) return 0;
  for (const store of [initialSlots, manualSlots, lateSlots]) {
    for (const move of store.values()) {
      if (
        !seen.has(move.id) &&
        !move.veto &&
        move.confirmedAI === false &&
        move.target &&
        sameInitialLife(move)
      ) {
        counts[move.target]++;
        seen.add(move.id);
      }
    }
  }
  const opposite = 3 - source;
  slot.sample = counts.join("/") + "|" + possible.join("/");
  const gap = counts[source] - counts[opposite];
  const minGap = gap - possible[opposite],
    maxGap = gap + possible[source];
  if (minGap > 0) return opposite;
  if (maxGap < 0) return source;
  if (minGap === 0 && maxGap === 0) {
    if (slot.tieTarget === undefined) slot.tieTarget = Math.random() < 0.5 ? 1 : 2;
    return slot.tieTarget;
  }
  return 0; // uncertain human classification can change the balance decision
}
function lateCurrent(slot: InitialSlot) {
  return (
    initialStarted &&
    slot.epoch === initialEpoch &&
    lateSlots.get(slot.id) === slot &&
    mod.IsPlayerValid(slot.player) &&
    mod.GetObjId(slot.player) === slot.id &&
    !playerScores.hasLife(slot.id) &&
    mod.GetVariable(mod.ObjectVariable(slot.player, RuntimeSoldierAvailablePlayerVar)) !== true &&
    mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) !== true
  );
}
function lateEligible(slot: InitialSlot) {
  return (
    preOpen &&
    slot.gated &&
    lateCurrent(slot) &&
    initialHuman(slot.player) === true &&
    mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) === false &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    canMoveNow(slot.id, false)
  );
}
async function decideLate(slot: InitialSlot) {
  let reason = "timeout",
    waitBlock = "",
    stable = 0,
    last = 0,
    lastTarget = 0,
    counts: string | undefined;
  try {
    for (let i = 0; i < 60; i++) {
      if (i) await mod.Wait(0.25);
      if (!lateCurrent(slot)) {
        reason = "invalid_or_deployed";
        return;
      }
      const t = teamTime();
      if (!Number.isFinite(t) || slot.until === undefined || t >= slot.until) {
        if (waitBlock) reason = waitBlock;
        return;
      }
      const human = initialHuman(slot.player);
      if (human === false) {
        reason = "bot";
        return;
      }
      if (human && !slot.gated) {
        lateGate(slot);
        teamRecord(slot, "admit", "predeploy");
      }
      if (
        !human ||
        !slot.gated ||
        !preOpen ||
        mod.GetVariable(GameOngoingGlobalVar) !== true ||
        mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) !== false
      ) {
        stable = 0;
        continue;
      }
      if (Array.from(lateSlots.values()).some((r) => r !== slot && r.phase === "sent")) {
        stable = 0;
        continue;
      }
      const source = initialTeam(slot.player),
        target = source ? lateTarget(slot, source) : 0;
      if (!target) {
        stable = 0;
        continue;
      }
      stable = last === source && lastTarget === target && slot.sample === counts ? stable + 1 : 1;
      last = source;
      lastTarget = target;
      counts = slot.sample;
      if (stable < 3 || !lateEligible(slot)) continue;
      if (
        initialTeam(slot.player) !== source ||
        lateTarget(slot, source) !== target ||
        slot.sample !== counts
      ) {
        stable = 0;
        continue;
      }
      if (source !== target && slot.until - t < 4.25) {
        reason = waitBlock || "deadline";
        return;
      }
      slot.source = source;
      slot.target = target;
      slot.confirmedAI = false;
      deploymentAudit.set(slot.id, slot);
      if (source === target) {
        reason = "balance_keep";
        return;
      }
      const team = mod.GetTeam(target);
      if (team == null || !lateEligible(slot) || initialTeam(slot.player) !== source) {
        reason = "changed_before_assignment";
        return;
      }
      const blocked = capacityBlock(slot, target, "late_set", true);
      if (blocked) {
        if (waitBlock !== blocked) lateLog(slot, "waiting_capacity", blocked);
        waitBlock = blocked;
        slot.reason = blocked;
        // Do not advertise a reservation until the SDK call is sent.
        slot.confirmedAI = undefined;
        deploymentAudit.delete(slot.id);
        continue;
      }
      waitBlock = "";
      slot.reason = undefined;
      slot.phase = "sent";
      teamRecord(slot, "set", "balance_predeploy", source);
      mod.SetTeam(slot.player, team);
      let seen = false,
        ok = 0;
      for (let k = 0; k <= 64; k++) {
        if (k) await mod.Wait(0.25);
        if (!lateCurrent(slot)) {
          reason = "interrupted";
          return;
        }
        const matched = lateEligible(slot) && initialTeam(slot.player) === target;
        if (matched) seen = true;
        ok = matched ? ok + 1 : 0;
        if (k >= 4 && ok >= 3) break;
        slot.reason = seen ? "overwritten_or_unstable" : "unconfirmed";
        const check = teamTime();
        if (!Number.isFinite(check) || check >= slot.until) break;
        if (slot.phase === "sent" && check - t >= 4) {
          slot.phase = "ready";
          slot.confirmedAI = undefined;
          lateLog(slot, "pending", "use_actual_team");
        }
      }
      reason = ok >= 3 ? "confirmed" : seen ? "overwritten_or_unstable" : "unconfirmed";
      return;
    }
  } catch {
    reason = "exception";
  } finally {
    if (reason === "timeout" && waitBlock) reason = waitBlock;
    lateFinish(slot, reason);
  }
}
