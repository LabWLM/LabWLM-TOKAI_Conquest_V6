type InitialSlot = {
  token?: number;
  epoch?: number;
  until?: number;
  retry?: number;
  gated?: boolean;
  gateSide?: number;
  hint?: "balance" | "capacity" | "verify";
  sample?: string;
  tieTarget?: number;
  origin?: string;
  done?: boolean;
  reason?: string;
  late?: boolean;
  manual?: boolean;
  veto?: boolean;
  confirmedAI?: boolean;
  source?: number;
  ackTime?: number;
  releaseRevision?: number;
  atStation?: boolean;
  id: number;
  player: mod.Player;
  target: number;
  phase: "queued" | "ready" | "running" | "requested" | "ack" | "sent";
};
const initialSlots = new Map<number, InitialSlot>();
const manualSlots = new Map<number, InitialSlot>();
// Last HQ transfer, kept for the redeploy check. It never reserves a seat or locks input.
const manualReadback = new Map<number, InitialSlot>();
const enrolledIds = new Set<number>();
const lateSlots = new Map<number, InitialSlot>();
let startRosterKnown = false;
const earlyLife = new Map<number, mod.Player>();
function activeMove(id: number) {
  return manualSlots.get(id) ?? lateSlots.get(id) ?? initialSlots.get(id);
}
function moveLog(id: number, event: string, detail: object = {}) {
  try {
    console.log("[P3MOVE] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), id, event, ...detail }));
  } catch {}
}
function teamRecord(slot: InitialSlot, event: string, why: string, actual = 0) {
  if (slot.manual || (slot.done && event !== "deploy")) return;
  if (event === "result") slot.done = true;
  try {
    console.log(
      "[P3TEAM] " +
        JSON.stringify({
          t: mod.GetMatchTimeElapsed(),
          id: slot.id,
          kind: slot.late ? "late" : "initial",
          origin: slot.origin,
          event,
          why,
          from: slot.source ?? 0,
          to: slot.target,
          gate: slot.gateSide,
          actual
        })
    );
  } catch {}
}
function teamCancel(id: number, why: string) {
  const q = initialSlots.get(id) ?? lateSlots.get(id);
  if (q) teamRecord(q, "result", why);
}
function sameInitialLife(slot: InitialSlot): boolean {
  return (
    activeMove(slot.id) === slot &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    typeof slot.confirmedAI === "boolean" &&
    mod.IsPlayerValid(slot.player) &&
    mod.GetObjId(slot.player) === slot.id &&
    (slot.confirmedAI || mod.GetVariable(mod.ObjectVariable(slot.player, CustomAIPlayerVar)) !== true)
  );
}
function currentInitial(slot: InitialSlot): boolean {
  return (
    activeMove(slot.id) === slot &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    initialHuman(slot.player) === true &&
    mod.GetObjId(slot.player) === slot.id
  );
}
// K8-42: capacity evidence ONLY; never add these claims to lateTarget.
// Keep unresolved requests across workflow retirement until verified owner exit or round end.
// Positive target readback counts as occupancy now, not permanent release of a claim.
const carriedTeamClaims = new Map<number,InitialSlot>();
function retainTeamClaim(slot: InitialSlot, why: string) {
  if (roundFinishing || (slot.target !== 1 && slot.target !== 2) || carriedTeamClaims.has(slot.id)) return;
  const owner = rosterOwners.get(slot.id);
  if (!owner || sameRosterPlayer(owner.player,slot.player) === false) return;
  carriedTeamClaims.set(slot.id,slot);
  moveLog(slot.id,"carry_reservation",{target:slot.target,why,epoch:initialEpoch});
}
function forgetTeamClaim(id: number, actor: mod.Player) {
  const claim = carriedTeamClaims.get(id);
  if (claim && sameRosterPlayer(claim.player,actor) === true) {
    carriedTeamClaims.delete(id);
    moveLog(id,"carry_release",{target:claim.target,why:"owner_departed",epoch:initialEpoch});
  }
}
const TEAM_CAPACITY = 32;
// All occupants including bots, plus pending arrivals not yet visible on target.
function capacityBlock(slot: InitialSlot, target: number, stage: string, quiet = false, seat?: { free: number }): string {
  const occupants = new Set<number>(),
    pending = new Set<number>();
  let unknown = 0,
    why = "";
  // Only an opening request that actually disappeared from the active map needs an extra claim.
  const retired = (stage === "shuffle" || stage === "shuffle_set") ? shuffle?.retiredReservations() ?? [] : [];
  const targetRefs = new Map<number,mod.Player>();
  let retiredCount = 0;
  const carried = [...carriedTeamClaims.values()];
  let carriedCount = 0;
  try {
    const roster = mod.AllPlayers(),
      n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 1 || n > 64 || (target !== 1 && target !== 2)) throw Error("roster");
    let self = false;
    const seen = new Set<number>();
    for (const index of portalIndices(n)) {
      const p = portalValue<mod.Player>(roster, index);

      if (!mod.IsPlayerValid(p)) { unknown++; continue; }
      const id = mod.GetObjId(p),
        side = initialTeam(p);
      if (!Number.isInteger(id) || id < 0 || !side || seen.has(id)) {
        unknown++;
        continue;
      }
      seen.add(id);
      if (id === slot.id && mod.Equals(p, slot.player)) self = true;
      if (side === target) occupants.add(id);
      if ((retired.length || carried.length) && side === target) targetRefs.set(id,p);
    }
    for (const store of [manualSlots, lateSlots, initialSlots]) {
      for (const m of store.values()) {
        if (m.id === slot.id || m.target !== target || occupants.has(m.id)) continue;
        if (m.phase === "requested" || m.phase === "ack" || m.phase === "sent") pending.add(m.id);
      }
    }
    for (const m of retired) {
      if (m.id === slot.id || m.target !== target) continue;
      const actual = targetRefs.get(m.id);
      if (actual != null && mod.Equals(actual,m.player) === true) continue;
      if (!pending.has(m.id)) retiredCount++;
      pending.add(m.id);
    }
    for (const m of carried) {
      if (m.id === slot.id) { if (m !== slot) self = false; continue; }
      if (m.target !== target) continue;
      const actual = targetRefs.get(m.id);
      if (actual != null && mod.Equals(actual,m.player) === true) continue;
      if (!pending.has(m.id)) carriedCount++;
      pending.add(m.id);
    }
    const used = occupants.size + pending.size;
    if (seat) seat.free = Math.max(0, TEAM_CAPACITY - used - unknown);
    if (used >= TEAM_CAPACITY) why = "team_full";
    else if (!self || used + unknown >= TEAM_CAPACITY) why = "capacity_unknown";
  } catch {
    why = "capacity_unknown";
  }
  if (slot.manual && !why && !quiet) moveLog(slot.id,"capacity_pass",{stage,target,actual:occupants.size,reserved:pending.size,unknown});
  if (why && quiet && stage === "shuffle_set")
    moveLog(slot.id,"shuffle_plan_only",{why,target,actual:occupants.size,reserved:pending.size,retired:retiredCount,carried:carriedCount,unknown});
  if (why && !quiet) {
    moveLog(slot.id, why, { stage, target, actual: occupants.size, reserved: pending.size, unknown });
    if (slot.manual) miniNote(slot.player, why === "team_full" ? "move_full" : "move_unknown");
  }
  return why;
}

