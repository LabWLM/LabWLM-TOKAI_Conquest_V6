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
