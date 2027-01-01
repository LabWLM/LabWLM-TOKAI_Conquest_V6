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
