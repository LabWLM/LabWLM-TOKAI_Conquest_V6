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
  if (!areaAllowed(req)) return { area: "prohibited_or_unavailable" };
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

