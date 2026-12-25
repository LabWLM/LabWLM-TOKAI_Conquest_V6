const ART_VISUAL = { lift: 0.25, scale: 2, speed: 0.65 } as const;
function artFx(req: SLRequest, at: number[], t: number) {
  const visual = [at[0], at[1] + ART_VISUAL.lift, at[2]];
  const h: SMHandle = { index: req.art!.index, at, raw: undefined, enabled: false };
  const group: SMGroup = {
    variant: "artillery",
    choice: 0,
    serial: req.serial,
    items: [h],
    until: t + ART.ttl,
    attempts: 0
  };
  let step = "spawn";
  try {
    const raw = mod.SpawnObject(
      mod.RuntimeSpawn_Common.FX_ArtilleryStrike_Explosion_GS,
      slVec(visual[0], visual[1], visual[2]),
      slVec(0, 0)
    );
    if (raw == null || raw === false) throw Error(step);
    if (typeof raw !== "number") h.raw = raw;
    step = "id";
    const id = typeof raw === "number" ? raw : mod.GetObjId(raw);
    if (!Number.isInteger(id) || id < 0) throw Error(step);
    h.id = id;
    for (const g of smGroups)
      if (g.items.some((i) => i.id === id)) {
        h.skip = true;
        step = "duplicate";
        throw Error(step);
      }
    step = "lookup";
    const fx = mod.GetVFX(id);
    if (fx == null || mod.GetObjId(fx) !== id || mod.IsValid(fx) === false) throw Error(step);
    h.fx = fx;
    if (h.raw == null) h.raw = fx;
    let scale = false,
      speed = false;
    try {
      mod.SetVFXScale(fx, ART_VISUAL.scale);
      scale = true;
    } catch {}
    try {
      mod.SetVFXSpeed(fx, ART_VISUAL.speed);
      speed = true;
    } catch {}
    step = "enable";
    h.enabled = true;
    mod.EnableVFX(fx, true);
    smGroups.add(group);
    req.art!.fx++;
    let measured: number[] | undefined;
    try {
      measured = smReadPos(fx);
    } catch {}
    return {
      id,
      ok: true,
      model: "GS",
      v: visual.map(smRound),
      measured: measured ?? null,
      scale: scale ? ART_VISUAL.scale : null,
      speed: speed ? ART_VISUAL.speed : null
    };
  } catch {
    if (h.raw != null && !h.skip) {
      smGroups.add(group);
      smClean(group, t, "abort");
    }
    return { id: h.id, ok: false, error: step };
  }
}
function artStep(req: SLRequest, t: number) {
  const a = req.art!;
  if (a.index < a.spots.length) {
    const spot = a.spots[a.index],
      at = spot.at;
    const fx = at ? artFx(req, at, t) : undefined;
    const checks = at && fx?.ok ? areaCall(req, at, t) : undefined;
    slLog("art_impact", {
      n: req.serial,
      shell: a.index + 1,
      elapsed: smRound(t - a.accepted),
      axis: spot.axis.map(smRound),
      at: at?.map(smRound),
      surface: spot.status,
      fx,
      ...checks
    });
    if (!at) spot.status = "skipped";
    a.index++;
    if (a.index < a.spots.length) {
      req.due = Math.max(t, slNow()) + ART.spacing;
      return false;
    }
  }
  if (areaAllowed(req)) scheduleArtilleryLog(t);
  slLog("complete", {
    q: req.q,
    n: req.serial,
    c: req.choice,
    cost: req.cost,
    effect: "artillery",
    shells: a.index,
    fx: a.fx,
    damageCalls: a.calls,
    pending: a.pending,
    verified: false
  });
  return true;
}
