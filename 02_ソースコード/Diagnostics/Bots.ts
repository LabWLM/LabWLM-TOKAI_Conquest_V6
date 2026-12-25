let mixLast = new Map<number, { life: ScoreLife; x: number; y: number; z: number }>(),
  mixDue = 30;
function resetBotSamples() {
  mixLast.clear();
  mixDue = 30;
}
// Session budget shared with artillery. Reserve the last attempt for round end.
let mixExported = false,
  mixExportAttempts = 0,
  mixLastTick = -1,
  mixStage = 0,
  mixSentTick = -1;
function resetBotExport() {
  hagentalAudit = new HagentalAudit();
  mixExported = false;
  mixLastTick = -1;
  mixStage = 0;
  mixSentTick = -1;
}
function mixSend(stage: number) {
  if (((readyAttackClosed || !pressure.active) && !(stage === 8 && mixExported)) ||
      stage <= mixStage || mixExportAttempts >= (stage === 8 ? 8 : 7))
    return;
  mixStage = stage;
  if (stage !== 8 && mixSentTick >= 0 && mixSentTick === mixLastTick) return;
  mixSentTick = mixLastTick;
  // @ai defenseTotals
  ++mixExportAttempts;
  try {
    console.log(
      "[P3B20-TX] " + JSON.stringify({ r: tickets.b20Round, n: tickets.b20N, s: stage, i: mixExportAttempts })
    );
  } catch {}
  try {
    mod.SendPortalLogToAdmin();
  } catch {
    try {
      console.log("[P3CLASS-EXPORT-FAILED]");
    } catch {}
  }
}
function mixFinish(send = true) {
  if (mixExported || readyAttackClosed || !pressure.active) return;
  mixExported = true;
  cAuditTick(mod.GetMatchTimeElapsed(), true);
  tickets.b20Sample("E");
  // @standard endStats
  if (send) mixSend(8);
  // @end
}
function mixPoll(now: number, final = false) {
  if (!Number.isFinite(now) || (!final && now < mixDue) || readyAttackClosed || !pressure.active) return;
  mixDue = (Math.floor(now / 30) + 1) * 30;
  // @standard classStats
  mixLastTick = Math.round(now * 10);
  // @end
}

let areaTx = -1,
  areaSends = 0;
function resetArtilleryLog() {
  areaTx = -1;
  areaSends = 0;
}
function scheduleArtilleryLog(t: number) {
  if (areaTx < 0) areaTx = t + 5;
}
function sendArtilleryLog(t: number, limit: number) {
  if (areaTx < 0 || t < areaTx || areaSends >= limit) return;
  if (readyAttackClosed || !pressure.active || mixExportAttempts >= 7) return;
  if (mixSentTick >= 0 && t - mixSentTick / 10 < 8) {
    areaTx = mixSentTick / 10 + 8;
    return;
  }
  const next = Math.ceil(t / 30) * 30;
  if (tickets.b20Stage(next) > mixStage && next - t < 5) {
    areaTx = next + 8;
    return;
  }
  areaTx = -1;
  areaSends++;
  mixExportAttempts++;
  mixSentTick = Math.round(t * 10);
  slLog("art_tx", { i: mixExportAttempts, areaSends });
  mod.SendPortalLogToAdmin();
}

// Dev37 Hagental only. Coordinates relative to flag 202, identical in both layouts.
type CTrack = { life: ScoreLife; side: number; x: number; z: number; t: number;
  ax: number; az: number; since: number; stalled: boolean };
