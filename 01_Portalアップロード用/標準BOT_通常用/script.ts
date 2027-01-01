import * as modlib from "modlib";
// A Portal array is a handle, not a JavaScript iterable. Iterate native index
// ranges; defer each SDK read until its turn, including inside per-item guards.
function portalIndices(count: number) {
  const length = Number.isInteger(count) && count > 0 && count <= 0xffffffff ? count : 0;
  return new Array<never>(length).keys();
}
function portalValue<T>(items: mod.Array, index: number): T {
  return mod.ValueInArray(items, index) as T;
}


function matchesMapPosition(p: mod.Vector, expected: number[]): boolean {
  const x = mod.XComponentOf(p),
    y = mod.YComponentOf(p),
    z = mod.ZComponentOf(p);
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(z) &&
    Math.abs(x - expected[1]) <= 2 &&
    Math.abs(y - expected[2]) <= 2 &&
    Math.abs(z - expected[3]) <= 2
  );
}
function numberOrZero(value: any): number {
  if (value === undefined || value === null) return 0;
  return mod.IsType(value, mod.Types.Number) ? value : 0;
}

function valueInArrayIfPresent(values: any, index: number): any {
  if (values === undefined || values === null || !Number.isInteger(index) || index < 0) return undefined;
  if (!mod.IsType(values, mod.Types.Array)) return undefined;
  if (index >= mod.CountOf(values)) return undefined;
  return mod.ValueInArray(values, index);
}
function team(id: number): mod.Team {
  return mod.GetTeam(id);
}
function teamId(teamValue: mod.Team): number {
  return mod.GetObjId(teamValue);
}
function countPortalArray(array: mod.Array): number {
  return mod.CountOf(array);
}

function isRuntimeSoldierAvailable(player: any): boolean {
  if (!mod.IsPlayerValid(player)) return false;
  const marker = mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar));
  return marker === undefined || marker === null || !mod.Equals(marker, false);
}

function AppendToArray(Value: string) {
  mod.SetVariable(AppendGlobalVar, mod.AppendToArray(mod.GetVariable(AppendGlobalVar), Value));
}
function initialHuman(player: mod.Player): boolean | undefined {
  try {
    if (!mod.IsPlayerValid(player) || mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)) === true)
      return false;
    const ai = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
    return ai === true ? false : ai === false ? true : undefined;
  } catch {
    return undefined;
  }
}
function teamTime(): number {
  try {
    return mod.GetMatchTimeElapsed();
  } catch {
    return NaN;
  }
}
function initialTeam(player: mod.Player): number {
  try {
    const team = mod.GetTeam(player);
    if (team == null) return 0;
    if (mod.Equals(team, mod.GetTeam(1))) return 1;
    if (mod.Equals(team, mod.GetTeam(2))) return 2;
  } catch {
    return 0;
  }
  return 0;
}
type MixSeen = { p: mod.Player; ai: boolean; slot: number };
const mixSeen = new Map<number, MixSeen>();
function mixReset() {
  mixSeen.clear();
  resetBotSamples();
}
function mixObserve(p: mod.Player, ai: boolean, slot?: number) {
  try {
    if (readyAttackClosed || typeof ai !== "boolean") return ai;
    const id = mod.GetObjId(p),
      old = mixSeen.get(id);
    if (slot === undefined && old && mod.Equals(old.p, p)) return ai;
    mixSeen.set(id, { p, ai, slot: slot ?? -1 });
  } catch {}
  return ai;
}
const P3_ROSTER_TARGET = 64;
function observeStandardDeploy(player: mod.Player) {
  if (readyAttackClosed || !mod.IsPlayerValid(player)) return;
  const id = mod.GetObjId(player);
  if (!Number.isInteger(id) || id < 0) return;
  const ai = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
  const c = mod.SoldierClass;
  const slot = ai === true
    ? [c.Assault, c.Engineer, c.Support, c.Recon].findIndex(role => mod.IsSoldierClass(player, role) === true)
    : -1;
  mixObserve(player, ai, slot);
  if (ai === false) ensureOobUi(player);
}
type DeathSettlement =
  | { eventPlayer: mod.Player; replay: true; releaseSide?: never; finishing?: never }
  | { eventPlayer: mod.Player; replay?: never; releaseSide?: number; finishing?: boolean };
type ScoreLife = {
  suspectDeath?: { side: number; time: number };
  syncCheck?: { side: number };
  player: mod.Player;
  held: boolean;
  oob?: object;
  liveRelease?: { side: number; time: number; confirmed?: boolean };
  point?: number;
  death?: object;
  spawnOOB?: boolean;
  ticketAI?: boolean;
  pendingTicketRelease?: { side: number; time: number };
};
// Per-deployment identity, individual awards and scoreboard counters.
class PlayerScores {
  private readonly lives = new Map<number, ScoreLife>();
  resetLives() { this.lives.clear(); }
  beginLife(id: number, life: ScoreLife) { this.lives.set(id, life); }
  endLife(id: number) { this.lives.delete(id); }
  lifeEntries() { return this.lives.entries(); }
  hasLife(id: number) { return this.lives.has(id); }
  // For ID-only cleanup. Use life(player) to check the actor as well.
  lifeById(id: number) { return this.lives.get(id); }
  life(player: mod.Player) {
    if (!mod.IsPlayerValid(player)) return;
    const life = this.lives.get(mod.GetObjId(player));
    return life && mod.Equals(life.player, player) ? life : undefined;
  }
  validPair(info: { eventPlayer: mod.Player; eventOtherPlayer: mod.Player }) {
    return (
      !!mod.GetVariable(GameOngoingGlobalVar) &&
      info.eventPlayer != null &&
      info.eventOtherPlayer != null &&
      mod.IsPlayerValid(info.eventPlayer) &&
      mod.IsPlayerValid(info.eventOtherPlayer)
    );
  }
  counter(player: mod.Player, variable: number): number {
    const variableRef = mod.ObjectVariable(player, variable);
    const value = mod.GetVariable(variableRef);
    if (value === undefined || value === null) {
      mod.SetVariable(variableRef, 0);
      return 0;
    }
    if (Number.isFinite(value) && mod.IsType(value, mod.Types.Number)) return value;
    mod.SetVariable(variableRef, 0);
    return 0;
  }
  initializeCounters(player: mod.Player) {
    this.counter(player, ScorePlayerVar);
    this.counter(player, PlayerKillsPlayerVar);
    this.counter(player, PlayerDeathsPlayerVar);
    this.counter(player, KillAssistsPlayerVar);
    this.counter(player, CapturesPlayerVar);
    this.counter(player, RevivesPlayerVar);
  }
  private award(player: mod.Player, points: number, category: number, flag=-1) {
    this.addCounter(player, ScorePlayerVar, points);
    try { contributionAudit.award(player,points,category,flag); } catch {}
    squadScores.credit(player, points);
  }
  // Only an existing, unconfirmed Join/Deploy can hold personal awards.
  // A single list per pending ID does not occupy lifecycle slots or extend expiry.
  private readonly heldAwards = new WeakMap<object, {
    actor: mod.Player; epoch: number;
    action: { kind: "kill"; onPoint: boolean; headshot: boolean } |
            { kind: "assist" | "revive" } | { kind: "capture"; captured: boolean; flag: number };
  }[]>();
  private killOnPoint(p: mod.Player) {
    try { return this.life(p)?.point !== undefined; }
    catch { roundFault("award_point_unavailable"); return false; }
  }
  private killHeadshot(detail?: mod.DeathType) {
    try { return detail != null && mod.EventDeathTypeCompare(detail, mod.PlayerDeathTypes.Headshot); }
    catch { roundFault("award_type_unavailable"); return false; }
  }
  private holdAward(actor: mod.Player, kind: "kill" | "assist" | "revive" | "capture",
                    detail?: mod.DeathType, captured = false, flag = -1): boolean {
    if (!pendingRosterChanges.size) return obsoleteRosterActor(actor, squadScores.squadDeparted);
    const epoch = initialEpoch;
    let id: number;
    try { id = mod.GetObjId(actor); } catch { return false; }
    const owner = rosterOwners.get(id), pending = pendingRosterChanges.get(id);
    const same = owner ? sameRosterPlayer(owner.player, actor) : undefined;
    if (same === true) return epoch !== initialEpoch || rosterOwners.get(id) !== owner;
    if (!pending || !pending.events.some(e => sameRosterPlayer(e.player, actor) === true))
      return epoch !== initialEpoch || rosterOwners.get(id) !== owner ||
        (owner ? same === false : squadScores.squadDeparted.has(id));
    // Read SDK fields before acquiring the list. A callback can finish adoption.
    const action = kind === "kill" ?
      { kind, onPoint: this.killOnPoint(actor), headshot: this.killHeadshot(detail) } as const :
      kind === "capture" ? { kind, captured, flag } as const : { kind } as const;
    if (initialEpoch !== epoch) return true;
    const list = this.heldAwards.get(pending) ?? [];
    if (list.length >= 64) { roundFault("award_owner_overflow"); return true; }
    list.push({ actor, epoch, action });
    this.heldAwards.set(pending, list);
    if (pendingRosterChanges.get(id) !== pending) {
      const current = rosterOwners.get(id);
      if (current && current !== owner) this.commitAwards(pending, id, current);
      else this.heldAwards.delete(pending);
    }
    return true;
  }
  commitAwards(change: object, id: number, owner: RosterOwner) {
    const list = this.heldAwards.get(change);
    if (!list) return;
    this.heldAwards.delete(change);
    for (const row of list) {
      try {
        const p = row.actor, a = row.action;
        if (row.epoch !== initialEpoch || roundFinishing || !mod.GetVariable(GameOngoingGlobalVar) ||
            !mod.IsPlayerValid(p) || mod.GetObjId(p) !== id ||
            sameRosterPlayer(owner.player, p) !== true || rosterOwners.get(id) !== owner ||
            row.epoch !== initialEpoch || roundFinishing) continue;
        if (a.kind === "kill") this.applyKill(p, a.onPoint, a.headshot);
        else if (a.kind === "capture") this.applyCapture(p, a.captured, a.flag);
        else if (a.kind === "assist") this.applyAssist(p);
        else this.applyRevive(p);
      } catch { roundFault("award_owner_commit"); }
    }
  }
  // A first score can arrive before the delayed Join scoreboard initializes.
  addCounter(player: mod.Player, variable: number, delta: number) {
    const key = mod.ObjectVariable(player, variable);
    const previous = mod.GetVariable(key);
    mod.SetVariable(key, mod.Add(Number.isFinite(previous) ? previous : 0, delta));
  }
  awardKill(eventInfo: { eventPlayer: mod.Player; eventDeathType: mod.DeathType }) {
    const p = eventInfo.eventPlayer;
    if (this.holdAward(p, "kill", eventInfo.eventDeathType)) return;
    this.applyKill(p, undefined, undefined, eventInfo.eventDeathType);
  }
  private applyKill(p: mod.Player, onPoint?: boolean, headshot?: boolean, detail?: mod.DeathType) {
    this.award(p, 100, 0);
    if (onPoint ?? this.killOnPoint(p)) this.award(p, 50, 1);
    if (headshot ?? this.killHeadshot(detail)) this.award(p, 10, 2);
    this.addCounter(p, PlayerKillsPlayerVar, 1);
    this.updateScoreboard(p);
  }
  awardAssist(eventInfo: { eventPlayer: mod.Player }) {
    const p = eventInfo.eventPlayer;
    if (this.holdAward(p, "assist")) return;
    this.applyAssist(p);
  }
  private applyAssist(p: mod.Player) {
    this.award(p, 50, 3);
    this.addCounter(p, KillAssistsPlayerVar, 1);
    this.updateScoreboard(p);
  }
  awardRevive(eventInfo: { eventPlayer: mod.Player; eventOtherPlayer: mod.Player }) {
    if (!this.validPair(eventInfo)) return;
    const p = eventInfo.eventOtherPlayer;
    if (this.holdAward(p, "revive")) return;
    this.applyRevive(p);
  }
  private applyRevive(p: mod.Player) {
    this.award(p, 100, 4);
    this.addCounter(p, RevivesPlayerVar, 1);
    this.updateScoreboard(p);
  }
  updateScoreboard(Player: mod.Player) {
      mod.SetScoreboardPlayerValues(
        Player,
        this.counter(Player, ScorePlayerVar),
        this.counter(Player, PlayerKillsPlayerVar),
        this.counter(Player, PlayerDeathsPlayerVar),
        this.counter(Player, KillAssistsPlayerVar),
        this.counter(Player, CapturesPlayerVar)
      );
  }
  scoreObjective(point: mod.CapturePoint, captured: boolean, caEpoch=initialEpoch) {
    const team = captured ? mod.GetCurrentOwnerTeam(point) : mod.GetOwnerProgressTeam(point);
    const players = mod.GetPlayersOnPoint(point);
    let caFlag=-1; try { if(caEpoch===initialEpoch&&!roundFinishing)caFlag=contributionPointId(point); } catch {}
    for (const index of portalIndices(mod.CountOf(players))) {
      const player = portalValue<mod.Player>(players, index);

      if (mod.IsPlayerValid(player) && mod.Equals(mod.GetTeam(player), team)) this.awardCapture(player,captured,caEpoch===initialEpoch&&!roundFinishing?caFlag:-1);
    }
  }
  awardCapture(Player: mod.Player, captured=true, flag=-1) {
    if (this.holdAward(Player, "capture", undefined, captured, flag)) return;
    this.applyCapture(Player, captured, flag);
  }
  private applyCapture(Player: mod.Player, captured: boolean, flag: number) {
    this.addCounter(Player, CapturesPlayerVar, 1);
    this.award(Player, 200, captured?5:6, flag);
    this.updateScoreboard(Player);
  }
}
const playerScores = new PlayerScores();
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
function interruptInitial(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  const id = mod.GetObjId(player);
  const slot = lateSlots.get(id) ?? initialSlots.get(id);
  if (!slot || !mod.Equals(slot.player, player)) return;
  if (slot.phase === "requested" || slot?.phase === "ack" || slot?.phase === "sent") {
    slot.veto = true;
  } else {
    teamCancel(id, "manual");
    initialSlots.delete(id);
    if (slot?.late) lateFinish(slot, "manual");
  }
}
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
// An actual deployment can confirm this player's earlier unresolved request.
// Never move, gate or scan other players from this readback.
const manualClaimProbes = new WeakSet<InitialSlot>();
const manualClaimLives = new WeakMap<InitialSlot,ScoreLife>();
async function confirmManualClaimOnDeploy(player: mod.Player) {
  if (!carriedTeamClaims.size) return;
  let active: InitialSlot | undefined;
  try {
    const id = mod.GetObjId(player), claim = carriedTeamClaims.get(id), owner = rosterOwners.get(id);
    const life = playerScores.life(player), epoch = initialEpoch;
    // Opening and HQ retain sent slots. Late joins may progress to ready after
    // dispatch while waiting for readback. No unsent slot is eligible here.
    if (!claim || claim.id !== id || !owner || !life || (claim.target !== 1 && claim.target !== 2) ||
        (claim.epoch !== undefined && claim.epoch !== epoch) ||
        (claim.phase !== "sent" && !(claim.late && !claim.manual && claim.phase === "ready")) ||
        sameRosterPlayer(claim.player,player) !== true || sameRosterPlayer(owner.player,player) !== true ||
        manualClaimProbes.has(claim) || manualClaimLives.get(claim) === life) return;
    manualClaimProbes.add(claim);
    manualClaimLives.set(claim,life);
    active = claim;
    for (let i=0;i<9;i++) {
      if (i) await mod.Wait(0.25);
      if (epoch !== initialEpoch || roundFinishing || readyAttackClosed ||
          carriedTeamClaims.get(id) !== claim || rosterOwners.get(id) !== owner ||
          sameRosterPlayer(owner.player,player) !== true || sameRosterPlayer(claim.player,player) !== true ||
          !mod.IsPlayerValid(player) || mod.GetObjId(player) !== id || initialHuman(player) !== true ||
          playerScores.life(player) !== life || life.held || life.death || activeMove(id) ||
          mod.GetVariable(GameOngoingGlobalVar) !== true ||
          mod.GetVariable(mod.ObjectVariable(player,RuntimeSoldierAvailablePlayerVar)) !== true ||
          mod.GetSoldierState(player,mod.SoldierStateBool.IsAlive) !== true || initialTeam(player) !== claim.target) return;
    }
    // SDK getters above may have triggered a change during the last sample.
    if (epoch !== initialEpoch || roundFinishing || readyAttackClosed || activeMove(id) ||
        carriedTeamClaims.get(id) !== claim || rosterOwners.get(id) !== owner ||
        playerScores.lifeById(id) !== life || life.held || life.death) return;
    carriedTeamClaims.delete(id);
    const why = claim.manual ? "manual_confirmed_deploy" :
      claim.late ? "late_confirmed_deploy" : "opening_confirmed_deploy";
    moveLog(id,"carry_release",{target:claim.target,why,epoch});
  } catch {} finally { if (active) manualClaimProbes.delete(active); }
}
async function movedDeployment(player: mod.Player) {
  if (!manualReadback.size) return;
  try {
    const id = mod.GetObjId(player),
      slot = manualReadback.get(id);
    if (!slot) return;
    if (!mod.Equals(slot.player, player) || initialHuman(player) !== true) return;
    const epoch = initialEpoch,
      life = playerScores.life(player);
    if (!life) return;
    await mod.Wait(0.5);
    if (manualReadback.get(id) !== slot) return;
    manualReadback.delete(id);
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
// K8-38: one terminal observation per failed release; do not infer absence from errors.
function hqReleaseEvidence(slot: InitialSlot, phase: string) {
  try {
    const state = (f: () => unknown): boolean | number | string => {
      try {
        const v = f();
        if (typeof v === "boolean") return v;
        if (typeof v === "number" && Number.isFinite(v)) return v;
        return v === null ? "null" : v === undefined ? "undefined" : "invalid";
      } catch { return "exception"; }
    };
    const p = slot.player, k = mod.InventorySlots, b = mod.SoldierStateBool;
    moveLog(slot.id, "release_evidence", { phase, station: slot.atStation, target: slot.target,
      alive: state(() => mod.GetSoldierState(p,b.IsAlive)),
      down: state(() => mod.GetSoldierState(p,b.IsManDown)),
      reviving: state(() => mod.GetSoldierState(p,b.IsReviving)),
      beingRevived: state(() => mod.GetSoldierState(p,b.IsBeingRevived)),
      distanceFromOrigin: state(() => mod.DistanceBetween(mod.GetObjectPosition(p),mod.CreateVector(0,0,0))),
      inventory: [k.PrimaryWeapon,k.SecondaryWeapon,k.GadgetTwo].map(s=>state(()=>mod.IsInventorySlotActive(p,s))),
      marker: state(() => mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))) });
  } catch {}
}
// Record the SDK callback before the normal validation path. This is not
// a claim that a physical E key reached the engine when no callback is emitted.
function manualTeamInput(player: mod.Player, point: number, event: string, why?: string) {
  let id = -1;
  try { id = mod.GetObjId(player); } catch {}
  moveLog(id, event, { point, ...(why ? { why } : {}) });
  if (event === "E_entry") {
    try {
      const hit = mod.GetInteractPoint(point);
      const d = mod.DistanceBetween(mod.GetObjectPosition(player),mod.GetObjectPosition(hit));
      moveLog(id,"E_location",{ point, actualPoint: mod.GetObjId(hit), distance: Number.isFinite(d) ? d : null });
    } catch { moveLog(id,"E_location",{ point, distance:null }); }
  }
}
// A downed soldier or either participant in a revive is not a free HQ transfer.
function manualDown(player: mod.Player): boolean {
  const k = mod.SoldierStateBool;
  try {
    return [k.IsManDown, k.IsBeingRevived, k.IsReviving].some(s => mod.GetSoldierState(player, s) === true);
  } catch { return false; }
}
// On some servers IsAlive stays true on the deploy screen. An actual Undeploy
// notification is still mandatory. Corroborate it with a transition from
// normal map + readable inventory to far outside any map + three absent slots.
// These are broad sanity bounds, not an assumed engine sentinel value.
function manualSoldierTransition(p: mod.Player, before: boolean): boolean {
  try {
    const d = mod.DistanceBetween(mod.GetObjectPosition(p), mod.CreateVector(0, 0, 0));
    if (!Number.isFinite(d) || !(before ? d >= 0 && d < 100000 : d > 1000000)) return false;
    const k = mod.InventorySlots;
    return [k.PrimaryWeapon, k.SecondaryWeapon, k.GadgetTwo].every(key => {
      const state = mod.IsInventorySlotActive(p, key);
      return before ? typeof state === "boolean" : state == null;
    });
  } catch { return false; }
}
function manualReleased(slot: InitialSlot): boolean {
  return slot.atStation ? manualSoldierTransition(slot.player, false) : tickets.aliveState(slot.player) === false;
}
async function manualTeamSwitch(player: mod.Player, point = 0) {
  let id = -1;
  const deny = (why: string) => moveLog(id, "E_denied", { point, why });
  try {
    id = mod.GetObjId(player);
    if (!Number.isInteger(id) || id < 0 || !mod.IsPlayerValid(player)) return deny("invalid_player");
    if (roundFinishing || endingStage !== "none") return deny("round_finishing");
    if (mod.GetVariable(GameOngoingGlobalVar) !== true) return deny("not_live");
    if (initialHuman(player) !== true) return deny("not_confirmed_human");
    if (activeMove(id)) return deny("active_move");
    if (mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true)
      return deny("not_deployed");
    if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true || manualDown(player)) return deny("not_alive");
    const from = initialTeam(player);
    if (!from) return deny("team_unknown");
    const target = 3 - from;
    // Logical round balances are authoritative even while SDK/raw mirrors retry.
    let own: number, other: number;
    try {
      own = tickets.scoreForSide(from);
      other = tickets.scoreForSide(target);
    } catch { return deny("score_unknown"); }
    const allow = Number.isFinite(own) && Number.isFinite(other) && own > other;
    moveLog(id, "E", { point, from, target, own, other, allow });
    if (!allow) return deny(Number.isFinite(own) && Number.isFinite(other) ? "tickets" : "score_unknown");
    const slot: InitialSlot = { id, player, target, phase: "running", manual: true };
    const blocked = capacityBlock(slot, target, "manual_entry");
    if (blocked) return deny(blocked);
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
          return deny("actor_changed");
      }
      if (!canMoveNow(id, false)) return deny("joining_timeout");
      await assignManualTeam(slot);
    } finally {
      if (manualSlots.get(id) === slot) manualSlots.delete(id);
    }
  } catch {
    deny("validation_exception");
  }
}
// Recheck the lead when a join delay or an undeploy ACK separates E from SetTeam.
function manualLead(slot: InitialSlot, stage: string): boolean {
  const target = slot.target, source = 3 - target;
  const own = tickets.scoreForSide(source), other = tickets.scoreForSide(target);
  if (Number.isFinite(own) && Number.isFinite(other) && own > other) return true;
  moveLog(slot.id, "abort", { stage, why: "tickets", source, target, own, other });
  return false;
}
async function assignManualTeam(slot: InitialSlot) {
  const claimEpoch = initialEpoch;
  let claimSent = false;
  try {
    const player = slot.player;
    if (roundFinishing || endingStage !== "none")
      return moveLog(slot.id, "abort", { why: "round_finishing" });
    if (!currentInitial(slot)) return moveLog(slot.id, "abort", { why: "actor_changed" });
    const source = initialTeam(player);
    if (!source || source === slot.target || !canMoveNow(slot.id, false))
      return moveLog(slot.id, "abort", { why: "source_or_join_changed" });
    if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true || manualDown(player)) return moveLog(slot.id, "abort", { why: "not_alive" });
    if (!currentInitial(slot) || initialTeam(player) !== source)
      return moveLog(slot.id, "abort", { why: "actor_changed" });
    if (mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true)
      return moveLog(slot.id, "abort", { why: "not_deployed" });
    slot.source = source;
    slot.confirmedAI = false;
    if (!manualLead(slot, "before_undeploy") || capacityBlock(slot, slot.target, "manual_undeploy")) return;
    slot.phase = "requested";
    const requestTime = mod.GetMatchTimeElapsed();
    slot.atStation = manualSoldierTransition(player, true);
    moveLog(slot.id, "request", { soldier: slot.atStation });
    mod.UndeployPlayer(player);
    const ackLimit = 2;
    for (let i = 0; i < 24; i++) {
      if (!sameInitialLife(slot)) return moveLog(slot.id, "abort", { why: "life_changed" });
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
      if (sameInitialLife(slot)) hqReleaseEvidence(slot,"expired");
      moveLog(slot.id, "expired", { requestTime, ack: slot.ackTime });
      return;
    }
    // An ACK already confirms release. Allow a few frames for the marker,
    // then recheck eligibility before backfill can claim the last seat.
    await mod.Wait(0.1);
    if (roundFinishing || endingStage !== "none")
      return moveLog(slot.id, "abort", { why: "round_finishing" });
    if (!sameInitialLife(slot) || manualSlots.get(slot.id)?.phase !== "ack")
      return moveLog(slot.id, "abort", { why: "ack_lost" });
    if (initialHuman(player) === false) return moveLog(slot.id, "abort", { why: "not_human" });
    if (!manualReleased(slot) || manualDown(player)) {
      const life = playerScores.life(player);
      if (life && !life.death) {
        life.held = false;
        mod.SetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar), true);
      }
      return moveLog(slot.id, "abort", { why: "alive_after_ack" });
    }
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
    if (!manualLead(slot, "before_set")) return;
    if (capacityBlock(slot, slot.target, "manual_set")) {
      slot.veto = true; // capacityBlock already notified the player.
      return;
    }
    slot.phase = "sent";
    manualReadback.set(slot.id, slot);
    moveLog(slot.id, "set", { source, target: slot.target, delta });
    // A local error does not exclude a queued change. Verify once, never resend.
    claimSent = true;
    try { mod.SetTeam(player, target); }
    catch { moveLog(slot.id, "exception", { phase: slot.phase, awaitingReadback: true }); }
    for (let n = 0; n <= 8; n++) {
      if (!sameInitialLife(slot)) return moveLog(slot.id, "abort", { why: "verification_interrupted" });
      const after = initialTeam(player);
      if (after === slot.target || n === 8) {
        moveLog(slot.id, "verify", { after, target: slot.target });
        if (after === slot.target) {
          // Do not lock the mover again. A concurrent arrival should allow
          // for one short-lived server correction until redeploy or expiry.
          slot.until = teamTime() + 2;
          refreshMoveHud(slot, "verify");
        }
        return;
      }
      // Usually the SDK changes team immediately. Only hold redeployment
      // while the command is still pending on the server.
      if (n === 0) lateGate(slot, "manual_pending");
      await mod.Wait(0.25);
    }
  } catch {
    moveLog(slot.id, "exception", { phase: slot.phase });
  } finally {
    // The command was sent but its own verification did not establish a target readback.
    const request = manualSlots.get(slot.id);
    if (claimSent && claimEpoch === initialEpoch && slot.phase === "sent" && slot.until === undefined &&
        (request === slot || (request === undefined && manualReadback.get(slot.id) === slot)))
      retainTeamClaim(slot,"manual_unconfirmed");
    if (manualSlots.get(slot.id) === slot) {
      releaseTeamGate(slot, "manual_done");
      manualSlots.delete(slot.id);
      if (
        slot.phase !== "running" &&
        mod.IsPlayerValid(slot.player) &&
        initialTeam(slot.player) !== slot.target
      ) {
        manualReadback.delete(slot.id);
        if (!slot.veto || slot.phase !== "ack") miniNote(slot.player, "move_unconfirmed", 5);
      }
    }
  }
}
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
let initialStarted = false;
let initialDispatched = false;
let initialEpoch = 0;
let readyAttackClosed = false;
// Dev40. Only first deployment and the last observation before the gate count.
// Keep this separate from the decisions. Never resolve a team or move a player here.
class ShuffleAudit {
  private members = new Map<InitialSlot, { from: number; gate?: number; deploy?: number }>();
  private requests = 0;
  private early = 0;
  private key = 0;
  private gate = false;
  private lastReport = -1;
  reset() {
    this.members.clear();
    this.requests = this.early = 0;
    this.lastReport = -1;
    this.gate = false;
    try { this.key = Date.now(); } catch { this.key = 0; }
  }
  seen(slot: InitialSlot, from: number) {
    if (!this.members.has(slot)) this.members.set(slot, { from });
  }
  send(slot: InitialSlot, early: boolean, balance: boolean, free: number) {
    this.requests++;
    if (early) this.early++;
    this.log("P3SET40", { id: slot.id, from: slot.source, to: slot.target, early, balance, free });
  }
  private log(tag: string, data: object) {
    try { console.log("[" + tag + "] " + JSON.stringify({ key: this.key, ms: Date.now() - this.key, ...data })); } catch {}
  }
  sample(stage: string, size: number, pop: number[][], ready: number, errors: number) {
    this.log("P3PRE40", { stage, size, a: pop[1], b: pop[2], u: pop[0], ready, e: errors, sent: this.requests });
  }
  final(slot: InitialSlot, side: number) {
    const m = this.members.get(slot);
    if (m) m.gate = side;
  }
  finish(humans: number[], unidentified: number, blocked: number) {
    this.gate = true;
    this.report("gate", { humans, unidentified, blocked });
  }
  firstDeploy(slot: InitialSlot, side: number) {
    const m = this.members.get(slot);
    if (!m || m.deploy !== undefined) return;
    m.deploy = side;
    if (this.gate) this.deployReport();
  }
  deployReport(force = false) {
    if (!this.gate) return;
    let deployed = 0, expected = 0;
    for (const m of this.members.values()) {
      if (m.gate) expected++;
      if (m.deploy !== undefined) deployed++;
    }
    if (deployed === this.lastReport || (!force && deployed < expected && deployed !== 1)) return;
    this.lastReport = deployed;
    this.report("deploy", { deployed, expected });
  }
  private report(stage: "gate" | "deploy", extra: object) {
    // Rows = original team, columns = actual team. Failed lookups never enter the denominator.
    const matrix = [[0, 0], [0, 0]];
    let confirmed = 0, unexpected = 0, changedAfterGate = 0, requestedHere = 0;
    for (const [s, m] of this.members) {
      const side = m[stage];
      if (!side || !m.from) continue;
      matrix[m.from - 1][side - 1]++;
      if (s.phase === "sent") {
        requestedHere++;
        if (side === s.target) confirmed++;
      } else if (side !== m.from) unexpected++;
      if (stage === "deploy" && m.gate && side !== m.gate) changedAfterGate++;
    }
    const [[aa, ab], [ba, bb]] = matrix;
    const n = aa + ab + ba + bb, moved = ab + ba;
    const pairs = (aa + ab) * (aa + ab - 1) / 2 + (ba + bb) * (ba + bb - 1) / 2;
    const split = aa * ab + ba * bb;
    const percent = (v: number, d: number) => d ? Math.round(1000 * v / d) / 10 : null;
    const outcome = !n ? "no_data" : n === 1 ? "solo" : !pairs ? "no_pairs" : !moved ? "unchanged"
      : moved === n ? "side_flip" : !split ? "no_split" : !ab || !ba ? "one_way" : "mixed";
    this.log("P3MIX40", { stage, outcome, n, missing: this.members.size - n, matrix, before: [aa + ab, ba + bb],
      after: [aa + ba, ab + bb], sent: this.requests, early: this.early, requestedHere, confirmed,
      unexpected, changedAfterGate, moved, movedPct: percent(moved, n), pairs, split, splitPct: percent(split, pairs), ...extra });
  }
}
const shuffleAudit = new ShuffleAudit();
const OPEN_ROSTER_SECONDS = 15;
const OPEN_SETTLE = 2,
  JOIN_SETTLE = 5;
const seenAt = new Map<number, number>(),
  joinAt = new Map<number, number>();
const deploymentAudit = new Map<number, InitialSlot>();
let collectingRoster = false;
const leftOpening = new Set<number>();
let preOpen = false;
function canMoveNow(id: number, opening: boolean) {
  const t = (opening ? seenAt : joinAt).get(id);
  return t === undefined || teamTime() - t >= (opening ? OPEN_SETTLE : JOIN_SETTLE);
}
function firstTeamRead(p: mod.Player) {
  if (!deploymentAudit.size || !mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p),
    q = deploymentAudit.get(id);
  if (!q || !mod.Equals(p, q.player)) return;
  deploymentAudit.delete(id);
  const actual = initialTeam(p);
  if (!q.late && !q.manual) shuffleAudit.firstDeploy(q, actual);
  void verifyFirstTeam(q, actual).catch(() => {});
  teamRecord(q, "deploy", !actual ? "unknown" : actual === (q.gateSide ?? q.target) ? "matched" : "changed", actual);
}

// Read only once, after the spawn animation. Never correct a live soldier or
// attribute a new life, a new round, or a manual request to the opening draw.
async function verifyFirstTeam(slot: InitialSlot, deployed: number) {
  const epoch = initialEpoch, life = playerScores.lifeById(slot.id);
  if (!life || life.death || life.held) return;
  await mod.Wait(2);
  if (initialEpoch !== epoch || roundFinishing || !preOpen || life !== playerScores.lifeById(slot.id) ||
      life.death || life.held || activeMove(slot.id) || !mod.IsPlayerValid(slot.player) ||
      life.pendingTicketRelease || life.liveRelease ||
      !mod.Equals(slot.player, life.player) || mod.GetObjId(slot.player) !== slot.id) return;
  const actual = initialTeam(slot.player);
  console.log("[P3POST40] " + JSON.stringify({
    t: teamTime(), id: slot.id, kind: slot.late ? "late" : "initial",
    gate: slot.gateSide, deployed, actual,
    result: !actual || !deployed ? "unknown" : actual === deployed ? "stable" : "changed"
  }));
}
function openingMember(p: mod.Player, origin: string, deployed = false, human = initialHuman(p)) {
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p);
  if (!Number.isInteger(id) || id < 0 || enrolledIds.has(id)) return;
  if (leftOpening.has(id) && origin === "scan") return;
  if (!rosterOwners.has(id)) rosterOwners.set(id, { player: p });
  seenAt.set(id, teamTime());
  enrolledIds.add(id);
  if (human === false || activeMove(id)) return;
  const slot: InitialSlot = { id, player: p, target: 0, phase: "queued", origin, source: initialTeam(p) };
  if (deployed) {
    teamRecord(slot, "result", "already_deployed", slot.source);
    return;
  }
  initialSlots.set(id, slot);
}

// Use a single live roster for both the sample and the eligibility observations.
// a/b/u = Team 1, Team 2, no team. Each row is [human, BOT, unknown type].
function scanOpening(origin: string, enroll = true) {
  const rows = new Map<number, { player: mod.Player; side: number; human: boolean | undefined }>();
  const pop = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let size = -1, errors = 0;
  try {
    const roster = mod.AllPlayers(), n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 0 || n > 64) throw Error("opening roster");
    size = n;
    for (const i of portalIndices(n)) {
      try {
        const player = portalValue<mod.Player>(roster, i);
        if (!mod.IsPlayerValid(player)) { errors++; continue; }
        const id = mod.GetObjId(player);
        if (!Number.isInteger(id) || id < 0 || rows.has(id)) { errors++; continue; }
        const side = initialTeam(player), human = initialHuman(player);
        rows.set(id, { player, side, human });
        pop[side][human === true ? 0 : human === false ? 1 : 2]++;
        if (enroll && !enrolledIds.has(id)) openingMember(player, origin, false, human);
      } catch { errors++; }
    }
    if (enroll && initialStarted) startRosterKnown = true;
  } catch { errors++; }
  return { rows, size, errors, pop };
}
type OpeningFrame = ReturnType<typeof scanOpening>;
let shuffle: OpeningShuffle | undefined;

// The first join may precede OnGameModeStarted by tens of seconds. This observer
// owns no game clock, score, HUD or deploy gate. The official start takes over.
function watchAdmission() {
  if (shuffle || initialStarted || preOpen || roundFinishing || endingStage !== "none") return;
  collectingRoster = true;
  shuffle = new OpeningShuffle();
  void shuffle.beforeStart().catch(() => roundFault("shuffle_before_start"));
}

function takeInitialRoster() {
  if (initialStarted) return;
  initialStarted = true;
  preOpen = false;
  startRosterKnown = true;
  collectingRoster = true;
  if (!shuffle) shuffle = new OpeningShuffle();
  scanOpening("start");
}
function closeOpening() {
  collectingRoster = false;
  shuffle?.carryUnresolved();
  shuffle = undefined;
  try {
    for (const slot of initialSlots.values())
      teamRecord(slot, "result", slot.reason ?? "ineligible_or_solo", initialTeam(slot.player));
  } finally {
    initialSlots.clear();
    leftOpening.clear();
  }
}

class OpeningShuffle {
  private readonly epoch = initialEpoch;
  private readonly rank = new Map<InitialSlot, number>(); // one independent draw per eligible person
  private readonly moved = [0, 0, 0]; // confirmed moves indexed by original side
  private overwritten = false;
  private preDelay = 2000;
  private deferred = false;
  private startedAt = 0;
  private wave = { a: -1, b: -1, bots: 0, streak: 0 };
  private sentSize = 0;
  private recentFill = 0;
  private readonly stable = new Map<InitialSlot, number>();
  private readonly qualifiedAt = new Map<InitialSlot, { ms: number; pre: boolean }>();
  private pending?: InitialSlot;
  private resumeAt = 0;
  private lastCommand = 0;
  private resumed = false;
  private attempted = 0;
  private planned = 0;
  // Preserve only this opening’s issued requests when the active slot is retired.
  // A target read is NOT a permanent acknowledgement; the claim ends with this opening.
  private readonly retainedSent = new Map<number, InitialSlot>();
  retiredReservations() {
    return [...this.retainedSent.values()].filter(s => initialSlots.get(s.id) !== s);
  }
  carryUnresolved() {
    for (const slot of this.retainedSent.values())
      if (slot.gateSide !== slot.target) retainTeamClaim(slot,"opening_unconfirmed");
  }

  constructor() { shuffleAudit.reset(); }

  private closeToFull({size, pop}: OpeningFrame) {
    const free = 2 * TEAM_CAPACITY - size;
    return free > 0 && free <= 7 && pop[1][0] + pop[2][0] > 1;
  }

  private current() {
    return shuffle === this && this.epoch === initialEpoch && !roundFinishing && !preOpen;
  }

  async beforeStart() {
    // Wall time works while GetMatchTimeElapsed is frozen. Always bound stale listeners.
    let fast = 36;
    for (let tick = 0; tick < 240 && this.current() && !initialStarted; tick++) {
      const frame = scanOpening("scan");
      const { batch, waiting } = this.observe(frame);
      shuffleAudit.sample("pre", frame.size, frame.pop, batch.length, frame.errors);
      this.advance(frame, batch, false, waiting);
      // A burst of backfill can close the last seat between two 250 ms samples.
      // Spend at most 4 seconds polling faster, and only for a real human pool.
      const busy = fast > 0 && this.closeToFull(frame);
      if (busy) fast--;
      await mod.Wait(busy ? 0.1 : 0.25);
    }
  }

  private valid(slot: InitialSlot) {
    const p = slot.player;
    return initialSlots.get(slot.id) === slot && mod.IsPlayerValid(p) && mod.GetObjId(p) === slot.id &&
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true;
  }

  private ready(slot: InitialSlot) {
    const stamp = this.qualifiedAt.get(slot);
    if (!stamp || (!stamp.pre && !canMoveNow(slot.id, true))) return false;
    // GetMatchTimeElapsed can advance in one-second steps. Keep the wall-time floor too.
    const recovering = this.resumed || (this.pending && Date.now() >= this.resumeAt);

    // An existing player may already have been on the roster long before observation began.
    // A three-second clock difference proves two whole seconds even on a staircase clock.
    if (!stamp.pre && !recovering && teamTime() - (seenAt.get(slot.id) ?? Infinity) >= OPEN_SETTLE + 1) return true;
    return Date.now() - stamp.ms >= (stamp.pre && !recovering ? this.preDelay : 2000);
  }

  private observe(frame: OpeningFrame) {
    const { rows } = frame;
    this.preDelay = this.closeToFull(frame) ? 500 : 1000;
    const batch: InitialSlot[] = [];
    this.moved[1] = this.moved[2] = 0;
    this.overwritten = false;
    if (this.pending && initialSlots.get(this.pending.id) !== this.pending) this.pending = undefined;
    let waiting = false, matched = 0;
    for (const slot of initialSlots.values()) {
      const row = rows.get(slot.id);
      try {
        if (!this.valid(slot)) {
          teamRecord(slot, "result", "invalid_or_deployed");
          initialSlots.delete(slot.id);
          continue;
        }
        const same = row && mod.Equals(slot.player, row.player);
        if (slot.target) {
          if (slot.phase === "sent" && same && row?.human && row.side === slot.target) {
            if (this.pending === slot) {
              this.recentFill = Math.max(0, frame.size - this.sentSize);
              this.pending = undefined;
            }
            slot.reason = "matched_early";
            if (slot.source) this.moved[slot.source]++;
            matched++;
          } else if (slot.reason === "matched_early") this.overwritten = true;
          continue;
        }
        if (same && row?.human === false) {
          initialSlots.delete(slot.id);
          continue;
        }
        if (same && row?.human && row.side &&
            mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) === false) {
          const n = (row.side === slot.source ? this.stable.get(slot) ?? 0 : 0) + 1;
          if (n === 1) this.qualifiedAt.set(slot, { ms: Date.now(), pre: !initialStarted });
          this.stable.set(slot, n);
          slot.source = row.side;
          if (n >= 3) shuffleAudit.seen(slot, row.side);
          if (n >= 3 && this.ready(slot)) {
            batch.push(slot);
            slot.reason = "solo";
            continue;
          }
          slot.reason = n >= 3 ? "joining" : "unstable";
        } else this.stable.delete(slot);
      } catch {
        this.stable.delete(slot);
        if (slot.phase === "sent") this.overwritten = true;
      }
      waiting = true;
    }
    return { batch, waiting, matched };
  }

  private eligible(slot: InitialSlot) {
    try {
      return this.valid(slot) && initialHuman(slot.player) === true && this.ready(slot) &&
        initialTeam(slot.player) === slot.source &&
        mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) === false;
    } catch { return false; }
  }

  private send(slot: InitialSlot, side: number, balance: boolean) {
    if (this.retainedSent.has(slot.id)) return false;
    let team: mod.Team;
    try { team = mod.GetTeam(side); } catch { return false; }
    const seat = { free: 0 };
    if (team == null || !this.current() || !this.eligible(slot)) return false;
    if (capacityBlock(slot, side, "shuffle", true, seat)) return false;
    if (!slot.target) this.planned++;
    slot.target = side;
    slot.phase = "sent"; // reserve before the void SDK call, even on rejection
    this.retainedSent.set(slot.id, slot);
    this.attempted++;
    shuffleAudit.send(slot, !initialStarted, balance, seat.free);
    teamRecord(slot, "set", balance ? "balance" : "shuffle", slot.source);
    this.pending = slot;
    this.lastCommand = Date.now();
    this.resumeAt = Math.max(this.lastCommand + 1250, (this.qualifiedAt.get(slot)?.ms ?? 0) + 2000);
    let callReturned = false;
    try {
      mod.SetTeam(slot.player, team);
      callReturned = true;
      if (initialTeam(slot.player) === side) {
        slot.reason = "matched_early";
        this.pending = undefined;
      }
    } catch { slot.reason = "exception"; }
    try {
      const q = this.qualifiedAt.get(slot);
      console.log("[P3OPEN41] " + JSON.stringify({ epoch:this.epoch, id:slot.id, target:side, free:seat.free,
        qualifiedMs:q ? this.lastCommand-q.ms : null, pre:q?.pre ?? null,
        seenGame:seenAt.get(slot.id) ?? null, joinGame:joinAt.get(slot.id) ?? null,
        callReturned, immediate:slot.reason === "matched_early", reason:slot.reason ?? null }));
    } catch {}
    return true;
  }

  // Reconstruct the size of each original side using confirmed changes only.
  // A failed request still reserves its seat until the opening closes.
  private advance(frame: OpeningFrame, batch: InitialSlot[], final: boolean, waiting: boolean, gate = false) {
    this.deferred = false;
    const { pop, size, errors } = frame;
    if (size < 0 || !this.current() || this.overwritten || !batch.length) {
      this.wave.streak = 0;
      return;
    }
    const done = this.moved;
    const a = pop[1][0] + done[1] - done[2], b = pop[2][0] + done[2] - done[1];
    // A stream of newly confirmed bots can keep the unknown count high even
    // after the human roster stabilizes. Count only uninterrupted observations.
    const bots = pop[1][1] + pop[2][1], prior = this.wave;
    const streak = !errors && !pop[0].some(Boolean) && a === prior.a && b === prior.b && bots - prior.bots >= 2
      ? prior.streak + 1 : 0;
    this.wave = { a, b, bots, streak };
    const smaller = Math.min(a, b);
    // Keep half of small groups in each direction. In larger groups 40% achieves a similar split with fewer requests.
    const each = a + b < 3 || smaller <= 0 ? 0 : Math.max(1, smaller <= 8 ? Math.floor(smaller / 2) : Math.round(smaller * 0.4));
    if (gate) batch = batch.filter(s => this.rank.has(s));
    const fresh = new Set(batch.filter(s => !this.rank.has(s)));
    for (const s of fresh) this.rank.set(s, Math.random());
    const sides = [[], batch.filter(s => s.source === 1), batch.filter(s => s.source === 2)];
    let delta = pop[1][0] - pop[2][0];
    const gap = Math.abs(delta), minor = delta > 0 ? 2 : 1;
    if (gate) {
      if (!each && gap < 2) return;
      // Report only the unrealized part of this plan. Never lock a player to an old draw.
      for (const from of [1, 2]) {
        const extra = Math.max(0, Math.floor((from === 1 ? a - b : b - a) / 2));
        const need = Math.max(each + extra - done[from], from === minor ? 0 : Math.floor(gap / 2));
        let index = 0;
        for (const s of sides[from].sort((x, y) => this.rank.get(x)! - this.rank.get(y)!)) {
          s.target = index++ < need ? 3 - from : from;
          this.planned++;
        }
      }
      return;
    }
    if (errors) return;
    const free = 2 * TEAM_CAPACITY - size;
    if (free <= 0) {
      this.deferred = gap >= 2 || Math.min(done[1], done[2]) < each;
      return;
    }
    const unsettled = pop[0].some(Boolean);
    const uncertain = unsettled || pop[1][2] + pop[2][2] > 0;
    if (uncertain && !delta && free <= 2) return;
    // Once both directions have succeeded, leave enough room for two more acknowledgements.
    // The roster growth during the last delayed response estimates the cost of one leg.
    if (delta === 0 && done[1] && done[2] && free <= 2 * this.recentFill) return;
    if (this.pending) {
      if (unsettled || this.resumed || Date.now() < this.resumeAt) return;
      // If the first request stalled, save the single retry on a different person
      // for the live phase while there are still plenty of seats.
      if (this.attempted === 1 && free > 7 && (!initialStarted || Date.now() - this.startedAt < 1000)) return;
      this.resumed = true;
      this.pending = undefined;
    }

    const space = TEAM_CAPACITY - pop[minor].reduce((a, b) => a + b);
    const assured = gap - pop[minor][2] - pop[0][0] - pop[0][2];
    // Even the smallest possible one-person lead cannot grow after one correction.
    const urgent = free <= 7 && !unsettled && gap >= 2 && this.attempted > 0 && assured >= 1;
    // This permits a single step toward the observed minority even if incoming
    // occupants remain unclassified. Only proven humans are ever eligible.
    const observedFill = smaller > 1 && gap >= 2 && streak >= 3 && uncertain;
    const correction = observedFill || urgent || (assured >= 2 && (gap >= space || (!waiting && (final || fresh.size > 0))));
    let needed = correction ? Math.max(1, Math.floor(assured / 2)) : 0;
    // A late group can still occupy spare seats. Favor two-way exchanges
    // while the smaller human side has no extra BOTs and room for arrivals.
    const earlyExchange = !initialStarted && pop[minor][1] <= pop[3 - minor][1];
    if (earlyExchange && space > 2) needed = 0;
    const budget = final ? 64 : 4;
    for (let i = 0; i < budget && !this.pending && this.current(); i++) {
      const first = delta > 0 ? 2 : 1;
      const returning = delta !== 0 && done[3 - first] < done[first];
      const fix = Math.abs(delta) >= 2 && needed > 0;
      const needPair = Math.min(done[1], done[2]) < each;
      const pair = needPair && sides[1].length > 0 && sides[2].length > 0 &&
        (Math.abs(delta) <= 1 || Math.abs(delta) > pop[first][2] + pop[0][0] + pop[0][2]);
      // When one transfer would balance the roster, first finish an open
      // exchange. For larger disparities, keep moving toward the smaller team.
      const exchange = earlyExchange && Math.abs(delta) <= 2 && needPair && done[1] !== done[2];
      if (!pair && !returning && !fix && !exchange) return;
      const back = done[1] > done[2] ? 1 : 2;
      const targets = exchange && !fix ? [back] : delta ? [first] : [first, 3 - first];
      let issued = false;
      for (const target of targets) {
        const from = 3 - target, side = sides[from];
        if (!side.length) continue;
        const incoming = fix || pair ? side.filter(s => fresh.has(s)) : [];
        const choices = incoming.length ? incoming : side;
        const slot = choices.reduce((x, y) => this.rank.get(x)! < this.rank.get(y)! ? x : y);
        side.splice(side.indexOf(slot), 1);
        if (this.send(slot, target, fix && !pair)) {
          if (this.pending) { this.sentSize = size; return; }
          this.recentFill = 0;
          done[from]++;
          delta += target === 1 ? 2 : -2;
          if (fix) needed--;
          issued = true;
          break;
        }
      }
      if (!issued) return;
    }
  }

  async run(seconds: number) {
    const startMs = Date.now(), last = seconds * 4;
    this.startedAt = startMs;
    let step = 0, waits = 0, checks = 10;
    for (; this.current(); step++) {
      const now = teamTime();
      const frame = scanOpening("scan", step <= last);
      const { size, errors, pop } = frame;
      const { batch, waiting, matched } = this.observe(frame);
      if (step <= last && seconds) {
        try {
          console.log("[P3OPEN] " + JSON.stringify({
            epoch: this.epoch, n: step, at: step / 4, ms: Date.now() - startMs, t: Math.round(now * 1000) / 1000,
            size, a: pop[1], b: pop[2], u: pop[0], e: errors, ready: batch.length, sent: this.attempted, matched
          }));
        } catch {}
        if (step && step % 4 === 0) openingHudStep(this.epoch, step / 4);
      }
      if (!step) shuffleAudit.sample("start", size, pop, batch.length, errors);
      if (step === last) {
        collectingRoster = false;
        try {
          console.log("[P3TEAM-WINDOW] " + JSON.stringify({
            t: now, seconds, registered: enrolledIds.size, candidates: initialSlots.size
          }));
        } catch {}
      }
      // With no follow-up sample left, avoid opening a fresh pair after a delayed response.
      if (waits < 4 || this.attempted === 0 || Math.abs(pop[1][0] - pop[2][0]) >= 2)
        this.advance(frame, batch, step >= last, waiting && step < last + 8);
      if (step >= last && (!waiting || step >= last + 8)) {
        if ((!this.pending && !this.deferred) || waits >= 4) break;
        waits++;
      }
      // Check for backfill between the fixed 250 ms samples, without shifting them.
      if (step < last && checks > 0 && (waiting || this.pending) && this.closeToFull(frame) &&
          (step + 1) * 250 - (Date.now() - startMs) >= 180) {
        checks--;
        await mod.Wait(0.1);
        if (!this.current()) return;
        const check = scanOpening("scan");
        const next = this.observe(check);
        this.advance(check, next.batch, false, next.waiting);
      }
      // 30 Hz rounds a fixed 250 ms delay up to eight ticks. Aim at the next timestamp.
      const next = (step + 1) * 250 - (Date.now() - startMs);
      await mod.Wait(step < last ? Math.max(0.1, Math.min(0.25, next / 1000)) : 0.25);
    }
    if (!this.current()) return;
    if (this.attempted) {
      // Normally one second. Only a recent, unconfirmed request can extend
      // the wait. No new orders while we are verifying the last changes.
      // Share four seconds with late arrivals and capacity retries.
      const polls = Math.max(4, 16 - (step - last));
      let stable = 0;
      for (let i = 1; i <= polls && this.current(); i++) {
        await mod.Wait(0.25);
        if (!this.current()) return;
        const { matched } = this.observe(scanOpening("confirm", false));
        stable = matched === this.attempted ? stable + 1 : 0;
        if (i >= 4 && (stable >= 3 || Date.now() - this.lastCommand >= 4000)) break;
      }
    }
    if (this.current()) this.finish(waits);
  }

  private finish(waits: number) {
    const frame = scanOpening("gate", false), { rows, pop, errors } = frame;
    this.advance(frame, this.observe(frame).batch, true, false, true);
    let confirmed = 0, kept = 0, failed = 0, blocked = 0;
    for (const slot of initialSlots.values()) {
      const planned = !!slot.target;
      let actual = 0;
      try {
        const row = rows.get(slot.id);
        if (row?.human && row.side && this.valid(slot) && mod.Equals(slot.player, row.player)) {
          actual = row.side;
          shuffleAudit.seen(slot, slot.source || actual);
          shuffleAudit.final(slot, actual);
          if (!slot.target) slot.target = actual;
          slot.gateSide = actual;
          deploymentAudit.set(slot.id, slot);
        }
      } catch {}
      const sent = slot.phase === "sent";
      let reason = slot.reason ?? "ineligible_or_solo";
      if (sent) {
        if (actual === slot.target) {
          reason = "confirmed";
          confirmed++;
        } else {
          failed++;
          reason = reason === "matched_early" && actual ? "overwritten"
            : reason === "exception" ? "exception" : "unconfirmed";
        }
      } else if (planned && slot.target && slot.target !== slot.source) {
        reason = capacityBlock(slot, slot.target, "shuffle_set", true) || "not_sent";
        if (reason === "team_full" || reason === "capacity_unknown") blocked++;
      } else if (planned && actual && actual === slot.target) {
        kept++;
        reason = "shuffle_keep";
      }
      teamRecord(slot, "result", reason, actual);
    }
    try {
      shuffleAudit.finish([pop[1][0], pop[2][0]], errors + pop[1][2] + pop[2][2] + pop[0].reduce((a,b)=>a+b,0), blocked);
    } catch {}
    try {
      console.log("[R35-SHUFFLE] " + JSON.stringify({
        eligible: this.planned, pairs: 0, waits, sent: this.attempted, confirmed, kept, failed, blocked,
        notSent: Math.max(0, this.planned - this.attempted - kept), fullOrUnknown: blocked > 0
      }));
    } catch {}
  }
}

async function dispatchInitial(epoch: number, seconds = 0) {
  if (initialEpoch !== epoch || !initialStarted || preOpen || initialDispatched || !shuffle) return;
  initialDispatched = true;
  await shuffle.run(seconds);
}
async function openAfterShuffle(epoch: number) {
  try {
    openingHudBegin(epoch);
    await dispatchInitial(epoch, OPEN_ROSTER_SECONDS);
  } catch {
    roundFault("shuffle_interrupted");
  } finally {
    if (epoch === initialEpoch && !preOpen) {
      roundStep("close", closeOpening);
    }
  }
}
const AMMO_RESUPPLY_INTERACT_ID = 2000;
const AMMO_RESUPPLY_COOLDOWN_SECONDS = 60;
const AMMO_RESUPPLY_NOTICE_SECONDS = 2.5;
const AMMO_DIRECT_REFILL_AMOUNT = 999;
const AMMO_RESUPPLY_VFX_IDS = [2300, 2301, 2302, 2303, 2304, 2305];
const AMMO_MAG_REFILL_SLOTS = [
  mod.InventorySlots.PrimaryWeapon,
  mod.InventorySlots.SecondaryWeapon,
  mod.InventorySlots.GadgetOne,
  mod.InventorySlots.GadgetTwo,
  mod.InventorySlots.Throwable
];
const ammoResupplyLastUsedByPlayerId = new Map<number, { until: number }>();
function enableAmmoResupplyVFX() {
  for (const vfxId of AMMO_RESUPPLY_VFX_IDS) {
    try {
      const vfx = mod.GetVFX(vfxId);
      if (vfx !== undefined && vfx !== null && mod.IsValid(vfx)) mod.EnableVFX(vfx, true);
    } catch (_error) {
      void _error;
    }
  }
}
async function resupplyPlayerAmmo(player: mod.Player) {
  try {
    if (!mod.IsPlayerValid(player)) return;
    if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier) !== false) return;
    const playerId = mod.GetObjId(player);
    const now = mod.GetMatchTimeElapsed();
    if (!Number.isInteger(playerId) || playerId < 0 || !Number.isFinite(now) || now < 0) return;
    const next = ammoResupplyLastUsedByPlayerId.get(playerId);
    if (next !== undefined && now < next.until) {
      miniNote(player, "s323", AMMO_RESUPPLY_NOTICE_SECONDS, Math.ceil(next.until - now));
      return;
    }
    const retrySeconds = 5;
    // Reference identity scopes the short reservation to this particular request.
    const claim = { until: now + AMMO_RESUPPLY_COOLDOWN_SECONDS };
    ammoResupplyLastUsedByPlayerId.set(playerId, claim);
    let alive: boolean;
    try {
      alive = mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive);
    } catch {
      if (ammoResupplyLastUsedByPlayerId.get(playerId) === claim) claim.until = now + retrySeconds;
      try { console.log("[AMMO55] alive_unknown retry=5"); } catch {}
      return;
    }
    if (ammoResupplyLastUsedByPlayerId.get(playerId) !== claim) return;
    if (alive !== true) {
      if (alive === false) ammoResupplyLastUsedByPlayerId.delete(playerId);
      else claim.until = now + retrySeconds;
      return;
    }
    const returned = refillPlayerAmmo(player, () => ammoResupplyLastUsedByPlayerId.get(playerId) === claim);
    if (ammoResupplyLastUsedByPlayerId.get(playerId) !== claim) return;
    if (returned === 0) {
      claim.until = now + retrySeconds;
      miniNote(player, "s323", AMMO_RESUPPLY_NOTICE_SECONDS, retrySeconds);
      return;
    }
    // A native void return is a completed request, not confirmation of actual ammo.
    miniNote(player, "s324", AMMO_RESUPPLY_NOTICE_SECONDS);
  } catch {
    try { console.log("[AMMO55] guard_or_notice_exception effect=unverified"); } catch {}
  }
}
// Keep a cursor for each ordered group. Only the throwing step can be retried.
function newOpening() {
  return {
    phase: "globals" as
      | "globals"
      | "scores"
      | "shuffle"
      | "environment"
      | "activate"
      | "live"
      | "blocked"
      | "closed",
    globals: 0,
    scores: 0,
    retries: 0,
    pending: false,
    busy: false,
    wake: 0,
    stage: "globals",
    // Values belong to this state/epoch. Undefined means no trustworthy observation, never zero.
    closedAt: undefined as number | undefined,
    closedRemaining: undefined as number | undefined,
    liveClockSampleAt: undefined as number | undefined,
    liveClockFault: false,
    resetFirst: undefined as number | undefined,
    resetFirstRemaining: undefined as number | undefined,
    resetLast: undefined as number | undefined,
    resetConfirmed: false,
    resetCountdownPolls: 0,
    boundaryWaits: 0,
    deferredStart: false,
    startGraceAt: undefined as number | undefined,
    startGraceTicks: 0,
    guardUntaggedEnd: false,
    pendingEngineEnd: false,
    liveStartSeen: false,
    deferredLifecycle: [] as (() => void)[],
    lifecycleOverflow: false,
    dispatchReady: undefined as { epoch: number } | undefined,
    requested: false
  };
}
let opening = newOpening();
function OngoingGlobal_Initialise_Action() {
  if (opening.phase !== "globals") return;
  const steps: (() => void)[] = [
    () => {
      mod.SetVariable(GameOngoingGlobalVar, false);
    },
    () => {
      mod.SetVariable(EnableCustomAIGlobalVar, false);
    },
    () => {
      mod.SetVariable(MaxCustomAIGlobalVar, P3_ROSTER_TARGET);
    },
    () => {
      mod.SetVariable(AIDifficultyGlobalVar, 2);
    },
    () => {
      mod.SetVariable(AIVehicleSpawnChanceGlobalVar, 50);
    },
    () => {
      mod.SetVariable(EnableTeamSwitchingGlobalVar, true);
    },
    () => {
      mod.SetVariable(TimeLimitGlobalVar, 2700);
    },
    () => {
      mod.SetVariable(StartingScoreGlobalVar, 1500);
    },
    () => {
      mod.SetVariable(LowTicketMusicGlobalVar, 100);
    },
    () => {
      mod.SetVariable(PlayerDeathsBleedGlobalVar, true);
    },
    () => {
      mod.SetVariable(FlagCaptureTimeGlobalVar, 18);
    },
    () => {
      mod.SetVariable(FlagNeutralTimeGlobalVar, 24);
    },
    () => {
      mod.SetVariable(EnableVOGlobalVar, true);
    },
    () => {
      mod.SetVariable(WeatherFXGlobalVar, 100);
    },
    () => {
      mod.SetVariable(EnableFogGlobalVar, 0);
    },
    () => {
      mod.SetVariable(EnableSnowGlobalVar, 0);
    },
    () => {
      mod.SetVariable(ColourFilterGlobalVar, 0);
    },
    () => {
      mod.SetVariable(EnableHeaderUIGlobalVar, true);
    },
    () => {
      mod.SetVariable(EnableTimerUIGlobalVar, true);
    },
    () => {
      mod.SetVariable(NightModeGlobalVar, 0);
    },
    () => {
      mod.SetVariable(CustomNVGGlobalVar, false);
    },
    () => {
      mod.SetVariable(GivePlayersNVGGlobalVar, false);
    },
    () => {
      mod.SetVariable(GivePlayersGasMaskGlobalVar, false);
    },
    () => {
      mod.SetVariable(ConquestAssaultGlobalVar, false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), CQAssaultTicketsTeamVar), 1500);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), CQAssaultTicketsTeamVar), 1200);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), NecromorphsTeamVar), false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), NecromorphsTeamVar), false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), OtherTeamTeamVar), mod.GetTeam(2));
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), OtherTeamTeamVar), mod.GetTeam(1));
    },
    () => {
      mod.SetVariable(ScorePositionLeftGlobalVar, mod.CreateVector(-315, 45, 0));
    },
    () => {
      mod.SetVariable(ScorePositionRightGlobalVar, mod.CreateVector(315, 45, 0));
    },
    () => {
      mod.SetVariable(FriendlyTextColourGlobalVar, mod.CreateVector(0, 0.8, 1));
    },
    () => {
      mod.SetVariable(FriendlyBGColourGlobalVar, mod.CreateVector(0, 0.3, 0.5));
    },
    () => {
      mod.SetVariable(EnemyTextColourGlobalVar, mod.CreateVector(1, 0.2, 0.2));
    },
    () => {
      mod.SetVariable(EnemyBGColourGlobalVar, mod.CreateVector(0.6, 0.1, 0.1));
    },
    () => {
      fxOwner = undefined;
    },
    () => {
      mod.SetVariable(FX_ResetingGlobalVar, false);
    },
    () => {
      for (const id of oobUi.keys()) dropOobUi(id);
    },
    () => {
      mod.SetVariable(tempGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.SetVariable(botStatsGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.SetVariable(FXGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.EnableAllPlayerDeploy(false);
    },
    () => {
      ObjectiveLetters();
    },
    () => {
      FlagCalls();
    },
    () => {
      WeaponPackage();
    },
    () => mod.SetVariable(EnableSnowGlobalVar, weatherDraw(mod.GetVariable(EnableSnowGlobalVar))),
    () => mod.SetVariable(NightModeGlobalVar, weatherDraw(mod.GetVariable(NightModeGlobalVar))),
    () => mod.SetVariable(WeatherFXGlobalVar, weatherDraw(mod.GetVariable(WeatherFXGlobalVar))),
    () => mod.SetVariable(EnableFogGlobalVar, weatherDraw(mod.GetVariable(EnableFogGlobalVar)))
  ];
  while (opening.globals < steps.length) {
    opening.stage = "globals_" + opening.globals;
    steps[opening.globals]();
    ++opening.globals;
  }
  opening.phase = "scores";
}
function OngoingGlobal_Initialise(conditionState: any) {
  conditionState.update(true);
  const state = opening;
  if (state.busy || roundFinishing || state.phase === "live" || state.phase === "blocked") return;
  if (state.pending) {
    const now = teamTime();
    if (!Number.isFinite(now) || now < state.wake) return;
    state.pending = false;
  }
  if (state.phase === "globals" || state.requested) void OnGameModeStarted_Mode_Setup_Action();
}
// A failed presentation or diagnostic call must not abort the round.
let roundFinishing = false;
function roundFault(stage: string) {
  try {
    console.log("[R22] " + stage);
  } catch {}
}
function roundStep(stage: string, action: () => void) {
  try {
    action();
  } catch {
    roundFault(stage);
  }
}
// Authoritative team scores, one-time death settlement and ticket audit.
class TeamTickets {
  settlePendingDeaths(id?: number, actor?: mod.Player, finishing = false, teamOnly = false) {
    const entries = id === undefined ? playerScores.lifeEntries() : [[id, playerScores.lifeById(id)] as const];
    for (const [key, life] of entries) {
      if (!life || life.held || life.spawnOOB) continue;
      try {
        if (!teamOnly && life.syncCheck && mod.IsPlayerValid(life.player) && (!actor || mod.Equals(actor, life.player)))
          this.samplePair(life);
        if (!life.liveRelease?.confirmed || !life.death) continue;
        if (!mod.GetVariable(GameOngoingGlobalVar) || playerScores.lifeById(key) !== life) continue;
        const p = life.player,
          side = life.liveRelease.side;
        if (actor && !mod.Equals(actor, p)) continue;
        if (!teamOnly && mod.IsPlayerValid(p)) {
          if (mod.GetObjId(p) !== key || initialTeam(p) !== side) continue;
          this.settle(undefined, {
            eventPlayer: p,
            releaseSide: side,
            finishing: finishing || id === undefined
          });
        } else if (!actor) {
          // A departed/replaced actor may already be invalid or aliased. Debit
          // its recorded team once; never write to a recycled player's stats.
          if (mod.GetVariable(PlayerDeathsBleedGlobalVar)) this.debitDeath(mod.GetTeam(side));
          playerScores.endLife(key);
        }
      } catch {
        roundFault("pending_death_" + key);
      }
    }
  }
  configure() {
    if (opening.scores === 0) {
      this.pending.clear();
      this.balances.clear();
    }
    const steps: [string, () => void][] = [
      ["time", () => mod.SetGameModeTimeLimit(mod.GetVariable(TimeLimitGlobalVar))],
      ["environment", () => roundStep("environment", FNB_Addon)],
      [
        "hq",
        () => {
          if (!mod.GetVariable(ConquestAssaultGlobalVar) && !mod.IsValid(mod.GetHQ(2)))
            mod.SetVariable(ConquestAssaultGlobalVar, true);
        }
      ]
    ];
    for (const id of [1, 2]) {
      steps.push([
        "start_" + id,
        () => {
          const team = mod.GetTeam(id);
          const source = mod.GetVariable(ConquestAssaultGlobalVar)
            ? mod.ObjectVariable(team, CQAssaultTicketsTeamVar)
            : StartingScoreGlobalVar;
          mod.SetVariable(mod.ObjectVariable(team, StartingScoreTeamVar), mod.GetVariable(source));
        }
      ]);
    }
    for (const id of [1, 2]) {
      steps.push([
        "internal_" + id,
        () => {
          const team = mod.GetTeam(id);
          const target = mod.GetVariable(mod.ObjectVariable(team, StartingScoreTeamVar));
          if (!Number.isFinite(target) || target < 0) throw Error("starting score unavailable");
          const balance = Math.floor(target);
          const key = mod.ObjectVariable(team, TeamScoreTeamVar);
          mod.SetVariable(key, balance);
          if (mod.GetVariable(key) !== balance) throw Error("initial score unavailable");
          this.balances.set(id, balance);
        }
      ]);
    }
    steps.push(["criteria", () => mod.SetGameModeCriteria(mod.ScoreCriteria.HighestProgress)]);
    for (const id of [1, 2]) {
      steps.push([
        "sdk_" + id,
        () => {
          const team = mod.GetTeam(id);
          const balance = this.scoreForSide(id);
          mod.SetGameModeInitialScore(team, balance);
          if (mod.GetGameModeScore(team) !== balance) throw Error("initial SDK score unavailable");
        }
      ]);
    }
    steps.push(["target", () => mod.SetGameModeTargetScore(0)]);
    if (initialEpoch > 0) steps.push(["resume", () => mod.PauseGameModeTime(false)]);
    while (opening.scores < steps.length) {
      const [stage, run] = steps[opening.scores];
      opening.stage = stage;
      run();
      ++opening.scores;
    }
  }
  add(owner: mod.Team, delta: number) {
    this.setScore(owner, this.score(owner) + delta, 3);
  }
  requestedSettlementRelease(player: mod.Player, id: number): boolean {
    try {
      const slot = activeMove(id);
      return (
        !!slot &&
        (slot.phase === "requested" || slot.phase === "ack") &&
        sameInitialLife(slot) &&
        mod.Equals(slot.player, player)
      );
    } catch {
      return false;
    }
  }
  // Both events reported a live soldier. Require a later explicit negative sample
  // on the same life and side. Never treat an unavailable soldier as dead.
  private static readonly PAIR_SECONDS = 10;
  recentPair(time: number): boolean {
    const elapsed = mod.GetMatchTimeElapsed() - time;
    return elapsed >= 0 && elapsed <= TeamTickets.PAIR_SECONDS;
  }
  // While a complete pair is pending, duplicates are additional samples only.
  samplePair(life: ScoreLife): boolean {
    // A confirmed pair already includes both signals. A repeated release must
    // not close its revive window before the next lifecycle boundary.
    if (life.liveRelease?.confirmed) return true;
    const pair = life.syncCheck;
    if (!pair) return false;
    const p = life.player;
    try {
      if (life.held || life.spawnOOB || !mod.GetVariable(GameOngoingGlobalVar) ||
          initialTeam(p) !== pair.side || this.requestedSettlementRelease(p, mod.GetObjId(p))) {
        life.syncCheck = undefined;
        return false;
      }
      if (this.aliveState(p) === false) {
        const time = mod.GetMatchTimeElapsed();
        life.syncCheck = undefined;
        life.death = {};
        life.liveRelease = { side: pair.side, time, confirmed: true };
        roundFault("death_sync_confirmed");
      }
    } catch {
      // Unavailable is not dead. Keep the same bounded retry sequence.
    }
    return true;
  }
  async checkDelayedDeath(life: ScoreLife, side: number): Promise<void> {
    if (life.syncCheck || (side !== 1 && side !== 2)) return;
    const token = { side };
    life.syncCheck = token;
    const p = life.player;
    try {
      for (const delay of [0.1, 0.15, 0.25]) {
        await mod.Wait(delay);
        if (life.syncCheck !== token || playerScores.life(p) !== life) return;
        this.samplePair(life);
        if (life.syncCheck !== token) return;
      }
      roundFault("death_sync_unconfirmed");
    } catch {
      roundFault("death_sync_unavailable");
    } finally {
      if (life.syncCheck === token) life.syncCheck = undefined;
    }
  }
  aliveState(player: mod.Player): boolean | undefined {
    try {
      return mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive);
    } catch {
      return undefined;
    }
  }
  private debitDeath(team: mod.Team, player?: mod.Player) {
    this.setScore(team, this.score(team) - 1, 0, player);
  }
  settle(_conditionState: unknown, eventInfo: DeathSettlement) {
    if (deferBoundaryLifecycle(() => this.settle(_conditionState, eventInfo))) return;
    const player = eventInfo.eventPlayer, life = playerScores.life(player);
    if (!life || life.held !== (eventInfo.replay === true)) return;
    const id = mod.GetObjId(player);
    if (life.spawnOOB && !life.death && mod.GetVariable(mod.ObjectVariable(player, IgnoreOOBPlayerVar)) === true) {
      playerScores.endLife(id);
      if (this.b20Active) ++this.b20Y[3];
      mod.SetVariable(mod.ObjectVariable(player, OnPointPlayerVar), false);
      return;
    }
    if (!mod.GetVariable(GameOngoingGlobalVar)) {
      playerScores.endLife(id);
      return;
    }
    if (mod.GetVariable(PlayerDeathsBleedGlobalVar)) {
      const side = eventInfo.releaseSide;
      const team = side === undefined ? mod.GetTeam(player) : side === 1 || side === 2 ? mod.GetTeam(side) : undefined;
      if (team != null) this.debitDeath(team, player);
    }
    // The absolute balance is now stored or queued. Replays never debit this life twice.
    playerScores.endLife(id);
    playerScores.addCounter(eventInfo.eventPlayer, PlayerDeathsPlayerVar, 1);
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
    playerScores.updateScoreboard(eventInfo.eventPlayer);
    Scoreboard();
    if (!eventInfo.finishing && OngoingGlobal_End_Game_Condition()) void OngoingGlobal_End_Game_Action();
  }
  // Authoritative per-round absolute balances. SDK variables are replicated views,
  // never a second source of ticket deltas. Clear only at a verified fresh start.
  private readonly balances = new Map<number, number>();
  private readonly pending = new Map<number, number>();
  scoreForSide(side: number): number {
    if (side !== 1 && side !== 2) throw Error("invalid ticket team");
    const balance = this.balances.get(side);
    if (balance === undefined || !Number.isFinite(balance)) throw Error("team score unavailable");
    return balance;
  }
  score(team: mod.Team): number { return this.scoreForSide(teamId(team)); }
  alignResultBasis(left: number, right: number) {
    if (left === right) return;
    // 目標を先に変える。0のままだと、点数を入れ直す間に両チームが目標に届いてしまう。
    mod.SetGameModeTargetScore(Math.max(left, right));
    for (const side of [1, 2]) mod.SetGameModeInitialScore(mod.GetTeam(side), 0);
    // 開始点の変更で点数が0に戻る場合があるので入れ直す。発表直前にも再確認する。
    const check = this.confirmFinalScores(left, right);
    console.log("[RESULT] " + JSON.stringify({ scores: [left, right], target: Math.max(left, right), sdk: check.sdk }));
  }
  confirmFinalScores(left: number, right: number) {
    const local: (number | null)[] = [null, null];
    const sdk: (number | null)[] = [null, null];
    const targets = [left, right];
    // First perform all repairs. A write to one side can invalidate a read
    // already taken on the other side; no pre-write observation is final.
    for (const side of [1, 2]) {
      try {
        const team = mod.GetTeam(side), target = targets[side - 1];
        if (teamId(team) !== side || this.scoreForSide(side) !== target) continue;
        if (this.b20Read(team) !== target || this.b20Read(team, true) !== target) {
          this.pending.set(side, target);
          this.sync(team, target);
        }
      } catch { /* Require positive confirmation after every write. */ }
    }
    // Read BOTH mirrors for BOTH teams only AFTER the entire write pass.
    // Do not write a score during confirmation; any mismatch stays pending for
    // the next bounded attempt (including a side clobbered by the other side).
    for (const side of [1, 2]) {
      const i = side - 1, target = targets[i];
      try {
        if (this.scoreForSide(side) !== target) continue;
        const team = mod.GetTeam(side);
        if (teamId(team) === side) {
          local[i] = this.b20Read(team);
          sdk[i] = this.b20Read(team, true);
        }
        if (local[i] === target && sdk[i] === target) this.pending.delete(side);
        else this.pending.set(side, target);
      } catch { /* No proof for this side. */ }
    }
    return {local, sdk, ok: local[0] === left && local[1] === right && sdk[0] === left && sdk[1] === right};
  }
  private sync(team: mod.Team, target: number): boolean {
    // Both replicated views are independently updated with the same absolute
    // target. A read failure on one view must not prevent updating the other.
    let local = false, engine = false;
    try {
      const key = mod.ObjectVariable(team, TeamScoreTeamVar);
      if (this.b20Read(team) !== target) mod.SetVariable(key, target);
      local = this.b20Read(team) === target;
    } catch {}
    try {
      if (this.b20Read(team, true) !== target) mod.SetGameModeScore(team, target);
      engine = this.b20Read(team, true) === target;
    } catch {}
    return local && engine;
  }
  retryScores() {
    for (const [side, target] of this.pending) {
      try {
        if (this.sync(mod.GetTeam(side), target)) this.pending.delete(side);
      } catch { /* A missing team cannot block the other side or the round clock. */ }
    }
  }
  setScore(team: mod.Team, score: number, reason = 4, patient?: mod.Player) {
    const side = teamId(team), before = this.scoreForSide(side);
    if (!Number.isFinite(score)) throw Error("invalid team score");
    const target = Math.max(0, Math.floor(score));
    this.balances.set(side, target);
    this.pending.set(side, target);
    if (this.sync(team, target) || this.sync(team, target)) this.pending.delete(side);
    else roundFault("score_sync_pending_" + side);
    this.b20Write(team, before, reason, patient);
  }
  b20Round = 0;
  b20N = 0;
  b20Active = false;
  b20Errors = 0;
  b20Start: (number | null)[] = [];
  b20Loss: number[][] = [];
  private b20X: number[] = [];
  private b20Y: number[] = [];
  noteDeath(player: mod.Player) {
    if (this.b20Active) ++this.b20X[this.b20Kind(player)];
  }
  noteRevive() {
    if (this.b20Active) ++this.b20X[3];
  }
  noteRelease(kind: "live" | "pending" | "missing" | "initial") {
    if (!this.b20Active) return;
    if (kind === "live" || kind === "pending") ++this.b20X[kind === "live" ? 9 : 7];
    else ++this.b20Y[kind === "initial" ? 2 : 0];
  }
  beginTicketLife(id: number) { this.b20Charged.delete(id); }
  private readonly b20Charged = new Map<number, mod.Player>();
  b20Read(team: mod.Team, engine = false): number | null {
    try {
      const v = engine
        ? mod.GetGameModeScore(team)
        : mod.GetVariable(mod.ObjectVariable(team, TeamScoreTeamVar));
      if (typeof v === "number" && Number.isFinite(v)) return v;
    } catch {}
    ++this.b20Errors;
    return null;
  }
  b20Kind(p: mod.Player, witness?: {p?:mod.Player}): number {
    try {
      const m = mixSeen.get(mod.GetObjId(p));
      if (m && mod.Equals(m.p, p) === true) {
        if(witness) witness.p=m.p;
        return m.ai === true ? 1 : m.ai === false ? 0 : 2;
      }
    } catch {
      ++this.b20Errors;
    }
    return 2;
  }
  b20Leave(id: number) {
    try {
      const m = mixSeen.get(id);
      if (this.b20Active) ++this.b20X[m?.ai === true ? 5 : m?.ai === false ? 4 : 6];
      this.b20Charged.delete(id);
    } catch {
      ++this.b20Errors;
    }
  }
  b20Release(p: mod.Player, id: number) {
    if (!this.b20Active) return;
    ++this.b20X[8];
    try {
      const prior = this.b20Charged.get(id);
      if (prior && mod.Equals(p, prior) === true) ++this.b20Y[1];
    } catch {
      ++this.b20Errors;
    }
  }
  b20Write(team: mod.Team, before: number | null, reason: number, patient?: mod.Player) {
    if (!this.b20Active || before === null) return;
    try {
      const now = this.score(team);
      if (now === null) return;
      const side =
        mod.Equals(team, mod.GetTeam(1)) === true ? 1 : mod.Equals(team, mod.GetTeam(2)) === true ? 2 : 0;
      if (!side) {
        ++this.b20Errors;
        return;
      }
      const loss = before - now;
      if (loss < 0) this.b20Loss[side][5] -= loss;
      else if (loss > 0) {
        const i = reason === 0 && patient != null ? this.b20Kind(patient) : reason === 3 ? 3 : 4;
        this.b20Loss[side][i] += loss;
        if (reason === 0 && patient != null) this.b20Charged.set(mod.GetObjId(patient), patient);
      }
    } catch {
      ++this.b20Errors;
    }
  }
  b20Row(side: number, pop: number[]) {
    const a = this.b20Start[side],
      d = this.b20Loss[side];
    let left: number | null = null,
      sdk: number | null = null;
    try {
      const team = mod.GetTeam(side);
      left = this.b20Read(team);
      sdk = this.b20Read(team, true);
    } catch {
      ++this.b20Errors;
    }
    const delta = left === null || a == null ? null : left - (a - d[0] - d[1] - d[2] - d[3] - d[4] + d[5]);
    return [pop[0], pop[1], pop[2], a, left, sdk, d[0], d[1], d[2], d[3], d[4], d[5], delta];
  }
  b20Sample(k: string) {
    if (!this.b20Active) return;
    const n = ++this.b20N;
    try {
      const pop = [
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 0]
        ],
        seen = new Set<number>();
      const caInput: CAInput[] = []; let caComplete=true; const caErrors=this.b20Errors;
      const caDuplicates: CARepeat[]=[]; let caDuplicateOverflow=false;
      try {
        const roster = mod.GetAllPlayers(),
          limit = mod.CountOf(roster);
        for (const i of portalIndices(limit))
          try {
            const p = portalValue<mod.Player>(roster, i);
            if (!mod.IsPlayerValid(p)) {
              ++this.b20Errors;
              continue;
            }
            const id = mod.GetObjId(p);
            if (!Number.isInteger(id) || id < 0 || seen.has(id)) {
              ++this.b20Errors;
              if(Number.isInteger(id)&&id>=0&&seen.has(id)) {
                if(caDuplicates.length<64)caDuplicates.push({id,p}); else caDuplicateOverflow=true;
              }
              continue;
            }
            seen.add(id);
            const witness:{p?:mod.Player}={};
            const caOwner=rosterOwners.get(id);
            const caSide=initialTeam(p), caKind=this.b20Kind(p,witness);
            ++pop[caSide][caKind];
            try {
              const proofOwner=caOwner&&witness.p===caOwner.player&&rosterOwners.get(id)===caOwner?caOwner:undefined;
              if(caInput.length<64)caInput.push({id,p,side:caSide,kind:caKind,witness:witness.p,proofOwner}); else caComplete=false;
            } catch { caComplete=false; }
          } catch {
            ++this.b20Errors;
          }
      } catch {
        ++this.b20Errors;
        for (const row of pop) row[0] = row[1] = row[2] = -1;
      }
      const t = Math.round(mod.GetMatchTimeElapsed() * 10) / 10;
      try { contributionAudit.sample(t,caDuplicateOverflow?[]:caInput,caComplete&&!caDuplicateOverflow&&caErrors===this.b20Errors,n,k,caDuplicates); } catch {}
      const a = this.b20Row(1, pop[1]),
        b = this.b20Row(2, pop[2]);
      console.log(
        "[P3B20] " +
          JSON.stringify({
            r: this.b20Round,
            n,
            t,
            k,
            a,
            b,
            u: pop[0],
            x: this.b20X,
            y: this.b20Y,
            e: this.b20Errors
          })
      );
    } catch {
      ++this.b20Errors;
    }
    squadScores.sqEmit(this.b20Round, n, k);
    if (k === "E") this.b20Active = false;
  }
  b20Begin() {
    ++this.b20Round;
    this.b20N = this.b20Errors = 0;
    this.b20Active = true;
    this.b20Charged.clear();
    this.b20Start = [null, null, null];
    this.b20Loss = [[], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
    this.b20X = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    this.b20Y = [0, 0, 0, 0];
    for (const i of [1, 2])
      try {
        this.b20Start[i] = this.b20Read(mod.GetTeam(i));
      } catch {
        ++this.b20Errors;
      }
    try { contributionAudit.begin(this.b20Round); } catch {}
    this.b20Sample("S");
  }
  b20Stage(t: number) {
    return t >= 2400 ? 7 : t >= 1800 ? 6 : t >= 1200 ? 5 : t >= 600 ? 4 : t >= 300 ? 3 : t >= 90 ? 2 : 1;
  }
}
const tickets = new TeamTickets();
async function OnGameModeStarted_Mode_Setup_Action() {
  const state = opening,
    epoch = initialEpoch;
  if (state.busy || state.pending || roundFinishing || state.phase === "blocked" || state.phase === "live")
    return;
  const current = () => state === opening && epoch === initialEpoch && !roundFinishing;
  let released = false;
  state.busy = true;
  try {
    OngoingGlobal_Initialise_Action();
    if (!state.requested) return;
    if (state.phase === "scores") {
      tickets.configure();
      state.phase = "shuffle";
      roundStep("presentation", startPresentation);
      await openAfterShuffle(epoch);
      if (!current()) return;
    }
    if (state.phase === "shuffle") state.phase = "environment";
    if (state.phase === "environment") {
      state.stage = "environment";
      await startEnvironment(epoch);
      if (!current()) return;
      state.phase = "activate";
    }
    if (state.phase === "activate") {
      // No await between activation and opening the gate. Periodic work requires live.
      state.stage = "pressure";
      pressure.start();
      squadScores.setRoundActive(true);
      state.stage = "ongoing";
      mod.SetVariable(GameOngoingGlobalVar, true);
      state.stage = "deploy";
      preOpen = allowOpening();
      state.phase = "live";
      roundStep("opening_hud", () => openingHudEnd(epoch));
      if (state.retries) roundFault("start_recovered_" + state.retries);
      await finishPresentation(epoch);
    }
  } catch {
    if (!current()) return;
    if (state.phase === "live") return roundFault("late_setup");
    if (state.phase === "activate") {
      pressure.stop();
      squadScores.setRoundActive(false);
      if (state.stage === "deploy") roundStep("deploy_rollback", () => mod.EnableAllPlayerDeploy(false));
      roundStep("ongoing_rollback", () => mod.SetVariable(GameOngoingGlobalVar, false));
    }
    const n = ++state.retries;
    if (n >= 32) {
      state.phase = "blocked";
      roundStep("opening_hud", () => openingHudEnd(epoch));
      if (preOpen) {
        roundStep("block_incomplete_start", () => {
          mod.EnableAllPlayerDeploy(false);
          preOpen = false;
        });
      }
      roundFault("start_blocked_" + epoch + "_" + state.stage + "_" + n);
      return;
    }
    if (n === 1 || n === 4 || n % 8 === 0) roundFault("start_retry_" + epoch + "_" + state.stage + "_" + n);
    const delay = n <= 4 ? 0.25 : n <= 10 ? 1 : 5;
    state.wake = teamTime() + delay;
    released = true;
    state.busy = false;
    state.pending = true;
    try {
      await mod.Wait(delay);
    } catch {
      if (current() && n === state.retries) state.pending = false;
      roundFault("retry_timer_" + state.stage);
      return;
    }
    if (!current() || !state.pending || n !== state.retries) return;
    state.pending = false;
    return OnGameModeStarted_Mode_Setup_Action();
  } finally {
    if (!released && current()) state.busy = false;
  }
}
// K8-43: FactionTeamVar only labels the scoreboard. Unknown is not PAX.
function refreshScoreboardFactions() {
  for (const side of [1,2]) {
    try {
      const team = mod.GetTeam(side);
      if (team == null || mod.GetObjId(team) !== side) continue;
      const nato = mod.IsFaction(team,mod.Factions.NATO);
      const pax = mod.IsFaction(team,mod.Factions.PaxArmata);
      const label = nato === true && pax === false ? "NATO" : pax === true && nato === false ? "PAX" : "T"+side;
      const key = mod.ObjectVariable(team,FactionTeamVar);
      if (mod.GetVariable(key) !== label) mod.SetVariable(key,label);
    } catch {} // No change to scores, winner, or lifecycle.
  }
}
function startPresentation() {
  roundStep("diagnostics", () => tickets.b20Begin());
  roundStep("ticker", () => {
    mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
  });
  roundStep("air", () => {
    mod.SetVehicleCategoryAllowedInSurroundingArea(mod.VehicleCategories.Air_All, true);
  });
  roundStep("faction", refreshScoreboardFactions);
  roundStep("main_ui", () => {
    MainUI_ScoreandTime();
  });
  roundStep("scoreboard", () => {
    Scoreboard();
  });
  roundStep("snow", () => {
    if (mod.GetVariable(EnableSnowGlobalVar)) {
      mod.SetVariable(
        SnowGlobalVar,
        mod.SpawnObject(
          mod.RuntimeSpawn_Common.EnvironmentDecalVolume_Winter_Event,
          mod.GetObjectPosition(mod.GetCapturePoint(200)),
          mod.CreateVector(0, 0, 0),
          mod.CreateVector(10000, 10000, 10000)
        )
      );
    }
  });
  roundStep("container", () => {
    mod.AddUIContainer(
      "container2",
      mod.CreateVector(0, 0, 0),
      mod.CreateVector(20000, 20000, 0),
      mod.UIAnchor.TopCenter
    );
    mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"), mod.UIBgFill.None);
  });
  roundStep("colour", () => {
    if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 1)) {
      ColourGrading(0.9, mod.CreateVector(0.8, 1, 1), 4500);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 2)) {
      ColourGrading(0.9, mod.CreateVector(0.9, 1, 0.8), 10000);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 3)) {
      ColourGrading(0.6, mod.CreateVector(0.8, 1, 1), 4500);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 4)) {
      ColourGrading(1.2, mod.CreateVector(1, 1, 0.9), 6000);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 5)) {
      ColourGrading(0.85, mod.CreateVector(1, 1, 1), 6000);
    } else {
    }
  });
  roundStep("fog", () => {
    if (mod.GetVariable(EnableFogGlobalVar)) {
      FogSetup(40, 350, 150, 5);
    }
  });
  roundStep("nvg", () => {
    if (mod.And(mod.GetVariable(NightModeGlobalVar), mod.GetVariable(CustomNVGGlobalVar))) {
      CustomNVG();
    }
  });
  pressure.prepare();
  roundStep("gauge", () => {
    showRoundGauges();
  });
  roundStep("version", () => {
    Version();
  });
  roundStep("audio_1", () => {
    mod.SetVariable(
      VO1GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_2", () => {
    mod.SetVariable(
      VO2GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_3", () => {
    mod.SetVariable(
      VO3GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_4", () => {
    mod.SetVariable(
      VO4GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_5", () => {
    mod.SetVariable(
      VO5GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_6", () => {
    mod.SetVariable(
      VO6GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_7", () => {
    mod.SetVariable(
      CapturedSoundGlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_CaptureObjectives_OnCapturedByFriendly_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_8", () => {
    mod.SetVariable(
      OOBSoundGlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_OutOfBounds_Countdown_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("load_music", () => {
    mod.LoadMusic(mod.MusicPackages.Core);
  });
}
async function finishPresentation(openingEpoch: number) {
  roundStep("gauges", () => {
    updateRoundGauges(mod.GetMatchTimeElapsed());
  });
  if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
    await mod.Wait(5);
    if (openingEpoch !== initialEpoch || roundFinishing) return;
    roundStep("header", () => mod.SetAllObjectivesUIEnabled(true));
  }
  roundStep("fog_late", () => {
    if (mod.GetVariable(EnableFogGlobalVar)) {
      FogSetup(40, 350, 150, 5);
    }
  });
}
// A delayed wake and the global watchdog race for the same pending retry.
// The state object and epoch fence every continuation from a previous round.
function NearEndMusic() {
  const newState = mod.And(
    mod.Or(
      mod.LessThanEqualTo(mod.GetMatchTimeRemaining(), 60),
      mod.GreaterThan(mod.GetVariable(EndMusicIntensityGlobalVar), 0)
    ),
    mod.GreaterThan(mod.GetMatchTimeRemaining(), 5)
  );
  if (!newState) return;
  if (
    mod.GreaterThan(
      mod.Multiply(mod.Divide(60, mod.GetMatchTimeRemaining()), 4),
      mod.GetVariable(EndMusicIntensityGlobalVar)
    )
  ) {
    mod.SetMusicParam(
      mod.MusicParams.Core_Urgency,
      mod.Subtract(4, mod.Multiply(mod.Divide(mod.GetMatchTimeRemaining(), 60), 4))
    );
  } else {
    mod.SetMusicParam(
      mod.MusicParams.Core_Urgency,
      mod.Subtract(4, mod.GetVariable(EndMusicIntensityGlobalVar))
    );
  }
}

function OngoingGlobal_Update_Score_and_Time_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.Equals(mod.Modulo(mod.RoundToInteger(mod.GetMatchTimeElapsed()), 2), 0)
  );
  return newState;
}
async function OngoingGlobal_Update_Score_and_Time_Action() {
  const epoch = initialEpoch;
  roundStep("periodic_scoreboard", Scoreboard);
  ConquestAssaultWinCheck();
  await mod.Wait(0.1);
  if (epoch !== initialEpoch || roundFinishing) return;
  roundStep("periodic_music", NearEndMusic);
}
async function OngoingGlobal_Update_Score_and_Time(conditionState: any) {
  let newState = OngoingGlobal_Update_Score_and_Time_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  await OngoingGlobal_Update_Score_and_Time_Action();
}
function OngoingGlobal_Update_Score_and_Time1_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.Equals(mod.Modulo(mod.RoundToInteger(mod.GetMatchTimeElapsed()), 2), 1)
  );
  return newState;
}
async function OngoingGlobal_Update_Score_and_Time1_Action() {
  const epoch = initialEpoch;
  roundStep("periodic_scoreboard", Scoreboard);

  await mod.Wait(0.1);
  if (epoch !== initialEpoch || roundFinishing) return;
  roundStep("periodic_music", NearEndMusic);
}
async function OngoingGlobal_Update_Score_and_Time1(conditionState: any) {
  let newState = OngoingGlobal_Update_Score_and_Time1_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  await OngoingGlobal_Update_Score_and_Time1_Action();
}
const OBJECTIVE_IDS = [200, 201, 202, 203, 204, 205];
// Static objective fingerprints from the nine published Spatial JSON layouts.
const OBJECTIVE_LAYOUTS = [
  {"name":"Abbasid","key":"Abbasid","count":5,"anchors":[[200,-174.942,64.81074,-26.5188],[201,-155.893,66.79315,55.2006],[202,-80.046,61.98733,-14.1408]]},
  {"name":"Aftermath","key":"Aftermath","count":5,"anchors":[[200,-570.7238,53.9695,-143.9811],[201,-550.8291,58.7115,-31.645],[202,-601.3182,55.5127,-29.2277]]},
  {"name":"Capstone","key":"Capstone","count":6,"anchors":[[200,-152.854,137.613,160.565],[201,-40.3335,134.444,93.8635],[202,28.5975,168.608,231.385]]},
  {"name":"eastwood","key":"Eastwood","count":5,"anchors":[[200,-173.066,233.0919,0.473425],[201,-62.604187,234.34791,173.74081],[202,70.4836,234.3379,24.662]]},
  {"name":"Iberian","key":"Battery","count":5,"anchors":[[200,631.53,75.3772,196.612],[201,708.55,75.0457,97.0605],[202,776.054,82.1937,156.189]]},
  {"name":"Metro","key":"Aftermath","count":3,"anchors":[[200,-117.915423,220.74890004,-2.215008],[201,23.50988,220.7705675,5.744156],[202,149.19833,214.4634844,3.826657]]},
  {"name":"Paradise","key":"Paradise","count":5,"anchors":[[200,-1.6281509,54.940475,290.0548],[201,-249.15775,52.80651,160.06425],[202,-111.671936,45.13394,175.76582]]},
  {"name":"Plaza","key":"Plaza","count":5,"anchors":[[200,45.957279,64.90134724,164.902894],[201,-61.090813,68.0649367,204.319414],[202,26.97435,67.3699218,97.461731]]},
  {"name":"Subsurface","key":"Subsurface","count":5,"anchors":[[200,-201.4094,64.1005,26.9298],[201,-81.9403,65.9698,13.7618],[202,12.9596,65.423,-8.0211]]}
] as const;
type ObjectiveLayout = typeof OBJECTIVE_LAYOUTS[number];
const TEAM_1_ID = 1;
const TEAM_2_ID = 2;
const NEUTRAL_TEAM_ID = 0;
const TICKET_BLEED_BASE_INTERVAL_SECONDS = 5;
const TICKET_BLEED_MIN_INTERVAL_SECONDS = 2;
const TICKET_BLEED_MAX_INTERVAL_SECONDS = 8;
const TICKET_BLEED_RECEIVING_LOSS_WEIGHT = 11;
const TICKET_BLEED_OPPOSING_LOSS_WEIGHT = 26;
const TICKET_BLEED_CHECK_INTERVAL_SECONDS = 0.25;
type PointHoldRecord = {
  auditId?: number;
  point: mod.CapturePoint;
  ownerId: number | undefined;
  known: boolean;
  listed: boolean;
  unknownSince?: number;
  missedGrowth?: number;
  uncertainSeconds?: number;
  heldSeconds: number;
  accountedAt: number;
};
const POINT_HOLD_MATURITY_SECONDS = 180;
const POINT_HOLD_PRESSURE_FACTOR = 3;
const POINT_HOLD_PRESSURE_EPSILON = 0.000001;
const POINT_HOLD_TICKET_EPSILON = 0.000000001;
// Objective ownership, hold durations, confidence bounds and ticket bleed.
class ObjectivePressure {
  get records(): ReadonlyMap<number, Readonly<PointHoldRecord>> { return this.pointRecords; }
  private readonly pointRecords = new Map<number, PointHoldRecord>();
  rosterCandidate = "";
  rosterSamples = 0;
  rosterSince = 0;
  rosterReadable = false;
  verifiedCount = 0;
  missingBound = 0;
  wasPartial = false;
  private possibleGrowth1 = 0;
  private possibleGrowth2 = 0;
  layoutPending = false;
  private layoutName?: string;
  private reportedLayout?: string;
  private layoutCandidate?: string;
  private layoutSamples = 0;
  private layoutFirst = 0;
  private layoutLast = 0;
  private inspectLayout(): {layout?: ObjectiveLayout; anchors: number; conflict: boolean} {
    const families = new Set<string>();
    for (const key of new Set(OBJECTIVE_LAYOUTS.map(layout => layout.key))) {
      try { if (mod.IsCurrentMap(mod.Maps[key]) === true) families.add(key); } catch {}
    }
    if (families.size > 1) return {anchors: 0, conflict: true};
    const family = [...families][0];
    const candidates = OBJECTIVE_LAYOUTS.filter(layout => !family || layout.key === family);
    // Even a unique enum may be stale across an engine map transition. Inspect
    // the actual layout witnesses while retaining enum-only compatibility when
    // no coordinates can be read and nothing positively contradicts the enum.
    const samples = new Map<number, number[]>();
    const conflicted = new Set<number>();
    const sample = (point: mod.CapturePoint, expected?: number) => {
      try {
        if (point == null || !mod.IsValid(point)) return;
        const id = this.idOf(point);
        if (id === undefined || id < 200 || id > 202 || (expected !== undefined && id !== expected)) return;
        const pos = mod.GetObjectPosition(point);
        const v = [mod.XComponentOf(pos), mod.YComponentOf(pos), mod.ZComponentOf(pos)];
        if (!v.every(Number.isFinite)) return;
        const old = samples.get(id);
        if (old && v.some((value, i) => Math.abs(value - old[i]) > 2)) conflicted.add(id);
        else samples.set(id, v);
      } catch { /* A missing handle or vector does not prove a layout. */ }
    };
    for (const id of [200, 201, 202]) {
      try { sample(mod.GetCapturePoint(id), id); } catch {}
    }
    try {
      const points = mod.GetAllCapturePoints();
      for (const i of portalIndices(countPortalArray(points))) {
        try { sample(portalValue<mod.CapturePoint>(points, i)); } catch {}
      }
    } catch {}
    const matched = OBJECTIVE_LAYOUTS.map(layout => ({
      layout,
      n: layout.anchors.filter(([id,x,y,z]) => {
        const v = samples.get(id);
        return !conflicted.has(id) && v !== undefined &&
          Math.abs(v[0]-x)<=2 && Math.abs(v[1]-y)<=2 && Math.abs(v[2]-z)<=2;
      }).length
    })).filter(row => row.n > 0);
    if (conflicted.size || matched.length > 1 ||
        (matched.length === 1 && !candidates.includes(matched[0].layout)))
      return {anchors: 0, conflict: true};
    if (family && candidates.length === 1)
      return {layout: candidates[0], anchors: matched[0]?.n ?? 0, conflict: false};
    if (matched.length === 1 && matched[0].n >= (family ? 1 : 2))
      return {layout: matched[0].layout, anchors: matched[0].n, conflict: false};
    return {anchors: 0, conflict: false};
  }
  private clearLayoutCandidate() {
    this.layoutCandidate = undefined;
    this.layoutSamples = this.layoutFirst = this.layoutLast = 0;
  }
  private acceptLayout(layout: ObjectiveLayout, now: number) {
    const previous = this.layoutName;
    const changed = previous !== undefined && previous !== layout.name;
    const recovered = this.active && this.layoutPending;
    this.layoutName = layout.name;
    this.verifiedCount = layout.count;
    this.layoutPending = false;
    this.clearLayoutCandidate();
    if (changed || (recovered && previous === undefined)) {
      // Identical ObjIDs do not prove identical objectives on another layout.
      // Forget their ownership history, but retain setup records so a refresh
      // does not re-run CapturePointSetup and reset an existing point's owner.
      // The next roster scan rebinds each observed handle and excludes old IDs.
      for (const r of this.pointRecords.values()) {
        this.clearOwner(r);
        r.accountedAt = now;
        r.listed = false;
      }
      this.clearRosterCandidate();
      this.pendingPointHoldLosses.clear();
      this.pointHoldLossOverflow = false;
      this.pointHoldRosterComplete = this.pointHoldPressureComplete = false;
      this.rosterReadable = false;
      this.missingBound = 0;
      this.wasPartial = false;
      this.team1 = this.team2 = this.possibleGrowth1 = this.possibleGrowth2 = 0;
      if (changed) roundFault("layout_recovered_" + previous + "_" + layout.name);
    }
    if (changed || recovered) {
      this.pointHoldPressureAt = -1;
      this.restartPressure(now); // No retroactive ticket loss or stale fractional carry.
    }
  }
  private reconcileLayout(now: number) {
    const {layout, anchors, conflict} = this.inspectLayout();
    if (!this.active && this.layoutName === undefined && layout && !conflict) {
      this.acceptLayout(layout, now);
      return;
    }
    if (!conflict && layout?.name === this.layoutName && layout !== undefined) {
      // On an already witnessed contradiction, require a positive anchor
      // before resuming the old identity. Ordinary missing reads are not a switch.
      if (!this.layoutPending || anchors > 0) {
        this.acceptLayout(layout, now);
      } else this.clearLayoutCandidate();
      return;
    }
    if (!layout && !conflict && !this.layoutPending && this.layoutName !== undefined) {
      this.clearLayoutCandidate();
      return; // Missing observations alone cannot disprove a verified layout.
    }
    this.layoutPending = true;
    // A changed established identity must have two matching independent
    // anchors. A new enum alone, one false sample or partial roster is not enough.
    if (!layout || conflict || (this.layoutName !== undefined && anchors < 2)) {
      this.clearLayoutCandidate();
      return;
    }
    if (this.layoutCandidate !== layout.name || now < this.layoutLast) {
      this.layoutCandidate = layout.name;
      this.layoutSamples = 1;
      this.layoutFirst = this.layoutLast = now;
      return;
    }
    // Three independent roster samples separated by normal refresh intervals.
    // Frequent dirty notifications and a paused clock cannot inflate the count.
    if (now - this.layoutLast < TICKET_BLEED_MAX_INTERVAL_SECONDS) return;
    this.layoutLast = now;
    this.layoutSamples++;
    if (this.layoutSamples >= 3 && now - this.layoutFirst >= 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS)
      this.acceptLayout(layout, now);
  }
  restartPressure(now: number) {
    this.pointHoldTeam1Carry = this.pointHoldTeam2Carry = 0;
    this.holdState.lastTicketBleedTime = now;
    for (const r of this.pointRecords.values()) {
      r.accountedAt = now;
    }
  }
  hasUncertainGrowth(): boolean {
    return this.possibleGrowth1 !== 0 || this.possibleGrowth2 !== 0;
  }
  guaranteedDifference() {
    // Charge only the lead that survives the other side's maximum possible growth.
    if (this.layoutPending) return undefined;
    const lead = this.team1 - this.team2;
    const raw = lead > 0
      ? Math.max(0, lead - this.possibleGrowth2)
      : Math.min(0, lead + this.possibleGrowth1);
    if (this.pointHoldPressureComplete) return raw;
    if (
      (!this.pointHoldRosterComplete && !this.missingBound) ||
      !this.rosterReadable ||
      this.pendingPointHoldLosses.size ||
      this.pointHoldLossOverflow
    )
      return undefined;
    let unknown = this.missingBound;
    for (const r of this.pointRecords.values()) {
      if (!r.listed || r.known) continue;
      if (
        r.unknownSince === undefined ||
        this.pointHoldPressureAt - r.unknownSince < 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS
      )
        return undefined;
      unknown++;
    }
    return Math.sign(raw) * Math.max(0, Math.abs(raw) - 2 * unknown);
  }
  clearRosterCandidate() {
    this.rosterCandidate = "";
    this.rosterSamples = 0;
    this.rosterSince = 0;
  }
  readonly pendingPointHoldLosses = new Set<mod.CapturePoint>();
  pointHoldLossOverflow = false;
  active = false;
  pointHoldRosterDirty = true;
  pointHoldRosterComplete = false;
  pointHoldRosterReadTime = -1;
  pointHoldPressureAt = -1;
  pointHoldPressureComplete = false;
  team1 = 0;
  team2 = 0;
  pointHoldTeam1Carry = 0;
  pointHoldTeam2Carry = 0;
  reset(): void {
    this.pointRecords.clear();
    this.clearRosterCandidate();
    this.rosterReadable = false;
    this.reportedLayout = undefined;
    this.layoutName = undefined;
    this.layoutPending = true;
    this.clearLayoutCandidate();
    this.verifiedCount = 0;
    this.missingBound = 0;
    this.wasPartial = false;
    this.pendingPointHoldLosses.clear();
    this.pointHoldLossOverflow = false;
    this.active = false;
    this.pointHoldRosterDirty = true;
    this.pointHoldRosterComplete = false;
    this.pointHoldRosterReadTime = -1;
    this.pointHoldPressureAt = -1;
    this.pointHoldPressureComplete = false;
    this.team1 = 0;
    this.team2 = 0;
    this.pointHoldTeam1Carry = 0;
    this.pointHoldTeam2Carry = 0;
  }
  idOf(point: mod.CapturePoint): number | undefined {
    // Read the current ID even if the engine reused a previous handle.
    try {
      const id = mod.GetObjId(point);
      return Number.isFinite(id) && Number.isInteger(id) ? id : undefined;
    } catch (_error) {
      void _error;
      return undefined;
    }
  }
  advanceClock(record: PointHoldRecord, now: number): void {
    if (!this.active || !this.holdState.gameOngoing || !Number.isFinite(now) || now <= record.accountedAt)
      return;
    if (
      this.layoutPending ||
      (!this.pointHoldRosterComplete && !this.missingBound) ||
      this.pendingPointHoldLosses.size ||
      this.pointHoldLossOverflow
    ) {
      try { contributionAudit.hold(record.auditId ?? -1, 3, now-record.accountedAt); } catch {}
      record.accountedAt = now;
      return;
    }
    try { contributionAudit.hold(record.auditId ?? -1, record.known&&record.listed ? record.ownerId ?? 3 : 3, now-record.accountedAt); } catch {}
    if (record.known && (record.ownerId === TEAM_1_ID || record.ownerId === TEAM_2_ID)) {
      record.heldSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, record.heldSeconds + now - record.accountedAt);
    } else if (!record.known && record.unknownSince !== undefined) {
      // Only accrue time that the other flags also earned. Never replay ticket loss.
      record.missedGrowth = (record.missedGrowth ?? 0) + (now - record.accountedAt);
    }
    record.accountedAt = now;
  }
  refreshRoster(now: number) {
    this.reconcileLayout(now);
    const layoutReport = this.layoutPending ? "unverified_no_objective_bleed" : "verified_" + this.layoutName;
    if (layoutReport !== this.reportedLayout) {
      this.reportedLayout = layoutReport;
      roundFault("layout_" + layoutReport);
    }
    const eligible = (id: number) => OBJECTIVE_IDS.includes(id) &&
      (this.layoutPending || id < 200 + this.verifiedCount);
    if (!this.layoutPending) {
      for (const id of this.pointRecords.keys()) if (!eligible(id)) this.pointRecords.delete(id);
    }
    this.pointHoldRosterReadTime = now;
    this.pointHoldRosterDirty = false;
    this.pointHoldPressureAt = -1;
    this.pointHoldRosterComplete = false;
    this.rosterReadable = false;
    this.missingBound = 0;
    if (this.layoutPending && this.layoutName !== undefined) {
      // Retain the last verified records during conflicting map evidence,
      // rather than silently substituting objects with the same old IDs.
      this.clearRosterCandidate();
      return;
    }
    const found = new Map<number, mod.CapturePoint>();
    try {
      const points = mod.GetAllCapturePoints(),
        count = countPortalArray(points);
      if (!Number.isInteger(count) || count < 1) {
        this.clearRosterCandidate();
        return;
      }
      for (const index of portalIndices(count)) {
        const p = portalValue<mod.CapturePoint>(points, index);
        const id = this.idOf(p);
        if (id === undefined || found.has(id)) {
          this.clearRosterCandidate();
          return;
        }
        if (eligible(id)) found.set(id, p);
      }
    } catch {
      this.clearRosterCandidate();
      roundFault("roster_read");
      return;
    }
    // Cross-check omissions against individually addressable objectives on the eight maps.
    for (const id of new Set([...OBJECTIVE_IDS, ...this.pointRecords.keys()])) {
      if (found.has(id) || !eligible(id)) continue;
      try {
        const p = mod.GetCapturePoint(id);
        if (p != null && mod.IsValid(p) && this.idOf(p) === id) found.set(id, p);
      } catch {
        /* Absent IDs may not have a handle. */
      }
    }
    for (const [id, p] of found) {
      const prior = this.pointRecords.get(id);
      if (prior) {
        prior.point = p;
        prior.listed = true;
        continue;
      }
      try {
        CapturePointSetup(p);
      } catch {
        roundFault("point_setup");
        this.clearRosterCandidate();
        return;
      }
      this.pointRecords.set(id, {
        auditId: id,
        point: p,
        ownerId: undefined,
        known: false,
        listed: true,
        heldSeconds: 0,
        accountedAt: now
      });
    }
    this.rosterReadable = true;
    this.pointHoldRosterComplete = !this.layoutPending && found.size === this.verifiedCount;
    for (const [id, r] of this.pointRecords) {
      r.listed = found.has(id);
      if (!r.listed) {
        r.known = false;
        if (r.unknownSince === undefined) r.unknownSince = now;
        this.pointHoldRosterComplete = false;
      }
    }
    if (this.pointHoldRosterComplete) this.verifiedCount = found.size;
  }
  // Reconcile stale IDs or unidentifiable loss events only after three clean
  // enumerations spanning two normal refresh intervals. Never replay missed bleed.
  reconcileRoster(now: number) {
    if (!this.rosterReadable || this.layoutPending) {
      this.clearRosterCandidate();
      return;
    }
    if (this.pointHoldRosterComplete && !this.pointHoldLossOverflow && !this.pendingPointHoldLosses.size) {
      if (this.wasPartial) {
        this.holdState.lastTicketBleedTime = now;
        this.wasPartial = false;
        roundFault("roster_full");
      }
      this.clearRosterCandidate();
      return;
    }
    const ids: number[] = [];
    for (const [id, r] of this.pointRecords) {
      if (!r.listed) continue;
      // ID stability is independent of a failed ownership read.
      ids.push(id);
    }
    if (!ids.length) {
      this.clearRosterCandidate();
      return;
    }
    const key = ids.sort((a, b) => a - b).join("/");
    if (this.rosterCandidate !== key) {
      this.rosterCandidate = key;
      this.rosterSince = now;
      this.rosterSamples = 1;
      return;
    }
    if (++this.rosterSamples < 3 || now - this.rosterSince < 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS) return;
    if (ids.length < this.verifiedCount) {
      // Count missing objectives against the apparent leader at maximum weight.
      // Keep advancing unaffected clocks across partial scans.
      if (!this.wasPartial) {
        this.wasPartial = true;
        this.pointHoldTeam1Carry = this.pointHoldTeam2Carry = 0;
        this.holdState.lastTicketBleedTime = now;
        roundFault("roster_partial_" + key);
      }
      if (this.pendingPointHoldLosses.size || this.pointHoldLossOverflow) {
        this.restartPressure(now);
        this.pendingPointHoldLosses.clear();
        this.pointHoldLossOverflow = false;
      }
      this.missingBound = this.verifiedCount - ids.length;
      return;
    }
    for (const [id, r] of this.pointRecords) {
      if (!r.listed) {
        this.pointRecords.delete(id);
        continue;
      }
      // An unmatched loss is ambiguous, but changing one ID need not
      // invalidate other continuously observed owners.
      // Preserve accrued time on unrelated flags after an unresolved event.
      r.accountedAt = now;
    }
    this.pointHoldTeam1Carry = this.pointHoldTeam2Carry = 0;
    this.holdState.lastTicketBleedTime = now;
    this.pendingPointHoldLosses.clear();
    this.pointHoldLossOverflow = false;
    this.wasPartial = false;
    this.verifiedCount = ids.length;
    this.pointHoldRosterComplete = true;
    this.clearRosterCandidate();
    roundFault("roster_recovered_" + key);
  }
  clearOwner(record: PointHoldRecord): void {
    record.heldSeconds = 0;
    record.ownerId = undefined;
    record.uncertainSeconds = 0;
    record.missedGrowth = 0;
    record.unknownSince = undefined;
    record.known = false;
    this.pointHoldPressureAt = -1;
  }
  noteLoss(point: mod.CapturePoint): void {
    if (!this.active || !this.holdState.gameOngoing) return;
    const id = this.idOf(point);
    // Ignore a positively identified object outside the official layout.
    if (id !== undefined && (!OBJECTIVE_IDS.includes(id) ||
        (!this.layoutPending && id >= 200 + this.verifiedCount))) return;
    const record = id === undefined ? undefined : this.pointRecords.get(id);
    if (record !== undefined) {
      this.clearOwner(record);
      return;
    }
    if (this.pendingPointHoldLosses.size < 32) this.pendingPointHoldLosses.add(point);
    else this.pointHoldLossOverflow = true;
    this.pointHoldRosterDirty = true;
    this.pointHoldPressureAt = -1;
    for (const current of this.pointRecords.values()) {
      current.known = false;
      current.missedGrowth = 0;
      current.unknownSince = undefined;
    }
  }
  updatePressure(now: number): void {
    if (
      !this.active ||
      !this.holdState.gameOngoing ||
      !Number.isFinite(now) ||
      (this.layoutPending && this.layoutName !== undefined) ||
      this.pointHoldPressureAt === now
    )
      return;
    let team1 = 0;
    let team2 = 0;
    this.possibleGrowth1 = this.possibleGrowth2 = 0;
    let team1Owned = 0;
    let team2Owned = 0;
    let complete =
      this.pointHoldRosterComplete && !this.pointHoldLossOverflow && this.pendingPointHoldLosses.size === 0;
    for (const record of this.pointRecords.values()) {
      this.advanceClock(record, now);
      if (!record.known || !record.listed) {
        complete = false;
        continue;
      }
      const weight = 2 * Math.min(record.heldSeconds / POINT_HOLD_MATURITY_SECONDS, 1);
      const extra = Math.min(2 - weight, 2 * (record.uncertainSeconds ?? 0) / POINT_HOLD_MATURITY_SECONDS);
      if (record.ownerId === TEAM_1_ID) {
        team1 += weight;
        this.possibleGrowth1 += extra;
        team1Owned += 1;
      }
      if (record.ownerId === TEAM_2_ID) {
        team2 += weight;
        this.possibleGrowth2 += extra;
        team2Owned += 1;
      }
    }
    this.team1 = team1;
    this.team2 = team2;
    this.pointHoldPressureComplete = complete;
    this.pointHoldPressureAt = now;
    if (this.holdState.ticketBleedTeam1Owned !== team1Owned) {
      this.holdState.ticketBleedTeam1Owned = team1Owned;
      mod.SetVariable(mod.ObjectVariable(team(1), FlagsTeamVar), team1Owned);
    }
    if (this.holdState.ticketBleedTeam2Owned !== team2Owned) {
      this.holdState.ticketBleedTeam2Owned = team2Owned;
      mod.SetVariable(mod.ObjectVariable(team(2), FlagsTeamVar), team2Owned);
    }
  }
  begin(now: number): void {
    this.active = true;
    this.pointHoldTeam1Carry = 0;
    this.pointHoldTeam2Carry = 0;
    for (const record of this.pointRecords.values()) {
      record.ownerId = undefined;
      record.uncertainSeconds = 0;
      record.missedGrowth = 0;
      record.unknownSince = undefined;
      record.known = false;
      record.heldSeconds = 0;
      record.accountedAt = now;
    }
    this.pointHoldPressureAt = -1;
    this.refreshTicketBleedOwnership(now);
  }
  stop(): void {
    this.active = false;
    this.pointHoldTeam1Carry = 0;
    this.pointHoldTeam2Carry = 0;
  }
  receivingTeam(): number | undefined {
    const difference = this.guaranteedDifference();
    if (difference === undefined) return undefined;
    if (Math.abs(difference) <= POINT_HOLD_PRESSURE_EPSILON) return NEUTRAL_TEAM_ID;
    return difference > 0 ? TEAM_2_ID : TEAM_1_ID;
  }
  bleedTickets(): void {
    if (!this.active || !this.holdState.gameOngoing) return;
    const receivingTeamId = this.receivingTeam();
    if (receivingTeamId === undefined || receivingTeamId === NEUTRAL_TEAM_ID) return;
    const quantity = POINT_HOLD_PRESSURE_FACTOR * Math.abs(this.guaranteedDifference() ?? 0);
    const previousCarry = receivingTeamId === TEAM_1_ID ? this.pointHoldTeam1Carry : this.pointHoldTeam2Carry;
    const accumulated = previousCarry + quantity;
    const whole = Math.floor(accumulated + POINT_HOLD_TICKET_EPSILON);
    const carry = Math.max(0, accumulated - whole);
    if (receivingTeamId === TEAM_1_ID) this.pointHoldTeam1Carry = carry;
    else this.pointHoldTeam2Carry = carry;
    const remaining = receivingTeamId === TEAM_1_ID ? this.holdState.team1Score : this.holdState.team2Score;
    const loss = Math.min(whole, Math.max(0, Math.floor(remaining)));
    if (loss > 0) tickets.add(team(receivingTeamId), -loss);
  }
  // Preserve short gaps, but a long gap can only reduce the opponent's
  // guaranteed lead. It cannot earn points for an unobserved owner.
  private confirmOwner(record: PointHoldRecord, ownerId: number): void {
    const missed = record.missedGrowth ?? 0;
    const changed = record.ownerId !== undefined && record.ownerId !== ownerId;
    if (changed || ownerId === NEUTRAL_TEAM_ID) {
      record.heldSeconds = 0;
      record.uncertainSeconds = 0;
    } else if (record.ownerId === ownerId && missed <= 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS) {
      record.heldSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, record.heldSeconds + missed);
    } else if (missed > 0) {
      record.uncertainSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, (record.uncertainSeconds ?? 0) + missed);
    }
    record.missedGrowth = 0;
    record.unknownSince = undefined;
    record.ownerId = ownerId;
    record.known = true;
  }
  refreshTicketBleedOwnership(now: number): void {
    if (!this.active || !this.holdState.gameOngoing || !Number.isFinite(now)) return;
    for (const record of this.pointRecords.values()) this.advanceClock(record, now);
    const scanned =
      this.pointHoldRosterDirty || now - this.pointHoldRosterReadTime >= TICKET_BLEED_MAX_INTERVAL_SECONDS;
    if (scanned) {
      this.refreshRoster(now);
    }
    if (this.layoutPending && this.layoutName !== undefined) {
      this.holdState.ticketBleedOwnershipDirty = false;
      this.holdState.lastTicketBleedOwnershipReadTime = now;
      this.pointHoldPressureComplete = false;
      return;
    }
    for (const point of this.pendingPointHoldLosses) {
      const id = this.idOf(point);
      const record = id === undefined ? undefined : this.pointRecords.get(id);
      if (record !== undefined) {
        this.clearOwner(record);
        this.pendingPointHoldLosses.delete(point);
      }
    }
    for (const record of this.pointRecords.values()) {
      if (!record.listed) continue;
      let ownerId: number | undefined;
      try {
        const owner = mod.GetCurrentOwnerTeam(record.point);
        if (owner != null) ownerId = teamId(owner);
      } catch (_error) {
        void _error;
      }
      if (ownerId !== TEAM_1_ID && ownerId !== TEAM_2_ID && ownerId !== NEUTRAL_TEAM_ID) {
        if (record.unknownSince === undefined) record.unknownSince = now;
        record.known = false;
      } else {
        this.confirmOwner(record, ownerId);
      }
    }
    if (scanned) this.reconcileRoster(now);
    this.holdState.ticketBleedOwnershipDirty = false;
    this.holdState.lastTicketBleedOwnershipReadTime = now;
    this.pointHoldPressureAt = -1;
    this.updatePressure(now);
  }
  ticketBleedIntervalSeconds(receivingTeamId: number): number {
    const team1Receives = receivingTeamId === TEAM_1_ID;
    const receivingScore = team1Receives ? this.holdState.team1Score : this.holdState.team2Score;
    const opposingScore = team1Receives ? this.holdState.team2Score : this.holdState.team1Score;
    const receivingStart = team1Receives
      ? this.holdState.team1StartingScore
      : this.holdState.team2StartingScore;
    const opposingStart = team1Receives ? this.holdState.team2StartingScore : this.holdState.team1StartingScore;
    const receivingLoss = Math.max(0, Math.min(1, 1 - receivingScore / Math.max(1, receivingStart)));
    const opposingLoss = Math.max(0, Math.min(1, 1 - opposingScore / Math.max(1, opposingStart)));
    const interval =
      TICKET_BLEED_BASE_INTERVAL_SECONDS +
      TICKET_BLEED_RECEIVING_LOSS_WEIGHT * receivingLoss -
      TICKET_BLEED_OPPOSING_LOSS_WEIGHT * opposingLoss;
    return Math.max(TICKET_BLEED_MIN_INTERVAL_SECONDS, Math.min(TICKET_BLEED_MAX_INTERVAL_SECONDS, interval));
  }
  tick(now: number): void {
    if (!this.holdState.gameOngoing || !this.active || !Number.isFinite(now)) return;
    const checkTick = Math.floor(now / TICKET_BLEED_CHECK_INTERVAL_SECONDS);
    if (checkTick === this.holdState.lastTicketBleedTick) return;
    this.holdState.lastTicketBleedTick = checkTick;
    if (
      this.holdState.ticketBleedOwnershipDirty ||
      now - this.holdState.lastTicketBleedOwnershipReadTime >= TICKET_BLEED_MAX_INTERVAL_SECONDS
    ) {
      this.refreshTicketBleedOwnership(now);
    }
    this.updatePressure(now);
    let receivingTeamId = this.receivingTeam();
    if (receivingTeamId === undefined) return;
    if (receivingTeamId === NEUTRAL_TEAM_ID) {
      this.holdState.lastTicketBleedTime = now;
      return;
    }
    if (now - this.holdState.lastTicketBleedTime < this.ticketBleedIntervalSeconds(receivingTeamId)) return;
    if (this.holdState.lastTicketBleedOwnershipReadTime !== now) this.refreshTicketBleedOwnership(now);
    receivingTeamId = this.receivingTeam();
    if (receivingTeamId === undefined) return;
    if (receivingTeamId === NEUTRAL_TEAM_ID) {
      this.holdState.lastTicketBleedTime = now;
      return;
    }
    if (now - this.holdState.lastTicketBleedTime < this.ticketBleedIntervalSeconds(receivingTeamId)) return;
    this.holdState.lastTicketBleedTime = now; // Advance even when floor(carry+q) produces zero integer tickets.
    this.bleedTickets();
    Scoreboard(); // P3 keeps its own music and checks end immediately after this tick.
  }
  holdClock() {
    const owner = this;
    return {
      lastTicketBleedTick: -1,
      lastTicketBleedTime: 0,
      lastTicketBleedOwnershipReadTime: -1,
      ticketBleedTeam1Owned: -1,
      ticketBleedTeam2Owned: -1,
      ticketBleedOwnershipDirty: true,
      get gameOngoing() {
        return owner.active;
      },
      get team1Score() {
        return tickets.scoreForSide(1);
      },
      get team2Score() {
        return tickets.scoreForSide(2);
      },
      get team1StartingScore() {
        return mod.GetVariable(mod.ObjectVariable(team(1), StartingScoreTeamVar)) as number;
      },
      get team2StartingScore() {
        return mod.GetVariable(mod.ObjectVariable(team(2), StartingScoreTeamVar)) as number;
      }
    };
  }
  holdState = this.holdClock();
  prepare() {
    this.reset();
    this.holdState = this.holdClock();
    this.refreshRoster(0);
  }
  start() {
    const sampled = teamTime();
    const now = Number.isFinite(sampled) ? sampled : 0;
    this.begin(now);
    this.holdState.lastTicketBleedTime = now;
  }
  ownershipChanged(point: mod.CapturePoint, captured: boolean) {
    this.noteLoss(point);
    if (captured) this.pointHoldRosterDirty = true;
    this.holdState.ticketBleedOwnershipDirty = true;
  }
}
const pressure = new ObjectivePressure();
function OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo: any): boolean {
  if (!playerScores.validPair(eventInfo)) return false;
  const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer));
  return newState;
}

function OnPlayerEarnedKill_Earn_Kill(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo);
  if (!newState) {
    return;
  }
  playerScores.awardKill(eventInfo);
}
function OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo: any): boolean {
  if (!playerScores.validPair(eventInfo)) return false;
  const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer));
  return newState;
}

function OnPlayerEarnedKillAssist_Kill_assist(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo);
  if (!newState) {
    return;
  }
  playerScores.awardAssist(eventInfo);
}

function OnRevived_Revive_Counter(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  playerScores.awardRevive(eventInfo);
}
async function OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo: any) {
  const life = playerScores.life(eventInfo.eventPlayer);
  const death = life?.death;
  const current = () =>
    !!life &&
    !!death &&
    life.death === death &&
    !life.held &&
    playerScores.life(eventInfo.eventPlayer) === life;
  await mod.Wait(0.1);
  if (!current()) return;
  if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar))) {
    DisableOutOfBounds(eventInfo);
  }
}
async function OnPlayerDied_CustomAI_Score_Tracking(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}
async function OnPlayerDeployed_Add_Equipment_Action(eventInfo: any) {
  const epoch = initialEpoch,
    deployed = playerScores.life(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventInfo.eventPlayer);
  if (mod.GreaterThan(mod.GetVariable(ColourFilterGlobalVar), 0)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.WhiteBalance, true);
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, true);
  }
  if (mod.GetVariable(EnableFogGlobalVar)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.Fog, true);
  }
  if (mod.GetVariable(GivePlayersNVGGlobalVar)) {
    mod.AddEquipment(eventInfo.eventPlayer, mod.Gadgets.Mask_NVG);
  } else if (mod.GetVariable(GivePlayersGasMaskGlobalVar)) {
    mod.AddEquipment(eventInfo.eventPlayer, mod.Gadgets.Mask_Gas);
  } else {
  }
  if (mod.GetVariable(NightModeGlobalVar)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.Night, true);
    if (
      mod.And(
        mod.GetVariable(CustomNVGGlobalVar),
        mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar)))
      )
    ) {
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, true);
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ToneMap, true);
    } else if (
      mod.And(
        mod.GetVariable(CustomNVGGlobalVar),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))
      )
    ) {
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, false);
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ToneMap, false);
    } else {
    }
  }
  await mod.Wait(0.5);
  const current = () =>
    epoch === initialEpoch && !roundFinishing && deployed !== undefined &&
    playerScores.life(eventInfo.eventPlayer) === deployed && !deployed.death && !deployed.held;
  if (!current()) return;
  const apply = () => {
    if (!current()) return;
    if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
      mod.SetSoldierEffect(eventInfo.eventPlayer, mod.SoldierEffects.ShadowSilhouette, true);
      mod.SetSoldierEffect(eventInfo.eventPlayer, mod.SoldierEffects.NecromorphEffects, true);
      mod.RemoveEquipment(eventInfo.eventPlayer, mod.InventorySlots.PrimaryWeapon);
      mod.RemoveEquipment(eventInfo.eventPlayer, mod.InventorySlots.SecondaryWeapon);
      mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer, 1.5);
      mod.SetPlayerMaxHealth(eventInfo.eventPlayer, 250);
      mod.ForceSwitchInventory(eventInfo.eventPlayer, mod.InventorySlots.MeleeWeapon);
    } else {
      mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer, 1);
      mod.SetPlayerMaxHealth(eventInfo.eventPlayer, 100);
    }
  };
  if (!deferBoundaryLifecycle(apply)) apply();
}
async function OnPlayerDeployed_Add_Equipment(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDeployed_Add_Equipment_Action(eventInfo);
}
function WeaponPackage() {
  mod.SetVariable(NightWeaponPackageGlobalVar, mod.CreateNewWeaponPackage());
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Bottom_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Left_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Right_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
}
async function OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo: any) {
  const registration = eventInfo.joinRegistration as {id: number; owner: RosterOwner | undefined; epoch: number} | undefined;
  const sameRegistration = () => registration !== undefined && registration.owner !== undefined &&
    registration.epoch === initialEpoch && rosterOwners.get(registration.id) === registration.owner;
  if (!sameRegistration()) return;
  const activeRegistration = () => sameRegistration() && !roundFinishing;
  const current = () => activeRegistration() && mod.IsPlayerValid(eventInfo.eventPlayer) && activeRegistration();
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar), -1);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
  await mod.Wait(1);
  if (current()) {
    const customAIState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
    if (customAIState !== undefined && customAIState !== null && mod.IsType(customAIState, mod.Types.Number)) {
      if (!activeRegistration()) return;
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), false);
      if (!activeRegistration()) return;
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    } else {
      if (!activeRegistration()) return;
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    }
    if (!activeRegistration()) return;
    if (
      mixObserve(
        eventInfo.eventPlayer,
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      ) === false
    ) {
      if (!activeRegistration()) return;
      mod.SendErrorReport(mod.Message("Player Joined {}", eventInfo.eventPlayer));
      if (!activeRegistration()) return;
      ensureOobUi(eventInfo.eventPlayer);
      if (!activeRegistration()) return;
      await mod.Wait(5);
      if (current() && mod.GetVariable(GameOngoingGlobalVar)) {
        if (!activeRegistration()) return;
        await mod.Wait(0.1);
        if (!current()) return;
        if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
          if (!activeRegistration()) return;
          mod.SetAllObjectivesUIEnabled(true);
        }
        if (!activeRegistration()) return;
        await FX_Reset(eventInfo, activeRegistration);
      }
    }
  }
}
async function OnPlayerJoinGame_Sets_Scoreboard(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}

function OnCapturePointCaptured_On_Capture_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(GameOngoingGlobalVar);
  return newState;
}
const captureWork = new Map<number, object>();
async function OnCapturePointCaptured_On_Capture_Action(eventInfo: any) {
  const caEpoch=initialEpoch;
  pressure.ownershipChanged(eventInfo.eventCapturePoint, true);
  playerScores.scoreObjective(eventInfo.eventCapturePoint, true, caEpoch);
  const point = eventInfo.eventCapturePoint,
    epoch = initialEpoch;
  const id = mod.GetObjId(point),
    token = {};
  captureWork.set(id, token);
  try {
    const owner = mod.GetCurrentOwnerTeam(point);
    const current = () =>
      epoch === initialEpoch &&
      !roundFinishing &&
      captureWork.get(id) === token &&
      mod.IsValid(point) &&
      mod.Equals(owner, mod.GetCurrentOwnerTeam(point));
    await mod.Wait(0.2);
    if (!current()) return;
    roundStep("capture_score", Scoreboard);
    const players = mod.GetPlayersOnPoint(point);
    const listeners: { player: mod.Player; life?: ScoreLife }[] = [];
    for (const index of portalIndices(mod.CountOf(players))) {
      try {
        const player = portalValue<mod.Player>(players, index);
        if (mod.IsPlayerValid(player) && mod.Equals(mod.GetTeam(player), owner))
          listeners.push({ player, life: playerScores.life(player) });
      } catch {
        roundFault("capture_roster");
      }
    }
    for (const { player, life } of listeners) {
      if (!current()) return;
      try {
        const captureCurrent = () =>
          current() &&
          mod.IsPlayerValid(player) &&
          playerScores.life(player) === life &&
          mod.Equals(mod.GetTeam(player), owner);
        if (!captureCurrent()) continue;
        roundStep("capture_sound", () => mod.PlaySound(mod.GetVariable(CapturedSoundGlobalVar), 0.6, player));
      } catch {
        roundFault("capture_player");
      }
    }
    if (!current()) return;
    ObjectiveVehicleSpawn(eventInfo);
    const captureFlag = getCaptureVoiceFlag(eventInfo.eventCapturePoint);
    if (mod.GetVariable(EnableVOGlobalVar) && captureFlag !== undefined && captureFlag !== null) {
      mod.PlayVO(
        mod.GetVariable(VO1GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveCaptured,
        captureFlag,
        mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint)
      );
      mod.PlayVO(
        mod.GetVariable(VO2GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveCapturedEnemy,
        captureFlag,
        mod.GetVariable(
          mod.ObjectVariable(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint), OtherTeamTeamVar)
        )
      );
    }
  } finally {
    if (captureWork.get(id) === token) captureWork.delete(id);
  }
}
async function OnCapturePointCaptured_On_Capture(conditionState: any, eventInfo: any) {
  let newState = OnCapturePointCaptured_On_Capture_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnCapturePointCaptured_On_Capture_Action(eventInfo);
}
function OnCapturePointLost_Neutralised_Capturepoint_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(GameOngoingGlobalVar);
  return newState;
}
async function OnCapturePointLost_Neutralised_Capturepoint_Action(eventInfo: any) {
  const caEpoch=initialEpoch;
  pressure.ownershipChanged(eventInfo.eventCapturePoint, false);
  const epoch = initialEpoch;
  roundStep("loss_generation", () => captureWork.delete(mod.GetObjId(eventInfo.eventCapturePoint)));
  playerScores.scoreObjective(eventInfo.eventCapturePoint, false, caEpoch);
  await mod.Wait(0.2);
  if (epoch !== initialEpoch || roundFinishing) return;
  Scoreboard();
  const captureFlag = getCaptureVoiceFlag(eventInfo.eventCapturePoint);
  if (captureFlag !== undefined && captureFlag !== null) {
    if (mod.NotEqualTo(mod.GetPreviousOwnerTeam(eventInfo.eventCapturePoint), mod.GetTeam(0))) {
      mod.PlayVO(
        mod.GetVariable(VO3GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveNeutralised,
        captureFlag,
        mod.GetOwnerProgressTeam(eventInfo.eventCapturePoint)
      );
      mod.PlayVO(
        mod.GetVariable(VO4GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveLost,
        captureFlag,
        mod.GetPreviousOwnerTeam(eventInfo.eventCapturePoint)
      );
    } else {
      mod.PlayVO(
        mod.GetVariable(VO3GlobalVar),
        mod.VoiceOverEvents2D.ObjectiveCapturing,
        captureFlag,
        mod.GetOwnerProgressTeam(eventInfo.eventCapturePoint)
      );
    }
  }
  ObjectiveVehicleSpawn(eventInfo);
}
async function OnCapturePointLost_Neutralised_Capturepoint(conditionState: any, eventInfo: any) {
  let newState = OnCapturePointLost_Neutralised_Capturepoint_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnCapturePointLost_Neutralised_Capturepoint_Action(eventInfo);
}
function CapturePointSetup(Objective: any) {
  mod.SetCapturePointCapturingTime(Objective, mod.GetVariable(FlagCaptureTimeGlobalVar));
  mod.SetCapturePointNeutralizationTime(Objective, mod.GetVariable(FlagNeutralTimeGlobalVar));
  mod.EnableGameModeObjective(Objective, true);
  mod.SetMaxCaptureMultiplier(Objective, 3);
  if (mod.GetVariable(ConquestAssaultGlobalVar)) {
    mod.SetCapturePointOwner(Objective, mod.GetTeam(2));
  }
}
function ObjectiveVehicleSpawn(eventInfo: any) {
  mod.SetVariable(
    VehicleSpawnersGlobalVar,
    mod.Add(mod.Multiply(mod.Subtract(mod.GetObjId(eventInfo.eventCapturePoint), 200), 10), 600)
  );
  if (mod.Equals(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint), mod.GetTeam(1))) {
    for (
      let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar);
      iteratorVar < mod.Add(mod.GetVariable(VehicleSpawnersGlobalVar), 5);
      iteratorVar += 1
    ) {
      mod.SetVariable(iteratorGlobalVar, iteratorVar);
      setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar), true);
      setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar), 5), false);
    }
  } else if (mod.Equals(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint), mod.GetTeam(2))) {
    for (
      let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar);
      iteratorVar < mod.Add(mod.GetVariable(VehicleSpawnersGlobalVar), 5);
      iteratorVar += 1
    ) {
      mod.SetVariable(iteratorGlobalVar, iteratorVar);
      setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar), false);
      setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar), 5), true);
    }
  } else {
    for (
      let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar);
      iteratorVar < mod.Add(mod.GetVariable(VehicleSpawnersGlobalVar), 5);
      iteratorVar += 1
    ) {
      mod.SetVariable(iteratorGlobalVar, iteratorVar);
      setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar), false);
      setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar), 5), false);
    }
  }
}
function setVehicleSpawnerAutoSpawnIfValid(spawnerId: number, enabled: boolean) {
  const spawner = mod.GetVehicleSpawner(spawnerId);
  if (mod.IsValid(spawner)) mod.SetVehicleSpawnerAutoSpawn(spawner, enabled);
}
let endingStage: "none" | "freezing" | "effects" | "calling" | "exception" | "returned" | "observed" | "unverified" = "none";
type FinalResult = { epoch: number; left: number; right: number; winnerId: 0 | 1 | 2; attempts: number; busy: boolean; polls: number };
let finalResult: FinalResult | undefined;
const FINAL_SYNC_ATTEMPTS = 20;
const FINAL_SYNC_MAX_POLLS = 1200;
function finalResultLog(s: FinalResult, status: string, readback?: ReturnType<TeamTickets["confirmFinalScores"]>) {
  try {
    console.log("[P3FINAL] " + JSON.stringify({ epoch: s.epoch, status, scores: [s.left, s.right], candidateWinnerId: s.winnerId,
      winnerId: status === "verified_dispatch_intent" ? s.winnerId : null,
      attempts: s.attempts, internal: readback?.local, sdk: readback?.sdk }));
  } catch {}
}
// K8-37: bounded observation of the native result boundary; no game-state writes.
function resultScreenAudit(phase: string, freshBoundary = false, includeRoster = false) {
  try {
    const safe = <T>(f: () => T): T | null => { try { return f() ?? null; } catch { return null; } };
    const number = (f: () => number) => { const v = safe(f); return typeof v === "number" && Number.isFinite(v) ? v : null; };
    const snap = finalResult?.epoch === initialEpoch ? finalResult : undefined;
    const row = { phase, epoch: initialEpoch, stage: endingStage, freshBoundary,
      elapsed: number(() => mod.GetMatchTimeElapsed()), remaining: number(() => mod.GetMatchTimeRemaining()),
      frozen: snap ? [snap.left, snap.right] : null, intendedWinner: snap?.winnerId ?? null,
      teams: [] as object[], roster: null as object | null };
    if (!freshBoundary) {
      for (const side of [1, 2]) {
        const t = safe(() => mod.GetTeam(side));
        row.teams.push({ side, teamId: t == null ? null : number(() => mod.GetObjId(t)),
          local: number(() => tickets.scoreForSide(side)),
          mirror: t == null ? null : number(() => mod.GetVariable(mod.ObjectVariable(t, TeamScoreTeamVar))),
          sdk: t == null ? null : number(() => mod.GetGameModeScore(t)),
          NATO: t == null ? null : safe(() => mod.IsFaction(t, mod.Factions.NATO)),
          PAX: t == null ? null : safe(() => mod.IsFaction(t, mod.Factions.PaxArmata)),
          scoreboardFaction: t == null ? null : safe(() => mod.GetVariable(mod.ObjectVariable(t, FactionTeamVar))) });
      }
      if (includeRoster) {
        const list = safe(() => mod.GetAllPlayers());
        const count = list == null ? null : number(() => mod.CountOf(list));
        const players: object[] = [];
        if (list != null && count != null && Number.isInteger(count) && count >= 0 && count <= 128) {
          const seen = new Set<number>();
          for (let i = 0; i < count; i++) {
            const player = safe(() => mod.ValueInArray(list, i) as mod.Player);
            if (player == null || safe(() => mod.IsPlayerValid(player)) !== true) { players.push({ missing: true }); continue; }
            const id = number(() => mod.GetObjId(player));
            const side = number(() => mod.GetObjId(mod.GetTeam(player)));
            const ai = safe(() => mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier));
            const duplicate = id !== null && seen.has(id);
            if (id !== null) seen.add(id);
            players.push({ id, side: side === 1 || side === 2 ? side : null, ai: typeof ai === "boolean" ? ai : null, duplicate });
          }
        }
        row.roster = { count, sampled: players.length, players };
      }
    }
    console.log("[P3RESULTVIEW] " + JSON.stringify(row));
  } catch {} // Observations cannot change dispatch, winner, or lifecycle.
}
let endReadFailures = 0;
function noteEndRead() {
  if (++endReadFailures === 1 || endReadFailures === 30) roundFault("end_before_call_" + initialEpoch);
}
function OngoingGlobal_End_Game_Condition(): boolean {
  if (roundFinishing || !mod.GetVariable(GameOngoingGlobalVar)) return false;
  const remaining = boundaryRemaining();
  // R1 needs the same paired clock evidence as all subsequent rounds.
  // Exhausted authoritative tickets remain independent of the clocks.
  return corroboratesCurrentEnd(remaining);
}
function closeRound(boundaryAlreadyFresh = false, deferEndExport = false) {
  if (!boundaryAlreadyFresh) {
    const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
    rememberRoundElapsed(now); // a failed/transient zero read cannot erase the live watermark
    // Keep the last coherent old countdown when close-time reads fail or already
    // resemble a reset. Never overwrite usable evidence with an unknown value.
    if (remaining !== undefined) {
      if ((old === undefined || now >= old - RESET_MIN_DROP) && coherentRoundClocks(now, remaining)) {
        opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
      } else if (old === undefined && opening.closedRemaining === undefined &&
          (!Number.isFinite(now) || now < 0) && remaining > 1) {
        // If no paired sample ever existed, a standalone mid-round countdown
        // is the only old evidence. Zero/full values cannot serve as this fallback.
        try {
          const limit = mod.GetVariable(TimeLimitGlobalVar);
          if (Number.isFinite(limit) && remaining < limit - 1) opening.closedRemaining = remaining;
        } catch {}
      }
    }
    clearResetWitness();
  }
  opening.liveStartSeen = false;
  opening.deferredLifecycle.length = 0;
  try { contributionAudit.end(opening.closedAt,tickets.b20N,boundaryAlreadyFresh); } catch {}
  resetRoster();
  opening.phase = "closed";
  initialStarted = false;
  roundFinishing = true;
  ++initialEpoch;
  captureWork.clear();
  roundStep("opening_end", () => openingHudEnd());
  if (!boundaryAlreadyFresh) roundStep("export", () => mixFinish(!deferEndExport));
  roundStep("squad_end", () => squadScores.reset());
  readyAttackClosed = true;
  roundStep("classes_end", mixReset);
  pressure.stop();
  playerScores.resetLives();
  resetTeamMoves(boundaryAlreadyFresh);
  openingJoins.clear();
  initialDispatched = false;
  roundStep("ongoing_off", () => mod.SetVariable(GameOngoingGlobalVar, false));
  roundStep("gauges_end", retireRoundGauges);
  for (const id of oobUi.keys()) roundStep("oob_end", () => dropOobUi(id));
}
async function OngoingGlobal_End_Game_Action() {
  if (roundFinishing || endingStage !== "none") return;
  endingStage = "freezing";
  let left: number, right: number;
  try {
    tickets.settlePendingDeaths();
    left = tickets.scoreForSide(1);
    right = tickets.scoreForSide(2);
  } catch {
    endingStage = "none";
    noteEndRead();
    return;
  }
  endingStage = "effects";
  closeRound(false, true);
  const epoch = initialEpoch;
  finalResult = { epoch, left, right, winnerId: left > right ? 1 : right > left ? 2 : 0, attempts: 0, busy: false, polls: 0 };
  const current = () => initialEpoch === epoch && endingStage === "effects";
  try {
    roundStep("pause", () => mod.PauseGameModeTime(true));
    roundStep("score_end_factions", refreshScoreboardFactions);
    roundStep("score_end", Scoreboard);
    if (!shouldHoldEndPresentation()) roundStep("result_basis", () => tickets.alignResultBasis(left, right));
    // Retain the existing short boundary grace and deferred-start guard.
    await mod.Wait(1);
    if (!current() || shouldHoldEndPresentation()) return;
    roundStep("music_end", () => mod.PlayMusic(mod.MusicEvents.Core_EndOfRound_Loop));
    roundStep("ticker_end", () => mod.SetHUDTicker(mod.GameModeTicker.None));
    // BF6 renders the result after EndGameMode; do not create a second result HUD.
  } catch {
    roundFault("presentation_end");
  } finally {
    if (!current()) return;
    if (shouldHoldEndPresentation()) {
      // Let a global poll adjudicate the reset before issuing an old EndGameMode.
      opening.dispatchReady = { epoch };
      return;
    }
    await requestEngineEnd(epoch);
  }
}
function abandonFinalResult(snapshot: FinalResult, readback?: ReturnType<TeamTickets["confirmFinalScores"]>) {
  if (snapshot !== finalResult || snapshot.epoch !== initialEpoch || endingStage !== "effects" ||
      shouldHoldEndPresentation()) return;
  endingStage = "unverified";
  finalResultLog(snapshot, "unverified_no_dispatch", readback);
  // No SDK operation can safely designate an unknown winner.
  roundStep("end_unverified_unpause", () => mod.PauseGameModeTime(false));
  roundStep("send_end", () => mixSend(8));
}
function watchFinalProgress() {
  const snapshot = finalResult;
  if (!snapshot || snapshot.epoch !== initialEpoch || endingStage !== "effects") return;
  // A Wait promise that never resumes must not strand a paused local round.
  // This is a bounded global-poll fallback, not a new elapsed-clock witness.
  if (++snapshot.polls >= FINAL_SYNC_MAX_POLLS) abandonFinalResult(snapshot);
}
async function requestEngineEnd(epoch: number) {
  const snapshot = finalResult;
  const current = () => snapshot !== undefined && snapshot === finalResult &&
    snapshot.epoch === epoch && epoch === initialEpoch && endingStage === "effects";
  if (!snapshot || !current() || snapshot.busy) return;
  snapshot.busy = true;
  opening.dispatchReady = undefined;
  let winner: mod.Team | undefined;
  let readback: ReturnType<TeamTickets["confirmFinalScores"]> | undefined;
  try {
    while (snapshot.attempts < FINAL_SYNC_ATTEMPTS && current()) {
      if (shouldHoldEndPresentation()) {
        opening.dispatchReady = { epoch };
        return;
      }
      ++snapshot.attempts;
      readback = tickets.confirmFinalScores(snapshot.left, snapshot.right);
      if (readback.ok) {
        try {
          const candidate = mod.GetTeam(snapshot.winnerId);
          if (candidate != null && teamId(candidate) === snapshot.winnerId) {
            winner = candidate;
            break;
          }
        } catch { /* A failed lookup is not permission to invent a winner. */ }
      }
      if (snapshot.attempts < FINAL_SYNC_ATTEMPTS) await mod.Wait(0.25);
    }
  } catch {
    roundFault("final_sync_wait_failed_" + epoch);
  } finally {
    snapshot.busy = false;
  }
  if (!current()) return;
  if (shouldHoldEndPresentation()) {
    opening.dispatchReady = { epoch };
    return;
  }
  if (winner === undefined || !readback?.ok) {
    abandonFinalResult(snapshot, readback);
    return;
  }
  if (snapshot.winnerId !== 0)
    roundStep("winning", () => mod.SetMusicParam(mod.MusicParams.Core_IsWinning, 1, winner!));
  finalResultLog(snapshot, "verified_dispatch_intent", readback);
  roundStep("send_end", () => mixSend(8));
  // EndGameMode returns void. A synchronous throw cannot prove rejection.
  endingStage = "calling";
  try {
    resultScreenAudit("before_call", false, true);
    mod.EndGameMode(winner);
  } catch {
    if (epoch === initialEpoch && endingStage === "calling") {
      endingStage = "exception";
      roundFault("end_exception_unconfirmed_" + epoch);
    }
    return;
  }
  if (epoch === initialEpoch) resultScreenAudit("call_return");
  if (epoch !== initialEpoch || endingStage !== "calling") return;
  endingStage = "returned";
  roundFault("end_return_unconfirmed_" + epoch);
  try {
    await mod.Wait(1.6);
    if (epoch === initialEpoch && roundFinishing && endingStage === "returned" && !shouldHoldEndPresentation())
      mod.SetCameraTypeForAll(mod.Cameras.Fixed, 950);
  } catch {
    roundFault("camera");
  }
}
async function OngoingGlobal_End_Game(conditionState: any) {
  let newState = OngoingGlobal_End_Game_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  await OngoingGlobal_End_Game_Action();
}
function OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo: any): boolean {
  const newState = mod.And(
    mod.NotEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1500),
    mod.Or(
      mod.Or(
        mod.And(
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1100),
            mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1200)
          ),
          mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(2))
        ),
        mod.And(
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1200),
            mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1300)
          ),
          mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(1))
        )
      ),
      mod.And(
        mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1300),
        mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1400)
      )
    )
  );
  return newState;
}
async function OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo: any) {
  if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar)))) {
    await OutOfBounds(eventInfo);
  }
}
async function OnPlayerEnterAreaTrigger_EnterArea(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo);
}
function OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo: any) {
  const p = eventInfo.eventPlayer;
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(eventInfo.eventAreaTrigger);
  if (id === 1500) {
    mod.SetVariable(mod.ObjectVariable(p, InvisibleWallTriggeredPlayerVar), false);
    return;
  }
  if (
    (id >= 1300 && id < 1400) ||
    (id >= 1100 && id < 1200 && mod.Equals(mod.GetTeam(p), mod.GetTeam(2))) ||
    (id >= 1200 && id < 1300 && mod.Equals(mod.GetTeam(p), mod.GetTeam(1))) ||
    !isRuntimeSoldierAvailable(p)
  ) {
    DisableOutOfBounds(eventInfo);
    return;
  }
  if (!mod.GetVariable(mod.ObjectVariable(p, OutOfBoundsPlayerVar))) return;
  let alive: boolean;
  try {
    alive = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive);
  } catch {
    roundFault("exit_alive_unavailable");
    return;
  }
  if (!alive) DisableOutOfBounds(eventInfo);
}
function OnPlayerExitAreaTrigger_Exit_Area(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}
function OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo: any): boolean {
  const newState = mod.Equals(mod.GetObjId(eventInfo.eventAreaTrigger), 1500);
  return newState;
}
async function OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), true);
  const p = eventInfo.eventPlayer;
  const position = mod.GetObjectPosition(p),
    v = mod.GetSoldierState(p, mod.SoldierStateVector.GetLinearVelocity);
  const x = mod.XComponentOf(v),
    z = mod.ZComponentOf(v),
    length = Math.sqrt(x * x + z * z);
  if (!Number.isFinite(length) || length < 0.0001) return;
  const rot = mod.GetObjectRotation(p),
    rx = mod.XComponentOf(rot),
    ry = mod.YComponentOf(rot);
  const angle = mod.RoundToInteger(rx) === 0 ? rx + ry : rx - ry;
  if (mod.GetSoldierState(p, mod.SoldierStateBool.IsVaulting)) {
    const epoch = initialEpoch,
      life = playerScores.life(p);
    await mod.Wait(0.35);
    if (
      epoch !== initialEpoch ||
      roundFinishing ||
      !life ||
      playerScores.life(p) !== life ||
      life.death ||
      life.held
    )
      return;
  }
  if (!mod.IsPlayerValid(p) || !mod.GetVariable(mod.ObjectVariable(p, InvisibleWallTriggeredPlayerVar))) return;
  const distance = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle) ? -5 : -0.6;
  const dest = mod.Add(position, mod.CreateVector((distance * x) / length, 0, (distance * z) / length));
  if ([angle, mod.XComponentOf(dest), mod.YComponentOf(dest), mod.ZComponentOf(dest)].every(Number.isFinite))
    mod.Teleport(p, dest, angle);
}
async function OnPlayerEnterAreaTrigger_Area_Trigger(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo);
}
function RepelLogic(Time: number, eventInfo: any) {
  if (mod.Equals(mod.RoundToInteger(mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))), 0)) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar),
      mod.Add(
        mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
        mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))
      )
    );
  } else {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar),
      mod.Subtract(
        mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
        mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))
      )
    );
  }
  if (
    mod.GreaterThan(
      mod.YComponentOf(
        mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50)))
      ),
      mod.YComponentOf(mod.GetObjectPosition(eventInfo.eventPlayer))
    )
  ) {
  } else {
  }
  mod.Teleport(
    eventInfo.eventPlayer,
    mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50))),
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar))
  );
}

async function waitUntil(timeoutSeconds: number, predicate: () => boolean): Promise<void> {
  const pollSeconds = 0.05;
  let elapsed = 0;
  while (elapsed < timeoutSeconds) {
    if (predicate()) return;
    const step = Math.min(pollSeconds, timeoutSeconds - elapsed);
    await mod.Wait(step);
    elapsed += step;
  }
}
async function OutOfBounds(eventInfo: any) {
  const p = eventInfo.eventPlayer,
    life = playerScores.life(p);
  if (
    !life ||
    life.death ||
    life.held ||
    life.oob ||
    mod.GetVariable(mod.ObjectVariable(p, IgnoreOOBPlayerVar)) ||
    mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true
  )
    return;
  const key = mod.ObjectVariable(p, OutOfBoundsPlayerVar);
  const token = (life.oob = {});
  const current = () =>
    life.oob === token &&
    !life.death &&
    !life.held &&
    playerScores.life(p) === life &&
    mod.GetVariable(key) === true;
  try {
    mod.SetVariable(key, true);
    mod.SkipManDown(p, true);
    const human = initialHuman(p) === true;
    if (human) ensureOobUi(p);
    for (let remaining = 10; remaining > 0; --remaining) {
      if (!current()) return;
      mod.SetVariable(mod.ObjectVariable(p, CaptureTickPlayerVar), remaining);
      if (human) {
        roundStep("oob_ui", () => {
          if (!hasOobUi(p)) return;
          if (remaining === 10) PlayerOOBToggleIUI(true, eventInfo);
          mod.SetUITextLabel(
            mod.GetVariable(mod.ObjectVariable(p, OOBCounterPlayerVar)),
            mod.Message("{}", remaining)
          );
        });
        roundStep("oob_sound", () => mod.PlaySound(mod.GetVariable(OOBSoundGlobalVar), 0.7, p));
      }
      await waitUntil(1, () => !current());
    }
    if (current() && mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === true) mod.DealDamage(p, 10000, p);
  } finally {
    if (life.oob === token && playerScores.life(p) === life) DisableOutOfBounds(eventInfo);
  }
}
function DisableOutOfBounds(eventInfo: any) {
  const p = eventInfo.eventPlayer,
    life = playerScores.life(p);
  if (life) life.oob = undefined;
  const key = mod.ObjectVariable(p, OutOfBoundsPlayerVar);
  if (!mod.GetVariable(key)) return;
  mod.SetVariable(key, false);
  mod.SetVariable(mod.ObjectVariable(p, CaptureTickPlayerVar), -1);
  roundStep("oob_hide", () => {
    if (hasOobUi(p)) PlayerOOBToggleIUI(false, eventInfo);
  });
  mod.SkipManDown(p, false);
}
async function OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo: any) {
  const life = playerScores.life(eventInfo.eventPlayer);
  if (!life) return;
  const id = mod.GetObjId(eventInfo.eventPlayer),
    epoch = initialEpoch;
  const current = () =>
    epoch === initialEpoch && playerScores.life(eventInfo.eventPlayer) === life && !life.held && !life.death;
  await mod.Wait(0.1);
  if (current()) {
    if (
      mod.Or(
        mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar)),
        mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar))
      )
    ) {
      await mod.Wait(0.6);
      if (!current()) return;
      const release = async () => {
        if (!current()) return;
        mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), true);
        mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
        life.spawnOOB = true;
        try {
          mod.UndeployPlayer(eventInfo.eventPlayer);
        } catch {
          if (current()) {
            life.spawnOOB = false;
            roundStep("oob_rollback", () =>
              mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false)
            );
          }
          roundFault("spawn_oob_undeploy");
          return;
        }
        miniNote(eventInfo.eventPlayer, "s101");
        await mod.Wait(2);
        if (epoch !== initialEpoch) return;
        const clear = () => {
          if (epoch !== initialEpoch) return;
          life.spawnOOB = false;
          if (
            !mod.IsPlayerValid(eventInfo.eventPlayer) ||
            (playerScores.hasLife(id) && playerScores.lifeById(id) !== life)
          )
            return;
          mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
        };
        if (!deferBoundaryLifecycle(clear)) clear();
      };
      if (!deferBoundaryLifecycle(() => {
        void release().catch(() => roundFault("oob_deploy_replay"));
      })) await release();
    }
  }
}
async function OnPlayerDeployed_Undeploy_Is_OOB(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo);
}
function OngoingGlobal_VO_Low_Time_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(mod.GetVariable(EnableVOGlobalVar), mod.LessThanEqualTo(mod.GetMatchTimeRemaining(), 300))
  );
  return newState;
}
function OngoingGlobal_VO_Low_Time_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.TimeLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.TimeLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
}
function OngoingGlobal_VO_Low_Time(conditionState: any) {
  let newState = OngoingGlobal_VO_Low_Time_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Low_Time_Action();
}
function OngoingGlobal_VO_Winning_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.GreaterThan(
        tickets.scoreForSide(1),
        tickets.scoreForSide(2)
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Winning_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidWinning,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidLosing,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
}
function OngoingGlobal_VO_Winning(conditionState: any) {
  let newState = OngoingGlobal_VO_Winning_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Winning_Action();
}
function OngoingGlobal_VO_Winning1_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.GreaterThan(
        tickets.scoreForSide(2),
        tickets.scoreForSide(1)
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Winning1_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidWinning,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.ProgressMidLosing,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
}
function OngoingGlobal_VO_Winning1(conditionState: any) {
  let newState = OngoingGlobal_VO_Winning1_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Winning1_Action();
}
function OngoingGlobal_VO_Low_Tickets_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.LessThanEqualTo(
        tickets.scoreForSide(1),
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Low_Tickets_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountFriendlyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountEnemyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
}
function OngoingGlobal_VO_Low_Tickets(conditionState: any) {
  let newState = OngoingGlobal_VO_Low_Tickets_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Low_Tickets_Action();
}
function OngoingGlobal_VO_Low_Tickets1_Condition(): boolean {
  const newState = mod.And(
    mod.GetVariable(GameOngoingGlobalVar),
    mod.And(
      mod.GetVariable(EnableVOGlobalVar),
      mod.LessThanEqualTo(
        tickets.scoreForSide(2),
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  );
  return newState;
}
function OngoingGlobal_VO_Low_Tickets1_Action() {
  mod.PlayVO(
    mod.GetVariable(VO5GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountFriendlyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(2)
  );
  mod.PlayVO(
    mod.GetVariable(VO6GlobalVar),
    mod.VoiceOverEvents2D.PlayerCountEnemyLow,
    mod.VoiceOverFlags.Alpha,
    mod.GetTeam(1)
  );
}
function OngoingGlobal_VO_Low_Tickets1(conditionState: any) {
  let newState = OngoingGlobal_VO_Low_Tickets1_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  OngoingGlobal_VO_Low_Tickets1_Action();
}
function FlagCalls() {
  mod.SetVariable(FlagAnnounceGlobalVar, mod.EmptyArray());
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Alpha)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Bravo)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Charlie)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Delta)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Echo)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Foxtrot)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Golf)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.Hotel)
  );
  mod.SetVariable(
    FlagAnnounceGlobalVar,
    mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar), mod.VoiceOverFlags.India)
  );
}
function getCaptureVoiceFlag(capturePoint: any): any {
  if (capturePoint === undefined || capturePoint === null) return undefined;
  const capturePointId = mod.GetObjId(capturePoint);
  if (typeof capturePointId !== "number" || !Number.isInteger(capturePointId)) return undefined;
  return valueInArrayIfPresent(mod.GetVariable(FlagAnnounceGlobalVar), capturePointId - 200);
}

function Scoreboard() {
  const left = tickets.scoreForSide(1), right = tickets.scoreForSide(2);
  mod.SetScoreboardColumnNames(
    mod.Message("Score"),
    mod.Message("K"),
    mod.Message("D"),
    mod.Message("A"),
    mod.Message("Captures")
  );
  mod.SetScoreboardHeader(
    mod.Message(
      "{}: {}",
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), FactionTeamVar)),
      left
    ),
    mod.Message(
      "{}: {}",
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar)),
      right
    )
  );
  updateRoundTimer();
  if (
    mod.Or(
      mod.LessThan(
        left,
        mod.GetVariable(LowTicketMusicGlobalVar)
      ),
      mod.LessThan(
        right,
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  ) {
    if (
      mod.LessThan(
        left,
        right
      )
    ) {
      mod.SetVariable(
        EndMusicIntensityGlobalVar,
        mod.Multiply(
          mod.Divide(
            left,
            mod.GetVariable(LowTicketMusicGlobalVar)
          ),
          4
        )
      );
    } else {
      mod.SetVariable(
        EndMusicIntensityGlobalVar,
        mod.Multiply(
          mod.Divide(
            right,
            mod.GetVariable(LowTicketMusicGlobalVar)
          ),
          4
        )
      );
    }
    if (mod.GreaterThan(mod.GetVariable(EndMusicIntensityGlobalVar), 4)) {
      mod.SetVariable(EndMusicIntensityGlobalVar, 4);
    }
  }
}

const BLACK = () => mod.CreateVector(0, 0, 0);
function find(name: string, root?: mod.UIWidget): mod.UIWidget {
  return root === undefined ? mod.FindUIWidgetWithName(name) : mod.FindUIWidgetWithName(name, root);
}
function message(
  value: string | number,
  arg0?: string | number | mod.Player,
  arg1?: string | number | mod.Player,
  arg2?: string | number | mod.Player
): mod.Message {
  if (arg2 !== undefined && arg0 !== undefined && arg1 !== undefined)
    return mod.Message(value, arg0, arg1, arg2);
  if (arg1 !== undefined && arg0 !== undefined) return mod.Message(value, arg0, arg1);
  if (arg0 !== undefined) return mod.Message(value, arg0);
  return mod.Message(value);
}
function addText(
  name: string,
  position: mod.Vector,
  size: mod.Vector,
  parent: mod.UIWidget,
  msg: mod.Message,
  textSize: number,
  textColor: mod.Vector,
  bgColor: mod.Vector,
  bgAlpha: number,
  bgFill: mod.UIBgFill,
  receiver?: mod.Player | mod.Team
): void {
  if (receiver === undefined) {
    mod.AddUIText(
      name,
      position,
      size,
      mod.UIAnchor.TopCenter,
      parent,
      true,
      0,
      bgColor,
      bgAlpha,
      bgFill,
      msg,
      textSize,
      textColor,
      1,
      mod.UIAnchor.Center
    );
    return;
  }
  mod.AddUIText(
    name,
    position,
    size,
    mod.UIAnchor.TopCenter,
    parent,
    true,
    0,
    bgColor,
    bgAlpha,
    bgFill,
    msg,
    textSize,
    textColor,
    1,
    mod.UIAnchor.Center,
    receiver
  );
}
function widgetName(parts: Array<string | number | mod.Player | mod.Team | mod.CapturePoint>): string {
  return parts
    .map((part) => (typeof part === "string" || typeof part === "number" ? part : String(mod.GetObjId(part))))
    .join("_");
}
function scoreRootName(teamValue: mod.Team): string {
  return widgetName(["ConquestHUD", teamValue, "Root"]);
}
type PointGaugeReading = {
  ownerId: number | undefined;
  stage: number;
  owned: boolean;
  neutral: boolean;
  growing: boolean;
  value?: number;
};
type PointGaugeEntry = {
  value: mod.UIWidget;
  panel: mod.UIWidget;
  marks: mod.UIWidget[];
  x: number;
  valueText: string;
  valueColor: string;
  markColors: string[];
  markAlphas: number[];
  marksVisible: boolean;
};
type PointGaugeSide = {
  backplate: mod.UIWidget;
  status: mod.UIWidget;
  total: mod.UIWidget;
  x: number;
  statusKind: string;
  totalCents: number;
};
type PointGaugeView = {
  viewerTeamId: number;
  receiver: mod.Team;
  name: string;
  root: mod.UIWidget;
  entries: Map<number, PointGaugeEntry>;
  layout: string;
  friendly: PointGaugeSide;
  enemy: PointGaugeSide;
};
const pointGaugeViews = new Map<number, PointGaugeView>();
function pointGaugeReading(record: PointHoldRecord): PointGaugeReading {
  if (!record.known || !record.listed)
    return { ownerId: undefined, stage: 0, owned: false, neutral: false, growing: false };
  if (record.ownerId === NEUTRAL_TEAM_ID)
    return { ownerId: NEUTRAL_TEAM_ID, stage: 0, owned: false, neutral: true, growing: false };
  if (record.ownerId !== TEAM_1_ID && record.ownerId !== TEAM_2_ID)
    return { ownerId: undefined, stage: 0, owned: false, neutral: false, growing: false };
  return {
    ownerId: record.ownerId,
    stage: Math.min(3, Math.floor(record.heldSeconds / (POINT_HOLD_MATURITY_SECONDS / 3))),
    owned: true,
    neutral: false,
    growing:
      pressure.active &&
      mod.GetVariable(GameOngoingGlobalVar) &&
      !readyAttackClosed &&
      record.heldSeconds < POINT_HOLD_MATURITY_SECONDS,
    value: 2 * Math.min(record.heldSeconds / POINT_HOLD_MATURITY_SECONDS, 1)
  };
}
function pointGaugeColor(key: string): mod.Vector {
  if (key === "friendly") return mod.CreateVector(77 / 255, 141 / 255, 1);
  if (key === "enemy") return mod.CreateVector(1, 77 / 255, 77 / 255);
  if (key === "empty") return mod.CreateVector(51 / 255, 64 / 255, 80 / 255);
  return mod.CreateVector(167 / 255, 178 / 255, 193 / 255);
}
function pointGaugeDecimalMessage(key: string, cents: number): mod.Message {
  return message(key, Math.floor(cents / 100), Math.floor(cents / 10) % 10, cents % 10);
}
function createPointGaugeSide(
  receiver: mod.Team,
  parent: mod.UIWidget,
  name: string,
  x: number,
  color: string
): PointGaugeSide {
  mod.AddUIContainer(
    name + "_Backplate",
    mod.CreateVector(x, 130, 0),
    mod.CreateVector(156, 49, 0),
    mod.UIAnchor.TopCenter,
    parent,
    true,
    0,
    BLACK(),
    0.68,
    mod.UIBgFill.Solid,
    receiver
  );
  const backplate = find(name + "_Backplate", parent);
  addText(
    name + "_State",
    mod.CreateVector(0, 4, 0),
    mod.CreateVector(150, 22, 0),
    backplate,
    message(mod.stringkeys.dev50_status_unknown),
    17,
    pointGaugeColor(color),
    BLACK(),
    0,
    mod.UIBgFill.None,
    receiver
  );
  addText(
    name + "_Total",
    mod.CreateVector(0, 27, 0),
    mod.CreateVector(150, 18, 0),
    backplate,
    message(mod.stringkeys.dev50_total_unknown),
    11,
    pointGaugeColor(color),
    BLACK(),
    0,
    mod.UIBgFill.None,
    receiver
  );
  return {
    backplate,
    status: find(name + "_State", backplate),
    total: find(name + "_Total", backplate),
    x,
    statusKind: "unknown",
    totalCents: -1
  };
}
function createPointGaugeHud(receiver: mod.Team, parent: mod.UIWidget, parentName: string): void {
  const viewerTeamId = teamId(receiver);
  const name = parentName + "_PointGauges";
  if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
  mod.AddUIContainer(
    name,
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(2000, 2000, 0),
    mod.UIAnchor.TopCenter,
    parent,
    true,
    0,
    BLACK(),
    0,
    mod.UIBgFill.None,
    receiver
  );
  const root = find(name);
  mod.SetUIWidgetDepth(root, mod.UIDepth.AboveGameUI);
  const friendly = createPointGaugeSide(receiver, root, name + "_Friendly", -83, "friendly");
  const enemy = createPointGaugeSide(receiver, root, name + "_Enemy", 83, "enemy");
  pointGaugeViews.set(viewerTeamId, {
    viewerTeamId,
    receiver,
    name,
    root,
    entries: new Map<number, PointGaugeEntry>(),
    layout: "",
    friendly,
    enemy
  });
  updatePointGaugeHud();
}
function createPointGaugeEntry(view: PointGaugeView, pointId: number, x: number): PointGaugeEntry {
  const prefix = view.name + "_" + pointId;
  mod.AddUIContainer(
    prefix + "_Panel",
    mod.CreateVector(x, 130, 0),
    mod.CreateVector(34, 32, 0),
    mod.UIAnchor.TopCenter,
    view.root,
    false,
    0,
    BLACK(),
    0.55,
    mod.UIBgFill.Solid,
    view.receiver
  );
  addText(
    prefix + "_Value",
    mod.CreateVector(x, 163, 0),
    mod.CreateVector(40, 18, 0),
    view.root,
    message(mod.stringkeys.dev50_gauge_unknown),
    12,
    pointGaugeColor("neutral"),
    BLACK(),
    0,
    mod.UIBgFill.None,
    view.receiver
  );
  const marks: mod.UIWidget[] = [];
  for (let i = 0; i < 3; i += 1) {
    const name = prefix + "_Mark_" + i;
    mod.AddUIContainer(
      name,
      mod.CreateVector(x, 132 + i * 9, 0),
      mod.CreateVector(28, 6, 0),
      mod.UIAnchor.TopCenter,
      view.root,
      false,
      0,
      pointGaugeColor("empty"),
      1,
      mod.UIBgFill.Solid,
      view.receiver
    );
    marks.push(find(name, view.root));
  }
  return {
    value: find(prefix + "_Value", view.root),
    panel: find(prefix + "_Panel", view.root),
    marks,
    x,
    valueText: "?",
    valueColor: "neutral",
    markColors: ["empty", "empty", "empty"],
    markAlphas: [1, 1, 1],
    marksVisible: false
  };
}
function updatePointGaugeSide(side: PointGaugeSide, total: number, kind: string): void {
  if (side.statusKind !== kind) {
    const key =
      kind === "advantage"
        ? mod.stringkeys.dev50_status_advantage
        : kind === "disadvantage"
          ? mod.stringkeys.dev50_status_disadvantage
          : kind === "tie"
            ? mod.stringkeys.dev50_status_tie
            : mod.stringkeys.dev50_status_unknown;
    mod.SetUITextLabel(side.status, message(key));
    side.statusKind = kind;
  }
  const cents = kind === "unknown" ? -1 : Math.round(total * 100);
  if (side.totalCents !== cents) {
    mod.SetUITextLabel(
      side.total,
      cents < 0
        ? message(mod.stringkeys.dev50_total_unknown)
        : pointGaugeDecimalMessage(mod.stringkeys.dev50_total, cents)
    );
    side.totalCents = cents;
  }
}
function updatePointGaugeHud(): void {
  if (pointGaugeViews.size === 0) return;
  const ids = OBJECTIVE_IDS.filter((id) => pressure.records.has(id));
  const readings = ids.map((id) => pointGaugeReading(pressure.records.get(id)!));
  const layout = ids.join(",");
  const nextAlpha = gaugeSecond >= 0 && gaugeSecond % 2 === 0 ? 0.7 : 0.35;
  // A recovered flag can still have uncertain hold time. Show the same
  // guaranteed margin used for tickets, or "unknown" if neither side leads.
  const receivingTeamId = pressure.receivingTeam();
  const margin = pressure.guaranteedDifference() ?? 0;
  const totalsKnown = pressure.pointHoldPressureComplete && !pressure.hasUncertainGrowth();
  const display1 = totalsKnown ? pressure.team1 : Math.max(0, margin);
  const display2 = totalsKnown ? pressure.team2 : Math.max(0, -margin);
  const complete =
    (totalsKnown || receivingTeamId === TEAM_1_ID || receivingTeamId === TEAM_2_ID) &&
    pressure.active &&
    mod.GetVariable(GameOngoingGlobalVar) &&
    !readyAttackClosed &&
    pressure.pointHoldPressureAt >= 0 &&
    receivingTeamId !== undefined;
  for (const view of pointGaugeViews.values()) {
    if (view.layout !== layout) {
      for (const [n, pointId] of ids.entries()) {
        const x = (n - (ids.length - 1) / 2) * 44;
        let entry = view.entries.get(pointId);
        if (entry === undefined) {
          entry = createPointGaugeEntry(view, pointId, x);
          view.entries.set(pointId, entry);
        } else if (entry.x !== x) {
          mod.SetUIWidgetPosition(entry.value, mod.CreateVector(x, 163, 0));
          mod.SetUIWidgetPosition(entry.panel, mod.CreateVector(x, 130, 0));
          for (const [i, mark] of entry.marks.entries())
            mod.SetUIWidgetPosition(mark, mod.CreateVector(x, 132 + i * 9, 0));
          entry.x = x;
        }
      }
      const sideX = ids.length === 0 ? 83 : (ids.length - 1) * 22 + 100;
      for (const [side, x] of [
        [view.friendly, -sideX],
        [view.enemy, sideX]
      ] as [PointGaugeSide, number][]) {
        if (side.x !== x) {
          mod.SetUIWidgetPosition(side.backplate, mod.CreateVector(x, 130, 0));
          side.x = x;
        }
      }
      view.layout = layout;
    }
    const friendlyTotal = view.viewerTeamId === TEAM_1_ID ? display1 : display2;
    const enemyTotal = view.viewerTeamId === TEAM_1_ID ? display2 : display1;
    const friendlyKind = !complete
      ? "unknown"
      : receivingTeamId === NEUTRAL_TEAM_ID
        ? "tie"
        : receivingTeamId === view.viewerTeamId
          ? "disadvantage"
          : "advantage";
    const enemyKind = !complete
      ? "unknown"
      : friendlyKind === "tie"
        ? "tie"
        : friendlyKind === "advantage"
          ? "disadvantage"
          : "advantage";
    updatePointGaugeSide(view.friendly, friendlyTotal, friendlyKind);
    updatePointGaugeSide(view.enemy, enemyTotal, enemyKind);
    for (const [n, pointId] of ids.entries()) {
      const entry = view.entries.get(pointId)!;
      const reading = readings[n];
      const color = reading.owned ? (reading.ownerId === view.viewerTeamId ? "friendly" : "enemy") : "neutral";
      const cents = reading.owned ? Math.round(reading.value! * 100) : -1;
      const valueText = reading.owned ? String(cents) : reading.neutral ? "—" : "?";
      if (entry.valueText !== valueText) {
        mod.SetUITextLabel(
          entry.value,
          reading.owned
            ? pointGaugeDecimalMessage(mod.stringkeys.dev50_decimal, cents)
            : message(reading.neutral ? mod.stringkeys.dev50_gauge_neutral : mod.stringkeys.dev50_gauge_unknown)
        );
        entry.valueText = valueText;
      }
      if (entry.valueColor !== color) {
        mod.SetUITextColor(entry.value, pointGaugeColor(color));
        entry.valueColor = color;
      }
      for (const [i, mark] of entry.marks.entries()) {
        const next = reading.growing && i === 2 - reading.stage;
        const markColor = i >= 3 - reading.stage || next ? color : "empty";
        const alpha = next ? nextAlpha : 1;
        if (reading.owned && entry.markColors[i] !== markColor) {
          mod.SetUIWidgetBgColor(mark, pointGaugeColor(markColor));
          entry.markColors[i] = markColor;
        }
        if (reading.owned && entry.markAlphas[i] !== alpha) {
          mod.SetUIWidgetBgAlpha(mark, alpha);
          entry.markAlphas[i] = alpha;
        }
        if (entry.marksVisible !== reading.owned) mod.SetUIWidgetVisible(mark, reading.owned);
      }
      if (entry.marksVisible !== reading.owned) mod.SetUIWidgetVisible(entry.panel, reading.owned);
      entry.marksVisible = reading.owned;
    }
  }
}
function ObjectiveLetters() {
  mod.SetVariable(FlagLettersGlobalVar, mod.EmptyArray());
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  AppendToArray("A");
  AppendToArray("B");
  AppendToArray("C");
  AppendToArray("D");
  AppendToArray("E");
  AppendToArray("#");
  AppendToArray("G");
  AppendToArray("H");
  AppendToArray("I");
  AppendToArray("J");
  AppendToArray("K");
  AppendToArray("L");
  AppendToArray("M");
  AppendToArray("N");
  AppendToArray("O");
  AppendToArray("P");
  AppendToArray("Q");
  AppendToArray("R");
  AppendToArray("S");
  AppendToArray("T");
  AppendToArray("U");
  AppendToArray("V");
  AppendToArray("W");
  AppendToArray("X");
  AppendToArray("Y");
  AppendToArray("Z");
  mod.SetVariable(FlagLettersGlobalVar, mod.GetVariable(AppendGlobalVar));
}
function OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo: any): boolean {
  const newState = mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar)));
  return newState;
}
function OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), true);
}
function OnPlayerEnterCapturePoint_CapturePoint_UI(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo);
  if (!newState) {
    return;
  }
  OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo);
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar));
  return newState;
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI(conditionState: any, eventInfo: any) {
  let newState = OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo);
  if (!newState) {
    return;
  }
  OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo);
}
let gaugeSecond = -1;
let timerSecond = -1;
function createTeamHud(teamValue: mod.Team): void {
  const rootName = scoreRootName(teamValue);
  if (mod.HasUIWidgetWithName(rootName)) mod.DeleteUIWidget(find(rootName));
  mod.AddUIContainer(
    rootName,
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(2000, 2000, 0),
    mod.UIAnchor.TopCenter,
    teamValue
  );
  const root = find(rootName);
  mod.SetUIWidgetBgFill(root, mod.UIBgFill.None);
  mod.SetUIWidgetDepth(root, mod.UIDepth.AboveGameUI);
  createPointGaugeHud(teamValue, root, rootName);
}
const retiredPointGaugeRoots = new Map<string, mod.UIWidget>();
function clearPointGaugeHud(): void {
  const ownedRoots = new Map<string, mod.UIWidget>(retiredPointGaugeRoots);
  for (const view of pointGaugeViews.values()) ownedRoots.set(view.name, view.root);
  for (const [name, root] of ownedRoots) {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(root);
  }
  pointGaugeViews.clear();
  retiredPointGaugeRoots.clear();
}
function clearRoundHeader() {
  clearPointGaugeHud();
  gaugeSecond = -1;
  timerSecond = -1;
  for (const name of ["container", "container2", "ver", scoreRootName(team(1)), scoreRootName(team(2))]) {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
  }
}
function showRoundGauges() {
  if (pointGaugeViews.size || !mod.GetVariable(EnableHeaderUIGlobalVar)) return;
  createTeamHud(team(TEAM_1_ID));
  createTeamHud(team(TEAM_2_ID));
}
function retireRoundGauges(): void {
  for (const view of pointGaugeViews.values()) {
    if (mod.HasUIWidgetWithName(view.name)) mod.SetUIWidgetVisible(view.root, false);
    retiredPointGaugeRoots.set(view.name, view.root);
  }
  pointGaugeViews.clear();
}
function updateRoundGauges(now: number) {
  if (!pressure.active || !pointGaugeViews.size || !Number.isFinite(now)) return;
  const tick = Math.floor(now);
  if (tick === gaugeSecond) return;
  gaugeSecond = tick;
  updatePointGaugeHud();
}
function updateRoundTimer() {
  const remaining = Math.max(0, Math.floor(mod.GetMatchTimeRemaining()));
  if (timerSecond === remaining) return;
  timerSecond = remaining;
  mod.SetUITextLabel(
    find("Timer"),
    message("{} : {}{}", Math.floor(remaining / 60), Math.floor((remaining % 60) / 10), remaining % 10)
  );
}
function MainUI_ScoreandTime() {
  clearRoundHeader();
  mod.AddUIContainer(
    "container",
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(2000, 2000, 0),
    mod.UIAnchor.TopCenter
  );
  mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container"), mod.UIBgFill.None);
  mod.SetUIWidgetDepth(mod.FindUIWidgetWithName("container"), mod.UIDepth.AboveGameUI);
  if (mod.Not(mod.GetVariable(EnableHeaderUIGlobalVar))) {
    mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("container"), false);
  }
  mod.AddUIText(
    "Timer",
    mod.CreateVector(0, 40, 0),
    mod.CreateVector(85, 30, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    true,
    0,
    mod.CreateVector(0, 0, 0),
    0.8,
    mod.UIBgFill.None,
    mod.Message("{} : {}{}", 0, 0, 0),
    18,
    mod.CreateVector(1, 1, 1),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI
  );
  updateRoundTimer();
  if (mod.Not(mod.GetVariable(EnableTimerUIGlobalVar))) {
    mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("Timer"), false);
  }
  mod.SetScoreboardType(mod.ScoreboardType.CustomTwoTeams);
  mod.SetScoreboardColumnWidths(1, 0.5, 0.5, 0.5, 0.7);
}
export function OnPortalGadgetLaserToggle(eventPlayer: mod.Player, eventBoolean: boolean) {
  invInput(eventPlayer, eventBoolean ? "laser+" : "laser-");
}
export function OnPortalGadgetAimStart(eventPlayer: mod.Player) {
  invInput(eventPlayer, "aim+");
  slAimStart(eventPlayer);
}
export function OnPortalGadgetAimStop(eventPlayer: mod.Player) {
  invInput(eventPlayer, "aim-");
  slStop(eventPlayer, true);
}
export function OnPortalGadgetFireStart(eventPlayer: mod.Player) {
  invInput(eventPlayer, "fire+");
  slFireStart(eventPlayer);
}
export function OnPortalGadgetFireStop(eventPlayer: mod.Player) {
  invInput(eventPlayer, "fire-");
  slStop(eventPlayer, false);
}
export function OnPlayerUIButtonEvent(
  eventPlayer: mod.Player,
  eventUIWidget: mod.UIWidget,
  eventUIButtonEvent: mod.UIButtonEvent
) {
  slButton(eventPlayer, eventUIWidget, eventUIButtonEvent);
}
export function OnRayCastHit(eventPlayer: mod.Player, _point: mod.Vector, _normal: mod.Vector) {
  if (!artReply(eventPlayer, _point)) slRayReply(eventPlayer, _point);
}
export function OnRayCastMissed(eventPlayer: mod.Player) {
  if (!artReply(eventPlayer)) slRayReply(eventPlayer);
}
function Version() {
  mod.AddUIText(
    "ver",
    mod.CreateVector(10, 2, 0),
    mod.CreateVector(300, 30, 0),
    mod.UIAnchor.BottomLeft,
    mod.GetUIRoot(),
    true,
    0,
    mod.CreateVector(0, 0, 0),
    1,
    mod.UIBgFill.None,
    mod.Message("ViperStudiosAndy | andy6170 | Conquest Template V16.1"),
    12,
    mod.CreateVector(1, 1, 1),
    0.5,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI
  );
}
const oobUi = new Map<number, mod.Player>();
function dropOobUi(id: number) {
  if (!oobUi.delete(id)) return;
  const name = "R22OOB_" + id;
  roundStep("oob_delete", () => {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(mod.FindUIWidgetWithName(name));
  });
}
function hasOobUi(p: mod.Player) {
  if (!mod.IsPlayerValid(p)) return false;
  const id = mod.GetObjId(p),
    owner = oobUi.get(id);
  return owner !== undefined && mod.Equals(owner, p) && mod.HasUIWidgetWithName("R22OOB_" + id);
}
function ensureOobUi(p: mod.Player) {
  roundStep("oob_create", () => {
    if (initialHuman(p) !== true || hasOobUi(p)) return;
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0) return;
    dropOobUi(id);
    const name = "R22OOB_" + id;
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(mod.FindUIWidgetWithName(name));
    mod.SetVariable(mod.ObjectVariable(p, UniqueIDPlayerVar), name);
    PlayerUISetup({ eventPlayer: p });
    oobUi.set(id, p);
  });
}
function PlayerUISetup(eventInfo: any) {
  mod.AddUIContainer(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)),
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(10000, 10000, 0),
    mod.UIAnchor.TopCenter,
    eventInfo.eventPlayer
  );
  mod.SetUIWidgetBgFill(
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    mod.UIBgFill.None
  );
  mod.SetUIWidgetDepth(
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    mod.UIDepth.AboveGameUI
  );

  mod.AddUIText(
    "OOBBackground",
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(10000, 10000, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.CreateVector(0, 0, 0),
    0.9,
    mod.UIBgFill.Blur,
    mod.Message(""),
    24,
    mod.CreateVector(0, 0, 0),
    1,
    mod.UIAnchor.Center,
    eventInfo.eventPlayer
  );
  mod.AddUIText(
    "OOBText",
    mod.CreateVector(0, 470, 0),
    mod.CreateVector(450, 150, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.GetVariable(EnemyBGColourGlobalVar),
    0.8,
    mod.UIBgFill.Blur,
    mod.Message("RETURN TO COMBAT"),
    56,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.TopCenter,
    eventInfo.eventPlayer
  );
  mod.AddUIText(
    "OOBCounter",
    mod.CreateVector(0, 470, 0),
    mod.CreateVector(450, 150, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.CreateVector(0, 0, 0),
    0,
    mod.UIBgFill.None,
    mod.Message("{}", mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar))),
    72,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.BottomCenter,
    eventInfo.eventPlayer
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBBackgroundPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBBackground",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBTextPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBText",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBCounterPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBCounter",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
}
function PlayerOOBToggleIUI(Enable: boolean, eventInfo: any) {
  mod.SetUIWidgetVisible(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBBackgroundPlayerVar)),
    Enable
  );
  mod.SetUIWidgetVisible(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBTextPlayerVar)), Enable);
  mod.SetUIWidgetVisible(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBCounterPlayerVar)),
    Enable
  );
}
let fxOwner: object | undefined;
async function FX_Reset(eventInfo: any, currentJoin?: () => boolean) {
  const epoch = initialEpoch;
  for (let i = 0; fxOwner; i++) {
    if (i >= 5 || epoch !== initialEpoch) return;
    await mod.Wait(1);
    if (currentJoin && !currentJoin()) return;
  }
  if (epoch !== initialEpoch || !mod.IsPlayerValid(eventInfo.eventPlayer)) return;
  const ticket = (fxOwner = {});
  try {
    mod.SetVariable(FX_ResetingGlobalVar, true);
    const fx = mod.GetVariable(FXGlobalVar);
    const fxSlots = new Array<never>(mod.CountOf(fx));
    for (const i of fxSlots.keys()) {
      if (epoch !== initialEpoch || fxOwner !== ticket) return;
      const current = portalValue<mod.VFX>(fx, i);
      try {
        mod.EnableVFX(current, false);
      } finally {
        mod.EnableVFX(current, true);
      }
      if (i % 5 === 0) {
        await mod.Wait(0.066);
        // Validate before reading the old SDK array again, even for its length.
        if (epoch !== initialEpoch || fxOwner !== ticket || (currentJoin && !currentJoin())) return;
      }

      // Keep the SDK count live across the wait.
      fxSlots.length = mod.CountOf(fx);
    }
  } catch {
    roundFault("fx_reset");
  } finally {
    if (fxOwner === ticket) {
      fxOwner = undefined;
      roundStep("fx_unlock", () => mod.SetVariable(FX_ResetingGlobalVar, false));
    }
  }
}
function ConquestAssaultWinCheck() {
  try {
    if (!mod.GetVariable(ConquestAssaultGlobalVar) || !(mod.GetMatchTimeElapsed() > 120)) return;
    const defenders = mod.GetTeam(2);
    if (mod.GetVariable(mod.ObjectVariable(defenders, FlagsTeamVar)) !== 0) return;
    const all = mod.GetAllPlayers();
    for (const i of portalIndices(mod.CountOf(all))) {
      const p = portalValue<mod.Player>(all, i);
      if (!mod.IsPlayerValid(p)) return;
      if (!mod.Equals(defenders, mod.GetTeam(p))) continue;
      // A missing marker can predate our deploy event. Only explicit absence is conclusive.
      if (mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) === false) continue;
      if (mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== false) return;
    }
    if (tickets.scoreForSide(2) > 0) tickets.setScore(defenders, 0);
  } catch {
    // An unreadable soldier is not evidence of elimination. Re-evaluate next even tick.
    if (!assaultReadFault) roundFault("assault_deferred");
    assaultReadFault = true;
  }
}
let assaultReadFault = false;
// Result presentation is owned by the native BF6 end screen.
// Kept as an empty source slot so the audited module order remains unchanged.
function weatherDraw(chance: number): boolean {
  const draw = mod.RandomReal(0, 100);
  return chance >= 100 || (chance > 0 && draw <= chance);
}
async function startEnvironment(openingEpoch: number) {
  roundStep("intro", () => {
    mod.PlayMusic(mod.MusicEvents.Core_LastPhaseBegin);
  });
  roundStep("hq", () => {
    if (mod.GetVariable(ConquestAssaultGlobalVar)) {
      mod.EnableHQ(mod.GetHQ(2), false);
    }
  });
  roundStep("ai_damage", () => {
    if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 1)) {
      mod.SetAIToHumanDamageModifier(0.5);
    } else if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 3)) {
      mod.SetAIToHumanDamageModifier(1.5);
    } else if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 4)) {
      mod.SetAIToHumanDamageModifier(2);
    } else {
    }
  });
  try {
    const effectSlots = new Array<never>(mod.CountOf(mod.GetAllVFXs()));
    for (const iterator4Var of effectSlots.keys()) {
      mod.SetVariable(iterator4GlobalVar, iterator4Var);
      mod.SetVariable(tempGlobalVar, mod.ValueInArray(mod.GetAllVFXs(), mod.GetVariable(iterator4GlobalVar)));
      if (
        mod.And(
          mod.GreaterThanEqualTo(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 2000),
          mod.LessThan(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 2500)
        )
      ) {
        mod.SetVariable(
          FXGlobalVar,
          mod.AppendToArray(mod.GetVariable(FXGlobalVar), mod.GetVariable(tempGlobalVar))
        );
        mod.EnableVFX(mod.GetVariable(tempGlobalVar), true);
      } else if (
        mod.And(
          mod.GetVariable(WeatherFXGlobalVar),
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 2500),
            mod.LessThan(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 3000)
          )
        )
      ) {
        mod.SetVariable(
          FXGlobalVar,
          mod.AppendToArray(mod.GetVariable(FXGlobalVar), mod.GetVariable(tempGlobalVar))
        );
        mod.EnableVFX(mod.GetVariable(tempGlobalVar), true);
      } else {
      }
      if (mod.Equals(mod.Modulo(mod.GetVariable(iterator4GlobalVar), 100), 0)) {
        await mod.Wait(0.066);
        if (openingEpoch !== initialEpoch || roundFinishing) return;
      }

      // Keep the SDK count live across the wait.
      effectSlots.length = mod.CountOf(mod.GetAllVFXs());
    }
  } catch {
    roundFault("start_fx");
  }
}
function FNB_Addon() {
  if (mod.IsValid(mod.GetAreaTrigger(920))) {
    mod.SetVariable(NightModeGlobalVar, true);
    mod.SetVariable(GivePlayersNVGGlobalVar, true);
  }
  if (mod.IsValid(mod.GetAreaTrigger(921))) {
    mod.SetVariable(EnableFogGlobalVar, true);
  }
  if (mod.IsValid(mod.GetAreaTrigger(922))) {
    mod.SetVariable(EnableSnowGlobalVar, true);
  }
  if (mod.IsValid(mod.GetAreaTrigger(931))) {
    mod.SetVariable(ColourFilterGlobalVar, 1);
  } else if (mod.IsValid(mod.GetAreaTrigger(932))) {
    mod.SetVariable(ColourFilterGlobalVar, 2);
  } else if (mod.IsValid(mod.GetAreaTrigger(933))) {
    mod.SetVariable(ColourFilterGlobalVar, 3);
  } else if (mod.IsValid(mod.GetAreaTrigger(934))) {
    mod.SetVariable(ColourFilterGlobalVar, 4);
  } else if (mod.IsValid(mod.GetAreaTrigger(935))) {
    mod.SetVariable(ColourFilterGlobalVar, 5);
  } else {
  }
}
function ColourGrading(Saturation: number, Colour: any, Temperature: number) {
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ColorCorrection_Saturation, Saturation);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ColorCorrection_Offset,
    mod.CreateVector(1, 1, 1)
  );
  mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Highs, Colour);
  mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Mids, Colour);

  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.WhiteBalance_Temperature, Temperature);
}
function FogSetup(Start: number, End: number, Visibility: number, Strength: number) {
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ForwardLightScattering_Enable, false);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_HeightFog_Enable, false);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableSunLighting, true);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_CloudShadow_Enable, false);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableEmissiveAndAmbient,
    true
  );
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableLocalLighting, true);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableSunVolumetricShadow,
    true
  );
  mod.SetVariable(NightMapsFogAlterationGlobalVar, mod.EmptyArray());
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Capstone)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_Carrier)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_ClubHouse)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_MainStreet)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_Marina)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_MilitaryRnD)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_MilitaryStorage)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_TechCampus)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_Underground)
  );
  if (mod.GetVariable(NightModeGlobalVar)) {
    if (
      modlib.IsTrueForAny(mod.GetVariable(NightMapsFogAlterationGlobalVar), (currentArrayElement: any) =>
        mod.IsCurrentMap(currentArrayElement)
      )
    ) {
      mod.SetScreenEffectParameter(
        mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,
        true
      );
    } else {
      mod.SetScreenEffectParameter(
        mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,
        false
      );
    }
  } else {
    mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction, true);
  }
}
function CustomNVG() {
  ColourGrading(0, mod.CreateVector(0, 1, 0.5), 6000);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Exposure_Value, 11.9);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Exposure_Compensation, 0);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.ToneMap_LocalExposure_Enable, true);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_Intensity, 1.5);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ShadowOffset, 3);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_HighlightOffset, 4);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_MidGrayBias, 0.25);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_CoarsestMipLevel, 10);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_GaussianRadius, 9);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ClarityIntensity, 1.3);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ClarityCoarsestMipLevel,
    0
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LocalExposure_ClarityLuminanceRange,
    mod.CreateVector(0.88, 1, 0)
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_Bloom_Scale,
    mod.CreateVector(0.88, 1, 0)
  );
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Bloom_GaussianSharpness, 0);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtBias,
    mod.CreateVector(0, 0, 0)
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtFactor,
    mod.CreateVector(1, 1, 1)
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtExponent,
    mod.CreateVector(1, 1, 1)
  );

  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LensEffects_LensDirtBloomGainMin, 0.1);
}
const EnableSnowGlobalVar = mod.GlobalVariable(0);
const ColourFilterGlobalVar = mod.GlobalVariable(1);
const CustomNVGGlobalVar = mod.GlobalVariable(2);
const ConquestAssaultGlobalVar = mod.GlobalVariable(3);
const NightMapsFogAlterationGlobalVar = mod.GlobalVariable(4);
const EnableHeaderUIGlobalVar = mod.GlobalVariable(5);
const NightModeGlobalVar = mod.GlobalVariable(6);
const GivePlayersNVGGlobalVar = mod.GlobalVariable(7);
const GivePlayersGasMaskGlobalVar = mod.GlobalVariable(8);
const EnableTimerUIGlobalVar = mod.GlobalVariable(9);
const ScorePositionLeftGlobalVar = mod.GlobalVariable(10);
const ScorePositionRightGlobalVar = mod.GlobalVariable(11);
const FriendlyTextColourGlobalVar = mod.GlobalVariable(12);
const FriendlyBGColourGlobalVar = mod.GlobalVariable(13);
const EnemyTextColourGlobalVar = mod.GlobalVariable(14);
const EnemyBGColourGlobalVar = mod.GlobalVariable(15);
const FX_ResetingGlobalVar = mod.GlobalVariable(16);
const UniqueUI_ID_UsedGlobalVar = mod.GlobalVariable(17);
const tempGlobalVar = mod.GlobalVariable(18);
const FlagLettersGlobalVar = mod.GlobalVariable(19);
const GameOngoingGlobalVar = mod.GlobalVariable(20);
const SnowGlobalVar = mod.GlobalVariable(21);
const iteratorGlobalVar = mod.GlobalVariable(22);
const VO1GlobalVar = mod.GlobalVariable(23);
const VO3GlobalVar = mod.GlobalVariable(24);
const VO2GlobalVar = mod.GlobalVariable(25);
const EnableCustomAIGlobalVar = mod.GlobalVariable(26);
const VO4GlobalVar = mod.GlobalVariable(27);
const VO6GlobalVar = mod.GlobalVariable(28);
const VO5GlobalVar = mod.GlobalVariable(29);
const CapturedSoundGlobalVar = mod.GlobalVariable(30);
const botStatsGlobalVar = mod.GlobalVariable(31);
const OOBSoundGlobalVar = mod.GlobalVariable(33);
const EnableFogGlobalVar = mod.GlobalVariable(34);
const iterator4GlobalVar = mod.GlobalVariable(35);
const BotNamesGlobalVar = mod.GlobalVariable(36);
const MaxCustomAIGlobalVar = mod.GlobalVariable(37);
const VehicleSpawnersGlobalVar = mod.GlobalVariable(38);
const EnableTeamSwitchingGlobalVar = mod.GlobalVariable(40);
const NightWeaponPackageGlobalVar = mod.GlobalVariable(42);
const TimeLimitGlobalVar = mod.GlobalVariable(43);

const temp2GlobalVar = mod.GlobalVariable(45);
const FlagAnnounceGlobalVar = mod.GlobalVariable(46);
const PlayerDeathsBleedGlobalVar = mod.GlobalVariable(47);
const StartingScoreGlobalVar = mod.GlobalVariable(48);
const FXGlobalVar = mod.GlobalVariable(49);
const AIDifficultyGlobalVar = mod.GlobalVariable(50);
const AIVehicleSpawnChanceGlobalVar = mod.GlobalVariable(51);
const FlagCaptureTimeGlobalVar = mod.GlobalVariable(52);
const WeatherFXGlobalVar = mod.GlobalVariable(53);
const EndMusicIntensityGlobalVar = mod.GlobalVariable(54);
const LowTicketMusicGlobalVar = mod.GlobalVariable(55);
const FlagNeutralTimeGlobalVar = mod.GlobalVariable(56);
const AppendGlobalVar = mod.GlobalVariable(57);
const ID_PoolGlobalVar = mod.GlobalVariable(58);
const EnableVOGlobalVar = mod.GlobalVariable(60);
const LoopRunningAIReadyForAttackPlayerVar = 0;
const botIDPlayerVar = 1;
const OOBTextPlayerVar = 2;
const OOBCounterPlayerVar = 3;
const AI_DefendingPlayerVar = 4;
const iteratorPlayerVar = 5;
const AI_SpawnPlayerVar = 6;
const ScorePlayerVar = 7;
const OnPointPlayerVar = 8;
const PlayerKillsPlayerVar = 9;
const KillAssistsPlayerVar = 10;
const RevivesPlayerVar = 11;
const OutOfBoundsPlayerVar = 12;
const CustomAIPlayerVar = 13;
const PlayerDeathsPlayerVar = 14;
const AI_TargetPlayerVar = 15;
const IgnoreOOBPlayerVar = 16;
const AI_InActionPlayerVar = 17;
const InvisibleWallTriggeredPlayerVar = 18;
const CaptureTickPlayerVar = 19;
const StartPositionPlayerVar = 20;
const FailMovePlayerVar = 21;
const OOBBackgroundPlayerVar = 22;
const CapturesPlayerVar = 23;
const PlayerPositionPlayerVar = 24;
const PlayerMovementPlayerVar = 25;
const UniqueIDPlayerVar = 26;
const PlayerRotationPlayerVar = 27;
const PushBackDistancePlayerVar = 28;
const RuntimeSoldierAvailablePlayerVar = 29;
const AI_UniformTeamVar = 0;
const StartingScoreTeamVar = 1;
const TeamScoreTeamVar = 2;
const OtherTeamTeamVar = 3;
const FactionTeamVar = 4;
const BotNamesTeamVar = 5;
const NameIndexTeamVar = 6;
const FlagsTeamVar = 7;
const EndingTextTeamVar = 8;
const NecromorphsTeamVar = 9;
const CQAssaultTicketsTeamVar = 10;
// The SDK exposes elapsed/remaining time and a configured time LIMIT, not a round ID.
const RESET_OPEN_WINDOW = 30, RESET_MIN_DROP = 1, RESET_ADVANCE = 0.10;
const RESET_LATE_MIN_DROP = 30, RESET_LATE_ADVANCE = 0.25;
function rememberRoundElapsed(t: number) {
  if (Number.isFinite(t) && t > 0 && (opening.closedAt === undefined || t > opening.closedAt))
    opening.closedAt = t;
}
function boundaryRemaining(): number | undefined {
  try {
    const t = mod.GetMatchTimeRemaining();
    return Number.isFinite(t) && t >= 0 ? t : undefined;
  } catch { return undefined; }
}
function coherentRoundClocks(elapsed: number, remaining: number | undefined): boolean {
  if (!Number.isFinite(elapsed) || elapsed < 0 || remaining === undefined) return false;
  try {
    const limit = mod.GetVariable(TimeLimitGlobalVar);
    return Number.isFinite(limit) && limit > 0 && Math.abs(elapsed + remaining - limit) <= 1;
  } catch { return false; }
}
function corroboratesCurrentEnd(remaining = boundaryRemaining(), observedElapsed?: number) {
  if (remaining !== undefined && remaining <= 1 &&
      coherentRoundClocks(observedElapsed ?? teamTime(), remaining)) return true;
  return hasExhaustedTeamTickets();
}
function hasExhaustedTeamTickets() {
  // Each side is independent. A failed read cannot mask a valid zero on the other.
  for (const side of [TEAM_1_ID, TEAM_2_ID]) {
    try {
      const score = tickets.scoreForSide(side);
      if (typeof score === "number" && Number.isFinite(score) && score === 0) return true;
    } catch {}
  }
  return false;
}
function shouldHoldEndPresentation() {
  if (!opening.deferredStart) return false;
  // Dispatch stays safe only while the original round's elapsed clock is still present.
  const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
  return old === undefined || now < old - RESET_MIN_DROP || !coherentRoundClocks(now, remaining);
}
function rememberLiveClock(now: number) {
  rememberRoundElapsed(now);
  const last = opening.liveClockSampleAt;
  if (!Number.isFinite(now) || now < 0 || (last !== undefined && now < last + 1)) return;
  // One countdown read per match second, not per frame. This also preserves
  // a known old countdown when End is absent and the replacement clock is paused.
  opening.liveClockSampleAt = now;
  const remaining = boundaryRemaining();
  if (remaining !== undefined && coherentRoundClocks(now, remaining))
    opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
}
function clearResetWitness() {
  opening.resetFirst = opening.resetFirstRemaining = opening.resetLast = undefined;
  opening.resetConfirmed = false;
  opening.resetCountdownPolls = 0;
  opening.startGraceAt = undefined;
  opening.startGraceTicks = 0;
}
function waitForRoundClock(reason: string) {
  // Keep a bounded signal, even if no SDK evidence can ever distinguish the epochs.
  if ((!opening.deferredStart && !opening.liveStartSeen) || opening.boundaryWaits >= 600) return;
  const n = ++opening.boundaryWaits;
  if (n === 1 || n === 60 || n === 600) roundFault("round_clock_wait_" + initialEpoch + "_" + reason);
}
function looksLikeElapsedReset(now: number, old: number | undefined) {
  return old !== undefined && Number.isFinite(now) && now >= 0 &&
    old - now > RESET_MIN_DROP && now <= old / 4;
}
function looksLikeLateElapsedReset(now: number, old: number | undefined) {
  // A confirmed previous End allows late recovery on strong relative evidence.
  // There is deliberately no second absolute cutoff that would merely move the stall.
  return roundFinishing && endingStage === "observed" && old !== undefined && now > RESET_OPEN_WINDOW &&
    old - now >= RESET_LATE_MIN_DROP && looksLikeElapsedReset(now, old);
}
function observeRoundReset(now = teamTime(), remaining = boundaryRemaining()) {
  const old = opening.closedAt, prev = opening.resetLast;
  if (!Number.isFinite(now) || now < 0) {
    clearResetWitness(); waitForRoundClock("unreadable"); return;
  }
  // A verified reset can be tracked even before Start arrives; a discontinuity requires
  // fresh evidence. Untagged callbacks, elapsed wall time or repeats never prove a reset.
  const contiguous = prev !== undefined && now >= prev && now - prev <= 2;
  const tracking = opening.resetConfirmed && contiguous;
  const late = now > RESET_OPEN_WINDOW;
  const elapsedReset = late ? looksLikeLateElapsedReset(now, old) : looksLikeElapsedReset(now, old);
  if (!tracking && late && !elapsedReset) {
    clearResetWitness(); waitForRoundClock("old_or_late"); return;
  }
  // A near-zero elapsed read contradicting the still-old countdown is not a reset.
  // Allow a briefly paused full countdown; do not mutate the engine to probe it.
  if (remaining === undefined || remaining <= 1 || !coherentRoundClocks(now, remaining)) {
    clearResetWitness(); waitForRoundClock("countdown_unverified"); return;
  }
  const countdownReset = opening.closedRemaining !== undefined &&
      remaining - opening.closedRemaining > RESET_MIN_DROP;
  if (!tracking && !elapsedReset && !countdownReset) {
    clearResetWitness(); waitForRoundClock("no_reset"); return;
  }
  if (prev === undefined || !contiguous) {
    clearResetWitness();
    opening.resetFirst = opening.resetLast = now;
    opening.resetFirstRemaining = remaining;
    opening.resetCountdownPolls = countdownReset ? 1 : 0;
    return;
  }
  // Only a locally closed round can use frozen samples, and only in the normal
  // opening window. A Live duplicate Start + a frozen coherent pair is not proof.
  // A late first sighting requires a stronger rollback and subsequent progress.
  opening.resetLast = now;
  opening.resetCountdownPolls = countdownReset ? Math.min(6, opening.resetCountdownPolls + 1) : 0;
  const held = roundFinishing && !late && opening.resetCountdownPolls >= 6;
  const advance = now - (opening.resetFirst ?? now);
  const countdownAdvance = (opening.resetFirstRemaining ?? remaining) - remaining;
  const advanceRequired = late ? RESET_LATE_ADVANCE : RESET_ADVANCE;
  const progressing = advance >= advanceRequired &&
    (!(late || !roundFinishing) ||
      (countdownAdvance >= advanceRequired && Math.abs(advance - countdownAdvance) <= 1));
  if (!opening.resetConfirmed && (held || (elapsedReset && progressing))) opening.resetConfirmed = true;
  if (!opening.resetConfirmed) { waitForRoundClock("unconfirmed"); return; }
  return now;
}
function resumeDeferredStart(): Promise<void> | undefined {
  if (endingStage === "effects" && !opening.deferredStart) {
    watchFinalProgress();
    return;
  }
  const observed = endingStage === "observed";
  if (endingStage === "effects" && opening.deferredStart) {
    if (observeRoundReset() !== undefined) {
      acceptEngineEnd(true);
      return commitRoundStart();
    }
    const ready = opening.dispatchReady;
    if (ready && !shouldHoldEndPresentation())
      return requestEngineEnd(ready.epoch);
    return;
  }
  if (!observed && endingStage !== "returned" && endingStage !== "exception" && endingStage !== "unverified") return;
  const now = observeRoundReset();
  if (now === undefined || !opening.deferredStart) return;
  if (!observed) {
    if (opening.startGraceAt === undefined || now < opening.startGraceAt) opening.startGraceAt = now;
    const graceExpired = now - opening.startGraceAt >= 2 || ++opening.startGraceTicks >= 120;
    if (!graceExpired) return;
    roundFault("start_without_end_event_" + initialEpoch);
  }
  return commitRoundStart();
}
function commitRoundStart() {
  opening.deferredStart = false;
  return startNextRound().catch(() => roundFault("start_grace_fault"));
}
function suspectLiveRollover(now: number, remaining: number | undefined) {
  // Pause writes if either clock looks reset, even before the pair agrees. An
  // inconclusive read alone (especially a missing elapsed) never permits start.
  return !Number.isFinite(now) || now < 0 ||
    (now <= RESET_OPEN_WINDOW && looksLikeElapsedReset(now, opening.closedAt)) ||
    (remaining !== undefined && opening.closedRemaining !== undefined &&
      remaining > opening.closedRemaining + RESET_MIN_DROP);
}
function deferBoundaryLifecycle(run: () => void) {
  if (roundFinishing || (!opening.liveStartSeen && !opening.pendingEngineEnd)) return false;
  // An already queued event must not be overtaken by a new callback between
  // a clock rebound and the next global poll (e.g. old Leave vs same-ID Join).
  if (opening.deferredLifecycle.length === 0 && opening.resetLast === undefined &&
      !suspectLiveRollover(teamTime(), boundaryRemaining())) return false;
  // Preserve event order if it is merely a bad sample. Never apply old lives to
  // a new engine scoreboard; closeRound discards this epoch-owned queue on reset.
  if (opening.deferredLifecycle.length < 512) opening.deferredLifecycle.push(run);
  else if (!opening.lifecycleOverflow) {
    opening.lifecycleOverflow = true;
    roundFault("boundary_lifecycle_overflow_" + initialEpoch);
  }
  return true;
}
function recoverUnattributedEngineEnd() {
  if (!opening.liveStartSeen && !opening.pendingEngineEnd) return false;
  const now = teamTime(), remaining = boundaryRemaining();
  if (observeRoundReset(now, remaining) !== undefined && opening.liveStartSeen) {
    acceptEngineEnd(true);
    void commitRoundStart();
    return true;
  }
  return opening.resetLast !== undefined || suspectLiveRollover(now, remaining);
}
function replayBoundaryLifecycle() {
  const state = opening, epoch = initialEpoch;
  if (state.deferredLifecycle.length === 0) return;
  for (const run of state.deferredLifecycle.splice(0)) {
    if (state !== opening || epoch !== initialEpoch || roundFinishing) return;
    roundStep("boundary_lifecycle_replay", run);
  }
}
// Isolated Hagental timing research only. Wall-clock elapsed, not CPU or network.
// No SDK reads, no changes to existing game-time scheduler or diagnostic cadence.
type HagentalStageTiming = { due:number; attempted:number; valid:number; invalid:number;
  zero:number; sum:number; max:number; thrown:number; next:number };
class HagentalTiming {
  private rows: HagentalStageTiming[] = [];
  private since = -1;
  private discarded = 0;
  private lostReports = 0;
  constructor() { this.reset(); }
  reset() {
    this.rows = [0,1].map(() => ({due:0,attempted:0,valid:0,invalid:0,zero:0,sum:0,max:0,thrown:0,next:0}));
    this.since = -1;
    this.discarded = 0;
    this.lostReports = 0;
  }
  private wall(): number {
    try { const v = Date.now(); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }
  }
  measure(stage: number, now: number, action: () => void) {
    let row: HagentalStageTiming | undefined;
    let start = NaN;
    try {
      if (this.since < 0) this.since = now;
      if (now < this.since || now < this.rows[stage].next - 2) {
        this.discarded++;
        this.rows = [0,1].map(() => ({due:0,attempted:0,valid:0,invalid:0,zero:0,sum:0,max:0,thrown:0,next:now}));
        this.since = now;
      }
      const r = this.rows[stage];
      r.due++;
      if (now >= r.next) {
        row = r;
        r.attempted++;
        r.next = now + 2;
        start = this.wall();
      }
    } catch { row = undefined; }
    let completed = false;
    try { action(); completed = true; }
    finally {
      if (row) {
        try {
          const end = this.wall(), elapsed = end - start;
          if (!completed) row.thrown++;
          if (!Number.isFinite(elapsed) || elapsed < 0) row.invalid++;
          else {
            row.valid++;
            if (elapsed === 0) row.zero++;
            row.sum += elapsed;
            row.max = Math.max(row.max, elapsed);
          }
        } catch {}
      }
    }
  }
  flush(now: number) {
    if (this.since < 0 || now < this.since + 30) return;
    try {
      const stats = this.rows.map(r => [r.due,r.attempted,r.valid,r.invalid,r.zero,r.sum,r.max,r.thrown]);
      console.log("[HCTIME] "+JSON.stringify({from:this.since,to:now,stage:["audit","hq"],stats,discarded:this.discarded,lostReports:this.lostReports}));
      this.lostReports = 0;
      this.discarded = 0;
    } catch { this.lostReports++; }
    finally {
      for (const r of this.rows) {
        r.due=r.attempted=r.valid=r.invalid=r.zero=r.sum=r.max=r.thrown=0;
      }
      this.since = now;
    }
  }
}
const hagentalTiming = new HagentalTiming();
export function OngoingGlobal() {
  if (roundFinishing) return roundStep("resume_round", resumeDeferredStart);
  if (recoverUnattributedEngineEnd()) return;
  replayBoundaryLifecycle();
  if (roundFinishing) return;
  roundStep("leave_roster", pollPlayerLeaves);
  if (roundFinishing) return;
  let eventNum = 0;
  OngoingGlobal_Initialise(modlib.getGlobalCondition(eventNum++));
  lateWatch();
  openingHudTick();
  if (opening.phase !== "live") return;
  tickets.retryScores();
  const now = teamTime();
  try {
    if (!Number.isFinite(now) || now < 0) {
      if (!opening.liveClockFault) roundFault("live_clock_unavailable_" + initialEpoch);
      opening.liveClockFault = true;
      return; // finally still checks ticket exhaustion independently
    }
    opening.liveClockFault = false;
    void OngoingGlobal_Update_Score_and_Time(modlib.getGlobalCondition(eventNum++)).catch(() =>
      roundFault("periodic_wait")
    );
    void OngoingGlobal_Update_Score_and_Time1(modlib.getGlobalCondition(eventNum++)).catch(() =>
      roundFault("periodic_wait")
    );
    ++eventNum; // reserve P3 slot 3 without the old modulo edge
    if (pressure.active && mod.GetVariable(GameOngoingGlobalVar)) {
      rememberLiveClock(now);
      pressure.tick(now);
      updateRoundGauges(now);
      squadScores.tick(now);
      slTick(now);
      if (hagentalAudit.map) {
        if (now >= hagentalAudit.due) hagentalTiming.measure(0, now, () => cAuditTick(now));
        else cAuditTick(now);
        if (now >= hqDue) hagentalTiming.measure(1, now, () => roundStep("hq_marker", () => tickHqMarkers(now)));
        else roundStep("hq_marker", () => tickHqMarkers(now));
        hagentalTiming.flush(now);
      } else {
      cAuditTick(now);
      roundStep("hq_marker", () => tickHqMarkers(now));
      }
      if (now >= mixDue) {
        mixPoll(now);
        tickets.b20Sample("P");
        if (!OngoingGlobal_End_Game_Condition() && mixLastTick === Math.round(now * 10))
          mixSend(tickets.b20Stage(now));
      }
    }
  } finally {
    try {
      if (!roundFinishing && OngoingGlobal_End_Game_Condition())
        void OngoingGlobal_End_Game_Action().catch(() => roundFault("end_read"));
    } catch {
      noteEndRead();
    }
  }
  if (roundFinishing) return;
  eventNum = 5;
  roundStep("voice_time", () => OngoingGlobal_VO_Low_Time(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_winning", () => OngoingGlobal_VO_Winning(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_winning", () => OngoingGlobal_VO_Winning1(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_tickets", () => OngoingGlobal_VO_Low_Tickets(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_tickets", () => OngoingGlobal_VO_Low_Tickets1(modlib.getGlobalCondition(eventNum++)));
}
// Only an explicit start can reopen a round. Coalesce repeats during teardown.
export async function OnGameModeStarted() {
  if (roundFinishing || endingStage !== "none") {
    if (!opening.deferredStart) {
      opening.deferredStart = true;
      opening.startGraceAt = undefined;
      roundFault("start_deferred_" + initialEpoch);
    }
    // Intent only. Event duplication is not a distinct global clock sample.
    return;
  }
  if (initialStarted && (opening.guardUntaggedEnd || opening.phase === "live")) {
    // Remember intent in either callback order. Neither event can prove a reset.
    opening.liveStartSeen = true;
    return;
  }
  await startNextRound();
}
async function startNextRound() {
  if (initialStarted) return;
  if (roundFinishing) {
    roundFault("next_round_" + initialEpoch + "_after_" + endingStage);
    ++initialEpoch;
    opening = newOpening();
    // Even an acknowledged previous round can produce a duplicate untagged End.
    opening.guardUntaggedEnd = true;
    lateUnlocks.clear();
    endingStage = "none";
    endReadFailures = 0;
  }
  roundFinishing = false;
  opening.requested = true;
  readyAttackClosed = false;
  assaultReadFault = false;
  roundStep("squad_reset", () => squadScores.reset());
  resetHqMarkers();
  hagentalTiming.reset();
  resetBotExport();
  roundStep("classes", mixReset);
  playerScores.resetLives();
  takeInitialRoster();
  ammoResupplyLastUsedByPlayerId.clear();
  roundStep("ammo", enableAmmoResupplyVFX);
  await OnGameModeStarted_Mode_Setup_Action();
}
export function OnGameModeEnding() {
  if (endingStage === "observed") return;
  if ((endingStage !== "effects" && endingStage !== "none") ||
      (!opening.guardUntaggedEnd && !opening.liveStartSeen &&
        !(endingStage === "effects" && shouldHoldEndPresentation()))) {
    acceptEngineEnd();
    return;
  }
  if (!roundFinishing) {
    const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
    // During a possible clock rollover, a zero can be the new engine's
    // uninitialized score. No ticket proof can override that boundary.
    const pendingReset = opening.resetLast !== undefined ||
      (now <= RESET_OPEN_WINDOW && looksLikeElapsedReset(now, old)) ||
      ((opening.pendingEngineEnd || opening.liveStartSeen) && suspectLiveRollover(now, remaining));
    if (!pendingReset && opening.phase === "live" &&
        (!opening.guardUntaggedEnd || corroboratesCurrentEnd(remaining, now))) {
      acceptEngineEnd();
      return;
    }
    if (!pendingReset && remaining !== undefined && (old === undefined || now >= old - RESET_MIN_DROP) &&
        coherentRoundClocks(now, remaining)) {
      rememberRoundElapsed(now);
      opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
    }
  }
  // The SDK provides no round ID. An isolated End or a repeated End cannot
  // cancel the current live round or a not-yet-dispatched scripted End.
  if (!opening.pendingEngineEnd) roundFault("end_unattributed_" + initialEpoch);
  opening.pendingEngineEnd = true;
}
function acceptEngineEnd(boundaryAlreadyFresh = false) {
  resultScreenAudit("accepted_end", boundaryAlreadyFresh, true);
  roundFault((boundaryAlreadyFresh ? "ending_clock_recovered_" : "ending_event_") + initialEpoch +
    "_after_" + endingStage);
  if (endingStage === "none" || endingStage === "effects" || endingStage === "unverified")
    roundFault("engine_end_without_verified_dispatch_" + initialEpoch);
  endingStage = "observed";
  if (!roundFinishing) {
    // The old match cannot be settled against a newly reset engine scoreboard.
    if (!boundaryAlreadyFresh) {
      roundStep("settlement", () => tickets.settlePendingDeaths());
      tickets.retryScores();
    }
    closeRound(boundaryAlreadyFresh);
  }
  if (!boundaryAlreadyFresh) {
    if (tickets.b20Active) roundStep("diagnostic_end", () => tickets.b20Sample("E"));
    // A scripted close may have deferred the final export pending score
    // confirmation. An engine-originated close still releases it once.
    roundStep("send_end", () => mixSend(8));
  }
  // A pending start is evaluated by the next global poll, never by an end callback.
}

// A position, Team 1 target, Team 2 target. Aftermath and Metro share a map enum.
// HQ affiliation comes from the layout, not the point ID (reversed on Abbasid and Eastwood).
const hqLayouts = [
  [[-174.942, 64.81074, -26.5188], [-295.16337, 66.7635, 64.54155], [151.07037, 62.3608, -56.69695]], // Abbasid
  [[-570.7238, 53.9695, -143.9811], [-667.37688, 55.6149, -149.43272], [-542.74911, 60.6287, 37.68698]], // Aftermath
  [[-152.854, 137.613, 160.565], [-282.997, 130.816, 113.216], [256.036, 139.705, 450.086]], // Capstone
  [[-173.066, 233.0919, 0.47342], [-418.24056, 226.719, 115.3314], [332.61387, 240.308, -142.36307]], // eastwood
  [[631.53, 75.3772, 196.612], [591.97811, 69.7733, 115.90423], [899.71416, 77.1742, 151.1372]], // Iberian
  [[-117.91542, 220.7489, -2.21501], [-173.20027, 218.09357, -10.58247], [207.37691, 214.41977, 15.65355]], // Metro
  [[-1.62815, 54.94047, 290.0548], [115.72425, 49.89939, -109.04838], [-178.97905, 50.10355, 486.95095]], // Paradise
  [[45.95728, 64.90135, 164.90289], [135.72514, 65.08466, 235.95115], [-54.60521, 64.25591, -42.90897]], // Plaza
];
type HqPosition = {x:number; y:number; z:number};
let hqTargets: HqPosition[] | undefined;
function findHqTargets(): HqPosition[] | undefined {
  if (mod.IsCurrentMap(mod.Maps.Subsurface)) return hqStations;
  const a = mod.GetCapturePoint(200);
  if (!mod.IsValid(a)) return;
  const pos = mod.GetObjectPosition(a);
  for (const [[x,y,z], t1, t2] of hqLayouts) {
    if (mod.DistanceBetween(pos,mod.CreateVector(x,y,z)) <= 2)
      return [t1,t2].map(([x,y,z]) => ({x,y,z}));
  }
  return;
}
// Only Hagental uses named targets and a runtime fallback.
const hqStations = [
  { id: 998, x: -246.6, y: 64.085, z: 95.8, yaw: -Math.PI/4 },
  { id: 999, x: 269.8, y: 66.015, z: -126.4, yaw: 3*Math.PI/4 }
];
// Keep the locator short at range. Close to the mannequin, explain the ticket rule
// before the player presses Interact. Capacity is still checked on the real request.
function hqTicketHint(side: number, distance: number) {
  if (distance <= 4) {
    try {
      const gap = tickets.scoreForSide(side) - tickets.scoreForSide(3 - side);
      return gap > 0 ? "lead" : gap < 0 ? "behind" : "tie";
    } catch {}
  }
  return "locator";
}
const hqMarks = new Map<number, {player: mod.Player; side: number; icon: mod.WorldIcon; hint?: string}>();
let hqDue = 0, hqAttempts = 0;
const hqReady = new Set<number>();
function removeHqMark(id: number) {
  const m = hqMarks.get(id);
  if (!m) return;
  hqMarks.delete(id);
  try { teamHint("TOKAI_HQ_" + id, m.player); } catch {}
  try { mod.EnableWorldIconText(m.icon,false); mod.EnableWorldIconImage(m.icon,false); } catch {}
  try { mod.UnspawnObject(m.icon); } catch {}
}
function resetHqMarkers() {
  for (const id of hqMarks.keys()) removeHqMark(id);
  hqDue = hqAttempts = 0;
  hqReady.clear();
  hqTargets = undefined;
}
function tickHqMarkers(now: number) {
  if (now < hqDue) return;
  hqDue = now + .4;
  if (!hqTargets) hqTargets = findHqTargets();
  if (!hqTargets) { hqDue = now + 2; return; }
  if (hqTargets === hqStations && hqAttempts < 3) {
    hqAttempts++;
    for (const s of hqStations) {
      if (hqReady.has(s.id)) continue;
      try {
        const point = mod.GetInteractPoint(s.id);
        if (!mod.IsValid(point)) {
          if (hqAttempts === 3) console.log("[HQ20] point missing "+s.id);
          continue;
        }
        mod.EnableInteractPoint(point,true);
        const obj = mod.GetSpatialObject(s.id+3000);
        if (mod.IsValid(obj)) {
          hqReady.add(s.id);
          console.log("[HQ20] static "+s.id);
        }
      } catch { if (hqAttempts === 3) console.log("[HQ20] lookup error "+s.id); }
      if (!hqReady.has(s.id) && hqAttempts === 3) {
        try {
          const raw = mod.SpawnObject(mod.RuntimeSpawn_Common.MannequinRotation_01,
            mod.CreateVector(s.x,s.y,s.z),mod.CreateVector(0,s.yaw,0));
          console.log("[HQ20] fallback "+s.id+" result="+raw);
        } catch { console.log("[HQ20] spawn error "+s.id); }
      }
    }
  }
  const visible = new Set<number>();
  for (const [id,life] of playerScores.lifeEntries()) {
    const p = life.player;
    try {
      if (life.held || life.death || !mod.IsPlayerValid(p) ||
          mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true ||
          mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)!==false) continue;
      const side = initialTeam(p), s = hqTargets[side-1];
      if (!s) continue;
      const distance = mod.DistanceBetween(mod.GetObjectPosition(p),mod.CreateVector(s.x,s.y,s.z));
      if (!(distance <= 20)) continue;
      const hint = hqTicketHint(side,distance);
      let mark = hqMarks.get(id);
      if (!mark || mark.side!==side || !mod.Equals(mark.player,p)) {
        removeHqMark(id);
        const raw = mod.SpawnObject(mod.RuntimeSpawn_Common.WorldIcon,
          mod.CreateVector(s.x,s.y+2.25,s.z),mod.CreateVector(0,0,0));
        const icon: mod.WorldIcon = typeof raw==="number" ? mod.GetWorldIcon(raw) : raw;
        mark = {player:p,side,icon};
        hqMarks.set(id,mark);
        mod.SetWorldIconOwner(icon,p);
        mod.SetWorldIconImage(icon,mod.WorldIconImages.SquadPing);
        mod.SetWorldIconColor(icon,mod.CreateVector(1,.8,.05));
        mod.EnableWorldIconImage(icon,true);
        console.log("[HQ20] marker team="+side);
      }
      if (mark.hint !== hint) {
        const label = hint === "lead" ? mod.Message(mod.stringkeys.hq_lead)
          : hint === "tie" ? mod.Message(mod.stringkeys.hq_tied)
          : hint === "behind" ? mod.Message(mod.stringkeys.hq_behind)
          : mod.Message(mod.stringkeys.hq_change_team);
        // World-space text can leave the screen precisely where E is available.
        const near = hint !== "locator";
        teamHint("TOKAI_HQ_" + id, p, near ? label : undefined, true);
        if (!near) mod.SetWorldIconText(mark.icon,label);
        mod.EnableWorldIconText(mark.icon,!near);
        if (near) moveLog(id,"hq_hint",{side,hint,distance});
        mark.hint = hint;
      }
      visible.add(id);
    } catch { removeHqMark(id); }
  }
  for (const id of hqMarks.keys()) if (!visible.has(id)) removeHqMark(id);
}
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
type RosterOwner = { player: mod.Player };
type RosterLeave = { owner: RosterOwner; misses: number };
type RosterChange = { tries: number; events: { player: mod.Player; run: () => void }[] };
const rosterOwners = new Map<number, RosterOwner>(),
  pendingRosterLeaves = new Map<number, RosterLeave>(),
  pendingRosterChanges = new Map<number, RosterChange>();
let rosterPollAt: number | undefined, rosterPollTicks = 0;
function sameRosterPlayer(a: mod.Player, b: mod.Player): boolean | undefined {
  if (a === b) return true;
  try {
    const eq = mod.Equals(a, b);
    if (typeof eq === "boolean") return eq;
  } catch {}
}
function obsoleteRosterActor(player: mod.Player, departed?: ReadonlySet<number>) {
  if (player == null || (!rosterOwners.size && !departed?.size)) return false;
  try {
    const id = mod.GetObjId(player);
    const owner = rosterOwners.get(id);
    // Only HQ and supply pass the confirmed departures. A new registration
    // (including a Deploy before Join) takes precedence over an old departure.
    return owner ? sameRosterPlayer(owner.player, player) === false : departed?.has(id) === true;
  } catch { return false; }
}
function readLeaveRoster(): Map<number, mod.Player> | undefined {
  try {
    const roster = mod.GetAllPlayers(), count = mod.CountOf(roster);
    if (!Number.isInteger(count) || count < 0 || count > 256) return;
    const seen = new Map<number, mod.Player>();
    for (const i of portalIndices(count)) {
      const p = portalValue<mod.Player>(roster, i);
      // Do not mistake invalid/missing rows (or an SDK exception) for absence.
      if (mod.IsPlayerValid(p) !== true) return;
      const id = mod.GetObjId(p);
      if (!Number.isInteger(id) || id < 0 || seen.has(id)) return;
      seen.set(id, p);
    }
    return seen;
  } catch { return; }
}
function lookupRosterOwner(id: number): mod.Player | undefined {
  try {
    const p = mod.GetPlayer(id);
    if (p != null && mod.IsPlayerValid(p) === true && mod.GetObjId(p) === id) return p;
  } catch {} // this lookup supplies only positive evidence
}
function corroboratedRosterOwner(id: number, roster: Map<number, mod.Player> | undefined) {
  const listed = roster?.get(id), direct = lookupRosterOwner(id);
  if (listed && direct && sameRosterPlayer(listed, direct) !== true) return;
  return listed ?? direct;
}

function resetRoster() {
  pendingRosterLeaves.clear();
  pendingRosterChanges.clear();
  rosterOwners.clear();
  rosterPollAt = undefined;
  rosterPollTicks = 0;
}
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
  const owner = rosterOwners.get(id);
  // Both callers have already corroborated the incoming player. Keep that proof
  // if the direct lookup goes missing between adoption and replayed Deploy.
  if (owner && owner.player === player && squadScores.squadDeparted.has(id)) squadScores.join(player, id);
  for (const event of queued?.events ?? [])
    if (sameRosterPlayer(event.player, player) === true) roundStep("roster_owner_replay", event.run);
  // Replay all lifecycle events, including Join after Deploy, before settlements.
  if (queued && owner && rosterOwners.get(id) === owner)
    playerScores.commitAwards(queued, id, owner);
}
function rememberRosterOwner(id: number, player: mod.Player, run: () => void) {
  if (!Number.isInteger(id) || id < 0) return false;
  const old = rosterOwners.get(id);
  if (old === undefined && !pendingRosterChanges.has(id)) {
    rosterOwners.set(id, { player });
    return true;
  }
  if (old && sameRosterPlayer(old.player, player) === true) return true;
  try { contributionAudit.invalidate(id); } catch {}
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
  forgetTeamClaim(eventNumber,owner.player);
  try { contributionAudit.retire(eventNumber); } catch {}
  tickets.settlePendingDeaths(eventNumber, undefined, true, true);
  dropOobUi(eventNumber);
  const late = lateSlots.get(eventNumber);
  if (late) lateFinish(late, "left");
  const manual = manualSlots.get(eventNumber);
  if (manual && sameRosterPlayer(manual.player, owner.player) === true) releaseTeamGate(manual, "left");
  lateUnlocks.delete(eventNumber); // no retry against a replacement with the same ID
  squadScores.leave(eventNumber);
  tickets.b20Leave(eventNumber);
  mixSeen.delete(eventNumber);
  mixLast.delete(eventNumber);
  playerScores.endLife(eventNumber);
  seenAt.delete(eventNumber);
  joinAt.delete(eventNumber);
  deploymentAudit.delete(eventNumber);
  if (collectingRoster) leftOpening.add(eventNumber);
  teamCancel(eventNumber, "left");
  initialSlots.delete(eventNumber);
  manualSlots.delete(eventNumber);
  manualReadback.delete(eventNumber);
  lateSlots.delete(eventNumber);
  enrolledIds.delete(eventNumber);
  earlyLife.delete(eventNumber);
  ammoResupplyLastUsedByPlayerId.delete(eventNumber);
  supplyUsed.delete(eventNumber);
}
export function OnCapturePointCaptured(eventCapturePoint: mod.CapturePoint) {
  if (deferBoundaryLifecycle(() => OnCapturePointCaptured(eventCapturePoint))) return;
  const eventInfo = { eventCapturePoint };
  let eventNum = 0;
  void OnCapturePointCaptured_On_Capture(
    modlib.getCapturePointCondition(eventCapturePoint, eventNum++),
    eventInfo
  ).catch(() => roundFault("capture_action"));
}
export function OnCapturePointLost(eventCapturePoint: mod.CapturePoint) {
  if (deferBoundaryLifecycle(() => OnCapturePointLost(eventCapturePoint))) return;
  const eventInfo = { eventCapturePoint };
  let eventNum = 1;
  void OnCapturePointLost_Neutralised_Capturepoint(
    modlib.getCapturePointCondition(eventCapturePoint, eventNum++),
    eventInfo
  ).catch(() => roundFault("loss_action"));
}
export function OnPlayerEnterCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
  const eventInfo = { eventPlayer, eventCapturePoint };
  const life = playerScores.life(eventPlayer);
  if (
    life &&
    !life.held &&
    mod.GetVariable(GameOngoingGlobalVar) &&
    isRuntimeSoldierAvailable(eventPlayer) &&
    mod.GetSoldierState(eventPlayer, mod.SoldierStateBool.IsAlive)
  )
    life.point = mod.GetObjId(eventCapturePoint);
  let eventNum = 10;
  OnPlayerEnterCapturePoint_CapturePoint_UI(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerExitCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
  const eventInfo = { eventPlayer, eventCapturePoint };
  const life = playerScores.life(eventPlayer);
  if (life && life.point === mod.GetObjId(eventCapturePoint)) life.point = undefined;
  let eventNum = 12;
  OnPlayerExitCapturePoint_Remove_CapturePoint_UI(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
}
export async function OnPlayerInteract(eventPlayer: mod.Player, eventInteractPoint: mod.InteractPoint) {
  const point = mod.GetObjId(eventInteractPoint);
  // An old callback must not claim a new occupant's cooldown or first-life record.
  if ((point === 998 || point === 999 || point === AMMO_RESUPPLY_INTERACT_ID) &&
      obsoleteRosterActor(eventPlayer, squadScores.squadDeparted)) return;
  if (point === 998 || point === 999) {
    manualTeamInput(eventPlayer, point, "E_entry");
    rememberFirstLife(eventPlayer, false);
    if (initialSlots.size || lateSlots.size) interruptInitial(eventPlayer);
  }
  if (mod.GetVariable(GameOngoingGlobalVar) && point === AMMO_RESUPPLY_INTERACT_ID) {
    void resupplyPlayerAmmo(eventPlayer);
    return;
  }
  const eventInfo = { eventPlayer, eventInteractPoint };
  let eventNum = 13;
  await OnPlayerInteract_Team_Switcher_and_Repel_Logic(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
}
export function OnPlayerEnterAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
  const eventInfo = { eventPlayer, eventAreaTrigger };
  let eventNum = 14;
  OnPlayerEnterAreaTrigger_EnterArea(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
  OnPlayerEnterAreaTrigger_Area_Trigger(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerExitAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
  const eventInfo = { eventPlayer, eventAreaTrigger };
  OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}
async function OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo: any) {
  const point = mod.GetObjId(eventInfo.eventInteractPoint);
  if (point === 998 || point === 999) {
    if (mod.GetVariable(EnableTeamSwitchingGlobalVar)) await manualTeamSwitch(eventInfo.eventPlayer, point);
    else manualTeamInput(eventInfo.eventPlayer, point, "E_denied", "disabled");
    return;
  }
  if (
    mod.And(
      mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventInteractPoint), 700),
      mod.LessThan(mod.GetObjId(eventInfo.eventInteractPoint), 750)
    )
  ) {
    RepelLogic(
      mod.Divide(
        mod.DistanceBetween(
          mod.GetObjectPosition(eventInfo.eventPlayer),
          mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50)))
        ),
        8
      ),
      eventInfo
    );
  }
}
async function OnPlayerInteract_Team_Switcher_and_Repel_Logic(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo);
}
export function OnVehicleDestroyed(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "destroyed");
  apcDestroyed(eventVehicle);
}
export function OnVehicleSpawned(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "spawned");
}
export async function OnPlayerExitVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
}
export async function OnPlayerEnterVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  slInterrupt(eventPlayer, "vehicle");
}
export function OnSpawnerSpawned(eventPlayer: mod.Player, eventSpawner: mod.Spawner) {
}
export function OnAIMoveToRunning(eventPlayer: mod.Player) {
}
export async function OnAIMoveToFailed(eventPlayer: mod.Player) {
}
export async function OnAIMoveToSucceeded(eventPlayer: mod.Player) {
}
let mixLast = new Map<number, { life: ScoreLife; x: number; y: number; z: number }>(),
  mixDue = 30;
function resetBotSamples() {
  mixLast.clear();
  mixDue = 30;
}
// Session budget shared with artillery. Reserve the last attempt for round end.
let mixExported = false,
  mixExportAttempts = 0,
  mixLastTick = -1,
  mixStage = 0,
  mixSentTick = -1;
function resetBotExport() {
  hagentalAudit = new HagentalAudit();
  mixExported = false;
  mixLastTick = -1;
  mixStage = 0;
  mixSentTick = -1;
}
function mixSend(stage: number) {
  if (((readyAttackClosed || !pressure.active) && !(stage === 8 && mixExported)) ||
      stage <= mixStage || mixExportAttempts >= (stage === 8 ? 8 : 7))
    return;
  mixStage = stage;
  try { shuffleAudit.deployReport(true); } catch {}
  if (stage !== 8 && mixSentTick >= 0 && mixSentTick === mixLastTick) return;
  mixSentTick = mixLastTick;
  ++mixExportAttempts;
  try {
    console.log(
      "[P3B20-TX] " + JSON.stringify({ r: tickets.b20Round, n: tickets.b20N, s: stage, i: mixExportAttempts })
    );
  } catch {}
  try {
    mod.SendPortalLogToAdmin();
  } catch {
    try {
      console.log("[P3CLASS-EXPORT-FAILED]");
    } catch {}
  }
}
function mixFinish(send = true) {
  if (mixExported || readyAttackClosed || !pressure.active) return;
  mixExported = true;
  cAuditTick(mod.GetMatchTimeElapsed(), true);
  tickets.b20Sample("E");
  if (send) mixSend(8);
}
function mixPoll(now: number, final = false) {
  if (!Number.isFinite(now) || (!final && now < mixDue) || readyAttackClosed || !pressure.active) return;
  mixDue = (Math.floor(now / 30) + 1) * 30;
  mixLastTick = Math.round(now * 10);
}

let areaTx = -1,
  areaSends = 0;
function resetArtilleryLog() {
  areaTx = -1;
  areaSends = 0;
}
function scheduleArtilleryLog(t: number) {
  if (areaTx < 0) areaTx = t + 5;
}
function sendArtilleryLog(t: number, limit: number) {
  if (areaTx < 0 || t < areaTx || areaSends >= limit) return;
  if (readyAttackClosed || !pressure.active || mixExportAttempts >= 7) return;
  if (mixSentTick >= 0 && t - mixSentTick / 10 < 8) {
    areaTx = mixSentTick / 10 + 8;
    return;
  }
  const next = Math.ceil(t / 30) * 30;
  if (tickets.b20Stage(next) > mixStage && next - t < 5) {
    areaTx = next + 8;
    return;
  }
  areaTx = -1;
  areaSends++;
  mixExportAttempts++;
  mixSentTick = Math.round(t * 10);
  slLog("art_tx", { i: mixExportAttempts, areaSends });
  mod.SendPortalLogToAdmin();
}

// Dev37 Hagental only. Coordinates relative to flag 202, identical in both layouts.
type CTrack = { life: ScoreLife; side: number; x: number; z: number; t: number;
  ax: number; az: number; since: number; stalled: boolean };
class HagentalAudit {
  due = 0;
  report = 0;
  map = false;
  last = -1;
  owner = -1;
  changes = 0;
  errors = 0;
  seq = 0;
  held = [0, 0, 0];
  tracks = new Map<number, CTrack>();
  // T1 then T2: west, east, north, south, sand A, sand B, other.
  entries = Array(14).fill(0) as number[];
  unique = this.entries.map(() => new Set<number>());
  stalls = Array(8).fill(0) as number[];
  seconds = Array(8).fill(0) as number[];
  gate(x: number, z: number, nx: number, nz: number) {
    // Last crossed plane selects the actual edge for diagonal approaches.
    const tx = Math.abs(x) > 9.55 ? (Math.sign(x)*9.55-x)/(nx-x) : -1;
    const tz = Math.abs(z) > 11.45 ? (Math.sign(z)*11.45-z)/(nz-z) : -1;
    if (tx > tz) {
      const s = Math.sign(x), offset = (z + tx*(nz-z))*s;
      return offset >= 5.99 && offset <= 8.99 ? (s < 0 ? 0 : 1) : 6;
    }
    const s = Math.sign(z), offset = (x + tz*(nx-x))*s;
    if (offset >= -5.46 && offset <= -2.38) return s < 0 ? 2 : 3;
    return offset >= 5.38 && offset <= 8.1 ? (s < 0 ? 4 : 5) : 6;
  }
  move(id: number, life: ScoreLife, side: number, x: number, z: number, t: number) {
    const p = this.tracks.get(id);
    if (!p || p.life !== life || p.side !== side || t-p.t > 1 || t<=p.t ||
        Math.hypot(x-p.x,z-p.z)>10*(t-p.t)+0.5) {
      this.tracks.set(id,{life,side,x,z,t,ax:x,az:z,since:t,stalled:false});
      return;
    }
    const dx=Math.abs(x)-9.55, dz=Math.abs(z)-11.45;
    if (dx<=0 && dz<=0 && (Math.abs(p.x)>9.55 || Math.abs(p.z)>11.45)) {
      const g=side*7+this.gate(p.x,p.z,x,z);
      this.entries[g]++;
      this.unique[g].add(id);
    }
    const edge=side*4+(dx>dz ? (x<0?0:1) : (z<0?2:3));
    if (Math.abs(Math.max(dx,dz))>2 || Math.hypot(x-p.ax,z-p.az)>1.5) {
      p.ax=x; p.az=z; p.since=t; p.stalled=false;
    } else if (t-p.since>=10) {
      if (!p.stalled) {
        p.stalled=true;
        this.stalls[edge]++;
        this.seconds[edge]+=t-p.since;
        if (this.stalls[edge]<=8) console.log("[HC-STOP] "+JSON.stringify([Math.round(t),edge,Math.round(x),Math.round(z)]));
      } else this.seconds[edge]+=t-p.t;
    }
    p.x=x; p.z=z; p.t=t;
  }
  sample(t: number, end=false) {
    if (t<this.due && !end) return;
    this.due=t+0.45;
    if (!this.map) {
      this.map=mod.IsCurrentMap(mod.Maps.Subsurface)===true;
      if (!this.map) { this.due=t+10; return; }
    }
    const alive=[0,0], inside=[0,0];
    let human=0, owner=-1, progress=-1;
    try {
      const point=mod.GetCapturePoint(202), team=mod.GetCurrentOwnerTeam(point);
      owner=mod.Equals(team,mod.GetTeam(1))?1:mod.Equals(team,mod.GetTeam(2))?2:
        mod.Equals(team,mod.GetTeam(0))?0:-1;
      progress=Math.round(100*mod.GetCaptureProgress(point));
    } catch { this.errors++; }
    const changed=owner!==this.owner;
    if (this.last>=0 && this.owner>=0 && t-this.last<=1.5) this.held[this.owner]+=t-this.last;
    if (changed && this.owner>=0 && owner>=0) this.changes++;
    this.last=t; this.owner=owner;
    for (const [id,life] of playerScores.lifeEntries()) {
      try {
        const p=life.player;
        if (life.held || life.death || !mod.IsPlayerValid(p) ||
            mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true) continue;
        if (mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)!==true) {human++;continue;}
        const side=initialTeam(p)-1;
        if (side<0) continue;
        alive[side]++;
        const v=mod.GetObjectPosition(p), x=mod.XComponentOf(v)-12.9596, z=mod.ZComponentOf(v)+8.0211;
        if (!(Math.abs(x)<=19 && Math.abs(z)<=21 && Math.abs(mod.YComponentOf(v)-65)<5)) continue;
        if (Math.abs(x)<=9.55 && Math.abs(z)<=11.45) inside[side]++;
        this.move(id,life,side,x,z,t);
      } catch { this.errors++; }
    }
    for (const [id,p] of this.tracks) if(p.t!==t) this.tracks.delete(id);
    if (changed || t>=this.report || end) {
      this.report=(Math.floor(t/15)+1)*15;
      console.log("[HC37] "+JSON.stringify({n:++this.seq,t:Math.round(t*10)/10,end,owner,progress,
        held:this.held.map(Math.round),changes:this.changes,alive,human,inside,
        entries:this.entries,unique:this.unique.map(s=>s.size),stalls:this.stalls,seconds:this.seconds.map(Math.round),errors:this.errors}));
    }
  }
}
let hagentalAudit = new HagentalAudit();
function cAuditTick(t: number, end=false) {
  try { hagentalAudit.sample(t,end); } catch { hagentalAudit.errors++; }
}


// Observation-only, bounded per-round contribution ledger. No SDK reads in
// the ledger; use already-observed roster/pressure and completed award calls.
type CAInput = { id:number; p:mod.Player; side:number; kind:number; witness?:mod.Player; proofOwner?:RosterOwner };
type CARepeat = { id:number; p:mod.Player };
type CABucket = { sec:number; score:number[]; point:number[] };
type CAActor = { alias:number; id:number; owner:RosterOwner; side:number; kind:number;
  last:number; dirty:boolean; left:boolean; gap:number; parts: Map<number,CABucket> };
class ContributionAudit {
  active = false;
  private r = 0;
  private seq = 0;
  private due = 180;
  private last = -1;
  private rows: CAActor[] = [];
  private owners = new Map<RosterOwner,CAActor>();
  private refs = new Map<mod.Player,CAActor>();
  private current = new Map<number,CAActor>();
  private flags = Array.from({length:6},()=>[0,0,0,0]);
  private holes = 0;
  private rejected = 0;
  private overflow = 0;
  private unknownAwards = [0,0,0,0,0,0,0];
  private droppedLogs = 0;
  private normalBytes=0; private finalBytes=0; private skipped=0; private flagSeen=0;
  begin(r:number) {
    this.active=true; this.r=r; this.seq=0; this.due=180; this.last=-1;
    this.rows=[]; this.owners.clear(); this.refs.clear(); this.current.clear();
    this.flags=Array.from({length:6},()=>[0,0,0,0]);
    this.holes=this.rejected=this.overflow=this.droppedLogs=0;
    this.unknownAwards=[0,0,0,0,0,0,0];
    this.normalBytes=this.finalBytes=this.skipped=this.flagSeen=0;
  }
  private bucket(row:CAActor, side:number, kind:number) {
    const s=side===1||side===2?side:0, k=kind===0||kind===1?kind:2, key=s*3+k;
    let slot=row.parts.get(key);
    if(!slot){slot={sec:0,score:[0,0,0,0,0,0,0],point:Array(14).fill(0)};row.parts.set(key,slot);}
    return slot;
  }
  // Existing ownership clock's observation. Unknown/cache gaps are not
  // retroactively credited. Flags 200..205 only; no SDK state changed.
  hold(id:number, side:number, dt:number) {
    if(!this.active||!Number.isFinite(dt)||dt<=0||!Number.isInteger(id)||id<200||id>205)return;
    const s=dt<=16&&(side===0||side===1||side===2)?side:3;
    this.flagSeen|=1<<(id-200);
    this.flags[id-200][s]+=dt;
  }
  invalidate(id:number) {
    if(!this.active)return;
    const row=this.current.get(id); if(row)row.dirty=true;
  }
  retire(id:number) {
    if(!this.active)return;
    const row=this.current.get(id);
    if(row){row.dirty=true;row.left=true;this.current.delete(id);}
  }
  private validAuditIdentity(p:mod.Player,id:number) {
    return Number.isInteger(id)&&id>=0&&mod.IsPlayerValid(p)===true&&mod.GetObjId(p)===id;
  }
  private currentAuditOwner(id:number,owner:RosterOwner) {
    return rosterOwners.get(id)===owner&&!pendingRosterLeaves.has(id)&&!pendingRosterChanges.has(id);
  }
  private currentAuditRow(row:CAActor) {
    return !row.left&&!row.dirty&&this.current.get(row.id)===row&&this.owners.get(row.owner)===row&&
      this.currentAuditOwner(row.id,row.owner);
  }
  private awardActor(p:mod.Player):CAActor|undefined {
    try {
      const fast=this.refs.get(p);
      // A sampled reference belongs only to its current owner generation.
      // Do not retry a rejected cached identity by reusable ID.
      if(fast) {
        if(!this.currentAuditRow(fast)||!this.validAuditIdentity(p,fast.id)||
          (p!==fast.owner.player&&(!this.validAuditIdentity(fast.owner.player,fast.id)||sameRosterPlayer(fast.owner.player,p)!==true)))return;
        return fast;
      }
      if(mod.IsPlayerValid(p)!==true)return;
      const id=mod.GetObjId(p);
      if(!Number.isInteger(id)||id<0)return;
      const row=this.current.get(id);
      if(!row||!this.currentAuditRow(row))return;
      const owner=row.owner.player;
      // At most one current candidate, one SDK comparison. No roster scan or
      // persistent map growth for arbitrary award callbacks.
      if(owner!==p&&(!this.validAuditIdentity(owner,id)||sameRosterPlayer(owner,p)!==true))return;
      return row;
    } catch {}
  }
  private positivelySameObservation(id:number,a:mod.Player,b:mod.Player):boolean {
    if(a===b)return true;
    try { return this.validAuditIdentity(a,id)&&this.validAuditIdentity(b,id)&&sameRosterPlayer(a,b)===true; }
    catch { return false; }
  }
  private uniqueObservations(input:CAInput[],duplicates:CARepeat[]) {
    const first=new Map<number,CAInput>(),conflict=new Set<number>();
    for(const item of input){
      if(!Number.isInteger(item.id)||item.id<0){this.rejected++;continue;}
      const prior=first.get(item.id);
      if(!prior){first.set(item.id,item);continue;}
      if(conflict.has(item.id)||prior.side!==item.side||prior.kind!==item.kind||
        !this.positivelySameObservation(item.id,prior.p,item.p)){
        conflict.add(item.id);this.rejected++;
      }
    }
    // B20 excludes repeated IDs from its population counters. Preserve their
    // identity evidence for this diagnostic only; never attribute either
    // conflicting observation, including the first one.
    for(const item of duplicates){
      const prior=first.get(item.id);
      if(!prior||conflict.has(item.id)||!this.positivelySameObservation(item.id,prior.p,item.p)){
        conflict.add(item.id);this.rejected++;
      }
    }
    const rows:CAInput[]=[];
    for(const [id,item] of first){
      if(conflict.has(id))this.rejected++;
      else rows.push(item);
    }
    return {rows, conflict:conflict.size>0};
  }
  // Bound identity checks to the current snapshot actor and owner generation.
  // Uncertain identity, invalidated or absent ownership preserves unknown score.
  award(p:mod.Player, points:number, category:number, flag=-1) {
    if(!this.active||!Number.isFinite(points)||points<=0||category<0||category>6)return;
    const row=this.awardActor(p);
    if(!row){
      this.unknownAwards[category]+=points;return;
    }
    const slot=this.bucket(row,row.side,row.kind);
    slot.score[category]+=points;
    if(category===5||category===6){
      const index=Number.isInteger(flag)&&flag>=200&&flag<=205?flag-200:6;
      slot.point[(category-5)*7+index]++;
    }
  }
  sample(t:number, input:CAInput[], complete:boolean, n:number, kind:string, duplicates:CARepeat[] = []) {
    if(!this.active||!Number.isFinite(t)||t<0)return;
    if(input.length>64||duplicates.length>64){input=[];duplicates=[];complete=false;}
    const unique=this.uniqueObservations(input,duplicates);
    input=unique.rows;complete=complete&&!unique.conflict;
    const monotonic=this.last<0||t>=this.last;
    const timeGap=this.last>=0&&t>this.last?t-this.last:0;
    const bridge=complete&&monotonic&&timeGap<=35;
    if(!complete||!monotonic||timeGap>35)this.holes++;
    // Reuse approved roster owner generation and existing B20 identity evidence;
    // distinct wrappers without that positive evidence remain unknown.
    this.refs.clear();
    const seen=new Set<CAActor>();
    for(const item of input){
      try{
        const owner=rosterOwners.get(item.id);
        if(!owner||!this.currentAuditOwner(item.id,owner)||!this.validAuditIdentity(item.p,item.id)||
          (owner.player!==item.p&&(!this.validAuditIdentity(owner.player,item.id)||
           // B20 proof is positive only if tied to this exact current owner
           // generation and an identical witness in the same snapshot.
           (!(item.proofOwner===owner&&item.witness===owner.player)&&sameRosterPlayer(owner.player,item.p)!==true)))){
          this.rejected++;continue;
        }
        let row=this.owners.get(owner);
        if(row?.left){this.rejected++;continue;}
        if(!row){
          if(this.rows.length>=128){this.overflow++;continue;}
          row={alias:this.rows.length+1,id:item.id,owner,side:0,kind:2,last:-1,dirty:true,left:false,gap:0,parts:new Map()};
          this.rows.push(row);this.owners.set(owner,row);
        }
        const prior=this.current.get(item.id);
        if(prior&&prior!==row){prior.dirty=true;prior.left=true;}
        this.current.set(item.id,row);seen.add(row);
        const side=item.side===1||item.side===2?item.side:0;
        const cls=item.kind===0||item.kind===1?item.kind:2;
        if(row.last===this.last&&this.last>=0){
          if(bridge&&!row.dirty&&!row.left&&row.side===side&&row.kind===cls&&side!==0)
            this.bucket(row,side,cls).sec+=timeGap;
          else row.gap+=timeGap;
        }
        row.side=side;row.kind=cls;row.last=t;
        row.dirty=!complete||!monotonic||side===0;row.left=false;
        this.refs.set(item.p,row);this.refs.set(owner.player,row);
      }catch{this.rejected++;}
    }
    for(const row of this.current.values()){
      if(!seen.has(row)){
        if(!row.left)row.gap+=timeGap;
        row.dirty=true;row.last=t;
      }
    }
    this.last=monotonic?t:-1;
    if(kind==="S"||t>=this.due){
      this.due=(Math.floor(t/180)+1)*180;
      this.emit(t,n,kind==="S"?"S":"P");
    }
  }
  // No old-round SDK reads after rollover. Last sample and incomplete tail
  // are reported separately so a missing final episode is not counted zero.
  end(t:number|undefined,n:number,boundary:boolean){
    if(!this.active)return;
    this.active=false;
    this.emit(t!==undefined&&Number.isFinite(t)&&t>=0?t:null,n,boundary?"X":"E");
    this.refs.clear();this.current.clear();this.owners.clear();
  }
  private emit(t:number|null,n:number,k:string){
    try{
      const rows:number[][]=[];
      for(const row of this.rows){
        const prefix=[row.alias,row.left?1:0,Math.round(row.gap*10)/10];
        if(!row.parts.size)rows.push([...prefix,0,2,0,0,0,0,0,0,0,0,...Array(14).fill(0)]);
        else for(const [key,cell] of row.parts){
          rows.push([...prefix,Math.floor(key/3),key%3,Math.round(cell.sec*10)/10,...cell.score,...cell.point]);
        }
      }
      const seq=++this.seq, chunks:number[][][]=[];
      const final=k==="E"||k==="X";
      const remaining=(final?32000-this.finalBytes:128000-this.normalBytes);
      if(remaining<2048){this.skipped++;return;}
      const all=rows.length;
      let capacity=remaining-2048;
      let selected=0;
      // Reserve header space; all JSON here is ASCII numeric arrays.
      // Pessimistic total/part field widths bound exact emitted line length.
      for(let i=0;i<Math.min(all,256);i+=12){
        const chunk=rows.slice(i,Math.min(i+12,256));
        const trial="[PCONTRIB] "+JSON.stringify({r:this.r,n,seq,k,part:99,total:99,rows:chunk});
        if(trial.length+1>capacity)break;
        capacity-=trial.length+1;chunks.push(chunk);selected+=chunk.length;
      }
      const h={r:this.r,n,seq,k,t,last:this.last,part:0,total:chunks.length+1,
        expected:selected,omit:all-selected,actors:this.rows.length,holes:this.holes,reject:this.rejected,overflow:this.overflow,
        drop:this.droppedLogs,skip:this.skipped,normalBytes:this.normalBytes,finalBytes:this.finalBytes,flagSeen:this.flagSeen,
        unknown:this.unknownAwards,flags:this.flags.map(x=>x.map(v=>Math.round(v*10)/10))};
      const send=(line:string)=>{
        const len=line.length+1;
        if(len>(final?32000-this.finalBytes:128000-this.normalBytes)){this.skipped++;return;}
        if(final)this.finalBytes+=len;else this.normalBytes+=len;
        try{console.log(line);}catch{this.droppedLogs++;}
      };
      send("[PCONTRIB] "+JSON.stringify(h));
      for(let i=0;i<chunks.length;i++)
        send("[PCONTRIB] "+JSON.stringify({r:this.r,n,seq,k,part:i+1,total:chunks.length+1,rows:chunks[i]}));
    }catch{this.droppedLogs++;}
  }
}
const contributionAudit=new ContributionAudit();
function contributionPointId(point:mod.CapturePoint):number {
  // Diagnostic only. The event carries no independent round-generation tag.
  // Use the active verified roster; never infer from an ObjID alone.
  const epoch=initialEpoch, count=pressure.verifiedCount;
  const ready=()=>epoch===initialEpoch&&!roundFinishing&&contributionAudit.active&&pressure.active&&
    !pressure.layoutPending&&pressure.rosterReadable&&pressure.verifiedCount===count&&
    (count===3||count===5||count===6);
  try {
    if(!ready()||point==null||mod.IsValid(point)!==true)return -1;
    const id=mod.GetObjId(point);
    if(!Number.isInteger(id)||id<200||id>=200+count||!ready())return -1;
    const record=pressure.records.get(id), bound=record?.point;
    if(!record||record.auditId!==id||!record.listed||bound==null)return -1;
    if(mod.IsValid(bound)!==true||mod.GetObjId(bound)!==id||mod.Equals(bound,point)!==true)return -1;
    if(!ready()||pressure.records.get(id)!==record||record.point!==bound||!record.listed||record.auditId!==id)return -1;
    return id;
  } catch {return -1;}
}
// SquadScore only. Adapted from dev.71's team-scoped accounts and private HUD.
type SquadAccount = { points: number };
// Team-scoped squad accounts, score receipts, membership and private HUD.
class SquadScores {
  wallet(key: string, allowEmpty = false) {
    if (allowEmpty && !this.accounts.has(key)) this.accounts.set(key, { points: 0 });
    return this.accounts.get(key);
  }
  debit(account: SquadAccount, ledger: SQBucket, cost: number) {
    account.points -= cost;
    ledger.spent += cost;
  }
  refund(account: SquadAccount, ledger: SQBucket, cost: number, previous = account.points + cost) {
    account.points = previous;
    ledger.refund += cost;
  }
  private readonly accounts = new Map<string, SquadAccount>();
  readonly views = new Map<
    number,
    { player: mod.Player; widget: mod.UIWidget; points: number; choice: number; seconds: number; privateKey?: string; privateAlpha?: number }
  >();
  get squadDeparted(): ReadonlySet<number> { return this.departedIds; }
  private readonly departedIds = new Set<number>();
  get squadOwners(): ReadonlyMap<number, mod.Player> { return this.ownersById; }
  private readonly ownersById = new Map<number, mod.Player>();
  readonly members = new Map<number, string>();
  readonly squadMissing = new Set<number>();
  readonly squadPendingUI = new Set<number>();
  private activeRound = false;
  get live(): boolean { return this.activeRound; }
  setRoundActive(value: boolean): void { this.activeRound = value; }
  recordUiError(): void { ++this.sqE[2]; }
  private squadSecond = -1;
  squadAwaitingDeploy(id: number): boolean {
    try {
      const p = this.ownersById.get(id),
        key = this.members.get(id);
      if (!p || !key || this.departedIds.has(id) || !mod.IsPlayerValid(p) || mod.GetObjId(p) !== id)
        return false;
      if (mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== false) return false;
      const side = initialTeam(p);
      return side === 0 || key.startsWith(side + "/");
    } catch {
      return false;
    }
  }
  expireVacantSquads() {
    if (!this.accounts.size && !this.sqHandles.size) return;
    const occupied = new Set<string>();
    for (const key of this.members.values()) occupied.add(key);
    slVacant(occupied);
    for (const [key, account] of this.accounts)
      if (!occupied.has(key)) {
        this.sqBucket(key).x += account.points;
        this.accounts.delete(key);
      }
    for (const key of this.sqHandles.keys())
      if (!occupied.has(key)) {
        this.sqHandles.delete(key);
        this.sqText.delete(key);
        for (const [alias, bound] of this.sqAliases) if (bound === key) this.sqAliases.delete(alias);
      }
  }
  readonly sqSummary = new Map<string, SQBucket>();
  readonly sqHandles = new Map<string, mod.Squad>();
  readonly sqAliases = new Map<string, string>();
  readonly sqText = new Map<string, string>();
  private sqF = [0, 0, 0];
  private sqG = [0, 0, 0];
  private sqD = [0, 0, 0];
  private sqZ = [0, 0, 0, 0, 0, 0];
  private sqE = [0, 0, 0, 0];
  private sqP = [0, 0, 0];
  private sqM = [0, 0, 0];
  private sqW = [0, 0, 0, 0];
  sqSample: SQHuman | undefined;
  private sqSkips = [0, 0, 0, 0];
  private sqDraw = [0, 0, 0];
  private sqSerial = 0;
  sqBucket(q: string) {
    let c = this.sqSummary.get(q);
    if (!c) {
      c = { f: [0, 0, 0], g: [0, 0, 0], p: [0, 0, 0], x: 0, spent: 0, refund: 0 };
      this.sqSummary.set(q, c);
    }
    return c;
  }
  sqWho(p: mod.Player, id: number) {
    try {
      const m = mixSeen.get(id);
      if (m && (m.p === p || mod.Equals(m.p, p) === true)) return m.ai === true ? 1 : m.ai === false ? 0 : 2;
    } catch {
      ++this.sqE[0];
    }
    return 2;
  }
  sqStart() {
    this.sqSummary.clear();
    this.sqHandles.clear();
    this.sqAliases.clear();
    this.sqSerial = 0;
    this.sqF = [0, 0, 0];
    this.sqG = [0, 0, 0];
    this.sqD = [0, 0, 0];
    this.sqZ = [0, 0, 0, 0, 0, 0];
    this.sqE = [0, 0, 0, 0];
    this.sqSkips = [0, 0, 0, 0];
    this.sqDraw = [0, 0, 0];
    this.sqText.clear();
    this.sqScan();
  }
  sqScan() {
    this.sqP = [0, 0, 0];
    this.sqM = [0, 0, 0];
    this.sqW = [0, 0, 0, 0];
    this.sqSample = undefined;
    for (const c of this.sqSummary.values()) c.p = [0, 0, 0];
  }
  sqEmit(r: number, n: number, k: string) {
    if (k === "S") return;
    try {
      console.log(
        "[SQ2] " +
          JSON.stringify({
            r,
            n,
            live: this.live ? 1 : 0,
            f: this.sqF,
            g: this.sqG,
            d: this.sqD,
            z: this.sqZ,
            p: this.sqP,
            m: this.sqM,
            w: this.sqW,
            e: this.sqE,
            o: this.sqSkips,
            j: this.sqDraw
          })
      );
      if (this.sqSample)
        console.log(
          "[SQ2H] " +
            JSON.stringify({
              r,
              n,
              q: this.sqSample.q,
              s: this.sqSample.s,
              a: this.sqSample.a,
              valid: this.sqSample.valid,
              v: this.sqSample.v,
              ui: this.sqSample.ui,
              xy: this.sqSample.xy
            })
        );
      for (const [q, c] of this.sqSummary) {
        const v = this.accounts.get(q)?.points ?? 0,
          x = c.x,
          spent = c.spent,
          refund = c.refund;
        const stamp = [v, x, spent, refund].join("/"),
          residual = c.g[0] + c.g[1] + c.g[2] + refund - spent - v - x;
        if (k !== "E" && !c.p[0] && ((!c.f[0] && !c.f[1] && !c.f[2]) || c.last === stamp)) continue;
        console.log(
          "[SQ2A] " + JSON.stringify({ r, n, q, f: c.f, g: c.g, v, x, spent, refund, residual, p: c.p })
        );
        c.last = stamp;
      }
    } catch {
      ++this.sqE[3];
    }
  }
  sqResolve(side: number, squad: mod.Squad, raw: unknown, p: mod.Player, probe: SQProbe) {
    const tag = side + "/";
    let text = "";
    probe.a = typeof raw;
    if (typeof raw === "string") text = raw.trim();
    else if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0) text = String(raw);
    else if (raw != null && typeof raw === "object") {
      try {
        if (mod.IsType(raw, mod.Types.PortalEnum)) probe.a = "PortalEnum";
      } catch {}
    }
    if (text.length > 48 || text === "[object Object]" || text === "undefined" || text === "null") text = "";
    const code = text ? tag + text : "";
    const named = typeof raw === "string" && !!text && !/^\d+$/.test(text);
    if (code && this.sqAliases.has(code)) {
      const key = this.sqAliases.get(code)!;
      if (!named && this.sqHandles.has(key) && mod.Equals(squad, this.sqHandles.get(key)) !== true) {
        probe.s = "alias_conflict";
        return;
      }
      this.sqHandles.set(key, squad);
      if (named) this.sqText.set(key, text);
      probe.s = "ok";
      return key;
    }
    if (!code) {
      probe.s = "verify_handle";
      const prior = this.members.get(mod.GetObjId(p));
      if (prior && prior.startsWith(tag) && this.sqHandles.has(prior)) {
        try {
          if (mod.Equals(squad, this.sqHandles.get(prior)) === true) {
            probe.s = "handle";
            return prior;
          }
        } catch {}
      }
      if (mod.Equals(squad, mod.GetSquad(p)) !== true) return;
    }
    for (const [key, ref] of this.sqHandles) {
      if (!key.startsWith(tag) || (named && this.sqText.has(key) && this.sqText.get(key) !== text)) continue;
      try {
        if (mod.Equals(squad, ref) === true) {
          if (code) this.sqAliases.set(code, key);
          if (named) this.sqText.set(key, text);
          probe.s = code ? "alias" : "handle";
          return key;
        }
      } catch {}
    }
    if (!code && this.sqHandles.size >= 96) {
      probe.s = "handle_limit";
      return;
    }
    const key = code || tag + "@" + ++this.sqSerial;
    this.sqHandles.set(key, squad);
    if (named) this.sqText.set(key, text);
    if (code) this.sqAliases.set(code, key);
    probe.s = code ? "ok" : "handle";
    return key;
  }
  readKey(player: mod.Player, probe: SQProbe): string | null | undefined {
    try {
      probe.s = "player";
      if (!mod.IsPlayerValid(player)) return;
      probe.s = "team";
      const side = initialTeam(player);
      if (side !== 1 && side !== 2) return;
      probe.s = "get";
      const squad = mod.GetSquad(player);
      if (squad == null) {
        probe.s = "none";
        return null;
      }
      probe.s = "valid";
      const valid = mod.IsValid(squad);
      probe.valid = valid === true ? 1 : 0;
      if (!valid) {
        probe.s = "invalid";
        return null;
      }
      probe.s = "name";
      let raw: unknown;
      try {
        raw = mod.GetSquadName(squad);
      } catch {
        ++this.sqE[1];
        probe.a = "throw";
      }
      const fail = probe.a === "throw";
      const key = this.sqResolve(side, squad, raw, player, probe);
      if (fail) probe.a = "throw";
      return key;
    } catch {
      ++this.sqE[1];
      probe.s += "_throw";
      return;
    }
  }
  credit(player: mod.Player, delta: number) {
    if (!Number.isFinite(delta) || delta <= 0) return;
    let kind = 2,
      reject = 5,
      counted = false;
    try {
      const id = mod.GetObjId(player);
      kind = this.sqWho(player, id);
      if (!this.live) {
        reject = 0;
        return;
      }
      if (!Number.isInteger(id) || id < 0 || this.departedIds.has(id)) {
        reject = 1;
        return;
      }
      const owner = this.ownersById.get(id);
      if (owner && owner !== player && mod.Equals(owner, player) !== true) {
        reject = 2;
        return;
      }
      const probe = { s: "", a: "-" };
      const key = this.readKey(player, probe),
        prior = this.members.get(id);
      if (key === undefined) {
        if (probe.s === "team") reject = 3;
        return;
      }
      if (key === null) {
        reject = 4;
        if (prior && !this.squadAwaitingDeploy(id)) {
          this.members.delete(id);
          this.reconcileSquadScores(false);
        }
        return;
      }
      const c = this.sqBucket(key);
      c.f[kind] += delta;
      this.members.set(id, key);
      this.ownersById.set(id, player);
      this.squadMissing.delete(id);
      const account = this.accounts.get(key);
      if (account) account.points += delta;
      else this.accounts.set(key, { points: delta });
      counted = true;
      c.g[kind] += delta;
      if (prior && prior !== key) this.reconcileSquadScores(false);
    } catch {
      ++this.sqE[1];
    } finally {
      this.sqF[kind] += delta;
      if (counted) this.sqG[kind] += delta;
      else {
        this.sqD[kind] += delta;
        this.sqZ[reject] += delta;
      }
    }
  }
  clearSquadScoreView(id: number) {
    const name = "ConquestSquadScore_" + id;
    if (!this.views.delete(id) && !this.squadPendingUI.has(id)) return;
    this.squadPendingUI.add(id);
    try {
      if (mod.HasUIWidgetWithName(name)) {
        const widget = find(name);
        try {
          mod.SetUIWidgetVisible(widget, false);
        } catch {}
        mod.DeleteUIWidget(widget);
      }
      this.squadPendingUI.delete(id);
    } catch {}
  }
  displaySquadScore(player: mod.Player, id: number, h: SQHuman) {
    const name = "ConquestSquadScore_" + id;
    const points = h.v ?? -1;
    try {
      const req = h.q ? slBusy.get(h.q) : undefined;
      const displayNow = req || g81Done.has(id) ? slNow() : 0;
      const remaining = req && req.epoch === initialEpoch ? Math.ceil(req.due - displayNow) : 0;
      const seconds = req?.art?.index
        ? req.art.index
        : remaining > 0
          ? Math.min(req ? slDelay(req.choice) : 0, remaining)
          : 0;
      const choice =
        req && seconds
          ? req.art?.index
            ? slOptions.length + 1
            : req.sm?.burstAt !== undefined
              ? slOptions.length
              : req.choice
          : -1;
      const personal = req || g81Done.has(id) ? g81PersonalLabel(player, id, h.q, req, remaining, displayNow) : undefined;
      const privateKey = personal ? personal.key + ":" + (personal.arg ?? "") : undefined;
      const privateAlpha = personal?.alpha;
      const wide = !!personal || !!seconds;
      const size = () => mod.CreateVector(wide ? 411 : 214, 32, 0);
      const text = () =>
        personal ? (personal.arg === undefined ? message(mod.stringkeys[personal.key]) : message(mod.stringkeys[personal.key], personal.arg)) :
        seconds
          ? message(mod.stringkeys[slTimeStrings[choice]], points, seconds)
          : message(mod.stringkeys.squad_score, points >= 0 ? points : "--");
      h.ui = "has";
      let view = this.views.get(id);
      if (
        view &&
        (view.player === player || mod.Equals(view.player, player)) &&
        mod.HasUIWidgetWithName(name)
      ) {
        if (view.points !== points || view.choice !== choice || view.seconds !== seconds ||
            view.privateKey !== privateKey || view.privateAlpha !== privateAlpha) {
          if ((!!view.privateKey || !!view.seconds) !== wide) mod.SetUIWidgetSize(view.widget, size());
          if (view.privateAlpha !== privateAlpha) {
            mod.SetUITextAlpha(view.widget, privateAlpha ?? 1);
            mod.SetUIWidgetBgAlpha(view.widget, 0.72 * (privateAlpha ?? 1));
          }
          h.ui = "update";
          mod.SetUITextLabel(view.widget, text());
          view.points = points;
          view.choice = choice;
          view.seconds = seconds;
          view.privateKey = privateKey;
          view.privateAlpha = privateAlpha;
          ++this.sqDraw[1];
        }
      } else {
        this.clearSquadScoreView(id);
        h.ui = "cleanup";
        if (this.squadPendingUI.has(id)) return;
        this.squadPendingUI.add(id);
        if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
        h.ui = "add";
        mod.AddUIText(name, mod.CreateVector(340, 286, 0), size(), mod.UIAnchor.BottomLeft, text(), player);
        h.ui = "find";
        const widget = find(name);
        if (widget == null) return;
        view = { player, widget, points, choice, seconds, privateKey, privateAlpha };
        this.views.set(id, view);
        this.squadPendingUI.delete(id);
        ++this.sqDraw[0];
        h.ui = "style";
        try {
          mod.SetUIWidgetVisible(widget, true);
          mod.SetUIWidgetDepth(widget, mod.UIDepth.AboveGameUI);
          mod.SetUITextSize(widget, 19);
          mod.SetUITextColor(widget, mod.CreateVector(1, 1, 1));
          mod.SetUITextAlpha(widget, privateAlpha ?? 1);
          mod.SetUITextAnchor(widget, mod.UIAnchor.Center);
          mod.SetUIWidgetBgFill(widget, mod.UIBgFill.Solid);
          mod.SetUIWidgetBgColor(widget, BLACK());
          mod.SetUIWidgetBgAlpha(widget, 0.72 * (privateAlpha ?? 1));
        } catch {
          ++this.sqE[2];
        }
      }
      h.ui = "read";
      try {
        let visible = mod.GetUIWidgetVisible(view.widget);
        if (visible === false) {
          ++this.sqDraw[2];
          mod.SetUIWidgetVisible(view.widget, true);
          visible = mod.GetUIWidgetVisible(view.widget);
        }
        h.ui = visible === true ? "visible" : visible === false ? "hidden" : "unknown";
        if (!this.sqSample) {
          const pos = mod.GetUIWidgetPosition(view.widget);
          h.xy = [
            mod.XComponentOf(pos),
            mod.YComponentOf(pos),
            mod.GetUITextSize(view.widget),
            mod.GetUITextAlpha(view.widget)
          ];
        }
      } catch {
        ++this.sqE[2];
      }
    } catch {
      ++this.sqE[2];
      h.ui += "_throw";
      this.clearSquadScoreView(id);
    }
  }
  reconcileSquadScores(draw: boolean) {
    if (!this.live) return;
    try {
      if (draw) this.sqScan();
      const roster = mod.GetAllPlayers(),
        count = mod.CountOf(roster);
      if (!Number.isInteger(count) || count < 0) {
        ++this.sqE[0];
        return;
      }
      const present = new Set<number>();
      let complete = true;
      for (const i of portalIndices(count))
        try {
          const player = portalValue<mod.Player>(roster, i);
          if (!mod.IsPlayerValid(player)) {
            complete = false;
            ++this.sqSkips[0];
            continue;
          }
          const id = mod.GetObjId(player);
          if (!Number.isInteger(id) || id < 0) {
            complete = false;
            ++this.sqSkips[0];
            continue;
          }
          if (this.departedIds.has(id)) {
            ++this.sqSkips[1];
            continue;
          }
          if (present.has(id)) {
            ++this.sqSkips[2];
            continue;
          }
          const owner = this.ownersById.get(id);
          if (owner && owner !== player && mod.Equals(owner, player) !== true) {
            complete = false;
            ++this.sqSkips[3];
            continue;
          }
          present.add(id);
          this.ownersById.set(id, player);
          const probe: SQProbe = { s: "", a: "-" };
          const key = this.readKey(player, probe);
          this.squadMissing.delete(id);
          if (key) this.members.set(id, key);
          else if (key === null && !this.squadAwaitingDeploy(id)) this.members.delete(id);
          if (!draw) continue;
          const kind = this.sqWho(player, id);
          ++this.sqP[kind];
          if (key) {
            ++this.sqM[kind];
            ++this.sqBucket(key).p[kind];
          }
          if (kind !== 0) {
            this.clearSquadScoreView(id);
            continue;
          }
          const h: SQHuman = {
            q: key ?? null,
            v: key ? (this.accounts.get(key)?.points ?? 0) : null,
            s: probe.s,
            a: probe.a,
            valid: probe.valid,
            ui: "init"
          };
          this.displaySquadScore(player, id, h);
          ++this.sqW[0];
          ++this.sqW[h.ui === "visible" ? 1 : h.ui === "hidden" ? 2 : 3];
          if (!this.sqSample) this.sqSample = h;
        } catch {
          complete = false;
          ++this.sqE[0];
        }
      if (draw) for (const id of this.views.keys()) if (!present.has(id)) this.clearSquadScoreView(id);
      if (draw && complete)
        for (const id of this.ownersById.keys())
          if (!present.has(id)) {
            if (this.squadAwaitingDeploy(id)) {
              this.squadMissing.delete(id);
              continue;
            }
            if (!this.squadMissing.has(id)) {
              this.squadMissing.add(id);
              continue;
            }
            this.squadMissing.delete(id);
            this.members.delete(id);
            this.ownersById.delete(id);
          }
      this.expireVacantSquads();
    } catch {
      ++this.sqE[0];
    }
  }
  tick(now: number) {
    if (!this.live || !Number.isFinite(now) || this.squadSecond === Math.floor(now)) return;
    this.squadSecond = Math.floor(now);
    for (const id of this.squadPendingUI) this.clearSquadScoreView(id);
    this.reconcileSquadScores(true);
  }
  join(player: mod.Player, id: number) {
    try {
      const prior = this.ownersById.get(id);
      if (prior && mod.Equals(prior, player) !== true) {
        this.clearSquadScoreView(id);
        this.members.delete(id);
        this.expireVacantSquads();
      }
      this.squadMissing.delete(id);
      this.ownersById.set(id, player);
      this.departedIds.delete(id);
    } catch {}
  }
  leave(id: number) {
    slLeave(id);
    this.departedIds.add(id);
    this.members.delete(id);
    this.squadMissing.delete(id);
    this.ownersById.delete(id);
    this.clearSquadScoreView(id);
    if (this.accounts.size) {
      this.reconcileSquadScores(false);
      this.expireVacantSquads();
    }
  }
  reset() {
    slReset();
    this.activeRound = false;
    this.squadSecond = -1;
    this.sqStart();
    this.accounts.clear();
    this.ownersById.clear();
    this.departedIds.clear();
    this.members.clear();
    this.squadMissing.clear();
    for (const id of this.squadPendingUI) this.clearSquadScoreView(id);
    for (const id of this.views.keys()) this.clearSquadScoreView(id);
  }
  balance(q: string) {
    return this.accounts.get(q)?.points ?? 0;
  }
  canPay(q: string, c: number) {
    if (slProhibited(c)) return false;
    const cost = slPrices[c],
      balance = this.balance(q);
    return (
      Number.isSafeInteger(cost) &&
      cost > 0 &&
      Number.isFinite(balance) &&
      balance >= cost
    );
  }
}
const squadScores = new SquadScores();

type SQProbe = { s: string; a: string; valid?: number };
type SQHuman = SQProbe & { q: string | null; v: number | null; ui: string; xy?: number[] };
type SQBucket = {
  f: number[];
  g: number[];
  p: number[];
  x: number;
  spent: number;
  refund: number;
  last?: string;
};

// ---- 分隊支援（共通） ----

// 調整用: 分隊支援の消費ポイント
const SUPPORT_COST_PT = {
  supply: 1000, // 弾薬補給
  apc: 3500, // 装甲輸送車
  jb2: 10000, // JB-2ロケット
  smoke: 1500, // 煙幕
  artillery: 5000 // 砲撃
} as const;

// ---- 分隊支援（弾薬補給） ----

// 調整用: 弾薬補給(投下から消滅まで、その場にいる味方の弾薬を補給)
const SUPPLY = {
  delay: 6, // 要請から着地までの秒数
  fall: 3, // そのうち箱が落ちてくる演出の秒数
  height: 60, // 落下開始の高さ(m)
  life: 90, // 箱が残る秒数
  radius: 6, // 補給できる距離(m)
  cooldown: 20 // 同じ人が次に補給を受けられるまでの秒数
};

// ---- 分隊支援（装甲輸送車） ----

// 調整用: 装甲輸送車。types は上から順に試し、そのマップで出せない車両なら次へ進む
const APC = {
  delay: 8, // 要請から投下までの秒数
  types: [mod.VehicleList.Marauder, mod.VehicleList.Vector, mod.VehicleList.Flyer60],
  lift: 3, // 地面からの出現高さ(m)
  perTeam: 2, // 1陣営が同時に持てる台数
  verifySeconds: 2, // 車両が出たかを確認する秒数
  abandonSeconds: 90, // 放置と見なすまでの秒数
  abandonRadius: 60 // この距離に人がいれば放置と見なさない(m)
};

// ---- 分隊支援（JB-2 ロケット） ----

// 調整用: JB-2ロケット。敵だけにダメージが入る(味方・自分・味方車両は0)
const JB2 = {
  delay: 10, // 要請から着弾までの秒数
  damage: 300, // 中心部で敵兵が受けるダメージ(兵士の体力は通常100)
  edgeDamage: 40, // 範囲の端で敵兵が受けるダメージ
  vehicleDamage: 1500, // 中心部で敵車両が受けるダメージ
  vehicleEdgeDamage: 300, // 範囲の端で敵車両が受けるダメージ
  core: 10, // ダメージが減らない中心部の半径(m)
  radius: 25, // ダメージが届く半径(m)。core より大きくする
  flight: 4, // 飛んでくる演出の秒数
  distance: 350, // 飛んでくる水平距離(m)
  height: 250, // 飛んでくる高さ(m)
  audible: 250, // 飛来音が聞こえる距離(m)
  fxScale: 4 // 爆発の見た目の大きさ
};
// ---- 分隊支援（煙幕・砲撃） ----
// 煙幕：要請から着弾までの秒数と、発射の間隔（秒）
const SM_DELAY = 8,
  SM_GAP = 1;
// slOptions が支援の種類です。番号（choice）は 0 砲撃、1 煙幕、2 弾薬補給、3 装甲輸送車、4 JB-2。
// 支援を増やすときは、slOptions・slNames・slMenuOrder・slPrices と strings.json に追加します。
// ============================================================

const SL_SUPPLY = 2,
  SL_APC = 3,
  SL_JB2 = 4;

const slOptions = ["sr_art", "sr_smoke", "sr_supply", "sr_apc", "sr_jb2"];
const slNames = ["artillery", "smoke", "supply", "apc", "jb2"];

const slReadyStrings = slOptions.map((k) => k + "_ready"),
  slTimeStrings = [...slOptions.map((k) => k + "_time"), "sr_dense_time", "sr_impact_time"];

const slCancelId = slOptions.length,
  slMenuOrder = [SL_SUPPLY, 1, SL_APC, 0, SL_JB2, slCancelId];

function slDelay(c: number) {
  return c === SL_SUPPLY ? SUPPLY.delay : c === SL_APC ? APC.delay : c === SL_JB2 ? JB2.delay : c === 1 ? SM_DELAY : ART.delay;
}
function slSmoke(c: number) {
  return c === 1;
}

function slProhibited(c: number): boolean {
  return (c === 0 || slSmoke(c) || c === SL_APC || c === SL_JB2) && mod.IsCurrentMap(mod.Maps.Subsurface) === true;
}

const slPrices = [
  SUPPORT_COST_PT.artillery, SUPPORT_COST_PT.smoke, SUPPORT_COST_PT.supply,
  SUPPORT_COST_PT.apc, SUPPORT_COST_PT.jb2
];
type SMPlan = {
  acceptedAt: number;
  burstAt?: number;
  burstCount?: number;
  life: ScoreLife;
  left?: boolean;
  traced?: boolean;
  p: mod.Player;
  id: number;
  wallet: SquadAccount;
  spots: number[][];
};
type ArtSpot = { axis: number[]; at?: number[]; status: string };
type ArtPlan = {
  accepted: number;
  spots: ArtSpot[];
  index: number;
  fx: number;
  lastProbe: number;
  pending: number;
  calls: number;
};
type SLState = {
  lastAuthorized?: boolean;
  quote?: SquadAccount;
  shown?: number;
  inv?: SLInv;
  p: mod.Player;
  id: number;
  q: string;
  side: number;
  life: ScoreLife;
  epoch: number;
  menu: string;
  menuPress?: string;
  openOnRelease?: boolean;
  until: number;
  aim: boolean;
  fire: boolean;
  pick: number;
  ready: number;
  dot: string;
  flash: number;
};
type SLRay = {
  source?: { eye: number[]; aim: number[]; actor: ReturnType<typeof smActor> };
  wallet: SquadAccount;
  op: SLState;
  serial: number;
  choice: number;
  expires: number;
  start: mod.Vector;
  aim: mod.Vector;
};
type SLRequest = {
  giver81?: K81Source;
  drop?: DropPlan;
  art?: ArtPlan;
  sm?: SMPlan;
  cost: number;
  serial: number;
  choice: number;
  q: string;
  side: number;
  epoch: number;
  due: number;
  seconds: number;
  point: number[];
};
const slOps = new Map<number, SLState>(),
  slRays = new Map<number, SLRay>(),
  slDraining = new Map<number, { p: mod.Player; until: number; n: number }>();
const SL_RAY_TIMEOUT = 5,
  SL_LATE_GRACE = 2;
const slReserved = new Map<string, SLRay>(),
  slBusy = new Map<string, SLRequest>(),
  slAccepted = new Set<SLRequest>();
// Private after-action display for the squad leader who requested artillery.
type G81Label = { key: string; arg?: number; alpha: number };
type G81Done = { req: SLRequest; at: number; nextDraw: number };
// Display-only conservative tally of existing positive event receipts.
// This is a correlation of the existing notifications, not a proof of engine causation.
// Never count a change in personal or squad points, or use a numeric ID alone.
function g81CompletionLabel(age: number, confirmedTotal?: number): G81Label | undefined {
  if (!Number.isFinite(age) || age < 0 || age >= 3) return;
  const alpha = Math.min(1, Math.ceil((3 - age) * 5) / 15);
  if (Number.isSafeInteger(confirmedTotal) && confirmedTotal! > 0) {
    return confirmedTotal === 1
      ? { key: "g81_done_one", alpha }
      : { key: "g81_done_many", arg: confirmedTotal, alpha };
  }
  return { key: "g81_done", alpha };
}
const g81Done = new Map<number, G81Done>();
type G81Evidence = { req: SLRequest; life: ScoreLife; trace: object; at: number };
type G81Receipt = { trace: object; stage: "damaged" | "died" | "earned" | "ambiguous" };
const g81Receipts = new WeakMap<SLRequest, Map<ScoreLife, G81Receipt>>();
function g81ReceiptCount(req: SLRequest): number {
  let count = 0;
  for (const receipt of g81Receipts.get(req)?.values() ?? []) if (receipt.stage === "earned") ++count;
  return count;
}
function g81RecordEvent(kind: string, t: number, facts: G81Evidence[]) {
  try {
    if (!Number.isFinite(t) || !facts.length ||
        (kind !== "damaged" && kind !== "died" && kind !== "earned")) return;
    for (const fact of facts) {
      if (fact.req.epoch !== initialEpoch || !Number.isFinite(fact.at) || t < fact.at) continue;
      let byLife = g81Receipts.get(fact.req);
      const old = byLife?.get(fact.life);
      if (old?.stage === "earned" || old?.stage === "ambiguous") continue;
      // A new receipt begins only with the immediately corresponding existing
      // damage notification; never guess from an earned notification alone.
      if (!old && (kind !== "damaged" || t !== fact.at)) continue;
      if (!byLife) {
        byLife = new Map();
        g81Receipts.set(fact.req, byLife);
      }
      if (facts.length !== 1 || (old && old.trace !== fact.trace)) {
        byLife.set(fact.life, { trace: fact.trace, stage: "ambiguous" });
        continue;
      }
      if (!old) byLife.set(fact.life, { trace: fact.trace, stage: "damaged" });
      else if (kind === "died" && old.stage === "damaged" && t === fact.at) old.stage = "died";
      else if (kind === "earned" && old.stage === "died") old.stage = "earned";
      // Delayed earned is accepted only for a previously paired death of the
      // same life and trace, still in the existing observer's eligible window.
    }
  } catch {}
}
function g81OwnsDisplay(req: SLRequest, p: mod.Player, id: number, q: string | null): boolean {
  const g = req.giver81;
  return !!g && req.choice === 0 && !!req.art && req.epoch === initialEpoch &&
    req.q === q && g.id === id && rosterOwners.get(id) === g.owner &&
    !squadScores.squadDeparted.has(id) && !roundFinishing && squadScores.live &&
    slSame(g.p, p);
}
function g81PersonalLabel(p: mod.Player, id: number, q: string | null, req: SLRequest | undefined,
  remaining: number, now: number): G81Label | undefined {
  try {
    if (!Number.isFinite(now)) return;
    if (req) {
      if (!g81OwnsDisplay(req, p, id, q)) return;
      return req.art!.index > 0 || remaining <= 0
        ? { key: "g81_active", alpha: 1 }
        : { key: "g81_wait", arg: Math.min(ART.delay, remaining), alpha: 1 };
    }
    const done = g81Done.get(id);
    if (done && g81OwnsDisplay(done.req, p, id, q)) return g81CompletionLabel(now - done.at, g81ReceiptCount(done.req));
  } catch {}
}
function g81NoteComplete(req: SLRequest, t: number) {
  try {
    const g = req.giver81;
    if (!g || !req.art || req.art.index <= 0 || req.art.index !== req.art.spots.length ||
        !Number.isFinite(t) || !g81OwnsDisplay(req, g.p, g.id, req.q)) return;
    g81Done.set(g.id, { req, at: t, nextDraw: t + 0.2 });
  } catch {}
}
const slUnlock = new Map<number, mod.Player>(),
  slTrash = new Set<string>();
let slSeq = 0,
  slNext = 0,
  slCheck = -1,
  slReports = 0,
  areaRows = 0;
function resetSupportLogs() {
  slReports = areaRows = 0;
}
function slNow() {
  return mod.GetMatchTimeElapsed();
}
function slLog(event: string, data: object) {
  try {
    if (
      (event === "art_after" || event === "art_cover" || event === "art_hit" || event === "art_surface") &&
      ++areaRows > 360
    ) {
      if (areaRows === 361) slLog("art_limit", { limit: 360 });
      return;
    }
    if (
      ++slReports <= 120 ||
      event === "accepted" ||
      event === "complete" ||
      event === "refund" ||
      event === "failed" ||
      event.startsWith("smoke_") ||
      event.startsWith("art_")
    )
      console.log(
        "[SQREQ] " + JSON.stringify({ r: tickets.b20Round, t: Math.round(slNow() * 10) / 10, event, ...data })
      );
  } catch {}
}
function slSame(a: mod.Player, b: mod.Player) {
  try {
    return a === b || mod.Equals(a, b) === true;
  } catch {
    return false;
  }
}
function slVec(x: number, y: number, z = 0) {
  return mod.CreateVector(x, y, z);
}
function slXYZ(p: mod.Vector) {
  return [mod.XComponentOf(p), mod.YComponentOf(p), mod.ZComponentOf(p)];
}
function slNotice(p: mod.Player, k: string) {
  miniNote(p, k);
}
function smStageDue(req: SLRequest, t: number) {
  return t + (req.sm || req.art || req.drop ? 0.001 : 0) >= req.due; // tolerate game clock float rounding at both stages
}
function slVacant(occupied: Set<string>) {
  for (const q of slBusy.keys()) if (!occupied.has(q)) slBusy.delete(q);
  for (const [id, o] of slOps) if (!occupied.has(o.q)) slEndOp(id, "empty");
}
function slLeave(id: number) {
  g81Done.delete(id);
  artHide(id);
  openingJoins.delete(id);
  miniClear(id);
  smReleasePlayer(id);
  const ar = artRays.get(id);
  if (ar) artRayEnd(ar, "left");
  invBirth.delete(id);
  slEndOp(id, "leave");
  slKits.delete(id);
  slDraining.delete(id);
}
function slReset() {
  dropReset();
  g81Done.clear();
  artAlertReset();
  for (const id of miniNotes.keys()) miniClear(id);
  areaReset();
  artRays.clear();
  artStale.clear();
  artCooling.clear();
  smReset();
  invReset();
  for (const id of slOps.keys()) slEndOp(id, "round_end");
  for (const [id, p] of slUnlock) slFree(id, p);
  for (const name of slTrash) slClear(name);
  slKits.clear();
  slDraining.clear();
  slReserved.clear();
  slBusy.clear();
  slAccepted.clear();
  slNext = 0;
  slCheck = -1;
  resetSupportLogs();
}
function slTick(t: number) {
  if (squadScores.live) invFast(t);
  if (!squadScores.live || !Number.isFinite(t)) return;
  dropFly(t);
  if (slDraining.size) for (const id of slDraining.keys()) slBlocked(id, t);
  if (t < slNext) {
    let due = false;
    for (const r of slAccepted)
      if ((r.sm || r.art || r.drop) && smStageDue(r, t)) {
        due = true;
        break;
      }
    if (!due) return;
  }
  slNext = t + 0.2;
  try {
    for (const [id, p] of slUnlock) slFree(id, p);
    for (const name of slTrash) slClear(name);
    for (const [id, note] of miniNotes) if (t >= note.until) miniClear(id);
    for (const [id, done] of g81Done) {
      const current = done.req.epoch === initialEpoch && rosterOwners.get(id) === done.req.giver81?.owner;
      const expired = t < done.at || t >= done.at + 3;
      if (!current || expired) g81Done.delete(id);
      if (current && (expired || t >= done.nextDraw)) {
        done.nextDraw = t + 0.2;
        slRefreshMember(id, done.req.q);
      }
    }
    smTick(t);
    artTick(t);
      for (const req of slAccepted)
      if (smStageDue(req, t) || req.epoch !== initialEpoch) {
        if (req.epoch === initialEpoch && req.art && !artStep(req, t)) {
          if (slBusy.get(req.q) === req) slRefreshScore(req.q);
          continue;
        }
        if (req.epoch === initialEpoch && req.sm && req.sm.burstAt === undefined) {
          smDispatch(req, t);
          if (slBusy.get(req.q) === req) slRefreshScore(req.q);
          continue;
        }
        slAccepted.delete(req);
        if (req.art) artAlertEnd(req);
        if (req.epoch !== initialEpoch) dropClean(req);
        if (req.epoch === initialEpoch) {
          if (req.sm) smDispatch(req, t);
          else if (req.drop) dropArrive(req, t);
          else if (!req.art)
            slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: false });
        }
        if (slBusy.get(req.q) === req) {
          g81NoteComplete(req, t);
          slBusy.delete(req.q);
          slRefreshScore(req.q);
        }
      }
    for (const req of slAccepted) if (req.art && req.epoch === initialEpoch) artProbe(req, t);
    for (const req of slAccepted) if (req.drop && req.epoch === initialEpoch) dropProbe(req, t);
    dropTick(t);
    artAlertTick(t);
    areaTick(t);
    const scan = slCheck !== Math.floor(t);
    if (scan) {
      slCheck = Math.floor(t);
      for (const [id, p] of squadScores.squadOwners)
        try {
          if (slOps.has(id) || squadScores.squadDeparted.has(id) || mixSeen.get(id)?.ai !== false) continue;
          const a = slPermitted(p, id);
          if (!a) continue;
          slOps.set(id, {
            id,
            p,
            q: a.q,
            side: a.side,
            life: a.life,
            epoch: initialEpoch,
            menu: "",
            until: 0,
            aim: false,
            fire: false,
            pick: -1,
            ready: 0,
            dot: "",
            flash: -1
          });
        } catch {}
    }
    let granted = false;
    for (const [id, o] of slOps)
      try {
        const ray = slRays.get(id);
        if (ray && t >= ray.expires) {
          slAbandon(ray, "timeout");
          slNotice(o.p, "sr_expired");
        }
        if (!scan && !o.menu && o.pick < 0 && !ray && slKits.has(id)) continue;
        if (!slAuth(o, o.p, false)) {
          slEndOp(id, "role");
          continue;
        }
        const kit = slKits.get(id);
        if (
          !granted &&
          invReady(o, t) &&
          (!kit || kit.life !== o.life || (scan && !kit.confirmed && (kit.tries ?? 0) < 4))
        ) {
          granted = true;
          slGrant(o);
        } else if (scan && kit?.confirmed && kit.life === o.life && !kit.dead) invPoll(o, kit, t);
        if (!o.menu && o.pick < 0 && !ray) continue;
        if (!slHolding(o.p)) {
          if (ray) slAbandon(ray, "switched");
          slCancel(o);
          o.aim = false;
          o.fire = false;
          continue;
        }
        if (o.menu && t >= o.until) {
          slCancel(o);
          slLog("menu_timeout", { q: o.q });
        }
        if (o.menu) slRefreshMenu(o);
        slDot(o, t);
      } catch {
        slEndOp(id, "sync_error");
      }
    for (const req of slBusy.values()) {
      const seconds = req.art?.index ? req.art.index : Math.ceil(req.due - t);
      if (seconds !== req.seconds) {
        req.seconds = seconds;
        slRefreshScore(req.q);
      }
    }
  } catch {
    slLog("tick_error", {});
  }
}
function slClear(name: string) {
  if (!name) return;
  try {
    if (mod.HasUIWidgetWithName(name)) {
      const w = mod.FindUIWidgetWithName(name);
      try {
        mod.SetUIWidgetVisible(w, false);
      } catch {}
      mod.DeleteUIWidget(w);
    }
    slTrash.delete(name);
  } catch {
    slTrash.add(name);
  }
}
function slFree(id: number, p: mod.Player) {
  try {
    if (mod.IsPlayerValid(p)) mod.EnableUIInputMode(false, p);
    slUnlock.delete(id);
  } catch {
    slUnlock.set(id, p);
  }
}
function slClose(o: SLState) {
  o.menuPress = undefined;
  if (o.menu) {
    const name = o.menu;
    o.menu = "";
    slFree(o.id, o.p);
    slClear(name);
  }
}
function slHide(o: SLState) {
  if (o.dot) {
    slClear(o.dot + "_ready");
    slClear(o.dot);
    o.dot = "";
    o.flash = -1;
  }
}
function slCancel(o: SLState) {
  o.openOnRelease = false;
  o.quote = undefined;
  slClose(o);
  slHide(o);
  o.pick = -1;
}
function slFundsLabel(balance: number) {
  return mod.Message(mod.stringkeys.sr_trial, balance);
}
function slPriceLabel(c: number, balance: number) {
  if (slProhibited(c)) return mod.Message(mod.stringkeys[slOptions[c]]);
  const cost = slPrices[c],
    short = cost - balance;
  return short > 0
    ? mod.Message(mod.stringkeys[slOptions[c] + "_short"], cost, short)
    : mod.Message(mod.stringkeys[slOptions[c] + "_cost"], cost);
}
function slRefreshMenu(o: SLState) {
  const balance = squadScores.balance(o.q);
  if (!o.menu || o.shown === balance) return;
  mod.SetUITextLabel(find(o.menu + "_test"), slFundsLabel(balance));
  for (const c of slOptions.keys()) {
    const ok = squadScores.canPay(o.q, c),
      w = find(o.menu + "_text" + c);
    mod.SetUIButtonEnabled(find(o.menu + "_" + c), ok);
    mod.SetUITextLabel(w, slPriceLabel(c, balance));
    mod.SetUITextColor(w, ok ? slVec(0.93, 0.97, 1) : slVec(1, 0.68, 0.49));
  }
  o.shown = balance;
}
function slMenu(o: SLState) {
  const p = o.p,
    name = "SRMenu_" + o.id + "_" + ++slSeq,
    a = mod.UIAnchor,
    d = mod.UIDepth.AboveGameUI;
  const dark = slVec(0.025, 0.06, 0.09),
    light = slVec(0.93, 0.97, 1),
    accent = slVec(0.3, 0.82, 0.91);
  o.menu = name;
  o.until = slNow() + 30;
  o.shown = undefined;
  try {
    mod.AddUIContainer(
      name,
      slVec(0, 0),
      slVec(520, 98 + 52 * slMenuOrder.length),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      dark,
      0.96,
      mod.UIBgFill.Solid,
      d,
      p
    );
    const root = mod.FindUIWidgetWithName(name);
    const label = (
      suffix: string,
      value: mod.Message,
      y: number,
      height: number,
      size: number,
      color: mod.Vector,
      x = 0,
      width = 494
    ) => {
      mod.AddUIText(
        name + suffix,
        slVec(x, y),
        slVec(width, height),
        a.TopCenter,
        root,
        true,
        0,
        dark,
        0,
        mod.UIBgFill.None,
        value,
        size,
        color,
        1,
        a.Center,
        d,
        p
      );
    };
    label("_title", mod.Message(mod.stringkeys.sr_title), 10, 38, 24, light);
    const balance = squadScores.balance(o.q);
    label("_test", slFundsLabel(balance), 49, 28, 17, accent);
    for (const [row, i] of slMenuOrder.entries()) {
      const banned = slProhibited(i),
        b = name + "_" + i,
        y = 86 + 52 * row;
      mod.AddUIButton(
        b,
        slVec(banned ? -70 : 0, y),
        slVec(banned ? 340 : 480, 44),
        a.TopCenter,
        root,
        true,
        0,
        dark,
        0.8,
        mod.UIBgFill.Solid,
        true,
        light,
        i === slCancelId ? 0.06 : 0.14,
        dark,
        0.6,
        accent,
        0.35,
        accent,
        0.45,
        accent,
        0.6,
        d,
        p
      );
      mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b), mod.UIButtonEvent.ButtonDown, true);
      mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b), mod.UIButtonEvent.ButtonUp, true);
      label(
        "_text" + i,
        i === slCancelId ? mod.Message(mod.stringkeys.sr_cancel) : slPriceLabel(i, balance),
        y,
        44,
        19,
        i === slCancelId ? accent : light,
        banned ? -70 : 0,
        banned ? 340 : 494
      );
      if (banned) label("_ban" + i, mod.Message(mod.stringkeys.sr_prohibited), y, 44, 22, slVec(1, 0.18, 0.18), 170, 140);
    }
    slRefreshMenu(o);
    mod.EnableUIInputMode(true, p);
    slLog("open", { q: o.q, balance, prices: slPrices });
  } catch {
    slCancel(o);
    slLog("menu_error", { q: o.q });
  }
}
function slDot(o: SLState, t: number) {
  if (o.pick < 0 || o.menu || t < o.ready || slBusy.has(o.q) || slReserved.has(o.q) || slBlocked(o.id, t)) {
    slHide(o);
    return;
  }
  if (!o.dot) {
    const name = "SRAim_" + o.id + "_" + ++slSeq,
      a = mod.UIAnchor,
      d = mod.UIDepth.AboveGameUI;
    o.dot = name;
    mod.AddUIContainer(
      name,
      slVec(0, 0),
      slVec(9, 9),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      slVec(0, 0),
      1,
      mod.UIBgFill.Solid,
      d,
      o.p
    );
    const root = mod.FindUIWidgetWithName(name);
    mod.AddUIContainer(
      name + "_dot",
      slVec(0, 0),
      slVec(3, 3),
      a.Center,
      root,
      true,
      0,
      slVec(1, 1, 1),
      1,
      mod.UIBgFill.Solid,
      d,
      o.p
    );
    mod.AddUIText(
      name + "_ready",
      slVec(0, 64),
      slVec(392, 34),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      slVec(0, 0),
      0.72,
      mod.UIBgFill.Solid,
      mod.Message(mod.stringkeys[slReadyStrings[o.pick]]),
      20,
      slVec(1, 0.25, 0.2),
      1,
      a.Center,
      d,
      o.p
    );
  }
  const phase = Math.floor(t * 2) % 2;
  if (phase !== o.flash) {
    mod.SetUITextAlpha(mod.FindUIWidgetWithName(o.dot + "_ready"), phase ? 0.5 : 1);
    o.flash = phase;
  }
}
function slRefreshScore(q: string) {
  for (const [id, key] of squadScores.members) if (key === q) slRefreshMember(id, q);
}
function slRefreshMember(id: number, q: string) {
    try {
      if (squadScores.members.get(id) !== q || squadScores.squadDeparted.has(id)) return;
      const p = squadScores.squadOwners.get(id);
      if (!p || !mod.IsPlayerValid(p) || squadScores.sqWho(p, id) !== 0) return;
      const probe: SQProbe = { s: "", a: "-" },
        live = squadScores.readKey(p, probe);
      squadScores.displaySquadScore(p, id, {
        q: live ?? null,
        v: live ? (squadScores.wallet(live)?.points ?? 0) : null,
        s: probe.s,
        a: probe.a,
        valid: probe.valid,
        ui: "init"
      });
    } catch {
      squadScores.recordUiError();
    }
}
type SLKit = {
  p: mod.Player;
  life: ScoreLife;
  dead: boolean;
  revived?: boolean;
  attempted?: boolean;
  confirmed?: boolean;
  tries?: number;
};
const slKits = new Map<number, SLKit>();
function slOwnsDevice(p: mod.Player) {
  return mod.HasEquipment(p, mod.Gadgets.Misc_PortalGadget) === true;
}
function slHolding(p: mod.Player) {
  return slOwnsDevice(p) && mod.IsInventorySlotActive(p, mod.InventorySlots.GadgetTwo) === true;
}
function slGrant(o: SLState) {
  const p = o.p,
    g = mod.Gadgets.Misc_PortalGadget;
  let kit = slKits.get(o.id);
  if (!kit || kit.life !== o.life) {
    kit = { p, life: o.life, dead: false };
    slKits.set(o.id, kit);
  }
  if (kit.dead || kit.confirmed || (kit.tries ?? 0) >= 4 || !slAuth(o, p, false)) return;
  if (!o.inv) invSample(o, slNow(), "start");
  kit.tries = (kit.tries ?? 0) + 1;
  let have = mod.HasEquipment(p, g);
  if (have === false && !kit.attempted) {
    kit.attempted = true;
    mod.AddEquipment(p, g, mod.InventorySlots.GadgetTwo);
    have = mod.HasEquipment(p, g);
    invSample(o, slNow(), "grant");
  }
  if (have === true) {
    kit.confirmed = true;
    slLog(kit.attempted ? "grant" : "preexisting", { q: o.q, have: true });
  } else if (kit.tries === 4) slLog("unconfirmed", { q: o.q, attempted: kit.attempted === true });
}
function slRevived(p: mod.Player, life: ScoreLife) {
  try {
    if (!squadScores.live || !life.death || life.held || life.ticketAI || !mod.IsPlayerValid(p)) return;
    const id = mod.GetObjId(p),
      kit = slKits.get(id),
      owner = squadScores.squadOwners.get(id);
    if (
      !kit?.dead ||
      kit.life !== life ||
      !slSame(kit.p, p) ||
      squadScores.squadDeparted.has(id) ||
      !owner ||
      !slSame(owner, p) ||
      squadScores.sqWho(p, id) !== 0
    )
      return;
    kit.revived = true;
  } catch {}
}
function slDeath(p: mod.Player) {
  try {
    artHide(mod.GetObjId(p));
  } catch {}
  try {
    const id = mod.GetObjId(p),
      life = playerScores.life(p);
    if (life && squadScores.sqWho(p, id) === 0) slKits.set(id, { p, life, dead: true });
  } catch {}
  slInterrupt(p, "death");
}
function slDeploy(p: mod.Player) {
  try {
    invBirth.set(mod.GetObjId(p), { p, t: slNow() });
  } catch {}
  try {
    const id = mod.GetObjId(p),
      kit = slKits.get(id);
    if (kit && slSame(kit.p, p)) slKits.delete(id);
  } catch {}
  slInterrupt(p, "deploy");
}
function slPermitted(p: mod.Player, id: number) {
  if (
    !squadScores.live ||
    !mod.IsPlayerValid(p) ||
    squadScores.squadDeparted.has(id) ||
    activeMove(id) ||
    squadScores.sqWho(p, id) !== 0
  )
    return;
  const life = playerScores.life(p),
    priorKit = slKits.get(id);
  if (priorKit?.dead && priorKit.life === life && (!priorKit.revived || !slSame(priorKit.p, p))) return;
  if (
    !life ||
    life.held ||
    life.death ||
    life.spawnOOB ||
    life.ticketAI ||
    mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true
  )
    return;
  const z = mod.SoldierStateBool;
  if (
    mod.GetSoldierState(p, z.IsAISoldier) !== false ||
    mod.GetSoldierState(p, z.IsAlive) !== true ||
    mod.GetSoldierState(p, z.IsManDown) !== false ||
    mod.GetSoldierState(p, z.IsInVehicle) !== false ||
    mod.IsSquadLeader(p) !== true
  )
    return;
  const q = squadScores.readKey(p, { s: "", a: "-" }),
    side = initialTeam(p);
  if (!q || !side || !q.startsWith(side + "/") || squadScores.members.get(id) !== q) return;
  if (priorKit?.dead && priorKit.life === life) {
    priorKit.dead = false;
    priorKit.revived = false;
  }
  return { life, q, side };
}
function slAuth(o: SLState, p: mod.Player, held = true) {
  if (slOps.get(o.id) !== o || o.epoch !== initialEpoch || !slSame(o.p, p)) return false;
  const a = slPermitted(p, o.id);
  const valid = !!a && a.life === o.life && a.q === o.q && a.side === o.side;
  o.lastAuthorized = valid;
  return valid && (!held || slHolding(p));
}
function slInput(p: mod.Player) {
  const id = mod.GetObjId(p),
    o = slOps.get(id);
  if (!o || !slSame(o.p, p)) return;
  if (!slAuth(o, p)) {
    slEndOp(id, "permission");
    return;
  }
  return o;
}

function slReleaseRay(ray: SLRay) {
  if (slRays.get(ray.op.id) === ray) slRays.delete(ray.op.id);
  if (slReserved.get(ray.op.q) === ray) slReserved.delete(ray.op.q);
}
function slAbandon(ray: SLRay, why: string) {
  slReleaseRay(ray);
  artStale.add(ray.op.id);
  const until = ray.expires + SL_LATE_GRACE;
  slDraining.set(ray.op.id, { p: ray.op.p, until, n: ray.serial });
  slLog(why, { n: ray.serial, until });
}
function slEndOp(id: number, reason: string) {
  const o = slOps.get(id);
  if (!o) return;
  const ray = slRays.get(id);
  if (ray) slAbandon(ray, reason);
  slOps.delete(id);
  slCancel(o);
}
function slInterrupt(p: mod.Player, why: string) {
  if (!slOps.size) return;
  try {
    const id = mod.GetObjId(p),
      o = slOps.get(id);
    if (o && slSame(p, o.p)) slEndOp(id, why);
  } catch {}
}

// Slot history also guards the single retry after a lost device.
type SLInv = {
  i: number;
  start: number;
  last: number;
  beat: number;
  n: number;
  g: number;
  a: string;
  since: number;
  h: number;
  safe: boolean;
  lost: number;
  grant: number;
};
const invBirth = new Map<number, { p: mod.Player; t: number }>();
let invSerial = 0,
  invNext = 0,
  invUntil = 0,
  invFocus: SLState | undefined;
function invReset() {
  invBirth.clear();
  invSerial = invNext = invUntil = 0;
  try { invLogReset(); } catch { /* Optional counters cannot block squad cleanup. */ }
  invFocus = undefined;
}
function invReady(o: SLState, t: number) {
  const b = invBirth.get(o.id);
  return !b || !slSame(o.p, b.p) || t >= b.t + 1;
}
function invSlots(p: mod.Player) {
  const k = mod.InventorySlots,
    a: string[] = [];
  function test(s: mod.InventorySlots, label: string) {
    const active = mod.IsInventorySlotActive(p, s);
    if (active === true) a.push(label);
    else if (active !== false) a.push("?");
  }
  test(k.GadgetTwo, "G2");
  test(k.PrimaryWeapon, "P");
  test(k.SecondaryWeapon, "S");
  if (!a.length) {
    test(k.GadgetOne, "G1");
    test(k.ClassGadget, "C");
    test(k.MeleeWeapon, "M");
    test(k.Throwable, "T");
    test(k.MiscGadget, "X");
    test(k.Callins, "L");
  }
  return a.join("+") || "-";
}
function invSample(o: SLState, t: number, e = "", input = false) {
  try {
    let v = o.inv;
    if (!v) {
      if (e !== "start") return;
      o.inv = v = {
        i: ++invSerial,
        start: t,
        last: t,
        beat: t,
        n: 0,
        g: 0,
        a: "",
        since: t,
        h: -1,
        safe: true,
        lost: -1,
        grant: -1
      };
      if (!invUntil) invUntil = t + 90;
      if (!invFocus && t < invUntil) {
        invFocus = o;
        invNext = t + 0.1;
      }
    }
    if (input) v.safe = false;
    if (e === "grant" || e === "retry") {
      v.g++;
      v.grant = t;
    }
    let a = "?",
      h = -1;
    try {
      a = invSlots(o.p);
    } catch {}
    try {
      const b = mod.HasEquipment(o.p, mod.Gadgets.Misc_PortalGadget);
      h = b === true ? 1 : b === false ? 0 : -1;
    } catch {}
    const was = v.a,
      ms = Math.round((t - v.since) * 1000),
      changed = a !== was || h !== v.h;
    if (a !== "P" || h < 0 || t - v.last > 1.5) v.safe = false;
    if (a !== was) v.since = t;
    v.a = a;
    v.h = h;
    v.last = t;
    v.n++;
    if (h !== 0) v.lost = -1;
    if (!e) e = changed ? "change" : o === invFocus && t - v.beat >= 10 ? "heartbeat" : "";
    if (!e || !invLogAllowed(e, input)) return;
    v.beat = t;
    // Diagnostic snapshot only. Never resolve squad identity from a log sample.
    const ok = o.lastAuthorized === undefined ? -1 : +o.lastAuthorized;
    invRecord(o, v, t, e, was, ms, ok);
  } catch {}
}
function invInput(p: mod.Player, e: string) {
  try {
    const o = slOps.get(mod.GetObjId(p));
    if (o && slSame(o.p, p)) invSample(o, slNow(), e, true);
  } catch {}
}
function invFast(t: number) {
  const o = invFocus;
  if (t > invUntil) {
    invFocus = undefined;
    return;
  }
  if (!o || t < invNext || !Number.isFinite(t)) return;
  invNext = t + 0.1;
  if (slOps.get(o.id) !== o || !o.inv || o.inv.n > 1050) {
    invFocus = undefined;
    return;
  }
  invSample(o, t);
}
function invPoll(o: SLState, kit: SLKit, t: number) {
  try {
    if (!o.inv) invSample(o, t, "start");
    else invSample(o, t);
    const v = o.inv;
    if (
      !v ||
      !kit.attempted ||
      !kit.confirmed ||
      kit.dead ||
      kit.life !== o.life ||
      !v.safe ||
      v.g !== 1 ||
      v.h !== 0 ||
      t - v.grant > 3.25 ||
      t - v.grant < 0.5 ||
      o.menu ||
      o.pick >= 0 ||
      o.aim ||
      o.fire ||
      slRays.has(o.id) ||
      slUnlock.has(o.id)
    )
      return;
    if (v.lost < 0) {
      v.lost = t;
      return;
    }
    if (
      t - v.lost < 0.75 ||
      !slAuth(o, o.p, false) ||
      invSlots(o.p) !== "P" ||
      mod.HasEquipment(o.p, mod.Gadgets.Misc_PortalGadget) !== false
    )
      return;
    v.safe = false;
    try {
      mod.AddEquipment(o.p, mod.Gadgets.Misc_PortalGadget, mod.InventorySlots.GadgetTwo);
    } finally {
      invSample(o, t, "retry");
    }
  } catch {}
}
function slCommit(ray: SLRay, xyz: number[], t: number) {
  const o = ray.op,
    q = o.q,
    n = ray.serial,
    c = ray.choice,
    cost = slPrices[c],
    wallet = ray.wallet;
  if (
    !slAuth(o, o.p) ||
    slBusy.has(q) ||
    slReserved.has(q) ||
    squadScores.wallet(q) !== wallet ||
    !squadScores.canPay(q, c) ||
    (c === SL_APC && apcCount(o.side) >= APC.perTeam)
  ) {
    slLog("failed", { q, n, c, cost, balance: squadScores.balance(q), stage: "accept" });
    return false;
  }
  const delay = slDelay(c);
  const req: SLRequest = {
    cost,
    serial: n,
    choice: c,
    q,
    side: o.side,
    epoch: o.epoch,
    due: t + delay,
    seconds: delay,
    point: xyz
  };
  if (c === 0) {
    req.art = artBegin(xyz,t);
    if (!k81Attach(req,o)) { slLog("art_k81_rejected",{n,q}); return false; }
  }
  if (slSmoke(c)) req.sm = smBegin(o, wallet, xyz, t);
  if (c >= SL_SUPPLY) req.drop = dropBegin(o, ray, xyz, t);
  const at = xyz.map((x) => Math.round(x * 100) / 100),
    ledger = squadScores.sqBucket(q),
    before = wallet.points,
    after = before - cost;
  let charged = false;
  try {
    if (cost > 0) {
      squadScores.debit(wallet, ledger, cost);
      charged = true;
    }
    slBusy.set(q, req);
    slAccepted.add(req);
    if (slBusy.get(q) !== req || !slAccepted.has(req)) throw Error("unregistered");
  } catch {
    if (charged) {
      squadScores.refund(wallet, ledger, cost, before);
    }
    if (slBusy.get(q) === req) slBusy.delete(q);
    slAccepted.delete(req);
    slLog(charged ? "refund" : "failed", { q, n, c, cost, before, after: wallet.points, stage: "register" });
    return false;
  }
  slLog("accepted", { q, n, c, variant: slNames[c], team: req.side, at, cost, before, after, due: req.due });
  if (req.giver81) slLog("art_k81_owner",{n,q,giver:req.giver81.id,cost,before,after:wallet.points});
  smAccepted(req, ray);
  if (req.art) artAlertStart(req);
  if (req.drop) dropAccepted(req);
  return true;
}
function slStartRay(o: SLState, t: number) {
  const p = o.p,
    eye = mod.GetSoldierState(p, mod.SoldierStateVector.EyePosition);
  const aim = mod.Normalize(mod.GetSoldierState(p, mod.SoldierStateVector.GetFacingDirection));
  const start = mod.Add(eye, aim),
    end = mod.Add(start, mod.Multiply(aim, 2000));
  if (![...slXYZ(start), ...slXYZ(end)].every(Number.isFinite)) return;
  const wallet = squadScores.wallet(o.q);
  if (!wallet || o.quote !== wallet || !squadScores.canPay(o.q, o.pick)) {
    slLog("failed", {
      q: o.q,
      c: o.pick,
      stage: "fire",
      balance: squadScores.balance(o.q),
      cost: slPrices[o.pick]
    });
    slCancel(o);
    slNotice(p, "sr_failed");
    return;
  }
  const ray: SLRay = {
    wallet,
    op: o,
    serial: ++slSeq,
    choice: o.pick,
    expires: t + SL_RAY_TIMEOUT,
    start,
    aim
  };
  smBefore(ray, eye);
  slCancel(o);
  slRays.set(o.id, ray);
  slReserved.set(o.q, ray);
  slLog("ray", { q: o.q, n: ray.serial, c: ray.choice });
  try {
    mod.RayCast(p, start, end);
  } catch {
    if (slRays.get(o.id) === ray) {
      slReleaseRay(ray);
      slLog("ray_error", { n: ray.serial });
      slNotice(p, "sr_miss");
    }
  }
}
function slRayReply(p: mod.Player, point?: mod.Vector) {
  if (!slDraining.size && !slRays.size) return false;
  try {
    const id = mod.GetObjId(p),
      late = slDraining.get(id);
    if (late && slSame(late.p, p)) {
      slDraining.delete(id);
      slLog("late", { id, n: late.n });
      return true;
    }
    const ray = slRays.get(id);
    if (!ray || !slSame(ray.op.p, p)) return false;
    const o = ray.op,
      q = o.q,
      t = slNow();
    const reserved = slReserved.get(q) === ray;
    if (!reserved || !Number.isFinite(t) || t >= ray.expires || !slAuth(o, p) || slBusy.has(q)) {
      slReleaseRay(ray);
      slLog("stale", { n: ray.serial });
      return true;
    }
    if (!point) {
      slReleaseRay(ray);
      slNotice(p, "sr_miss");
      slLog("miss", { n: ray.serial });
      return true;
    }
    const xyz = slXYZ(point),
      from = slXYZ(ray.start),
      axis = slXYZ(ray.aim);
    const diff = xyz.map((v, i) => v - from[i]),
      along = diff[0] * axis[0] + diff[1] * axis[1] + diff[2] * axis[2];
    if (
      !xyz.every(Number.isFinite) ||
      !Number.isFinite(along) ||
      along < -0.05 ||
      along > 2000.5 ||
      diff.some((v, i) => Math.abs(v - axis[i] * along) > 0.5)
    ) {
      slLog("bad_point", { n: ray.serial });
      return true;
    }
    slReleaseRay(ray);
    if (!slCommit(ray, xyz, t)) slNotice(p, "sr_failed");
    else slRefreshScore(q);
    return true;
  } catch {
    slLog("reply_error", {});
    return false;
  }
}
function slAimStart(p: mod.Player) {
  let o: SLState | undefined;
  try {
    o = slInput(p);
    if (!o || o.menu || o.aim) return;
    o.aim = true;
    // Right click dismisses only unaccepted UI state. Accepted requests are untouched.
    const pending = slRays.get(o.id);
    if (!o.menu && o.pick < 0 && !o.openOnRelease && (!pending || pending.op !== o)) return;
    if (pending?.op === o) slAbandon(pending, "ui_cancel");
    slCancel(o);
    slLog("cancel", { q: o.q });
  } catch {
    if (o) slCancel(o);
  }
}
function slStop(p: mod.Player, aim: boolean) {
  try {
    const o = slOps.get(mod.GetObjId(p));
    if (!o || !slSame(p, o.p)) return;
    if (aim) {
      o.aim = false;
      return;
    }
    const open = o.fire && o.openOnRelease === true;
    o.fire = false;
    o.openOnRelease = false;
    // Open on the release of a complete click, not while the opening mouse button is held.
    if (!open || o.menu || o.pick >= 0 || o.aim || slInput(p) !== o) return;
    if (slBlocked(o.id, slNow())) {
      slNotice(p, "sr_expired");
      return;
    }
    if (slUnlock.has(o.id) || slBusy.has(o.q) || slReserved.has(o.q)) return;
    slCancel(o);
    slMenu(o);
  } catch {}
}
function slButton(p: mod.Player, b: mod.UIWidget, e: mod.UIButtonEvent) {
  let o: SLState | undefined;
  try {
    const down = mod.Equals(e, mod.UIButtonEvent.ButtonDown);
    const up = mod.Equals(e, mod.UIButtonEvent.ButtonUp);
    if (!down && !up) return;
    o = slInput(p);
    if (!o?.menu) return;
    const name = mod.GetUIWidgetName(b);
    let choice = -1;
    for (const i of slMenuOrder) if (name === o.menu + "_" + i) choice = i;
    if (choice < 0) return;
    if (down) {
      o.menuPress = name;
      return;
    }
    // A release without a matching press on this exact current menu is not a selection.
    const pressed = o.menuPress;
    o.menuPress = undefined;
    if (pressed !== name && choice !== slCancelId) return;
    o.openOnRelease = false;
    // ButtonUp is a UI event. It alone cannot release a held gadget trigger.
    // If input focus ate FireStop, only an explicit released state may clear the latch.
    if (o.fire) {
      try {
        if (mod.GetSoldierState(p, mod.SoldierStateBool.IsFiring) === false) o.fire = false;
      } catch {}
    }
    const t = slNow();
    if (choice < slCancelId && Number.isFinite(t) && t < o.until && !squadScores.canPay(o.q, choice)) {
      slLog("short", {
        q: o.q,
        c: choice,
        stage: "select",
        balance: squadScores.balance(o.q),
        cost: slPrices[choice]
      });
      slRefreshMenu(o);
      return;
    }
    slCancel(o);
    if (
      choice === slCancelId ||
      !Number.isFinite(t) ||
      t >= o.until ||
      slUnlock.has(o.id) ||
      slReserved.has(o.q) ||
      slBusy.has(o.q)
    ) {
      slLog("cancel", { q: o.q });
      return;
    }
    if (choice === SL_APC && apcCount(o.side) >= APC.perTeam) {
      slNotice(p, "sr_apc_limit");
      return;
    }
    o.quote = squadScores.wallet(o.q);
    o.pick = choice;
    o.ready = t + 0.5;
    slLog("select", { q: o.q, c: choice, cost: slPrices[choice], balance: squadScores.balance(o.q) });
    slNotice(p, "sr_selected");
  } catch {
    if (o) slCancel(o);
  }
}
function slFireStart(p: mod.Player) {
  let o: SLState | undefined;
  try {
    o = slInput(p);
    if (!o || o.fire) return;
    o.fire = true;
    if (o.menu) return;
    if (o.pick < 0) {
      o.openOnRelease = !o.aim && !slRays.has(o.id);
      return;
    }
    const t = slNow();
    if (
      !Number.isFinite(t) ||
      t < o.ready ||
      !o.dot ||
      slUnlock.has(o.id) ||
      slBlocked(o.id, t) ||
      slReserved.has(o.q) ||
      slBusy.has(o.q)
    )
      return;
    slStartRay(o, t);
  } catch {
    if (o) slCancel(o);
  }
}
let invRows = 0, invEdges = 0, invEvents = 0;
function invLogReset() {
  invRows = invEdges = invEvents = 0;
}
function invLogAllowed(e: string, input: boolean) {
  if (input) return ++invEvents <= 16;
  if (e === "change") return ++invEdges <= 32;
  return ++invRows <= 36 || e === "retry";
}
function invRecord(o: SLState, v: SLInv, t: number, e: string, was: string, ms: number, ok: number) {
  try {
    const { a, h } = v;
    console.log(
      "[SQINV] " +
        JSON.stringify({
          r: tickets.b20Round,
          t: Math.round(t * 100) / 100,
          i: v.i,
          q: o.q,
          e,
          a,
          was,
          ms,
          h,
          ok,
          m: +!!o.menu,
          u: +slUnlock.has(o.id),
          n: v.n,
          g: v.g
        })
    );
  } catch {}
}
const SMOKE_FX = {
  scale: 3,
  speed: 0.2,
  offsetM: 7.5,
  radiusM: 15,
  cleanupSec: 60
} as const;
const smOffsets = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
].map(([x, z]) => [x * SMOKE_FX.offsetM, z * SMOKE_FX.offsetM]);
function smBegin(o: SLState, wallet: SquadAccount, center: number[], acceptedAt: number): SMPlan {
  const [x, y, z] = center;
  const spots = [center, ...smOffsets.map(([dx, dz]) => [x + dx, y, z + dz])];
  return { p: o.p, life: o.life, id: o.id, wallet, spots, acceptedAt };
}
function smReleasePlayer(id: number) {
  for (const r of slAccepted) if (r.sm?.id === id) r.sm.left = true;
  for (const g of smGroups) {
    const a = g.trace?.req.sm;
    if (a?.id === id) a.left = true;
  }
}
function smRefund(req: SLRequest) {
  if (req.cost === 0) return 0;
  const account = req.sm!.wallet,
    q = req.q;
  if (squadScores.wallet(q) !== account) {
    slLog("smoke_expired_wallet", { n: req.serial, q, cost: req.cost });
    return 0;
  }
  const ledger = squadScores.sqBucket(q),
    before = account.points;
  squadScores.refund(account, ledger, req.cost);
  slLog("refund", {
    q,
    n: req.serial,
    c: req.choice,
    cost: req.cost,
    before,
    after: account.points,
    stage: "smoke"
  });
  return req.cost;
}
function smPrefab(variant: SMVariant | "artillery") {
  if (variant === "artillery") throw Error("separate artillery FX");
  const f = mod.RuntimeSpawn_Common;
  if (variant === "airburst") return f.FX_Gadget_SmokeBarrage_AirBurst_Det;
  if (variant === "cluster") return f.FX_Gadget_SmokeBarrage_Cluster_Det;
  return f.FX_Grenade_Smoke_Detonation_Upgraded;
}
function smDispatch(req: SLRequest, t: number) {
  const a = req.sm!,
    q = req.q,
    n = req.serial;
  const first = a.burstAt === undefined;
  const variants: SMVariant[] = first ? ["airburst"] : ["cluster", "upgraded"];
  const spots = a.spots;
  const groups: SMGroup[] = variants.map((variant) => ({
    variant,
    choice: req.choice,
    serial: n,
    items: [],
    until: t + SMOKE_FX.cleanupSec,
    attempts: 0
  }));
  const ids = new Set<number>();
  for (const g of smGroups) for (const h of g.items) if (h.id !== undefined) ids.add(h.id);
  for (const g of groups) smGroups.add(g);
  for (const [i, v] of spots.entries())
    for (const group of groups) {
      const h: SMHandle = { index: i, at: v, raw: undefined, enabled: false };
      group.items.push(h);
      let stage = "spawn";
      try {
        const raw = mod.SpawnObject(smPrefab(group.variant), slVec(v[0], v[1], v[2]), slVec(0, 0));
        if (raw == null || raw === false) throw Error("missing object");
        if (typeof raw !== "number") h.raw = raw;
        stage = "id";
        const id = typeof raw === "number" ? raw : mod.GetObjId(raw);
        if (!Number.isInteger(id) || id < 0) throw Error("invalid id");
        h.id = id;
        if (ids.has(id)) {
          stage = "duplicate";
          h.skip = true;
          throw Error("reused id");
        }
        ids.add(id);
        stage = "lookup";
        const fx = mod.GetVFX(id);
        if (fx == null || mod.GetObjId(fx) !== id) throw Error("invalid VFX");
        h.fx = fx;
        if (h.raw == null) h.raw = fx;
        if (mod.IsValid(fx) === false) throw Error("invalid VFX handle");
        stage = "scale";
        mod.SetVFXScale(fx, SMOKE_FX.scale);
        stage = "speed";
        mod.SetVFXSpeed(fx, SMOKE_FX.speed);
      } catch {
        h.failure = stage;
      }
    }
  let started = 0;
  for (const i of spots.keys())
    for (const group of groups) {
      const h = group.items[i];
      if (h.failure) continue;
      try {
        h.enabled = true;
        mod.EnableVFX(h.fx!, true);
        started++;
      } catch {
        h.failure = "enable";
      }
    }
  let firedAt = t;
  try {
    const now = slNow();
    if (Number.isFinite(now) && now > firedAt) firedAt = now;
  } catch {}
  const scheduled = req.due;
  if (first) {
    a.burstAt = firedAt;
    a.burstCount = started;
    req.due = firedAt + SM_GAP;
    req.seconds = 1;
  }
  const refunded = !first && started === 0 && !a.burstCount ? smRefund(req) : 0;
  for (const group of groups) {
    group.until = firedAt + SMOKE_FX.cleanupSec;
    const { variant, items } = group;
    const errors = items.filter((h) => !!h.failure);
    const report = {
      n,
      q,
      c: req.choice,
      variant,
      ids: items.map((h) => h.id ?? null),
      calls: items.length,
      started: items.length - errors.length,
      scheduled,
      atTime: firedAt,
      delay: smRound(firedAt - a.acceptedAt),
      gap: first ? null : smRound(firedAt - a.burstAt!),
      next: first ? req.due : null,
      cleanupAt: group.until,
      ...SMOKE_FX,
      at: spots.map((v) => v.map(smRound)),
      placement: "fixed_xz",
      probes: 0,
      fallback: 0
    };
    if (errors.length)
      slLog("smoke_failed", { ...report, errors: errors.map((h) => [h.index, h.failure]), refunded });
    else slLog("smoke_fx", report);
    group.items = items.filter((h) => !h.failure);
    if (!group.items.length) smGroups.delete(group);
    if (errors.length) {
      const cleanup: SMGroup = { variant, choice: req.choice, serial: n, items: errors, until: t, attempts: 0 };
      smGroups.add(cleanup);
      smClean(cleanup, t, "abort");
    }
    if (a.traced && group.items.length) {
      group.trace = { req, began: firedAt, next: 0 };
      smTrack(group, firedAt);
    }
  }
  if (!first) {
    const total = (a.burstCount ?? 0) + started;
    slLog("complete", {
      q,
      n,
      c: req.choice,
      cost: req.cost,
      effect: "smoke_fx",
      airburst: a.burstCount,
      cluster: groups.find((g) => g.variant === "cluster")!.items.length,
      upgraded: groups.find((g) => g.variant === "upgraded")!.items.length,
      ground: total,
      started: total,
      full: total === 15,
      burstAt: a.burstAt,
      clusterAt: firedAt,
      upgradedAt: firedAt,
      gap: smRound(firedAt - a.burstAt!),
      visible: "unknown"
    });
  }
}
type SMVariant = "airburst" | "cluster" | "upgraded";
type SMHandle = {
  at: number[];
  index: number;
  failure?: string;
  raw: mod.Object | undefined;
  fx?: mod.VFX;
  id?: number;
  enabled: boolean;
  skip?: boolean;
};
type SMGroup = {
  variant: SMVariant | "artillery";
  choice: number;
  trace?: SmokeTrace;
  serial: number;
  items: SMHandle[];
  until: number;
  attempts: number;
};
const smGroups = new Set<SMGroup>();
function smClean(group: SMGroup, t: number, reason: string) {
  const remaining: SMHandle[] = [],
    ids = group.items.map((h) => h.id ?? null);
  let stopErrors = 0;
  for (const h of group.items) {
    if (h.skip) continue;
    if (h.enabled && h.fx != null)
      try {
        mod.EnableVFX(h.fx, false);
        h.enabled = false;
      } catch {
        stopErrors++;
      }
    if (h.raw == null) {
      remaining.push(h);
      continue;
    }
    try {
      mod.UnspawnObject(h.raw);
    } catch {
      remaining.push(h);
    }
  }
  group.items = remaining;
  group.attempts++;
  if (!remaining.length || group.attempts >= 3 || reason === "round_end") smGroups.delete(group);
  else group.until = t + 1;
  slLog(group.variant === "artillery" ? "art_cleanup" : "smoke_cleanup", {
    n: group.serial,
    c: group.choice,
    variant: group.variant,
    reason,
    attempt: group.attempts,
    pending: remaining.length,
    ids,
    stopErrors
  });
}
function smTick(t: number) {
  for (const group of smGroups)
    if (t >= group.until) smClean(group, t, "limit");
    else if (group.trace) smTrack(group, t);
}
function smReset() {
  smokeSamples = 0;
  for (const group of smGroups) smClean(group, 0, "round_end");
}
const openingHudName = "TOKAI_OpeningDeploy_";
type OpeningHud = {
  epoch: number;
  start: number;
  step: number;
  shown: number[];
  next: number;
  errors: number[];
  mask: number;
  last: number;
};
let openingHud: OpeningHud | undefined,
  openingHudCleanup = 0,
  openingReleases = 0;
const openingJoins = new Map<number, { p: mod.Player; t: number }>();
function openingLog(event: string, info: object) {
  try {
    console.log(
      "[OP08] " + JSON.stringify({ epoch: initialEpoch, t: Math.round(teamTime() * 10) / 10, event, ...info })
    );
  } catch {}
}
function openingHuman(p: mod.Player) {
  try {
    if (openingReleases >= 4 || initialHuman(p) !== true) return;
    const id = mod.GetObjId(p),
      join = openingJoins.get(id);
    openingReleases++;
    openingLog("deploy", { id, join: join && slSame(p, join.p) ? join.t : null, open: +preOpen });
  } catch {}
}
function openingHudRemove() {
  if (openingHudCleanup <= 0) return;
  --openingHudCleanup;
  let pending = 0;
  for (const side of [1, 2])
    try {
      const name = openingHudName + side;
      if (mod.HasUIWidgetWithName(name)) {
        const w = mod.FindUIWidgetWithName(name);
        try {
          mod.SetUIWidgetVisible(w, false);
        } catch {}
        mod.DeleteUIWidget(w);
      }
      if (mod.HasUIWidgetWithName(name)) pending |= side;
    } catch {
      pending |= side;
    }
  if (!pending) openingHudCleanup = 0;
  if (!openingHudCleanup) openingLog("removed", { pending });
}
function openingHudEnd(epoch?: number) {
  if (epoch !== undefined && openingHud?.epoch !== epoch) return;
  if (openingHud) {
    openingLog("end", {
      open: +preOpen,
      step: openingHud.step,
      visible: openingHud.mask,
      errors: openingHud.errors
    });
    openingHud = undefined;
    openingHudCleanup = 8;
  }
  openingHudRemove();
}
function openingHudBegin(epoch: number) {
  if (epoch !== initialEpoch || !initialStarted || preOpen) return;
  openingHudCleanup = 0;
  openingReleases = 0;
  openingHud = {
    epoch,
    start: teamTime(),
    step: 0,
    shown: [-1, -1],
    next: -1,
    errors: [0, 0],
    mask: 0,
    last: -1
  };
  openingHudTick();
}
function openingHudStep(epoch: number, step: number) {
  if (!openingHud || openingHud.epoch !== epoch) return;
  openingHud.step = step;
  openingHud.next = -1;
  openingHudTick();
}
function openingHudTick() {
  const a = openingHud;
  if (!a) {
    if (openingHudCleanup) openingHudRemove();
    return;
  }
  if (a.epoch !== initialEpoch || preOpen || !initialStarted) {
    openingHudEnd(a.epoch);
    return;
  }
  const now = teamTime();
  if (a.next >= 0 && (!Number.isFinite(now) || now < a.next)) return;
  a.next = Number.isFinite(now) ? now + 0.25 : 0;
  const elapsed = a.step === 0 && now - a.start >= 1 ? 1 : a.step;
  const seconds = collectingRoster ? Math.max(0, OPEN_ROSTER_SECONDS - elapsed) : 0;
  let mask = 0,
    parent = 0,
    gauge = 0,
    attached = 0;
  for (const side of [1, 2]) {
    const i = side - 1,
      name = openingHudName + side;
    let phase = "root";
    try {
      const v = pointGaugeViews.get(side);
      const root = v ? v.root : mod.GetUIRoot(),
        receiver = v ? v.receiver : mod.GetTeam(side);
      if (v) {
        attached |= side;
        try {
          if (mod.GetUIWidgetVisible(root)) parent |= side;
          if (mod.GetUIWidgetVisible(v.friendly.total)) gauge |= side;
        } catch {}
      }
      const label = () =>
        seconds
          ? mod.Message(mod.stringkeys.deploy_countdown, seconds)
          : mod.Message(mod.stringkeys.deploy_balancing);
      phase = "create";
      const exists = mod.HasUIWidgetWithName(name);
      if (!exists)
        addText(
          name,
          mod.CreateVector(0, 190, 0),
          mod.CreateVector(382, 40, 0),
          root,
          label(),
          21,
          mod.CreateVector(1, 1, 1),
          mod.CreateVector(0.02, 0.05, 0.08),
          0.82,
          mod.UIBgFill.Solid,
          receiver
        );
      phase = "find";
      const w = mod.FindUIWidgetWithName(name, root);
      phase = "label";
      if (exists && a.shown[i] !== seconds) mod.SetUITextLabel(w, label());
      a.shown[i] = seconds;
      phase = "read";
      if (mod.GetUIWidgetVisible(w) === false) mod.SetUIWidgetVisible(w, true);
      if (mod.GetUIWidgetVisible(w) === true) mask |= side;
    } catch {
      a.shown[i] = -1;
      if (++a.errors[i] === 1) openingLog("error", { side, phase, seconds });
    }
  }
  if (
    seconds !== a.last &&
    (seconds === OPEN_ROSTER_SECONDS || seconds === 10 || seconds === 5 || seconds === 1 || seconds === 0)
  )
    openingLog("hud", { seconds, attached, parent, gauge, visible: mask, errors: a.errors });
  a.last = seconds;
  a.mask = mask;
}

// AboveGameUI is required on the deploy screen. Keep team hints below the
// objective strip and above the artillery warning. Never affect another player.
function teamHint(name: string, p: mod.Player, label?: mod.Message, hq = false) {
  const exists = mod.HasUIWidgetWithName(name);
  if (label === undefined) {
    if (exists) {
      const w = mod.FindUIWidgetWithName(name);
      try { mod.SetUIWidgetVisible(w, false); } catch {}
      mod.DeleteUIWidget(w);
    }
    return;
  }
  if (!exists)
    addText(name, mod.CreateVector(0, 190, 0), mod.CreateVector(382, 40, 0),
      mod.GetUIRoot(), label, 21, hq ? mod.CreateVector(1, .88, .3) : mod.CreateVector(1, 1, 1),
      mod.CreateVector(.02, .05, .08), .82, mod.UIBgFill.Solid, p);
  const widget = mod.FindUIWidgetWithName(name);
  if (exists) mod.SetUITextLabel(widget, label);
  mod.SetUIWidgetDepth(widget, mod.UIDepth.AboveGameUI);
}
// The ordinary countdown is shared. A wait message is private to the joiner.
function lateHint(slot: InitialSlot, next?: InitialSlot["hint"]) {
  if (slot.hint === next || slot.token === undefined) return;
  slot.hint = next;
  try {
    const label = !next ? undefined : next === "verify" ? mod.Message(mod.stringkeys.late_verify)
      : next === "capacity" ? mod.Message(mod.stringkeys.late_capacity)
      : mod.Message(mod.stringkeys.deploy_balancing);
    teamHint("TOKAI_Admission_" + slot.token, slot.player, label);
  } catch { openingLog("late_ui_error", { id: slot.id, state: next ?? "remove" }); }
}
const miniNotes = new Map<number, { name: string; until: number }>();
function miniClear(id: number) {
  const n = miniNotes.get(id);
  if (n) {
    slClear(n.name);
    miniNotes.delete(id);
  }
}
function miniNote(p: mod.Player, k: string, seconds = 3, arg?: number) {
  try {
    const id = mod.GetObjId(p),
      name = "TOKAI_Mini_" + id,
      now = slNow();
    if (!Number.isFinite(now) || !mod.IsPlayerValid(p)) return;
    miniClear(id);
    const label = arg === undefined ? mod.Message(mod.stringkeys[k]) : mod.Message(mod.stringkeys[k], arg);
    miniNotes.set(id, { name, until: now + seconds });
    mod.AddUIText(name, slVec(340, 328), slVec(554, 26), mod.UIAnchor.BottomLeft, label, p);
    const w = mod.FindUIWidgetWithName(name);
    mod.SetUITextSize(w, 15);
    mod.SetUITextAnchor(w, mod.UIAnchor.Center);
    mod.SetUIWidgetDepth(w, mod.UIDepth.AboveGameUI);
    mod.SetUIWidgetBgFill(w, mod.UIBgFill.Solid);
    mod.SetUIWidgetBgColor(w, slVec(0.02, 0.05, 0.08));
    mod.SetUIWidgetBgAlpha(w, 0.7);
    mod.SetUITextAlpha(w, 1);
    mod.SetUITextColor(w, slVec(1, 1, 1));
  } catch {}
}
type SmokeTrace = { req: SLRequest; began: number; next: number };
let smokeSamples = 0;
function smRound(x: number) {
  return Math.round(x * 100) / 100;
}
function smDistance(a: number[], b: number[]) {
  return smRound(Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2));
}
function smReadPos(o: mod.Player | mod.VFX) {
  const v = slXYZ(mod.GetObjectPosition(o));
  return v.every(Number.isFinite) ? v.map(smRound) : undefined;
}
function smActor(p: mod.Player, id: number, life: ScoreLife, center?: number[]) {
  try {
    const owner = squadScores.squadOwners.get(id);
    if (!owner || squadScores.squadDeparted.has(id)) return { state: "left" };
    if (!slSame(p, owner) || !mod.IsPlayerValid(p) || playerScores.life(p) !== life)
      return { state: "changed" };
    if (life.death || life.held || mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true)
      return { state: "inactive" };
    const pos = smReadPos(p);
    return pos ? { state: "same", pos, d: center ? smDistance(pos, center) : undefined } : { state: "invalid" };
  } catch {
    return { state: "error" };
  }
}
function smTrack(group: SMGroup, t: number) {
  const trace = group.trace;
  if (!trace) return;
  const dt = t - trace.began;
  if (dt < [0, 3, 12][trace.next]) return;
  const req = trace.req,
    a = req.sm!;
  const sample = trace.next++;
  if (trace.next >= 3) group.trace = undefined;
  try {
    const actor = a.left ? { state: "left", pos: undefined } : smActor(a.p, a.id, a.life, req.point);
    const measured = group.items.map((h, i) => {
      try {
        if (!h.fx || mod.IsValid(h.fx) === false) return "invalid";
        if (mod.GetObjId(h.fx) !== h.id) return "changed";
        const pos = smReadPos(h.fx);
        if (!pos) return "bad";
        return [...pos, smDistance(pos, h.at), actor.pos ? smDistance(pos, actor.pos) : null];
      } catch {
        return "error";
      }
    });
    slLog("smoke_read", {
      n: req.serial,
      c: req.choice,
      variant: group.variant,
      indices: group.items.map((h) => h.index),
      sample,
      dt: smRound(dt),
      actor,
      measured
    });
  } catch {}
}
function smBefore(ray: SLRay, eye: mod.Vector) {
  try {
    const o = ray.op;
    if (slSmoke(ray.choice) && smokeSamples < 8)
      ray.source = {
        eye: slXYZ(eye).map(smRound),
        aim: slXYZ(ray.aim).map((v) => Math.round(v * 10000) / 10000),
        actor: smActor(o.p, o.id, o.life)
      };
  } catch {}
}
function smAccepted(req: SLRequest, ray: SLRay) {
  try {
    const a = req.sm;
    if (!a || smokeSamples >= 8) return;
    smokeSamples++;
    a.traced = true;
    const fire = ray.source;
    slLog("smoke_source", {
      n: req.serial,
      c: req.choice,
      id: a.id,
      fire,
      fireD: fire?.actor.pos ? smDistance(fire.actor.pos, req.point) : null,
      accepted: smActor(a.p, a.id, a.life, req.point)
    });
  } catch {}
}
const ART = {
  delay: 12,
  spacing: 1,
  ring: 11.25,
  range: 5,
  timeout: 1.5,
  ttl: 12,
  rayBudget: 12
} as const;
type ArtRay = {
  req: SLRequest;
  p: mod.Player;
  id: number;
  end: number;
  reply: (state: string, point?: mod.Vector) => void;
};
const artRays = new Map<number, ArtRay>(),
  artCooling = new Map<number, number>(),
  artStale = new Set<number>();
let artBudget = 0;
function artBegin(xyz: number[], t: number): ArtPlan {
  const spots: ArtSpot[] = [];
  for (let k = 0; k < 8; k++) {
    const angle = 2 * Math.PI * Math.random();
    // Sample by area so impacts do not cluster at the center.
    const radius = ART.ring * Math.sqrt(Math.random());
    spots.push({
      axis: [xyz[0] + radius * Math.cos(angle), xyz[1], xyz[2] + radius * Math.sin(angle)],
      status: "new"
    });
  }
  return { accepted: t, spots, index: 0, fx: 0, lastProbe: t, pending: 0, calls: 0 };
}
function artRayEnd(r: ArtRay, state: string, point?: mod.Vector) {
  if (artRays.get(r.id) !== r) return;
  artRays.delete(r.id);
  const late = state === "timeout" || state === "left";
  if (late) artStale.add(r.id);
  artCooling.set(r.id, late ? r.end + 5.5 : slNow() + 0.2);
  if (r.req.epoch !== initialEpoch || !squadScores.live) return;
  try {
    r.reply(state, point);
  } catch {
    slLog("art_ray_error", { n: r.req.serial, id: r.id });
  }
}
function artReply(p: mod.Player, point?: mod.Vector) {
  if (!artRays.size) return false;
  try {
    const r = artRays.get(mod.GetObjId(p));
    if (!r || !slSame(r.p, p)) return false;
    const t = slNow();
    artRayEnd(r, !Number.isFinite(t) || t >= r.end ? "timeout" : point ? "hit" : "miss", point);
    return true;
  } catch {
    return false;
  }
}
function artRay(req: SLRequest, t: number, from: number[], to: number[], reply: ArtRay["reply"]) {
  if (artBudget <= 0) return false;
  const vertical = from[1] - to[1] > 2000;
  let pick: mod.Player | undefined,
    rank = 3;
  for (const [id, p] of squadScores.squadOwners)
    try {
      if (
        artRays.has(id) ||
        (artStale.has(id) && !vertical) ||
        artCooling.has(id) ||
        squadScores.squadDeparted.has(id) ||
        slRays.has(id) ||
        slDraining.has(id) ||
        !mod.IsPlayerValid(p)
      )
        continue;
      const o = slOps.get(id);
      if (
        o &&
        (o.menu ||
          o.pick >= 0 ||
          o.aim ||
          o.fire ||
          slBusy.get(o.q) !== req ||
          !vertical ||
          (req.art ? t + 7 > req.due + (7 - req.art.index) * ART.spacing : t + ART.timeout > req.due))
      )
        continue;
      const m = mixSeen.get(id);
      if (!m || !slSame(m.p, p)) continue;
      const priority = m.ai ? 0 : o ? 2 : 1;
      if (priority < rank) {
        pick = p;
        rank = priority;
        if (!rank) break;
      }
    } catch {}
  if (!pick) return false;
  const id = mod.GetObjId(pick),
    r: ArtRay = { req, p: pick, id, end: t + ART.timeout, reply };
  artRays.set(id, r);
  artBudget--;
  try {
    const filter = mod.CreateRaycastFilter();
    mod.SetAllRaycastFilters(filter, false);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.Terrain, true);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.StaticModel, true);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.Collision, true);
    if (!vertical) mod.SetRaycastFilter(filter, mod.RaycastFilters.Vehicle, true);
    mod.RayCast(pick, slVec(from[0], from[1], from[2]), slVec(to[0], to[1], to[2]), filter);
  } catch {
    artRayEnd(r, "error");
  }
  return true;
}
function artTick(t: number) {
  artBudget = ART.rayBudget;
  for (const [id, end] of artCooling) if (t >= end) artCooling.delete(id);
  for (const r of artRays.values()) if (t >= r.end) artRayEnd(r, "timeout");
}
function artProbe(req: SLRequest, t: number) {
  const a = req.art!;
  if (t - a.lastProbe < 0.2 || a.index >= a.spots.length) return;
  for (let i = 0; i < 4 && artBudget > 0; i++) {
    const spot = a.spots.find(
      (s, k) => s.status === "new" && k >= a.index && t + 0.001 < req.due + (k - a.index) * ART.spacing
    );
    if (!spot) return;
    const [x, y, z] = spot.axis;
    spot.status = "waiting";
    if (
      artRay(req, t, [x, y + 2000, z], [x, y - 500, z], (state, point) => {
        if (spot.status !== "waiting") return;
        spot.status = state;
        if (state !== "hit" || !point) return;
        const v = slXYZ(point);
        if (
          !v.every(Number.isFinite) ||
          Math.abs(v[0] - x) > 0.1 ||
          Math.abs(v[2] - z) > 0.1 ||
          v[1] > y + 2000 ||
          v[1] < y - 500
        ) {
          spot.status = "off_axis";
          return;
        }
        spot.at = v;
      })
    )
      a.lastProbe = t;
    else {
      spot.status = "new";
      return;
    }
  }
}
function artDistance(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
function slBlocked(id: number, t: number) {
  if (artRays.has(id) || (artStale.has(id) && artCooling.has(id))) return true;
  const wait = slDraining.get(id);
  if (!wait) return false;
  if (t < wait.until) return true;
  slDraining.delete(id);
  slLog("retry_ready", { id, n: wait.n });
  return false;
}
const ART_VISUAL = { lift: 0.25, scale: 2, speed: 0.65 } as const;
function artFx(req: SLRequest, at: number[], t: number) {
  const visual = [at[0], at[1] + ART_VISUAL.lift, at[2]];
  const h: SMHandle = { index: req.art!.index, at, raw: undefined, enabled: false };
  const group: SMGroup = {
    variant: "artillery",
    choice: 0,
    serial: req.serial,
    items: [h],
    until: t + ART.ttl,
    attempts: 0
  };
  let step = "spawn";
  try {
    const raw = mod.SpawnObject(
      mod.RuntimeSpawn_Common.FX_ArtilleryStrike_Explosion_GS,
      slVec(visual[0], visual[1], visual[2]),
      slVec(0, 0)
    );
    if (raw == null || raw === false) throw Error(step);
    if (typeof raw !== "number") h.raw = raw;
    step = "id";
    const id = typeof raw === "number" ? raw : mod.GetObjId(raw);
    if (!Number.isInteger(id) || id < 0) throw Error(step);
    h.id = id;
    for (const g of smGroups)
      if (g.items.some((i) => i.id === id)) {
        h.skip = true;
        step = "duplicate";
        throw Error(step);
      }
    step = "lookup";
    const fx = mod.GetVFX(id);
    if (fx == null || mod.GetObjId(fx) !== id || mod.IsValid(fx) === false) throw Error(step);
    h.fx = fx;
    if (h.raw == null) h.raw = fx;
    let scale = false,
      speed = false;
    try {
      mod.SetVFXScale(fx, ART_VISUAL.scale);
      scale = true;
    } catch {}
    try {
      mod.SetVFXSpeed(fx, ART_VISUAL.speed);
      speed = true;
    } catch {}
    step = "enable";
    h.enabled = true;
    mod.EnableVFX(fx, true);
    smGroups.add(group);
    req.art!.fx++;
    let measured: number[] | undefined;
    try {
      measured = smReadPos(fx);
    } catch {}
    return {
      id,
      ok: true,
      model: "GS",
      v: visual.map(smRound),
      measured: measured ?? null,
      scale: scale ? ART_VISUAL.scale : null,
      speed: speed ? ART_VISUAL.speed : null
    };
  } catch {
    if (h.raw != null && !h.skip) {
      smGroups.add(group);
      smClean(group, t, "abort");
    }
    return { id: h.id, ok: false, error: step };
  }
}
function artStep(req: SLRequest, t: number) {
  const a = req.art!;
  if (a.index < a.spots.length) {
    const spot = a.spots[a.index],
      at = spot.at;
    const fx = at ? artFx(req, at, t) : undefined;
    const checks = at && fx?.ok ? areaCall(req, at, t) : undefined;
    slLog("art_impact", {
      n: req.serial,
      shell: a.index + 1,
      elapsed: smRound(t - a.accepted),
      axis: spot.axis.map(smRound),
      at: at?.map(smRound),
      surface: spot.status,
      fx,
      ...checks
    });
    if (!at) spot.status = "skipped";
    a.index++;
    if (a.index < a.spots.length) {
      req.due = Math.max(t, slNow()) + ART.spacing;
      return false;
    }
  }
  if (areaAllowed(req)) scheduleArtilleryLog(t);
  slLog("complete", {
    q: req.q,
    n: req.serial,
    c: req.choice,
    cost: req.cost,
    effect: "artillery",
    shells: a.index,
    fx: a.fx,
    damageCalls: a.calls,
    pending: a.pending,
    verified: false
  });
  return true;
}
const AREA15 = { radius: 5, impulse: 1, damage: 100, watch: 13, maxP: 12, maxV: 6, tail: 3, txMax: 2 } as const;
type AP15 = { p: mod.Player; id: number; life: ScoreLife; eye?: number[]; row: any[] };
type AV15 = { v: mod.Vehicle; id: number; row: any[]; gone: boolean };
type Watch15 = {
  req: SLRequest;
  at: number[];
  n: number;
  shell: number;
  t: number;
  players: AP15[];
  vehicles: AV15[];
  next: boolean;
  sync: boolean;
  limit: number;
};
const areaW = new Set<Watch15>();
// K8-58. One index per observation. A numeric ID only narrows the lookup.
// Reuse the current crew reads and keep this index out of the logged rows.
type AreaSeat15 = { member: mod.Player; vehicle: mod.Vehicle; vehicleId: number };
function areaCrew15(epoch: number) {
  return {
    epoch, complete: true,
    state: new Map<number, boolean | undefined>(),
    byPlayer: new Map<number, AreaSeat15 | null>(),
    vehicles: new Set<number>(),
    conflict: new Set<number>()
  };
}
type AreaCrew15 = ReturnType<typeof areaCrew15>;
function areaOccupancy15(s: AreaCrew15, p: mod.Player, id: number): number | null {
  let state: boolean | undefined;
  try { state = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle); } catch {}
  if (s.state.has(id)) state = undefined;
  s.state.set(id, state);
  return state === false ? null : -1;
}
function areaSeat15(s: AreaCrew15, actor: AP15): number | null {
  try {
    const { p, id, life } = actor;
    if (!Number.isSafeInteger(id) || id < 0 || mod.IsPlayerValid(p) !== true) return -1;
    if (s.epoch !== initialEpoch || roundFinishing || life.held ||
        squadScores.squadDeparted.has(id) || playerScores.lifeById(id) !== life) return -1;
    const state = s.state.get(id), seat = s.byPlayer.get(id);
    // An explicit on-foot state needs no vehicle lookup. A conflicting crew entry stays unknown.
    if (state === false && seat === undefined) return null;
    if (!s.complete || state !== true || !seat || !Number.isSafeInteger(seat.vehicleId) ||
        s.conflict.has(seat.vehicleId)) return -1;
    const { member, vehicle, vehicleId } = seat;
    if (mod.IsValid(vehicle) !== true || areaId(vehicle) !== vehicleId ||
        mod.IsPlayerValid(member) !== true || mod.Equals(p, member) !== true ||
        playerScores.life(member) !== life || playerScores.life(p) !== life) return -1;
    if (s.epoch !== initialEpoch || roundFinishing || life.held || squadScores.squadDeparted.has(id)) return -1;
    return vehicleId;
  } catch { return -1; }
}
function areaReset() {
  k81Traces.clear();
  areaW.clear();
  resetArtilleryLog();
}
function areaAllowed(req: SLRequest) {
  try {
    return !slProhibited(req.choice);
  } catch {
    return false;
  }
}
function areaId(p: mod.Player | mod.Vehicle) {
  try {
    if (p != null) {
      const id = mod.GetObjId(p);
      if (Number.isInteger(id) && id >= 0) return id;
    }
  } catch {}
  return null;
}
function areaHp(p: mod.Player) {
  try {
    const hp = mod.GetSoldierState(p, mod.SoldierStateNumber.CurrentHealth);
    if (Number.isFinite(hp)) return smRound(hp);
  } catch {}
  return null;
}
function areaPlayer(p: mod.Player, at: number[], sample: AreaCrew15): AP15 | undefined {
  try {
    const id = areaId(p),
      life = playerScores.life(p);
    if (id === null || !life || life.held || !mod.IsPlayerValid(p)) return;
    const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
    if (!pos.every(Number.isFinite)) return;
    const d = artDistance(pos, at);
    if (d > AREA15.watch) return;
    let v: number | null = null,
      max: number | null = null,
      down: boolean | null = null,
      eye: number[] | undefined;
    v = areaOccupancy15(sample, p, id);
    try {
      down = mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown);
    } catch {}
    try {
      max = mod.GetSoldierState(p, mod.SoldierStateNumber.MaxHealth);
    } catch {}
    try {
      const a = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.EyePosition));
      if (a.every(Number.isFinite)) eye = a;
    } catch {}
    return {
      p,
      id,
      life,
      eye,
      row: [
        id,
        initialTeam(p),
        squadScores.sqWho(p, id),
        areaHp(p),
        max,
        ...pos.map(smRound),
        smRound(d),
        v,
        down
      ]
    };
  } catch {
    return;
  }
}
function areaVehicle(v: mod.Vehicle, at: number[], sample: AreaCrew15, expectedId?: number): AV15 | undefined {
  try {
    const id = areaId(v);
    if (id === null) { sample.complete = false; return; }
    if (sample.vehicles.has(id) || (expectedId !== undefined && id !== expectedId)) sample.conflict.add(id);
    sample.vehicles.add(id);
    const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
    if (!pos.every(Number.isFinite)) { sample.complete = false; return; }
    let side = 0;
    const crew: number[] = [];
    try {
      const tm = mod.GetVehicleTeam(v);
      side = mod.Equals(tm, mod.GetTeam(1)) ? 1 : mod.Equals(tm, mod.GetTeam(2)) ? 2 : 0;
    } catch {}
    try {
      const riders = mod.GetAllPlayersInVehicle(v);
      const count = mod.CountOf(riders);
      if (!Number.isInteger(count) || count < 0 || count > 0xffffffff) sample.complete = false;
      for (const i of portalIndices(count)) {
        const member = mod.ValueInArray(riders, i) as mod.Player;
        const rid = areaId(member);
        if (rid === null) { sample.complete = false; continue; }
        crew.push(rid);
        if (!sample.state.has(rid)) continue;
        sample.byPlayer.set(rid, sample.byPlayer.has(rid) ? null : { member, vehicle: v, vehicleId: id });
      }
    } catch { sample.complete = false; }
    return { id, v, gone: false, row: [id, side, ...pos.map(smRound), smDistance(at, pos), crew] };
  } catch {
    sample.complete = false;
    return;
  }
}
function areaWatch(req: SLRequest, at: number[], t: number) {
  const w: Watch15 = {
    req,
    at,
    t,
    n: req.serial,
    shell: req.art!.index + 1,
    players: [],
    vehicles: [],
    next: false,
    sync: false,
    limit: 12
  };
  areaW.add(w);
  const sample = areaCrew15(req.epoch);
  try {
    for (const p of squadScores.squadOwners.values()) {
      const a = areaPlayer(p, at, sample);
      if (a) w.players.push(a);
    }
    w.players.sort((a, b) => a.row[8] - b.row[8] || a.row[2] - b.row[2]);
  } catch {}
  let vehRead = true;
  try {
    const all = mod.GetAllVehicles();
    const count = mod.CountOf(all);
    if (!Number.isInteger(count) || count < 0 || count > 0xffffffff) sample.complete = false;
    for (const i of portalIndices(count)) {
      const a = areaVehicle(mod.ValueInArray(all, i), at, sample);
      if (a && a.row[5] <= AREA15.watch) w.vehicles.push(a);
    }
    w.vehicles.sort((a, b) => a.row[5] - b.row[5]);
  } catch {
    vehRead = false;
  }
  const total = [w.players.length, w.vehicles.length];
  w.players = w.players.slice(0, AREA15.maxP);
  w.vehicles = w.vehicles.slice(0, AREA15.maxV);
  if (!vehRead) sample.complete = false;
  for (const person of w.players) person.row[9] = areaSeat15(sample, person);
  slLog("art_area", {
    n: w.n,
    shell: w.shell,
    at: at.map(smRound),
    side: req.side,
    radius: AREA15.radius,
    impulse: AREA15.impulse,
    damage: 0, playerDamage: AREA15.damage,
    players: w.players.map((x) => x.row),
    vehicles: w.vehicles.map((x) => x.row),
    total,
    vehRead
  });
  return w;
}
function areaAfter(w: Watch15, t: number, phase: string) {
  const sample = areaCrew15(w.req.epoch);
  const players = w.players.map(({ p, id, life }) => {
    try {
      if (life !== playerScores.life(p) || squadScores.squadDeparted.has(id)) return [id, null];
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      const v = areaOccupancy15(sample, p, id);
      return [
        id,
        areaHp(p),
        ...pos.map(smRound),
        mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown),
        initialTeam(p),
        v
      ];
    } catch {
      return [id, null];
    }
  });
  const vehicles = w.vehicles.map((a) =>
    a.gone ? [a.id, null] : (areaVehicle(a.v, w.at, sample, a.id)?.row ?? [a.id, null])
  );
  for (let i = 0; i < players.length; i++) {
    if (players[i].length === 8) players[i][7] = areaSeat15(sample, w.players[i]);
  }
  if (players.length + vehicles.length)
    slLog("art_after", { n: w.n, shell: w.shell, dt: smRound(t - w.t), phase, players, vehicles });
}

// Credit each artillery request to its registered participant,
// not the current squad leader, a numeric ID or a particular deployment.
type K81Source = { p: mod.Player; id: number; owner: RosterOwner };
type K81Trace = { w: Watch15; a: AP15; t: number; inside: boolean; events: number };
const k81Traces = new Set<K81Trace>();
function k81Registered(id: number, p: mod.Player) {
  try {
    if (!Number.isSafeInteger(id) || id < 0 || !squadScores.live || roundFinishing ||
        mod.IsPlayerValid(p) !== true || mod.GetObjId(p) !== id || activeMove(id) ||
        pendingRosterChanges.has(id) || pendingRosterLeaves.has(id) || squadScores.squadDeparted.has(id)) return;
    const owner = rosterOwners.get(id), member = squadScores.squadOwners.get(id);
    if (owner && member && slSame(owner.player, p) && slSame(member, p)) return owner;
  } catch {}
}
function k81Attach(req: SLRequest, o: SLState) {
  const owner = k81Registered(o.id, o.p);
  if (!owner || req.epoch !== initialEpoch || req.side !== o.side || !req.art ||
      (o.side !== 1 && o.side !== 2) || squadScores.sqWho(o.p, o.id) !== 0) return false;
  req.giver81 = { p: o.p, id: o.id, owner };
  return true;
}
function k81Owner(req: SLRequest) {
  const g = req.giver81;
  if (!g || req.epoch !== initialEpoch || !areaAllowed(req) || k81Registered(g.id, g.p) !== g.owner ||
      initialTeam(g.p) !== req.side || squadScores.sqWho(g.p, g.id) !== 0) return;
  return g;
}
function k81Counts(req: SLRequest) {
  try {
    const g = k81Owner(req);
    if (!g) return null;
    const p = g.p;
    return { native: mod.GetPlayerKills(p), kills: mod.GetVariable(mod.ObjectVariable(p, PlayerKillsPlayerVar)),
      score: mod.GetVariable(mod.ObjectVariable(p, ScorePlayerVar)), squad: squadScores.balance(req.q) };
  } catch { return null; }
}
function k81Tag(w: Watch15, a: AP15) {
  return { n:w.n, shell:w.shell, giver:w.req.giver81?.id, victim:a.id };
}
// No award/score mutation here. The existing EarnedKill path is the sole scorer.
function k81Observe(kind: string, victim: mod.Player, attacker: mod.Player) {
  if (!k81Traces.size) return;
  try {
    const t = slNow(), id = areaId(victim), other = areaId(attacker);
    const uiFacts: G81Evidence[] = [];
    for (const x of k81Traces) {
      const {w,a} = x;
      if (x.events >= 8 || a.id !== id || !slSame(a.p, victim) ||
          w.req.epoch !== initialEpoch || t < x.t || t - x.t > AREA15.tail) continue;
      const g = k81Owner(w.req);
      x.events++;
      const matches = !!g && other === g.id && slSame(attacker,g.p);
      const sameLife = playerScores.life(victim) === a.life;
      slLog("art_k81_event", { ...k81Tag(w,a), kind, other, matches,
        sameLife, inside:x.inside, dt:smRound(t-x.t),
        counts:k81Counts(w.req) });
      if (matches && sameLife) uiFacts.push({ req: w.req, life: a.life, trace: x, at: x.t });
    }
    g81RecordEvent(kind, t, uiFacts);
  } catch {}
}
function k81Sweep(t: number) {
  for (const x of k81Traces) {
    const {w,a} = x;
    if (t - x.t < AREA15.tail && t >= x.t && w.req.epoch === initialEpoch) continue;
    k81Traces.delete(x);
    slLog("art_k81_after", { ...k81Tag(w,a), events:x.events, counts:k81Counts(w.req) });
  }
}
function k81Eligible(w: Watch15, a: AP15) {
  try {
    const {p,id,life} = a, b = mod.SoldierStateBool, giver = k81Owner(w.req);
    if (!giver || giver.id === id || !k81Registered(id,p) || playerScores.life(p) !== life ||
        life.held || life.death || life.spawnOOB || initialTeam(p) !== 3 - w.req.side ||
        mod.GetSoldierState(p,b.IsAlive) !== true || mod.GetSoldierState(p,b.IsManDown) !== false ||
        mod.GetSoldierState(p,b.IsInVehicle) !== false) return false;
    const at = slXYZ(mod.GetSoldierState(p,mod.SoldierStateVector.GetPosition));
    return at.every(Number.isFinite) && artDistance(at,w.at) <= AREA15.radius;
  } catch { return false; }
}
function k81Fire(w: Watch15) {
  const {req,at,t} = w;
  if (!k81Owner(req)) { slLog("art_k81_no_owner",{n:w.n,shell:w.shell}); return; }
  const from = [at[0], at[1]+0.06, at[2]], visited = new Set<number>();
  for (const a of w.players) {
    try {
      const end = a.eye;
      if (!end || visited.has(a.id) || !k81Eligible(w,a)) continue;
      visited.add(a.id);
      let resolved = false;
      const tag = k81Tag(w,a);
      const queued = artRay(req,t,from,end,(state) => {
        if (resolved) return;
        resolved = true;
        slLog("art_k81_cover", { ...tag, state });
        if (state !== "miss") return; // Terrain, obstacles, vehicles, timeouts and unknowns block the hit.
        const now = slNow(), g = k81Owner(req);
        if (!g || !areaW.has(w) || !Number.isFinite(now) || now < t || now - t >= ART.timeout ||
            !k81Eligible(w,a)) { slLog("art_k81_skip",{ ...tag, reason:"stale" }); return; }
        const eye = slXYZ(mod.GetSoldierState(a.p,mod.SoldierStateVector.EyePosition));
        if (!eye.every(Number.isFinite) || artDistance(eye,end) > 0.9) {
          slLog("art_k81_skip",{ ...tag, reason:"moved" }); return;
        }
        const x: K81Trace = {w,a,t:now,inside:true,events:0};
        k81Traces.add(x);
        slLog("art_k81_before",{ ...tag, counts:k81Counts(req), hp:areaHp(a.p) });
        try {
          if (k81Owner(req) !== g || !k81Eligible(w,a)) {
            k81Traces.delete(x); slLog("art_k81_skip",{ ...tag,reason:"changed" }); return;
          }
          mod.DealDamage(a.p,AREA15.damage,g.p);
          slLog("art_k81_return",{ ...tag,counts:k81Counts(req) });
        } catch { slLog("art_k81_error",tag); }
        finally { x.inside = false; }
      });
      if (!queued) slLog("art_k81_skip",{ ...tag, reason:"no_ray" });
    } catch { slLog("art_k81_error",k81Tag(w,a)); }
  }
}

function areaCall(req: SLRequest, at: number[], t: number) {
  if (!areaAllowed(req) || !k81Owner(req)) return { area: "prohibited_or_unavailable" };
  let w: Watch15 | undefined;
  try {
    w = areaWatch(req, at, t);
  } catch {
    slLog("art_sample_error", { n: req.serial });
  }
  let area = "error";
  try {
    if (w) w.sync = true;
    // Keep the existing impulse. Player damage is issued once after checking cover.
    mod.ApplyAreaImpulseAndDamage(slVec(at[0], at[1], at[2]), AREA15.radius, AREA15.impulse, 0);
    if (w) k81Fire(w);
    req.art!.calls++;
    area = "issued";
  } catch {
  } finally {
    if (w) w.sync = false;
  }
  if (w)
    try {
      areaAfter(w, slNow(), "now");
    } catch {}
  return { area };
}

function areaHit(p: mod.Player, other: mod.Player, d?: mod.DamageType, k?: mod.DeathType, dead = false) {
  if (!areaW.size) return;
  try {
    const t = slNow(),
      id = areaId(p),
      life = playerScores.life(p);
    if (id === null || !life) return;
    const refs: number[][] = [];
    let sync = false;
    for (const w of areaW) {
      if (t - w.t > AREA15.tail || !w.players.some((a) => a.id === id && a.life === life)) continue;
      if (!dead && w.limit <= 0) continue;
      w.limit--;
      refs.push([w.n, w.shell, smRound(t - w.t)]);
      sync = sync || w.sync;
    }
    if (!refs.length) return;
    let type = "unknown";
    try {
      if (dead && k != null) {
        if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Deserting)) type = "Deserting";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Drowning)) type = "Drowning";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Explosion)) type = "Explosion";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Fall)) type = "Fall";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Fire)) type = "Fire";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Headshot)) type = "Headshot";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Melee)) type = "Melee";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Penetration)) type = "Penetration";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Redeploy)) type = "Redeploy";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Roadkill)) type = "Roadkill";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Weapon)) type = "Weapon";
      } else if (d != null) {
        if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Default)) type = "Default";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Explosion)) type = "Explosion";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Fall)) type = "Fall";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Fire)) type = "Fire";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Headshot)) type = "Headshot";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Melee)) type = "Melee";
      }
    } catch {}
    slLog("art_hit", {
      refs,
      id,
      other: areaId(other),
      kind: dead ? "died" : "damaged",
      type,
      hp: areaHp(p),
      side: initialTeam(p),
      sync
    });
  } catch {}
}
function areaVehicleEvent(v: mod.Vehicle, kind: string) {
  if (!areaW.size) return;
  try {
    const t = slNow(),
      id = areaId(v),
      refs: number[][] = [];
    if (id === null) return;
    for (const w of areaW) {
      if (t - w.t > AREA15.tail) continue;
      for (const a of w.vehicles)
        if (a.id === id) {
          a.gone = true;
          refs.push([w.n, w.shell, smRound(t - w.t)]);
        }
    }
    if (refs.length) slLog("art_vehicle", { refs, id, kind });
  } catch {}
}
function areaTick(t: number) {
  k81Sweep(t);
  try {
    for (const w of areaW) {
      if (t <= w.t) continue;
      if (t - w.t >= AREA15.tail) {
        areaW.delete(w);
        areaAfter(w, t, "tail");
        if (!slAccepted.size && artBudget > 0) {
          const [x, y, z] = w.at;
          const issued = artRay(w.req, t, [x, y + 2000, z], [x, y - 500, z], (state, pt) => {
            let dy: number | null = null;
            if (pt && state === "hit") {
              const v = slXYZ(pt);
              if (v.every(Number.isFinite) && Math.abs(v[0] - x) < 0.1 && Math.abs(v[2] - z) < 0.1)
                dy = smRound(v[1] - y);
            }
            slLog("art_surface", { n: w.n, shell: w.shell, state, dy });
          });
          if (!issued) slLog("art_surface", { n: w.n, shell: w.shell, state: "no_slot", dy: null });
        }
      } else if (!w.next) {
        w.next = true;
        areaAfter(w, t, "next");
      }
    }
    sendArtilleryLog(t, AREA15.txMax);
  } catch {}
}

const WARN17 = { lead: 1, volume: 0.75, audible: 85 };
type ArtAlert = { icon?: mod.WorldIcon; sound?: mod.SFX; last: number; played: number };
const artWarnings = new Map<SLRequest, ArtAlert>();
const artBadges = new Map<number, { name: string; p: mod.Player; side: number }>();
const artTrash = new Map<mod.Object, number>();
let artSerial = 0;
function artDispose(obj: mod.Object) {
  try {
    mod.UnspawnObject(obj);
    artTrash.delete(obj);
  } catch {
    const k = (artTrash.get(obj) ?? 0) + 1;
    if (k >= 3) {
      artTrash.delete(obj);
      slLog("art_dispose_error", {});
    } else artTrash.set(obj, k);
  }
}
function artHide(id: number) {
  const b = artBadges.get(id);
  if (b) {
    slClear(b.name);
    artBadges.delete(id);
  }
}
function artWarnPlayers() {
  const keep = new Set<number>();
  if (artWarnings.size)
    for (const [id, p] of squadScores.squadOwners)
      try {
        if (squadScores.squadDeparted.has(id) || squadScores.sqWho(p, id) !== 0 || !mod.IsPlayerValid(p))
          continue;
        const side = initialTeam(p),
          b = mod.SoldierStateBool;
        if (
          (side !== 1 && side !== 2) ||
          mod.GetSoldierState(p, b.IsAlive) !== true ||
          mod.GetSoldierState(p, b.IsManDown) !== false
        )
          continue;
        const [x, , z] = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        let req: SLRequest | undefined;
        for (const r of artWarnings.keys())
          if (
            r.side === side &&
            r.epoch === initialEpoch &&
            Math.hypot(r.point[0] - x, r.point[2] - z) <= ART.ring + AREA15.radius
          ) {
            req = r;
            break;
          }
        if (!req) continue;
        const old = artBadges.get(id);
        if (old && old.side === side && slSame(old.p, p) && mod.HasUIWidgetWithName(old.name)) {
          keep.add(id);
          continue;
        }
        artHide(id);
        const name = "TOKAI_ArtWarn_" + id + "_" + ++artSerial;
        artBadges.set(id, { name, p, side });
        mod.AddUIText(
          name,
          slVec(0, 242),
          slVec(560, 54),
          mod.UIAnchor.TopCenter,
          mod.GetUIRoot(),
          true,
          0,
          slVec(0.53, 0.025, 0.015),
          0.97,
          mod.UIBgFill.Solid,
          mod.Message(mod.stringkeys.sr_evacuate),
          32,
          slVec(1, 1, 1),
          1,
          mod.UIAnchor.Center,
          mod.UIDepth.AboveGameUI,
          p
        );
        const widget = mod.FindUIWidgetWithName(name);
        mod.SetUIWidgetVisible(widget, true);
        keep.add(id);
        slLog("art_warn", { id, side, n: req.serial });
      } catch {}
  for (const id of artBadges.keys()) if (!keep.has(id)) artHide(id);
}
function artAlertStart(req: SLRequest) {
  if ((req.side !== 1 && req.side !== 2) || !req.art) return;
  const a: ArtAlert = { last: -1, played: 0 },
    [x, y, z] = req.point;
  artWarnings.set(req, a);
  let marker = false;
  try {
    const raw = mod.SpawnObject(mod.RuntimeSpawn_Common.WorldIcon, slVec(x, y + 1.5, z), slVec(0, 0));
    if (raw == null || raw === false || raw === -1) throw Error();
    const icon: mod.WorldIcon = typeof raw === "number" ? mod.GetWorldIcon(raw) : raw;
    a.icon = icon;
    mod.EnableWorldIconImage(icon, false);
    mod.EnableWorldIconText(icon, false);
    const team = mod.GetTeam(req.side);
    if (team == null || !mod.Equals(team, mod.GetTeam(req.side))) throw Error();
    mod.SetWorldIconOwner(icon, team);
    mod.SetWorldIconImage(icon, mod.WorldIconImages.DangerPing);
    mod.SetWorldIconColor(icon, slVec(1, 0.26, 0.04));
    mod.SetWorldIconText(icon, mod.Message(mod.stringkeys.sr_art_marker));
    mod.EnableWorldIconImage(icon, true);
    mod.EnableWorldIconText(icon, true);
    marker = true;
  } catch {
    if (a.icon != null) {
      artDispose(a.icon);
      a.icon = undefined;
    }
  }
  try {
    const raw = mod.SpawnObject(
      mod.RuntimeSpawn_Common.SFX_Projectiles_FlyBys_Shells_Artillery_Incoming_OneShot3D,
      slVec(x, y, z),
      slVec(0, 0)
    );
    if (raw != null && raw !== false && raw !== -1) a.sound = typeof raw === "number" ? mod.GetSFX(raw) : raw;
  } catch {}
  slLog("art_alert", {
    n: req.serial,
    side: req.side,
    marker,
    sound: a.sound != null,
    radius: ART.ring + AREA15.radius
  });
  artWarnPlayers();
}
function artAlertEnd(req: SLRequest) {
  const a = artWarnings.get(req);
  if (!a) return;
  artWarnings.delete(req);
  if (a.icon != null) {
    try {
      mod.EnableWorldIconText(a.icon, false);
    } catch {}
    try {
      mod.EnableWorldIconImage(a.icon, false);
    } catch {}
    artDispose(a.icon);
  }
  if (a.sound != null) {
    try {
      mod.StopSound(a.sound);
    } catch {}
    artDispose(a.sound);
  }
  slLog("art_alert_end", { n: req.serial, played: a.played });
}
function artAlertTick(t: number) {
  for (const obj of artTrash.keys()) artDispose(obj);
  for (const [r, a] of artWarnings)
    try {
      const plan = r.art;
      if (r.epoch !== initialEpoch || !slAccepted.has(r) || !plan) {
        artAlertEnd(r);
        continue;
      }
      if (a.sound == null || a.last === plan.index || t + 0.001 < r.due - WARN17.lead || t + 0.001 >= r.due)
        continue;
      a.last = plan.index;
      const spot = plan.spots[plan.index],
        [x, y, z] = spot.at ?? spot.axis;
      mod.PlaySound(a.sound, WARN17.volume, slVec(x, y, z), WARN17.audible);
      a.played++;
    } catch {
      slLog("art_sound_error", { n: r.serial, shell: a.last + 1 });
    }
  artWarnPlayers();
}
function artAlertReset() {
  for (const r of artWarnings.keys()) artAlertEnd(r);
  for (const id of artBadges.keys()) artHide(id);
  for (let i = 0; i < 2; i++) for (const obj of artTrash.keys()) artDispose(obj);
}

function refillPlayerAmmo(player: mod.Player, current: () => boolean = () => true) {
    let returned = 0, thrown = 0;
    for (const slot of AMMO_MAG_REFILL_SLOTS) {
      // A confirmed leave/round reset or replacement may invalidate this claim.
      if (!current()) return 0;
      // The squad terminal replaces GadgetTwo with an unlimited-use item.
      // A native request on that slot can log SetAmmoRequest and still return.
      if (slot === mod.InventorySlots.GadgetTwo) {
        let terminal: boolean | undefined;
        try { terminal = mod.HasEquipment(player, mod.Gadgets.Misc_PortalGadget); }
        catch { terminal = undefined; }
        if (!current()) return 0;
        if (terminal !== false) {
          if (terminal !== true) {
            try { console.log("[AMMO62] terminal_unknown skip=GadgetTwo"); } catch {}
          }
          continue;
        }
      }
      try {
        mod.SetInventoryMagazineAmmo(player, slot, AMMO_DIRECT_REFILL_AMOUNT);
        returned++;
      } catch {
        thrown++;
      }
    }
    if (thrown) { try { console.log("[AMMO55] returned=" + returned + " thrown=" + thrown + " effect=unverified"); } catch {} }
    if (!current()) return 0;
    return returned;
}
// ============================================================
// SupportDrop.ts : 分隊支援：投下物の共通部分（落下地点の確認・演出・払い戻し）
//
// 弾薬補給・装甲輸送車・JB-2 の3つが使います。
// ============================================================

type DropFx = { raw: mod.Object; fx?: mod.VFX; until: number };

type DropPlan = {
  by: { p: mod.Player; id: number; owner?: RosterOwner };
  wallet: SquadAccount;
  from: number[]; // where the squad leader stood, used for the approach direction
  at: number[];   // current best landing point
  status: "new" | "waiting" | "ready" | "roof";
  floor?: boolean; // second probe below a roof
  tries: number;
  next: number;
  icon?: mod.WorldIcon;
  mover?: DropFx;
  sound?: mod.SFX;
};

type SupplyCrate = { at: number[]; side: number; epoch: number; q: string; until: number; next: number; objs: DropFx[]; icon?: mod.WorldIcon };

type ApcJob = {
  req: SLRequest; at: number[]; side: number; epoch: number; type: number; next: number;
  forced: boolean; before: Set<number>; spawner?: mod.VehicleSpawner; raw?: mod.Object;
  vehicle?: mod.Vehicle; id?: number;
};

const dropFxLive = new Set<DropFx>(),
  supplyCrates = new Set<SupplyCrate>(),
  apcJobs = new Set<ApcJob>(),
  supplyUsed = new Map<number, number>();

let apcCheck = 0;

function dropBegin(o: SLState, ray: SLRay, xyz: number[], t: number): DropPlan {
  return { by: { p: o.p, id: o.id, owner: rosterOwners.get(o.id) }, wallet: ray.wallet, from: slXYZ(ray.start), at: xyz, status: "new", tries: 0, next: t };
}

function dropFinite(v: number[]) { return v.length === 3 && v.every(Number.isFinite); }

function dropObject(prefab: mod.RuntimeSpawn_Common, at: number[], yaw = 0, scale = 1): mod.Object | undefined {
  try {
    const raw = mod.SpawnObject(prefab, slVec(at[0], at[1], at[2]), slVec(0, yaw), slVec(scale, scale, scale));
    if (raw != null && raw !== false && raw !== -1) return raw as mod.Object;
  } catch {}
  return;
}

function dropVfx(prefab: mod.RuntimeSpawn_Common, at: number[], until: number, scale = 1): DropFx | undefined {
  const raw = dropObject(prefab, at);
  if (raw === undefined) return;
  const item: DropFx = { raw, until };
  dropFxLive.add(item);
  try {
    const fx = typeof raw === "number" ? mod.GetVFX(raw) : (raw as unknown as mod.VFX);
    item.fx = fx;
    if (typeof raw === "number") item.raw = fx as unknown as mod.Object;
    if (scale !== 1) try { mod.SetVFXScale(fx, scale); } catch {}
    mod.EnableVFX(fx, true);
  } catch {}
  return item;
}

function dropFree(item?: DropFx) {
  if (!item) return;
  dropFxLive.delete(item);
  if (item.fx != null) try { mod.EnableVFX(item.fx, false); } catch {}
  artDispose(item.raw);
}

function dropIcon(side: number, at: number[], key: string, image: mod.WorldIconImages, color: mod.Vector, lift: number) {
  const raw = dropObject(mod.RuntimeSpawn_Common.WorldIcon, [at[0], at[1] + lift, at[2]]);
  if (raw === undefined) return;
  let icon: mod.WorldIcon | undefined;
  try {
    icon = typeof raw === "number" ? mod.GetWorldIcon(raw) : (raw as unknown as mod.WorldIcon);
    // Set the owner first: an icon without an owner is visible to the enemy.
    mod.EnableWorldIconImage(icon, false);
    mod.EnableWorldIconText(icon, false);
    mod.SetWorldIconOwner(icon, mod.GetTeam(side));
    mod.SetWorldIconImage(icon, image);
    mod.SetWorldIconColor(icon, color);
    mod.SetWorldIconText(icon, mod.Message(mod.stringkeys[key]));
    mod.EnableWorldIconImage(icon, true);
    mod.EnableWorldIconText(icon, true);
    return icon;
  } catch {
    if (icon) artDispose(icon);
  }
  return;
}

function dropAccepted(req: SLRequest) {
  const d = req.drop!, w = mod.WorldIconImages;
  const [key, image, color, lift] = req.choice === SL_SUPPLY ? ["sr_supply_marker", w.Assist, slVec(0.3, 0.9, 0.45), 1.8] as const
    : req.choice === SL_APC ? ["sr_apc_marker", w.Triangle, slVec(0.3, 0.75, 1), 3] as const
    : ["sr_jb2_marker", w.Explosion, slVec(1, 0.35, 0.05), 2] as const;
  d.icon = dropIcon(req.side, d.at, key, image, color, lift);
}

function dropRefund(req: SLRequest, why: string, notice: string) {
  const d = req.drop!;
  let paid = 0;
  if (req.epoch === initialEpoch && req.cost > 0 && squadScores.wallet(req.q) === d.wallet) {
    squadScores.refund(d.wallet, squadScores.sqBucket(req.q), req.cost);
    paid = req.cost;
    slRefreshScore(req.q);
  }
  slLog("refund", { q: req.q, n: req.serial, c: req.choice, cost: paid, stage: why });
  try { if (rosterOwners.get(d.by.id) === d.by.owner && mod.IsPlayerValid(d.by.p)) miniNote(d.by.p, notice, 4); } catch {}
}

function dropClean(req: SLRequest) {
  const d = req.drop;
  if (!d) return;
  if (d.icon) artDispose(d.icon);
  dropFree(d.mover);
  if (d.sound) { try { mod.StopSound(d.sound); } catch {} artDispose(d.sound); }
  d.icon = d.mover = d.sound = undefined;
}

// Find the open-sky surface above the aimed point. Shares the artillery ray pool.
function dropProbe(req: SLRequest, t: number) {
  const d = req.drop!;
  if (d.status !== "new" || t < d.next || d.tries >= 4) return;
  const aim = req.point;
  let from = [aim[0], aim[1] + 2000, aim[2]], to = [aim[0], aim[1] - 500, aim[2]];
  if (d.floor) {
    // Indoors: step back from a wall toward the leader, then look for the floor.
    const dx = d.from[0] - aim[0], dz = d.from[2] - aim[2], n = Math.hypot(dx, dz) || 1;
    from = [aim[0] + (dx / n) * 0.6, aim[1] + 0.5, aim[2] + (dz / n) * 0.6];
    to = [from[0], from[1] - 40, from[2]];
  }
  d.status = "waiting";
  const issued = artRay(req, t, from, to, (state, point) => {
    if (d.status !== "waiting") return;
    const v = state === "hit" && point ? slXYZ(point) : undefined;
    if (!v || !dropFinite(v) || Math.hypot(v[0] - from[0], v[2] - from[2]) > 0.1) {
      d.status = "new";
      d.next = slNow() + 0.2;
      return;
    }
    if (!d.floor && v[1] > aim[1] + 2.5) {
      if (req.choice === SL_APC) { d.status = "roof"; req.due = slNow(); return; } // refund at once
      if (req.choice === SL_SUPPLY) { d.floor = true; d.status = "new"; d.tries = 0; return; }
    }
    d.at = v;
    d.status = "ready";
  });
  if (issued) d.tries++;
  else { d.status = "new"; d.next = t + 0.2; }
}

// Smooth motion of a falling crate or an incoming rocket, once per game tick.
function dropFly(t: number) {
  for (const req of slAccepted) {
    const d = req.drop;
    if (!d || req.epoch !== initialEpoch || req.choice === SL_APC) continue;
    const jb2 = req.choice === SL_JB2, flight = jb2 ? JB2.flight : SUPPLY.fall;
    const left = req.due - t;
    if (left > flight || left < 0) continue;
    try {
      const k = left / flight, dx = d.at[0] - d.from[0], dz = d.at[2] - d.from[2], n = Math.hypot(dx, dz) || 1;
      const pos = jb2
        ? [d.at[0] - (dx / n) * JB2.distance * k, d.at[1] + JB2.height * k, d.at[2] - (dz / n) * JB2.distance * k]
        : [d.at[0], d.at[1] + SUPPLY.height * k, d.at[2]];
      if (!d.mover) {
        if (d.sound) continue; // the model failed to spawn. Do not retry every tick
        const c = mod.RuntimeSpawn_Common;
        d.sound = (dropObject(jb2 ? c.SFX_Projectiles_Flybys_Large_Rocket_Missile_Trail_SimpleLoop3D
          : c.SFX_Soldier_Parachute_Glide_SimpleLoop3D, d.at) as unknown as mod.SFX | undefined);
        if (jb2) d.mover = dropVfx(c.FX_Missile_Javelin_Launch_SmokeTrail, pos, req.due + 2, 3);
        else {
          const raw = dropObject(c.CrateAmmo_01, pos);
          if (raw !== undefined) dropFxLive.add(d.mover = { raw, until: req.due + 5 });
        }
        if (d.sound) {
          if (typeof d.sound === "number") d.sound = mod.GetSFX(d.sound);
          // Everyone hears it, the enemy too. That is the only warning they get.
          mod.PlaySound(d.sound, 1, slVec(d.at[0], d.at[1] + 10, d.at[2]), jb2 ? JB2.audible : 60);
        }
      } else if (jb2) {
        if (d.mover.fx) mod.MoveVFX(d.mover.fx, slVec(pos[0], pos[1], pos[2]), slVec(0, 0));
      } else mod.SetObjectTransform(d.mover.raw as unknown as mod.SpatialObject,
        mod.CreateTransform(slVec(pos[0], pos[1], pos[2]), slVec(0, 0)));
    } catch {}
  }
}

function dropArrive(req: SLRequest, t: number) {
  const d = req.drop!;
  if (d.status === "roof") dropRefund(req, "roof", "sr_apc_roof");
  else if (req.choice === SL_SUPPLY) supplyLand(req, t);
  else if (req.choice === SL_APC) apcBegin(req, t);
  else jb2Hit(req, t);
  dropClean(req);
}

function dropTick(t: number) {
  for (const item of dropFxLive) if (t >= item.until) dropFree(item);
  for (const c of supplyCrates) supplyStep(c, t);
  for (const j of apcJobs) if (!j.vehicle) apcStep(j, t);
  if (t >= apcCheck) {
    apcCheck = t + 3;
    for (const j of apcJobs)
      if (j.vehicle) try { if (mod.IsValid(j.vehicle) === false) apcEnd(j); } catch {}
  }
}

function dropReset() {
  for (const req of slAccepted) dropClean(req);
  for (const c of supplyCrates) supplyEnd(c);
  for (const j of apcJobs) apcEnd(j);
  for (const item of dropFxLive) dropFree(item);
  supplyUsed.clear();
  apcCheck = 0;
}
;
// ============================================================
// SupportSupply.ts : 分隊支援：弾薬補給
//
// 箱の近くにいる味方の弾薬を補充します。数字は Config.ts の SUPPLY。
// ============================================================

function supplyLand(req: SLRequest, t: number) {
  const at = req.drop!.at, c = mod.RuntimeSpawn_Common, objs: DropFx[] = [];
  for (const old of supplyCrates) if (old.q === req.q) supplyEnd(old); // one crate per squad
  const raw = dropObject(c.CrateAmmo_01, at);
  if (raw !== undefined) objs.push({ raw, until: Infinity });
  const ring = dropVfx(c.FX_Gadget_SupplyCrate_Range_Indicator, at, t + SUPPLY.life);
  if (ring) { dropFxLive.delete(ring); objs.push(ring); } // crate owns the ring, including early replacement
  dropVfx(c.FX_Impact_SupplyDrop_Dirt, at, t + 5);
  const icon = dropIcon(req.side, at, "sr_supply_marker", mod.WorldIconImages.Assist, slVec(0.3, 0.9, 0.45), 1.8);
  supplyCrates.add({ at, side: req.side, epoch: req.epoch, q: req.q, until: t + SUPPLY.life, next: t, objs, icon });
  slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: "supply", at: at.map(smRound), crate: raw !== undefined });
}

function supplyEnd(c: SupplyCrate) {
  supplyCrates.delete(c);
  for (const o of c.objs) dropFree(o);
  if (c.icon) artDispose(c.icon);
}

function supplyStep(c: SupplyCrate, t: number) {
  if (t >= c.until || c.epoch !== initialEpoch) return supplyEnd(c);
  if (t < c.next) return;
  c.next = t + 0.5;
  for (const [id, p] of squadScores.squadOwners)
    try {
      if (t < (supplyUsed.get(id) ?? -Infinity) || squadScores.squadDeparted.has(id) || !mod.IsPlayerValid(p) ||
          initialTeam(p) !== c.side || squadScores.sqWho(p, id) !== 0) continue;
      const b = mod.SoldierStateBool;
      if (mod.GetSoldierState(p, b.IsAlive) !== true || mod.GetSoldierState(p, b.IsManDown) !== false ||
          mod.GetSoldierState(p, b.IsInVehicle) === true) continue;
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      if (!dropFinite(pos) || artDistance(pos, c.at) > SUPPLY.radius) continue;
      const current = () => c.epoch === initialEpoch && supplyCrates.has(c) &&
        !squadScores.squadDeparted.has(id) && squadScores.squadOwners.get(id) === p;
      const returned = refillPlayerAmmo(p, current);
      if (!current()) continue;
      supplyUsed.set(id, t + (returned ? SUPPLY.cooldown : 5));
      if (returned) miniNote(p, "sr_supply_got", 2.5);
    } catch {}
}
;
// ============================================================
// SupportApc.ts : 分隊支援：装甲輸送車の投下
//
// マップで出せない車種なら次の車種を試し、全て出せなければ払い戻します。
// 数字は Config.ts の APC。
// ============================================================

function apcCount(side: number) {
  let n = 0;
  for (const j of apcJobs) if (j.side === side) n++;
  for (const r of slAccepted) if (r.choice === SL_APC && r.side === side && r.epoch === initialEpoch) n++;
  return n;
}

function apcVehicles() {
  const all = mod.GetAllVehicles(), list: { v: mod.Vehicle; id: number }[] = [];
  for (const i of portalIndices(mod.CountOf(all))) {
    const v = portalValue<mod.Vehicle>(all, i), id = areaId(v);
    if (id !== null) list.push({ v, id });
  }
  return list;
}

function apcBegin(req: SLRequest, t: number) {
  const j: ApcJob = { req, at: req.drop!.at, side: req.side, epoch: req.epoch, type: 0, next: t + 0.5, forced: false, before: new Set() };
  apcJobs.add(j);
  try {
    for (const { id } of apcVehicles()) j.before.add(id);
    const at = [j.at[0], j.at[1] + APC.lift, j.at[2]], from = req.drop!.from;
    const raw = dropObject(mod.RuntimeSpawn_Common.VehicleSpawner, at, Math.atan2(at[0] - from[0], at[2] - from[2]));
    if (raw === undefined) throw Error("spawner");
    j.raw = raw;
    j.spawner = typeof raw === "number" ? mod.GetVehicleSpawner(raw) : (raw as unknown as mod.VehicleSpawner);
    if (typeof raw === "number") j.raw = j.spawner as unknown as mod.Object;
    // One vehicle per call. Never let the spawner refill itself.
    mod.SetVehicleSpawnerAutoSpawn(j.spawner, false);
    mod.SetVehicleSpawnerVehicleType(j.spawner, APC.types[0]);
    try {
      mod.SetVehicleSpawnerTimeUntilAbandon(j.spawner, APC.abandonSeconds);
      mod.SetVehicleSpawnerKeepAliveAbandonRadius(j.spawner, APC.abandonRadius);
      mod.SetVehicleSpawnerKeepAliveSpawnerRadius(j.spawner, 0);
      mod.SetVehicleSpawnerApplyDamageToAbandonVehicle(j.spawner, true);
    } catch {}
    dropVfx(mod.RuntimeSpawn_Common.FX_Impact_SupplyDrop_Dirt, j.at, t + 5, 2);
  } catch {
    apcFail(j, "spawner");
  }
}

function apcFail(j: ApcJob, why: string) {
  apcEnd(j);
  dropRefund(j.req, "apc_" + why, "sr_apc_failed");
}

function apcEnd(j: ApcJob) {
  apcJobs.delete(j);
  if (j.raw) artDispose(j.raw);
  j.raw = undefined;
}

// The SDK reports nothing from the spawn call, so look for a new vehicle at the
// drop point. If none appears (type not available on this map), try the next type.
function apcStep(j: ApcJob, t: number) {
  if (j.epoch !== initialEpoch) return apcEnd(j);
  try {
    for (const { v, id } of apcVehicles()) {
      if (j.before.has(id)) continue;
      const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
      if (!dropFinite(pos) || artDistance(pos, j.at) > 20) continue;
      if ([...apcJobs].some(o => o !== j && o.id === id)) continue;
      j.vehicle = v;
      j.id = id;
      slLog("complete", { q: j.req.q, n: j.req.serial, c: j.req.choice, cost: j.req.cost, effect: "apc", id, type: j.type });
      return;
    }
    if (t < j.next) return;
    if (j.forced && ++j.type >= APC.types.length) return apcFail(j, "no_vehicle");
    mod.SetVehicleSpawnerVehicleType(j.spawner!, APC.types[j.type]);
    mod.ForceVehicleSpawnerSpawn(j.spawner!);
    j.forced = true;
    j.next = t + APC.verifySeconds;
  } catch {
    apcFail(j, "error");
  }
}

function apcDestroyed(v: mod.Vehicle) {
  if (!apcJobs.size) return;
  const id = areaId(v);
  for (const j of apcJobs) if (j.vehicle && (j.vehicle === v || (id !== null && j.id === id))) apcEnd(j);
}
;
// ============================================================
// SupportJb2.ts : 分隊支援：JB-2 ロケット
//
// 敵だけにダメージを与えます。威力と範囲は Config.ts の JB2。
// ============================================================

function jb2Amount(d: number, core: number, edge: number) {
  if (!(d <= JB2.radius)) return 0;
  if (d <= JB2.core) return core;
  return core + ((edge - core) * (d - JB2.core)) / (JB2.radius - JB2.core);
}

// Damage is dealt to each enemy separately. ApplyAreaImpulseAndDamage cannot
// tell teams apart, so it must never be used here.
function jb2Hit(req: SLRequest, t: number) {
  const d = req.drop!, at = d.at, enemy = 3 - req.side, c = mod.RuntimeSpawn_Common;
  dropVfx(c.FX_Bomb_Mk82_AIR_Detonation, at, t + 15, JB2.fxScale);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, r = JB2.radius * 0.5;
    dropVfx(c.FX_ArtilleryStrike_Explosion_GS, [at[0] + r * Math.cos(a), at[1] + 0.25, at[2] + r * Math.sin(a)], t + 12, 2);
  }
  // Kill credit only while the caller is still on the side that called it.
  let giver: mod.Player | undefined;
  try { if (rosterOwners.get(d.by.id) === d.by.owner && mod.IsPlayerValid(d.by.p) && initialTeam(d.by.p) === req.side) giver = d.by.p; } catch {}
  let players = 0, vehicles = 0, errors = 0;
  const b = mod.SoldierStateBool, roster = mod.AllPlayers();
  for (const i of portalIndices(mod.CountOf(roster)))
    try {
      const p = portalValue<mod.Player>(roster, i);
      if (!mod.IsPlayerValid(p) || initialTeam(p) !== enemy || mod.GetSoldierState(p, b.IsAlive) !== true ||
          mod.GetSoldierState(p, b.IsInVehicle) === true) continue;
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      const amount = dropFinite(pos) ? jb2Amount(artDistance(pos, at), JB2.damage, JB2.edgeDamage) : 0;
      if (amount <= 0) continue;
      if (giver) mod.DealDamage(p, amount, giver);
      else mod.DealDamage(p, amount);
      players++;
    } catch { errors++; }
  try {
    for (const { v } of apcVehicles())
      try {
        const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
        const amount = dropFinite(pos) ? jb2Amount(artDistance(pos, at), JB2.vehicleDamage, JB2.vehicleEdgeDamage) : 0;
        if (amount <= 0 || !jb2EnemyVehicle(v, enemy)) continue;
        mod.DealDamage(v, amount);
        vehicles++;
      } catch { errors++; }
  } catch { errors++; }
  slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: "jb2", at: at.map(smRound), players, vehicles, errors });
}

// A stolen vehicle keeps its crew's side. Any friendly on board protects it.
function jb2EnemyVehicle(v: mod.Vehicle, enemy: number) {
  const riders = mod.GetAllPlayersInVehicle(v), n = mod.CountOf(riders);
  if (!n) return mod.Equals(mod.GetVehicleTeam(v), mod.GetTeam(enemy)) === true;
  for (const i of portalIndices(n)) if (initialTeam(portalValue<mod.Player>(riders, i)) !== enemy) return false;
  return true;
}

/*
MIT License

Copyright (c) 2025 PlumRice

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Additional credits for TOKAI Conquest V6 (MIT)
LabWLM — TOKAI Conquest V6 modifications and integration, 2026–2027.
petra (GitHub: marituki) — end-of-round scoring basis, supply drop,
armored transport, JB-2 and associated support logic, adapted by LabWLM.
Source: https://github.com/marituki/-modified-by-petra-LabWLM-TOKAI_Conquest_V6
Revision: e458bc6c475abcfcd15b11aecbd29625edba6136
The original MIT notice above is retained in full.
*/
