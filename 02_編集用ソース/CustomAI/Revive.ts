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
