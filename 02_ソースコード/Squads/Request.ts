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
