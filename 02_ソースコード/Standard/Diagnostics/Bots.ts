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
  try { shuffleAudit.deployReport(true); } catch {}
  if (stage !== 8 && mixSentTick >= 0 && mixSentTick === mixLastTick) return;
  mixSentTick = mixLastTick;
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
  if (send) mixSend(8);
}
function mixPoll(now: number, final = false) {
  if (!Number.isFinite(now) || (!final && now < mixDue) || readyAttackClosed || !pressure.active) return;
  mixDue = (Math.floor(now / 30) + 1) * 30;
  mixLastTick = Math.round(now * 10);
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


// Observation-only, bounded per-round contribution ledger. No SDK reads in
// the ledger; use already-observed roster/pressure and completed award calls.
type CAInput = { id:number; p:mod.Player; side:number; kind:number; witness?:mod.Player; proofOwner?:RosterOwner };
type CARepeat = { id:number; p:mod.Player };
type CABucket = { sec:number; score:number[]; point:number[] };
type CAActor = { alias:number; id:number; owner:RosterOwner; side:number; kind:number;
  last:number; dirty:boolean; left:boolean; gap:number; parts: Map<number,CABucket> };
class ContributionAudit {
  active = false;
  private r = 0;
  private seq = 0;
  private due = 180;
  private last = -1;
  private rows: CAActor[] = [];
  private owners = new Map<RosterOwner,CAActor>();
  private refs = new Map<mod.Player,CAActor>();
  private current = new Map<number,CAActor>();
  private flags = Array.from({length:6},()=>[0,0,0,0]);
  private holes = 0;
  private rejected = 0;
  private overflow = 0;
  private unknownAwards = [0,0,0,0,0,0,0];
  private droppedLogs = 0;
  private normalBytes=0; private finalBytes=0; private skipped=0; private flagSeen=0;
  begin(r:number) {
    this.active=true; this.r=r; this.seq=0; this.due=180; this.last=-1;
    this.rows=[]; this.owners.clear(); this.refs.clear(); this.current.clear();
    this.flags=Array.from({length:6},()=>[0,0,0,0]);
    this.holes=this.rejected=this.overflow=this.droppedLogs=0;
    this.unknownAwards=[0,0,0,0,0,0,0];
    this.normalBytes=this.finalBytes=this.skipped=this.flagSeen=0;
  }
  private bucket(row:CAActor, side:number, kind:number) {
    const s=side===1||side===2?side:0, k=kind===0||kind===1?kind:2, key=s*3+k;
    let slot=row.parts.get(key);
    if(!slot){slot={sec:0,score:[0,0,0,0,0,0,0],point:Array(14).fill(0)};row.parts.set(key,slot);}
    return slot;
  }
  // Existing ownership clock's observation. Unknown/cache gaps are not
  // retroactively credited. Flags 200..205 only; no SDK state changed.
  hold(id:number, side:number, dt:number) {
    if(!this.active||!Number.isFinite(dt)||dt<=0||!Number.isInteger(id)||id<200||id>205)return;
    const s=dt<=16&&(side===0||side===1||side===2)?side:3;
    this.flagSeen|=1<<(id-200);
    this.flags[id-200][s]+=dt;
  }
  invalidate(id:number) {
    if(!this.active)return;
    const row=this.current.get(id); if(row)row.dirty=true;
  }
  retire(id:number) {
    if(!this.active)return;
    const row=this.current.get(id);
    if(row){row.dirty=true;row.left=true;this.current.delete(id);}
  }
  private validAuditIdentity(p:mod.Player,id:number) {
    return Number.isInteger(id)&&id>=0&&mod.IsPlayerValid(p)===true&&mod.GetObjId(p)===id;
  }
  private currentAuditOwner(id:number,owner:RosterOwner) {
    return rosterOwners.get(id)===owner&&!pendingRosterLeaves.has(id)&&!pendingRosterChanges.has(id);
  }
  private currentAuditRow(row:CAActor) {
    return !row.left&&!row.dirty&&this.current.get(row.id)===row&&this.owners.get(row.owner)===row&&
      this.currentAuditOwner(row.id,row.owner);
  }
  private awardActor(p:mod.Player):CAActor|undefined {
    try {
      const fast=this.refs.get(p);
      // A sampled reference belongs only to its current owner generation.
      // Do not retry a rejected cached identity by reusable ID.
      if(fast) {
        if(!this.currentAuditRow(fast)||!this.validAuditIdentity(p,fast.id)||
          (p!==fast.owner.player&&(!this.validAuditIdentity(fast.owner.player,fast.id)||sameRosterPlayer(fast.owner.player,p)!==true)))return;
        return fast;
      }
      if(mod.IsPlayerValid(p)!==true)return;
      const id=mod.GetObjId(p);
      if(!Number.isInteger(id)||id<0)return;
      const row=this.current.get(id);
      if(!row||!this.currentAuditRow(row))return;
      const owner=row.owner.player;
      // At most one current candidate, one SDK comparison. No roster scan or
      // persistent map growth for arbitrary award callbacks.
      if(owner!==p&&(!this.validAuditIdentity(owner,id)||sameRosterPlayer(owner,p)!==true))return;
      return row;
    } catch {}
  }
  private positivelySameObservation(id:number,a:mod.Player,b:mod.Player):boolean {
    if(a===b)return true;
    try { return this.validAuditIdentity(a,id)&&this.validAuditIdentity(b,id)&&sameRosterPlayer(a,b)===true; }
    catch { return false; }
  }
  private uniqueObservations(input:CAInput[],duplicates:CARepeat[]) {
    const first=new Map<number,CAInput>(),conflict=new Set<number>();
    for(const item of input){
      if(!Number.isInteger(item.id)||item.id<0){this.rejected++;continue;}
      const prior=first.get(item.id);
      if(!prior){first.set(item.id,item);continue;}
      if(conflict.has(item.id)||prior.side!==item.side||prior.kind!==item.kind||
        !this.positivelySameObservation(item.id,prior.p,item.p)){
        conflict.add(item.id);this.rejected++;
      }
    }
    // B20 excludes repeated IDs from its population counters. Preserve their
    // identity evidence for this diagnostic only; never attribute either
    // conflicting observation, including the first one.
    for(const item of duplicates){
      const prior=first.get(item.id);
      if(!prior||conflict.has(item.id)||!this.positivelySameObservation(item.id,prior.p,item.p)){
        conflict.add(item.id);this.rejected++;
      }
    }
    const rows:CAInput[]=[];
    for(const [id,item] of first){
      if(conflict.has(id))this.rejected++;
      else rows.push(item);
    }
    return {rows, conflict:conflict.size>0};
  }
  // Bound identity checks to the current snapshot actor and owner generation.
  // Uncertain identity, invalidated or absent ownership preserves unknown score.
  award(p:mod.Player, points:number, category:number, flag=-1) {
    if(!this.active||!Number.isFinite(points)||points<=0||category<0||category>6)return;
    const row=this.awardActor(p);
    if(!row){
      this.unknownAwards[category]+=points;return;
    }
    const slot=this.bucket(row,row.side,row.kind);
    slot.score[category]+=points;
    if(category===5||category===6){
      const index=Number.isInteger(flag)&&flag>=200&&flag<=205?flag-200:6;
      slot.point[(category-5)*7+index]++;
    }
  }
  sample(t:number, input:CAInput[], complete:boolean, n:number, kind:string, duplicates:CARepeat[] = []) {
    if(!this.active||!Number.isFinite(t)||t<0)return;
    if(input.length>64||duplicates.length>64){input=[];duplicates=[];complete=false;}
    const unique=this.uniqueObservations(input,duplicates);
    input=unique.rows;complete=complete&&!unique.conflict;
    const monotonic=this.last<0||t>=this.last;
    const timeGap=this.last>=0&&t>this.last?t-this.last:0;
    const bridge=complete&&monotonic&&timeGap<=35;
    if(!complete||!monotonic||timeGap>35)this.holes++;
    // Reuse approved roster owner generation and existing B20 identity evidence;
    // distinct wrappers without that positive evidence remain unknown.
    this.refs.clear();
    const seen=new Set<CAActor>();
    for(const item of input){
      try{
        const owner=rosterOwners.get(item.id);
        if(!owner||!this.currentAuditOwner(item.id,owner)||!this.validAuditIdentity(item.p,item.id)||
          (owner.player!==item.p&&(!this.validAuditIdentity(owner.player,item.id)||
           // B20 proof is positive only if tied to this exact current owner
           // generation and an identical witness in the same snapshot.
           (!(item.proofOwner===owner&&item.witness===owner.player)&&sameRosterPlayer(owner.player,item.p)!==true)))){
          this.rejected++;continue;
        }
        let row=this.owners.get(owner);
        if(row?.left){this.rejected++;continue;}
        if(!row){
          if(this.rows.length>=128){this.overflow++;continue;}
          row={alias:this.rows.length+1,id:item.id,owner,side:0,kind:2,last:-1,dirty:true,left:false,gap:0,parts:new Map()};
          this.rows.push(row);this.owners.set(owner,row);
        }
        const prior=this.current.get(item.id);
        if(prior&&prior!==row){prior.dirty=true;prior.left=true;}
        this.current.set(item.id,row);seen.add(row);
        const side=item.side===1||item.side===2?item.side:0;
        const cls=item.kind===0||item.kind===1?item.kind:2;
        if(row.last===this.last&&this.last>=0){
          if(bridge&&!row.dirty&&!row.left&&row.side===side&&row.kind===cls&&side!==0)
            this.bucket(row,side,cls).sec+=timeGap;
          else row.gap+=timeGap;
        }
        row.side=side;row.kind=cls;row.last=t;
        row.dirty=!complete||!monotonic||side===0;row.left=false;
        this.refs.set(item.p,row);this.refs.set(owner.player,row);
      }catch{this.rejected++;}
    }
    for(const row of this.current.values()){
      if(!seen.has(row)){
        if(!row.left)row.gap+=timeGap;
        row.dirty=true;row.last=t;
      }
    }
    this.last=monotonic?t:-1;
    if(kind==="S"||t>=this.due){
      this.due=(Math.floor(t/180)+1)*180;
      this.emit(t,n,kind==="S"?"S":"P");
    }
  }
  // No old-round SDK reads after rollover. Last sample and incomplete tail
  // are reported separately so a missing final episode is not counted zero.
  end(t:number|undefined,n:number,boundary:boolean){
    if(!this.active)return;
    this.active=false;
    this.emit(t!==undefined&&Number.isFinite(t)&&t>=0?t:null,n,boundary?"X":"E");
    this.refs.clear();this.current.clear();this.owners.clear();
  }
  private emit(t:number|null,n:number,k:string){
    try{
      const rows:number[][]=[];
      for(const row of this.rows){
        const prefix=[row.alias,row.left?1:0,Math.round(row.gap*10)/10];
        if(!row.parts.size)rows.push([...prefix,0,2,0,0,0,0,0,0,0,0,...Array(14).fill(0)]);
        else for(const [key,cell] of row.parts){
          rows.push([...prefix,Math.floor(key/3),key%3,Math.round(cell.sec*10)/10,...cell.score,...cell.point]);
        }
      }
      const seq=++this.seq, chunks:number[][][]=[];
      const final=k==="E"||k==="X";
      const remaining=(final?32000-this.finalBytes:128000-this.normalBytes);
      if(remaining<2048){this.skipped++;return;}
      const all=rows.length;
      let capacity=remaining-2048;
      let selected=0;
      // Reserve header space; all JSON here is ASCII numeric arrays.
      // Pessimistic total/part field widths bound exact emitted line length.
      for(let i=0;i<Math.min(all,256);i+=12){
        const chunk=rows.slice(i,Math.min(i+12,256));
        const trial="[PCONTRIB] "+JSON.stringify({r:this.r,n,seq,k,part:99,total:99,rows:chunk});
        if(trial.length+1>capacity)break;
        capacity-=trial.length+1;chunks.push(chunk);selected+=chunk.length;
      }
      const h={r:this.r,n,seq,k,t,last:this.last,part:0,total:chunks.length+1,
        expected:selected,omit:all-selected,actors:this.rows.length,holes:this.holes,reject:this.rejected,overflow:this.overflow,
        drop:this.droppedLogs,skip:this.skipped,normalBytes:this.normalBytes,finalBytes:this.finalBytes,flagSeen:this.flagSeen,
        unknown:this.unknownAwards,flags:this.flags.map(x=>x.map(v=>Math.round(v*10)/10))};
      const send=(line:string)=>{
        const len=line.length+1;
        if(len>(final?32000-this.finalBytes:128000-this.normalBytes)){this.skipped++;return;}
        if(final)this.finalBytes+=len;else this.normalBytes+=len;
        try{console.log(line);}catch{this.droppedLogs++;}
      };
      send("[PCONTRIB] "+JSON.stringify(h));
      for(let i=0;i<chunks.length;i++)
        send("[PCONTRIB] "+JSON.stringify({r:this.r,n,seq,k,part:i+1,total:chunks.length+1,rows:chunks[i]}));
    }catch{this.droppedLogs++;}
  }
}
const contributionAudit=new ContributionAudit();
function contributionPointId(point:mod.CapturePoint):number {
  // Diagnostic only. The event carries no independent round-generation tag.
  // Use the active verified roster; never infer from an ObjID alone.
  const epoch=initialEpoch, count=pressure.verifiedCount;
  const ready=()=>epoch===initialEpoch&&!roundFinishing&&contributionAudit.active&&pressure.active&&
    !pressure.layoutPending&&pressure.rosterReadable&&pressure.verifiedCount===count&&
    (count===3||count===5||count===6);
  try {
    if(!ready()||point==null||mod.IsValid(point)!==true)return -1;
    const id=mod.GetObjId(point);
    if(!Number.isInteger(id)||id<200||id>=200+count||!ready())return -1;
    const record=pressure.records.get(id), bound=record?.point;
    if(!record||record.auditId!==id||!record.listed||bound==null)return -1;
    if(mod.IsValid(bound)!==true||mod.GetObjId(bound)!==id||mod.Equals(bound,point)!==true)return -1;
    if(!ready()||pressure.records.get(id)!==record||record.point!==bound||!record.listed||record.auditId!==id)return -1;
    return id;
  } catch {return -1;}
}
