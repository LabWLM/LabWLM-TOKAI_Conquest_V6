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
