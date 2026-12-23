const ART_TRIAL = true;
const ART = {
  delay: ART_TRIAL ? 3 : 10,
  spacing: 1,
  ring: 11.25,
  range: 5,
  timeout: 1.5,
  ttl: 12,
  rayBudget: 12
} as const;
type ArtRay = {
  req: SLRequest;
  p: mod.Player;
  id: number;
  end: number;
  reply: (state: string, point?: mod.Vector) => void;
};
const artRays = new Map<number, ArtRay>(),
  artCooling = new Map<number, number>(),
  artStale = new Set<number>();
let artBudget = 0;
function artBegin(xyz: number[], t: number): ArtPlan {
  const spots: ArtSpot[] = [];
  for (let k = 0; k < 8; k++) {
    const angle = 2 * Math.PI * Math.random();
    // Sample by area so impacts do not cluster at the center.
    const radius = ART.ring * Math.sqrt(Math.random());
    spots.push({
      axis: [xyz[0] + radius * Math.cos(angle), xyz[1], xyz[2] + radius * Math.sin(angle)],
      status: "new"
    });
  }
  return { accepted: t, spots, index: 0, fx: 0, lastProbe: t, pending: 0, calls: 0 };
}
function artRayEnd(r: ArtRay, state: string, point?: mod.Vector) {
  if (artRays.get(r.id) !== r) return;
  artRays.delete(r.id);
  const late = state === "timeout" || state === "left";
  if (late) artStale.add(r.id);
  artCooling.set(r.id, late ? r.end + 5.5 : slNow() + 0.2);
  if (r.req.epoch !== initialEpoch || !squadScores.live) return;
  try {
    r.reply(state, point);
  } catch {
    slLog("art_ray_error", { n: r.req.serial, id: r.id });
  }
}
function artReply(p: mod.Player, point?: mod.Vector) {
  if (!artRays.size) return false;
  try {
    const r = artRays.get(mod.GetObjId(p));
    if (!r || !slSame(r.p, p)) return false;
    const t = slNow();
    artRayEnd(r, !Number.isFinite(t) || t >= r.end ? "timeout" : point ? "hit" : "miss", point);
    return true;
  } catch {
    return false;
  }
}
function artRay(req: SLRequest, t: number, from: number[], to: number[], reply: ArtRay["reply"]) {
  if (artBudget <= 0) return false;
  const vertical = from[1] - to[1] > 2000;
  let pick: mod.Player | undefined,
    rank = 3;
  for (const [id, p] of squadScores.squadOwners)
    try {
      if (
        artRays.has(id) ||
        (artStale.has(id) && !vertical) ||
        artCooling.has(id) ||
        squadScores.squadDeparted.has(id) ||
        slRays.has(id) ||
        slDraining.has(id) ||
        !mod.IsPlayerValid(p)
      )
        continue;
      const o = slOps.get(id);
      if (
        o &&
        (o.menu ||
          o.pick >= 0 ||
          o.aim ||
          o.fire ||
          slBusy.get(o.q) !== req ||
          !vertical ||
          t + 7 > req.due + (7 - req.art!.index) * ART.spacing)
      )
        continue;
      const m = mixSeen.get(id);
      if (!m || !slSame(m.p, p)) continue;
      const priority = m.ai ? 0 : o ? 2 : 1;
      if (priority < rank) {
        pick = p;
        rank = priority;
        if (!rank) break;
      }
    } catch {}
  if (!pick) return false;
  const id = mod.GetObjId(pick),
    r: ArtRay = { req, p: pick, id, end: t + ART.timeout, reply };
  artRays.set(id, r);
  artBudget--;
  try {
    const filter = mod.CreateRaycastFilter();
    mod.SetAllRaycastFilters(filter, false);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.Terrain, true);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.StaticModel, true);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.Collision, true);
    if (!vertical) mod.SetRaycastFilter(filter, mod.RaycastFilters.Vehicle, true);
    mod.RayCast(pick, slVec(from[0], from[1], from[2]), slVec(to[0], to[1], to[2]), filter);
  } catch {
    artRayEnd(r, "error");
  }
  return true;
}
function artTick(t: number) {
  artBudget = ART.rayBudget;
  for (const [id, end] of artCooling) if (t >= end) artCooling.delete(id);
  for (const r of artRays.values()) if (t >= r.end) artRayEnd(r, "timeout");
}
function artProbe(req: SLRequest, t: number) {
  const a = req.art!;
  if (t - a.lastProbe < 0.2 || a.index >= a.spots.length) return;
  for (let i = 0; i < 4 && artBudget > 0; i++) {
    const spot = a.spots.find(
      (s, k) => s.status === "new" && k >= a.index && t + 0.001 < req.due + (k - a.index) * ART.spacing
    );
    if (!spot) return;
    const [x, y, z] = spot.axis;
    spot.status = "waiting";
    if (
      artRay(req, t, [x, y + 2000, z], [x, y - 500, z], (state, point) => {
        if (spot.status !== "waiting") return;
        spot.status = state;
        if (state !== "hit" || !point) return;
        const v = slXYZ(point);
        if (
          !v.every(Number.isFinite) ||
          Math.abs(v[0] - x) > 0.1 ||
          Math.abs(v[2] - z) > 0.1 ||
          v[1] > y + 2000 ||
          v[1] < y - 500
        ) {
          spot.status = "off_axis";
          return;
        }
        spot.at = v;
      })
    )
      a.lastProbe = t;
    else {
      spot.status = "new";
      return;
    }
  }
}
function artDistance(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
function slBlocked(id: number, t: number) {
  if (artRays.has(id) || (artStale.has(id) && artCooling.has(id))) return true;
  const wait = slDraining.get(id);
  if (!wait) return false;
  if (t < wait.until) return true;
  slDraining.delete(id);
  slLog("retry_ready", { id, n: wait.n });
  return false;
}