class HagentalAudit {
  due = 0;
  report = 0;
  map = false;
  last = -1;
  owner = -1;
  changes = 0;
  errors = 0;
  seq = 0;
  held = [0, 0, 0];
  tracks = new Map<number, CTrack>();
  // T1 then T2: west, east, north, south, sand A, sand B, other.
  entries = Array(14).fill(0) as number[];
  unique = this.entries.map(() => new Set<number>());
  stalls = Array(8).fill(0) as number[];
  seconds = Array(8).fill(0) as number[];
  gate(x: number, z: number, nx: number, nz: number) {
    // Last crossed plane selects the actual edge for diagonal approaches.
    const tx = Math.abs(x) > 9.55 ? (Math.sign(x)*9.55-x)/(nx-x) : -1;
    const tz = Math.abs(z) > 11.45 ? (Math.sign(z)*11.45-z)/(nz-z) : -1;
    if (tx > tz) {
      const s = Math.sign(x), offset = (z + tx*(nz-z))*s;
      return offset >= 5.99 && offset <= 8.99 ? (s < 0 ? 0 : 1) : 6;
    }
    const s = Math.sign(z), offset = (x + tz*(nx-x))*s;
    if (offset >= -5.46 && offset <= -2.38) return s < 0 ? 2 : 3;
    return offset >= 5.38 && offset <= 8.1 ? (s < 0 ? 4 : 5) : 6;
  }
  move(id: number, life: ScoreLife, side: number, x: number, z: number, t: number) {
    const p = this.tracks.get(id);
    if (!p || p.life !== life || p.side !== side || t-p.t > 1 || t<=p.t ||
        Math.hypot(x-p.x,z-p.z)>10*(t-p.t)+0.5) {
      this.tracks.set(id,{life,side,x,z,t,ax:x,az:z,since:t,stalled:false});
      return;
    }
    const dx=Math.abs(x)-9.55, dz=Math.abs(z)-11.45;
    if (dx<=0 && dz<=0 && (Math.abs(p.x)>9.55 || Math.abs(p.z)>11.45)) {
      const g=side*7+this.gate(p.x,p.z,x,z);
      this.entries[g]++;
      this.unique[g].add(id);
    }
    const edge=side*4+(dx>dz ? (x<0?0:1) : (z<0?2:3));
    if (Math.abs(Math.max(dx,dz))>2 || Math.hypot(x-p.ax,z-p.az)>1.5) {
      p.ax=x; p.az=z; p.since=t; p.stalled=false;
    } else if (t-p.since>=10) {
      if (!p.stalled) {
        p.stalled=true;
        this.stalls[edge]++;
        this.seconds[edge]+=t-p.since;
        if (this.stalls[edge]<=8) console.log("[HC-STOP] "+JSON.stringify([Math.round(t),edge,Math.round(x),Math.round(z)]));
      } else this.seconds[edge]+=t-p.t;
    }
    p.x=x; p.z=z; p.t=t;
  }
  sample(t: number, end=false) {
    if (t<this.due && !end) return;
    this.due=t+0.45;
    if (!this.map) {
      this.map=mod.IsCurrentMap(mod.Maps.Subsurface)===true;
      if (!this.map) { this.due=t+10; return; }
    }
    const alive=[0,0], inside=[0,0];
    let human=0, owner=-1, progress=-1;
    try {
      const point=mod.GetCapturePoint(202), team=mod.GetCurrentOwnerTeam(point);
      owner=mod.Equals(team,mod.GetTeam(1))?1:mod.Equals(team,mod.GetTeam(2))?2:
        mod.Equals(team,mod.GetTeam(0))?0:-1;
      progress=Math.round(100*mod.GetCaptureProgress(point));
    } catch { this.errors++; }
    const changed=owner!==this.owner;
    if (this.last>=0 && this.owner>=0 && t-this.last<=1.5) this.held[this.owner]+=t-this.last;
    if (changed && this.owner>=0 && owner>=0) this.changes++;
    this.last=t; this.owner=owner;
    for (const [id,life] of playerScores.lifeEntries()) {
      try {
        const p=life.player;
        if (life.held || life.death || !mod.IsPlayerValid(p) ||
            mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true) continue;
        if (mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)!==true) {human++;continue;}
        const side=initialTeam(p)-1;
        if (side<0) continue;
        alive[side]++;
        const v=mod.GetObjectPosition(p), x=mod.XComponentOf(v)-12.9596, z=mod.ZComponentOf(v)+8.0211;
        if (!(Math.abs(x)<=19 && Math.abs(z)<=21 && Math.abs(mod.YComponentOf(v)-65)<5)) continue;
        if (Math.abs(x)<=9.55 && Math.abs(z)<=11.45) inside[side]++;
        this.move(id,life,side,x,z,t);
      } catch { this.errors++; }
    }
    for (const [id,p] of this.tracks) if(p.t!==t) this.tracks.delete(id);
    if (changed || t>=this.report || end) {
      this.report=(Math.floor(t/15)+1)*15;
      console.log("[HC37] "+JSON.stringify({n:++this.seq,t:Math.round(t*10)/10,end,owner,progress,
        held:this.held.map(Math.round),changes:this.changes,alive,human,inside,
        entries:this.entries,unique:this.unique.map(s=>s.size),stalls:this.stalls,seconds:this.seconds.map(Math.round),errors:this.errors}));
    }
  }
}
let hagentalAudit = new HagentalAudit();
function cAuditTick(t: number, end=false) {
  try { hagentalAudit.sample(t,end); } catch { hagentalAudit.errors++; }
}
