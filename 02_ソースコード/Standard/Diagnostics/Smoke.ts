type SmokeTrace = { req: SLRequest; began: number; next: number };
let smokeSamples = 0;
function smRound(x: number) {
  return Math.round(x * 100) / 100;
}
function smDistance(a: number[], b: number[]) {
  return smRound(Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2));
}
function smReadPos(o: mod.Player | mod.VFX) {
  const v = slXYZ(mod.GetObjectPosition(o));
  return v.every(Number.isFinite) ? v.map(smRound) : undefined;
}
function smActor(p: mod.Player, id: number, life: ScoreLife, center?: number[]) {
  try {
    const owner = squadScores.squadOwners.get(id);
    if (!owner || squadScores.squadDeparted.has(id)) return { state: "left" };
    if (!slSame(p, owner) || !mod.IsPlayerValid(p) || playerScores.life(p) !== life)
      return { state: "changed" };
    if (life.death || life.held || mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true)
      return { state: "inactive" };
    const pos = smReadPos(p);
    return pos ? { state: "same", pos, d: center ? smDistance(pos, center) : undefined } : { state: "invalid" };
  } catch {
    return { state: "error" };
  }
}
function smTrack(group: SMGroup, t: number) {
  const trace = group.trace;
  if (!trace) return;
  const dt = t - trace.began;
  if (dt < [0, 3, 12][trace.next]) return;
  const req = trace.req,
    a = req.sm!;
  const sample = trace.next++;
  if (trace.next >= 3) group.trace = undefined;
  try {
    const actor = a.left ? { state: "left", pos: undefined } : smActor(a.p, a.id, a.life, req.point);
    const measured = group.items.map((h, i) => {
      try {
        if (!h.fx || mod.IsValid(h.fx) === false) return "invalid";
        if (mod.GetObjId(h.fx) !== h.id) return "changed";
        const pos = smReadPos(h.fx);
        if (!pos) return "bad";
        return [...pos, smDistance(pos, h.at), actor.pos ? smDistance(pos, actor.pos) : null];
      } catch {
        return "error";
      }
    });
    slLog("smoke_read", {
      n: req.serial,
      c: req.choice,
      variant: group.variant,
      indices: group.items.map((h) => h.index),
      sample,
      dt: smRound(dt),
      actor,
      measured
    });
  } catch {}
}
function smBefore(ray: SLRay, eye: mod.Vector) {
  try {
    const o = ray.op;
    if (slSmoke(ray.choice) && smokeSamples < 8)
      ray.source = {
        eye: slXYZ(eye).map(smRound),
        aim: slXYZ(ray.aim).map((v) => Math.round(v * 10000) / 10000),
        actor: smActor(o.p, o.id, o.life)
      };
  } catch {}
}
function smAccepted(req: SLRequest, ray: SLRay) {
  try {
    const a = req.sm;
    if (!a || smokeSamples >= 8) return;
    smokeSamples++;
    a.traced = true;
    const fire = ray.source;
    slLog("smoke_source", {
      n: req.serial,
      c: req.choice,
      id: a.id,
      fire,
      fireD: fire?.actor.pos ? smDistance(fire.actor.pos, req.point) : null,
      accepted: smActor(a.p, a.id, a.life, req.point)
    });
  } catch {}
}
