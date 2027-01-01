function rememberFirstLife(p: mod.Player, deploy: boolean) {
  if (!initialStarted || !startRosterKnown) {
    if (deploy && !roundFinishing && mod.IsPlayerValid(p)) openingMember(p, "life_before_start", true);
    return;
  }
  try {
    const id = mod.GetObjId(p);
    if (enrolledIds.has(id)) return;
    if (collectingRoster) {
      openingMember(p, "life_first", true);
      return;
    }
    earlyLife.set(id, p);
  } catch {
    /* unknown identity is never admitted here */
  }
}
const lateUnlocks = new Map<number, InitialSlot>();
let lateToken = 0;
function lateLog(slot: InitialSlot, event: string, reason: string) {
  if (slot.manual) return moveLog(slot.id, "deploy_" + event, { reason });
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
    if (!mod.IsPlayerValid(slot.player)) {
      // A transient invalid handle does not prove leave. Confirmed exits and
      // ID replacements cancel this retry in finishPlayerLeave.
      if (!slot.retry) lateLog(slot, "retry", "actor_unavailable");
      slot.retry = teamTime() + 0.5;
      return;
    }
    if (mod.GetObjId(slot.player) !== slot.id) {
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
  // Only the identical late slot with nine consecutive successful reads reaches confirmed.
  if (reason === "confirmed" && carriedTeamClaims.get(slot.id) === slot) {
    carriedTeamClaims.delete(slot.id);
    moveLog(slot.id,"carry_release",{target:slot.target,why:"late_confirmed",epoch:initialEpoch});
  }
  if ((slot.phase === "sent" || slot.phase === "ready") && reason !== "confirmed" && reason !== "left" && reason !== "round_end")
    retainTeamClaim(slot,"late_"+reason);
  lateSlots.delete(slot.id);
  const actual = initialTeam(slot.player);
  if (slot.gated && actual && !playerScores.hasLife(slot.id) && initialStarted &&
      initialHuman(slot.player) === true && reason !== "left" && reason !== "round_end") {
    slot.gateSide = actual;
    deploymentAudit.set(slot.id, slot);
  }
  teamRecord(slot, "result", reason, actual);
  releaseTeamGate(slot, reason);
  lateHint(slot);
}
function releaseTeamGate(slot: InitialSlot, reason: string) {
  if (!slot.gated) return;
  slot.gated = false;
  lateUnlocks.set(slot.id, slot);
  lateUnlock(slot, reason);
}
function lateEnd() {
  for (const q of manualSlots.values()) releaseTeamGate(q, "round_end");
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
function lateGate(slot: InitialSlot, reason = "joined") {
  lateUnlocks.delete(slot.id);
  slot.gated = true;
  mod.EnablePlayerDeploy(slot.player, false);
  lateLog(slot, "block", reason);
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
    const prior = earlyLife.get(id);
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
    if ((prior && sameRosterPlayer(prior, player) !== false) || playerScores.hasLife(id)) {
      teamRecord(slot, "result", "already_deployed");
      return;
    }
    lateSlots.set(id, slot);
    void decideLate(slot);
  } catch {}
}
// Balance human players only. Capacity is checked separately.
function lateTarget(slot: InitialSlot, source: number): number {
  const roster = mod.AllPlayers(),
    seen = new Set<number>();
  const refs = new Map<number,mod.Player>(), invalidRefs = new Set<mod.Player>();
  const counts = [0, 0, 0];
  const possible = [0, 0, 0];
  const now = teamTime();
  let self = false;
  for (const index of portalIndices(mod.CountOf(roster))) {
    const p = portalValue<mod.Player>(roster, index);

    // An invalid row may be either team and may be human; never call it absent.
    if (!mod.IsPlayerValid(p)) { possible[1]++; possible[2]++; continue; }
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0) {
      if (!invalidRefs.has(p)) { invalidRefs.add(p); possible[1]++; possible[2]++; }
      continue;
    }
    if (seen.has(id)) {
      const old=refs.get(id);
      if (old != null && sameRosterPlayer(old,p) === true) continue;
      slot.sample="identity_ambiguous";
      return 0; // cannot trust a prior count for an ambiguous numeric ID
    }
    seen.add(id); refs.set(id,p);
    if (id === slot.id) {
      if (!mod.Equals(p, slot.player) || initialTeam(p) !== source) return 0;
      self = true;
      // Count everyone except the joining player, including proven pending arrivals.
      continue;
    }
    const move = activeMove(id);
    const recent = manualReadback.get(id);
    if (
      (move && !move.veto && move.confirmedAI === false && move.target &&
        sameInitialLife(move) && mod.Equals(move.player, p)) ||
      (recent && recent.until !== undefined && now < recent.until && mod.Equals(recent.player, p))
    ) {
      // Reserve the seat separately. Until a move is settled, the person
      // can still be on either side, even after one matching SDK read.
      possible[1]++;
      possible[2]++;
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
        possible[1]++;
        possible[2]++;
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
// An undeployed soldier may not have readable state yet. Wait for a definite
// false before SetTeam, but keep a known new human gated while it settles.
function lateAlive(slot: InitialSlot): boolean | undefined {
  try { return mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive); }
  catch { return undefined; }
}
function lateCurrent(slot: InitialSlot) {
  return (
    initialStarted &&
    slot.epoch === initialEpoch &&
    lateSlots.get(slot.id) === slot &&
    mod.IsPlayerValid(slot.player) &&
    mod.GetObjId(slot.player) === slot.id &&
    !playerScores.hasLife(slot.id) &&
    lateAlive(slot) !== true
  );
}
function lateEligible(slot: InitialSlot) {
  return (
    preOpen &&
    slot.gated &&
    lateCurrent(slot) &&
    initialHuman(slot.player) === true &&
    lateAlive(slot) === false &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    canMoveNow(slot.id, false)
  );
}
async function decideLate(slot: InitialSlot) {
  let reason = "timeout",
    waitBlock = "",
    knownHuman = false,
    stable = 0,
    last = 0,
    lastTarget = 0;
  try {
    for (let i = 0; i < 60; i++) {
      if (i) await mod.Wait(0.25);
      if (lateSlots.get(slot.id) === slot && initialStarted && slot.epoch === initialEpoch &&
          !mod.IsPlayerValid(slot.player)) {
        stable = 0;
        continue;
      }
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
      // Classify within the normal join grace period. Never open a gate
      // for a still-unknown player and close it again for the same arrival.
      if (human && !knownHuman) {
        knownHuman = true;
        if (!slot.gated) lateGate(slot);
        teamRecord(slot, "admit", "predeploy");
      } else if (!knownHuman && i === 0) {
        lateGate(slot, "classifying");
      } else if (!knownHuman && i >= JOIN_SETTLE * 4) {
        reason = "unclassified";
        return;
      }
      if (human && slot.gated && preOpen && !slot.hint && i >= 2) lateHint(slot, "balance");
      if (
        !human ||
        !slot.gated ||
        !preOpen ||
        mod.GetVariable(GameOngoingGlobalVar) !== true ||
        lateAlive(slot) !== false
      ) {
        stable = 0;
        continue;
      }
      // No roster scans during the first part of the SDK join grace period.
      const joined = joinAt.get(slot.id);
      if (joined !== undefined && t - joined < JOIN_SETTLE - 1) continue;
      const source = initialTeam(slot.player),
        target = source ? lateTarget(slot, source) : 0;
      if (!target) {
        stable = 0;
        continue;
      }
      // The counts can change without changing the decision. All outstanding
      // moves must permit the same choice in both the success and failure cases.
      stable = last === source && lastTarget === target ? stable + 1 : 1;
      last = source;
      lastTarget = target;
      const counts = slot.sample;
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
        if (waitBlock !== blocked) moveLog(slot.id,"late_capacity42",{target,reason:blocked,humanSample:slot.sample});
        lateHint(slot, blocked === "team_full" ? "capacity" : "balance");
        waitBlock = blocked;
        slot.reason = blocked;
        // Do not advertise a reservation until the SDK call is sent.
        slot.confirmedAI = undefined;
        continue;
      }
      waitBlock = "";
      slot.reason = undefined;
      slot.phase = "sent";
      teamRecord(slot, "set", "balance_predeploy", source);
      // A void SDK call may have reached the server even if it throws locally.
      // Keep the original gate until readback. Never issue a second request.
      let failed = false;
      try { mod.SetTeam(slot.player, team); }
      catch { failed = true; lateLog(slot, "set_error", "await_readback"); }
      if (slot.gated) lateHint(slot, "verify");
      let seen = false,
        ok = 0;
      for (let k = 0; k <= 64; k++) {
        if (k) await mod.Wait(0.25);
        if (!initialStarted || slot.epoch !== initialEpoch || lateSlots.get(slot.id) !== slot || playerScores.hasLife(slot.id)) {
          reason = "interrupted";
          return;
        }
        // A single missing or invalid handle is not a leave or a deployment.
        let matched = false;
        try { matched = lateEligible(slot) === true && initialTeam(slot.player) === target; } catch {}
        if (matched) seen = true;
        ok = matched ? ok + 1 : 0;
        // Require a stable window after the first matching sample, not after dispatch.
        if (ok >= 9) break;
        slot.reason = seen ? "overwritten_or_unstable" : failed ? "exception" : "unconfirmed";
        const check = teamTime();
        if (!Number.isFinite(check) || check >= slot.until) break;
        if (slot.phase === "sent" && check - t >= 4) {
          retainTeamClaim(slot,"late_readback_pending");
          slot.phase = "ready";
          slot.confirmedAI = undefined;
          lateLog(slot, "pending", "use_actual_team");
        }
      }
      reason = ok >= 9 ? "confirmed" : slot.reason ?? "unconfirmed";
      return;
    }
  } catch {
    reason = "exception";
  } finally {
    if (reason === "timeout" && waitBlock) reason = waitBlock;
    lateFinish(slot, reason);
  }
}
