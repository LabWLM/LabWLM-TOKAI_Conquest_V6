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
const AI_CLASS_WEIGHTS = { Assault: 15, Engineer: 50, Support: 25, Recon: 10 };
const DEFENSE = { enabled: true, count: 2, seconds: 120, focus: 4 };
const CONTEST = {
  enabled: true,
  walk: 5,
  delay: 2,
  outside: 35,
  hold: 4,
  danger: 45,
  avoid: 12,
  deaths: 2,
  history: 24,
  samples: 16,
  quiet: 12,
  gap: 5,
  minChange: 0.002
};
type ContestMode = "stop" | "harass" | "leave";
type Casualty = { side: number; at: number; pos: mod.Vector; life: ScoreLife };
type Contest = {
  side: number;
  at: number;
  p: number;
  sign: number;
  mode?: ContestMode;
  eta: number;
  travel: number;
  inside: Set<number>;
  outside: Set<number>;
  onTime: Set<number>;
  danger: number;
  alive: number;
  redirect?: boolean;
  next?: ContestMode;
};
type AvoidFlag = { side: number; until: number; redirect: boolean };
const casualties: Casualty[] = [];
const contests = new Map<number, Contest>();
const avoidFlags = new Map<number, AvoidFlag>();
let contestDue = 0,
  contestNotes = 0;
function resetContest() {
  defLogReset();
  contests.clear();
  avoidFlags.clear();
  casualties.length = 0;
  contestDue = 0;
  contestNotes = 0;
}
function recordCasualty(p: mod.Player, killer: mod.Player, kind: mod.DeathType, life?: ScoreLife) {
  if (
    !CONTEST.enabled ||
    !DEFENSE.enabled ||
    readyAttackClosed ||
    !pressure.active ||
    !life ||
    life.held ||
    life.death ||
    life.spawnOOB
  )
    return;
  try {
    if (
      !killer ||
      !mod.IsPlayerValid(killer) ||
      mod.Equals(p, killer) ||
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true
    )
      return;
    const side = initialTeam(p);
    if (!side || initialTeam(killer) !== 3 - side) return;
    if (
      kind != null &&
      (mod.EventDeathTypeCompare(kind, mod.PlayerDeathTypes.Redeploy) ||
        mod.EventDeathTypeCompare(kind, mod.PlayerDeathTypes.Deserting))
    )
      return;
    const pos = mod.GetObjectPosition(p);
    if (!pos || ![mod.XComponentOf(pos), mod.YComponentOf(pos), mod.ZComponentOf(pos)].every(Number.isFinite))
      return;
    const at = mod.GetMatchTimeElapsed();
    casualties.push({ side, at, pos, life });
    if (casualties.filter((x) => x.side === side).length > CONTEST.samples)
      casualties.splice(
        casualties.findIndex((x) => x.side === side),
        1
      );
  } catch (error) {
    defenseFault("casualty", error);
  }
}
function cancelCasualty(life: ScoreLife) {
  for (let i = casualties.length - 1; i >= 0; i--) if (casualties[i].life === life) casualties.splice(i, 1);
}
function contestSide(f: DefenseFlag) {
  return f.side || contests.get(f.id)?.side || 0;
}
function contestOwnerChange(f: DefenseFlag, side: number) {
  contests.delete(f.id);
  if (side && avoidFlags.get(f.id)?.side === side) avoidFlags.delete(f.id);
}
function activeContest(f: DefenseFlag) {
  const s = contests.get(f.id);
  return s?.mode ? s : undefined;
}
function skipPoint(p: mod.Player, cp: mod.CapturePoint, spawn = false) {
  if (!CONTEST.enabled || !DEFENSE.enabled || (!avoidFlags.size && !contests.size)) return false;
  try {
    const id = mod.GetObjId(cp),
      avoid = avoidFlags.get(id),
      s = contests.get(id);
    const restricted = s?.mode && (spawn || s.mode === "harass" || s.mode === "leave");
    if (!avoid && !restricted) return false;
    if (!mod.IsPlayerValid(p)) return false;
    const side = initialTeam(p);
    return (
      (avoid?.side === side && mod.GetMatchTimeElapsed() < avoid.until) || !!(restricted && s?.side === side)
    );
  } catch (error) {
    defenseFault("avoid", error);
    return false;
  }
}
function contestAllowed(f: DefenseFlag, id: number) {
  const s = activeContest(f);
  if (!s) return true;
  return s.mode === "stop"
    ? s.onTime.has(id)
    : s.mode === "harass" && s.outside.has(id) && playerScores.lifeById(id)?.point !== f.id;
}
function contestCommand(o: DefenseOrder) {
  const s = activeContest(o.flag);
  if (!s) return "normal";
  if (s.mode === "harass") return "outside";
  const p = o.life.player;
  return o.life.point === o.flag.id || s.inside.has(mod.GetObjId(p)) ? "inside" : "enter";
}
function contestTick(now: number) {
  if (!CONTEST.enabled || now < contestDue || typeof mod.GetCaptureProgress !== "function") return;
  contestDue = now + 2;
  for (let i = casualties.length - 1; i >= 0; i--)
    if (now - casualties[i].at > CONTEST.history) casualties.splice(i, 1);
  for (const [id, a] of avoidFlags) if (now >= a.until) avoidFlags.delete(id);
  const pools = new Map<number, { id: number; pos: mod.Vector }[]>();
  for (const f of defenseFlags.values()) {
    try {
      sampleContest(f, now, pools);
    } catch (error) {
      contests.delete(f.id);
      defenseFault("progress", error);
      defLogGap(f.id);
      continue;
    }
    defLogSample(f, now);
  }
}
function sampleContest(f: DefenseFlag, now: number, pools: Map<number, { id: number; pos: mod.Vector }[]>) {
  const side = f.side || f.lostBy,
    id = f.id,
    cp = f.point,
    old = contests.get(id);
  if (!side || !pressure.records.get(id)?.listed) {
    contests.delete(id);
    return;
  }
  const team = mod.GetOwnerProgressTeam(cp);
  if (!team || !mod.Equals(team, mod.GetTeam(3 - side))) {
    if (avoidFlags.get(id)?.side === side && (old?.mode || (team && mod.Equals(team, mod.GetTeam(side)))))
      avoidFlags.delete(id);
    contests.delete(id);
    return;
  }
  const owner = defenseOwner(cp);
  if (owner !== f.side) {
    contests.delete(id);
    return;
  }
  const p = mod.GetCaptureProgress(cp);
  if (!Number.isFinite(p) || p < 0 || p > 1) {
    contests.delete(id);
    return;
  }
  const dt = old ? now - old.at : 0,
    delta = old ? p - old.p : 0,
    sign = Math.sign(delta);
  const s: Contest = {
    side,
    at: now,
    p,
    sign: 0,
    eta: -1,
    travel: -1,
    inside: new Set(),
    outside: new Set(),
    onTime: new Set(),
    danger: 0,
    alive: 0
  };
  contests.set(id, s);
  if (!old || side !== old.side || dt <= 0 || dt > CONTEST.gap) return;
  s.sign = old.sign;
  if (Math.abs(delta) < CONTEST.minChange || (old.sign && old.sign !== sign)) {
    if (avoidFlags.get(id)?.side === side) avoidFlags.delete(id);
    return;
  }
  const seconds = mod.GetVariable(f.side ? FlagNeutralTimeGlobalVar : FlagCaptureTimeGlobalVar);
  const speed = Math.abs(delta) / dt;
  if (!Number.isFinite(seconds) || seconds <= 0 || speed > 3.5 / seconds) return;
  s.sign = sign;
  s.eta = (sign > 0 ? 1 - p : p) / speed;
  const center = mod.GetObjectPosition(cp);
  const hazards = casualties.filter(
    (x) =>
      x.side === side && (!f.side || x.at >= f.since) && mod.DistanceBetween(x.pos, center) <= CONTEST.danger
  );
  s.danger = hazards.length;
  let hostile = false;
  const at = mod.GetPlayersOnPoint(cp);
  for (const index of portalIndices(mod.CountOf(at))) {
    const unit = portalValue<mod.Player>(at, index);

    if (!mod.IsPlayerValid(unit)) continue;
    const faction = initialTeam(unit);
    if (faction === 3 - side) {
      hostile = true;
      continue;
    }
    if (faction !== side) continue;
    const key = mod.GetObjId(unit);
    if (s.inside.has(key)) continue;
    s.inside.add(key);
    const l = playerScores.life(unit);
    if (
      l &&
      !l.held &&
      !l.death &&
      !l.spawnOOB &&
      mod.GetVariable(mod.ObjectVariable(unit, RuntimeSoldierAvailablePlayerVar)) === true &&
      mod.GetSoldierState(unit, mod.SoldierStateBool.IsAlive) === true &&
      !mod.GetSoldierState(unit, mod.SoldierStateBool.IsInVehicle)
    ) {
      ++s.alive;
      s.onTime.add(key);
    }
  }
  if (!hostile) {
    s.sign = old.sign;
    if (avoidFlags.get(id)?.side === side) avoidFlags.delete(id);
    return;
  }
  let pool = pools.get(side);
  if (!pool) {
    pool = [];
    for (const [key, l] of playerScores.lifeEntries()) {
      if (
        initialTeamSafe(l.player) !== side ||
        defenseFailed.has(key) ||
        defenseSide(key, l) !== side ||
        defenseCombat(l.player)
      )
        continue;
      pool.push({ id: key, pos: mod.GetObjectPosition(l.player) });
    }
    pools.set(side, pool);
  }
  const priority = defenseLoss.get(side)?.near.includes(id);
  for (const b of pool) {
    const o = defenseOrders.get(b.id);
    if (
      s.inside.has(b.id) ||
      (o && o.flag !== f && (!priority || defenseLoss.get(side)?.near.includes(o.flag.id)))
    )
      continue;
    const d = mod.DistanceBetween(center, b.pos);
    if (!Number.isFinite(d) || d >= 550) continue;
    const travel = d / CONTEST.walk + CONTEST.delay;
    if (s.travel < 0 || travel < s.travel) s.travel = travel;
    if (travel <= s.eta) s.onTime.add(b.id);
    if (d <= CONTEST.outside && !hazards.some((x) => mod.DistanceBetween(x.pos, b.pos) < CONTEST.avoid))
      s.outside.add(b.id);
  }
  const feasible = s.alive > 0 || (s.onTime.size > 0 && s.danger < CONTEST.deaths);
  const proposal: ContestMode = feasible ? "stop" : s.outside.size ? "harass" : "leave";
  const ban = avoidFlags.get(id)?.side === side ? avoidFlags.get(id) : undefined;
  s.mode = ban?.side === side && now < ban.until ? "leave" : proposal;
  if (!ban && old.mode && old.mode !== "leave" && old.mode !== proposal && old.next !== proposal) {
    s.next = proposal;
    s.mode = old.mode;
  }
  if (s.mode === "leave" && !ban) avoidFlags.set(id, { side, until: now + CONTEST.quiet, redirect: true });
  if (s.mode === "harass" && (old.mode !== "harass" || old.redirect)) s.redirect = true;
  if (s.mode !== old.mode && contestNotes < 24) {
    ++contestNotes;
    try {
      console.log("[P3DEC] " + JSON.stringify([Math.round(now), ...contestRow(id, s)]));
    } catch {}
  }
}
function initialTeamSafe(p: mod.Player) {
  return mod.IsPlayerValid(p) ? initialTeam(p) : 0;
}
function contestRow(id: number, s: Contest) {
  return [id, s.side, s.mode, Math.round(s.eta * 10) / 10, Math.round(s.travel * 10) / 10, s.alive, s.danger];
}
function contestRedirect(retired: Set<ScoreLife>) {
  for (const [id, f] of defenseFlags) {
    const ban = avoidFlags.get(id),
      s = contests.get(id);
    const blocked = ban?.redirect ? ban : s?.redirect ? s : undefined;
    if (!blocked) continue;
    blocked.redirect = false;
    for (const [key, l] of playerScores.lifeEntries()) {
      if (
        defenseOrders.has(key) ||
        initialTeamSafe(l.player) !== blocked.side ||
        defenseSide(key, l) !== blocked.side
      )
        continue;
      const target = mod.GetVariable(mod.ObjectVariable(l.player, AI_TargetPlayerVar));
      if (target != null && mod.IsType(target, mod.Types.CapturePoint) && mod.Equals(target, f.point)) {
        if (defenseCombat(l.player)) blocked.redirect = true;
        else retired.add(l);
      }
    }
  }
}
function activeContestByPoint(cp: mod.CapturePoint) {
  if (!contests.size) return false;
  try {
    return contests.get(mod.GetObjId(cp))?.mode;
  } catch (error) {
    defenseFault("enter", error);
    return false;
  }
}
type DefCase = {
  id: number;
  cp: number;
  side: number;
  t: number;
  n: number;
  home: number;
  ok: number;
  last: string;
  first: string;
  leave: number;
  steps: number;
  trail: (number | string)[][];
};
const defOpen = new Map<number, DefCase>();
const defCounts = new Map<string, number[]>();
let defSeq = 0,
  defErrors = 0;
function defLogReset() {
  defOpen.clear();
  defCounts.clear();
  defSeq = 0;
  defErrors = 0;
}
function defLogGap(cp: number) {
  const r = defOpen.get(cp);
  if (r) r.ok = -1;
}
function defNew(cp: number, side: number, t: number): DefCase {
  const r = {
    id: ++defSeq,
    cp,
    side,
    t,
    n: -1,
    home: -1,
    ok: -1,
    last: "",
    first: "none",
    leave: -1,
    steps: 0,
    trail: []
  };
  defOpen.set(cp, r);
  return r;
}
function defRound(x: number) {
  return Math.round(x * 10) / 10;
}
function defGroup(r: DefCase) {
  return r.leave >= 0 ? "leave" : r.first;
}
function defClose(r: DefCase, t: number, result: "held" | "retaken" | "lost" | "end") {
  if (!defOpen.delete(r.cp)) return;
  const group = defGroup(r),
    key = r.side + "." + group;
  let bins = defCounts.get(key);
  if (!bins) {
    bins = [0, 0, 0, 0];
    defCounts.set(key, bins);
  }
  ++bins[["held", "retaken", "lost", "end"].indexOf(result)];
  try {
    console.log(
      "[P3OUT] " +
        JSON.stringify({
          id: r.id,
          cp: r.cp,
          side: r.side,
          t: defRound(r.t),
          dt: defRound(t - r.t),
          neutral: r.n,
          group,
          first: r.first,
          leave: r.leave,
          steps: r.steps,
          trail: r.trail,
          result
        })
    );
  } catch {
    ++defErrors;
  }
}
function defLogOwner(f: DefenseFlag, side: number, t: number) {
  try {
    const r = defOpen.get(f.id) ?? (f.side ? defNew(f.id, f.side, t) : undefined);
    if (!r) return;
    if (!side) {
      r.n = defRound(t - r.t);
      r.ok = -1;
      return;
    }
    if (side !== r.side) defClose(r, t, "lost");
    else if (r.n >= 0) defClose(r, t, "retaken");
  } catch {
    ++defErrors;
  }
}
function defLogSample(f: DefenseFlag, t: number) {
  let r = defOpen.get(f.id);
  try {
    const s = contests.get(f.id);
    if (s?.mode && s.at === t) {
      if (!r) {
        r = defNew(f.id, s.side, t);
        if (!f.side) r.n = 0;
      }
      if (s.side !== r.side) {
        r.ok = -1;
        return;
      }
      r.ok = -1;
      if (r.n < 0 && r.home < 0) r.home = s.sign > 0 ? 0 : 1;
      if (r.first === "none") r.first = s.mode;
      if (s.mode === "leave" && r.leave < 0) r.leave = defRound(t - r.t);
      const key = (r.n < 0 ? "O" : "N") + s.mode;
      if (r.last === key) return;
      r.last = key;
      const step = [
        defRound(t - r.t),
        key,
        defRound(s.eta),
        defRound(s.travel),
        s.alive,
        s.danger,
        Math.round(s.p * 1000)
      ];
      r.trail[Math.min(r.steps++, 5)] = step;
      return;
    }
    if (!r || r.n >= 0 || r.home < 0) return;
    const last = r.ok;
    r.ok = -1;
    if (
      f.side !== r.side ||
      !pressure.records.get(f.id)?.listed ||
      !mod.Equals(mod.GetCurrentOwnerTeam(f.point), mod.GetTeam(r.side))
    )
      return;
    const p = mod.GetCaptureProgress(f.point);
    if (!Number.isFinite(p) || p < 0 || p > 1 || Math.abs(p - r.home) > 0.001) return;
    const players = mod.GetPlayersOnPoint(f.point);
    for (const index of portalIndices(mod.CountOf(players))) {
      const unit = portalValue<mod.Player>(players, index);

      if (!mod.IsPlayerValid(unit) || initialTeam(unit) !== r.side) return;
    }
    if (last >= 0 && t - last >= 2 && t - last <= CONTEST.gap) defClose(r, t, "held");
    else r.ok = t;
  } catch {
    defLogGap(f.id);
    ++defErrors;
  }
}
function defLogEnd(t: number) {
  try {
    for (const r of defOpen.values()) defClose(r, t, "end");
  } catch {
    ++defErrors;
  }
}
function defLogTotals(stage: number) {
  try {
    if (!defSeq && !defErrors) return;
    console.log(
      "[P3OUT-SUM] " +
        JSON.stringify({
          stage,
          n: defSeq,
          bins: Array.from(defCounts),
          open: Array.from(defOpen.values(), (r) => [r.id, r.cp, r.side, defGroup(r), defRound(r.t), r.n]),
          errors: defErrors
        })
    );
  } catch {
    ++defErrors;
  }
}
type DefenseFlag = {
  point: mod.CapturePoint;
  side: number;
  since: number;
  until: number;
  id: number;
  lostBy: number;
  near: number[];
};
type DefenseOrder = { command?: string; flag: DefenseFlag; life: ScoreLife; sent: boolean };
const defenseFlags = new Map<number, DefenseFlag>();
const defenseOrders = new Map<number, DefenseOrder>();
const defenseFailed = new Map<number, { life: ScoreLife; until: number }>();
const defenseLoss = new Map<number, DefenseFlag>();
let defenseDue = 0,
  defenseFaults = 0,
  defenseNeedsDistances = false;
