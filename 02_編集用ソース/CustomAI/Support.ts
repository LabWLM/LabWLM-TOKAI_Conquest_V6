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
