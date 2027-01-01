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