function defenseFault(where: string, error: unknown) {
  ++defenseFaults;
  if (defenseFaults <= 3)
    try {
      console.log("[P3DEF] " + where + " " + String(error).slice(0, 90));
    } catch {}
}
function defenseLimit(f: DefenseFlag, now: number) {
  const c = activeContest(f),
    side = contestSide(f);
  if (
    !side ||
    c?.mode === "leave" ||
    (avoidFlags.get(f.id)?.side === side && now < avoidFlags.get(f.id)!.until)
  )
    return 0;
  if (!f.side && !c) return 0;
  return defenseLoss.get(side)?.near.includes(f.id) ? DEFENSE.focus : c || now < f.until ? DEFENSE.count : 0;
}
function resetDefense() {
  resetContest();
  defenseFaults = 0;
  defenseNeedsDistances = false;
  defenseLoss.clear();
  defenseFlags.clear();
  defenseOrders.clear();
  defenseFailed.clear();
  defenseDue = 0;
}
function releaseDefense(player: mod.Player, id?: number) {
  if (!defenseOrders.size && !defenseFailed.size) return;
  try {
    if (mod.IsPlayerValid(player)) forgetDefense(id ?? mod.GetObjId(player));
  } catch (error) {
    defenseFault("release-life", error);
  }
}
function forgetDefense(id: number) {
  defenseOrders.delete(id);
  defenseFailed.delete(id);
}
function defenseOwner(cp: mod.CapturePoint) {
  let team: mod.Team;
  try {
    team = mod.GetCurrentOwnerTeam(cp);
  } catch (error) {
    defenseFault("owner", error);
    return -1;
  }
  if (team == null) return -1;
  return mod.Equals(team, mod.GetTeam(1))
    ? 1
    : mod.Equals(team, mod.GetTeam(2))
      ? 2
      : mod.Equals(team, mod.GetTeam(0))
        ? 0
        : -1;
}
function defenseSide(id: number, life: ScoreLife) {
  const p = life.player,
    seen = mixSeen.get(id);
  if (
    !seen?.ai ||
    life.held ||
    life.spawnOOB ||
    life.death ||
    playerScores.lifeById(id) !== life ||
    !mod.IsPlayerValid(p) ||
    !mod.Equals(seen.p, p) ||
    mod.GetObjId(p) !== id ||
    mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) !== true ||
    mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true ||
    !mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) ||
    mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle)
  )
    return 0;
  return initialTeam(p);
}
function defenseCombat(p: mod.Player) {
  return (
    mod.GetVariable(mod.ObjectVariable(p, AI_InActionPlayerVar)) === true ||
    mod.GetVariable(mod.ObjectVariable(p, AI_DefendingPlayerVar)) === true
  );
}
function defenseInterrupt(p: mod.Player) {
  supportRetire(p, "infantry_combat");
  sprintRetire(p, true);
  if (!defenseOrders.size) return;
  try {
    const order = defenseOrders.get(mod.GetObjId(p));
    if (order) order.sent = false;
  } catch (error) {
    defenseFault("interrupt", error);
  }
}
function issueDefense(order: DefenseOrder) {
  const p = order.life.player;
  if (defenseCombat(p) || revivePaused(p)) {
    order.sent = false;
    return;
  }
  const command = contestCommand(order);
  if (order.sent && order.command === command) return;
  order.command = command;
  order.sent = true;
  try {
    mod.SetVariable(mod.ObjectVariable(p, AI_TargetPlayerVar), order.flag.point);
    if (command === "enter") sprintMoveTo(p, mod.GetObjectPosition(order.flag.point));
    else {
      sprintRetire(p, true);
      if (command === "inside" || command === "outside")
        mod.AIDefendPositionBehavior(p, mod.GetObjectPosition(p), 0, CONTEST.hold);
      else mod.AIDefendPositionBehavior(p, mod.GetObjectPosition(order.flag.point), 0, 30);
    }
  } catch (error) {
    order.sent = false;
    defenseFault("order", error);
  }
}
function keepDefense(p: mod.Player) {
  if (!DEFENSE.enabled || !defenseOrders.size || readyAttackClosed || !pressure.active) return false;
  try {
    const id = mod.GetObjId(p),
      o = defenseOrders.get(id);
    if (!o) return false;
    if (
      !mod.Equals(o.life.player, p) ||
      defenseSide(id, o.life) !== contestSide(o.flag) ||
      !contestAllowed(o.flag, id) ||
      !defenseLimit(o.flag, mod.GetMatchTimeElapsed()) ||
      defenseOwner(o.flag.point) !== o.flag.side
    ) {
      defenseOrders.delete(id);
      return false;
    }
    issueDefense(o);
    return true;
  } catch (error) {
    defenseFault("scout", error);
    return false;
  }
}
function defenseInitialize() {
  resetDefense();
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true || !DEFENSE.enabled) return;
  for (const [id, r] of pressure.records)
    if (r.listed)
      defenseFlags.set(id, {
        point: r.point,
        side: r.known ? (r.ownerId ?? 0) : 0,
        id,
        since: -1,
        until: -1,
        lostBy: 0,
        near: []
      });
  defenseNeedsDistances = true;
  try {
    defenseDistances();
  } catch (error) {
    defenseFault("init", error);
  }
}
function defenseDistances() {
  for (const f of defenseFlags.values()) {
    const pos = mod.GetObjectPosition(f.point);
    f.near = Array.from(defenseFlags.values())
      .filter((v) => v !== f)
      .map((v) => ({ id: v.id, d: mod.DistanceBetween(pos, mod.GetObjectPosition(v.point)) }))
      .sort((a, b) => a.d - b.d || a.id - b.id)
      .slice(0, 2)
      .map((v) => v.id);
  }
  defenseNeedsDistances = false;
}
function defenseChange(f: DefenseFlag, side: number, now: number, fromEvent = false) {
  if (side < 0 || side === f.side) return false;
  let lost = f.side;
  if (!lost && side && fromEvent && !f.lostBy) {
    const old = mod.GetPreviousOwnerTeam(f.point);
    if (old != null) lost = mod.Equals(old, mod.GetTeam(1)) ? 1 : mod.Equals(old, mod.GetTeam(2)) ? 2 : 0;
  }
  if (lost && lost !== side) {
    defenseLoss.set(lost, f);
    f.lostBy = lost;
  }
  if (side) {
    if (defenseLoss.get(side) === f) defenseLoss.delete(side);
    f.lostBy = 0;
  }
  defLogOwner(f, side, now);
  contestOwnerChange(f, side);
  f.side = side;
  f.since = now;
  f.until = side ? now + DEFENSE.seconds : -1;
  return true;
}
function defenseChanged(cp: mod.CapturePoint, captured: boolean) {
  if (!DEFENSE.enabled || readyAttackClosed || !pressure.active || !defenseFlags.size) return;
  try {
    const f = defenseFlags.get(mod.GetObjId(cp));
    if (!f) return;
    const now = mod.GetMatchTimeElapsed(),
      side = defenseOwner(cp);
    if (defenseChange(f, side, now, captured)) defenseTick(now, true);
  } catch (error) {
    defenseFault("capture", error);
  }
}
function defenseTick(now: number, changed = false) {
  if (
    !DEFENSE.enabled ||
    readyAttackClosed ||
    !pressure.active ||
    !defenseFlags.size ||
    (!changed && now < defenseDue)
  )
    return;
  defenseDue = now + 2;
  try {
    if (defenseNeedsDistances) defenseDistances();
    defensePass(now, changed);
  } catch (error) {
    defenseFault("tick", error);
  }
}
function defensePass(now: number, changed: boolean) {
  const available = new Map<DefenseFlag, number>();
  for (const [id, f] of defenseFlags) {
    const r = pressure.records.get(id);
    if (!r?.listed) continue;
    f.point = r.point;
    if (
      !changed &&
      r.known &&
      r.ownerId !== undefined &&
      pressure.holdState.lastTicketBleedOwnershipReadTime >= f.since
    )
      defenseChange(f, r.ownerId, now);
  }
  contestTick(now);
  for (const f of Array.from(defenseFlags.values()).sort(
    (a, b) => defenseLimit(b, now) - defenseLimit(a, now) || a.id - b.id
  )) {
    const quota = defenseLimit(f, now);
    if (quota && pressure.records.get(f.id)?.listed) {
      available.set(f, quota);
      if (now < f.until) defenseDue = Math.min(defenseDue, f.until);
    }
  }
  const retired = new Set<ScoreLife>();
  for (const [id, o] of defenseOrders) {
    const free = available.get(o.flag),
      side = defenseSide(id, o.life);
    if (!free || !side || side !== contestSide(o.flag) || !contestAllowed(o.flag, id)) {
      defenseOrders.delete(id);
      if (side && (o.sent || avoidFlags.get(o.flag.id)?.side === side)) retired.add(o.life);
    } else {
      available.set(o.flag, free - 1);
      issueDefense(o);
    }
  }
  for (const [id, last] of defenseFailed)
    if (now >= last.until || playerScores.lifeById(id) !== last.life) defenseFailed.delete(id);
  const add = (id: number, life: ScoreLife, f: DefenseFlag) => {
    const previous = defenseOrders.get(id);
    if (previous) available.set(previous.flag, (available.get(previous.flag) ?? 0) + 1);
    const order = { flag: f, life, sent: false };
    defenseOrders.set(id, order);
    retired.delete(life);
    available.set(f, available.get(f)! - 1);
    issueDefense(order);
  };
  for (const priority of [true, false]) {
    const focus = (f: DefenseFlag) => defenseLoss.get(contestSide(f))?.near.includes(f.id) === true;
    for (const [f, free] of available) {
      if (!free || focus(f) !== priority) continue;
      const here = mod.GetPlayersOnPoint(f.point);
      for (const i of portalIndices(mod.CountOf(here))) {
        if (!available.get(f)) break;
        const p = portalValue<mod.Player>(here, i);
        if (!mod.IsPlayerValid(p)) continue;
        const id = mod.GetObjId(p),
          life = playerScores.lifeById(id);
        if (
          !life ||
          defenseOrders.has(id) ||
          defenseFailed.has(id) ||
          !mod.Equals(p, life.player) ||
          !contestAllowed(f, id) ||
          defenseSide(id, life) !== contestSide(f)
        )
          continue;
        add(id, life, f);
      }
    }
    if (Array.from(available).some(([f, n]) => n > 0 && focus(f) === priority)) {
      const pool: { id: number; life: ScoreLife; side: number; taken: number; pos: mod.Vector }[] = [];
      for (const [id, life] of playerScores.lifeEntries()) {
        const o = defenseOrders.get(id);
        if (defenseFailed.has(id) || (o && (!priority || focus(o.flag)))) continue;
        const side = defenseSide(id, life);
        if (side && !defenseCombat(life.player))
          pool.push({ id, life, side, taken: o ? 1 : 0, pos: mod.GetObjectPosition(life.player) });
      }
      for (const [f, free] of available) {
        if (!free || focus(f) !== priority) continue;
        const pos = mod.GetObjectPosition(f.point);
        const candidates = pool
          .filter(
            (b) =>
              b.side === contestSide(f) &&
              contestAllowed(f, b.id) &&
              (!defenseOrders.has(b.id) || (priority && !focus(defenseOrders.get(b.id)!.flag)))
          )
          .map((b) => ({ ...b, d: mod.DistanceBetween(b.pos, pos) }))
          .filter((b) => b.d < 550)
          .sort((a, b) => a.taken - b.taken || a.d - b.d || a.id - b.id);
        for (const b of candidates.slice(0, free)) add(b.id, b.life, f);
      }
    }
  }
  contestRedirect(retired);
  for (const life of retired)
    if (!defenseCombat(life.player))
      void AI_Scouting(life.player, { eventPlayer: life.player }).catch((error) =>
        defenseFault("release", error)
      );
}
function hasDefenseSnapshot() {
  return DEFENSE.enabled && defenseFlags.size > 0;
}
function defenseSnapshot(now: number, live: Set<number>) {
  const flags = [];
  for (const f of defenseFlags.values()) {
    const quota = defenseLimit(f, now);
    let assigned = 0,
      active = 0,
      inside = 0,
      localAI = 0;
    for (const [id, o] of defenseOrders)
      if (o.flag === f) {
        ++assigned;
        if (live.has(id) && playerScores.lifeById(id) === o.life) ++active;
      }
    if (pressure.records.get(f.id)?.listed && contestSide(f)) {
      const here = mod.GetPlayersOnPoint(f.point),
        seen = new Set<number>();
      for (const index of portalIndices(mod.CountOf(here))) {
        const p = portalValue<mod.Player>(here, index);

        if (!mod.IsPlayerValid(p)) continue;
        const id = mod.GetObjId(p);
        if (!live.has(id) || seen.has(id) || initialTeam(p) !== contestSide(f)) continue;
        seen.add(id);
        ++localAI;
        if (defenseOrders.get(id)?.flag === f) ++inside;
      }
    }
    flags.push([f.id, f.side, quota, assigned, active, inside, localAI]);
  }
  return {
    dec: Array.from(contests)
      .filter(([, s]) => s.mode)
      .map(([id, s]) => contestRow(id, s)),
    faults: defenseFaults,
    lost: [defenseLoss.get(1)?.id ?? 0, defenseLoss.get(2)?.id ?? 0],
    flags
  };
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
const P3_AI_CAP = 40;
const P3_ROSTER_TARGET = 64;
function rosterGoal(humans: number) {
  return Math.min(P3_ROSTER_TARGET, humans + P3_AI_CAP);
}
function rosterAI(p: mod.Player, id: number): boolean | undefined {
  const m = mixSeen.get(id);
  if (m?.ai && mod.Equals(m.p, p)) return true;
  if (mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) === true) return true;
  if (m?.ai === false && mod.Equals(m.p, p) && !hasCustomSpawn(id)) return false;
  return undefined;
}
let aiQuotaPauseUntil = 0;
let classSerial = 0;
type ClassRequest = { serial: number; side: number; slot: number; until: number; id?: number };
type ClassMember = {
  firstSeen: number;
  player: mod.Player;
  spawned: boolean;
  slot?: number;
  awaitRoster?: number;
  settled: boolean;
};
const classMembers = new Map<number, ClassMember>();
const classRequests: ClassRequest[] = [];
function hasCustomSpawn(id: number) {
  return classMembers.get(id)?.spawned === true;
}
function resetClassMix() {
  supportReset();
  sprintReset();
  resetEngineerGear();
  resetDefense();
  mixReset();
  aiQuotaPauseUntil = 0;
  classSerial = 0;
  classMembers.clear();
  classRequests.length = 0;
}
function dropClassMember(id: number) {
  sprintNav.delete(id);
  engineerGearLives.delete(id);
  classMembers.delete(id);
  for (let i = classRequests.length - 1; i >= 0; i--)
    if (classRequests[i].id === id) classRequests.splice(i, 1);
}
function expireClassRequests(now: number) {
  for (let i = classRequests.length - 1; i >= 0; i--)
    if (classRequests[i].until <= now) classRequests.splice(i, 1);
}
function classList() {
  const c = mod.SoldierClass;
  return [c.Assault, c.Engineer, c.Support, c.Recon];
}
function recordClassEvent(player: mod.Player, spawner?: mod.Spawner) {
  if (readyAttackClosed || !mod.IsPlayerValid(player)) return;
  const id = mod.GetObjId(player);
  if (!Number.isInteger(id) || id < 0) return;
  let member = classMembers.get(id);
  if (member && !mod.Equals(member.player, player)) {
    dropClassMember(id);
    member = undefined;
  }
  if (!member) member = { firstSeen: classSerial, player, spawned: false, settled: false };
  if (spawner !== undefined) {
    const source = mod.GetObjId(spawner);
    if (source !== 901 && source !== 902) return;
    if (!member.spawned) member.awaitRoster = mod.GetMatchTimeElapsed() + 4;
    member.spawned = true;
  } else {
    const observedAI = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
    if (observedAI !== true) {
      mixObserve(player, observedAI, -1);
      if (observedAI === false) ensureOobUi(player);
      dropClassMember(id);
      return;
    }
    const slot = classList().findIndex((c) => mod.IsSoldierClass(player, c) === true);
    mixObserve(player, true, slot);
    if (slot >= 0) member.slot = slot;
    if (mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)) === true) member.spawned = true;
  }
  classMembers.set(id, member);
  if (!member.spawned || member.settled) return;
  settleClassMember(id, member);
}
function settleClassMember(id: number, member: ClassMember) {
  const side = initialTeam(member.player);
  if (side !== 1 && side !== 2) return;
  expireClassRequests(mod.GetMatchTimeElapsed());
  const bound = classRequests.findIndex((q) => q.id === id);
  if (member.slot === undefined) {
    if (bound < 0) {
      const request = classRequests.find(
        (q) => q.serial <= member.firstSeen && q.side === side && q.id === undefined
      );
      if (request) request.id = id;
    }
    return;
  }
  const exact = classRequests.findIndex(
    (q) =>
      q.serial <= member.firstSeen &&
      q.side === side &&
      q.slot === member.slot &&
      (bound >= 0 || q.id === undefined)
  );
  if (bound >= 0 && classRequests[bound].slot !== member.slot && exact >= 0) {
    classRequests[bound].id = classRequests[exact].id;
    classRequests.splice(exact, 1);
  } else if (bound >= 0) classRequests.splice(bound, 1);
  else if (exact >= 0) classRequests.splice(exact, 1);
  member.settled = true;
}
function spawnClassAI(spawner: mod.Spawner, uniform: mod.AIVariation, name: mod.Message, team: mod.Team) {
  if (readyAttackClosed) return;
  const side = mod.Equals(team, mod.GetTeam(1)) ? 1 : mod.Equals(team, mod.GetTeam(2)) ? 2 : 0;
  const now = mod.GetMatchTimeElapsed();
  expireClassRequests(now);
  const count = [0, 0, 0, 0];
  for (const [id, m] of classMembers) {
    if (!mod.IsPlayerValid(m.player)) {
      dropClassMember(id);
      continue;
    }
    if (m.spawned && !m.settled && m.slot !== undefined) settleClassMember(id, m);
    if (m.spawned && m.settled && m.slot !== undefined && initialTeam(m.player) === side) count[m.slot]++;
  }
  for (const q of classRequests) if (q.side === side) count[q.slot]++;
  const w = AI_CLASS_WEIGHTS;
  const weights = [w.Assault, w.Engineer, w.Support, w.Recon].map((n) => (Number.isFinite(n) && n > 0 ? n : 0));
  if (!weights.some((n) => n > 0)) weights.fill(1);
  const total = weights.reduce((a, b) => a + b, 0),
    next = count.reduce((a, b) => a + b, 1);
  let best = -Infinity,
    slot = 0;
  for (const [i, weight] of weights.entries()) {
    const deficit = next * weight - count[i] * total;
    if (weight > 0 && deficit > best) {
      best = deficit;
      slot = i;
    }
  }
  const request: ClassRequest = { serial: ++classSerial, side, slot, until: now + 4 };
  classRequests.push(request);
  try {
    mod.SpawnAIFromAISpawner(spawner, classList()[slot], uniform, name, team);
  } catch (error) {
    const i = classRequests.indexOf(request);
    if (i >= 0) classRequests.splice(i, 1);
    const fault = error as { name?: unknown; message?: unknown; code?: unknown } | null;
    if (
      error === "OutOfAISpawnQuota" ||
      fault?.code === "OutOfAISpawnQuota" ||
      fault?.name === "OutOfAISpawnQuota" ||
      fault?.message === "OutOfAISpawnQuota"
    ) {
      aiQuotaPauseUntil = now + 4;
      return false;
    }
    throw error;
  }
  return true;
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
    const customAI = mod.GetVariable(mod.ObjectVariable(Player, CustomAIPlayerVar));
    if (customAI === undefined || customAI === null || !customAI) {
      mod.SetScoreboardPlayerValues(
        Player,
        this.counter(Player, ScorePlayerVar),
        this.counter(Player, PlayerKillsPlayerVar),
        this.counter(Player, PlayerDeathsPlayerVar),
        this.counter(Player, KillAssistsPlayerVar),
        this.counter(Player, CapturesPlayerVar)
      );
    } else {
      const botId = mod.GetVariable(mod.ObjectVariable(Player, botIDPlayerVar));
      if (typeof botId === "number" && Number.isInteger(botId) && botId >= 0) {
        this.recordBotCounters(Player, botId);
        const stats = mod.GetVariable(botStatsGlobalVar);
        mod.SetScoreboardPlayerValues(
          Player,
          numberOrZero(valueInArrayIfPresent(stats, botId + 1)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 2)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 3)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 4)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 5))
        );
      } else {
        mod.SetScoreboardPlayerValues(
          Player,
          this.counter(Player, ScorePlayerVar),
          this.counter(Player, PlayerKillsPlayerVar),
          this.counter(Player, PlayerDeathsPlayerVar),
          this.counter(Player, KillAssistsPlayerVar),
          this.counter(Player, CapturesPlayerVar)
        );
      }
    }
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
  recordBotCounters(player: mod.Player, id: number) {
    if (!Number.isInteger(id) || id < 0) return;
    let stats = mod.GetVariable(botStatsGlobalVar);
    if (stats === undefined || stats === null || !mod.IsType(stats, mod.Types.Array)) {
      stats = mod.EmptyArray();
      mod.SetVariable(botStatsGlobalVar, stats);
    }
    const counters = [
      ScorePlayerVar,
      PlayerKillsPlayerVar,
      PlayerDeathsPlayerVar,
      KillAssistsPlayerVar,
      CapturesPlayerVar,
      RevivesPlayerVar
    ];
    for (const [offset, counter] of counters.entries()) {
      const index = id + offset + 1;
      const prior = numberOrZero(valueInArrayIfPresent(stats, index));
      const current = this.counter(player, counter);
      mod.SetVariableAtIndex(botStatsGlobalVar, index, prior + current);
    }
    mod.SetVariable(mod.ObjectVariable(player, ScorePlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, PlayerKillsPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, PlayerDeathsPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, KillAssistsPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, CapturesPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, RevivesPlayerVar), 0);
  }
}
const playerScores = new PlayerScores();

type InitialSlot = {
  token?: number;
  epoch?: number;
  until?: number;
  retry?: number;
  gated?: boolean;
  sample?: string;
  origin?: string;
  done?: boolean;
  reason?: string;
  late?: boolean;
  manual?: boolean;
  veto?: boolean;
  confirmedAI?: boolean;
  source?: number;
  ackTime?: number;
  id: number;
  player: mod.Player;
  target: number;
  phase: "queued" | "ready" | "running" | "requested" | "ack" | "sent";
};
const initialSlots = new Map<number, InitialSlot>();
const manualSlots = new Map<number, InitialSlot>();
const enrolledIds = new Set<number>();
const lateSlots = new Map<number, InitialSlot>();
let startRosterKnown = false;
const earlyLife = new Map<number, mod.Player | null>();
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
// All occupants including bots, plus pending arrivals not yet visible on target.
function capacityBlock(slot: InitialSlot, target: number, stage: string): string {
  const occupants = new Set<number>(),
    pending = new Set<number>();
  let unknown = 0,
    why = "";
  try {
    const roster = mod.AllPlayers(),
      n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 1) throw Error("roster");
    let self = false;
    for (const index of portalIndices(n)) {
      const p = portalValue<mod.Player>(roster, index);

      if (!mod.IsPlayerValid(p)) continue;
      const id = mod.GetObjId(p),
        side = initialTeam(p);
      if (!Number.isInteger(id) || id < 0 || !side) {
        unknown++;
        continue;
      }
      if (id === slot.id && mod.Equals(p, slot.player)) self = true;
      if (side === target) occupants.add(id);
    }
    for (const store of [manualSlots, lateSlots, initialSlots]) {
      for (const m of store.values()) {
        if (m.id === slot.id || m.target !== target || occupants.has(m.id)) continue;
        if (m.phase === "requested" || m.phase === "ack" || m.phase === "sent") pending.add(m.id);
      }
    }
    const used = occupants.size + pending.size;
    if (used >= 32) why = "team_full";
    else if (!self || used + unknown >= 32) why = "capacity_unknown";
  } catch {
    why = "capacity_unknown";
  }
  if (why && (stage !== "late_entry" || why === "team_full")) {
    moveLog(slot.id, why, { stage, target, actual: occupants.size, reserved: pending.size, unknown });
    if (slot.manual)
      try {
        mod.DisplayNotificationMessage(
          mod.Message(why === "team_full" ? mod.stringkeys.move_full : mod.stringkeys.move_unknown),
          slot.player
        );
      } catch {
        moveLog(slot.id, "notice_error");
      }
  }
  return why;
}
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
      counts[source]++;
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
  if (minGap >= 1) return opposite;
  if (maxGap <= 0) return source;
  return 0;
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
      if (!Number.isFinite(t) || slot.until === undefined || t >= slot.until) return;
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
      const side = initialTeam(slot.player);
      if (side && capacityBlock(slot, 3 - side, "late_entry") === "team_full") {
        slot.source = side;
        slot.target = side;
        reason = "team_full";
        deploymentAudit.set(slot.id, slot);
        return;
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
        reason = "deadline";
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
      const blocked = capacityBlock(slot, target, "late_set");
      if (blocked) {
        slot.target = source;
        reason = blocked;
        return;
      }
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
    lateFinish(slot, reason);
  }
}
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
function cancelInitial(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  try {
    const id = mod.GetObjId(player);
    teamCancel(id, "life_or_join_changed");
    initialSlots.delete(id);
    manualSlots.delete(id);
    const q = lateSlots.get(id);
    if (q) lateFinish(q, "life_or_join_changed");
  } catch {
    initialSlots.clear();
    manualSlots.clear();
    for (const q of lateSlots.values()) lateFinish(q, "identity_error");
  }
}
function initialDeath(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  let replay = false;
  try {
    const slot = activeMove(mod.GetObjId(player));
    if (slot?.manual) moveLog(slot.id, "death", { phase: slot.phase });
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
  manualSlots.clear();
  movedHud.clear();
  seenAt.clear();
  joinAt.clear();
  deploymentAudit.clear();
  lateSlots.clear();
  enrolledIds.clear();
  earlyLife.clear();
  startRosterKnown = false;
}
let initialStarted = false;
let initialDispatched = false;
let initialEpoch = 0;
let readyAttackClosed = false;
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
  teamRecord(q, "deploy", !actual ? "unknown" : actual === q.target ? "matched" : "changed", actual);
}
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
function openingFullRoster(): boolean {
  try {
    const roster = mod.AllPlayers();
    if (mod.CountOf(roster) !== 64) return false;
    const ids = new Set<number>();
    let left = 0;
    for (const i of portalIndices(64)) {
      const p = portalValue<mod.Player>(roster, i);
      if (!mod.IsPlayerValid(p)) return false;
      const id = mod.GetObjId(p), side = initialTeam(p);
      if (!Number.isInteger(id) || id < 0 || !side) return false;
      ids.add(id);
      if (side === 1) left++;
    }
    return ids.size === 64 && left === 32;
  } catch { return false; }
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
  function send(slot: InitialSlot, why: string) {
    try {
      const target = mod.GetTeam(slot.target);
      if (target == null) { slot.reason = "target_invalid"; return; }
      deploymentAudit.set(slot.id, slot);
      slot.phase = "sent";
      teamRecord(slot, "set", why, slot.source);
      mod.SetTeam(slot.player, target);
      slot.reason = "confirmation_interrupted";
      pending.push(slot);
    } catch {
      slot.phase = "queued";
      slot.reason = "exception";
      teamRecord(slot, "result", "exception", initialTeam(slot.player));
    }
  }

  // Request35 experiment: only reciprocal opening moves on a verified full roster.
  // Two SDK calls are not atomic. Never assume either call released a slot.
  let pairs = 0, waits = 0;
  const full = queues[1].length && queues[2].length && openingFullRoster();
  while (current() && (queues[1].length || queues[2].length)) {
    for (const q of queues) while (q.length && !eligible(q[0])) q.shift();
    const a = queues[1][0], b = queues[2][0];
    if (!a && !b) break;
    const left = a && capacityBlock(a, 1, "shuffle_plan");
    const right = b && capacityBlock(b, 2, "shuffle_plan");
    if (a && !left) { queues[1].shift(); send(a, "shuffle"); continue; }
    if (b && !right) { queues[2].shift(); send(b, "shuffle"); continue; }
    if (a) a.reason = left;
    if (b) b.reason = right;
    if (full && a && b && left === "team_full" && right === "team_full" && openingFullRoster()) {
      queues[1].shift();
      queues[2].shift();
      const tag = "full_pair_" + (++pairs);
      send(a, tag);
      if (current() && eligible(b)) send(b, tag);
      continue;
    }
    // Wait only for an actual outgoing request, at most one second in total.
    if (waits >= 4 || !pending.some(m => m.phase === "sent" && m.source &&
        queues[m.source].length && initialTeam(m.player) === m.source)) break;
    waits++;
    await mod.Wait(0.25);
  }
  if (!current()) return;
  for (const q of queues) for (const slot of q) {
    slot.reason = capacityBlock(slot, slot.target, "shuffle_set") || "not_sent";
  }
  try {
    console.log("[R35-SHUFFLE] " + JSON.stringify({ eligible: slots.length, pairs, waits,
      sent: pending.filter(m => m.phase === "sent").length, blocked: queues[1].length + queues[2].length }));
  } catch {}
  for (let i = 0; i <= 4 && pending.length; i++) {
    if (epoch !== initialEpoch) return;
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
              : "unconfirmed";
        teamRecord(slot, "result", result, actual);
        pending.splice(j, 1);
      }
    }
    if (i < 4 && pending.length) await mod.Wait(0.25);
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
const ammoResupplyLastUsedByPlayerId = new Map<number, number>();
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
  if (!mod.IsPlayerValid(player)) return;
  if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier)) return;
  const playerId = mod.GetObjId(player);
  const now = mod.GetMatchTimeElapsed();
  const lastUsed = ammoResupplyLastUsedByPlayerId.get(playerId);
  if (lastUsed !== undefined && now - lastUsed < AMMO_RESUPPLY_COOLDOWN_SECONDS) {
    const remaining = Math.ceil(AMMO_RESUPPLY_COOLDOWN_SECONDS - (now - lastUsed));
    miniNote(player, "s323", AMMO_RESUPPLY_NOTICE_SECONDS, remaining);
    return;
  }
  ammoResupplyLastUsedByPlayerId.set(playerId, now);
  for (const slot of AMMO_MAG_REFILL_SLOTS) {
    try {
      mod.SetInventoryMagazineAmmo(player, slot, AMMO_DIRECT_REFILL_AMOUNT);
    } catch (_error) {
      void _error;
    }
  }
  miniNote(player, "s324", AMMO_RESUPPLY_NOTICE_SECONDS);
}
let activeReadyAttackLoops: number[] = [];
function clearFinishedReadyAttackLoop(player: any) {
  const playerId = mod.IsPlayerValid(player) ? mod.GetObjId(player) : -1;
  const loopState =
    playerId >= 0
      ? mod.GetVariable(mod.ObjectVariable(player, LoopRunningAIReadyForAttackPlayerVar))
      : undefined;
  if (
    playerId >= 0 &&
    !activeReadyAttackLoops.includes(playerId) &&
    loopState !== undefined &&
    loopState !== null &&
    mod.Equals(loopState, 1)
  ) {
    mod.SetVariable(mod.ObjectVariable(player, LoopRunningAIReadyForAttackPlayerVar), 0);
  }
}

