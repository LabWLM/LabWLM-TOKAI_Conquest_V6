function slVacant(occupied: Set<string>) {
  for (const q of slBusy.keys()) if (!occupied.has(q)) slBusy.delete(q);
  for (const [id, o] of slOps) if (!occupied.has(o.q)) slEndOp(id, "empty");
}
function slLeave(id: number) {
  g81Done.delete(id);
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
  dropReset();
  g81Done.clear();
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
  dropFly(t);
  if (slDraining.size) for (const id of slDraining.keys()) slBlocked(id, t);
  if (t < slNext) {
    let due = false;
    for (const r of slAccepted)
      if ((r.sm || r.art || r.drop) && smStageDue(r, t)) {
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
    for (const [id, done] of g81Done) {
      const current = done.req.epoch === initialEpoch && rosterOwners.get(id) === done.req.giver81?.owner;
      const expired = t < done.at || t >= done.at + 3;
      if (!current || expired) g81Done.delete(id);
      if (current && (expired || t >= done.nextDraw)) {
        done.nextDraw = t + 0.2;
        slRefreshMember(id, done.req.q);
      }
    }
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
        if (req.epoch !== initialEpoch) dropClean(req);
        if (req.epoch === initialEpoch) {
          if (req.sm) smDispatch(req, t);
          else if (req.drop) dropArrive(req, t);
          else if (!req.art)
            slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: false });
        }
        if (slBusy.get(req.q) === req) {
          g81NoteComplete(req, t);
          slBusy.delete(req.q);
          slRefreshScore(req.q);
        }
      }
    for (const req of slAccepted) if (req.art && req.epoch === initialEpoch) artProbe(req, t);
    for (const req of slAccepted) if (req.drop && req.epoch === initialEpoch) dropProbe(req, t);
    dropTick(t);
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
