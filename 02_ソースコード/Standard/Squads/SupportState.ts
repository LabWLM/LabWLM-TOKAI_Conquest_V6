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
  menuPress?: string;
  openOnRelease?: boolean;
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
  giver81?: K81Source;
  drop?: DropPlan;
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
// Private after-action display for the squad leader who requested artillery.
type G81Label = { key: string; arg?: number; alpha: number };
type G81Done = { req: SLRequest; at: number; nextDraw: number };
// Display-only conservative tally of existing positive event receipts.
// This is a correlation of the existing notifications, not a proof of engine causation.
// Never count a change in personal or squad points, or use a numeric ID alone.
function g81CompletionLabel(age: number, confirmedTotal?: number): G81Label | undefined {
  if (!Number.isFinite(age) || age < 0 || age >= 3) return;
  const alpha = Math.min(1, Math.ceil((3 - age) * 5) / 15);
  if (Number.isSafeInteger(confirmedTotal) && confirmedTotal! > 0) {
    return confirmedTotal === 1
      ? { key: "g81_done_one", alpha }
      : { key: "g81_done_many", arg: confirmedTotal, alpha };
  }
  return { key: "g81_done", alpha };
}
const g81Done = new Map<number, G81Done>();
type G81Evidence = { req: SLRequest; life: ScoreLife; trace: object; at: number };
type G81Receipt = { trace: object; stage: "damaged" | "died" | "earned" | "ambiguous" };
const g81Receipts = new WeakMap<SLRequest, Map<ScoreLife, G81Receipt>>();
function g81ReceiptCount(req: SLRequest): number {
  let count = 0;
  for (const receipt of g81Receipts.get(req)?.values() ?? []) if (receipt.stage === "earned") ++count;
  return count;
}
function g81RecordEvent(kind: string, t: number, facts: G81Evidence[]) {
  try {
    if (!Number.isFinite(t) || !facts.length ||
        (kind !== "damaged" && kind !== "died" && kind !== "earned")) return;
    for (const fact of facts) {
      if (fact.req.epoch !== initialEpoch || !Number.isFinite(fact.at) || t < fact.at) continue;
      let byLife = g81Receipts.get(fact.req);
      const old = byLife?.get(fact.life);
      if (old?.stage === "earned" || old?.stage === "ambiguous") continue;
      // A new receipt begins only with the immediately corresponding existing
      // damage notification; never guess from an earned notification alone.
      if (!old && (kind !== "damaged" || t !== fact.at)) continue;
      if (!byLife) {
        byLife = new Map();
        g81Receipts.set(fact.req, byLife);
      }
      if (facts.length !== 1 || (old && old.trace !== fact.trace)) {
        byLife.set(fact.life, { trace: fact.trace, stage: "ambiguous" });
        continue;
      }
      if (!old) byLife.set(fact.life, { trace: fact.trace, stage: "damaged" });
      else if (kind === "died" && old.stage === "damaged" && t === fact.at) old.stage = "died";
      else if (kind === "earned" && old.stage === "died") old.stage = "earned";
      // Delayed earned is accepted only for a previously paired death of the
      // same life and trace, still in the existing observer's eligible window.
    }
  } catch {}
}
function g81OwnsDisplay(req: SLRequest, p: mod.Player, id: number, q: string | null): boolean {
  const g = req.giver81;
  return !!g && req.choice === 0 && !!req.art && req.epoch === initialEpoch &&
    req.q === q && g.id === id && rosterOwners.get(id) === g.owner &&
    !squadScores.squadDeparted.has(id) && !roundFinishing && squadScores.live &&
    slSame(g.p, p);
}
function g81PersonalLabel(p: mod.Player, id: number, q: string | null, req: SLRequest | undefined,
  remaining: number, now: number): G81Label | undefined {
  try {
    if (!Number.isFinite(now)) return;
    if (req) {
      if (!g81OwnsDisplay(req, p, id, q)) return;
      return req.art!.index > 0 || remaining <= 0
        ? { key: "g81_active", alpha: 1 }
        : { key: "g81_wait", arg: Math.min(ART.delay, remaining), alpha: 1 };
    }
    const done = g81Done.get(id);
    if (done && g81OwnsDisplay(done.req, p, id, q)) return g81CompletionLabel(now - done.at, g81ReceiptCount(done.req));
  } catch {}
}
function g81NoteComplete(req: SLRequest, t: number) {
  try {
    const g = req.giver81;
    if (!g || !req.art || req.art.index <= 0 || req.art.index !== req.art.spots.length ||
        !Number.isFinite(t) || !g81OwnsDisplay(req, g.p, g.id, req.q)) return;
    g81Done.set(g.id, { req, at: t, nextDraw: t + 0.2 });
  } catch {}
}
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
  return t + (req.sm || req.art || req.drop ? 0.001 : 0) >= req.due; // tolerate game clock float rounding at both stages
}