async function OnSpawnerSpawned_AI_Scout_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), true);
  if (mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(1))) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, botIDPlayerVar),
      mod.Multiply(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NameIndexTeamVar)),
        10
      )
    );
  } else {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, botIDPlayerVar),
      mod.Multiply(
        mod.Add(
          mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NameIndexTeamVar)),
          mod.CountOf(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), BotNamesTeamVar)))
        ),
        10
      )
    );
  }
  await mod.Wait(0.5);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    mod.SetPlayerIncomingDamageFactor(eventInfo.eventPlayer, 0.5);
    if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 1)) {
      mod.EnableInputRestriction(eventInfo.eventPlayer, mod.RestrictedInputs.Zoom, true);
    }
    await AI_Deploy(eventInfo);
  }
}
async function OnSpawnerSpawned_AI_Scout(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnSpawnerSpawned_AI_Scout_Action(eventInfo);
}
function OnSpawnerSpawned_AI_Ready_For_Attack_Condition(eventInfo: any): boolean {
  const newState = mod.And(
    mod.LessThanEqualTo(mod.GetVariable(MaxCustomAIGlobalVar), 70),
    mod.NotEqualTo(
      mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, LoopRunningAIReadyForAttackPlayerVar)),
      1
    )
  );
  return newState;
}
async function OnSpawnerSpawned_AI_Ready_For_Attack_Action(eventInfo: any) {
  const epoch = initialEpoch;
  const roundLoops = activeReadyAttackLoops;
  const current = () =>
    !readyAttackClosed && epoch === initialEpoch && mod.IsPlayerValid(eventInfo.eventPlayer);
  if (!current()) return;
  const playerId = mod.GetObjId(eventInfo.eventPlayer);
  roundLoops.push(playerId);
  try {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, LoopRunningAIReadyForAttackPlayerVar), 1);
    await mod.Wait(mod.RandomReal(2, 3));
    while (current()) {
      if (
        isRuntimeSoldierAvailable(eventInfo.eventPlayer) &&
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAlive)
      ) {
        if (mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))) {
          const enemy = nearestLiving(
            mod.GetObjectPosition(eventInfo.eventPlayer),
            mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), OtherTeamTeamVar)),
            eventInfo.eventPlayer
          );
          if (enemy && enemy.distance < 25) {
            defenseInterrupt(eventInfo.eventPlayer);
            mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), true);
            mod.AISetTarget(eventInfo.eventPlayer, enemy.player);
            if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
              mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.Sprint);
              mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
            } else {
              mod.AIDefendPositionBehavior(eventInfo.eventPlayer, enemy.position, 10, 25);
              mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.InvestigateRun);
            }
            await mod.Wait(15);
            if (!current()) return;
            const inAction = isRuntimeSoldierAvailable(eventInfo.eventPlayer)
              ? mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))
              : undefined;
            if (inAction !== undefined && inAction !== null && mod.Not(inAction)) {
              mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), false);
              await AI_Scouting(eventInfo.eventPlayer, eventInfo);
              if (!current()) return;
            }
          } else {
            mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), false);
          }
        }
      }
      await mod.Wait(1.5);
    }
  } finally {
    if (current()) {
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, LoopRunningAIReadyForAttackPlayerVar), 0);
    }
    const activeIndex = roundLoops.indexOf(playerId);
    if (activeIndex >= 0) roundLoops.splice(activeIndex, 1);
  }
}
async function OnSpawnerSpawned_AI_Ready_For_Attack(conditionState: any, eventInfo: any) {
  let newState = OnSpawnerSpawned_AI_Ready_For_Attack_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnSpawnerSpawned_AI_Ready_For_Attack_Action(eventInfo);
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
    dispatchReady: undefined as { epoch: number; winner: mod.Team } | undefined,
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
      mod.SetVariable(EnableCustomAIGlobalVar, true);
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
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), AI_UniformTeamVar), mod.AIVariation.Skin1);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), AI_UniformTeamVar), mod.AIVariation.Skin6);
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
      AddBotNames();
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
    this.pending.clear();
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
          mod.SetVariable(
            mod.ObjectVariable(team, TeamScoreTeamVar),
            mod.GetVariable(mod.ObjectVariable(team, StartingScoreTeamVar))
          );
        }
      ]);
    }
    steps.push(["criteria", () => mod.SetGameModeCriteria(mod.ScoreCriteria.HighestProgress)]);
    for (const id of [1, 2]) {
      steps.push([
        "sdk_" + id,
        () => {
          const team = mod.GetTeam(id);
          mod.SetGameModeInitialScore(team, mod.GetVariable(mod.ObjectVariable(team, TeamScoreTeamVar)));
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
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerDeathsPlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, PlayerDeathsPlayerVar)), 1)
    );
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
    playerScores.updateScoreboard(eventInfo.eventPlayer);
    Scoreboard();
    if (!eventInfo.finishing && OngoingGlobal_End_Game_Condition()) void OngoingGlobal_End_Game_Action();
  }
  // At most one absolute balance per team. Never replay a delta or a player event.
  private readonly pending = new Map<number, number>();
  score(team: mod.Team): number {
    const balance = this.pending.get(teamId(team)) ?? this.b20Read(team) ?? this.b20Read(team);
    if (balance === null) throw Error("team score unavailable");
    return balance;
  }
  private sync(team: mod.Team, target: number): boolean {
    try {
      const key = mod.ObjectVariable(team, TeamScoreTeamVar);
      if (mod.GetVariable(key) !== target) mod.SetVariable(key, target);
      if (mod.GetVariable(key) !== target) return false;
      mod.SetGameModeScore(team, target);
      return mod.GetGameModeScore(team) === target;
    } catch {
      return false;
    }
  }
  retryScores() {
    for (const [side, target] of this.pending) {
      try {
        if (this.sync(mod.GetTeam(side), target)) this.pending.delete(side);
      } catch { /* A missing team cannot block the other side or the round clock. */ }
    }
  }
  setScore(team: mod.Team, score: number, reason = 4, patient?: mod.Player) {
    const side = teamId(team), before = this.pending.get(side) ?? this.b20Read(team);
    const target = Math.max(0, Math.floor(score));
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
  b20Kind(p: mod.Player): number {
    try {
      const m = mixSeen.get(mod.GetObjId(p));
      if (m && mod.Equals(m.p, p) === true) return m.ai === true ? 1 : m.ai === false ? 0 : 2;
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
              continue;
            }
            seen.add(id);
            ++pop[initialTeam(p)][this.b20Kind(p)];
          } catch {
            ++this.b20Errors;
          }
      } catch {
        ++this.b20Errors;
        for (const row of pop) row[0] = row[1] = row[2] = -1;
      }
      const t = Math.round(mod.GetMatchTimeElapsed() * 10) / 10;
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
function startPresentation() {
  roundStep("diagnostics", () => tickets.b20Begin());
  roundStep("ticker", () => {
    mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
  });
  roundStep("air", () => {
    mod.SetVehicleCategoryAllowedInSurroundingArea(mod.VehicleCategories.Air_All, true);
  });
  roundStep("faction", () => {
    if (mod.IsFaction(mod.GetTeam(1), mod.Factions.NATO)) {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), FactionTeamVar), "NATO");
    } else {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), FactionTeamVar), "PAX");
    }
    if (mod.IsFaction(mod.GetTeam(2), mod.Factions.NATO)) {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar), "NATO");
    } else {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar), "PAX");
    }
  });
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
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true) {
    for (const id of [901, 902])
      roundStep("spawner_" + id, () => {
        const spawner = mod.GetSpawner(id);
        if (mod.IsValid(spawner)) mod.SetUnspawnDelayInSeconds(spawner, 300);
      });
  }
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
  roundStep("periodic_ai", Add_AI);
  await mod.Wait(0.1);
  if (epoch !== initialEpoch || roundFinishing) return;
  roundStep("periodic_ai", Add_AI);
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

  roundStep("periodic_ai", Add_AI);
  await mod.Wait(0.1);
  if (epoch !== initialEpoch || roundFinishing) return;
  roundStep("periodic_ai", Add_AI);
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
  expectedPoints(): number {
    let fallback = 6;
    this.layoutPending = false;
    try {
      if (mod.IsCurrentMap(mod.Maps.Capstone)) return 6;
      if (
        [mod.Maps.Eastwood, mod.Maps.Abbasid, mod.Maps.Paradise, mod.Maps.Plaza, mod.Maps.Battery].some((m) =>
          mod.IsCurrentMap(m)
        )
      )
        return 5;
      // The two Aftermath layouts share a family. Use spatial anchors, never
      // a short enumeration, to identify the three-point Metro variant.
      if (mod.IsCurrentMap(mod.Maps.Aftermath)) {
        fallback = 5;
        this.layoutPending = true;
        const anchor = mod.GetCapturePoint(200);
        if (anchor != null && mod.IsValid(anchor) && mod.GetObjId(anchor) === 200) {
          const pos = mod.GetObjectPosition(anchor);
          if (matchesMapPosition(pos, [200, -117.91542, 220.7489, -2.21501])) {
            this.layoutPending = false;
            return 3;
          }
          if (matchesMapPosition(pos, [200, -570.7238, 53.9695, -143.9811])) {
            this.layoutPending = false;
            return 5;
          }
        }
      }
    } catch { /* retry below */ }
    // Neither an unrecognized map nor a short roster proves the Metro layout.
    this.layoutPending = true;
    return fallback;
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
    this.verifiedCount = this.expectedPoints();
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
      (!this.pointHoldRosterComplete && !this.missingBound) ||
      this.pendingPointHoldLosses.size ||
      this.pointHoldLossOverflow
    ) {
      record.accountedAt = now;
      return;
    }
    if (record.known && (record.ownerId === TEAM_1_ID || record.ownerId === TEAM_2_ID)) {
      record.heldSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, record.heldSeconds + now - record.accountedAt);
    } else if (!record.known && record.unknownSince !== undefined) {
      // Only accrue time that the other flags also earned. Never replay ticket loss.
      record.missedGrowth = (record.missedGrowth ?? 0) + (now - record.accountedAt);
    }
    record.accountedAt = now;
  }
  refreshRoster(now: number) {
    if (this.layoutPending) {
      const expected = this.expectedPoints();
      this.verifiedCount = Math.max(expected, this.pointRecords.size);
    }
    this.pointHoldRosterReadTime = now;
    this.pointHoldRosterDirty = false;
    this.pointHoldPressureAt = -1;
    this.pointHoldRosterComplete = false;
    this.rosterReadable = false;
    this.missingBound = 0;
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
        found.set(id, p);
      }
    } catch {
      this.clearRosterCandidate();
      roundFault("roster_read");
      return;
    }
    // Cross-check omissions against individually addressable objectives on the eight maps.
    for (const id of new Set([...OBJECTIVE_IDS, ...this.pointRecords.keys()])) {
      if (found.has(id)) continue;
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
        point: p,
        ownerId: undefined,
        known: false,
        listed: true,
        heldSeconds: 0,
        accountedAt: now
      });
    }
    this.rosterReadable = true;
    this.pointHoldRosterComplete = found.size >= this.verifiedCount;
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
    if (!this.rosterReadable) {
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
        return mod.GetVariable(mod.ObjectVariable(team(1), TeamScoreTeamVar)) as number;
      },
      get team2Score() {
        return mod.GetVariable(mod.ObjectVariable(team(2), TeamScoreTeamVar)) as number;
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
    roundStep("defense", defenseInitialize);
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
  if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar))) {
    if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
      if (!hasNearbyRescuer(eventInfo.eventPlayer)) {
        await mod.Wait(3);
        if (current()) {
          mod.UndeployPlayer(eventInfo.eventPlayer);
        }
      } else {
        await mod.Wait(14);
        if (current()) {
          let down14: boolean;
          try {
            down14 = mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsManDown);
          } catch (error14) {
            const e14 = error14 as { name?: unknown; code?: unknown; message?: unknown } | null;
            const pnd14 =
              error14 === "PlayerNotDeployed" ||
              e14?.name === "PlayerNotDeployed" ||
              e14?.code === "PlayerNotDeployed" ||
              e14?.message === "PlayerNotDeployed";
            if (!pnd14) roundFault("down_state_unavailable");
            return;
          }
          if (down14) {
            mod.UndeployPlayer(eventInfo.eventPlayer);
          }
        }
      }
    }
  }
}
async function OnPlayerDied_CustomAI_Score_Tracking(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}
type EngineerAirProfile = {
  name: string;
  nativeName: string;
  flags: number[][];
  air: number[][];
  groundOnly: boolean;
};
const engineerAirProfiles: EngineerAirProfile[] = [
  {
    name: "Plaza",
    nativeName: "Plaza",
    flags: [
      [200, 45.95728, 64.90135, 164.90289],
      [204, -23.06712, 65.36011, 28.69244]
    ],
    air: [],
    groundOnly: true
  },
  {
    name: "Paradise",
    nativeName: "Paradise",
    flags: [
      [200, -1.62815, 54.94047, 290.0548],
      [204, 24.07878, 69.12565, 118.34184]
    ],
    air: [
      [30000, 158.46622, 49.84451, -77.76447],
      [30001, -97.88224, 49.8445, 503.12814]
    ],
    groundOnly: false
  },
  {
    name: "Aftermath",
    nativeName: "Aftermath",
    flags: [
      [200, -570.7238, 53.9695, -143.9811],
      [204, -649.76737, 58.75115, 72.7168]
    ],
    air: [],
    groundOnly: true
  },
  {
    name: "Abbasid",
    nativeName: "Abbasid",
    flags: [
      [200, -174.942, 64.81074, -26.5188],
      [204, 36.6377, 64.10813, 14.4504]
    ],
    air: [],
    groundOnly: false
  },
  {
    name: "Capstone",
    nativeName: "Capstone",
    flags: [
      [200, -152.854, 137.613, 160.565],
      [205, 159.642, 158.207, 273.314]
    ],
    air: [
      [30002, -344.085, 128.284, 39.4375],
      [30003, -386.549, 132.484, 41.2479],
      [30004, -346.088, 128.194, 26.6996],
      [30005, 352.443, 134.056, 489.671],
      [30006, 261.182, 140.02, 457.755],
      [30007, 337.037, 133.683, 478.214]
    ],
    groundOnly: false
  },
  {
    name: "Eastwood",
    nativeName: "Eastwood",
    flags: [
      [200, -173.066, 233.0919, 0.47342],
      [204, 193.212, 240.0609, -185.247]
    ],
    air: [
      [30008, -485.0228, 227.17404, 173.0779],
      [30009, -476.3422, 227.02487, 189.3714],
      [30010, 402.45098, 243.28714, -162.1155],
      [30011, 429.9661, 246.00442, -198.5693]
    ],
    groundOnly: false
  },
  {
    name: "Battery",
    nativeName: "Battery",
    flags: [
      [200, 631.53, 75.3772, 196.612],
      [204, 882.355, 85.7281, 212.02]
    ],
    air: [],
    groundOnly: false
  },
  {
    name: "Aftermath_Portal",
    nativeName: "",
    flags: [
      [200, -117.91542, 220.7489, -2.21501],
      [202, 149.19833, 214.46348, 3.82666]
    ],
    air: [],
    groundOnly: true
  }
];
type EngineerAirFault = { reason: string; id: number; directId?: number };
type EngineerAirEvidence = {
  phase: string;
  enumerated: number;
  expected: number[];
  tagged: number[];
  direct: number;
  faults: EngineerAirFault[];
};
type EngineerAirRead = {
  state: "air" | "none" | "unknown";
  map: string;
  reason: string;
  matched: number;
  evidence: EngineerAirEvidence;
};
const engineerAirAllowVerifiedEnumeration = true;
let engineerAirCaseKeys: string[] = [];
let engineerAirLast: EngineerAirRead | undefined;
function engineerAirResult(
  state: EngineerAirRead["state"],
  map: string,
  reason: string,
  matched: number,
  evidence: EngineerAirEvidence
): EngineerAirRead {
  return { state, map, reason, matched, evidence };
}
function engineerAirProbe(): EngineerAirRead {
  let map = "";
  const e: EngineerAirEvidence = {
    phase: "map_fingerprint",
    enumerated: -1,
    expected: [],
    tagged: [],
    direct: 0,
    faults: []
  };
  try {
    let profile: EngineerAirProfile | undefined;
    for (const item of engineerAirProfiles) {
      const native =
        item.nativeName === "Plaza"
          ? mod.Maps.Plaza
          : item.nativeName === "Paradise"
            ? mod.Maps.Paradise
            : item.nativeName === "Aftermath"
              ? mod.Maps.Aftermath
              : item.nativeName === "Abbasid"
                ? mod.Maps.Abbasid
                : item.nativeName === "Capstone"
                  ? mod.Maps.Capstone
                  : item.nativeName === "Eastwood"
                    ? mod.Maps.Eastwood
                    : item.nativeName === "Battery"
                      ? mod.Maps.Battery
                      : undefined;
      if (item.nativeName !== "" && (native === undefined || !mod.IsCurrentMap(native))) continue;
      let matches = true;
      for (const f of item.flags) {
        const flag = mod.GetCapturePoint(f[0]);
        if (
          !mod.IsValid(flag) ||
          mod.GetObjId(flag) !== f[0] ||
          !matchesMapPosition(mod.GetObjectPosition(flag), f)
        ) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;
      if (profile) return engineerAirResult("unknown", "", "ambiguous_variant", 0, e);
      profile = item;
    }
    if (!profile) return engineerAirResult("unknown", "", "unknown_variant", 0, e);
    map = profile.name;
    for (const tag of profile.air) e.expected.push(tag[0]);
    e.phase = "enumeration";
    const all = mod.GetAllVehicleSpawners(),
      count = mod.CountOf(all);
    if (!Number.isInteger(count) || count < 0 || count > 1024)
      return engineerAirResult("unknown", map, "unreadable_spawners", 0, e);
    e.enumerated = count;
    const seen: number[] = [];
    const witnessed: { candidate: mod.VehicleSpawner; tag: number[] }[] = [];
    for (const index of portalIndices(count)) {
      const candidate = portalValue<mod.VehicleSpawner>(all, index);

      if (!mod.IsValid(candidate)) return engineerAirResult("unknown", map, "invalid_spawner", 0, e);
      const id = mod.GetObjId(candidate);
      if (!Number.isInteger(id)) return engineerAirResult("unknown", map, "invalid_id", 0, e);
      if (id < 30000 || id >= 30012) continue;
      if (seen.includes(id)) {
        e.faults.push({ id, reason: "duplicate_air_id" });
        return engineerAirResult("unknown", map, "duplicate_air_id", 0, e);
      }
      seen.push(id);
      let tag: number[] | undefined;
      for (const expected of profile.air) {
        if (expected[0] === id) {
          tag = expected;
          break;
        }
      }
      if (!tag) {
        e.faults.push({ id, reason: "foreign_air_id" });
        return engineerAirResult("unknown", map, "foreign_air_id", 0, e);
      }
      if (!matchesMapPosition(mod.GetObjectPosition(candidate), tag)) {
        e.faults.push({ id, reason: "air_position_mismatch" });
        return engineerAirResult("unknown", map, "air_position_mismatch", 0, e);
      }
      e.tagged.push(id);
      witnessed.push({ candidate, tag });
    }
    if (witnessed.length === 0) {
      if (profile.groundOnly) return engineerAirResult("none", map, "ground_only_export", 0, e);
      return engineerAirResult(
        "unknown",
        map,
        profile.air.length ? "marked_spawner_missing" : "unverified_vehicle_default",
        0,
        e
      );
    }
    let contradiction = "";
    for (const w of witnessed) {
      const id = w.tag[0];
      e.phase = "direct_lookup";
      const direct = mod.GetVehicleSpawner(id);
      if (!mod.IsValid(direct)) {
        e.faults.push({ id, reason: "direct_invalid" });
        continue;
      }
      e.phase = "direct_id";
      const directId = mod.GetObjId(direct);
      if (directId !== id) {
        e.faults.push({ id, directId, reason: "direct_id_mismatch" });
        if (!contradiction) contradiction = "direct_id_mismatch";
        continue;
      }
      e.phase = "direct_equals";
      if (mod.Equals(w.candidate, direct) === true) {
        e.direct++;
        continue;
      }
      const alias: EngineerAirFault = { id, directId, reason: "direct_equals_mismatch" };
      e.faults.push(alias);
      e.phase = "direct_position";
      if (!matchesMapPosition(mod.GetObjectPosition(direct), w.tag)) {
        alias.reason = "direct_position_mismatch";
        if (!contradiction) contradiction = "direct_position_mismatch";
      }
    }
    e.phase = "complete";
    if (contradiction) return engineerAirResult("unknown", map, contradiction, 0, e);
    if (e.faults.length === 0) return engineerAirResult("air", map, "tagged_spawner_present", e.direct, e);
    if (
      engineerAirAllowVerifiedEnumeration &&
      profile.nativeName !== "" &&
      e.expected.length > 0 &&
      e.tagged.length === e.expected.length
    )
      return engineerAirResult("air", map, "verified_enumeration_fallback", e.tagged.length, e);
    return engineerAirResult("unknown", map, e.faults[0].reason, 0, e);
  } catch {
    return engineerAirResult("unknown", map, "sdk_read_fault", 0, e);
  }
}
function engineerHasAir() {
  const info = engineerAirProbe();
  engineerAirLast = info;
  const failures: string[] = [];
  for (const f of info.evidence.faults) if (!failures.includes(f.reason)) failures.push(f.reason);
  failures.sort();
  const key =
    info.state + "|" + info.map + "|" + info.reason + "|" + info.evidence.phase + "|" + failures.join(",");
  if (engineerAirCaseKeys.length < 8 && !engineerAirCaseKeys.includes(key)) {
    engineerAirCaseKeys.push(key);
    try {
      console.log("[P3ENG-AIR] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), ...info }));
    } catch {}
  }
  return info.state === "air";
}
type EngineerBags = {
  primary: mod.Weapons[];
  secondary: mod.Weapons[];
  launcher: mod.Gadgets[];
  groundLauncher: mod.Gadgets[];
  extra: mod.Gadgets[];
  throwable: mod.Gadgets[];
};
function engineerEmptyBags(): EngineerBags {
  return { primary: [], secondary: [], launcher: [], groundLauncher: [], extra: [], throwable: [] };
}
let engineerTeamOne: EngineerBags = engineerEmptyBags();
let engineerTeamTwo: EngineerBags = engineerEmptyBags();
function engineerShuffle(items: (mod.Weapons | mod.Gadgets)[]): boolean {
  for (let i = items.length - 1; i > 0; i--) {
    const r = Math.random();
    if (!Number.isFinite(r) || r < 0 || r >= 1) return false;
    const j = Math.floor(r * (i + 1));
    const held = items[i];
    items[i] = items[j];
    items[j] = held;
  }
  return true;
}
function engineerFillBags(b: EngineerBags, air: boolean): boolean {
  if (b.primary.length === 0) {
    const a = [
      mod.Weapons.SMG_CZ3A1,
      mod.Weapons.SMG_KV9,
      mod.Weapons.SMG_PP_19,
      mod.Weapons.SMG_PW5A3,
      mod.Weapons.SMG_PW7A2,
      mod.Weapons.SMG_SCW_10,
      mod.Weapons.SMG_SGX,
      mod.Weapons.SMG_SL9,
      mod.Weapons.SMG_UMG_40,
      mod.Weapons.SMG_USG_90
    ];
    if (!engineerShuffle(a)) return false;
    b.primary = a;
  }
  if (b.secondary.length === 0) {
    const a = [
      mod.Weapons.Sidearm_ES_57,
      mod.Weapons.Sidearm_GGH_22,
      mod.Weapons.Sidearm_M357_Trait,
      mod.Weapons.Sidearm_M44,
      mod.Weapons.Sidearm_M45A1,
      mod.Weapons.Sidearm_P18,
      mod.Weapons.Sidearm_VZ_61
    ];
    if (!engineerShuffle(a)) return false;
    b.secondary = a;
  }
  if (air && b.launcher.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 15; i++) a.push(mod.Gadgets.Launcher_Auto_Guided);
    for (let i = 0; i < 15; i++) a.push(mod.Gadgets.Launcher_Unguided_Rocket);
    for (let i = 0; i < 9; i++) a.push(mod.Gadgets.Launcher_Long_Range);
    for (let i = 0; i < 9; i++) a.push(mod.Gadgets.Launcher_IGLA);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Launcher_Aim_Guided);
    if (!engineerShuffle(a)) return false;
    b.launcher = a;
  }
  if (!air && b.groundLauncher.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 24; i++) a.push(mod.Gadgets.Launcher_Auto_Guided);
    for (let i = 0; i < 24; i++) a.push(mod.Gadgets.Launcher_Unguided_Rocket);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Launcher_Aim_Guided);
    if (!engineerShuffle(a)) return false;
    b.groundLauncher = a;
  }
  if (b.extra.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 6; i++) a.push(mod.Gadgets.Misc_Acoustic_Sensor_AV_Mine);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Deployable_Vehicle_Supply_Crate);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Deployable_EOD_Bot);
    if (!engineerShuffle(a)) return false;
    b.extra = a;
  }
  if (b.throwable.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 5; i++) a.push(mod.Gadgets.Throwable_Fragmentation_Grenade);
    for (let i = 0; i < 5; i++) a.push(mod.Gadgets.Throwable_Anti_Vehicle_Grenade);
    if (!engineerShuffle(a)) return false;
    b.throwable = a;
  }
  return true;
}
type EngineerGearLife = {
  player: mod.Player;
  epoch: number;
  attempted: boolean;
  hitKit?: { side: number; primary?: mod.Weapons; secondary?: mod.Weapons; launcher?: mod.Gadgets };
};
let engineerHitRows = 0;
let engineerHitSeen: Record<string, boolean> = {};
function engineerAuditPlayerHit(victim: mod.Player, attacker: mod.Player, weapon: mod.WeaponUnlock) {
  if (engineerHitRows >= 36 || readyAttackClosed) return;
  try {
    if (!mod.IsPlayerValid(attacker) || !mod.IsPlayerValid(victim) || mod.Equals(victim, attacker)) return;
    const life = engineerGearLives.get(mod.GetObjId(attacker));
    const kit = life?.hitKit;
    if (!life || !kit || life.epoch !== initialEpoch || !mod.Equals(life.player, attacker)) return;
    let field = "",
      label = "";
    if (kit.primary !== undefined && mod.EventWeaponCompare(weapon, kit.primary) === true) {
      field = "primary";
      label = engineerGearLabel(field, kit.primary);
    } else if (kit.secondary !== undefined && mod.EventWeaponCompare(weapon, kit.secondary) === true) {
      field = "secondary";
      label = engineerGearLabel(field, kit.secondary);
    } else if (kit.launcher !== undefined && mod.EventWeaponCompare(weapon, kit.launcher) === true) {
      field = "launcher";
      label = engineerGearLabel(field, kit.launcher);
    }
    if (field === "" || label === "unknown_label") return;
    const key = kit.side + ":" + field + ":" + label;
    if (engineerHitSeen[key]) return;
    console.log(
      "[P3ENG-HIT] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), side: kit.side, field, label })
    );
    engineerHitSeen[key] = true;
    ++engineerHitRows;
  } catch {}
}
const engineerGearLives = new Map<number, EngineerGearLife>();
let engineerGearLogs = 0,
  engineerGearSnapshots = 0,
  engineerGearLastSnapshot = 0;
