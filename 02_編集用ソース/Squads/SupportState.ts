type SMPlan = {
  acceptedAt: number;
  burstAt?: number;
  burstCount?: number;
  life: ScoreLife;
  left?: boolean;
  traced?: boolean;
  p: mod.Player;
  id: number;
  wallet: SquadAccount;
  spots: number[][];
};
type ArtSpot = { axis: number[]; at?: number[]; status: string };
type ArtPlan = {
  accepted: number;
  spots: ArtSpot[];
  index: number;
  fx: number;
  lastProbe: number;
  pending: number;
  calls: number;
};
type SLState = {
  lastAuthorized?: boolean;
  quote?: SquadAccount;
  shown?: number;
  inv?: SLInv;
  p: mod.Player;
  id: number;
  q: string;
  side: number;
  life: ScoreLife;
  epoch: number;
  menu: string;
  until: number;
  aim: boolean;
  fire: boolean;
  pick: number;
  ready: number;
  dot: string;
  flash: number;
};
type SLRay = {
  source?: { eye: number[]; aim: number[]; actor: ReturnType<typeof smActor> };
  wallet: SquadAccount;
  op: SLState;
  serial: number;
  choice: number;
  expires: number;
  start: mod.Vector;
  aim: mod.Vector;
};
type SLRequest = {
  art?: ArtPlan;
  sm?: SMPlan;
  cost: number;
  serial: number;
  choice: number;
  q: string;
  side: number;
  epoch: number;
  due: number;
  seconds: number;
  point: number[];
};
const slOps = new Map<number, SLState>(),
  slRays = new Map<number, SLRay>(),
  slDraining = new Map<number, { p: mod.Player; until: number; n: number }>();
const SL_RAY_TIMEOUT = 5,
  SL_LATE_GRACE = 2;
const slReserved = new Map<string, SLRay>(),
  slBusy = new Map<string, SLRequest>(),
  slAccepted = new Set<SLRequest>();
const slUnlock = new Map<number, mod.Player>(),
  slTrash = new Set<string>();
let slSeq = 0,
  slNext = 0,
  slCheck = -1,
  slReports = 0,
  areaRows = 0;
function resetSupportLogs() {
  slReports = areaRows = 0;
}
function slNow() {
  return mod.GetMatchTimeElapsed();
}
function slLog(event: string, data: object) {
  try {
    if (
      (event === "art_after" || event === "art_cover" || event === "art_hit" || event === "art_surface") &&
      ++areaRows > 360
    ) {
      if (areaRows === 361) slLog("art_limit", { limit: 360 });
      return;
    }
    if (
      ++slReports <= 120 ||
      event === "accepted" ||
      event === "complete" ||
      event === "refund" ||
      event === "failed" ||
      event.startsWith("smoke_") ||
      event.startsWith("art_")
    )
      console.log(
        "[SQREQ] " + JSON.stringify({ r: tickets.b20Round, t: Math.round(slNow() * 10) / 10, event, ...data })
      );
  } catch {}
}
function slSame(a: mod.Player, b: mod.Player) {
  try {
    return a === b || mod.Equals(a, b) === true;
  } catch {
    return false;
  }
}
function slVec(x: number, y: number, z = 0) {
  return mod.CreateVector(x, y, z);
}
function slXYZ(p: mod.Vector) {
  return [mod.XComponentOf(p), mod.YComponentOf(p), mod.ZComponentOf(p)];
}
function slNotice(p: mod.Player, k: string) {
  miniNote(p, k);
}
function smStageDue(req: SLRequest, t: number) {
  return t + (req.sm || req.art ? 0.001 : 0) >= req.due; // tolerate game clock float rounding at both stages
}
