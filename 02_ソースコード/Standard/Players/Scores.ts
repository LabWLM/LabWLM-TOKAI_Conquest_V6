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
