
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

