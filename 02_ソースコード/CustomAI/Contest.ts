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