// Only the existing two team-switch points are enabled; no new world objects.
// SDK has no general E-key callback; OnPlayerInteract is the observable input.
let teamPointAttempts = 0, teamPointsAt = 0;
const teamPointsReady = new Set<number>();
function resetTeamPoints() {
  teamPointAttempts = 0;
  teamPointsAt = 0;
  teamPointsReady.clear();
}
function watchTeamPoints(now: number) {
  if (teamPointAttempts >= 3 || teamPointsReady.size === 2 || !Number.isFinite(now) || now < teamPointsAt) return;
  if (mod.GetVariable(GameOngoingGlobalVar) !== true ||
      mod.GetVariable(EnableTeamSwitchingGlobalVar) !== true) return;
  teamPointAttempts++;
  teamPointsAt = now + 2;
  for (const id of [998, 999]) {
    if (teamPointsReady.has(id)) continue;
    let result = "lookup_failed";
    try {
      const p = mod.GetInteractPoint(id);
      if (p != null && mod.IsValid(p) && mod.GetObjId(p) === id) {
        mod.EnableInteractPoint(p, true);
        teamPointsReady.add(id);
        result = "enable_requested";
      }
    } catch {}
    moveLog(-1, "point_setup", { point: id, attempt: teamPointAttempts, result });
  }
}