const engineerGearFields = ["primary", "secondary", "launcher", "secondGadget", "throwable", "repair"];
type EngineerGearCount = { draws: number; yes: number; no: number; unknown: number };
function engineerGearTally() {
  return {
    outcomes: {} as Record<string, number>,
    items: [{}, {}, {}, {}, {}, {}] as Record<string, EngineerGearCount>[],
    airLaunchers: {} as Record<string, EngineerGearCount>,
    groundLaunchers: {} as Record<string, EngineerGearCount>
  };
}
let engineerGearTallyBySide = [engineerGearTally(), engineerGearTally(), engineerGearTally()];
function engineerGearLabel(field: string, value: unknown): string {
  if (value === undefined) return "unknown_label";
  if (field === "primary") {
    if (value === mod.Weapons.SMG_CZ3A1) return "SMG_CZ3A1";
    if (value === mod.Weapons.SMG_KV9) return "SMG_KV9";
    if (value === mod.Weapons.SMG_PP_19) return "SMG_PP_19";
    if (value === mod.Weapons.SMG_PW5A3) return "SMG_PW5A3";
    if (value === mod.Weapons.SMG_PW7A2) return "SMG_PW7A2";
    if (value === mod.Weapons.SMG_SCW_10) return "SMG_SCW_10";
    if (value === mod.Weapons.SMG_SGX) return "SMG_SGX";
    if (value === mod.Weapons.SMG_SL9) return "SMG_SL9";
    if (value === mod.Weapons.SMG_UMG_40) return "SMG_UMG_40";
    if (value === mod.Weapons.SMG_USG_90) return "SMG_USG_90";
  }
  if (field === "secondary") {
    if (value === mod.Weapons.Sidearm_ES_57) return "Sidearm_ES_57";
    if (value === mod.Weapons.Sidearm_GGH_22) return "Sidearm_GGH_22";
    if (value === mod.Weapons.Sidearm_M357_Trait) return "Sidearm_M357_Trait";
    if (value === mod.Weapons.Sidearm_M44) return "Sidearm_M44";
    if (value === mod.Weapons.Sidearm_M45A1) return "Sidearm_M45A1";
    if (value === mod.Weapons.Sidearm_P18) return "Sidearm_P18";
    if (value === mod.Weapons.Sidearm_VZ_61) return "Sidearm_VZ_61";
  }
  if (field === "launcher") {
    if (value === mod.Gadgets.Launcher_Auto_Guided) return "Launcher_Auto_Guided";
    if (value === mod.Gadgets.Launcher_Unguided_Rocket) return "Launcher_Unguided_Rocket";
    if (value === mod.Gadgets.Launcher_Long_Range) return "Launcher_Long_Range";
    if (value === mod.Gadgets.Launcher_IGLA) return "Launcher_IGLA";
    if (value === mod.Gadgets.Launcher_Aim_Guided) return "Launcher_Aim_Guided";
  }
  if (field === "secondGadget") {
    if (value === mod.Gadgets.Misc_Acoustic_Sensor_AV_Mine) return "Misc_Acoustic_Sensor_AV_Mine";
    if (value === mod.Gadgets.Deployable_Vehicle_Supply_Crate) return "Deployable_Vehicle_Supply_Crate";
    if (value === mod.Gadgets.Deployable_EOD_Bot) return "Deployable_EOD_Bot";
  }
  if (field === "throwable") {
    if (value === mod.Gadgets.Throwable_Fragmentation_Grenade) return "Throwable_Fragmentation_Grenade";
    if (value === mod.Gadgets.Throwable_Anti_Vehicle_Grenade) return "Throwable_Anti_Vehicle_Grenade";
  }
  return "unknown_label";
}
function engineerGearSnapshot(t: number, final: boolean) {
  if (!final && (engineerGearLogs === engineerGearLastSnapshot || engineerGearSnapshots >= 12)) return;
  if (engineerGearLogs === 0) return;
  try {
    console.log(
      "[P3ENG-TOTAL] " +
        JSON.stringify({
          t,
          final,
          n: engineerGearLogs,
          air: engineerAirLast,
          fields: engineerGearFields,
          team1: engineerGearTallyBySide[1],
          team2: engineerGearTallyBySide[2],
          unknownSide: engineerGearTallyBySide[0].outcomes
        })
    );
    engineerGearLastSnapshot = engineerGearLogs;
    if (!final) ++engineerGearSnapshots;
  } catch {}
}
function resetEngineerGear() {
  engineerGearLives.clear();
  engineerHitRows = 0;
  engineerHitSeen = {};
  engineerTeamOne = engineerEmptyBags();
  engineerTeamTwo = engineerEmptyBags();
  engineerGearLogs = 0;
  engineerGearSnapshots = 0;
  engineerGearLastSnapshot = 0;
  engineerAirCaseKeys = [];
  engineerAirLast = undefined;
  engineerGearTallyBySide = [engineerGearTally(), engineerGearTally(), engineerGearTally()];
}
function engineerDeployment(p: mod.Player): EngineerGearLife | undefined {
  try {
    if (
      readyAttackClosed ||
      !mod.IsPlayerValid(p) ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier) !== true ||
      mod.IsSoldierClass(p, mod.SoldierClass.Engineer) !== true
    )
      return;
    const id = mod.GetObjId(p),
      m = classMembers.get(id);
    if (!Number.isInteger(id) || id < 0 || !m || !mod.Equals(m.player, p)) return;
    const old = engineerGearLives.get(id);
    if (old && mod.Equals(old.player, p)) return;
    if (old && mod.IsPlayerValid(old.player)) return; // unresolved identity replacement must not equip
    const life: EngineerGearLife = { player: p, epoch: initialEpoch, attempted: false };
    engineerGearLives.set(id, life);
    return life;
  } catch {
    return;
  }
}
function engineerRelease(p: mod.Player) {
  try {
    const id = mod.GetObjId(p),
      life = engineerGearLives.get(id);
    if (!life || !mod.Equals(life.player, p)) return;
    let released = false;
    try {
      released = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === false;
    } catch (e) {
      const err = e as { name?: unknown; code?: unknown; message?: unknown } | null;
      released =
        e === "PlayerNotDeployed" ||
        err?.name === "PlayerNotDeployed" ||
        err?.code === "PlayerNotDeployed" ||
        err?.message === "PlayerNotDeployed";
    }
    if (released) engineerGearLives.delete(id);
  } catch {
    /* no life mutation on unknown identity */
  }
}
function engineerGearTrace(side: number, status: string, fields: Record<string, unknown> = {}) {
  ++engineerGearLogs;
  try {
    const tally = engineerGearTallyBySide[side === 1 || side === 2 ? side : 0];
    tally.outcomes[status] = (tally.outcomes[status] ?? 0) + 1;
    const selected: Record<string, string> = {};
    const observed = fields.observed as Record<string, unknown> | undefined;
    const hasDraw = fields.primary !== undefined;
    if (hasDraw)
      for (const [i, field] of engineerGearFields.entries()) {
        const label = field === "repair" ? "Class_Repair_Tool" : engineerGearLabel(field, fields[field]);
        const key = field === "secondGadget" ? "extra" : field;
        const observedValue = observed?.[key];
        selected[field] = label;
        let stat = tally.items[i][label];
        if (!stat) {
          stat = { draws: 0, yes: 0, no: 0, unknown: 0 };
          tally.items[i][label] = stat;
        }
        ++stat.draws;
        if (observedValue === true) ++stat.yes;
        else if (observedValue === false) ++stat.no;
        else ++stat.unknown;
        if (field === "launcher") {
          const split = engineerAirLast?.state === "air" ? tally.airLaunchers : tally.groundLaunchers;
          let lane = split[label];
          if (!lane) {
            lane = { draws: 0, yes: 0, no: 0, unknown: 0 };
            split[label] = lane;
          }
          ++lane.draws;
          if (observedValue === true) ++lane.yes;
          else if (observedValue === false) ++lane.no;
          else ++lane.unknown;
        }
      }
    if (engineerGearLogs <= 12)
      console.log(
        "[P3ENG-LOADOUT] " +
          JSON.stringify({
            n: engineerGearLogs,
            t: mod.GetMatchTimeElapsed(),
            side,
            status,
            air: hasDraw ? engineerAirLast : undefined,
            selected,
            observed,
            distinctLaunchers: fields.distinctLaunchers
          })
      );
  } catch {}
}
function engineerLauncherInventory(p: mod.Player): mod.Gadgets[] | undefined {
  const g = mod.Gadgets;
  const list = [
    g.Launcher_Aim_Guided,
    g.Launcher_Air_Defense,
    g.Launcher_Auto_Guided,
    g.Launcher_Breaching_Projectile,
    g.Launcher_High_Explosive,
    g.Launcher_IGLA,
    g.Launcher_Incendiary_Airburst,
    g.Launcher_Long_Range,
    g.Launcher_Smoke_Grenade,
    g.Launcher_Thermobaric_Grenade,
    g.Launcher_Unguided_Rocket
  ];
  const fitted: mod.Gadgets[] = [];
  for (const item of list) {
    const fittedNow = mod.HasEquipment(p, item);
    if (fittedNow === true) fitted.push(item);
    else if (fittedNow !== false) return;
  }
  return fitted;
}
function applyEngineerGear(p: mod.Player, life: EngineerGearLife | undefined) {
  if (!life || life.attempted || life.epoch !== initialEpoch || readyAttackClosed) return;
  let side = 0;
  try {
    if (!mod.IsPlayerValid(p) || !mod.Equals(life.player, p) || engineerGearLives.get(mod.GetObjId(p)) !== life)
      return;
    life.attempted = true; // at most one attempt, even on synchronous error
    const m = classMembers.get(mod.GetObjId(p)),
      score = playerScores.life(p);
    if (
      !score ||
      score.held ||
      score.death ||
      score.spawnOOB ||
      !m?.spawned ||
      !mod.Equals(m.player, p) ||
      mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) !== true ||
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier) !== true ||
      mod.IsSoldierClass(p, mod.SoldierClass.Engineer) !== true ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true
    )
      return;
    const team = mod.GetTeam(p);
    if (mod.GetVariable(mod.ObjectVariable(team, NecromorphsTeamVar))) return;
    side = initialTeam(p);
    if (side !== 1 && side !== 2) return;
    const g = mod.Gadgets,
      s = mod.InventorySlots;
    const had = engineerLauncherInventory(p);
    if (!had || had.length > 1 || mod.HasEquipment(p, g.Class_Repair_Tool) !== true) {
      engineerGearTrace(side, "preflight_unverified", { distinctLaunchers: had?.length ?? null });
      return;
    }
    const bags = side === 1 ? engineerTeamOne : engineerTeamTwo;
    const air = engineerHasAir();
    if (!engineerFillBags(bags, air)) {
      engineerGearTrace(side, "plan_unverified");
      return;
    }
    const launcherBag = air ? bags.launcher : bags.groundLauncher;
    const primary = bags.primary[bags.primary.length - 1];
    const secondary = bags.secondary[bags.secondary.length - 1];
    const launcher = launcherBag[launcherBag.length - 1];
    const secondGadget = bags.extra[bags.extra.length - 1];
    const throwable = bags.throwable[bags.throwable.length - 1];
    if (
      primary === undefined ||
      secondary === undefined ||
      launcher === undefined ||
      secondGadget === undefined ||
      throwable === undefined
    ) {
      engineerGearTrace(side, "plan_unverified");
      return;
    }
    bags.primary.pop();
    bags.secondary.pop();
    launcherBag.pop();
    bags.extra.pop();
    bags.throwable.pop();
    const wants = { primary, secondary, launcher, secondGadget, throwable };
    try {
      mod.AddEquipment(p, launcher, s.GadgetOne);
      const fitted = engineerLauncherInventory(p);
      if (fitted?.length !== 1 || fitted[0] !== launcher || mod.HasEquipment(p, g.Class_Repair_Tool) !== true) {
        engineerGearTrace(side, "launcher_unverified", { ...wants, distinctLaunchers: fitted?.length ?? null });
        return;
      }
      mod.AddEquipment(p, secondGadget, s.GadgetTwo);
      const after = engineerLauncherInventory(p);
      if (
        after?.length !== 1 ||
        after[0] !== launcher ||
        mod.HasEquipment(p, g.Class_Repair_Tool) !== true ||
        mod.HasEquipment(p, secondGadget) !== true
      ) {
        engineerGearTrace(side, "gadget_pair_unverified", {
          ...wants,
          distinctLaunchers: after?.length ?? null
        });
        return;
      }
      mod.AddEquipment(p, primary, s.PrimaryWeapon);
      mod.AddEquipment(p, secondary, s.SecondaryWeapon);
      mod.AddEquipment(p, throwable, s.Throwable);
      const result = {
        primary: mod.HasEquipment(p, primary),
        secondary: mod.HasEquipment(p, secondary),
        throwable: mod.HasEquipment(p, throwable),
        launcher: mod.HasEquipment(p, launcher),
        extra: mod.HasEquipment(p, secondGadget),
        repair: mod.HasEquipment(p, g.Class_Repair_Tool)
      };
      life.hitKit = {
        side,
        primary: result.primary === true ? primary : undefined,
        secondary: result.secondary === true ? secondary : undefined,
        launcher: result.launcher === true ? launcher : undefined
      };
      engineerGearTrace(
        side,
        result.primary === true &&
          result.secondary === true &&
          result.throwable === true &&
          result.launcher === true &&
          result.extra === true &&
          result.repair === true
          ? "possessed"
          : "weapon_unverified",
        { ...wants, observed: result }
      );
    } catch {
      engineerGearTrace(side, "native_fault", wants);
    }
  } catch {
    engineerGearTrace(side, "read_fault");
  }
}
async function OnPlayerDeployed_Add_Equipment_Action(eventInfo: any) {
  const epoch = initialEpoch,
    deployed = playerScores.life(eventInfo.eventPlayer);
  const gearLife =
    mod.GetVariable(EnableCustomAIGlobalVar) === true ? engineerDeployment(eventInfo.eventPlayer) : undefined;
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
    if (
      mod.GetVariable(EnableCustomAIGlobalVar) === true &&
      mod.And(
        mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))),
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      )
    ) {
      if (mod.IsSoldierClass(eventInfo.eventPlayer, mod.SoldierClass.Assault)) {
        mod.AddEquipment(
          eventInfo.eventPlayer,
          mod.Weapons.AssaultRifle_M433,
          mod.GetVariable(NightWeaponPackageGlobalVar)
        );
      } else if (mod.IsSoldierClass(eventInfo.eventPlayer, mod.SoldierClass.Engineer)) {
        mod.AddEquipment(
          eventInfo.eventPlayer,
          mod.Weapons.Carbine_M4A1,
          mod.GetVariable(NightWeaponPackageGlobalVar)
        );
      } else if (mod.IsSoldierClass(eventInfo.eventPlayer, mod.SoldierClass.Support)) {
        mod.AddEquipment(
          eventInfo.eventPlayer,
          mod.Weapons.LMG_M123K,
          mod.GetVariable(NightWeaponPackageGlobalVar)
        );
      } else {
      }
    }
  }
  await mod.Wait(0.5);
  const current = () =>
    epoch === initialEpoch && !roundFinishing && deployed !== undefined &&
    playerScores.life(eventInfo.eventPlayer) === deployed && !deployed.death && !deployed.held;
  if (!current()) return;
  const apply = () => {
    if (!current()) return;
    applyEngineerGear(eventInfo.eventPlayer, gearLife);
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
  const epoch = initialEpoch;
  const current = () => epoch === initialEpoch && !roundFinishing && mod.IsPlayerValid(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar), -1);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
  await mod.Wait(1);
  if (current()) {
    const customAIState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
    if (customAIState !== undefined && customAIState !== null && mod.IsType(customAIState, mod.Types.Number)) {
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), false);
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    } else {
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    }
    if (
      mixObserve(
        eventInfo.eventPlayer,
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      ) === false
    ) {
      mod.SendErrorReport(mod.Message("Player Joined {}", eventInfo.eventPlayer));
      ensureOobUi(eventInfo.eventPlayer);
      await mod.Wait(5);
      if (current() && mod.GetVariable(GameOngoingGlobalVar)) {
        await mod.Wait(0.1);
        if (!current()) return;
        if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
          mod.SetAllObjectivesUIEnabled(true);
        }
        await FX_Reset(eventInfo);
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
  pressure.ownershipChanged(eventInfo.eventCapturePoint, true);
  playerScores.scoreObjective(eventInfo.eventCapturePoint, true);
  defenseChanged(eventInfo.eventCapturePoint, true);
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
        if (mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)))
          await AI_Scouting(player, { ...eventInfo, captureCurrent });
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
  pressure.ownershipChanged(eventInfo.eventCapturePoint, false);
  const epoch = initialEpoch;
  roundStep("loss_generation", () => captureWork.delete(mod.GetObjId(eventInfo.eventCapturePoint)));
  playerScores.scoreObjective(eventInfo.eventCapturePoint, false);
  defenseChanged(eventInfo.eventCapturePoint, false);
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
let endingStage: "none" | "freezing" | "effects" | "calling" | "exception" | "returned" | "observed" = "none";
let endReadFailures = 0;
function noteEndRead() {
  if (++endReadFailures === 1 || endReadFailures === 30) roundFault("end_before_call_" + initialEpoch);
}
function OngoingGlobal_End_Game_Condition(): boolean {
  if (roundFinishing || !mod.GetVariable(GameOngoingGlobalVar)) return false;
  const remaining = boundaryRemaining();
  if (opening.guardUntaggedEnd) return corroboratesCurrentEnd(remaining);
  // A failed timer read must not mask independently exhausted tickets.
  return (remaining !== undefined && remaining <= 1) || hasExhaustedTeamTickets();
}
function closeRound(boundaryAlreadyFresh = false) {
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
  resetRoster();
  opening.phase = "closed";
  initialStarted = false;
  roundFinishing = true;
  ++initialEpoch;
  captureWork.clear();
  roundStep("opening_end", () => openingHudEnd());
  if (!boundaryAlreadyFresh) roundStep("export", mixFinish);
  roundStep("squad_end", () => squadScores.reset());
  readyAttackClosed = true;
  roundStep("classes_end", resetClassMix);
  activeReadyAttackLoops = [];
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
  let left: number, right: number, winner: mod.Team;
  try {
    tickets.settlePendingDeaths();
    tickets.retryScores();
    const a = mod.GetTeam(1),
      b = mod.GetTeam(2);
    left = Math.max(0, tickets.score(a));
    right = Math.max(0, tickets.score(b));
    if (!Number.isFinite(left) || !Number.isFinite(right)) throw Error("scores");
    winner = left > right ? a : right > left ? b : mod.GetTeam(0);
  } catch {
    endingStage = "none";
    opening.deferredStart = false;
    noteEndRead();
    return;
  }
  endingStage = "effects";
  closeRound();
  const epoch = initialEpoch;
  const current = () => initialEpoch === epoch && endingStage === "effects";
  try {
    roundStep("pause", () => mod.PauseGameModeTime(true));
    if (left !== right)
      roundStep("winning", () => mod.SetMusicParam(mod.MusicParams.Core_IsWinning, 1, winner));
    roundStep("score_end", Scoreboard);
    await mod.Wait(1);
    if (!current() || shouldHoldEndPresentation()) return;
    roundStep("music_end", () => mod.PlayMusic(mod.MusicEvents.Core_EndOfRound_Loop));
    roundStep("ticker_end", () => mod.SetHUDTicker(mod.GameModeTicker.None));
    await Ending_UI();
    if (!current()) return;
    await mod.Wait(4);
  } catch {
    roundFault("presentation_end");
  } finally {
    if (!current()) return;
    if (shouldHoldEndPresentation()) {
      // Let a global poll adjudicate the reset before issuing an old EndGameMode.
      opening.dispatchReady = { epoch, winner };
      return;
    }
    await requestEngineEnd(epoch, winner);
  }
}
async function requestEngineEnd(epoch: number, winner: mod.Team) {
  if (epoch !== initialEpoch || endingStage !== "effects") return;
  opening.dispatchReady = undefined;
  // EndGameMode returns void. A synchronous throw cannot prove rejection.
  endingStage = "calling";
  try {
    mod.EndGameMode(winner);
  } catch {
    if (epoch === initialEpoch && endingStage === "calling") {
      endingStage = "exception";
      roundFault("end_exception_unconfirmed_" + epoch);
    }
    return;
  }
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
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar))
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
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar))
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
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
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
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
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

