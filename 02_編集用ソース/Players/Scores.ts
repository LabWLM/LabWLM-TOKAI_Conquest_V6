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
    if (mod.IsType(value, mod.Types.Number)) return value;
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
  private award(player: mod.Player, points: number) {
    const key = mod.ObjectVariable(player, ScorePlayerVar);
    mod.SetVariable(key, mod.Add(mod.GetVariable(key), points));
    squadScores.credit(player, points);
  }
  awardKill(eventInfo: { eventPlayer: mod.Player; eventDeathType: mod.DeathType }) {
    this.award(eventInfo.eventPlayer, 100);
    if (this.life(eventInfo.eventPlayer)?.point !== undefined) {
      this.award(eventInfo.eventPlayer, 50);
    }
    if (mod.EventDeathTypeCompare(eventInfo.eventDeathType, mod.PlayerDeathTypes.Headshot)) {
      this.award(eventInfo.eventPlayer, 10);
    }
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerKillsPlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, PlayerKillsPlayerVar)), 1)
    );
    this.updateScoreboard(eventInfo.eventPlayer);
  }
  awardAssist(eventInfo: { eventPlayer: mod.Player }) {
    this.award(eventInfo.eventPlayer, 50);
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, KillAssistsPlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, KillAssistsPlayerVar)), 1)
    );
    this.updateScoreboard(eventInfo.eventPlayer);
  }
  awardRevive(eventInfo: { eventPlayer: mod.Player; eventOtherPlayer: mod.Player }) {
    if (!this.validPair(eventInfo)) return;
    this.award(eventInfo.eventOtherPlayer, 100);
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventOtherPlayer, RevivesPlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(eventInfo.eventOtherPlayer, RevivesPlayerVar)), 1)
    );
    this.updateScoreboard(eventInfo.eventOtherPlayer);
  }
  updateScoreboard(Player: mod.Player) {
    // @ai scoreMode
      mod.SetScoreboardPlayerValues(
        Player,
        this.counter(Player, ScorePlayerVar),
        this.counter(Player, PlayerKillsPlayerVar),
        this.counter(Player, PlayerDeathsPlayerVar),
        this.counter(Player, KillAssistsPlayerVar),
        this.counter(Player, CapturesPlayerVar)
      );
    // @ai botScore
  }
  scoreObjective(point: mod.CapturePoint, captured: boolean) {
    const team = captured ? mod.GetCurrentOwnerTeam(point) : mod.GetOwnerProgressTeam(point);
    const players = mod.GetPlayersOnPoint(point);
    for (const index of portalIndices(mod.CountOf(players))) {
      const player = portalValue<mod.Player>(players, index);

      if (mod.IsPlayerValid(player) && mod.Equals(mod.GetTeam(player), team)) this.awardCapture(player);
    }
  }
  awardCapture(Player: mod.Player) {
    mod.SetVariable(
      mod.ObjectVariable(Player, CapturesPlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(Player, CapturesPlayerVar)), 1)
    );
    this.award(Player, 200);
    this.updateScoreboard(Player);
  }
  // @ai botCounters
}
const playerScores = new PlayerScores();

