function openingMember(p: mod.Player, origin: string, deployed = false) {
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p);
  if (!Number.isInteger(id) || id < 0 || enrolledIds.has(id)) return;
  if (leftOpening.has(id) && origin === "scan") return;
  if (!rosterOwners.has(id)) rosterOwners.set(id, { player: p });
  seenAt.set(id, teamTime());
  enrolledIds.add(id);
  if (initialHuman(p) === false || activeMove(id)) return;
  const slot: InitialSlot = { id, player: p, target: 0, phase: "queued", origin, source: initialTeam(p) };
  if (deployed) {
    teamRecord(slot, "result", "already_deployed", slot.source);
    return;
  }
  initialSlots.set(id, slot);
}
function scanOpening(origin: string) {
  try {
    const roster = mod.AllPlayers(),
      n = mod.CountOf(roster);
    for (const i of portalIndices(n))
      try {
        openingMember(portalValue<mod.Player>(roster, i), origin);
      } catch {}
    startRosterKnown = true;
  } catch {}
}
function takeInitialRoster() {
  if (initialStarted) return;
  initialStarted = true;
  preOpen = false;
  startRosterKnown = true;
  collectingRoster = true;
  leftOpening.clear();
  scanOpening("start");
}
function closeOpening() {
  collectingRoster = false;
  try {
    for (const slot of initialSlots.values())
      teamRecord(slot, "result", slot.reason ?? "ineligible_or_solo", initialTeam(slot.player));
  } finally {
    initialSlots.clear();
    leftOpening.clear();
  }
}
function preValid(slot: InitialSlot, epoch: number): boolean {
  return (
    !preOpen &&
    epoch === initialEpoch &&
    initialStarted &&
    initialSlots.get(slot.id) === slot &&
    mod.IsPlayerValid(slot.player) &&
    mod.GetObjId(slot.player) === slot.id &&
    mod.GetVariable(mod.ObjectVariable(slot.player, RuntimeSoldierAvailablePlayerVar)) !== true
  );
}
async function dispatchInitial(epoch: number) {
  const stable = new Map<number, number>(),
    sides = new Map<number, number>();
  if (!initialStarted || initialDispatched || preOpen || initialEpoch !== epoch) return;
  initialDispatched = true;
  for (let step = 0; step <= 8; step++) {
    if (epoch !== initialEpoch || initialSlots.size < 2) return;
    let ready = 0;
    for (const slot of initialSlots.values()) {
      try {
        if (!preValid(slot, epoch)) {
          teamRecord(slot, "result", "invalid_or_deployed");
          initialSlots.delete(slot.id);
          continue;
        }
        const human = initialHuman(slot.player);
        const side = initialTeam(slot.player);
        const alive =
          human === true ? mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) : undefined;
        const n =
          human === true && side !== 0 && alive === false
            ? sides.get(slot.id) === side
              ? (stable.get(slot.id) ?? 0) + 1
              : 1
            : 0;
        sides.set(slot.id, side);
        stable.set(slot.id, n);
        slot.reason = n >= 3 ? "solo" : "unstable";
        if (human === false) initialSlots.delete(slot.id);
        else if (n >= 3 && canMoveNow(slot.id, true)) ready++;
        else if (n >= 3) slot.reason = "joining";
      } catch {
        stable.delete(slot.id); /* fail closed */
      }
    }
    if (ready === initialSlots.size || step === 8) break;
    await mod.Wait(0.25);
  }
  if (epoch !== initialEpoch) return;
  const slots = Array.from(initialSlots.values()).filter(
    (x) => (stable.get(x.id) ?? 0) >= 3 && canMoveNow(x.id, true)
  );
  if (slots.length < 2) return;
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = slots[i];
    slots[i] = slots[j];
    slots[j] = tmp;
  }
  const first = Math.random() < 0.5 ? 1 : 2;
  if (slots.length >= 3) {
    const same = slots.filter((q, i) => sides.get(q.id) === (i % 2 === 0 ? first : 3 - first)).length;
    if (same === 0 || same === slots.length) {
      const a = 2 * Math.floor(Math.random() * Math.ceil(slots.length / 2));
      const b = 1 + 2 * Math.floor(Math.random() * Math.floor(slots.length / 2));
      const tmp = slots[a];
      slots[a] = slots[b];
      slots[b] = tmp;
    }
  }
  const pending: InitialSlot[] = [];
  const queues: InitialSlot[][] = [[], [], []];
  for (const [i, slot] of slots.entries()) {
    slot.source = sides.get(slot.id);
    slot.target = i % 2 === 0 ? first : 3 - first;
    if (slot.source !== slot.target) queues[slot.target].push(slot);
    else {
      deploymentAudit.set(slot.id, slot);
      pending.push(slot);
    }
  }
  const current = () => initialEpoch === epoch && initialStarted && !preOpen;
  function eligible(slot: InitialSlot) {
    try {
      if (preValid(slot, epoch) && initialHuman(slot.player) === true &&
          mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) === false &&
          initialTeam(slot.player) === slot.source && canMoveNow(slot.id, true)) return true;
    } catch {}
    slot.reason = "changed_before_assignment";
    return false;
  }
  let attempted = 0;
  function send(slot: InitialSlot) {
    try {
      const target = mod.GetTeam(slot.target);
      if (target == null) { slot.reason = "target_invalid"; return; }
      deploymentAudit.set(slot.id, slot);
      slot.phase = "sent";
      teamRecord(slot, "set", "shuffle", slot.source);
      attempted++;
      // Reserve before calling the void SDK API. A failure or delayed readback
      // is not proof of an empty seat, so keep it reserved for this opening.
      pending.push(slot);
      slot.reason = "confirmation_interrupted";
      mod.SetTeam(slot.player, target);
    } catch {
      slot.reason = "exception";
      if (slot.phase !== "sent") {
        teamRecord(slot, "result", "exception", initialTeam(slot.player));
      }
    }
  }

  // SetTeam is a single-player operation, not an atomic reciprocal exchange.
  // At 32:32, wait briefly for a genuinely visible vacancy; do not submit
  // known-full transfers, move actors to Team0, or reserve phantom departures.
  let waits = 0;
  while (current() && (queues[1].length || queues[2].length)) {
    for (const q of queues) while (q.length && !eligible(q[0])) q.shift();
    const a = queues[1][0], b = queues[2][0];
    if (!a && !b) break;
    const left = a && capacityBlock(a, 1, "shuffle_plan", true);
    const right = b && capacityBlock(b, 2, "shuffle_plan", true);
    if (a && !left) { queues[1].shift(); send(a); continue; }
    if (b && !right) { queues[2].shift(); send(b); continue; }
    if (a) a.reason = left;
    if (b) b.reason = right;
    if (waits >= 4) break; // one second in addition to the existing confirmation window
    waits++;
    await mod.Wait(0.25);
  }
  if (!current()) return;
  let blocked = 0;
  for (const q of queues) for (const slot of q) {
    slot.reason = capacityBlock(slot, slot.target, "shuffle_set", true) || "not_sent";
    if (slot.reason === "team_full" || slot.reason === "capacity_unknown") blocked++;
  }
  let confirmed = 0, kept = 0, failed = 0;
  for (let i = 0; i <= 4 && pending.length; i++) {
    if (!current()) return;
    for (let j = pending.length - 1; j >= 0; j--) {
      const slot = pending[j];
      let actual = 0;
      try {
        actual = preValid(slot, epoch) ? initialTeam(slot.player) : 0;
      } catch {}
      if (i === 0 && actual === slot.target) slot.reason = "matched_early";
      if (i === 4 || initialSlots.get(slot.id) !== slot) {
        const result =
          actual === slot.target
            ? slot.target === slot.source
              ? "shuffle_keep"
              : "confirmed"
            : slot.reason === "matched_early" && actual
              ? "overwritten"
              : slot.reason === "exception" ? "exception" : "unconfirmed";
        if (result === "confirmed") confirmed++;
        else if (result === "shuffle_keep") kept++;
        else if (slot.phase === "sent") failed++;
        teamRecord(slot, "result", result, actual);
        pending.splice(j, 1);
      }
    }
    if (i < 4 && pending.length) await mod.Wait(0.25);
  }
  if (current()) {
    // Confirmed moves, kept assignments and blocked/failed requests are distinct.
    // Never represent a rejected full-team shuffle as successful.
    try {
      console.log("[R35-SHUFFLE] " + JSON.stringify({
        eligible: slots.length, pairs: 0, waits, sent: attempted, confirmed, kept, failed, blocked,
        notSent: slots.length - attempted - kept,
        fullOrUnknown: blocked > 0
      }));
    } catch {}
  }
}
async function openAfterShuffle(epoch: number) {
  try {
    openingHudBegin(epoch);
    await mod.Wait(2);
    for (let sec = 2; sec <= OPEN_ROSTER_SECONDS; sec++) {
      if (epoch !== initialEpoch || !initialStarted) return;
      scanOpening("scan");
      openingHudStep(epoch, sec);
      if (sec < OPEN_ROSTER_SECONDS) await mod.Wait(1);
    }
    collectingRoster = false;
    try {
      console.log(
        "[P3TEAM-WINDOW] " +
          JSON.stringify({
            t: mod.GetMatchTimeElapsed(),
            seconds: OPEN_ROSTER_SECONDS,
            registered: enrolledIds.size,
            candidates: initialSlots.size
          })
      );
    } catch {}
    await dispatchInitial(epoch);
  } catch {
    roundFault("shuffle_interrupted");
  } finally {
    if (epoch === initialEpoch && !preOpen) {
      roundStep("close", closeOpening);
    }
  }
}