function OnPlayerDamaged_AI_Target_Shooter_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  const newState = mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.And(
      mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))),
      mod.And(
        mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer)),
        mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
      )
    )
  );
  return newState;
}
async function OnPlayerDamaged_AI_Target_Shooter_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  defenseInterrupt(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), true);
  mod.AISetTarget(eventInfo.eventPlayer, eventInfo.eventOtherPlayer);
  if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
    mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.Sprint);
    mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
  } else {
    mod.AIDefendPositionBehavior(eventInfo.eventPlayer, mod.GetObjectPosition(eventInfo.eventPlayer), 0, 15);
    mod.AISetMoveSpeed(eventInfo.eventPlayer, mod.MoveSpeed.InvestigateRun);
    if (
      !reviveSlots.has(mod.GetObjId(eventInfo.eventPlayer)) ||
      mod.IsInventorySlotActive(eventInfo.eventPlayer, mod.InventorySlots.PrimaryWeapon) === true ||
      mod.IsInventorySlotActive(eventInfo.eventPlayer, mod.InventorySlots.SecondaryWeapon) === true
    )
      mod.AIForceFire(eventInfo.eventPlayer, 2);
  }
  await mod.Wait(10);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))) {
      await AI_Scouting(eventInfo.eventPlayer, eventInfo);
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
    }
  }
}
async function OnPlayerDamaged_AI_Target_Shooter(conditionState: any, eventInfo: any) {
  let newState = OnPlayerDamaged_AI_Target_Shooter_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerDamaged_AI_Target_Shooter_Action(eventInfo);
}
function OnPlayerEarnedKill_AI_Target_Shooter_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  const newState = mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
  );
  return newState;
}
async function OnPlayerEarnedKill_AI_Target_Shooter_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
}
async function OnPlayerEarnedKill_AI_Target_Shooter(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKill_AI_Target_Shooter_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEarnedKill_AI_Target_Shooter_Action(eventInfo);
}
function OnPlayerEarnedKillAssist_AI_Target_Shooter_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  return mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.And(
      mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer)),
      mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
    )
  );
}
async function OnPlayerEarnedKillAssist_AI_Target_Shooter_Action(eventInfo: any) {
  await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
}
async function OnPlayerEarnedKillAssist_AI_Target_Shooter(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKillAssist_AI_Target_Shooter_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEarnedKillAssist_AI_Target_Shooter_Action(eventInfo);
}
// ClosestPlayerTo may return an invalid handle. Never dereference it or use the casualty itself.
function nearestLiving(origin: mod.Vector, team: mod.Team, actor: mod.Player) {
  try {
    const player = mod.ClosestPlayerTo(origin, team);
    if (
      !mod.IsPlayerValid(player) ||
      mod.GetObjId(player) === mod.GetObjId(actor) ||
      !mod.Equals(mod.GetTeam(player), team) ||
      !isRuntimeSoldierAvailable(player) ||
      mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true
    )
      return;
    const position = mod.GetObjectPosition(player);
    const distance = mod.DistanceBetween(origin, position);
    if (Number.isFinite(distance) && distance >= 0) return { player, position, distance };
  } catch {
    return;
  }
}
function hasNearbyRescuer(actor: mod.Player) {
  try {
    const origin = mod.GetObjectPosition(actor),
      team = mod.GetTeam(actor);
    const nearest = nearestLiving(origin, team, actor);
    if (nearest) return nearest.distance <= 20;
    // Self/invalid may hide another ally. This bounded fallback runs only for custom AI deaths.
    const all = mod.GetAllPlayers();
    for (const i of portalIndices(mod.CountOf(all))) {
      try {
        const p = portalValue<mod.Player>(all, i);
        if (
          mod.IsPlayerValid(p) &&
          mod.GetObjId(p) !== mod.GetObjId(actor) &&
          mod.Equals(mod.GetTeam(p), team) &&
          isRuntimeSoldierAvailable(p) &&
          mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === true &&
          mod.DistanceBetween(origin, mod.GetObjectPosition(p)) <= 20
        )
          return true;
      } catch {
        continue;
      }
    }
    return false;
  } catch {
    return true; // Unreadable casualty position: do not shorten its revive window.
  }
}
function OnPlayerEnterCapturePoint_AI_Find_New_Objective_Condition(eventInfo: any): boolean {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
  const newState = mod.And(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar)),
    mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))
  );
  return newState;
}
async function OnPlayerEnterCapturePoint_AI_Find_New_Objective_Action(eventInfo: any) {
  if (
    mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint))
  ) {
    await mod.Wait(1.5);
    if (revivePaused(eventInfo.eventPlayer)) return;
    if (skipPoint(eventInfo.eventPlayer, eventInfo.eventCapturePoint)) return;
    if (activeContestByPoint(eventInfo.eventCapturePoint) && keepDefense(eventInfo.eventPlayer)) return;
    const target = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_TargetPlayerVar));
    if (target !== undefined && target !== null && mod.IsType(target, mod.Types.CapturePoint)) {
      if (
        mod.Equals(
          eventInfo.eventCapturePoint,
          mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_TargetPlayerVar))
        )
      ) {
        if (
          isRuntimeSoldierAvailable(eventInfo.eventPlayer) &&
          mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAlive)
        ) {
          sprintRetire(eventInfo.eventPlayer, true);
          mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
          if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
            mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
          } else {
            mod.AIDefendPositionBehavior(
              eventInfo.eventPlayer,
              mod.GetObjectPosition(
                mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_TargetPlayerVar))
              ),
              0,
              20
            );
          }
        }
      }
    }
  } else {
    await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  }
}
async function OnPlayerEnterCapturePoint_AI_Find_New_Objective(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterCapturePoint_AI_Find_New_Objective_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterCapturePoint_AI_Find_New_Objective_Action(eventInfo);
}
function OnAIMoveToFailed_AI_Retry_Move_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnAIMoveToFailed_AI_Retry_Move_Action(eventInfo: any) {
  if (defenseOrders.size)
    try {
      const id = mod.GetObjId(eventInfo.eventPlayer),
        o = defenseOrders.get(id);
      if (o && playerScores.lifeById(id) === o.life) {
        defenseOrders.delete(id);
        defenseFailed.set(id, { life: o.life, until: mod.GetMatchTimeElapsed() + 3 });
      }
    } catch (error) {
      defenseFault("failed", error);
    }
  await AI_MoveFail(eventInfo);
}
async function OnAIMoveToFailed_AI_Retry_Move(conditionState: any, eventInfo: any) {
  let newState = OnAIMoveToFailed_AI_Retry_Move_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnAIMoveToFailed_AI_Retry_Move_Action(eventInfo);
}
function OnAIMoveToSucceeded_AI_Reach_Target_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnAIMoveToSucceeded_AI_Reach_Target_Action(eventInfo: any) {
  if (keepDefense(eventInfo.eventPlayer)) return;
  if (
    mod.And(
      mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar))),
      mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar)))
    )
  ) {
    await AI_MoveFail(eventInfo);
  } else {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  }
}
async function OnAIMoveToSucceeded_AI_Reach_Target(conditionState: any, eventInfo: any) {
  let newState = OnAIMoveToSucceeded_AI_Reach_Target_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnAIMoveToSucceeded_AI_Reach_Target_Action(eventInfo);
}
async function AI_MoveFail(eventInfo: any) {
  if (revivePaused(eventInfo.eventPlayer)) return;
  sprintRetire(eventInfo.eventPlayer, true);
  if (mod.LessThan(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar)), 2)) {
    mod.AIDefendPositionBehavior(eventInfo.eventPlayer, mod.GetObjectPosition(eventInfo.eventPlayer), 5, 20);
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar),
      mod.Add(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar)), 1)
    );
    const epoch = initialEpoch,
      life = playerScores.life(eventInfo.eventPlayer);
    await mod.Wait(3);
    if (
      epoch === initialEpoch &&
      mod.IsPlayerValid(eventInfo.eventPlayer) &&
      playerScores.life(eventInfo.eventPlayer) === life &&
      (!eventInfo.captureCurrent || eventInfo.captureCurrent())
    ) {
      if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar)))) {
        await AI_Scouting(eventInfo.eventPlayer, eventInfo);
      }
    }
  } else {
    mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
  }
}

function OnPlayerExitVehicle_AI_Exit_Vehicle_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnPlayerExitVehicle_AI_Exit_Vehicle_Action(eventInfo: any) {
  await mod.Wait(3);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
    await AI_Scouting(eventInfo.eventPlayer, eventInfo);
  }
}
async function OnPlayerExitVehicle_AI_Exit_Vehicle(conditionState: any, eventInfo: any) {
  let newState = OnPlayerExitVehicle_AI_Exit_Vehicle_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerExitVehicle_AI_Exit_Vehicle_Action(eventInfo);
}
function OnPlayerEnterVehicle_AI_Enter_Vehicle_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
  return newState;
}
async function OnPlayerEnterVehicle_AI_Enter_Vehicle_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, FailMovePlayerVar), 0);
  await mod.Wait(1);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, StartPositionPlayerVar),
      mod.GetObjectPosition(eventInfo.eventPlayer)
    );
  }
  await mod.Wait(15);
  if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
    if (
      isRuntimeSoldierAvailable(eventInfo.eventPlayer) &&
      mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle)
    ) {
      if (
        mod.LessThan(
          mod.DistanceBetween(
            mod.GetObjectPosition(eventInfo.eventPlayer),
            mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, StartPositionPlayerVar))
          ),
          3
        )
      ) {
        mod.ForcePlayerExitVehicle(eventInfo.eventPlayer, mod.GetVehicleFromPlayer(eventInfo.eventPlayer));
      }
    }
  }
}
async function OnPlayerEnterVehicle_AI_Enter_Vehicle(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterVehicle_AI_Enter_Vehicle_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterVehicle_AI_Enter_Vehicle_Action(eventInfo);
}
async function AI_VehicleDeploy(Distance: number, eventInfo: any) {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
  if (mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle)) return;
  const epoch = initialEpoch,
    life = playerScores.life(eventInfo.eventPlayer);
  if (!mod.LessThan(mod.RandomReal(0, 100), mod.GetVariable(AIVehicleSpawnChanceGlobalVar))) return;
  await mod.Wait(0.2);
  if (
    epoch !== initialEpoch ||
    !isRuntimeSoldierAvailable(eventInfo.eventPlayer) ||
    playerScores.life(eventInfo.eventPlayer) !== life
  )
    return;
  mod.SetVariable(
    tempGlobalVar,
    modlib.FilteredArray(mod.GetAllVehicles(), (currentArrayElement: any) =>
      mod.LessThan(mod.CountOf(mod.GetAllPlayersInVehicle(currentArrayElement)), 2)
    )
  );
  const availableVehicles = modlib.FilteredArray(mod.GetVariable(tempGlobalVar), (currentArrayElement: any) =>
    mod.LessThan(
      mod.DistanceBetween(
        mod.GetVehicleState(currentArrayElement, mod.VehicleStateVector.VehiclePosition),
        mod.GetObjectPosition(eventInfo.eventPlayer)
      ),
      Distance
    )
  );
  if (mod.GreaterThan(mod.CountOf(availableVehicles), 0)) {
    mod.SetVariable(tempGlobalVar, mod.RandomValueInArray(availableVehicles));
  }
  const selectedVehicle = mod.GetVariable(tempGlobalVar);
  if (
    selectedVehicle !== undefined &&
    selectedVehicle !== null &&
    mod.IsType(selectedVehicle, mod.Types.Vehicle)
  ) {
    sprintRetire(eventInfo.eventPlayer, true);
    if (revivePaused(eventInfo.eventPlayer)) return;
    mod.AIBattlefieldBehavior(eventInfo.eventPlayer);
    mod.ForcePlayerToSeat(eventInfo.eventPlayer, mod.GetVariable(tempGlobalVar), -1);
  }
}
function Scoreboard() {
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
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar))
    ),
    mod.Message(
      "{}: {}",
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar)),
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar))
    )
  );
  updateRoundTimer();
  if (
    mod.Or(
      mod.LessThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(LowTicketMusicGlobalVar)
      ),
      mod.LessThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  ) {
    if (
      mod.LessThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar))
      )
    ) {
      mod.SetVariable(
        EndMusicIntensityGlobalVar,
        mod.Multiply(
          mod.Divide(
            mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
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
            mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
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
function Add_AI() {
  if (readyAttackClosed || !mod.GetVariable(EnableCustomAIGlobalVar)) return;
  const limit = mod.GetVariable(MaxCustomAIGlobalVar),
    all = mod.GetAllPlayers(),
    total = mod.CountOf(all);
  if (total >= limit || mod.GetMatchTimeElapsed() < aiQuotaPauseUntil) return;
  const count = [0, 0, 0],
    listed = new Set<number>();
  let humans = 0;
  for (const index of portalIndices(total)) {
    const p = portalValue<mod.Player>(all, index);

    if (!mod.IsPlayerValid(p)) {
      ++count[0];
      continue;
    }
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0 || listed.has(id)) {
      ++count[0];
      continue;
    }
    listed.add(id);
    if (rosterAI(p, id) === false) ++humans;
    count[initialTeam(p)]++;
    const m = classMembers.get(id);
    if (m) m.awaitRoster = undefined;
  }
  const now = mod.GetMatchTimeElapsed();
  expireClassRequests(now);
  let reserved = 0;
  for (const q of classRequests)
    if (q.id === undefined || !listed.has(q.id)) {
      ++reserved;
      count[q.side]++;
    }
  for (const [id, m] of classMembers)
    if (
      m.settled &&
      m.awaitRoster !== undefined &&
      now < m.awaitRoster &&
      !listed.has(id) &&
      mod.IsPlayerValid(m.player)
    ) {
      ++reserved;
      count[initialTeam(m.player)]++;
    }
  if (total + reserved >= Math.min(limit, rosterGoal(humans))) return;
  const side = count[1] > count[2] ? 2 : 1;
  if (count[side] + count[0] < limit / 2) Add_AI_Team(900 + side, mod.GetTeam(side));
}
function TeamBotNames() {
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), BotNamesTeamVar), mod.EmptyArray());
  const botNames = mod.GetVariable(BotNamesGlobalVar),
    split = mod.Floor(mod.Divide(mod.CountOf(botNames), 2));

  for (const iteratorVar of portalIndices(split)) {
    mod.SetVariable(iteratorGlobalVar, iteratorVar);
    AppendToArray(mod.ValueInArray(mod.GetVariable(BotNamesGlobalVar), mod.GetVariable(iteratorGlobalVar)));
  }
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), BotNamesTeamVar), mod.GetVariable(AppendGlobalVar));
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), BotNamesTeamVar), mod.EmptyArray());
  for (const suffix of portalIndices(mod.CountOf(botNames) - split)) {
    const iteratorVar = split + suffix;

    mod.SetVariable(iteratorGlobalVar, iteratorVar);
    AppendToArray(mod.ValueInArray(mod.GetVariable(BotNamesGlobalVar), mod.GetVariable(iteratorGlobalVar)));
  }
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), BotNamesTeamVar), mod.GetVariable(AppendGlobalVar));
}
function Add_AI_Team(Spawner: number, Team: any) {
  if (readyAttackClosed) return;
  const teamNames = mod.GetVariable(mod.ObjectVariable(Team, BotNamesTeamVar));
  const nameIndex = mod.GetVariable(mod.ObjectVariable(Team, NameIndexTeamVar));
  const uniform = mod.GetVariable(mod.ObjectVariable(Team, AI_UniformTeamVar));
  const name = valueInArrayIfPresent(teamNames, nameIndex);
  if (
    name === undefined ||
    name === null ||
    typeof nameIndex !== "number" ||
    !Number.isInteger(nameIndex) ||
    uniform === undefined ||
    uniform === null
  )
    return;
  if (!spawnClassAI(mod.GetSpawner(Spawner), uniform, mod.Message(name), Team)) return;
  mod.SetVariable(mod.ObjectVariable(Team, NameIndexTeamVar), mod.Add(nameIndex, 1));
  if (
    mod.GreaterThanEqualTo(
      mod.GetVariable(mod.ObjectVariable(Team, NameIndexTeamVar)),
      mod.CountOf(mod.GetVariable(mod.ObjectVariable(Team, BotNamesTeamVar)))
    )
  ) {
    mod.SetVariable(mod.ObjectVariable(Team, NameIndexTeamVar), 0);
  }
}
function AddBotNames() {
  mod.SetVariable(BotNamesGlobalVar, mod.EmptyArray());
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  AppendToArray("andy6170 (Bot)");
  AppendToArray("TheOzzy (Bot)");
  AppendToArray("Mancour (Bot)");
  AppendToArray("gala_vs (Bot)");
  AppendToArray("BattlefieldDad (Bot)");
  AppendToArray("Matavatar (Bot)");
  AppendToArray("ToughKarma (Bot)");
  AppendToArray("extermin8or_ (Bot)");
  AppendToArray("Draco25240 (Bot)");
  AppendToArray("CodeName_Deus (Bot)");
  AppendToArray("TonisGaming (Bot)");
  AppendToArray("SCKGaming (Bot)");
  AppendToArray("HybridBeard0 (Bot)");
  AppendToArray("ClaraTheRed (Bot)");
  AppendToArray("PrincessTeacup (Bot)");
  AppendToArray("Haze (Bot)");
  AppendToArray("Renette (Bot)");
  AppendToArray("BT Zero (Bot)");
  AppendToArray("Thirsty Wizard (Bot)");
  AppendToArray("SwarmFly (Bot)");
  AppendToArray("Sheer Iceman (Bot)");
  AppendToArray("Daniel VNZ (Bot)");
  AppendToArray("Languorian (Bot)");
  AppendToArray("zbmts (Bot)");
  AppendToArray("Joshua (Bot)");
  AppendToArray("Richard (Bot)");
  AppendToArray("Dirteebreaks (Bot)");
  AppendToArray("Mystfit (Bot)");
  AppendToArray("Shorty (Bot)");
  AppendToArray("tango (Bot)");
  AppendToArray("Beam (Bot)");
  AppendToArray("C¥pher (Bot)");
  AppendToArray("ThirdEyeAgent (Bot)");
  AppendToArray("floris12fs (Bot)");
  AppendToArray("oleole56 (Bot)");
  AppendToArray("LadyArsenic (Bot)");
  AppendToArray("Akira72 (Bot)");
  AppendToArray("KieranPoole (Bot)");
  AppendToArray("warcreator (Bot)");
  AppendToArray("Cytochrome2 (Bot)");
  AppendToArray("LT D.A.L.E. (Bot)");
  AppendToArray("Kale (Bot)");
  AppendToArray("OutlawSkot33 (Bot)");
  AppendToArray("F4rus (Bot)");
  AppendToArray("TabbedScamper (Bot)");
  AppendToArray("reni2 (Bot)");
  AppendToArray("AP_Atipoya (Bot)");
  AppendToArray("m1kedeluca_ (Bot)");
  AppendToArray("Ariistuujj (Bot)");
  AppendToArray("Marcus (DJsparco) (Bot)");
  AppendToArray("Hope (Bot)");
  AppendToArray("pompom (Bot)");
  AppendToArray("mindflexor (Bot)");
  AppendToArray("Robert5974 (Bot)");
  AppendToArray("Ricelletis (Bot)");
  AppendToArray("cczzcx (Bot)");
  AppendToArray("Fobia_BGa (Bot)");
  AppendToArray("Nodone (Bot)");
  AppendToArray("Crush (Bot)");
  AppendToArray("EIGuimaraes (Bot)");
  AppendToArray("Bennen (Bot)");
  AppendToArray("Mary (Bot)");
  AppendToArray("dzonzla_ (Bot)");
  AppendToArray("L0gan-M-Sc0tt (Bot)");
  AppendToArray("FaithWalker (Bot)");
  AppendToArray("SgtHamster (Bot)");
  AppendToArray("LoganTheBrawler (Bot)");
  AppendToArray("bowie knife99 (Bot)");
  AppendToArray("Atic (Bot)");
  AppendToArray("Deco (Bot)");
  AppendToArray("vixievpr (Bot)");
  AppendToArray("Ty_ger07 (Bot)");
  AppendToArray("AnOdderOtter (Bot)");
  AppendToArray("Oml3t (Bot)");
  mod.SetVariable(BotNamesGlobalVar, mod.GetVariable(AppendGlobalVar));
  mod.SetVariable(BotNamesGlobalVar, mod.RandomizedArray(mod.GetVariable(BotNamesGlobalVar)));
  TeamBotNames();
}
async function AI_Deploy(eventInfo: any) {
  await AI_ObjectiveSpawn(eventInfo);
  await mod.Wait(0.1);
  await AI_Scouting(eventInfo.eventPlayer, eventInfo);
}
async function AI_ObjectiveSpawn(eventInfo: any) {
  if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
  if (mod.Not(mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsInVehicle))) {
    mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar), mod.EmptyArray());
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar),
      modlib.FilteredArray(mod.GetAllCapturePoints(), (point: mod.CapturePoint) => {
        const actor = eventInfo.eventPlayer;
        if (!mod.Equals(mod.GetTeam(actor), mod.GetCurrentOwnerTeam(point)) || skipPoint(actor, point, true))
          return false;
        const enemy = nearestLiving(
          mod.GetObjectPosition(point),
          mod.GetVariable(mod.ObjectVariable(mod.GetTeam(actor), OtherTeamTeamVar)),
          actor
        );
        return !!enemy && enemy.distance > 40;
      })
    );
    if (
      mod.GreaterThan(
        mod.CountOf(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar))),
        0
      )
    ) {
      if (
        mod.And(
          mod.GetVariable(ConquestAssaultGlobalVar),
          mod.Equals(mod.GetTeam(2), mod.GetTeam(eventInfo.eventPlayer))
        )
      ) {
        mod.Teleport(
          eventInfo.eventPlayer,
          mod.GetObjectPosition(
            mod.RandomValueInArray(
              mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar))
            )
          ),
          1
        );
        await AI_VehicleDeploy(60, eventInfo);
      } else if (mod.LessThan(mod.RoundToInteger(mod.RandomReal(0, 5)), 5)) {
        mod.Teleport(
          eventInfo.eventPlayer,
          mod.GetObjectPosition(
            mod.RandomValueInArray(
              mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_SpawnPlayerVar))
            )
          ),
          1
        );
        await AI_VehicleDeploy(60, eventInfo);
      } else {
        await AI_VehicleDeploy(150, eventInfo);
      }
    } else {
      if (
        mod.And(
          mod.GetVariable(ConquestAssaultGlobalVar),
          mod.Equals(mod.GetTeam(2), mod.GetTeam(eventInfo.eventPlayer))
        )
      ) {
        mod.UndeployPlayer(eventInfo.eventPlayer);
      } else {
        await AI_VehicleDeploy(150, eventInfo);
      }
    }
  }
}
type SprintXYZ = [number, number, number];
type SupportNeeds = { hp?: number; reserve?: number; mag?: number };
type SupportSubject = {
  p: mod.Player;
  id: number;
  life: ScoreLife;
  side: number;
  bot: boolean;
  pos: SprintXYZ;
  down: boolean;
  needs: SupportNeeds;
};
type SupportChoice = {
  actor: SupportSubject;
  target: SupportSubject;
  kind: "revive" | "supply";
  g: mod.Gadgets;
  reason: string;
  distance: number;
};
type SupportOrder = SupportChoice & {
  epoch: number;
  until: number;
  reported: boolean;
  slot?: mod.InventorySlots;
  original?: mod.InventorySlots;
  walk?: boolean;
};
let supportOrder: SupportOrder | undefined,
  supportDue = 0,
  supportNext = 0,
  supportRows = 0,
  supportSummaryDue = 0,
  supportFaulted = false;
const supportReviveDue = new Map<number, number>(),
  supportSupplyDue = new Map<number, number>();
function supportTrace(stage: string, now: number, x?: SupportChoice, note?: string) {
  if (supportRows >= 32) return;
  try {
    console.log(
      "[P3SUP] " +
        JSON.stringify({
          t: now,
          stage,
          kind: x?.kind,
          reason: x?.reason,
          note,
          side: x?.actor.side,
          actor: x?.actor.id,
          target: x?.target.id,
          targetBot: x?.target.bot,
          distance: x === undefined ? undefined : Number(x.distance.toFixed(1))
        })
    );
    ++supportRows;
  } catch {}
}
function supportStatus(now: number, note: string) {
  if (now < supportSummaryDue) return;
  supportSummaryDue = now + 22;
  supportTrace("scan", now, undefined, note);
}
function supportStop(now: number, why: string, p?: mod.Player) {
  const o = supportOrder;
  if (!o) return;
  if (p !== undefined)
    try {
      if (!mod.Equals(p, o.actor.p) && !mod.Equals(p, o.target.p)) return;
    } catch {
      return;
    }
  supportOrder = undefined;
  try {
    if (mod.IsPlayerValid(o.actor.p) === true && playerScores.life(o.actor.p) === o.actor.life) {
      try {
        if (o.kind === "supply") mod.AIStopUsingGadget(o.actor.p);
      } finally {
        if (o.kind === "revive") reviveRelease(o, why);
      }
      supportTrace("cleared", now, o, why);
    }
  } catch {
    supportFaulted = true;
    supportTrace("clear_error", now, o, why);
  }
}
function supportReset(boundaryAlreadyFresh = false) {
  if (boundaryAlreadyFresh) supportOrder = undefined;
  else if (supportOrder) supportStop(0, "round_reset");
  reviveSlots.clear();
  reviveRay = undefined;
  supportReviveDue.clear();
  supportSupplyDue.clear();
  supportDue = 0;
  supportNext = 0;
  supportRows = 0;
  supportSummaryDue = 0;
  supportFaulted = false;
}
function supportPlayerGone(id: number) {
  if (supportOrder && (supportOrder.actor.id === id || supportOrder.target.id === id)) {
    try {
      supportStop(mod.GetMatchTimeElapsed(), "left");
    } catch {}
  }
  reviveSlots.delete(id);
  supportReviveDue.delete(id);
  supportSupplyDue.delete(id);
}
function retireReviveOnUndeploy(player: mod.Player) {
  if (supportOrder?.kind === "revive") supportRetire(player, "undeploy");
}
function supportRetire(p: mod.Player, reason: string) {
  if (!supportOrder) return;
  try {
    supportStop(mod.GetMatchTimeElapsed(), reason, p);
  } catch {}
}
function supportPaused(p: mod.Player) {
  if (!supportOrder) return false;
  try {
    return mod.Equals(supportOrder.actor.p, p) === true;
  } catch {
    return false;
  }
}
function supportNeeds(p: mod.Player): SupportNeeds {
  const r: SupportNeeds = {};
  try {
    const current = mod.GetSoldierState(p, mod.SoldierStateNumber.CurrentHealth);
    const full = mod.GetSoldierState(p, mod.SoldierStateNumber.MaxHealth);
    if (Number.isFinite(current) && Number.isFinite(full) && current > 0 && full >= current)
      r.hp = current / full;
  } catch {}
  try {
    const slot = mod.InventorySlots.PrimaryWeapon;
    const reserve = mod.GetInventoryAmmo(p, slot),
      mag = mod.GetInventoryMagazineAmmo(p, slot);
    if (Number.isInteger(reserve) && reserve >= 0 && Number.isInteger(mag) && mag >= 0) {
      r.reserve = reserve;
      r.mag = mag;
    }
  } catch {}
  return r;
}
function supportSubject(p: mod.Player, expectOwnRevive = false): SupportSubject | undefined {
  try {
    if (!p || mod.IsPlayerValid(p) !== true) return;
    const id = mod.GetObjId(p),
      life = playerScores.life(p),
      side = initialTeam(p),
      z = mod.SoldierStateBool;
    if (
      !Number.isInteger(id) ||
      id < 0 ||
      !life ||
      life.held ||
      life.spawnOOB ||
      (side !== 1 && side !== 2) ||
      mod.GetSoldierState(p, z.IsInVehicle) !== false
    )
      return;
    const down = mod.GetSoldierState(p, z.IsManDown),
      bot = mod.GetSoldierState(p, z.IsAISoldier);
    if (typeof down !== "boolean" || typeof bot !== "boolean") return;
    if (down) {
      if (!expectOwnRevive && mod.GetSoldierState(p, z.IsBeingRevived) !== false) return;
    } else if (
      life.death ||
      mod.GetSoldierState(p, z.IsAlive) !== true ||
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true
    )
      return;
    const pos = sprintPosition(p);
    if (!pos) return;
    return { p, id, life, side, bot, pos, down, needs: {} };
  } catch {
    return;
  }
}
function supportReady(x: SupportSubject, starting: boolean) {
  try {
    const z = mod.SoldierStateBool,
      p = x.p,
      m = classMembers.get(x.id);
    return (
      x.bot &&
      !x.down &&
      x.life.ticketAI === true &&
      m?.spawned === true &&
      mod.Equals(m.player, p) === true &&
      mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) === true &&
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(p), NecromorphsTeamVar)) !== true &&
      mod.IsSoldierClass(p, mod.SoldierClass.Support) === true &&
      !defenseCombat(p) &&
      (!starting || mod.GetSoldierState(p, z.IsFiring) === false)
    );
  } catch {
    return false;
  }
}
function supportDistance(a: SprintXYZ, b: SprintXYZ) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
function supportSafe(r: SprintRoster, a: SupportSubject, b: SupportSubject) {
  if (!r.known || a.side !== b.side || a.id === b.id) return false;
  return !r.sides[3 - a.side].some((x) => supportDistance(a.pos, x) <= 22 || supportDistance(b.pos, x) <= 22);
}
function supportHas(x: SupportSubject, g: mod.Gadgets) {
  try {
    return mod.HasEquipment(x.p, g) === true;
  } catch {
    return false;
  }
}
function supportChoose(now: number, r: SprintRoster, reviveOnly = false): SupportChoice | undefined {
  const subjects: SupportSubject[] = [];
  for (const p of r.players) {
    const member = supportSubject(p);
    if (member) subjects.push(member);
  }
  const g = mod.Gadgets,
    revive = g.Misc_Defibrillator,
    bag = g.Class_Supply_Bag;
  const senders = subjects.filter((x) => supportReady(x, true));
  if (!senders.length) {
    supportStatus(now, "no_eligible_support");
    return;
  }
  let best: SupportChoice | undefined;
  for (const target of subjects)
    for (const actor of senders) {
      const distance = supportDistance(actor.pos, target.pos);
      if (distance > (target.down ? 6 : 9) || !supportSafe(r, actor, target)) continue;
      if (target.down) {
        if (
          (supportReviveDue.get(actor.id) ?? 0) > now ||
          !supportHas(actor, revive) ||
          reviveSlot(actor) === undefined
        )
          continue;
        if (!best || best.kind !== "revive" || distance < best.distance)
          best = { actor, target, kind: "revive", g: revive, reason: "friendly_down", distance };
        continue;
      }
      if (
        reviveOnly ||
        best?.kind === "revive" ||
        (supportSupplyDue.get(actor.id) ?? 0) > now ||
        !supportHas(actor, bag)
      )
        continue;
      if (Object.keys(target.needs).length === 0) target.needs = supportNeeds(target.p);
      const hurt = target.needs.hp !== undefined && target.needs.hp <= 0.7;
      const empty = target.needs.reserve === 0 && target.needs.mag === 0;
      if (!(hurt || empty)) continue;
      if (!best || distance < best.distance)
        best = {
          actor,
          target,
          kind: "supply",
          g: bag,
          reason: hurt ? (empty ? "injured_and_dry" : "injured") : "dry_primary",
          distance
        };
    }
  if (!best) supportStatus(now, "no_safe_verified_need_or_equipment");
  return best;
}
function supportTick(now: number) {
  if (!Number.isFinite(now) || now < supportDue || supportFaulted || readyAttackClosed || !preOpen) return;
  supportDue = now + 1;
  try {
    const o = supportOrder,
      g = o?.g;
    const threat = sprintActors(now);
    if (!threat.known) {
      supportStop(now, "proximity_unknown");
      supportStatus(now, "proximity_unknown");
      return;
    }
    if (o && g !== undefined) {
      const a = supportSubject(o.actor.p),
        b = supportSubject(o.target.p, o.kind === "revive");
      if (
        o.epoch !== initialEpoch ||
        !a ||
        !b ||
        a.life !== o.actor.life ||
        b.life !== o.target.life ||
        (o.kind === "revive" && (!b.down || a.side !== o.actor.side || b.side !== o.target.side)) ||
        !supportReady(a, false) ||
        !supportSafe(threat, a, b) ||
        !supportHas(a, g) ||
        supportDistance(a.pos, b.pos) > (o.kind === "revive" ? 7 : 11)
      ) {
        supportStop(now, "unsafe_or_changed");
        return;
      }
      if (o.kind === "supply" && !o.reported) {
        const n = supportNeeds(b.p),
          old = o.target.needs;
        if (
          (old.reserve === 0 && old.mag === 0 && n.reserve !== undefined && n.reserve > 0) ||
          (old.hp !== undefined && n.hp !== undefined && n.hp > old.hp + 0.04)
        ) {
          o.reported = true;
          supportTrace("benefit_observed_source_unknown", now, o);
        }
      }
      if (now >= o.until) {
        supportStop(now, "window_elapsed");
        return;
      }
      if (o.kind === "revive" || now < supportNext) return;
      const moreUrgent = supportChoose(now, threat, true);
      if (!moreUrgent) return;
      supportStop(now, "prioritize_safe_revive");
      if (!supportFaulted) supportStart(moreUrgent, now);
      return;
    }
    if (now < supportNext) return;
    const x = supportChoose(now, threat);
    if (x) supportStart(x, now);
  } catch {}
}
function supportStart(x: SupportChoice, now: number) {
  const o: SupportOrder = {
    ...x,
    epoch: initialEpoch,
    until: now + (x.kind === "revive" ? 6 : 4),
    reported: false
  };
  supportOrder = o;
  supportNext = now + 2;
  (x.kind === "revive" ? supportReviveDue : supportSupplyDue).set(
    x.actor.id,
    now + (x.kind === "revive" ? 10 : 25)
  );
  try {
    if (x.kind === "revive") {
      o.slot = reviveSlot(x.actor);
      o.until = now + 17;
      void nativeRevive(o).catch(() => {
        if (supportOrder === o) supportStop(now, "revive_error");
      });
      return;
    } else mod.AIStartUsingGadget(x.actor.p, x.g, mod.GetObjectPosition(x.actor.p));
    supportTrace("request_only", now, o);
  } catch {
    supportTrace("request_error", now, o);
    supportStop(now, "request_error");
  }
}
function supportConfirmedRevive(p: mod.Player, giver: mod.Player) {
  const o = supportOrder;
  if (o?.kind !== "revive") return;
  try {
    if (
      o.epoch !== initialEpoch ||
      !mod.Equals(o.target.p, p) ||
      !mod.Equals(o.actor.p, giver) ||
      playerScores.life(p) !== o.target.life ||
      playerScores.life(giver) !== o.actor.life
    )
      return;
    const now = mod.GetMatchTimeElapsed();
    supportTrace("native_revive_event", now, o);
    supportStop(now, "revived_event");
  } catch {}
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
  if (!artReply(eventPlayer, _point) && !slRayReply(eventPlayer, _point)) reviveRayDone(eventPlayer, false);
}
export function OnRayCastMissed(eventPlayer: mod.Player) {
  if (!artReply(eventPlayer) && !slRayReply(eventPlayer)) reviveRayDone(eventPlayer, true);
}
function rememberReviveKit(p: mod.Player) {
  try {
    if (!mod.IsPlayerValid(p)) return;
    const id = mod.GetObjId(p);
    reviveSlots.delete(id);
    const a = supportSubject(p);
    if (a && a.bot && supportReady(a, true) && supportHas(a, mod.Gadgets.Misc_Defibrillator))
      reviveSlots.set(id, { life: a.life, slot: mod.InventorySlots.GadgetOne });
  } catch {}
}
function reviveActiveKit(p: mod.Player, slot: mod.InventorySlots) {
  const n = mod.SoldierStateNumber;
  return (
    slot === mod.InventorySlots.GadgetOne &&
    mod.IsInventorySlotActive(p, slot) === true &&
    mod.GetSoldierState(p, n.CurrentWeaponAmmo) === 1 &&
    mod.GetSoldierState(p, n.CurrentWeaponMagazineAmmo) === 2 &&
    mod.GetInventoryAmmo(p, slot) === 1 &&
    mod.GetInventoryMagazineAmmo(p, slot) === 2
  );
}
const reviveSlots = new Map<number, { life: ScoreLife; slot: mod.InventorySlots }>();
function reviveSlot(a: SupportSubject) {
  const v = reviveSlots.get(a.id);
  return v?.life === a.life ? v.slot : undefined;
}
function revivePaused(p: mod.Player) {
  return supportOrder?.kind === "revive" && supportPaused(p);
}
function reviveClose(a: SupportSubject, b: SupportSubject) {
  const d = supportDistance(a.pos, b.pos);
  return d >= 0.95 && d <= 1.55 && Math.abs(a.pos[1] - b.pos[1]) <= 0.5;
}
function reviveFacing(a: SupportSubject, b: SupportSubject) {
  const v = mod.GetSoldierState(a.p, mod.SoldierStateVector.GetFacingDirection),
    x = b.pos[0] - a.pos[0],
    z = b.pos[2] - a.pos[2];
  const dx = mod.XComponentOf(v),
    dz = mod.ZComponentOf(v),
    scale = Math.hypot(x, z) * Math.hypot(dx, dz);
  return Number.isFinite(scale) && scale > 0.01 && (x * dx + z * dz) / scale >= 0.94;
}
function reviveStill(p: mod.Player) {
  const v = mod.GetSoldierState(p, mod.SoldierStateVector.GetLinearVelocity);
  return Math.hypot(mod.XComponentOf(v), mod.YComponentOf(v), mod.ZComponentOf(v)) <= 0.35;
}
function reviveRead(o: SupportOrder, close = false, armed = false, fresh = false) {
  if (
    supportOrder !== o ||
    o.epoch !== initialEpoch ||
    readyAttackClosed ||
    !preOpen ||
    supportFaulted ||
    mod.GetVariable(GameOngoingGlobalVar) !== true
  )
    return;
  const now = mod.GetMatchTimeElapsed(),
    a = supportSubject(o.actor.p),
    b = supportSubject(o.target.p);
  if (
    !Number.isFinite(now) ||
    now >= o.until ||
    !a ||
    !b ||
    !b.down ||
    a.life !== o.actor.life ||
    b.life !== o.target.life ||
    a.side !== o.actor.side ||
    b.side !== o.target.side ||
    a.bot !== true ||
    b.bot !== o.target.bot ||
    !supportReady(a, true) ||
    !supportHas(a, o.g) ||
    mod.GetSoldierState(a.p, mod.SoldierStateBool.IsReviving) !== false ||
    supportDistance(a.pos, b.pos) > 7 ||
    !supportSafe(sprintActors(now, fresh), a, b)
  )
    return;
  const slot = reviveSlot(a);
  if (
    slot === undefined ||
    slot !== o.slot ||
    (close && (!reviveClose(a, b) || !reviveStill(a.p))) ||
    (armed && !reviveActiveKit(a.p, slot))
  )
    return;
  return { a, b, slot, now };
}
type ReviveRay = { o: SupportOrder; clear?: boolean };
let reviveRay: ReviveRay | undefined;
function reviveRayDone(p: mod.Player, clear: boolean) {
  const r = reviveRay;
  if (!r || r.o !== supportOrder || r.clear !== undefined) return;
  try {
    if (playerScores.life(p) === r.o.actor.life && mod.Equals(p, r.o.actor.p)) r.clear = clear;
  } catch {}
}
function reviveAim(b: SupportSubject) {
  return mod.CreateVector(b.pos[0], b.pos[1] + 0.3, b.pos[2]);
}
async function reviveSight(o: SupportOrder) {
  const q = reviveRead(o, true, true, true);
  if (!q || !reviveFacing(q.a, q.b)) return;
  const p = q.a.p,
    eye = mod.GetSoldierState(p, mod.SoldierStateVector.EyePosition);
  if (![mod.XComponentOf(eye), mod.YComponentOf(eye), mod.ZComponentOf(eye)].every(Number.isFinite)) return;
  const filter = mod.CreateRaycastFilter();
  for (const f of [
    mod.RaycastFilters.Collision,
    mod.RaycastFilters.StaticModel,
    mod.RaycastFilters.Terrain,
    mod.RaycastFilters.Vehicle
  ])
    mod.SetRaycastFilter(filter, f, true);
  const ref: ReviveRay = { o };
  reviveRay = ref;
  mod.RayCast(p, eye, reviveAim(q.b), filter);
  for (let i = 0; i < 6 && ref.clear === undefined && supportOrder === o; i++) await mod.Wait(0.1);
  if (ref.clear !== true || reviveRay !== ref) return;
  reviveRay = undefined;
  return q;
}
async function nativeRevive(o: SupportOrder) {
  const p = o.actor.p;
  let fired = false;
  try {
    let q = reviveRead(o, false, false, true);
    if (!q) return;
    const slot = q.slot;
    sprintRetire(p, true);
    const defense = defenseOrders.get(q.a.id);
    if (defense?.life === q.a.life) defense.sent = false;
    if (!reviveClose(q.a, q.b)) {
      const [x, y, z] = q.b.pos,
        dx = q.a.pos[0] - x,
        dz = q.a.pos[2] - z,
        len = Math.hypot(dx, dz);
      if (len <= 0.25 || Math.abs(q.a.pos[1] - y) > 0.5) return;
      o.walk = true;
      mod.AISetMoveSpeed(p, mod.MoveSpeed.Walk);
      mod.AIValidatedMoveToBehavior(p, mod.CreateVector(x + (1.24 * dx) / len, y, z + (1.24 * dz) / len));
      for (let i = 0; i < 22; i++) {
        await mod.Wait(0.18);
        q = reviveRead(o);
        if (!q) return;
        if (reviveClose(q.a, q.b)) break;
      }
      if (!reviveClose(q.a, q.b)) return;
    }
    mod.AIIdleBehavior(p);
    let prev = q.a.pos,
      stable = 0;
    for (let i = 0; i < 10 && stable < 2; i++) {
      await mod.Wait(0.2);
      q = reviveRead(o);
      if (!q) return;
      stable = reviveStill(p) && supportDistance(prev, q.a.pos) <= 0.12 ? stable + 1 : 0;
      prev = q.a.pos;
    }
    if (stable < 2 || !reviveRead(o, true, false, true)) return;
    o.original = [mod.InventorySlots.PrimaryWeapon, mod.InventorySlots.SecondaryWeapon].find(
      (s) => mod.IsInventorySlotActive(p, s) === true
    );
    if (o.original === undefined && mod.IsInventorySlotActive(p, slot) !== true) return;
    if (o.original !== undefined) mod.ForceSwitchInventory(p, slot);
    let active = 0;
    for (let i = 0; i < 10 && active < 2; i++) {
      await mod.Wait(0.17);
      q = reviveRead(o, true);
      if (!q) return;
      active = mod.IsInventorySlotActive(p, slot) === true ? active + 1 : 0;
    }
    if (active < 2) return;
    mod.AISetFocusPoint(p, reviveAim(q.b), false);
    for (let i = 0; i < 9; i++) {
      await mod.Wait(0.17);
      q = reviveRead(o, true, true);
      if (!q) return;
      if (reviveFacing(q.a, q.b)) break;
    }
    const sight = await reviveSight(o);
    if (!sight) return;
    q = reviveRead(o, true, true, true);
    if (
      !q ||
      !reviveFacing(q.a, q.b) ||
      supportDistance(q.a.pos, sight.a.pos) > 0.12 ||
      supportDistance(q.b.pos, sight.b.pos) > 0.12
    )
      return;
    mod.SetAiInput(p, mod.AiInput.FireWeapon, 0.1);
    fired = true;
    o.until = q.now + 6;
    supportTrace("H_input", q.now, o);
  } finally {
    if (!fired && supportOrder === o) supportStop(mod.GetMatchTimeElapsed(), "H_guard");
  }
}
function reviveRelease(o: SupportOrder, why: string) {
  if (reviveRay?.o === o) reviveRay = undefined;
  const p = o.actor.p;
  if (o.original !== undefined && o.slot !== undefined)
    try {
      if (mod.IsInventorySlotActive(p, o.slot)) mod.ForceSwitchInventory(p, o.original);
    } catch {}
  if (o.walk)
    try {
      mod.AISetMoveSpeed(p, mod.MoveSpeed.InvestigateRun);
    } catch {}
  if (
    [
      "round_reset",
      "infantry_combat",
      "new_life",
      "entered_vehicle",
      "undeploy",
      "supporter_death",
      "left"
    ].includes(why)
  )
    return;
  void mod
    .Wait(0.5)
    .then(() => {
      if (
        o.epoch === initialEpoch &&
        preOpen &&
        !readyAttackClosed &&
        playerScores.life(p) === o.actor.life &&
        supportSubject(p) &&
        !defenseCombat(p) &&
        !supportPaused(p)
      )
        return AI_Scouting(p, { eventPlayer: p });
    })
    .catch(() => {});
}
type SprintRoster = { until: number; known: boolean; sides: SprintXYZ[][]; players: mod.Player[] };
type SprintNav = {
  player: mod.Player;
  life: ScoreLife;
  side: number;
  epoch: number;
  until: number;
  speed?: boolean;
  running: boolean;
  sample?: { t: number; pos: SprintXYZ; sprinting: boolean };
};
const sprintNav = new Map<number, SprintNav>();
let sprintRoster: SprintRoster | undefined,
  sprintDue = 0;
const sprintMoveEvidence = new Set<number>();
let sprintModeRows = 0;
function sprintReset() {
  sprintNav.clear();
  sprintRoster = undefined;
  sprintDue = 0;
  sprintMoveEvidence.clear();
  sprintModeRows = 0;
}
function sprintPosition(p: mod.Player): SprintXYZ | undefined {
  const v = mod.GetObjectPosition(p),
    xyz: SprintXYZ = [mod.XComponentOf(v), mod.YComponentOf(v), mod.ZComponentOf(v)];
  return xyz.every(Number.isFinite) ? xyz : undefined;
}
function sprintActors(now: number, fresh = false) {
  if (!fresh && sprintRoster && now < sprintRoster.until) return sprintRoster;
  const r: SprintRoster = { until: now + 0.75, known: true, sides: [[], [], []], players: [] };
  sprintRoster = r;
  try {
    const all = mod.GetAllPlayers(),
      n = mod.CountOf(all);
    if (!Number.isInteger(n) || n < 1 || n > 128) {
      r.known = false;
      return r;
    }
    for (const i of portalIndices(n))
      try {
        const p = portalValue<mod.Player>(all, i);
        if (!p || mod.IsPlayerValid(p) !== true) {
          r.known = false;
          continue;
        }
        r.players.push(p);
        if (mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) === false) continue;
        const alive = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive);
        if (alive === false) continue;
        if (alive !== true) {
          r.known = false;
          continue;
        }
        const down = mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown);
        if (down === true) continue;
        const inVehicle = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle);
        if (inVehicle === true) continue;
        if (down !== false || inVehicle !== false) {
          r.known = false;
          continue;
        }
        const side = initialTeam(p),
          pos = sprintPosition(p);
        if ((side !== 1 && side !== 2) || !pos) {
          r.known = false;
          continue;
        }
        r.sides[side].push(pos);
      } catch (e) {
        const ex = e as { name?: unknown; code?: unknown; message?: unknown } | null;
        if (
          e !== "PlayerNotDeployed" &&
          ex?.name !== "PlayerNotDeployed" &&
          ex?.code !== "PlayerNotDeployed" &&
          ex?.message !== "PlayerNotDeployed"
        )
          r.known = false;
      }
  } catch {
    r.known = false;
  }
  return r;
}
function sprintManaged(p: mod.Player) {
  try {
    return (
      mod.IsPlayerValid(p) === true &&
      mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) === true &&
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier) === true &&
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(p), NecromorphsTeamVar)) !== true
    );
  } catch {
    return false;
  }
}
function sprintSpeed(n: SprintNav, id: number, fast: boolean, reason: string, now: number, force = false) {
  if (!force && n.speed === fast) return;
  try {
    mod.AISetMoveSpeed(n.player, fast ? mod.MoveSpeed.Sprint : mod.MoveSpeed.InvestigateRun);
    n.speed = fast;
    if (!fast) n.sample = undefined;
    if (sprintModeRows < 16) {
      console.log(
        "[P3MOVE] " +
          JSON.stringify({
            t: now,
            id,
            side: n.side,
            stage: "speed_request",
            speed: fast ? "sprint" : "normal",
            reason
          })
      );
      ++sprintModeRows;
    }
  } catch {
    /* No reset of native pathing on a speed error. */
  }
}
function sprintRetire(p: mod.Player, restore = false) {
  if (!sprintNav.size) return;
  try {
    const id = mod.GetObjId(p),
      n = sprintNav.get(id);
    if (!n || mod.Equals(n.player, p) !== true) return;
    sprintNav.delete(id);
    if (restore && n.speed === true && playerScores.life(p) === n.life)
      sprintSpeed(n, id, false, "native_behavior_change", mod.GetMatchTimeElapsed());
  } catch {}
}
function sprintObserve(n: SprintNav, id: number, now: number, pos: SprintXYZ) {
  if (sprintMoveEvidence.has(id) || sprintMoveEvidence.size >= 12 || n.speed !== true) return;
  try {
    const old = n.sample,
      sprinting = mod.GetSoldierState(n.player, mod.SoldierStateBool.IsSprinting) === true;
    if (!old || now - old.t >= 0.65) n.sample = { t: now, pos, sprinting };
    if (!old || now - old.t < 0.65 || now - old.t > 2.5 || !old.sprinting || !sprinting) return;
    const dt = now - old.t,
      m = Math.hypot(pos[0] - old.pos[0], pos[2] - old.pos[2]);
    if (m / dt < 2 || m / dt > 12) return; // Exclude standing/teleports; require two genuine engine sprint-state samples.
    console.log(
      "[P3MOVE] " +
        JSON.stringify({
          t: now,
          id,
          side: n.side,
          stage: "observed_sprint_motion",
          from: old.t,
          seconds: Number(dt.toFixed(2)),
          horizontalMeters: Number(m.toFixed(2)),
          sprintingAtBothSamples: true
        })
    );
    sprintMoveEvidence.add(id);
  } catch {}
}
function sprintCheck(n: SprintNav, id: number, now: number, force = false) {
  try {
    const p = n.player;
    if (
      n.epoch !== initialEpoch ||
      now >= n.until ||
      playerScores.life(p) !== n.life ||
      n.life.death ||
      n.life.held ||
      n.life.spawnOOB ||
      !sprintManaged(p) ||
      initialTeam(p) !== n.side ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle) !== false ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown) !== false
    ) {
      sprintRetire(p, true);
      return;
    }
    if (
      !preOpen ||
      readyAttackClosed ||
      mod.GetVariable(GameOngoingGlobalVar) !== true ||
      defenseCombat(p) ||
      supportPaused(p) ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsFiring) !== false
    ) {
      sprintSpeed(n, id, false, "inactive_or_combat", now, force);
      return;
    }
    const snapshot = sprintActors(now),
      pos = sprintPosition(p);
    if (!snapshot.known || !pos) {
      sprintSpeed(n, id, false, "hostiles_unknown", now, force);
      return;
    }
    const radius = n.speed === true ? 35 : 45,
      limit = radius * radius;
    const near = snapshot.sides[3 - n.side].some(
      (q) => (q[0] - pos[0]) ** 2 + (q[1] - pos[1]) ** 2 + (q[2] - pos[2]) ** 2 <= limit
    );
    sprintSpeed(n, id, !near, near ? "hostile_infantry_near" : "no_hostile_infantry_near", now, force);
    if (!near && !force) sprintObserve(n, id, now, pos);
  } catch {
    sprintSpeed(n, id, false, "sdk_read_failure", now);
  }
}
function sprintMoveTo(p: mod.Player, destination: mod.Vector) {
  if (revivePaused(p)) return;
  mod.AIMoveToBehavior(p, destination);
  try {
    if (!sprintManaged(p)) return;
    const life = playerScores.life(p),
      side = initialTeam(p),
      id = mod.GetObjId(p),
      now = mod.GetMatchTimeElapsed();
    if (!life || (side !== 1 && side !== 2) || !Number.isInteger(id) || id < 0 || !Number.isFinite(now)) return;
    const old = sprintNav.get(id),
      same = old && old.life === life && old.epoch === initialEpoch;
    const n: SprintNav = {
      player: p,
      life,
      side,
      epoch: initialEpoch,
      until: now + 120,
      running: false,
      speed: same ? old.speed : undefined
    };
    sprintNav.set(id, n);
    sprintCheck(n, id, now, true);
  } catch {}
}
function sprintTick(now: number) {
  if (!sprintNav.size || !Number.isFinite(now) || now < sprintDue) return;
  sprintDue = now + 0.75;
  for (const [id, n] of sprintNav) sprintCheck(n, id, now);
}
function sprintStarted(eventPlayer: mod.Player) {
  if (!sprintNav.size) return;
  try {
    const id = mod.GetObjId(eventPlayer),
      n = sprintNav.get(id),
      now = mod.GetMatchTimeElapsed();
    if (!n || n.running || !Number.isFinite(now) || mod.Equals(n.player, eventPlayer) !== true) return;
    n.running = true; // Only reapply once when the engine actually begins the MoveTo action.
    sprintCheck(n, id, now, true);
  } catch {}
}
async function AI_Scouting(Player: any, eventInfo: any) {
  const epoch = initialEpoch,
    life = playerScores.life(Player);
  if (eventInfo?.captureCurrent && !eventInfo.captureCurrent()) return;
  if (revivePaused(Player)) return;
  if (!isRuntimeSoldierAvailable(Player)) return;
  if (!mod.GetSoldierState(Player, mod.SoldierStateBool.IsAlive)) return;
  if (mod.GetSoldierState(Player, mod.SoldierStateBool.IsInVehicle)) return;
  if (keepDefense(Player)) return;
  const scoutingEventInfo =
    eventInfo !== undefined && eventInfo !== null && typeof eventInfo === "object"
      ? { ...eventInfo, eventPlayer: Player }
      : { eventPlayer: Player };
  const enemyCapturePoints = modlib.FilteredArray(
    mod.GetAllCapturePoints(),
    (point: any) =>
      !skipPoint(Player, point) && mod.NotEqualTo(mod.GetTeam(Player), mod.GetCurrentOwnerTeam(point))
  );
  if (mod.CountOf(enemyCapturePoints) === 0) {
    const defensiveCandidates = modlib.FilteredArray(
      mod.GetAllCapturePoints(),
      (point: any) =>
        !skipPoint(Player, point) &&
        mod.And(
          mod.Equals(mod.GetTeam(Player), mod.GetCurrentOwnerTeam(point)),
          mod.LessThan(mod.DistanceBetween(mod.GetObjectPosition(Player), mod.GetObjectPosition(point)), 550)
        )
    );
    if (mod.CountOf(defensiveCandidates) > 0) {
      const target = mod.RandomValueInArray(defensiveCandidates);
      if (mod.IsValid(target)) {
        mod.SetVariable(mod.ObjectVariable(Player, AI_TargetPlayerVar), target);
        sprintRetire(Player, true);
        mod.AIDefendPositionBehavior(Player, mod.GetObjectPosition(target), 0, 30);
      }
    } else {
      await AI_MoveFail(scoutingEventInfo);
    }
  } else {
    const attackCandidates = modlib.FilteredArray(enemyCapturePoints, (point: any) =>
      mod.LessThan(mod.DistanceBetween(mod.GetObjectPosition(Player), mod.GetObjectPosition(point)), 550)
    );
    if (mod.CountOf(attackCandidates) > 0) {
      const target = mod.RandomValueInArray(attackCandidates);
      if (mod.IsValid(target)) {
        mod.SetVariable(mod.ObjectVariable(Player, AI_TargetPlayerVar), target);
        sprintMoveTo(Player, mod.GetObjectPosition(target));
      }
    } else {
      await AI_MoveFail(scoutingEventInfo);
    }
  }
  if (
    epoch !== initialEpoch ||
    !mod.IsPlayerValid(Player) ||
    life !== playerScores.life(Player) ||
    (eventInfo?.captureCurrent && !eventInfo.captureCurrent())
  )
    return;
  if (sprintManaged(Player)) return; // Keep the legacy speed branch for any other actor types.
  const enemyTeam = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(Player), OtherTeamTeamVar));
  if (enemyTeam !== undefined && enemyTeam !== null && mod.IsType(enemyTeam, mod.Types.Team)) {
    const closestEnemy = nearestLiving(mod.GetObjectPosition(Player), enemyTeam, Player);
    if (closestEnemy && closestEnemy.distance > 30) {
      mod.AISetMoveSpeed(Player, mod.MoveSpeed.Sprint);
    } else {
      if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(Player), NecromorphsTeamVar))) {
        mod.AISetMoveSpeed(Player, mod.MoveSpeed.Sprint);
      } else {
        mod.AISetMoveSpeed(Player, mod.MoveSpeed.InvestigateRun);
      }
    }
  }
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
async function FX_Reset(eventInfo: any) {
  const epoch = initialEpoch;
  for (let i = 0; fxOwner; i++) {
    if (i >= 5 || epoch !== initialEpoch) return;
    await mod.Wait(1);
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
      if (i % 5 === 0) await mod.Wait(0.066);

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
    if (mod.GetVariable(mod.ObjectVariable(defenders, TeamScoreTeamVar)) > 0) tickets.setScore(defenders, 0);
  } catch {
    // An unreadable soldier is not evidence of elimination. Re-evaluate next even tick.
    if (!assaultReadFault) roundFault("assault_deferred");
    assaultReadFault = true;
  }
}
let assaultReadFault = false;
function TeamUI(String: string, Team: any) {
  mod.AddUIText(
    mod.Concat(String, "left"),
    mod.GetVariable(ScorePositionLeftGlobalVar),
    mod.CreateVector(200, 70, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    false,
    0,
    mod.GetVariable(FriendlyBGColourGlobalVar),
    0.4,
    mod.UIBgFill.Solid,
    mod.Message("{}", mod.GetVariable(mod.ObjectVariable(Team, TeamScoreTeamVar))),
    64,
    mod.GetVariable(FriendlyTextColourGlobalVar),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI,
    Team
  );
  mod.AddUIText(
    mod.Concat(String, "right"),
    mod.GetVariable(ScorePositionRightGlobalVar),
    mod.CreateVector(200, 70, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    false,
    0,
    mod.GetVariable(EnemyBGColourGlobalVar),
    0.4,
    mod.UIBgFill.Solid,
    mod.Message(
      "{}",
      mod.GetVariable(
        mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team, OtherTeamTeamVar)), TeamScoreTeamVar)
      )
    ),
    64,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI,
    Team
  );
  mod.AddUIText(
    mod.Concat(String, "result"),
    mod.CreateVector(0, 200, 0),
    mod.CreateVector(10000, 0, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    true,
    0,
    mod.CreateVector(0.5, 0.5, 0.5),
    0.4,
    mod.UIBgFill.Solid,
    mod.Message(""),
    64,
    mod.CreateVector(1, 1, 1),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI,
    Team
  );
  if (
    mod.GreaterThan(
      mod.GetVariable(mod.ObjectVariable(Team, TeamScoreTeamVar)),
      mod.GetVariable(
        mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team, OtherTeamTeamVar)), TeamScoreTeamVar)
      )
    )
  ) {
    mod.SetUIWidgetBgColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(FriendlyBGColourGlobalVar)
    );
    mod.SetUITextColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(FriendlyTextColourGlobalVar)
    );
    mod.SetVariable(mod.ObjectVariable(Team, EndingTextTeamVar), "VICTORY");
  } else if (
    mod.GreaterThan(
      mod.GetVariable(
        mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team, OtherTeamTeamVar)), TeamScoreTeamVar)
      ),
      mod.GetVariable(mod.ObjectVariable(Team, TeamScoreTeamVar))
    )
  ) {
    mod.SetUIWidgetBgColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(EnemyBGColourGlobalVar)
    );
    mod.SetUITextColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(EnemyTextColourGlobalVar)
    );
    mod.SetVariable(mod.ObjectVariable(Team, EndingTextTeamVar), "DEFEAT");
  } else {
    mod.SetVariable(mod.ObjectVariable(Team, EndingTextTeamVar), "DRAW");
  }
}
async function Ending_UI() {
  const epoch = initialEpoch;
  mod.SetVariable(ScorePositionLeftGlobalVar, mod.CreateVector(-300, 385, 0));
  mod.SetVariable(ScorePositionRightGlobalVar, mod.CreateVector(300, 385, 0));
  mod.SetUIWidgetSize(mod.FindUIWidgetWithName("Timer"), mod.CreateVector(190, 60, 0));
  mod.SetUITextSize(mod.FindUIWidgetWithName("Timer"), 48);
  mod.SetUIWidgetPosition(mod.FindUIWidgetWithName("Timer"), mod.CreateVector(0, 390, 0));
  mod.SetUIWidgetBgColor(mod.FindUIWidgetWithName("container2"), mod.CreateVector(0, 0, 0));
  mod.SetUIWidgetBgAlpha(mod.FindUIWidgetWithName("container2"), 0.5);
  mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"), mod.UIBgFill.Solid);
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("container"), true);
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("Timer"), true);
  TeamUI("T1", mod.GetTeam(1));
  TeamUI("T2", mod.GetTeam(2));
  for (let iteratorVar = 0; iteratorVar < 80; iteratorVar += 5) {
    mod.SetUIWidgetSize(mod.FindUIWidgetWithName("T1result"), mod.CreateVector(10000, iteratorVar, 0));
    mod.SetUIWidgetSize(mod.FindUIWidgetWithName("T2result"), mod.CreateVector(10000, iteratorVar, 0));
    await mod.Wait(0.033);
    if (epoch !== initialEpoch || endingStage === "observed" || shouldHoldEndPresentation()) return;
  }
  TeamUIEnable("T1", mod.GetTeam(1));
  TeamUIEnable("T2", mod.GetTeam(2));
}
function TeamUIEnable(String: string, Team: any) {
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName(mod.Concat(String, "left")), true);
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName(mod.Concat(String, "right")), true);
  mod.SetUITextLabel(
    mod.FindUIWidgetWithName(mod.Concat(String, "result")),
    mod.Message(mod.GetVariable(mod.ObjectVariable(Team, EndingTextTeamVar)))
  );
}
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
      const score = tickets.score(mod.GetTeam(side));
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
  const observed = endingStage === "observed";
  if (endingStage === "effects" && opening.deferredStart) {
    if (observeRoundReset() !== undefined) {
      acceptEngineEnd(true);
      return commitRoundStart();
    }
    const ready = opening.dispatchReady;
    if (ready && !shouldHoldEndPresentation())
      return requestEngineEnd(ready.epoch, ready.winner);
    return;
  }
  if (!observed && endingStage !== "returned" && endingStage !== "exception") return;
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
      if (mod.GetVariable(EnableCustomAIGlobalVar) === true) {
        defenseTick(now);
        supportTick(now);
        sprintTick(now);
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
  resetBotExport();
  roundStep("classes", resetClassMix);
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
  roundFault((boundaryAlreadyFresh ? "ending_clock_recovered_" : "ending_event_") + initialEpoch +
    "_after_" + endingStage);
  endingStage = "observed";
  if (!roundFinishing) {
    // The old match cannot be settled against a newly reset engine scoreboard.
    if (!boundaryAlreadyFresh) {
      roundStep("settlement", () => tickets.settlePendingDeaths());
      tickets.retryScores();
    }
    closeRound(boundaryAlreadyFresh);
  }
  if (!boundaryAlreadyFresh && tickets.b20Active) {
    roundStep("diagnostic_end", () => tickets.b20Sample("E"));
    roundStep("send_end", () => mixSend(8));
  }
  roundStep("support_end", () => supportReset(boundaryAlreadyFresh));
  supportFaulted = true;
  // A pending start is evaluated by the next global poll, never by an end callback.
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
  OnPlayerEarnedKill_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerEarnedKillAssist(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerEarnedKillAssist(eventPlayer, eventOtherPlayer))) return;
  const eventInfo = { eventPlayer, eventOtherPlayer };
  let eventNum = 2;
  OnPlayerEarnedKillAssist_Kill_assist(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
  OnPlayerEarnedKillAssist_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnRevived(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
  const replay = () => OnRevived(eventPlayer, eventOtherPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  const obsoleteReviver = obsoleteRosterActor(eventOtherPlayer);
  tickets.noteRevive();
  if (!obsoleteReviver) supportConfirmedRevive(eventPlayer, eventOtherPlayer);
  const eventInfo = { eventPlayer, eventOtherPlayer };
  if (mod.IsPlayerValid(eventPlayer))
    mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  const revivedLife = playerScores.life(eventPlayer);
  if (revivedLife) {
    slRevived(eventPlayer, revivedLife);
    cancelCasualty(revivedLife);
    revivedLife.syncCheck = undefined;
    revivedLife.suspectDeath = undefined;
    revivedLife.liveRelease = undefined;
    revivedLife.death = undefined;
    revivedLife.pendingTicketRelease = undefined;
  }
  if (!obsoleteReviver) playerScores.awardRevive(eventInfo);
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
    !observed.held &&
    !observed.spawnOOB &&
    !tickets.requestedSettlementRelease(eventPlayer, mod.GetObjId(eventPlayer)) &&
    tickets.aliveState(eventPlayer) === true
  ) {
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
  areaHit(eventPlayer, eventOtherPlayer, undefined, eventDeathType, true);
  slDeath(eventPlayer);
  releaseDefense(eventPlayer);
  tickets.noteDeath(eventPlayer);
  if (supportPaused(eventPlayer)) supportRetire(eventPlayer, "supporter_death");
  sprintRetire(eventPlayer);
  rememberFirstLife(eventPlayer, false);
  const life = playerScores.life(eventPlayer);
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true)
    recordCasualty(eventPlayer, eventOtherPlayer, eventDeathType, life);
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
  areaHit(eventPlayer, eventOtherPlayer, eventDamageType);
  engineerAuditPlayerHit(eventPlayer, eventOtherPlayer, eventWeaponUnlock);
  let eventNum = 19;
  await OnPlayerDamaged_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerDeployed(eventPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerDeployed(eventPlayer))) return;
  if (mod.IsPlayerValid(eventPlayer)) {
    const id = mod.GetObjId(eventPlayer);
    if (!rememberRosterOwner(id, eventPlayer, () => OnPlayerDeployed(eventPlayer))) return;
    tickets.settlePendingDeaths(id, eventPlayer);
  }
  slDeploy(eventPlayer);
  openingHuman(eventPlayer);
  supportRetire(eventPlayer, "new_life");
  sprintRetire(eventPlayer);
  releaseDefense(eventPlayer);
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
  recordClassEvent(eventPlayer);
  firstTeamRead(eventPlayer);
  rememberFirstLife(eventPlayer, true);
  initialDeployment(eventPlayer);
  if (movedHud.size) void movedDeployment(eventPlayer);
  const eventInfo = { eventPlayer };
  mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventPlayer);
  void OnPlayerDeployed_Add_Equipment_Action(eventInfo).catch(() => roundFault("deploy_equipment"));
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true) rememberReviveKit(eventPlayer);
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
  squadScores.join(eventPlayer, id);
  try {
    openingJoins.set(id, { p: eventPlayer, t: teamTime() });
  } catch {}
  if (initialStarted && !joinAt.has(id)) {
    joinAt.set(id, teamTime());
    if (initialSlots.has(id)) seenAt.set(id, teamTime());
  }
  const preSlot = initialSlots.get(id) ?? lateSlots.get(id);
  if (!preSlot || !mod.Equals(preSlot.player, eventPlayer)) cancelInitial(eventPlayer);
  admitLate(eventPlayer);
  const eventInfo = { eventPlayer };
  if (mod.IsPlayerValid(eventPlayer)) ammoResupplyLastUsedByPlayerId.delete(mod.GetObjId(eventPlayer));
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}
export function OnPlayerUndeploy(eventPlayer: mod.Player) {
  const replay = () => OnPlayerUndeploy(eventPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  retireReviveOnUndeploy(eventPlayer);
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
  if (!life) tickets.b20Release(eventPlayer, id);
  if (
    life &&
    (!life.ticketAI || mod.GetVariable(mod.ObjectVariable(eventPlayer, CustomAIPlayerVar)) !== true) &&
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
function finishScoreUndeploy(
  eventPlayer: mod.Player,
  marker: ReturnType<typeof mod.ObjectVariable>,
  life: ScoreLife | undefined,
  releaseSide?: number
) {
  if (marker == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  supportRetire(eventPlayer, "undeploy");
  sprintRetire(eventPlayer);
  if (life?.ticketAI) engineerRelease(eventPlayer);
  releaseDefense(eventPlayer, id);
  mod.SetVariable(marker, false);
  slInterrupt(eventPlayer, "release");
  if (!life && lateSlots.has(id)) return;
  if (initialStarted && !preOpen && !playerScores.hasLife(id) && !manualSlots.has(id) && !lateSlots.has(id))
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
  if (owner && !pendingRosterLeaves.has(eventNumber))
    pendingRosterLeaves.set(eventNumber, { owner, misses: 0 });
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
function obsoleteRosterActor(player: mod.Player) {
  if (player == null || !rosterOwners.size) return false;
  try {
    const owner = rosterOwners.get(mod.GetObjId(player));
    // A known but distinct old handle must not update the current occupant's
    // ID-backed SDK variables. An untracked or unreadable handle is not proof.
    return owner !== undefined && sameRosterPlayer(owner.player, player) === false;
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
  for (const event of queued?.events ?? [])
    if (sameRosterPlayer(event.player, player) === true) roundStep("roster_owner_replay", event.run);
}
function rememberRosterOwner(id: number, player: mod.Player, run: () => void) {
  if (!Number.isInteger(id) || id < 0) return false;
  const old = rosterOwners.get(id);
  if (old === undefined && !pendingRosterChanges.has(id)) {
    rosterOwners.set(id, { player });
    return true;
  }
  if (old && sameRosterPlayer(old.player, player) === true) return true;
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
  tickets.settlePendingDeaths(eventNumber, undefined, true, true);
  dropOobUi(eventNumber);
  const late = lateSlots.get(eventNumber);
  if (late) lateFinish(late, "left");
  lateUnlocks.delete(eventNumber);
  squadScores.leave(eventNumber);
  tickets.b20Leave(eventNumber);
  supportPlayerGone(eventNumber);
  forgetDefense(eventNumber);
  mixSeen.delete(eventNumber);
  mixLast.delete(eventNumber);
  dropClassMember(eventNumber);
  playerScores.endLife(eventNumber);
  seenAt.delete(eventNumber);
  joinAt.delete(eventNumber);
  deploymentAudit.delete(eventNumber);
  if (collectingRoster) leftOpening.add(eventNumber);
  teamCancel(eventNumber, "left");
  initialSlots.delete(eventNumber);
  manualSlots.delete(eventNumber);
  movedHud.delete(eventNumber);
  lateSlots.delete(eventNumber);
  enrolledIds.delete(eventNumber);
  earlyLife.delete(eventNumber);
  ammoResupplyLastUsedByPlayerId.delete(eventNumber);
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
  OnPlayerEnterCapturePoint_AI_Find_New_Objective(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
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
  if ([998, 999].includes(mod.GetObjId(eventInteractPoint))) {
    rememberFirstLife(eventPlayer, false);
    if (initialSlots.size || lateSlots.size) interruptInitial(eventPlayer);
  }
  if (mod.GetVariable(GameOngoingGlobalVar) && mod.GetObjId(eventInteractPoint) === AMMO_RESUPPLY_INTERACT_ID) {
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
    if (mod.GetVariable(EnableTeamSwitchingGlobalVar)) await manualTeamSwitch(eventInfo.eventPlayer);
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
}
export function OnVehicleSpawned(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "spawned");
}
export async function OnPlayerExitVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  const eventInfo = { eventPlayer, eventVehicle };
  let eventNum = 20;
  await OnPlayerExitVehicle_AI_Exit_Vehicle(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export async function OnPlayerEnterVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  slInterrupt(eventPlayer, "vehicle");
  supportRetire(eventPlayer, "entered_vehicle");
  sprintRetire(eventPlayer);
  releaseDefense(eventPlayer);
  const eventInfo = { eventPlayer, eventVehicle };
  let eventNum = 21;
  await OnPlayerEnterVehicle_AI_Enter_Vehicle(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnSpawnerSpawned(eventPlayer: mod.Player, eventSpawner: mod.Spawner) {
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true || readyAttackClosed || !mod.IsPlayerValid(eventPlayer))
    return;
  cancelInitial(eventPlayer);
  const eventInfo = { eventPlayer, eventSpawner };
  if (eventSpawner != null) recordClassEvent(eventPlayer, eventSpawner);
  clearFinishedReadyAttackLoop(eventPlayer);
  OnSpawnerSpawned_AI_Scout_Action(eventInfo);
  OnSpawnerSpawned_AI_Ready_For_Attack(modlib.getPlayerCondition(eventPlayer, 18), eventInfo);
}
export function OnAIMoveToRunning(eventPlayer: mod.Player) {
  sprintStarted(eventPlayer);
}
export async function OnAIMoveToFailed(eventPlayer: mod.Player) {
  if (revivePaused(eventPlayer)) return;
  sprintRetire(eventPlayer, true);
  const eventInfo = { eventPlayer };
  let eventNum = 22;
  await OnAIMoveToFailed_AI_Retry_Move(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export async function OnAIMoveToSucceeded(eventPlayer: mod.Player) {
  if (revivePaused(eventPlayer)) return;
  sprintRetire(eventPlayer, true);
  const eventInfo = { eventPlayer };
  let eventNum = 23;
  await OnAIMoveToSucceeded_AI_Reach_Target(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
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
  mixExported = false;
  mixLastTick = -1;
  mixStage = 0;
  mixSentTick = -1;
}
function mixSend(stage: number) {
  if (readyAttackClosed || !pressure.active || stage <= mixStage || mixExportAttempts >= (stage === 8 ? 8 : 7))
    return;
  mixStage = stage;
  if (stage !== 8 && mixSentTick >= 0 && mixSentTick === mixLastTick) return;
  mixSentTick = mixLastTick;
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true) defLogTotals(stage);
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
function mixFinish() {
  if (mixExported || readyAttackClosed || !pressure.active) return;
  mixExported = true;
  tickets.b20Sample("E");
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true) {
    mixSend(8);
    return;
  }
  const epoch = initialEpoch;
  try {
    const t = mod.GetMatchTimeElapsed();
    defLogEnd(t);
    const reused = mixLastTick >= 0 && Math.round(t * 10) === mixLastTick;
    if (!reused) mixPoll(t, true);
    else engineerGearSnapshot(t, true);
    console.log(
      "[P3CLASS-END] " +
        JSON.stringify({
          t,
          final: true,
          reused,
          sampleTick: mixLastTick,
          attempt: mixExportAttempts < 8 ? mixExportAttempts + 1 : null
        })
    );
  } catch {}
  if (initialEpoch === epoch) mixSend(8);
}
function mixPoll(now: number, final = false) {
  if (!Number.isFinite(now) || (!final && now < mixDue) || readyAttackClosed || !pressure.active) return;
  mixDue = (Math.floor(now / 30) + 1) * 30;
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true) {
    mixLastTick = Math.round(now * 10);
    return;
  }
  const row = () => ({
    h: 0,
    a: 0,
    u: 0,
    c: [0, 0, 0, 0],
    pct: [] as number[],
    unc: 0,
    live: 0,
    same: 0,
    mv: 0
  });
  const r = [row(), row(), row()],
    seen = new Set<number>(),
    next = new Map<number, { life: ScoreLife; x: number; y: number; z: number }>();
  const observedLive = new Set<number>();
  let err = 0,
    raw = -1;
  try {
    const all = mod.GetAllPlayers();
    raw = mod.CountOf(all);
    for (const i of portalIndices(raw))
      try {
        const p = portalValue<mod.Player>(all, i);
        if (!mod.IsPlayerValid(p)) continue;
        const id = mod.GetObjId(p);
        if (!Number.isInteger(id) || id < 0) {
          err++;
          continue;
        }
        if (seen.has(id)) continue;
        const side = initialTeam(p),
          v = r[side === 1 || side === 2 ? side - 1 : 2],
          m = mixSeen.get(id);
        const matched = m && mod.Equals(m.p, p) ? m : undefined;
        const ai = rosterAI(p, id);
        seen.add(id);
        if (ai !== true) {
          if (ai === false) v.h++;
          else v.u++;
          continue;
        }
        v.a++;
        if (matched && matched.slot >= 0) v.c[matched.slot]++;
        else v.unc++;
        const life = playerScores.life(p);
        if (
          !life ||
          life.held ||
          life.death ||
          life.spawnOOB ||
          mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true
        )
          continue;
        if (mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true) continue;
        v.live++;
        observedLive.add(id);
        const pos = mod.GetObjectPosition(p),
          x = mod.XComponentOf(pos),
          y = mod.YComponentOf(pos),
          z = mod.ZComponentOf(pos);
        if (![x, y, z].every(Number.isFinite)) {
          err++;
          continue;
        }
        const old = mixLast.get(id);
        if (old && old.life === life) {
          v.same++;
          if ((old.x - x) ** 2 + (old.y - y) ** 2 + (old.z - z) ** 2 > 1) v.mv++;
        }
        next.set(id, { life, x, y, z });
      } catch {
        err++;
      }
  } catch {
    err++;
  }
  mixLast = next;
  let def: ReturnType<typeof defenseSnapshot> | undefined;
  if (hasDefenseSnapshot())
    try {
      def = defenseSnapshot(now, observedLive);
    } catch {
      err++;
    }
  for (const v of r) {
    const n = v.a - v.unc;
    if (n) v.pct = v.c.map((k) => Math.round((k * 1000) / n) / 10);
  }
  const target = rosterGoal(r[0].h + r[1].h + r[2].h);
  engineerGearSnapshot(Math.round(now * 10) / 10, final);
  try {
    console.log(
      "[P3CLASS] " +
        JSON.stringify({
          t: Math.round(now * 10) / 10,
          raw,
          n: seen.size,
          target,
          delta: seen.size - target,
          r,
          err,
          final,
          def
        })
    );
    mixLastTick = Math.round(now * 10);
  } catch {}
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
    { player: mod.Player; widget: mod.UIWidget; points: number; choice: number; seconds: number }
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
      const remaining = req && req.epoch === initialEpoch ? Math.ceil(req.due - slNow()) : 0;
      const seconds = req?.art?.index
        ? req.art.index
        : remaining > 0
          ? Math.min(req?.sm ? SM_DELAY : 20, remaining)
          : 0;
      const choice =
        req && seconds
          ? req.art?.index
            ? slOptions.length + 1
            : req.sm?.burstAt !== undefined
              ? slOptions.length
              : req.choice
          : -1;
      const size = () => mod.CreateVector(seconds ? 411 : 214, 32, 0);
      const text = () =>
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
        if (view.points !== points || view.choice !== choice || view.seconds !== seconds) {
          if (!!view.seconds !== !!seconds) mod.SetUIWidgetSize(view.widget, size());
          h.ui = "update";
          mod.SetUITextLabel(view.widget, text());
          view.points = points;
          view.choice = choice;
          view.seconds = seconds;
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
        view = { player, widget, points, choice, seconds };
        this.views.set(id, view);
        this.squadPendingUI.delete(id);
        ++this.sqDraw[0];
        h.ui = "style";
        try {
          mod.SetUIWidgetVisible(widget, true);
          mod.SetUIWidgetDepth(widget, mod.UIDepth.AboveGameUI);
          mod.SetUITextSize(widget, 19);
          mod.SetUITextColor(widget, mod.CreateVector(1, 1, 1));
          mod.SetUITextAlpha(widget, 1);
          mod.SetUITextAnchor(widget, mod.UIAnchor.Center);
          mod.SetUIWidgetBgFill(widget, mod.UIBgFill.Solid);
          mod.SetUIWidgetBgColor(widget, BLACK());
          mod.SetUIWidgetBgAlpha(widget, 0.72);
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
    const cost = slPrices[c],
      balance = this.balance(q);
    return (
      Number.isSafeInteger(cost) &&
      (cost > 0 || (REQUEST12_FREE && cost === 0)) &&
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

// Request-only support trial. 18EUB input/ray pattern. Smoke and artillery trial. Recon remains simulated.
const SUPPORT_COST_PT = {
  smoke: 1500, // 煙幕
  recon: 2500, // 偵察
  artillery: 5000 // 砲撃
} as const;
const slOptions = ["sr_art", "sr_smoke", "sr_spot"];
const slNames = ["artillery", "combined", "recon"];
const slReadyStrings = slOptions.map((k) => k + "_ready"),
  slTimeStrings = [...slOptions.map((k) => k + "_time"), "sr_dense_time", "sr_impact_time"];
const slCancelId = slOptions.length,
  slMenuOrder = [1, 0, 2, slCancelId];
const SM_DELAY = 3,
  SM_GAP = 1;
function slSmoke(c: number) {
  return c === 1;
}
const REQUEST12_FREE = true;
const slPrices = slOptions.map((_, c) =>
  REQUEST12_FREE
    ? 0
    : c === 0
      ? SUPPORT_COST_PT.artillery
      : c === 2
        ? SUPPORT_COST_PT.recon
        : SUPPORT_COST_PT.smoke
);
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
  return t + (req.sm || req.art ? 0.001 : 0) >= req.due; // tolerate game clock float rounding at both stages
}
function slVacant(occupied: Set<string>) {
  for (const q of slBusy.keys()) if (!occupied.has(q)) slBusy.delete(q);
  for (const [id, o] of slOps) if (!occupied.has(o.q)) slEndOp(id, "empty");
}
function slLeave(id: number) {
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
  if (slDraining.size) for (const id of slDraining.keys()) slBlocked(id, t);
  if (t < slNext) {
    let due = false;
    for (const r of slAccepted)
      if ((r.sm || r.art) && smStageDue(r, t)) {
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
        if (req.epoch === initialEpoch) {
          if (req.sm) smDispatch(req, t);
          else if (!req.art)
            slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: false });
        }
        if (slBusy.get(req.q) === req) {
          slBusy.delete(req.q);
          slRefreshScore(req.q);
        }
      }
    for (const req of slAccepted) if (req.art && req.epoch === initialEpoch) artProbe(req, t);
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
  o.quote = undefined;
  slClose(o);
  slHide(o);
  o.pick = -1;
}
function slFundsLabel(balance: number) {
  return mod.Message(mod.stringkeys.sr_trial, balance);
}
function slPriceLabel(c: number, balance: number) {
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
      slVec(520, 300),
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
      color: mod.Vector
    ) => {
      mod.AddUIText(
        name + suffix,
        slVec(0, y),
        slVec(494, height),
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
      const b = name + "_" + i,
        y = 86 + 52 * row;
      mod.AddUIButton(
        b,
        slVec(0, y),
        slVec(480, 44),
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
      mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b), mod.UIButtonEvent.ButtonUp, true);
      label(
        "_text" + i,
        i === slCancelId ? mod.Message(mod.stringkeys.sr_cancel) : slPriceLabel(i, balance),
        y,
        44,
        19,
        i === slCancelId ? accent : light
      );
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
  for (const [id, key] of squadScores.members)
    try {
      if (key !== q || squadScores.squadDeparted.has(id)) continue;
      const p = squadScores.squadOwners.get(id);
      if (!p || !mod.IsPlayerValid(p) || squadScores.sqWho(p, id) !== 0) continue;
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
    !squadScores.canPay(q, c)
  ) {
    slLog("failed", { q, n, c, cost, balance: squadScores.balance(q), stage: "accept" });
    return false;
  }
  const delay = slSmoke(c) ? SM_DELAY : c === 0 ? ART.delay : 20;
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
  if (c === 0) req.art = artBegin(xyz, t);
  if (slSmoke(c)) req.sm = smBegin(o, wallet, xyz, t);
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
  smAccepted(req, ray);
  if (req.art) artAlertStart(req);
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
    if (!o || o.aim) return;
    o.aim = true;
    if (o.menu) {
      slCancel(o);
      slLog("cancel", { q: o.q });
      return;
    }
    if (slBlocked(o.id, slNow())) {
      slNotice(p, "sr_expired");
      return;
    }
    if (slUnlock.has(o.id) || slBusy.has(o.q) || slReserved.has(o.q)) return;
    slCancel(o);
    slMenu(o);
  } catch {
    if (o) slCancel(o);
  }
}
function slStop(p: mod.Player, aim: boolean) {
  try {
    const o = slOps.get(mod.GetObjId(p));
    if (!o || !slSame(p, o.p)) return;
    if (aim) o.aim = false;
    else o.fire = false;
  } catch {}
}
function slButton(p: mod.Player, b: mod.UIWidget, e: mod.UIButtonEvent) {
  let o: SLState | undefined;
  try {
    if (!mod.Equals(e, mod.UIButtonEvent.ButtonUp)) return;
    o = slInput(p);
    if (!o?.menu) return;
    const name = mod.GetUIWidgetName(b);
    let choice = -1;
    for (const i of slMenuOrder) if (name === o.menu + "_" + i) choice = i;
    if (choice < 0) return;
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
    o.quote = squadScores.wallet(o.q, REQUEST12_FREE && slPrices[choice] === 0);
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
    if (o.menu || o.pick < 0) return;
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
const ART_TRIAL = true;
const ART = {
  delay: ART_TRIAL ? 3 : 10,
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
          t + 7 > req.due + (7 - req.art!.index) * ART.spacing)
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
  if (areaCairo()) scheduleArtilleryLog(t);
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
function areaReset() {
  areaW.clear();
  resetArtilleryLog();
}
function areaCairo() {
  try {
    return mod.IsCurrentMap(mod.Maps.Abbasid) === true;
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
function areaPlayer(p: mod.Player, at: number[]): AP15 | undefined {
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
    try {
      if (mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle))
        v = areaId(mod.GetVehicleFromPlayer(p)) ?? -1;
    } catch {
      v = -1;
    }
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
function areaVehicle(v: mod.Vehicle, at: number[]): AV15 | undefined {
  try {
    const id = areaId(v);
    if (id === null) return;
    const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
    if (!pos.every(Number.isFinite)) return;
    let side = 0;
    const crew: number[] = [];
    try {
      const tm = mod.GetVehicleTeam(v);
      side = mod.Equals(tm, mod.GetTeam(1)) ? 1 : mod.Equals(tm, mod.GetTeam(2)) ? 2 : 0;
    } catch {}
    try {
      const riders = mod.GetAllPlayersInVehicle(v);
      for (const i of portalIndices(mod.CountOf(riders))) {
        const rid = areaId(mod.ValueInArray(riders, i));
        if (rid !== null) crew.push(rid);
      }
    } catch {}
    return { id, v, gone: false, row: [id, side, ...pos.map(smRound), smDistance(at, pos), crew] };
  } catch {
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
  try {
    for (const p of squadScores.squadOwners.values()) {
      const a = areaPlayer(p, at);
      if (a) w.players.push(a);
    }
    w.players.sort((a, b) => a.row[8] - b.row[8] || a.row[2] - b.row[2]);
  } catch {}
  let vehRead = true;
  try {
    const all = mod.GetAllVehicles();
    for (const i of portalIndices(mod.CountOf(all))) {
      const a = areaVehicle(mod.ValueInArray(all, i), at);
      if (a && a.row[5] <= AREA15.watch) w.vehicles.push(a);
    }
    w.vehicles.sort((a, b) => a.row[5] - b.row[5]);
  } catch {
    vehRead = false;
  }
  const total = [w.players.length, w.vehicles.length];
  w.players = w.players.slice(0, AREA15.maxP);
  w.vehicles = w.vehicles.slice(0, AREA15.maxV);
  slLog("art_area", {
    n: w.n,
    shell: w.shell,
    at: at.map(smRound),
    side: req.side,
    radius: AREA15.radius,
    impulse: AREA15.impulse,
    damage: AREA15.damage,
    players: w.players.map((x) => x.row),
    vehicles: w.vehicles.map((x) => x.row),
    total,
    vehRead
  });
  const from = [at[0], at[1] + 0.06, at[2]];
  let probes = 0;
  for (const a of w.players)
    try {
      if (!a.eye || probes >= 4) continue;
      if (
        artRay(req, t, from, a.eye, (result, point) =>
          slLog("art_cover", {
            n: w.n,
            shell: w.shell,
            id: a.id,
            result,
            pos: point ? slXYZ(point).map(smRound) : null
          })
        )
      )
        probes++;
    } catch {}
  return w;
}
function areaAfter(w: Watch15, t: number, phase: string) {
  const players = w.players.map(({ p, id, life }) => {
    try {
      if (life !== playerScores.life(p) || squadScores.squadDeparted.has(id)) return [id, null];
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      const v = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle)
        ? (areaId(mod.GetVehicleFromPlayer(p)) ?? -1)
        : null;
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
    a.gone ? [a.id, null] : (areaVehicle(a.v, w.at)?.row ?? [a.id, null])
  );
  if (players.length + vehicles.length)
    slLog("art_after", { n: w.n, shell: w.shell, dt: smRound(t - w.t), phase, players, vehicles });
}

function areaCall(req: SLRequest, at: number[], t: number) {
  if (!areaCairo()) return { area: "wrong_map" };
  let w: Watch15 | undefined;
  try {
    w = areaWatch(req, at, t);
  } catch {
    slLog("art_sample_error", { n: req.serial });
  }
  let area = "error";
  try {
    if (w) w.sync = true;
    mod.ApplyAreaImpulseAndDamage(slVec(at[0], at[1], at[2]), AREA15.radius, AREA15.impulse, AREA15.damage);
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
