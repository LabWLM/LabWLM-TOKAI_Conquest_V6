import * as modlib from 'modlib';
const AI_CLASS_WEIGHTS = { Assault: 15, Engineer: 50, Support: 25, Recon: 10 };
const DEFENSE = { enabled:true, count:2, seconds:120, focus:4 };
const CONTEST={enabled:true, walk:5, delay:2, outside:35, hold:4, danger:45, avoid:12,
deaths:2, history:24, samples:16, quiet:12, gap:5, minChange:0.002};
type ContestMode="stop"|"harass"|"leave";
type Casualty={side:number,at:number,pos:mod.Vector,life:ScoreLife};
type Contest={side:number,at:number,p:number,sign:number,mode?:ContestMode,eta:number,travel:number,
inside:Set<number>,outside:Set<number>,onTime:Set<number>,danger:number,alive:number,redirect?:boolean,next?:ContestMode};
type AvoidFlag={side:number,until:number,redirect:boolean};
const casualties:Casualty[]=[];
const contests=new Map<number,Contest>();
const avoidFlags=new Map<number,AvoidFlag>();
let contestDue=0,contestNotes=0;
type DefCase={id:number,cp:number,side:number,t:number,n:number,home:number,ok:number,last:string,
first:string,leave:number,steps:number,trail:(number|string)[][]};
const defOpen=new Map<number,DefCase>();
const defCounts=new Map<string,number[]>();
let defSeq=0,defErrors=0;
function defLogReset(){defOpen.clear();defCounts.clear();defSeq=0;defErrors=0;}
function defLogGap(cp:number){const r=defOpen.get(cp);if(r)r.ok=-1;}
function defNew(cp:number,side:number,t:number):DefCase{
const r={id:++defSeq,cp,side,t,n:-1,home:-1,ok:-1,last:"",first:"none",leave:-1,steps:0,trail:[]};
defOpen.set(cp,r);return r;
}
function defRound(x:number){return Math.round(x*10)/10;}
function defGroup(r:DefCase){return r.leave>=0?"leave":r.first;}
function defClose(r:DefCase,t:number,result:"held"|"retaken"|"lost"|"end"){
if(!defOpen.delete(r.cp))return;
const group=defGroup(r),key=r.side+"."+group;
let bins=defCounts.get(key);
if(!bins){bins=[0,0,0,0];defCounts.set(key,bins);}
++bins[["held","retaken","lost","end"].indexOf(result)];
try{console.log("[P3OUT] "+JSON.stringify({id:r.id,cp:r.cp,side:r.side,t:defRound(r.t),dt:defRound(t-r.t),
neutral:r.n,group,first:r.first,leave:r.leave,steps:r.steps,trail:r.trail,result}));}catch{++defErrors;}
}
function defLogOwner(f:DefenseFlag,side:number,t:number){
try{
const r=defOpen.get(f.id)??(f.side?defNew(f.id,f.side,t):undefined);
if(!r)return;
if(!side){r.n=defRound(t-r.t);r.ok=-1;return;}
if(side!==r.side)defClose(r,t,"lost");
else if(r.n>=0)defClose(r,t,"retaken");
}catch{++defErrors;}
}
function defLogSample(f:DefenseFlag,t:number){
let r=defOpen.get(f.id);
try{
const s=contests.get(f.id);
if(s?.mode&&s.at===t){
if(!r){r=defNew(f.id,s.side,t);if(!f.side)r.n=0;}
if(s.side!==r.side){r.ok=-1;return;}
r.ok=-1;
if(r.n<0&&r.home<0)r.home=s.sign>0?0:1;
if(r.first==="none")r.first=s.mode;
if(s.mode==="leave"&&r.leave<0)r.leave=defRound(t-r.t);
const key=(r.n<0?"O":"N")+s.mode;
if(r.last===key)return;
r.last=key;
const step=[defRound(t-r.t),key,defRound(s.eta),defRound(s.travel),s.alive,s.danger,Math.round(s.p*1000)];
r.trail[Math.min(r.steps++,5)]=step;
return;
}
if(!r||r.n>=0||r.home<0)return;
const last=r.ok;r.ok=-1;
if(f.side!==r.side||!pointHoldRecords.get(f.id)?.listed||!mod.Equals(mod.GetCurrentOwnerTeam(f.point),mod.GetTeam(r.side)))return;
const p=mod.GetCaptureProgress(f.point);
if(!Number.isFinite(p)||p<0||p>1||Math.abs(p-r.home)>0.001)return;
const players=mod.GetPlayersOnPoint(f.point);
for(let i=0,n=mod.CountOf(players);i<n;i++){
const unit=mod.ValueInArray(players,i) as mod.Player;
if(!mod.IsPlayerValid(unit)||initialTeam(unit)!==r.side)return;
}
if(last>=0&&t-last>=2&&t-last<=CONTEST.gap)defClose(r,t,"held");
else r.ok=t;
}catch{defLogGap(f.id);++defErrors;}
}
function defLogEnd(t:number){
try{for(const r of defOpen.values())defClose(r,t,"end");}catch{++defErrors;}
}
function defLogTotals(stage:number){
try{
if(!defSeq&&!defErrors)return;
console.log("[P3OUT-SUM] "+JSON.stringify({stage,n:defSeq,bins:Array.from(defCounts),
open:Array.from(defOpen.values(),r=>[r.id,r.cp,r.side,defGroup(r),defRound(r.t),r.n]),errors:defErrors}));
}catch{++defErrors;}
}
function resetContest(){defLogReset();contests.clear();avoidFlags.clear();casualties.length=0;contestDue=0;contestNotes=0;}
function recordCasualty(p:mod.Player,killer:mod.Player,kind:mod.DeathType,life?:ScoreLife){
if(!CONTEST.enabled||!DEFENSE.enabled||readyAttackClosed||!pointHoldRoundActive||!life||life.held||life.death||life.spawnOOB)return;
try{
if(!killer||!mod.IsPlayerValid(killer)||mod.Equals(p,killer)||
mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==true)return;
const side=initialTeam(p);
if(!side||initialTeam(killer)!==3-side)return;
if(kind!=null&&(mod.EventDeathTypeCompare(kind,mod.PlayerDeathTypes.Redeploy)||mod.EventDeathTypeCompare(kind,mod.PlayerDeathTypes.Deserting)))return;
const pos=mod.GetObjectPosition(p);
if(!pos||![mod.XComponentOf(pos),mod.YComponentOf(pos),mod.ZComponentOf(pos)].every(Number.isFinite))return;
const at=mod.GetMatchTimeElapsed();
casualties.push({side,at,pos,life});
if(casualties.filter(x=>x.side===side).length>CONTEST.samples)casualties.splice(casualties.findIndex(x=>x.side===side),1);
}catch(error){defenseFault("casualty",error);}
}
function cancelCasualty(life:ScoreLife){
for(let i=casualties.length-1;i>=0;i--)if(casualties[i].life===life)casualties.splice(i,1);
}
function contestSide(f:DefenseFlag){return f.side||contests.get(f.id)?.side||0;}
function contestOwnerChange(f:DefenseFlag,side:number){
contests.delete(f.id);
if(side&&avoidFlags.get(f.id)?.side===side)avoidFlags.delete(f.id);
}
function activeContest(f:DefenseFlag){
const s=contests.get(f.id);
return s?.mode?s:undefined;
}
function skipPoint(p:mod.Player,cp:mod.CapturePoint,spawn=false){
if(!CONTEST.enabled||!DEFENSE.enabled||(!avoidFlags.size&&!contests.size))return false;
try{
const id=mod.GetObjId(cp),avoid=avoidFlags.get(id),s=contests.get(id);
const restricted=s?.mode&&(spawn||s.mode==="harass"||s.mode==="leave");
if(!avoid&&!restricted)return false;
if(!mod.IsPlayerValid(p))return false;
const side=initialTeam(p);
return (avoid?.side===side&&mod.GetMatchTimeElapsed()<avoid.until)||
!!(restricted&&s?.side===side);
}catch(error){defenseFault("avoid",error);return false;}
}
function contestAllowed(f:DefenseFlag,id:number){
const s=activeContest(f);
if(!s)return true;
return s.mode==="stop"?s.onTime.has(id):s.mode==="harass"&&s.outside.has(id)&&scoreLives.get(id)?.point!==f.id;
}
function contestCommand(o:DefenseOrder){
const s=activeContest(o.flag);
if(!s)return "normal";
if(s.mode==="harass")return "outside";
const p=o.life.player;
return (o.life.point===o.flag.id||s.inside.has(mod.GetObjId(p)))?"inside":"enter";
}
function contestTick(now:number){
if(!CONTEST.enabled||now<contestDue||typeof mod.GetCaptureProgress!=="function")return;
contestDue=now+2;
for(let i=casualties.length-1;i>=0;i--)if(now-casualties[i].at>CONTEST.history)casualties.splice(i,1);
for(const [id,a] of avoidFlags)if(now>=a.until)avoidFlags.delete(id);
const pools=new Map<number,{id:number,pos:mod.Vector}[]>();
for(const f of defenseFlags.values()){
try{sampleContest(f,now,pools);}catch(error){contests.delete(f.id);defenseFault("progress",error);defLogGap(f.id);continue;}
defLogSample(f,now);
}
}
function sampleContest(f:DefenseFlag,now:number,pools:Map<number,{id:number,pos:mod.Vector}[]>){
const side=f.side||f.lostBy,id=f.id,cp=f.point,old=contests.get(id);
if(!side||!pointHoldRecords.get(id)?.listed){contests.delete(id);return;}
const team=mod.GetOwnerProgressTeam(cp);
if(!team||!mod.Equals(team,mod.GetTeam(3-side))){
if(avoidFlags.get(id)?.side===side&&(old?.mode||team&&mod.Equals(team,mod.GetTeam(side))))avoidFlags.delete(id);
contests.delete(id);return;
}
const owner=defenseOwner(cp);
if(owner!==f.side){contests.delete(id);return;}
const p=mod.GetCaptureProgress(cp);
if(!Number.isFinite(p)||p<0||p>1){contests.delete(id);return;}
const dt=old?now-old.at:0,delta=old?p-old.p:0,sign=Math.sign(delta);
const s:Contest={side,at:now,p,sign:0,eta:-1,travel:-1,inside:new Set(),outside:new Set(),onTime:new Set(),danger:0,alive:0};
contests.set(id,s);
if(!old||side!==old.side||dt<=0||dt>CONTEST.gap)return;
s.sign=old.sign;
if(Math.abs(delta)<CONTEST.minChange||old.sign&&old.sign!==sign){
if(avoidFlags.get(id)?.side===side)avoidFlags.delete(id);return;
}
const seconds=mod.GetVariable(f.side?FlagNeutralTimeGlobalVar:FlagCaptureTimeGlobalVar);
const speed=Math.abs(delta)/dt;
if(!Number.isFinite(seconds)||seconds<=0||speed>3.5/seconds)return;
s.sign=sign;
s.eta=(sign>0?1-p:p)/speed;
const center=mod.GetObjectPosition(cp);
const hazards=casualties.filter(x=>x.side===side&&(!f.side||x.at>=f.since)&&mod.DistanceBetween(x.pos,center)<=CONTEST.danger);
s.danger=hazards.length;
let hostile=false;
const at=mod.GetPlayersOnPoint(cp);
for(let i=0,n=mod.CountOf(at);i<n;i++){
const unit=mod.ValueInArray(at,i) as mod.Player;
if(!mod.IsPlayerValid(unit))continue;
const faction=initialTeam(unit);
if(faction===3-side){hostile=true;continue;}
if(faction!==side)continue;
const key=mod.GetObjId(unit);
if(s.inside.has(key))continue;
s.inside.add(key);
const l=scoreLife(unit);
if(l&&!l.held&&!l.death&&!l.spawnOOB&&mod.GetVariable(mod.ObjectVariable(unit,RuntimeSoldierAvailablePlayerVar))===true&&
mod.GetSoldierState(unit,mod.SoldierStateBool.IsAlive)===true&&!mod.GetSoldierState(unit,mod.SoldierStateBool.IsInVehicle)){
++s.alive;s.onTime.add(key);
}
}
if(!hostile){s.sign=old.sign;if(avoidFlags.get(id)?.side===side)avoidFlags.delete(id);return;}
let pool=pools.get(side);
if(!pool){
pool=[];
for(const [key,l] of scoreLives){
if(initialTeamSafe(l.player)!==side||defenseFailed.has(key)||defenseSide(key,l)!==side||defenseCombat(l.player))continue;
pool.push({id:key,pos:mod.GetObjectPosition(l.player)});
}
pools.set(side,pool);
}
const priority=defenseLoss.get(side)?.near.includes(id);
for(const b of pool){
const o=defenseOrders.get(b.id);
if(s.inside.has(b.id)||o&&o.flag!==f&&(!priority||defenseLoss.get(side)?.near.includes(o.flag.id)))continue;
const d=mod.DistanceBetween(center,b.pos);
if(!Number.isFinite(d)||d>=550)continue;
const travel=d/CONTEST.walk+CONTEST.delay;
if(s.travel<0||travel<s.travel)s.travel=travel;
if(travel<=s.eta)s.onTime.add(b.id);
if(d<=CONTEST.outside&&!hazards.some(x=>mod.DistanceBetween(x.pos,b.pos)<CONTEST.avoid))s.outside.add(b.id);
}
const feasible=s.alive>0||s.onTime.size>0&&s.danger<CONTEST.deaths;
const proposal:ContestMode=feasible?"stop":s.outside.size?"harass":"leave";
const ban=avoidFlags.get(id)?.side===side?avoidFlags.get(id):undefined;
s.mode=ban?.side===side&&now<ban.until?"leave":proposal;
if(!ban&&old.mode&&old.mode!=="leave"&&old.mode!==proposal&&old.next!==proposal){
s.next=proposal;s.mode=old.mode;
}
if(s.mode==="leave"&&!ban)avoidFlags.set(id,{side,until:now+CONTEST.quiet,redirect:true});
if(s.mode==="harass"&&(old.mode!=="harass"||old.redirect))s.redirect=true;
if(s.mode!==old.mode&&contestNotes<24){
++contestNotes;
try{console.log("[P3DEC] "+JSON.stringify([Math.round(now),...contestRow(id,s)]));}catch{}
}
}
function initialTeamSafe(p:mod.Player){return mod.IsPlayerValid(p)?initialTeam(p):0;}
function contestRow(id:number,s:Contest){
return [id,s.side,s.mode,Math.round(s.eta*10)/10,Math.round(s.travel*10)/10,s.alive,s.danger];
}
function contestRedirect(retired:Set<ScoreLife>){
for(const [id,f] of defenseFlags){
const ban=avoidFlags.get(id),s=contests.get(id);
const blocked=ban?.redirect?ban:s?.redirect?s:undefined;
if(!blocked)continue;
blocked.redirect=false;
for(const [key,l] of scoreLives){
if(defenseOrders.has(key)||initialTeamSafe(l.player)!==blocked.side||defenseSide(key,l)!==blocked.side)continue;
const target=mod.GetVariable(mod.ObjectVariable(l.player,AI_TargetPlayerVar));
if(target!=null&&mod.IsType(target,mod.Types.CapturePoint)&&mod.Equals(target,f.point)){
if(defenseCombat(l.player))blocked.redirect=true;
else retired.add(l);
}
}
}
}
function activeContestByPoint(cp:mod.CapturePoint){
if(!contests.size)return false;
try{return contests.get(mod.GetObjId(cp))?.mode;}catch(error){defenseFault("enter",error);return false;}
}
type DefenseFlag = { point:mod.CapturePoint, side:number, since:number, until:number, id:number, lostBy:number, near:number[] };
type DefenseOrder = { command?:string, flag:DefenseFlag, life:ScoreLife, sent:boolean };
const defenseFlags=new Map<number,DefenseFlag>();
const defenseOrders=new Map<number,DefenseOrder>();
const defenseFailed=new Map<number,{life:ScoreLife,until:number}>();
const defenseLoss=new Map<number,DefenseFlag>();
let defenseDue=0,defenseFaults=0,defenseNeedsDistances=false;
function defenseFault(where:string,error:unknown){
++defenseFaults;
if(defenseFaults<=3)try{console.log("[P3DEF] "+where+" "+String(error).slice(0,90));}catch{}
}
function defenseLimit(f:DefenseFlag,now:number){
const c=activeContest(f),side=contestSide(f);
if(!side||c?.mode==="leave"||avoidFlags.get(f.id)?.side===side&&now<avoidFlags.get(f.id)!.until)return 0;
if(!f.side&&!c)return 0;
return defenseLoss.get(side)?.near.includes(f.id)?DEFENSE.focus:c||now<f.until?DEFENSE.count:0;
}
function resetDefense(){
resetContest();
defenseFaults=0;defenseNeedsDistances=false;
defenseLoss.clear(); defenseFlags.clear(); defenseOrders.clear(); defenseFailed.clear(); defenseDue=0;
}
function forgetDefense(id:number){
defenseOrders.delete(id); defenseFailed.delete(id);
}
function defenseOwner(cp:mod.CapturePoint){
let team:mod.Team;
try{team=mod.GetCurrentOwnerTeam(cp);}catch(error){defenseFault("owner",error);return -1;}
if(team==null)return -1;
return mod.Equals(team,mod.GetTeam(1))?1:mod.Equals(team,mod.GetTeam(2))?2:mod.Equals(team,mod.GetTeam(0))?0:-1;
}
function defenseSide(id:number,life:ScoreLife){
const p=life.player,seen=mixSeen.get(id);
if(!seen?.ai||life.held||life.spawnOOB||life.death||scoreLives.get(id)!==life||!mod.IsPlayerValid(p)||
!mod.Equals(seen.p,p)||mod.GetObjId(p)!==id||
mod.GetVariable(mod.ObjectVariable(p,CustomAIPlayerVar))!==true||
mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==true||
!mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)||mod.GetSoldierState(p,mod.SoldierStateBool.IsInVehicle))return 0;
return initialTeam(p);
}
function defenseCombat(p:mod.Player){
return mod.GetVariable(mod.ObjectVariable(p,AI_InActionPlayerVar))===true||
mod.GetVariable(mod.ObjectVariable(p,AI_DefendingPlayerVar))===true;
}
function defenseInterrupt(p:mod.Player){
supportRetire(p,"infantry_combat");
sprintRetire(p,true);
if(!defenseOrders.size)return;
try{
const order=defenseOrders.get(mod.GetObjId(p));
if(order)order.sent=false;
}catch(error){defenseFault("interrupt",error);}
}
function issueDefense(order:DefenseOrder){
const p=order.life.player;
if(defenseCombat(p)||revivePaused(p)){order.sent=false;return;}
const command=contestCommand(order);
if(order.sent&&order.command===command)return;
order.command=command;
order.sent=true;
try{
mod.SetVariable(mod.ObjectVariable(p,AI_TargetPlayerVar),order.flag.point);
if(command==="enter")sprintMoveTo(p,mod.GetObjectPosition(order.flag.point));
else{
sprintRetire(p,true);
if(command==="inside"||command==="outside")mod.AIDefendPositionBehavior(p,mod.GetObjectPosition(p),0,CONTEST.hold);
else mod.AIDefendPositionBehavior(p,mod.GetObjectPosition(order.flag.point),0,30);
}
}catch(error){order.sent=false;defenseFault("order",error);}
}
function keepDefense(p:mod.Player){
if(!DEFENSE.enabled||!defenseOrders.size||readyAttackClosed||!pointHoldRoundActive)return false;
try{
const id=mod.GetObjId(p),o=defenseOrders.get(id);
if(!o)return false;
if(!mod.Equals(o.life.player,p)||defenseSide(id,o.life)!==contestSide(o.flag)||!contestAllowed(o.flag,id)||
!defenseLimit(o.flag,mod.GetMatchTimeElapsed())||defenseOwner(o.flag.point)!==o.flag.side){
defenseOrders.delete(id);return false;
}
issueDefense(o);
return true;
}catch(error){defenseFault("scout",error);return false;}
}
function defenseInitialize(){
resetDefense();
if(mod.GetVariable(EnableCustomAIGlobalVar)!==true||!DEFENSE.enabled)return;
for(const [id,r] of pointHoldRecords)if(r.listed)defenseFlags.set(id,{
point:r.point,side:r.known?r.ownerId??0:0,id,since:-1,until:-1,lostBy:0,near:[]
});
defenseNeedsDistances=true;
try{defenseDistances();}catch(error){defenseFault("init",error);}
}
function defenseDistances(){
for(const f of defenseFlags.values()){
const pos=mod.GetObjectPosition(f.point);
f.near=Array.from(defenseFlags.values()).filter(v=>v!==f)
.map(v=>({id:v.id,d:mod.DistanceBetween(pos,mod.GetObjectPosition(v.point))}))
.sort((a,b)=>a.d-b.d||a.id-b.id).slice(0,2).map(v=>v.id);
}
defenseNeedsDistances=false;
}
function defenseChange(f:DefenseFlag,side:number,now:number,fromEvent=false){
if(side<0||side===f.side)return false;
let lost=f.side;
if(!lost&&side&&fromEvent&&!f.lostBy){
const old=mod.GetPreviousOwnerTeam(f.point);
if(old!=null)lost=mod.Equals(old,mod.GetTeam(1))?1:mod.Equals(old,mod.GetTeam(2))?2:0;
}
if(lost&&lost!==side){defenseLoss.set(lost,f);f.lostBy=lost;}
if(side){
if(defenseLoss.get(side)===f)defenseLoss.delete(side);
f.lostBy=0;
}
defLogOwner(f,side,now);
contestOwnerChange(f,side);
f.side=side; f.since=now; f.until=side?now+DEFENSE.seconds:-1;
return true;
}
function defenseChanged(cp:mod.CapturePoint,captured:boolean){
if(!DEFENSE.enabled||readyAttackClosed||!pointHoldRoundActive||!defenseFlags.size)return;
try{
const f=defenseFlags.get(mod.GetObjId(cp));
if(!f)return;
const now=mod.GetMatchTimeElapsed(),side=defenseOwner(cp);
if(defenseChange(f,side,now,captured))defenseTick(now,true);
}catch(error){defenseFault("capture",error);}
}
function defenseTick(now:number,changed=false){
if(!DEFENSE.enabled||readyAttackClosed||!pointHoldRoundActive||
!defenseFlags.size||(!changed&&now<defenseDue))return;
defenseDue=now+2;
try{
if(defenseNeedsDistances)defenseDistances();
defensePass(now,changed);
}catch(error){defenseFault("tick",error);}
}
function defensePass(now:number,changed:boolean){
const available=new Map<DefenseFlag,number>();
for(const [id,f] of defenseFlags){
const r=pointHoldRecords.get(id);
if(!r?.listed)continue;
f.point=r.point;
if(!changed&&r.known&&r.ownerId!==undefined&&holdState.lastTicketBleedOwnershipReadTime>=f.since)defenseChange(f,r.ownerId,now);
}
contestTick(now);
for(const f of Array.from(defenseFlags.values()).sort((a,b)=>defenseLimit(b,now)-defenseLimit(a,now)||a.id-b.id)){
const quota=defenseLimit(f,now);
if(quota&&pointHoldRecords.get(f.id)?.listed){
available.set(f,quota);
if(now<f.until)defenseDue=Math.min(defenseDue,f.until);
}
}
const retired=new Set<ScoreLife>();
for(const [id,o] of defenseOrders){
const free=available.get(o.flag),side=defenseSide(id,o.life);
if(!free||!side||side!==contestSide(o.flag)||!contestAllowed(o.flag,id)){
defenseOrders.delete(id);
if(side&&(o.sent||avoidFlags.get(o.flag.id)?.side===side))retired.add(o.life);
}else{
available.set(o.flag,free-1);issueDefense(o);
}
}
for(const [id,last] of defenseFailed)if(now>=last.until||scoreLives.get(id)!==last.life)defenseFailed.delete(id);
const add=(id:number,life:ScoreLife,f:DefenseFlag)=>{
const previous=defenseOrders.get(id);
if(previous)available.set(previous.flag,(available.get(previous.flag)??0)+1);
const order={flag:f,life,sent:false};
defenseOrders.set(id,order);retired.delete(life);
available.set(f,available.get(f)!-1);
issueDefense(order);
};
for(const priority of [true,false]){
const focus=(f:DefenseFlag)=>defenseLoss.get(contestSide(f))?.near.includes(f.id)===true;
for(const [f,free] of available){
if(!free||focus(f)!==priority)continue;
const here=mod.GetPlayersOnPoint(f.point);
for(let i=0,n=mod.CountOf(here);i<n&&available.get(f);i++){
const p=mod.ValueInArray(here,i) as mod.Player;
if(!mod.IsPlayerValid(p))continue;
const id=mod.GetObjId(p),life=scoreLives.get(id);
if(!life||defenseOrders.has(id)||defenseFailed.has(id)||!mod.Equals(p,life.player)||!contestAllowed(f,id)||defenseSide(id,life)!==contestSide(f))continue;
add(id,life,f);
}
}
if(Array.from(available).some(([f,n])=>n>0&&focus(f)===priority)){
const pool:{id:number,life:ScoreLife,side:number,taken:number,pos:mod.Vector}[]=[];
for(const [id,life] of scoreLives){
const o=defenseOrders.get(id);
if(defenseFailed.has(id)||o&&(!priority||focus(o.flag)))continue;
const side=defenseSide(id,life);
if(side&&!defenseCombat(life.player))pool.push({id,life,side,taken:o?1:0,pos:mod.GetObjectPosition(life.player)});
}
for(const [f,free] of available){
if(!free||focus(f)!==priority)continue;
const pos=mod.GetObjectPosition(f.point);
const candidates=pool.filter(b=>b.side===contestSide(f)&&contestAllowed(f,b.id)&&(!defenseOrders.has(b.id)||priority&&!focus(defenseOrders.get(b.id)!.flag)))
.map(b=>({...b,d:mod.DistanceBetween(b.pos,pos)})).filter(b=>b.d<550).sort((a,b)=>a.taken-b.taken||a.d-b.d||a.id-b.id);
for(const b of candidates.slice(0,free))add(b.id,b.life,f);
}
}
}
contestRedirect(retired);
for(const life of retired)if(!defenseCombat(life.player))void AI_Scouting(life.player,{eventPlayer:life.player}).catch(error=>defenseFault("release",error));
}
function defenseSnapshot(now:number,live:Set<number>){
const flags=[];
for(const f of defenseFlags.values()){
const quota=defenseLimit(f,now);
let assigned=0,active=0,inside=0,localAI=0;
for(const [id,o] of defenseOrders)if(o.flag===f){
++assigned;
if(live.has(id)&&scoreLives.get(id)===o.life)++active;
}
if(pointHoldRecords.get(f.id)?.listed&&contestSide(f)){
const here=mod.GetPlayersOnPoint(f.point),seen=new Set<number>();
for(let i=0,n=mod.CountOf(here);i<n;i++){
const p=mod.ValueInArray(here,i) as mod.Player;
if(!mod.IsPlayerValid(p))continue;
const id=mod.GetObjId(p);
if(!live.has(id)||seen.has(id)||initialTeam(p)!==contestSide(f))continue;
seen.add(id);++localAI;
if(defenseOrders.get(id)?.flag===f)++inside;
}
}
flags.push([f.id,f.side,quota,assigned,active,inside,localAI]);
}
return {dec:Array.from(contests).filter(([,s])=>s.mode).map(([id,s])=>contestRow(id,s)),faults:defenseFaults,lost:[defenseLoss.get(1)?.id??0,defenseLoss.get(2)?.id??0],flags};
}
const P3_AI_CAP = 40;
const P3_ROSTER_TARGET = 64;
function rosterGoal(humans:number){return Math.min(P3_ROSTER_TARGET,humans+P3_AI_CAP);}
function rosterAI(p:mod.Player,id:number):boolean|undefined{
const m=mixSeen.get(id);
if(m?.ai&&mod.Equals(m.p,p))return true;
if(mod.GetVariable(mod.ObjectVariable(p,CustomAIPlayerVar))===true)return true;
if(m?.ai===false&&mod.Equals(m.p,p)&&!classMembers.get(id)?.spawned)return false;
return undefined;
}
let aiQuotaPauseUntil = 0;
let classSerial = 0;
type ClassRequest = { serial:number; side:number; slot:number; until:number; id?:number };
type ClassMember = { firstSeen:number; player:mod.Player; spawned:boolean; slot?:number; awaitRoster?:number; settled:boolean };
const classMembers = new Map<number,ClassMember>();
const classRequests:ClassRequest[] = [];
function resetClassMix() {
supportReset();
sprintReset();
resetEngineerGear();
resetDefense();
mixReset();
aiQuotaPauseUntil=0;
classSerial = 0;
classMembers.clear();
classRequests.length = 0;
}
function dropClassMember(id:number) {
sprintNav.delete(id);
engineerGearLives.delete(id);
classMembers.delete(id);
for (let i=classRequests.length-1;i>=0;i--) if (classRequests[i].id===id) classRequests.splice(i,1);
}
function expireClassRequests(now:number) {
for (let i=classRequests.length-1;i>=0;i--) if (classRequests[i].until<=now) classRequests.splice(i,1);
}
function classList() {
const c=mod.SoldierClass;
return [c.Assault,c.Engineer,c.Support,c.Recon];
}
function recordClassEvent(player:mod.Player, spawner?:mod.Spawner) {
if (readyAttackClosed || !mod.IsPlayerValid(player)) return;
const id=mod.GetObjId(player);
if (!Number.isInteger(id) || id<0) return;
let member=classMembers.get(id);
if (member && !mod.Equals(member.player,player)) { dropClassMember(id); member=undefined; }
if (!member) member={firstSeen:classSerial,player,spawned:false,settled:false};
if (spawner!==undefined) {
const source=mod.GetObjId(spawner);
if (source!==901 && source!==902) return;
if(!member.spawned)member.awaitRoster=mod.GetMatchTimeElapsed()+4;
member.spawned=true;
} else {
const observedAI=mod.GetSoldierState(player,mod.SoldierStateBool.IsAISoldier);
if (observedAI!==true) {
mixObserve(player,observedAI,-1);
dropClassMember(id);
return;
}
const slot=classList().findIndex(c=>mod.IsSoldierClass(player,c)===true);
mixObserve(player,true,slot);
if (slot>=0) member.slot=slot;
if (mod.GetVariable(mod.ObjectVariable(player,CustomAIPlayerVar))===true) member.spawned=true;
}
classMembers.set(id,member);
if (!member.spawned || member.settled) return;
settleClassMember(id,member);
}
function settleClassMember(id:number,member:ClassMember) {
const side=initialTeam(member.player);
if (side!==1 && side!==2) return;
expireClassRequests(mod.GetMatchTimeElapsed());
const bound=classRequests.findIndex(q=>q.id===id);
if (member.slot===undefined) {
if (bound<0) {
const request=classRequests.find(q=>q.serial<=member.firstSeen && q.side===side && q.id===undefined);
if (request) request.id=id;
}
return;
}
const exact=classRequests.findIndex(q=>q.serial<=member.firstSeen && q.side===side && q.slot===member.slot && (bound>=0 || q.id===undefined));
if (bound>=0 && classRequests[bound].slot!==member.slot && exact>=0) {
classRequests[bound].id=classRequests[exact].id;
classRequests.splice(exact,1);
} else if (bound>=0) classRequests.splice(bound,1);
else if (exact>=0) classRequests.splice(exact,1);
member.settled=true;
}
function spawnClassAI(spawner:mod.Spawner,uniform:mod.AIVariation,name:mod.Message,team:mod.Team) {
if (readyAttackClosed) return;
const side=mod.Equals(team,mod.GetTeam(1)) ? 1 : mod.Equals(team,mod.GetTeam(2)) ? 2 : 0;
const now=mod.GetMatchTimeElapsed();
expireClassRequests(now);
const count=[0,0,0,0];
for (const [id,m] of classMembers) {
if (!mod.IsPlayerValid(m.player)) { dropClassMember(id); continue; }
if (m.spawned && !m.settled && m.slot!==undefined) settleClassMember(id,m);
if (m.spawned && m.settled && m.slot!==undefined && initialTeam(m.player)===side) count[m.slot]++;
}
for (const q of classRequests) if (q.side===side) count[q.slot]++;
const w=AI_CLASS_WEIGHTS;
const weights=[w.Assault,w.Engineer,w.Support,w.Recon].map(n=>Number.isFinite(n)&&n>0?n:0);
if (!weights.some(n=>n>0)) weights.fill(1);
const total=weights.reduce((a,b)=>a+b,0), next=count.reduce((a,b)=>a+b,1);
let best=-Infinity,slot=0;
for (let i=0;i<4;i++) {
const deficit=next*weights[i]-count[i]*total;
if (weights[i]>0 && deficit>best) {best=deficit;slot=i;}
}
const request:ClassRequest={serial:++classSerial,side,slot,until:now+4};
classRequests.push(request);
try { mod.SpawnAIFromAISpawner(spawner,classList()[slot],uniform,name,team); }
catch(error) {
const i=classRequests.indexOf(request);
if(i>=0)classRequests.splice(i,1);
const fault=error as {name?:unknown;message?:unknown;code?:unknown}|null;
if(error==='OutOfAISpawnQuota'||fault?.code==='OutOfAISpawnQuota'||
fault?.name==='OutOfAISpawnQuota'||fault?.message==='OutOfAISpawnQuota'){
aiQuotaPauseUntil=now+4;
return false;
}
throw error;
}
return true;
}
type InitialSlot = { origin?:string; done?:boolean; reason?:string; late?: boolean; manual?: boolean; veto?: boolean; confirmedAI?:boolean; source?:number; ackTime?:number; id: number; player: mod.Player; target: number; phase: 'queued' | 'ready' | 'running' | 'requested' | 'ack' | 'sent' };
type ScoreLife = { player:mod.Player; held:boolean; point?:number; death?:object; spawnOOB?:boolean; ticketAI?:boolean; pendingTicketRelease?:{side:number} };
const scoreLives=new Map<number,ScoreLife>();
function scoreLife(player:mod.Player) {
if(!mod.IsPlayerValid(player))return;
const life=scoreLives.get(mod.GetObjId(player));
return life && mod.Equals(life.player,player) ? life : undefined;
}
function scorePair(info:any) {
return !!mod.GetVariable(GameOngoingGlobalVar) && info.eventPlayer!=null && info.eventOtherPlayer!=null &&
mod.IsPlayerValid(info.eventPlayer) && mod.IsPlayerValid(info.eventOtherPlayer);
}
const initialSlots = new Map<number, InitialSlot>();
const manualSlots = new Map<number, InitialSlot>();
const enrolledIds = new Set<number>();
const lateSlots = new Map<number,InitialSlot>();
let startRosterKnown=false;
const earlyLife=new Map<number,mod.Player|null>();
function rememberFirstLife(p:mod.Player,deploy:boolean) {
if(!initialStarted||!startRosterKnown)return;
try{
const id=mod.GetObjId(p);
if(enrolledIds.has(id))return;
if(collectingRoster){openingMember(p,"life_first",true);return;}
earlyLife.set(id,deploy&&!earlyLife.has(id)?p:null);
}catch { /* unknown identity is never admitted here */ }
}
function admitLate(player:mod.Player) {
if (!initialStarted || !startRosterKnown) return;
try {
if(!mod.IsPlayerValid(player))return;
const id=mod.GetObjId(player);
if(!Number.isInteger(id)||id<0||enrolledIds.has(id))return;
if(collectingRoster){openingMember(player,"join");return;}
enrolledIds.add(id);
const early=earlyLife.get(id);earlyLife.delete(id);
if(early===null||activeMove(id)||mod.GetVariable(mod.ObjectVariable(player,CustomAIPlayerVar))===true)return;
const slot:InitialSlot={id,player,target:0,late:true,phase:'queued',origin:early===undefined?"join_first":"deploy_first",source:initialTeam(player)};
if(mod.GetVariable(mod.ObjectVariable(player,CustomAIPlayerVar))!==true)teamRecord(slot,"admit","outside_window");
if(early!==undefined){
if(!mod.Equals(early,player))return;
slot.phase='ready';
}
lateSlots.set(id,slot);
if(early!==undefined)void decideLate(slot);
} catch { /* No automatic move on an ambiguous join. */ }
}
function lateTarget(slot:InitialSlot,source:number):number {
const roster=mod.AllPlayers(),seen=new Set<number>();
const counts=[0,0,0];
const possible=[0,0,0];
let self=false;
for(let i=0,n=mod.CountOf(roster);i<n;i++){
const p=mod.ValueInArray(roster,i) as mod.Player;
if(!mod.IsPlayerValid(p))continue;
const id=mod.GetObjId(p);
if(!Number.isInteger(id)||id<0||seen.has(id))continue;
seen.add(id);
if(id===slot.id){
if(!mod.Equals(p,slot.player)||initialTeam(p)!==source)return 0;
self=true;counts[source]++;continue;
}
const move=activeMove(id);
if(move&&!move.veto&&move.confirmedAI===false&&move.target&&sameInitialLife(move)&&mod.Equals(move.player,p)){
counts[move.target]++;continue;
}
const human=initialHuman(p);
if(human===false)continue;
const team=initialTeam(p);
if(!team){
possible[1]++;possible[2]++;
}else if(human===undefined) possible[team]++;
else counts[team]++;
}
if(!self)return 0;
for(const store of [initialSlots,manualSlots,lateSlots]){
for(const move of store.values()){
if(!seen.has(move.id)&&!move.veto&&move.confirmedAI===false&&move.target&&sameInitialLife(move)){
counts[move.target]++;seen.add(move.id);
}
}
}
const opposite=3-source;
const gap=counts[source]-counts[opposite];
const minGap=gap-possible[opposite],maxGap=gap+possible[source];
if(minGap>=1)return opposite;
if(maxGap<=0)return source;
return 0;
}
async function decideLate(slot:InitialSlot) {
try {
await mod.Wait(1);
let stable=0,last=0;
for(let i=0;i<56;i++){
await mod.Wait(0.25);
if(lateSlots.get(slot.id)!==slot || !initialStarted || !mod.IsPlayerValid(slot.player) ||
mod.GetObjId(slot.player)!==slot.id)return;
const human=initialHuman(slot.player);
if(human===false)return;
const source=initialTeam(slot.player);
if(!source || human!==true || mod.GetVariable(GameOngoingGlobalVar)!==true ||
mod.GetVariable(mod.ObjectVariable(slot.player,RuntimeSoldierAvailablePlayerVar))!==true ||
mod.GetSoldierState(slot.player,mod.SoldierStateBool.IsAlive)!==true){
stable=0;continue;
}
stable=last===source?stable+1:1;last=source;
if(stable<3 || !canMoveNow(slot.id,false) || Array.from(initialSlots.values()).some(m=>!m.target))continue;
const target=lateTarget(slot,source);
if(!target)continue;
slot.source=source;
if(target===source){slot.target=source;teamRecord(slot,"result","balance_keep",source);return;}
slot.target=target;
slot.phase='running';
await assignInitial(slot);
return;
}
} catch { /* No assignment on unverifiable state. */ }
finally { if(lateSlots.get(slot.id)===slot){teamRecord(slot,"result","expired_or_invalid",initialTeam(slot.player));lateSlots.delete(slot.id);} }
}
function activeMove(id:number) {
return manualSlots.get(id) ?? lateSlots.get(id) ?? initialSlots.get(id);
}
function interruptInitial(player:mod.Player) {
if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
const id = mod.GetObjId(player);
const slot = lateSlots.get(id) ?? initialSlots.get(id);
if (slot?.phase === 'requested' || slot?.phase === 'ack' || slot?.phase === 'sent') {
slot.veto = true;
} else {teamCancel(id,"manual");initialSlots.delete(id);lateSlots.delete(id);}
}
const movedHud = new Map<number,InitialSlot>();
function moveLog(id:number,event:string,detail:object={}) {
try {console.log('[P3MOVE] '+JSON.stringify({t:mod.GetMatchTimeElapsed(),id,event,...detail}));}catch{}
}
function refreshMoveHud(slot:InitialSlot,reason:string) {
if(readyAttackClosed||!mod.GetVariable(GameOngoingGlobalVar))return;
try {
mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
if(mod.GetVariable(EnableHeaderUIGlobalVar))mod.SetAllObjectivesUIEnabled(true);
moveLog(slot.id,"hud",{reason});
}catch{moveLog(slot.id,"hud_error",{reason});}
}
async function movedDeployment(player:mod.Player){
if(!movedHud.size)return;
try{
const id=mod.GetObjId(player),slot=movedHud.get(id);
if(!slot)return;
movedHud.delete(id);
if(!mod.Equals(slot.player,player)||initialHuman(player)!==true)return;
const epoch=initialEpoch,life=scoreLife(player);
if(!life)return;
await mod.Wait(0.5);
if(epoch!==initialEpoch||readyAttackClosed||life!==scoreLife(player)||life.death||life.held||activeMove(id))return;
const side=initialTeam(player);
moveLog(id,"deploy",{side,target:slot.target});
if(side===slot.target)refreshMoveHud(slot,"deploy");
}catch{}
}
async function manualTeamSwitch(player:mod.Player) {
try {
if (mod.GetVariable(GameOngoingGlobalVar) !== true || initialHuman(player) !== true) return;
const id = mod.GetObjId(player);
if (!Number.isInteger(id) || id < 0 || activeMove(id) ||
mod.GetVariable(mod.ObjectVariable(player,RuntimeSoldierAvailablePlayerVar)) !== true ||
mod.GetSoldierState(player,mod.SoldierStateBool.IsAlive) !== true) return;
const from = initialTeam(player);
if (!from) return;
const target = 3-from;
const own = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(from),TeamScoreTeamVar));
const other = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(target),TeamScoreTeamVar));
const allow=Number.isFinite(own)&&Number.isFinite(other)&&own>other;
moveLog(id,"E",{from,target,own,other,allow});
if (!allow) return;
const slot: InitialSlot = {id,player,target,phase:'running',manual:true};
manualSlots.set(id,slot);
try{
for(let k=0;k<21&&!canMoveNow(id,false);k++){
await mod.Wait(.25);
if(manualSlots.get(id)!==slot||!currentInitial(slot)||initialTeam(player)!==from||
mod.GetVariable(mod.ObjectVariable(player,RuntimeSoldierAvailablePlayerVar))!==true||
mod.GetSoldierState(player,mod.SoldierStateBool.IsAlive)!==true)return;
}
if(!canMoveNow(id,false)){moveLog(id,"joining_timeout");return;}
await assignInitial(slot);
}finally{if(manualSlots.get(id)===slot)manualSlots.delete(id);}
} catch { /* No speculative move on missing player or team state. */ }
}
let initialStarted = false;
let initialDispatched = false;
let initialEpoch = 0;
let readyAttackClosed = false;
function initialHuman(player: mod.Player): boolean | undefined {
try {
if (!mod.IsPlayerValid(player) ||
mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)) === true) return false;
const ai = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
return ai === true ? false : ai === false ? true : undefined;
} catch { return undefined; }
}
function cancelInitial(player: mod.Player) {
if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
try { const id = mod.GetObjId(player); teamCancel(id,"life_or_join_changed"); initialSlots.delete(id); manualSlots.delete(id); lateSlots.delete(id); }
catch { initialSlots.clear(); manualSlots.clear(); lateSlots.clear(); }
}
function initialDeath(player: mod.Player) {
if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
let replay = false;
try {
const slot = activeMove(mod.GetObjId(player));
if(slot?.manual)moveLog(slot.id,"death",{phase:slot.phase});
replay = slot?.phase === 'ack' && sameInitialLife(slot) && mod.Equals(slot.player,player);
} catch { /* uncertain identity: cancel only */ }
cancelInitial(player);
if (replay&&mod.IsPlayerValid(player)) OnPlayerUndeploy_Death_Update(undefined,{eventPlayer:player,replay:true});
}
function initialDeployment(player: mod.Player) {
if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
try {
if (!mod.IsPlayerValid(player)) return;
const slot = activeMove(mod.GetObjId(player));
if (!slot || !mod.Equals(slot.player,player)) return;
if (slot.late && slot.phase === 'queued' && initialHuman(player) !== false) {
slot.phase = 'ready';
if(slot.late)void decideLate(slot);
return;
}
} catch { return; /* unknown actor: do not cancel by ID */ }
cancelInitial(player);
}
const OPEN_ROSTER_SECONDS=15;
const OPEN_SETTLE=2, JOIN_SETTLE=5;
const seenAt=new Map<number,number>(),joinAt=new Map<number,number>();
const deploymentAudit=new Map<number,InitialSlot>();
function teamTime():number {
try{return mod.GetMatchTimeElapsed();}catch{return NaN;}
}
function canMoveNow(id:number,opening:boolean){
const t=(opening?seenAt:joinAt).get(id);
return t===undefined || teamTime()-t>=(opening?OPEN_SETTLE:JOIN_SETTLE);
}
function firstTeamRead(p:mod.Player){
if(!deploymentAudit.size || !mod.IsPlayerValid(p))return;
const id=mod.GetObjId(p),q=deploymentAudit.get(id);
if(!q||!mod.Equals(p,q.player))return;
deploymentAudit.delete(id);
const actual=initialTeam(p);
teamRecord(q,"deploy",!actual?"unknown":actual===q.target?"matched":"changed",actual);
}
let collectingRoster=false;
const leftOpening=new Set<number>();
function teamRecord(slot:InitialSlot,event:string,why:string,actual=0){
if(slot.manual||(slot.done&&event!=="deploy"))return;
if(event==="result")slot.done=true;
try{
console.log("[P3TEAM] "+JSON.stringify({t:mod.GetMatchTimeElapsed(),id:slot.id,kind:slot.late?"late":"initial",origin:slot.origin,event,why,from:slot.source??0,to:slot.target,actual}));
}catch{}
}
function teamCancel(id:number,why:string){
const q=initialSlots.get(id)??lateSlots.get(id);
if(q)teamRecord(q,"result",why);
}
function openingMember(p:mod.Player,origin:string,deployed=false){
if(!mod.IsPlayerValid(p))return;
const id=mod.GetObjId(p);
if(!Number.isInteger(id)||id<0||enrolledIds.has(id))return;
if(leftOpening.has(id)&&origin==="scan")return;
seenAt.set(id,teamTime());
enrolledIds.add(id);
if(initialHuman(p)===false||activeMove(id))return;
const slot:InitialSlot={id,player:p,target:0,phase:"queued",origin,source:initialTeam(p)};
if(deployed){teamRecord(slot,"result","already_deployed",slot.source);return;}
initialSlots.set(id,slot);
}
function scanOpening(origin:string){
try{
const roster=mod.AllPlayers(),n=mod.CountOf(roster);
for(let i=0;i<n;i++)try{openingMember(mod.ValueInArray(roster,i) as mod.Player,origin);}catch{}
startRosterKnown=true;
}catch{}
}
function takeInitialRoster(){
if(initialStarted)return;
initialStarted=true;preOpen=false;startRosterKnown=true;collectingRoster=true;leftOpening.clear();
scanOpening("start");
}
function closeOpening(){
collectingRoster=false;
for(const slot of initialSlots.values())teamRecord(slot,"result",slot.reason??"ineligible_or_solo",initialTeam(slot.player));
initialSlots.clear();leftOpening.clear();
}
function sameInitialLife(slot: InitialSlot): boolean {
return activeMove(slot.id)===slot && mod.GetVariable(GameOngoingGlobalVar)===true &&
typeof slot.confirmedAI==='boolean' && mod.IsPlayerValid(slot.player) &&
mod.GetObjId(slot.player)===slot.id &&
(slot.confirmedAI || mod.GetVariable(mod.ObjectVariable(slot.player,CustomAIPlayerVar))!==true);
}
function currentInitial(slot: InitialSlot): boolean {
return activeMove(slot.id) === slot && mod.GetVariable(GameOngoingGlobalVar) === true &&
initialHuman(slot.player) === true && mod.GetObjId(slot.player) === slot.id;
}
function initialTeam(player: mod.Player): number {
try {
const team = mod.GetTeam(player);
if (team == null) return 0;
if (mod.Equals(team,mod.GetTeam(1))) return 1;
if (mod.Equals(team,mod.GetTeam(2))) return 2;
} catch { return 0; }
return 0;
}
function initialUndeployed(player: mod.Player): boolean {
if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return false;
try {
const slot = activeMove(mod.GetObjId(player));
if (slot?.phase === 'ack' && sameInitialLife(slot) && mod.Equals(slot.player,player)) return true;
if (slot && slot.phase === 'requested' && sameInitialLife(slot) && mod.Equals(slot.player,player)) {
slot.phase = 'ack';
if (slot.manual) {
try { mod.SetVariable(mod.ObjectVariable(player,InvisibleWallTriggeredPlayerVar),false);
DisableOutOfBounds({eventPlayer:player}); } catch { slot.veto = true; }
}
slot.ackTime=mod.GetMatchTimeElapsed();
if(slot.manual)moveLog(slot.id,"ack",{veto:!!slot.veto});
return true;
}
} catch { /* fall through to the original P3 handler */ }
cancelInitial(player);
return false;
}
async function assignInitial(slot: InitialSlot) {
const store = slot.manual ? manualSlots : slot.late ? lateSlots : initialSlots;
try {
const player = slot.player;
let source = 0;
for (let i=0; i<=8; ++i) {
if (!currentInitial(slot)) return;
source = initialTeam(player);
if (source !== 0) break;
if (slot.manual || slot.late) return;
if (i === 8) return;
await mod.Wait(0.25);
}
if (!source || source === slot.target || !canMoveNow(slot.id,false)) return;
const alive = mod.GetSoldierState(player,mod.SoldierStateBool.IsAlive);
if (alive === true) {
if (!currentInitial(slot) || initialTeam(player)!==source) return;
if(mod.GetVariable(mod.ObjectVariable(player,RuntimeSoldierAvailablePlayerVar))!==true)return;
slot.source=source;
slot.confirmedAI=false;
slot.phase='requested';
const requestTime=mod.GetMatchTimeElapsed();
if(slot.manual)moveLog(slot.id,"request");
mod.UndeployPlayer(player);
const ackLimit=slot.manual?2:0.6;
for(let i=0;i<(slot.manual?24:5);i++){
if(!sameInitialLife(slot))return;
if(store.get(slot.id)?.phase==='ack')break;
if(slot.manual&&mod.GetMatchTimeElapsed()-requestTime>ackLimit)break;
await mod.Wait(0.1);
}
if(!sameInitialLife(slot)||store.get(slot.id)?.phase!=='ack'||slot.ackTime===undefined||
!(slot.ackTime>=requestTime&&slot.ackTime-requestTime<=ackLimit)){
if(slot.manual)moveLog(slot.id,"expired",{requestTime,ack:slot.ackTime});
return;
}
await mod.Wait(0.5);
if(!sameInitialLife(slot)||store.get(slot.id)?.phase!=='ack')return;
const delta=mod.GetMatchTimeElapsed()-slot.ackTime;
const marker=mod.GetVariable(mod.ObjectVariable(player,RuntimeSoldierAvailablePlayerVar));
const actual=initialTeam(player);
const target=mod.GetTeam(slot.target);
const why=!(delta>=0&&delta<=1.1)?'expired':marker!==false?'marker':actual!==source?'source_changed':target==null?'target_null':'pass';
if(slot.veto||why!=='pass'||!sameInitialLife(slot)||initialTeam(player)!==source){
if(slot.manual)moveLog(slot.id,"abort",{why,veto:!!slot.veto,delta,actual});
return;
}
slot.phase='sent';
if(slot.manual){
movedHud.set(slot.id,slot);
moveLog(slot.id,"set",{source,target:slot.target,delta});
}
if(slot.late){deploymentAudit.set(slot.id,slot);teamRecord(slot,"set","balance",source);}
mod.SetTeam(player,target);
for(let n=0;n<=4;n++){
if(!sameInitialLife(slot))return;
const after=initialTeam(player);
if((slot.manual&&after===slot.target)||n===4){
if(slot.late)teamRecord(slot,"result",after===slot.target?"confirmed":"unconfirmed",after);
if(slot.manual){
moveLog(slot.id,"verify",{after,target:slot.target});
if(after===slot.target)refreshMoveHud(slot,"verify");
}
return;
}
await mod.Wait(0.25);
}
}
} catch { if(slot.late)teamRecord(slot,"result","exception",initialTeam(slot.player));if(slot.manual)moveLog(slot.id,"exception",{phase:slot.phase}); }
finally { if(store.get(slot.id)===slot){if(slot.late)teamRecord(slot,"result","abort_"+slot.phase,initialTeam(slot.player));store.delete(slot.id);} }
}
let preOpen=false;
function preValid(slot:InitialSlot,epoch:number):boolean {
return !preOpen && epoch===initialEpoch && initialStarted && initialSlots.get(slot.id)===slot &&
mod.IsPlayerValid(slot.player) && mod.GetObjId(slot.player)===slot.id &&
mod.GetVariable(mod.ObjectVariable(slot.player,RuntimeSoldierAvailablePlayerVar))!==true;
}
async function dispatchInitial(epoch:number) {
const stable=new Map<number,number>(),sides=new Map<number,number>();
if(!initialStarted||initialDispatched||preOpen||initialEpoch!==epoch)return;
initialDispatched=true;
for(let step=0;step<=8;step++){
if(epoch!==initialEpoch||initialSlots.size<2)return;
let ready=0;
for(const slot of initialSlots.values()){
try{
if(!preValid(slot,epoch)){teamRecord(slot,"result","invalid_or_deployed");initialSlots.delete(slot.id);continue;}
const human=initialHuman(slot.player);
const side=initialTeam(slot.player);
const alive=human===true?mod.GetSoldierState(slot.player,mod.SoldierStateBool.IsAlive):undefined;
const n=human===true&&side!==0&&alive===false?(sides.get(slot.id)===side?(stable.get(slot.id)??0)+1:1):0;
sides.set(slot.id,side);stable.set(slot.id,n);
slot.reason=n>=3?"solo":"unstable";
if(human===false)initialSlots.delete(slot.id);
else if(n>=3&&canMoveNow(slot.id,true))ready++;
else if(n>=3)slot.reason="joining";
}catch{stable.delete(slot.id);/* fail closed */}
}
if(ready===initialSlots.size||step===8)break;
await mod.Wait(0.25);
}
if(epoch!==initialEpoch)return;
const slots=Array.from(initialSlots.values()).filter(x=>(stable.get(x.id)??0)>=3&&canMoveNow(x.id,true));
if(slots.length<2)return;
for(let i=slots.length-1;i>0;i--){
const j=Math.floor(Math.random()*(i+1));
const tmp=slots[i];slots[i]=slots[j];slots[j]=tmp;
}
const first=Math.random()<0.5?1:2;
if(slots.length>=3){
const same=slots.filter((q,i)=>sides.get(q.id)===(i%2===0?first:3-first)).length;
if(same===0||same===slots.length){
const a=2*Math.floor(Math.random()*Math.ceil(slots.length/2));
const b=1+2*Math.floor(Math.random()*Math.floor(slots.length/2));
const tmp=slots[a];slots[a]=slots[b];slots[b]=tmp;
}
}
const pending:InitialSlot[]=[];
for(let i=0;i<slots.length;i++){
const slot=slots[i];
try{
slot.reason="changed_before_assignment";
if(!preValid(slot,epoch)||initialHuman(slot.player)!==true||
mod.GetSoldierState(slot.player,mod.SoldierStateBool.IsAlive)!==false)continue;
const source=initialTeam(slot.player);
if(!source||source!==sides.get(slot.id)||!canMoveNow(slot.id,true))continue;
slot.source=source;slot.target=i%2===0?first:3-first;
deploymentAudit.set(slot.id,slot);
if(slot.target===source){pending.push(slot);continue;}
const target=mod.GetTeam(slot.target);
if(target==null){slot.reason="target_invalid";continue;}
slot.phase='sent';
teamRecord(slot,"set","shuffle",source);
mod.SetTeam(slot.player,target);
slot.reason="confirmation_interrupted";pending.push(slot);
}catch{teamRecord(slot,"result","exception",initialTeam(slot.player));}
}
for(let i=0;i<=4&&pending.length;i++){
if(epoch!==initialEpoch)return;
for(let j=pending.length-1;j>=0;j--){
const slot=pending[j];
let actual=0;
try{actual=preValid(slot,epoch)?initialTeam(slot.player):0;}catch{}
if(i===0&&actual===slot.target)slot.reason="matched_early";
if(i===4||initialSlots.get(slot.id)!==slot){
const result=actual===slot.target?(slot.target===slot.source?"shuffle_keep":"confirmed"):
slot.reason==="matched_early"&&actual?"overwritten":"unconfirmed";
teamRecord(slot,"result",result,actual);
pending.splice(j,1);
}
}
if(i<4&&pending.length)await mod.Wait(0.25);
}
}
async function openAfterShuffle(epoch:number){
try{
openingHudBegin(epoch);
await mod.Wait(2);
for(let sec=2;sec<=OPEN_ROSTER_SECONDS;sec++){
if(epoch!==initialEpoch||!initialStarted)return;
scanOpening("scan");
openingHudStep(epoch,sec);
if(sec<OPEN_ROSTER_SECONDS)await mod.Wait(1);
}
collectingRoster=false;
try{console.log("[P3TEAM-WINDOW] "+JSON.stringify({t:mod.GetMatchTimeElapsed(),seconds:OPEN_ROSTER_SECONDS,registered:enrolledIds.size,candidates:initialSlots.size}));}catch{}
await dispatchInitial(epoch);
} catch { /* fail closed */ }
finally {
if(epoch===initialEpoch&&!preOpen){
closeOpening();
preOpen=true;
try{mod.EnableAllPlayerDeploy(true);}finally{openingHudEnd(epoch);}
}
}
}
const AMMO_RESUPPLY_INTERACT_ID = 2000;
const AMMO_RESUPPLY_COOLDOWN_SECONDS = 60;
const AMMO_RESUPPLY_NOTICE_SECONDS = 2.5;
const AMMO_DIRECT_REFILL_AMOUNT = 999;
const AMMO_RESUPPLY_VFX_IDS = [2300, 2301, 2302, 2303, 2304, 2305];
const AMMO_MAG_REFILL_SLOTS = [
mod.InventorySlots.PrimaryWeapon,
mod.InventorySlots.SecondaryWeapon,
mod.InventorySlots.GadgetOne,
mod.InventorySlots.GadgetTwo,
mod.InventorySlots.Throwable,
];
const ammoResupplyLastUsedByPlayerId = new Map<number, number>();
function enableAmmoResupplyVFX() {
for (const vfxId of AMMO_RESUPPLY_VFX_IDS) {
try {
const vfx = mod.GetVFX(vfxId);
if (vfx !== undefined && vfx !== null && mod.IsValid(vfx)) mod.EnableVFX(vfx, true);
} catch (_error) {
void _error;
}
}
}
async function resupplyPlayerAmmo(player: mod.Player) {
if (!mod.IsPlayerValid(player)) return;
if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier)) return;
const playerId = mod.GetObjId(player);
const now = mod.GetMatchTimeElapsed();
const lastUsed = ammoResupplyLastUsedByPlayerId.get(playerId);
if (lastUsed !== undefined && now - lastUsed < AMMO_RESUPPLY_COOLDOWN_SECONDS) {
const remaining = Math.ceil(AMMO_RESUPPLY_COOLDOWN_SECONDS - (now - lastUsed));
miniNote(player,"s323",AMMO_RESUPPLY_NOTICE_SECONDS,remaining);
return;
}
ammoResupplyLastUsedByPlayerId.set(playerId, now);
for (const slot of AMMO_MAG_REFILL_SLOTS) {
try {
mod.SetInventoryMagazineAmmo(player, slot, AMMO_DIRECT_REFILL_AMOUNT);
} catch (_error) {
void _error;
}
}
miniNote(player,"s324",AMMO_RESUPPLY_NOTICE_SECONDS);
}
function numberOrZero(value: any): number {
if (value === undefined || value === null) return 0;
return mod.IsType(value,mod.Types.Number) ? value : 0;
}
function getPlayerCounter(player: any, variable: number): number {
const variableRef = mod.ObjectVariable(player,variable);
const value = mod.GetVariable(variableRef);
if (value === undefined || value === null) {
mod.SetVariable(variableRef,0);
return 0;
}
if (mod.IsType(value,mod.Types.Number)) return value;
mod.SetVariable(variableRef,0);
return 0;
}
function valueInArrayIfPresent(values: any, index: number): any {
if (values === undefined || values === null || !Number.isInteger(index) || index < 0) return undefined;
if (!mod.IsType(values,mod.Types.Array)) return undefined;
if (index >= mod.CountOf(values)) return undefined;
return mod.ValueInArray(values,index);
}
function isRuntimeSoldierAvailable(player: any): boolean {
if (!mod.IsPlayerValid(player)) return false;
const marker = mod.GetVariable(mod.ObjectVariable(player,RuntimeSoldierAvailablePlayerVar));
return marker === undefined || marker === null || !mod.Equals(marker,false);
}
function initializePlayerCounters(player: any) {
getPlayerCounter(player,ScorePlayerVar);
getPlayerCounter(player,PlayerKillsPlayerVar);
getPlayerCounter(player,PlayerDeathsPlayerVar);
getPlayerCounter(player,KillAssistsPlayerVar);
getPlayerCounter(player,CapturesPlayerVar);
getPlayerCounter(player,RevivesPlayerVar);
}
function setVehicleSpawnerAutoSpawnIfValid(spawnerId: number, enabled: boolean) {
const spawner = mod.GetVehicleSpawner(spawnerId);
if (mod.IsValid(spawner)) mod.SetVehicleSpawnerAutoSpawn(spawner,enabled);
}
let activeReadyAttackLoops: number[] = [];
function clearFinishedReadyAttackLoop(player: any) {
const playerId = mod.IsPlayerValid(player) ? mod.GetObjId(player) : -1;
const loopState = playerId >= 0 ? mod.GetVariable(mod.ObjectVariable(player,LoopRunningAIReadyForAttackPlayerVar)) : undefined;
if (playerId >= 0 && !activeReadyAttackLoops.includes(playerId) && loopState !== undefined && loopState !== null && mod.Equals(loopState,1)) {
mod.SetVariable(mod.ObjectVariable(player,LoopRunningAIReadyForAttackPlayerVar),0);
}
}
function OngoingGlobal_Initialise_Action() {
mod.SetVariable(GameOngoingGlobalVar,false)
mod.SetVariable(EnableCustomAIGlobalVar,false)
mod.SetVariable(MaxCustomAIGlobalVar,P3_ROSTER_TARGET)
mod.SetVariable(AIDifficultyGlobalVar,2)
mod.SetVariable(AIVehicleSpawnChanceGlobalVar,50)
mod.SetVariable(EnableTeamSwitchingGlobalVar,true)
mod.SetVariable(TimeLimitGlobalVar,2700)
mod.SetVariable(StartingScoreGlobalVar,1500)
mod.SetVariable(LowTicketMusicGlobalVar,100)
mod.SetVariable(PlayerDeathsBleedGlobalVar,true)
mod.SetVariable(FlagCaptureTimeGlobalVar,18)
mod.SetVariable(FlagNeutralTimeGlobalVar,24)
mod.SetVariable(EnableVOGlobalVar,true)
mod.SetVariable(WeatherFXGlobalVar,100)
mod.SetVariable(EnableFogGlobalVar,0)
mod.SetVariable(EnableSnowGlobalVar,0)
mod.SetVariable(ColourFilterGlobalVar,0)
mod.SetVariable(EnableHeaderUIGlobalVar,true)
mod.SetVariable(EnableTimerUIGlobalVar,true)
mod.SetVariable(NightModeGlobalVar,0)
mod.SetVariable(CustomNVGGlobalVar,false)
mod.SetVariable(GivePlayersNVGGlobalVar,false)
mod.SetVariable(GivePlayersGasMaskGlobalVar,false)
mod.SetVariable(ConquestAssaultGlobalVar,false)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),CQAssaultTicketsTeamVar),1500)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),CQAssaultTicketsTeamVar),1200)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),NecromorphsTeamVar),false)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),NecromorphsTeamVar),false)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),AI_UniformTeamVar),mod.AIVariation.Skin1)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),AI_UniformTeamVar),mod.AIVariation.Skin6)
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),OtherTeamTeamVar),mod.GetTeam(2))
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),OtherTeamTeamVar),mod.GetTeam(1))
mod.SetVariable(ScorePositionLeftGlobalVar,mod.CreateVector(-315,45,0))
mod.SetVariable(ScorePositionRightGlobalVar,mod.CreateVector(315,45,0))
mod.SetVariable(FriendlyTextColourGlobalVar,mod.CreateVector(0,0.8,1))
mod.SetVariable(FriendlyBGColourGlobalVar,mod.CreateVector(0,0.3,0.5))
mod.SetVariable(EnemyTextColourGlobalVar,mod.CreateVector(1,0.2,0.2))
mod.SetVariable(EnemyBGColourGlobalVar,mod.CreateVector(0.6,0.1,0.1))
mod.SetVariable(FX_ResetingGlobalVar,false)
mod.SetVariable(UniqueUI_ID_UsedGlobalVar,mod.EmptyArray())
mod.SetVariable(tempGlobalVar,mod.EmptyArray())
mod.SetVariable(botStatsGlobalVar,mod.EmptyArray())
mod.SetVariable(FXGlobalVar,mod.EmptyArray())
mod.EnableAllPlayerDeploy(false)
ObjectiveLetters()
UniquePlayerUI1()
AddBotNames()
FlagCalls()
WeaponPackage()
if (mod.LessThanEqualTo(mod.RandomReal(0,100),mod.GetVariable(EnableSnowGlobalVar))) {
mod.SetVariable(EnableSnowGlobalVar,true)
} else {
mod.SetVariable(EnableSnowGlobalVar,false)
}
if (mod.LessThanEqualTo(mod.RandomReal(0,100),mod.GetVariable(NightModeGlobalVar))) {
mod.SetVariable(NightModeGlobalVar,true)
} else {
mod.SetVariable(NightModeGlobalVar,false)
}
if (mod.LessThanEqualTo(mod.RandomReal(0,100),mod.GetVariable(WeatherFXGlobalVar))) {
mod.SetVariable(WeatherFXGlobalVar,true)
} else {
mod.SetVariable(WeatherFXGlobalVar,false)
}
if (mod.LessThanEqualTo(mod.RandomReal(0,100),mod.GetVariable(EnableFogGlobalVar))) {
mod.SetVariable(EnableFogGlobalVar,true)
} else {
mod.SetVariable(EnableFogGlobalVar,false)
}
}
function OngoingGlobal_Initialise(conditionState: any) {
let newState = true;
if (!conditionState.update(newState)) {
return;
}
OngoingGlobal_Initialise_Action();
}
async function OnGameModeStarted_Mode_Setup_Action() {
mod.SetGameModeTimeLimit(mod.GetVariable(TimeLimitGlobalVar))
FNB_Addon()
if (mod.Not(mod.GetVariable(ConquestAssaultGlobalVar))) {
if (mod.Not(mod.IsValid(mod.GetHQ(2)))) {
mod.SetVariable(ConquestAssaultGlobalVar,true)
}
}
if (mod.GetVariable(ConquestAssaultGlobalVar)) {
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),StartingScoreTeamVar),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),CQAssaultTicketsTeamVar)))
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),StartingScoreTeamVar),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),CQAssaultTicketsTeamVar)))
} else {
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),StartingScoreTeamVar),mod.GetVariable(StartingScoreGlobalVar))
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),StartingScoreTeamVar),mod.GetVariable(StartingScoreGlobalVar))
}
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),StartingScoreTeamVar)))
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),StartingScoreTeamVar)))
mod.SetGameModeCriteria(mod.ScoreCriteria.HighestProgress)
mod.SetGameModeInitialScore(mod.GetTeam(1),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)))
mod.SetGameModeInitialScore(mod.GetTeam(2),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)))
b20Begin();
mod.SetGameModeTargetScore(0)
mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest)
mod.SetVehicleCategoryAllowedInSurroundingArea(mod.VehicleCategories.Air_All,true)
if (mod.IsFaction(mod.GetTeam(1),mod.Factions.NATO)) {
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),FactionTeamVar),"NATO")
} else {
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),FactionTeamVar),"PAX")
}
if (mod.IsFaction(mod.GetTeam(2),mod.Factions.NATO)) {
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),FactionTeamVar),"NATO")
} else {
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),FactionTeamVar),"PAX")
}
MainUI_ScoreandTime()
Scoreboard()
if (mod.GetVariable(EnableSnowGlobalVar)) {
mod.SetVariable(SnowGlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.EnvironmentDecalVolume_Winter_Event,mod.GetObjectPosition(mod.GetCapturePoint(200)),mod.CreateVector(0,0,0),mod.CreateVector(10000,10000,10000)))
}
mod.AddUIContainer("container2",mod.CreateVector(0,0,0),mod.CreateVector(20000,20000,0),mod.UIAnchor.TopCenter)
mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"),mod.UIBgFill.None)
if (mod.Equals(
mod.GetVariable(ColourFilterGlobalVar),
1)) {
ColourGrading(0.9,mod.CreateVector(0.8,1,1),4500)
} else if (mod.Equals(
mod.GetVariable(ColourFilterGlobalVar),
2)) {
ColourGrading(0.9,mod.CreateVector(0.9,1,0.8),10000)
} else if (mod.Equals(
mod.GetVariable(ColourFilterGlobalVar),
3)) {
ColourGrading(0.6,mod.CreateVector(0.8,1,1),4500)
} else if (mod.Equals(
mod.GetVariable(ColourFilterGlobalVar),
4)) {
ColourGrading(1.2,mod.CreateVector(1,1,0.9),6000)
} else if (mod.Equals(
mod.GetVariable(ColourFilterGlobalVar),
5)) {
ColourGrading(0.85,mod.CreateVector(1,1,1),6000)
} else {
}
if (mod.GetVariable(EnableFogGlobalVar)) {
FogSetup(40,350,150,5)
}
if (mod.And(mod.GetVariable(NightModeGlobalVar), mod.GetVariable(CustomNVGGlobalVar))) {
CustomNVG()
}
prepareHoldClock();
showRoundGauges();
mod.SetUnspawnDelayInSeconds(mod.GetSpawner(901),300)
mod.SetUnspawnDelayInSeconds(mod.GetSpawner(902),300)
Version()
mod.SetVariable(VO1GlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(VO2GlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(VO3GlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(VO4GlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(VO5GlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(VO6GlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(CapturedSoundGlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_CaptureObjectives_OnCapturedByFriendly_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.SetVariable(OOBSoundGlobalVar,mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_OutOfBounds_Countdown_OneShot2D,mod.CreateVector(0,0,0),mod.CreateVector(0,0,0),mod.CreateVector(0,0,0)))
mod.LoadMusic(mod.MusicPackages.Core)
const openingEpoch=initialEpoch;
await openAfterShuffle(openingEpoch);
if(openingEpoch!==initialEpoch)return;
mod.PlayMusic(mod.MusicEvents.Core_LastPhaseBegin)
if (mod.GetVariable(ConquestAssaultGlobalVar)) {
mod.EnableHQ(mod.GetHQ(2),false)
}
if (mod.Equals(
mod.GetVariable(AIDifficultyGlobalVar),
1)) {
mod.SetAIToHumanDamageModifier(0.5)
} else if (mod.Equals(
mod.GetVariable(AIDifficultyGlobalVar),
3)) {
mod.SetAIToHumanDamageModifier(1.5)
} else if (mod.Equals(
mod.GetVariable(AIDifficultyGlobalVar),
4)) {
mod.SetAIToHumanDamageModifier(2)
} else {
}
for (let iterator4Var = 0; iterator4Var < mod.CountOf(mod.GetAllVFXs()); iterator4Var += 1) {
mod.SetVariable(iterator4GlobalVar, iterator4Var);
mod.SetVariable(tempGlobalVar,mod.ValueInArray(mod.GetAllVFXs(),mod.GetVariable(iterator4GlobalVar)))
if (mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(mod.GetVariable(tempGlobalVar)),
2000), mod.LessThan(
mod.GetObjId(mod.GetVariable(tempGlobalVar)),
2500))) {
mod.SetVariable(FXGlobalVar,mod.AppendToArray(mod.GetVariable(FXGlobalVar),mod.GetVariable(tempGlobalVar)))
mod.EnableVFX(mod.GetVariable(tempGlobalVar),true)
} else if (mod.And(mod.GetVariable(WeatherFXGlobalVar), mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(mod.GetVariable(tempGlobalVar)),
2500), mod.LessThan(
mod.GetObjId(mod.GetVariable(tempGlobalVar)),
3000)))) {
mod.SetVariable(FXGlobalVar,mod.AppendToArray(mod.GetVariable(FXGlobalVar),mod.GetVariable(tempGlobalVar)))
mod.EnableVFX(mod.GetVariable(tempGlobalVar),true)
} else {
}
if (mod.Equals(
mod.Modulo(
mod.GetVariable(iterator4GlobalVar),
100),
0)) {
await mod.Wait(0.066)
}
}
mod.SetVariable(GameOngoingGlobalVar,true)
squadLive=true;
startHoldClock();
updateRoundGauges(mod.GetMatchTimeElapsed());
if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
await mod.Wait(5)
mod.SetAllObjectivesUIEnabled(true)
}
if (mod.GetVariable(EnableFogGlobalVar)) {
FogSetup(40,350,150,5)
}
}
async function OnGameModeStarted_Mode_Setup(conditionState: any) {
let newState = true;
if (!newState) {
return;
}
await OnGameModeStarted_Mode_Setup_Action();
}
function OngoingGlobal_Update_Score_and_Time_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.Equals(
mod.Modulo(
mod.RoundToInteger(mod.GetMatchTimeElapsed()),
2),
0))
return newState;
}
async function OngoingGlobal_Update_Score_and_Time_Action() {
Scoreboard()
ConquestAssaultWinCheck()
Add_AI()
await mod.Wait(0.1)
Add_AI()
NearEndMusic()
}
async function OngoingGlobal_Update_Score_and_Time(conditionState: any) {
let newState = OngoingGlobal_Update_Score_and_Time_Condition();
if (!conditionState.update(newState)) {
return;
}
await OngoingGlobal_Update_Score_and_Time_Action();
}
function OngoingGlobal_Update_Score_and_Time1_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.Equals(
mod.Modulo(
mod.RoundToInteger(mod.GetMatchTimeElapsed()),
2),
1))
return newState;
}
async function OngoingGlobal_Update_Score_and_Time1_Action() {
Scoreboard()
Add_AI()
await mod.Wait(0.1)
Add_AI()
NearEndMusic()
}
async function OngoingGlobal_Update_Score_and_Time1(conditionState: any) {
let newState = OngoingGlobal_Update_Score_and_Time1_Condition();
if (!conditionState.update(newState)) {
return;
}
await OngoingGlobal_Update_Score_and_Time1_Action();
}
const TEAM_1_ID = 1;
const TEAM_2_ID = 2;
const NEUTRAL_TEAM_ID = 0;
const TICKET_BLEED_BASE_INTERVAL_SECONDS = 5;
const TICKET_BLEED_MIN_INTERVAL_SECONDS = 2;
const TICKET_BLEED_MAX_INTERVAL_SECONDS = 8;
const TICKET_BLEED_RECEIVING_LOSS_WEIGHT = 11;
const TICKET_BLEED_OPPOSING_LOSS_WEIGHT = 26;
const TICKET_BLEED_CHECK_INTERVAL_SECONDS = 0.25;
function team(id: number): mod.Team {
return mod.GetTeam(id);
}
function teamId(teamValue: mod.Team): number {
return mod.GetObjId(teamValue);
}
function countPortalArray(array: mod.Array): number {
return mod.CountOf(array);
}
function portalArrayValue<T>(array: mod.Array, index: number): T {
return mod.ValueInArray(array, index) as T;
}
type PointHoldRecord = {
point: mod.CapturePoint;
ownerId: number | undefined;
known: boolean;
listed: boolean;
heldSeconds: number;
accountedAt: number;
};
const POINT_HOLD_MATURITY_SECONDS = 180;
const POINT_HOLD_PRESSURE_FACTOR = 3;
const POINT_HOLD_PRESSURE_EPSILON = 0.000001;
const POINT_HOLD_TICKET_EPSILON = 0.000000001;
const pointHoldRecords = new Map<number, PointHoldRecord>();
let pointHoldHandleIds = new Map<mod.CapturePoint, number>();
const pendingPointHoldLosses = new Set<mod.CapturePoint>();
let pointHoldLossOverflow = false;
let pointHoldRoundActive = false;
let pointHoldRosterDirty = true;
let pointHoldRosterComplete = false;
let pointHoldRosterReadTime = -1;
let pointHoldPressureAt = -1;
let pointHoldPressureComplete = false;
let pointHoldTeam1Pressure = 0;
let pointHoldTeam2Pressure = 0;
let pointHoldTeam1Carry = 0;
let pointHoldTeam2Carry = 0;
function resetPointHoldState(): void {
pointHoldRecords.clear();
pointHoldHandleIds.clear();
pendingPointHoldLosses.clear();
pointHoldLossOverflow = false;
pointHoldRoundActive = false;
pointHoldRosterDirty = true;
pointHoldRosterComplete = false;
pointHoldRosterReadTime = -1;
pointHoldPressureAt = -1;
pointHoldPressureComplete = false;
pointHoldTeam1Pressure = 0;
pointHoldTeam2Pressure = 0;
pointHoldTeam1Carry = 0;
pointHoldTeam2Carry = 0;
}
function pointHoldId(point: mod.CapturePoint): number | undefined {
const cached = pointHoldHandleIds.get(point);
if (cached !== undefined) return cached; // Object ID 0 is valid.
try {
const id = mod.GetObjId(point);
return Number.isFinite(id) && Number.isInteger(id) ? id : undefined;
} catch (_error) { void _error; return undefined; }
}
function advancePointHoldClock(record: PointHoldRecord, now: number): void {
if (!pointHoldRoundActive || !holdState.gameOngoing || !Number.isFinite(now) || now <= record.accountedAt) return;
if (record.known && (record.ownerId === TEAM_1_ID || record.ownerId === TEAM_2_ID)) {
record.heldSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, record.heldSeconds + now - record.accountedAt);
}
record.accountedAt = now;
}
function refreshPointHoldRoster(now: number): void {
const points = mod.GetAllCapturePoints();
const count = countPortalArray(points);
const seen = new Set<number>();
const handles = new Map<mod.CapturePoint, number>();
let complete = count > 0;
for (let i = 0; i < count; i += 1) {
const point = portalArrayValue<mod.CapturePoint>(points, i);
const id = pointHoldId(point);
if (id === undefined) { complete = false; continue; }
handles.set(point, id);
if (seen.has(id)) continue;
seen.add(id);
let record = pointHoldRecords.get(id);
if (record === undefined) {
record = { point, ownerId: undefined, known: false, listed: true, heldSeconds: 0, accountedAt: now };
pointHoldRecords.set(id, record);
CapturePointSetup(point);
} else {
record.point = point;
}
}
for (const [id, record] of pointHoldRecords) {
record.listed = seen.has(id);
if (!record.listed) { record.known = false; complete = false; }
}
pointHoldHandleIds = handles;
pointHoldRosterComplete = complete;
pointHoldRosterReadTime = now;
pointHoldRosterDirty = false;
pointHoldPressureAt = -1;
}
function invalidatePointHoldAfterLoss(record: PointHoldRecord): void {
record.heldSeconds = 0;
record.ownerId = undefined;
record.known = false;
pointHoldPressureAt = -1;
}
function notePointHoldOwnershipBreak(point: mod.CapturePoint): void {
if (!pointHoldRoundActive || !holdState.gameOngoing) return;
const id = pointHoldId(point);
const record = id === undefined ? undefined : pointHoldRecords.get(id);
if (record !== undefined) { invalidatePointHoldAfterLoss(record); return; }
if (pendingPointHoldLosses.size < 32) pendingPointHoldLosses.add(point);
else pointHoldLossOverflow = true; // Conservative no-bleed until next round if identity failures overflow.
pointHoldRosterDirty = true;
pointHoldPressureAt = -1;
for (const current of pointHoldRecords.values()) current.known = false;
}
function updatePointHoldPressure(now: number): void {
if (!pointHoldRoundActive || !holdState.gameOngoing || !Number.isFinite(now) || pointHoldPressureAt === now) return;
let team1 = 0;
let team2 = 0;
let team1Owned = 0;
let team2Owned = 0;
let complete = pointHoldRosterComplete && !pointHoldLossOverflow && pendingPointHoldLosses.size === 0;
for (const record of pointHoldRecords.values()) {
advancePointHoldClock(record, now);
if (!record.known || !record.listed) { complete = false; continue; }
const weight = 2 * Math.min(record.heldSeconds / POINT_HOLD_MATURITY_SECONDS, 1);
if (record.ownerId === TEAM_1_ID) { team1 += weight; team1Owned += 1; }
if (record.ownerId === TEAM_2_ID) { team2 += weight; team2Owned += 1; }
}
pointHoldTeam1Pressure = team1;
pointHoldTeam2Pressure = team2;
pointHoldPressureComplete = complete;
pointHoldPressureAt = now;
if (holdState.ticketBleedTeam1Owned !== team1Owned) {
holdState.ticketBleedTeam1Owned = team1Owned;
mod.SetVariable(mod.ObjectVariable(team(1),FlagsTeamVar),team1Owned);
}
if (holdState.ticketBleedTeam2Owned !== team2Owned) {
holdState.ticketBleedTeam2Owned = team2Owned;
mod.SetVariable(mod.ObjectVariable(team(2),FlagsTeamVar),team2Owned);
}
}
function beginPointHoldRound(now: number): void {
pointHoldRoundActive = true;
pointHoldTeam1Carry = 0;
pointHoldTeam2Carry = 0;
for (const record of pointHoldRecords.values()) {
record.ownerId = undefined;
record.known = false;
record.heldSeconds = 0;
record.accountedAt = now;
}
pointHoldPressureAt = -1;
refreshTicketBleedOwnership(now);
}
function stopPointHoldRound(): void {
pointHoldRoundActive = false;
pointHoldTeam1Carry = 0;
pointHoldTeam2Carry = 0;
}
function pointHoldReceivingTeamId(): number | undefined {
if (!pointHoldPressureComplete) return undefined; // UNKNOWN is not neutral or a partial-team majority.
const difference = pointHoldTeam1Pressure - pointHoldTeam2Pressure;
if (Math.abs(difference) <= POINT_HOLD_PRESSURE_EPSILON) return NEUTRAL_TEAM_ID;
return difference > 0 ? TEAM_2_ID : TEAM_1_ID;
}
function bleedTickets(): void {
if (!pointHoldRoundActive || !holdState.gameOngoing) return;
const receivingTeamId = pointHoldReceivingTeamId();
if (receivingTeamId === undefined || receivingTeamId === NEUTRAL_TEAM_ID) return;
const quantity = POINT_HOLD_PRESSURE_FACTOR * Math.abs(pointHoldTeam1Pressure - pointHoldTeam2Pressure);
const previousCarry = receivingTeamId === TEAM_1_ID ? pointHoldTeam1Carry : pointHoldTeam2Carry;
const accumulated = previousCarry + quantity;
const whole = Math.floor(accumulated + POINT_HOLD_TICKET_EPSILON);
const carry = Math.max(0, accumulated - whole);
if (receivingTeamId === TEAM_1_ID) pointHoldTeam1Carry = carry;
else pointHoldTeam2Carry = carry;
const remaining = receivingTeamId === TEAM_1_ID ? holdState.team1Score : holdState.team2Score;
const loss = Math.min(whole, Math.max(0, Math.floor(remaining)));
if (loss > 0) addTeamScore(team(receivingTeamId), -loss);
}
function refreshTicketBleedOwnership(now: number): void {
if (!pointHoldRoundActive || !holdState.gameOngoing || !Number.isFinite(now)) return;
for (const record of pointHoldRecords.values()) advancePointHoldClock(record, now);
if (pointHoldRosterDirty || now - pointHoldRosterReadTime >= TICKET_BLEED_MAX_INTERVAL_SECONDS) {
refreshPointHoldRoster(now);
}
for (const point of pendingPointHoldLosses) {
const id = pointHoldId(point);
const record = id === undefined ? undefined : pointHoldRecords.get(id);
if (record !== undefined) { invalidatePointHoldAfterLoss(record); pendingPointHoldLosses.delete(point); }
}
for (const record of pointHoldRecords.values()) {
if (!record.listed) continue;
let ownerId: number | undefined;
try { ownerId = teamId(mod.GetCurrentOwnerTeam(record.point)); }
catch (_error) { void _error; }
if (ownerId !== TEAM_1_ID && ownerId !== TEAM_2_ID && ownerId !== NEUTRAL_TEAM_ID) {
record.known = false; // Freeze at failure observation, without rolling back already credited cache time.
} else {
if (record.ownerId !== ownerId || ownerId === NEUTRAL_TEAM_ID) record.heldSeconds = 0;
record.ownerId = ownerId;
record.known = true;
}
}
holdState.ticketBleedOwnershipDirty = false;
holdState.lastTicketBleedOwnershipReadTime = now;
pointHoldPressureAt = -1;
updatePointHoldPressure(now);
}
function ticketBleedIntervalSeconds(receivingTeamId: number): number {
const team1Receives = receivingTeamId === TEAM_1_ID;
const receivingScore = team1Receives ? holdState.team1Score : holdState.team2Score;
const opposingScore = team1Receives ? holdState.team2Score : holdState.team1Score;
const receivingStart = team1Receives ? holdState.team1StartingScore : holdState.team2StartingScore;
const opposingStart = team1Receives ? holdState.team2StartingScore : holdState.team1StartingScore;
const receivingLoss = Math.max(0, Math.min(1, 1 - receivingScore / Math.max(1, receivingStart)));
const opposingLoss = Math.max(0, Math.min(1, 1 - opposingScore / Math.max(1, opposingStart)));
const interval = TICKET_BLEED_BASE_INTERVAL_SECONDS
+ TICKET_BLEED_RECEIVING_LOSS_WEIGHT * receivingLoss
- TICKET_BLEED_OPPOSING_LOSS_WEIGHT * opposingLoss;
return Math.max(TICKET_BLEED_MIN_INTERVAL_SECONDS, Math.min(TICKET_BLEED_MAX_INTERVAL_SECONDS, interval));
}
function maybeBleedTickets(now: number): void {
if (!holdState.gameOngoing || !pointHoldRoundActive || !Number.isFinite(now)) return;
const checkTick = Math.floor(now / TICKET_BLEED_CHECK_INTERVAL_SECONDS);
if (checkTick === holdState.lastTicketBleedTick) return;
holdState.lastTicketBleedTick = checkTick;
if (holdState.ticketBleedOwnershipDirty || now - holdState.lastTicketBleedOwnershipReadTime >= TICKET_BLEED_MAX_INTERVAL_SECONDS) {
refreshTicketBleedOwnership(now);
}
updatePointHoldPressure(now);
let receivingTeamId = pointHoldReceivingTeamId();
if (receivingTeamId === undefined) return;
if (receivingTeamId === NEUTRAL_TEAM_ID) {
holdState.lastTicketBleedTime = now;
return;
}
if (now - holdState.lastTicketBleedTime < ticketBleedIntervalSeconds(receivingTeamId)) return;
if (holdState.lastTicketBleedOwnershipReadTime !== now) refreshTicketBleedOwnership(now);
receivingTeamId = pointHoldReceivingTeamId();
if (receivingTeamId === undefined) return;
if (receivingTeamId === NEUTRAL_TEAM_ID) {
holdState.lastTicketBleedTime = now;
return;
}
if (now - holdState.lastTicketBleedTime < ticketBleedIntervalSeconds(receivingTeamId)) return;
holdState.lastTicketBleedTime = now; // Advance even when floor(carry+q) produces zero integer tickets.
bleedTickets();
Scoreboard(); // P3 keeps its own music and checks end immediately after this tick.
}
function holdClock() {
return {
lastTicketBleedTick:-1,lastTicketBleedTime:0,lastTicketBleedOwnershipReadTime:-1,
ticketBleedTeam1Owned:-1,ticketBleedTeam2Owned:-1,ticketBleedOwnershipDirty:true,
get gameOngoing(){return pointHoldRoundActive;},
get team1Score(){return mod.GetVariable(mod.ObjectVariable(team(1),TeamScoreTeamVar)) as number;},
get team2Score(){return mod.GetVariable(mod.ObjectVariable(team(2),TeamScoreTeamVar)) as number;},
get team1StartingScore(){return mod.GetVariable(mod.ObjectVariable(team(1),StartingScoreTeamVar)) as number;},
get team2StartingScore(){return mod.GetVariable(mod.ObjectVariable(team(2),StartingScoreTeamVar)) as number;}
};
}
let holdState=holdClock();
function addTeamScore(owner:mod.Team,delta:number){
ScoreUpdate(owner,mod.GetVariable(mod.ObjectVariable(owner,TeamScoreTeamVar))+delta,3);
}
function prepareHoldClock(){
resetPointHoldState();
holdState=holdClock();
refreshPointHoldRoster(0);
}
function startHoldClock(){
const now=mod.GetMatchTimeElapsed();
beginPointHoldRound(now);
defenseInitialize();
holdState.lastTicketBleedTime=now;
}
function holdBoundary(point:mod.CapturePoint,captured:boolean){
notePointHoldOwnershipBreak(point);
if(captured)pointHoldRosterDirty=true;
holdState.ticketBleedOwnershipDirty=true;
}
function OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo: any): boolean {
if(!scorePair(eventInfo))return false;
const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer),mod.GetTeam(eventInfo.eventOtherPlayer));
return newState;
}
function OnPlayerEarnedKill_Earn_Kill_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar)),
100))
creditSquad(eventInfo.eventPlayer,100);
if (scoreLife(eventInfo.eventPlayer)?.point!==undefined) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar)),
50))
creditSquad(eventInfo.eventPlayer,50);
}
if (mod.EventDeathTypeCompare(eventInfo.eventDeathType,mod.PlayerDeathTypes.Headshot)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar)),
10))
creditSquad(eventInfo.eventPlayer,10);
}
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerKillsPlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerKillsPlayerVar)),
1))
UpdatePlayerScoreboard(eventInfo.eventPlayer)
}
function OnPlayerEarnedKill_Earn_Kill(conditionState: any, eventInfo: any) {
let newState = OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo);
if (!newState) {
return;
}
OnPlayerEarnedKill_Earn_Kill_Action(eventInfo);
}
function OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo: any): boolean {
if(!scorePair(eventInfo))return false;
const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer),mod.GetTeam(eventInfo.eventOtherPlayer));
return newState;
}
function OnPlayerEarnedKillAssist_Kill_assist_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,ScorePlayerVar)),
50))
creditSquad(eventInfo.eventPlayer,50);
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,KillAssistsPlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,KillAssistsPlayerVar)),
1))
UpdatePlayerScoreboard(eventInfo.eventPlayer)
}
function OnPlayerEarnedKillAssist_Kill_assist(conditionState: any, eventInfo: any) {
let newState = OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo);
if (!newState) {
return;
}
OnPlayerEarnedKillAssist_Kill_assist_Action(eventInfo);
}
function OnRevived_Revive_Counter_Action(eventInfo: any) {
if(!scorePair(eventInfo))return;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventOtherPlayer,ScorePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventOtherPlayer,ScorePlayerVar)),
100))
creditSquad(eventInfo.eventOtherPlayer,100);
mod.SetVariable(mod.ObjectVariable(eventInfo.eventOtherPlayer,RevivesPlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventOtherPlayer,RevivesPlayerVar)),
1))
UpdatePlayerScoreboard(eventInfo.eventOtherPlayer)
}
function OnRevived_Revive_Counter(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
OnRevived_Revive_Counter_Action(eventInfo);
}
async function OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo: any) {
const life=scoreLife(eventInfo.eventPlayer);
const death=life?.death;
const current=()=>!!life && !!death && life.death===death && !life.held && scoreLife(eventInfo.eventPlayer)===life;
await mod.Wait(0.1)
if(!current())return;
if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar))) {
DisableOutOfBounds(eventInfo)
}
if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar))) {
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
if (mod.GreaterThan(
mod.DistanceBetween(
mod.GetObjectPosition(eventInfo.eventPlayer),
mod.GetObjectPosition(mod.ClosestPlayerTo(mod.GetObjectPosition(eventInfo.eventPlayer),mod.GetTeam(eventInfo.eventPlayer)))),
20)) {
await mod.Wait(3)
if (current()) {
mod.UndeployPlayer(eventInfo.eventPlayer)
}
} else {
await mod.Wait(14)
if (current()) {
let down14: boolean;
try {
down14 = mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsManDown);
} catch (error14) {
const e14 = error14 as {name?: unknown; code?: unknown; message?: unknown} | null;
const pnd14 = error14 === 'PlayerNotDeployed' || e14?.name === 'PlayerNotDeployed' || e14?.code === 'PlayerNotDeployed' || e14?.message === 'PlayerNotDeployed';
if (!pnd14) throw error14;
return;
}
if (down14) {
mod.UndeployPlayer(eventInfo.eventPlayer)
}
}
}
}
}
}
async function OnPlayerDied_CustomAI_Score_Tracking(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}
type EngineerBags={primary:mod.Weapons[];secondary:mod.Weapons[];launcher:mod.Gadgets[];groundLauncher:mod.Gadgets[];extra:mod.Gadgets[];throwable:mod.Gadgets[]};
type EngineerAirProfile={name:string;nativeName:string;flags:number[][];air:number[][];groundOnly:boolean};
const engineerAirProfiles:EngineerAirProfile[]=[
{name:"Plaza",nativeName:"Plaza",flags:[[200,45.95728,64.90135,164.90289],[204,-23.06712,65.36011,28.69244]],air:[],groundOnly:true},
{name:"Paradise",nativeName:"Paradise",flags:[[200,-1.62815,54.94047,290.0548],[204,24.07878,69.12565,118.34184]],air:[[30000,158.46622,49.84451,-77.76447],[30001,-97.88224,49.8445,503.12814]],groundOnly:false},
{name:"Aftermath",nativeName:"Aftermath",flags:[[200,-570.7238,53.9695,-143.9811],[204,-649.76737,58.75115,72.7168]],air:[],groundOnly:true},
{name:"Abbasid",nativeName:"Abbasid",flags:[[200,-174.942,64.81074,-26.5188],[204,36.6377,64.10813,14.4504]],air:[],groundOnly:false},
{name:"Capstone",nativeName:"Capstone",flags:[[200,-152.854,137.613,160.565],[205,159.642,158.207,273.314]],air:[[30002,-344.085,128.284,39.4375],[30003,-386.549,132.484,41.2479],[30004,-346.088,128.194,26.6996],[30005,352.443,134.056,489.671],[30006,261.182,140.02,457.755],[30007,337.037,133.683,478.214]],groundOnly:false},
{name:"Eastwood",nativeName:"Eastwood",flags:[[200,-173.066,233.0919,0.47342],[204,193.212,240.0609,-185.247]],air:[[30008,-485.0228,227.17404,173.0779],[30009,-476.3422,227.02487,189.3714],[30010,402.45098,243.28714,-162.1155],[30011,429.9661,246.00442,-198.5693]],groundOnly:false},
{name:"Battery",nativeName:"Battery",flags:[[200,631.53,75.3772,196.612],[204,882.355,85.7281,212.02]],air:[],groundOnly:false},
{name:"Aftermath_Portal",nativeName:"",flags:[[200,-117.91542,220.7489,-2.21501],[202,149.19833,214.46348,3.82666]],air:[],groundOnly:true}
];
type EngineerAirFault={reason:string;id:number;directId?:number};
type EngineerAirEvidence={phase:string;enumerated:number;expected:number[];tagged:number[];direct:number;faults:EngineerAirFault[]};
type EngineerAirRead={state:"air"|"none"|"unknown";map:string;reason:string;matched:number;evidence:EngineerAirEvidence};
const engineerAirAllowVerifiedEnumeration=true;
let engineerAirCaseKeys:string[]=[];
let engineerAirLast:EngineerAirRead|undefined;
function engineerNear(p:mod.Vector,expected:number[]):boolean{
const x=mod.XComponentOf(p),y=mod.YComponentOf(p),z=mod.ZComponentOf(p);
return Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&
Math.abs(x-expected[1])<=2&&Math.abs(y-expected[2])<=2&&Math.abs(z-expected[3])<=2;
}
function engineerAirResult(state:EngineerAirRead["state"],map:string,reason:string,matched:number,evidence:EngineerAirEvidence):EngineerAirRead{
return {state,map,reason,matched,evidence};
}
function engineerAirProbe():EngineerAirRead{
let map="";
const e:EngineerAirEvidence={phase:"map_fingerprint",enumerated:-1,expected:[],tagged:[],direct:0,faults:[]};
try{
let profile:EngineerAirProfile|undefined;
for(const item of engineerAirProfiles){
const native=item.nativeName==="Plaza"?mod.Maps.Plaza:item.nativeName==="Paradise"?mod.Maps.Paradise:
item.nativeName==="Aftermath"?mod.Maps.Aftermath:item.nativeName==="Abbasid"?mod.Maps.Abbasid:
item.nativeName==="Capstone"?mod.Maps.Capstone:item.nativeName==="Eastwood"?mod.Maps.Eastwood:
item.nativeName==="Battery"?mod.Maps.Battery:undefined;
if(item.nativeName!==""&&(native===undefined||!mod.IsCurrentMap(native)))continue;
let matches=true;
for(const f of item.flags){
const flag=mod.GetCapturePoint(f[0]);
if(!mod.IsValid(flag)||mod.GetObjId(flag)!==f[0]||!engineerNear(mod.GetObjectPosition(flag),f)){matches=false;break;}
}
if(!matches)continue;
if(profile)return engineerAirResult("unknown","","ambiguous_variant",0,e);
profile=item;
}
if(!profile)return engineerAirResult("unknown","","unknown_variant",0,e);
map=profile.name;
for(const tag of profile.air)e.expected.push(tag[0]);
e.phase="enumeration";
const all=mod.GetAllVehicleSpawners(),count=mod.CountOf(all);
if(!Number.isInteger(count)||count<0||count>1024)return engineerAirResult("unknown",map,"unreadable_spawners",0,e);
e.enumerated=count;
const seen:number[]=[];
const witnessed:{candidate:mod.VehicleSpawner;tag:number[]}[]=[];
for(let i=0;i<count;i++){
const candidate=mod.ValueInArray(all,i) as mod.VehicleSpawner;
if(!mod.IsValid(candidate))return engineerAirResult("unknown",map,"invalid_spawner",0,e);
const id=mod.GetObjId(candidate);
if(!Number.isInteger(id))return engineerAirResult("unknown",map,"invalid_id",0,e);
if(id<30000||id>=30012)continue;
if(seen.includes(id)){
e.faults.push({id,reason:"duplicate_air_id"});
return engineerAirResult("unknown",map,"duplicate_air_id",0,e);
}
seen.push(id);
let tag:number[]|undefined;
for(const expected of profile.air){if(expected[0]===id){tag=expected;break;}}
if(!tag){
e.faults.push({id,reason:"foreign_air_id"});
return engineerAirResult("unknown",map,"foreign_air_id",0,e);
}
if(!engineerNear(mod.GetObjectPosition(candidate),tag)){
e.faults.push({id,reason:"air_position_mismatch"});
return engineerAirResult("unknown",map,"air_position_mismatch",0,e);
}
e.tagged.push(id);
witnessed.push({candidate,tag});
}
if(witnessed.length===0){
if(profile.groundOnly)return engineerAirResult("none",map,"ground_only_export",0,e);
return engineerAirResult("unknown",map,profile.air.length?"marked_spawner_missing":"unverified_vehicle_default",0,e);
}
let contradiction="";
for(const w of witnessed){
const id=w.tag[0];
e.phase="direct_lookup";
const direct=mod.GetVehicleSpawner(id);
if(!mod.IsValid(direct)){e.faults.push({id,reason:"direct_invalid"});continue;}
e.phase="direct_id";
const directId=mod.GetObjId(direct);
if(directId!==id){
e.faults.push({id,directId,reason:"direct_id_mismatch"});
if(!contradiction)contradiction="direct_id_mismatch";
continue;
}
e.phase="direct_equals";
if(mod.Equals(w.candidate,direct)===true){e.direct++;continue;}
const alias:EngineerAirFault={id,directId,reason:"direct_equals_mismatch"};
e.faults.push(alias);
e.phase="direct_position";
if(!engineerNear(mod.GetObjectPosition(direct),w.tag)){
alias.reason="direct_position_mismatch";
if(!contradiction)contradiction="direct_position_mismatch";
}
}
e.phase="complete";
if(contradiction)return engineerAirResult("unknown",map,contradiction,0,e);
if(e.faults.length===0)return engineerAirResult("air",map,"tagged_spawner_present",e.direct,e);
if(engineerAirAllowVerifiedEnumeration&&profile.nativeName!==""&&e.expected.length>0&&e.tagged.length===e.expected.length)
return engineerAirResult("air",map,"verified_enumeration_fallback",e.tagged.length,e);
return engineerAirResult("unknown",map,e.faults[0].reason,0,e);
}catch{return engineerAirResult("unknown",map,"sdk_read_fault",0,e);}
}
function engineerHasAir(){
const info=engineerAirProbe();
engineerAirLast=info;
const failures:string[]=[];
for(const f of info.evidence.faults)if(!failures.includes(f.reason))failures.push(f.reason);
failures.sort();
const key=info.state+"|"+info.map+"|"+info.reason+"|"+info.evidence.phase+"|"+failures.join(",");
if(engineerAirCaseKeys.length<8&&!engineerAirCaseKeys.includes(key)){
engineerAirCaseKeys.push(key);
try{console.log("[P3ENG-AIR] "+JSON.stringify({t:mod.GetMatchTimeElapsed(),...info}));}catch{}
}
return info.state==="air";
}
function engineerEmptyBags():EngineerBags {
return {primary:[],secondary:[],launcher:[],groundLauncher:[],extra:[],throwable:[]};
}
let engineerTeamOne:EngineerBags=engineerEmptyBags();
let engineerTeamTwo:EngineerBags=engineerEmptyBags();
function engineerShuffle(items:(mod.Weapons|mod.Gadgets)[]):boolean{
for(let i=items.length-1;i>0;i--){
const r=Math.random();
if(!Number.isFinite(r)||r<0||r>=1)return false;
const j=Math.floor(r*(i+1));
const held=items[i];items[i]=items[j];items[j]=held;
}
return true;
}
function engineerFillBags(b:EngineerBags,air:boolean):boolean{
if(b.primary.length===0){
const a=[mod.Weapons.SMG_CZ3A1,mod.Weapons.SMG_KV9,mod.Weapons.SMG_PP_19,mod.Weapons.SMG_PW5A3,mod.Weapons.SMG_PW7A2,
mod.Weapons.SMG_SCW_10,mod.Weapons.SMG_SGX,mod.Weapons.SMG_SL9,mod.Weapons.SMG_UMG_40,mod.Weapons.SMG_USG_90];
if(!engineerShuffle(a))return false;
b.primary=a;
}
if(b.secondary.length===0){
const a=[mod.Weapons.Sidearm_ES_57,mod.Weapons.Sidearm_GGH_22,mod.Weapons.Sidearm_M357_Trait,
mod.Weapons.Sidearm_M44,mod.Weapons.Sidearm_M45A1,mod.Weapons.Sidearm_P18,mod.Weapons.Sidearm_VZ_61];
if(!engineerShuffle(a))return false;
b.secondary=a;
}
if(air&&b.launcher.length===0){
const a:mod.Gadgets[]=[];
for(let i=0;i<15;i++)a.push(mod.Gadgets.Launcher_Auto_Guided);
for(let i=0;i<15;i++)a.push(mod.Gadgets.Launcher_Unguided_Rocket);
for(let i=0;i<9;i++)a.push(mod.Gadgets.Launcher_Long_Range);
for(let i=0;i<9;i++)a.push(mod.Gadgets.Launcher_IGLA);
for(let i=0;i<2;i++)a.push(mod.Gadgets.Launcher_Aim_Guided);
if(!engineerShuffle(a))return false;
b.launcher=a;
}
if(!air&&b.groundLauncher.length===0){
const a:mod.Gadgets[]=[];
for(let i=0;i<24;i++)a.push(mod.Gadgets.Launcher_Auto_Guided);
for(let i=0;i<24;i++)a.push(mod.Gadgets.Launcher_Unguided_Rocket);
for(let i=0;i<2;i++)a.push(mod.Gadgets.Launcher_Aim_Guided);
if(!engineerShuffle(a))return false;
b.groundLauncher=a;
}
if(b.extra.length===0){
const a:mod.Gadgets[]=[];
for(let i=0;i<6;i++)a.push(mod.Gadgets.Misc_Acoustic_Sensor_AV_Mine);
for(let i=0;i<2;i++)a.push(mod.Gadgets.Deployable_Vehicle_Supply_Crate);
for(let i=0;i<2;i++)a.push(mod.Gadgets.Deployable_EOD_Bot);
if(!engineerShuffle(a))return false;
b.extra=a;
}
if(b.throwable.length===0){
const a:mod.Gadgets[]=[];
for(let i=0;i<5;i++)a.push(mod.Gadgets.Throwable_Fragmentation_Grenade);
for(let i=0;i<5;i++)a.push(mod.Gadgets.Throwable_Anti_Vehicle_Grenade);
if(!engineerShuffle(a))return false;
b.throwable=a;
}
return true;
}
type EngineerGearLife={player:mod.Player;epoch:number;attempted:boolean;
hitKit?:{side:number;primary?:mod.Weapons;secondary?:mod.Weapons;launcher?:mod.Gadgets}};
let engineerHitRows=0;
let engineerHitSeen:Record<string,boolean>={};
function engineerAuditPlayerHit(victim:mod.Player,attacker:mod.Player,weapon:mod.WeaponUnlock){
if(engineerHitRows>=36||readyAttackClosed)return;
try{
if(!mod.IsPlayerValid(attacker)||!mod.IsPlayerValid(victim)||mod.Equals(victim,attacker))return;
const life=engineerGearLives.get(mod.GetObjId(attacker));
const kit=life?.hitKit;
if(!life||!kit||life.epoch!==initialEpoch||!mod.Equals(life.player,attacker))return;
let field="",label="";
if(kit.primary!==undefined&&mod.EventWeaponCompare(weapon,kit.primary)===true){
field="primary";label=engineerGearLabel(field,kit.primary);
}else if(kit.secondary!==undefined&&mod.EventWeaponCompare(weapon,kit.secondary)===true){
field="secondary";label=engineerGearLabel(field,kit.secondary);
}else if(kit.launcher!==undefined&&mod.EventWeaponCompare(weapon,kit.launcher)===true){
field="launcher";label=engineerGearLabel(field,kit.launcher);
}
if(field===""||label==="unknown_label")return;
const key=kit.side+":"+field+":"+label;
if(engineerHitSeen[key])return;
console.log("[P3ENG-HIT] "+JSON.stringify({t:mod.GetMatchTimeElapsed(),side:kit.side,field,label}));
engineerHitSeen[key]=true;
++engineerHitRows;
}catch{}
}
const engineerGearLives=new Map<number,EngineerGearLife>();
let engineerGearLogs=0,engineerGearSnapshots=0,engineerGearLastSnapshot=0;
const engineerGearFields=["primary","secondary","launcher","secondGadget","throwable","repair"];
type EngineerGearCount={draws:number;yes:number;no:number;unknown:number};
function engineerGearTally(){
return {outcomes:{} as Record<string,number>,items:[{},{},{},{},{},{}] as Record<string,EngineerGearCount>[],
airLaunchers:{} as Record<string,EngineerGearCount>,groundLaunchers:{} as Record<string,EngineerGearCount>};
}
let engineerGearTallyBySide=[engineerGearTally(),engineerGearTally(),engineerGearTally()];
function engineerGearLabel(field:string,value:unknown):string{
if(value===undefined)return "unknown_label";
if(field==="primary"){
if(value===mod.Weapons.SMG_CZ3A1)return "SMG_CZ3A1";
if(value===mod.Weapons.SMG_KV9)return "SMG_KV9";
if(value===mod.Weapons.SMG_PP_19)return "SMG_PP_19";
if(value===mod.Weapons.SMG_PW5A3)return "SMG_PW5A3";
if(value===mod.Weapons.SMG_PW7A2)return "SMG_PW7A2";
if(value===mod.Weapons.SMG_SCW_10)return "SMG_SCW_10";
if(value===mod.Weapons.SMG_SGX)return "SMG_SGX";
if(value===mod.Weapons.SMG_SL9)return "SMG_SL9";
if(value===mod.Weapons.SMG_UMG_40)return "SMG_UMG_40";
if(value===mod.Weapons.SMG_USG_90)return "SMG_USG_90";
}
if(field==="secondary"){
if(value===mod.Weapons.Sidearm_ES_57)return "Sidearm_ES_57";
if(value===mod.Weapons.Sidearm_GGH_22)return "Sidearm_GGH_22";
if(value===mod.Weapons.Sidearm_M357_Trait)return "Sidearm_M357_Trait";
if(value===mod.Weapons.Sidearm_M44)return "Sidearm_M44";
if(value===mod.Weapons.Sidearm_M45A1)return "Sidearm_M45A1";
if(value===mod.Weapons.Sidearm_P18)return "Sidearm_P18";
if(value===mod.Weapons.Sidearm_VZ_61)return "Sidearm_VZ_61";
}
if(field==="launcher"){
if(value===mod.Gadgets.Launcher_Auto_Guided)return "Launcher_Auto_Guided";
if(value===mod.Gadgets.Launcher_Unguided_Rocket)return "Launcher_Unguided_Rocket";
if(value===mod.Gadgets.Launcher_Long_Range)return "Launcher_Long_Range";
if(value===mod.Gadgets.Launcher_IGLA)return "Launcher_IGLA";
if(value===mod.Gadgets.Launcher_Aim_Guided)return "Launcher_Aim_Guided";
}
if(field==="secondGadget"){
if(value===mod.Gadgets.Misc_Acoustic_Sensor_AV_Mine)return "Misc_Acoustic_Sensor_AV_Mine";
if(value===mod.Gadgets.Deployable_Vehicle_Supply_Crate)return "Deployable_Vehicle_Supply_Crate";
if(value===mod.Gadgets.Deployable_EOD_Bot)return "Deployable_EOD_Bot";
}
if(field==="throwable"){
if(value===mod.Gadgets.Throwable_Fragmentation_Grenade)return "Throwable_Fragmentation_Grenade";
if(value===mod.Gadgets.Throwable_Anti_Vehicle_Grenade)return "Throwable_Anti_Vehicle_Grenade";
}
return "unknown_label";
}
function engineerGearSnapshot(t:number,final:boolean){
if(!final&&(engineerGearLogs===engineerGearLastSnapshot||engineerGearSnapshots>=12))return;
if(engineerGearLogs===0)return;
try{
console.log("[P3ENG-TOTAL] "+JSON.stringify({t,final,n:engineerGearLogs,air:engineerAirLast,fields:engineerGearFields,team1:engineerGearTallyBySide[1],team2:engineerGearTallyBySide[2],unknownSide:engineerGearTallyBySide[0].outcomes}));
engineerGearLastSnapshot=engineerGearLogs;
if(!final)++engineerGearSnapshots;
}catch{}
}
function resetEngineerGear(){
engineerGearLives.clear();
engineerHitRows=0;engineerHitSeen={};
engineerTeamOne=engineerEmptyBags();
engineerTeamTwo=engineerEmptyBags();
engineerGearLogs=0;engineerGearSnapshots=0;engineerGearLastSnapshot=0;
engineerAirCaseKeys=[];engineerAirLast=undefined;
engineerGearTallyBySide=[engineerGearTally(),engineerGearTally(),engineerGearTally()];
}
function engineerDeployment(p:mod.Player):EngineerGearLife|undefined{
try{
if(readyAttackClosed||!mod.IsPlayerValid(p)||
mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)!==true||
mod.IsSoldierClass(p,mod.SoldierClass.Engineer)!==true)return;
const id=mod.GetObjId(p),m=classMembers.get(id);
if(!Number.isInteger(id)||id<0||!m||!mod.Equals(m.player,p))return;
const old=engineerGearLives.get(id);
if(old&&mod.Equals(old.player,p))return;
if(old&&mod.IsPlayerValid(old.player))return; // unresolved identity replacement must not equip
const life:EngineerGearLife={player:p,epoch:initialEpoch,attempted:false};
engineerGearLives.set(id,life);
return life;
}catch{return;}
}
function engineerRelease(p:mod.Player){
try{
const id=mod.GetObjId(p),life=engineerGearLives.get(id);
if(!life||!mod.Equals(life.player,p))return;
let released=false;
try{released=mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)===false;}
catch(e){
const err=e as {name?:unknown;code?:unknown;message?:unknown}|null;
released=e==="PlayerNotDeployed"||err?.name==="PlayerNotDeployed"||err?.code==="PlayerNotDeployed"||err?.message==="PlayerNotDeployed";
}
if(released)engineerGearLives.delete(id);
}catch{/* no life mutation on unknown identity */}
}
function engineerGearTrace(side:number,status:string,fields:Record<string,unknown>={}){
++engineerGearLogs;
try{
const tally=engineerGearTallyBySide[side===1||side===2?side:0];
tally.outcomes[status]=(tally.outcomes[status]??0)+1;
const selected:Record<string,string>={};
const observed=fields.observed as Record<string,unknown>|undefined;
const hasDraw=fields.primary!==undefined;
if(hasDraw)for(let i=0;i<engineerGearFields.length;i++){
const field=engineerGearFields[i];
const label=field==="repair"?"Class_Repair_Tool":engineerGearLabel(field,fields[field]);
const key=field==="secondGadget"?"extra":field;
const observedValue=observed?.[key];
selected[field]=label;
let stat=tally.items[i][label];
if(!stat){stat={draws:0,yes:0,no:0,unknown:0};tally.items[i][label]=stat;}
++stat.draws;
if(observedValue===true)++stat.yes;
else if(observedValue===false)++stat.no;
else ++stat.unknown;
if(field==="launcher"){
const split=engineerAirLast?.state==="air"?tally.airLaunchers:tally.groundLaunchers;
let lane=split[label];
if(!lane){lane={draws:0,yes:0,no:0,unknown:0};split[label]=lane;}
++lane.draws;
if(observedValue===true)++lane.yes;
else if(observedValue===false)++lane.no;
else ++lane.unknown;
}
}
if(engineerGearLogs<=12)console.log("[P3ENG-LOADOUT] "+JSON.stringify({n:engineerGearLogs,t:mod.GetMatchTimeElapsed(),side,status,air:hasDraw?engineerAirLast:undefined,selected,observed,distinctLaunchers:fields.distinctLaunchers}));
}catch{}
}
function engineerLauncherInventory(p:mod.Player):(mod.Gadgets[]|undefined){
const g=mod.Gadgets;
const list=[g.Launcher_Aim_Guided,g.Launcher_Air_Defense,g.Launcher_Auto_Guided,g.Launcher_Breaching_Projectile,
g.Launcher_High_Explosive,g.Launcher_IGLA,g.Launcher_Incendiary_Airburst,g.Launcher_Long_Range,g.Launcher_Smoke_Grenade,
g.Launcher_Thermobaric_Grenade,g.Launcher_Unguided_Rocket];
const fitted:mod.Gadgets[]=[];
for(const item of list){const fittedNow=mod.HasEquipment(p,item);if(fittedNow===true)fitted.push(item);else if(fittedNow!==false)return;}
return fitted;
}
function applyEngineerGear(p:mod.Player,life:EngineerGearLife|undefined){
if(!life||life.attempted||life.epoch!==initialEpoch||readyAttackClosed)return;
let side=0;
try{
if(!mod.IsPlayerValid(p)||!mod.Equals(life.player,p)||engineerGearLives.get(mod.GetObjId(p))!==life)return;
life.attempted=true; // at most one attempt, even on synchronous error
const m=classMembers.get(mod.GetObjId(p)),score=scoreLife(p);
if(!score||score.held||score.death||score.spawnOOB||!m?.spawned||!mod.Equals(m.player,p)||
mod.GetVariable(mod.ObjectVariable(p,CustomAIPlayerVar))!==true||
mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==true||
mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)!==true||
mod.IsSoldierClass(p,mod.SoldierClass.Engineer)!==true||
mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true)return;
const team=mod.GetTeam(p);
if(mod.GetVariable(mod.ObjectVariable(team,NecromorphsTeamVar)))return;
side=initialTeam(p); if(side!==1&&side!==2)return;
const g=mod.Gadgets,s=mod.InventorySlots;
const had=engineerLauncherInventory(p);
if(!had||had.length>1||mod.HasEquipment(p,g.Class_Repair_Tool)!==true){
engineerGearTrace(side,"preflight_unverified",{distinctLaunchers:had?.length??null});return;
}
const bags=side===1 ? engineerTeamOne : engineerTeamTwo;
const air=engineerHasAir();
if(!engineerFillBags(bags,air)){engineerGearTrace(side,"plan_unverified");return;}
const launcherBag=air?bags.launcher:bags.groundLauncher;
const primary=bags.primary[bags.primary.length-1];
const secondary=bags.secondary[bags.secondary.length-1];
const launcher=launcherBag[launcherBag.length-1];
const secondGadget=bags.extra[bags.extra.length-1];
const throwable=bags.throwable[bags.throwable.length-1];
if(primary===undefined||secondary===undefined||launcher===undefined||secondGadget===undefined||throwable===undefined){
engineerGearTrace(side,"plan_unverified");return;
}
bags.primary.pop();bags.secondary.pop();launcherBag.pop();bags.extra.pop();bags.throwable.pop();
const wants={primary,secondary,launcher,secondGadget,throwable};
try{
mod.AddEquipment(p,launcher,s.GadgetOne);
const fitted=engineerLauncherInventory(p);
if(fitted?.length!==1||fitted[0]!==launcher||mod.HasEquipment(p,g.Class_Repair_Tool)!==true){
engineerGearTrace(side,"launcher_unverified",{...wants,distinctLaunchers:fitted?.length??null});return;
}
mod.AddEquipment(p,secondGadget,s.GadgetTwo);
const after=engineerLauncherInventory(p);
if(after?.length!==1||after[0]!==launcher||mod.HasEquipment(p,g.Class_Repair_Tool)!==true||mod.HasEquipment(p,secondGadget)!==true){
engineerGearTrace(side,"gadget_pair_unverified",{...wants,distinctLaunchers:after?.length??null});return;
}
mod.AddEquipment(p,primary,s.PrimaryWeapon);
mod.AddEquipment(p,secondary,s.SecondaryWeapon);
mod.AddEquipment(p,throwable,s.Throwable);
const result={primary:mod.HasEquipment(p,primary),secondary:mod.HasEquipment(p,secondary),
throwable:mod.HasEquipment(p,throwable),launcher:mod.HasEquipment(p,launcher),
extra:mod.HasEquipment(p,secondGadget),repair:mod.HasEquipment(p,g.Class_Repair_Tool)};
life.hitKit={side,primary:result.primary===true?primary:undefined,secondary:result.secondary===true?secondary:undefined,
launcher:result.launcher===true?launcher:undefined};
engineerGearTrace(side,(result.primary===true&&result.secondary===true&&result.throwable===true&&result.launcher===true&&result.extra===true&&result.repair===true)?"possessed":"weapon_unverified",{...wants,observed:result});
}catch{engineerGearTrace(side,"native_fault",wants);}
}catch{engineerGearTrace(side,"read_fault");}
}
async function OnPlayerDeployed_Add_Equipment_Action(eventInfo: any) {
const gearLife=mod.GetVariable(EnableCustomAIGlobalVar)===true?engineerDeployment(eventInfo.eventPlayer):undefined;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,RuntimeSoldierAvailablePlayerVar),true)
initializePlayerCounters(eventInfo.eventPlayer)
if (mod.GreaterThan(
mod.GetVariable(ColourFilterGlobalVar),
0)) {
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.WhiteBalance,true)
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.ColorCorrection,true)
}
if (mod.GetVariable(EnableFogGlobalVar)) {
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.Fog,true)
}
if (mod.GetVariable(GivePlayersNVGGlobalVar)) {
mod.AddEquipment(eventInfo.eventPlayer,mod.Gadgets.Mask_NVG)
} else if (mod.GetVariable(GivePlayersGasMaskGlobalVar)) {
mod.AddEquipment(eventInfo.eventPlayer,mod.Gadgets.Mask_Gas)
} else {
}
if (mod.GetVariable(NightModeGlobalVar)) {
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.Night,true)
if (mod.And(mod.GetVariable(CustomNVGGlobalVar), mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar))))) {
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.ColorCorrection,true)
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.ToneMap,true)
} else if (mod.And(mod.GetVariable(CustomNVGGlobalVar), mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar)))) {
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.ColorCorrection,false)
mod.EnableScreenEffect(eventInfo.eventPlayer,mod.ScreenEffects.ToneMap,false)
} else {
}
if (mod.GetVariable(EnableCustomAIGlobalVar)===true && mod.And(mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar))), mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAISoldier))) {
if (mod.IsSoldierClass(eventInfo.eventPlayer,mod.SoldierClass.Assault)) {
mod.AddEquipment(eventInfo.eventPlayer,mod.Weapons.AssaultRifle_M433,mod.GetVariable(NightWeaponPackageGlobalVar))
} else if (mod.IsSoldierClass(eventInfo.eventPlayer,mod.SoldierClass.Engineer)) {
mod.AddEquipment(eventInfo.eventPlayer,mod.Weapons.Carbine_M4A1,mod.GetVariable(NightWeaponPackageGlobalVar))
} else if (mod.IsSoldierClass(eventInfo.eventPlayer,mod.SoldierClass.Support)) {
mod.AddEquipment(eventInfo.eventPlayer,mod.Weapons.LMG_M123K,mod.GetVariable(NightWeaponPackageGlobalVar))
} else {
}
}
}
await mod.Wait(0.5)
applyEngineerGear(eventInfo.eventPlayer,gearLife);
if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar))) {
mod.SetSoldierEffect(eventInfo.eventPlayer,mod.SoldierEffects.ShadowSilhouette,true)
mod.SetSoldierEffect(eventInfo.eventPlayer,mod.SoldierEffects.NecromorphEffects,true)
mod.RemoveEquipment(eventInfo.eventPlayer,mod.InventorySlots.PrimaryWeapon)
mod.RemoveEquipment(eventInfo.eventPlayer,mod.InventorySlots.SecondaryWeapon)
mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer,1.5)
mod.SetPlayerMaxHealth(eventInfo.eventPlayer,250)
mod.ForceSwitchInventory(eventInfo.eventPlayer,mod.InventorySlots.MeleeWeapon)
} else {
mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer,1)
mod.SetPlayerMaxHealth(eventInfo.eventPlayer,100)
}
}
async function OnPlayerDeployed_Add_Equipment(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
await OnPlayerDeployed_Add_Equipment_Action(eventInfo);
}
async function OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar),-1)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar),false)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar),false)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,IgnoreOOBPlayerVar),false)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar),false)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_DefendingPlayerVar),false)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,InvisibleWallTriggeredPlayerVar),false)
await mod.Wait(1)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
const customAIState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar));
if (customAIState !== undefined && customAIState !== null && mod.IsType(customAIState,mod.Types.Number)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar),false)
UpdatePlayerScoreboard(eventInfo.eventPlayer)
} else {
UpdatePlayerScoreboard(eventInfo.eventPlayer)
}
if (mod.Not(mixObserve(eventInfo.eventPlayer,mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAISoldier)))) {
mod.SendErrorReport(mod.Message("Player Joined {}",eventInfo.eventPlayer))
PlayerUISetup(eventInfo)
await mod.Wait(5)
if (mod.GetVariable(GameOngoingGlobalVar)) {
await mod.Wait(0.1)
if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
mod.SetAllObjectivesUIEnabled(true)
}
await FX_Reset(eventInfo)
}
}
}
}
async function OnPlayerJoinGame_Sets_Scoreboard(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}
function requestedSettlementRelease(player:mod.Player,id:number):boolean {
try {
const slot=activeMove(id);
return !!slot && (slot.phase==='requested'||slot.phase==='ack') &&
sameInitialLife(slot) && mod.Equals(slot.player,player);
}catch{return false;}
}
function settlementStillAlive(player:mod.Player):boolean {
try {return mod.GetSoldierState(player,mod.SoldierStateBool.IsAlive)===true;}catch{return false;}
}
function OnPlayerUndeploy_Death_Update_Condition(eventInfo: any): boolean {
const life=scoreLife(eventInfo.eventPlayer);
if(!life || life.held!==(eventInfo.replay===true))return false;
scoreLives.delete(mod.GetObjId(eventInfo.eventPlayer));
if(life.spawnOOB && !life.death && mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,IgnoreOOBPlayerVar))===true){
if(b20Active)++b20Y[3];
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar),false);
return false;
}
return !!mod.GetVariable(GameOngoingGlobalVar);
}
function OnPlayerUndeploy_Death_Update_Action(eventInfo: any) {
if (mod.GetVariable(PlayerDeathsBleedGlobalVar)) {
if(eventInfo.releaseSide===undefined){
ScoreUpdate(mod.GetTeam(eventInfo.eventPlayer),mod.Subtract(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),TeamScoreTeamVar)),1),0,eventInfo.eventPlayer);
} else if(eventInfo.releaseSide===1||eventInfo.releaseSide===2){
const team=mod.GetTeam(eventInfo.releaseSide);
if(team!=null)ScoreUpdate(team,mod.Subtract(mod.GetVariable(mod.ObjectVariable(team,TeamScoreTeamVar)),1),0,eventInfo.eventPlayer);
}
}
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerDeathsPlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerDeathsPlayerVar)),
1))
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar),false)
UpdatePlayerScoreboard(eventInfo.eventPlayer)
Scoreboard()
if(OngoingGlobal_End_Game_Condition())void OngoingGlobal_End_Game_Action();
}
function OnPlayerUndeploy_Death_Update(conditionState: any, eventInfo: any) {
let newState = OnPlayerUndeploy_Death_Update_Condition(eventInfo);
if (!newState) {
return;
}
OnPlayerUndeploy_Death_Update_Action(eventInfo);
}
function OnCapturePointCaptured_On_Capture_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(GameOngoingGlobalVar);
return newState;
}
async function OnCapturePointCaptured_On_Capture_Action(eventInfo: any) {
holdBoundary(eventInfo.eventCapturePoint,true);
scoreObjective(eventInfo.eventCapturePoint,true);
defenseChanged(eventInfo.eventCapturePoint,true);
await mod.Wait(0.2)
Scoreboard()
mod.SetVariable(PlayersOnObjectiveGlobalVar,mod.EmptyArray())
mod.SetVariable(PlayersOnObjectiveGlobalVar,modlib.FilteredArray(
mod.GetPlayersOnPoint(eventInfo.eventCapturePoint),
(currentArrayElement: any) => mod.Equals(
mod.GetTeam(currentArrayElement),
mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint))))
for (let iteratorVar = 0; iteratorVar < mod.CountOf(mod.GetVariable(PlayersOnObjectiveGlobalVar)); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
mod.PlaySound(mod.GetVariable(CapturedSoundGlobalVar),0.6,mod.ValueInArray(mod.GetVariable(PlayersOnObjectiveGlobalVar),mod.GetVariable(iteratorGlobalVar)))
if (mod.GetVariable(mod.ObjectVariable(mod.ValueInArray(mod.GetVariable(PlayersOnObjectiveGlobalVar),mod.GetVariable(iteratorGlobalVar)),CustomAIPlayerVar))) {
await AI_Scouting(mod.ValueInArray(mod.GetVariable(PlayersOnObjectiveGlobalVar),mod.GetVariable(iteratorGlobalVar)),eventInfo)
}
}
ObjectiveVehicleSpawn(eventInfo)
const captureFlag = getCaptureVoiceFlag(eventInfo.eventCapturePoint);
if (mod.GetVariable(EnableVOGlobalVar) && captureFlag !== undefined && captureFlag !== null) {
mod.PlayVO(mod.GetVariable(VO1GlobalVar),mod.VoiceOverEvents2D.ObjectiveCaptured,captureFlag,mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint))
mod.PlayVO(mod.GetVariable(VO2GlobalVar),mod.VoiceOverEvents2D.ObjectiveCapturedEnemy,captureFlag,mod.GetVariable(mod.ObjectVariable(mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint),OtherTeamTeamVar)))
}
}
async function OnCapturePointCaptured_On_Capture(conditionState: any, eventInfo: any) {
let newState = OnCapturePointCaptured_On_Capture_Condition(eventInfo);
if (!newState) {
return;
}
await OnCapturePointCaptured_On_Capture_Action(eventInfo);
}
function OnCapturePointLost_Neutralised_Capturepoint_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(GameOngoingGlobalVar);
return newState;
}
async function OnCapturePointLost_Neutralised_Capturepoint_Action(eventInfo: any) {
holdBoundary(eventInfo.eventCapturePoint,false);
scoreObjective(eventInfo.eventCapturePoint,false);
defenseChanged(eventInfo.eventCapturePoint,false);
await mod.Wait(0.2)
Scoreboard()
const captureFlag = getCaptureVoiceFlag(eventInfo.eventCapturePoint);
if (captureFlag !== undefined && captureFlag !== null) {
if (mod.NotEqualTo(mod.GetPreviousOwnerTeam(eventInfo.eventCapturePoint),mod.GetTeam(0))) {
mod.PlayVO(mod.GetVariable(VO3GlobalVar),mod.VoiceOverEvents2D.ObjectiveNeutralised,captureFlag,mod.GetOwnerProgressTeam(eventInfo.eventCapturePoint))
mod.PlayVO(mod.GetVariable(VO4GlobalVar),mod.VoiceOverEvents2D.ObjectiveLost,captureFlag,mod.GetPreviousOwnerTeam(eventInfo.eventCapturePoint))
} else {
mod.PlayVO(mod.GetVariable(VO3GlobalVar),mod.VoiceOverEvents2D.ObjectiveCapturing,captureFlag,mod.GetOwnerProgressTeam(eventInfo.eventCapturePoint))
}
}
ObjectiveVehicleSpawn(eventInfo)
}
async function OnCapturePointLost_Neutralised_Capturepoint(conditionState: any, eventInfo: any) {
let newState = OnCapturePointLost_Neutralised_Capturepoint_Condition(eventInfo);
if (!newState) {
return;
}
await OnCapturePointLost_Neutralised_Capturepoint_Action(eventInfo);
}
function OngoingGlobal_End_Game_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.Or(
mod.LessThanEqualTo(mod.GetMatchTimeRemaining(),1),
mod.Or(
mod.LessThanEqualTo(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),0),
mod.LessThanEqualTo(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),0))))
return newState;
}
async function OngoingGlobal_End_Game_Action() {
openingHudEnd();
mixFinish();
resetSquadScores();
readyAttackClosed = true;
resetClassMix();
activeReadyAttackLoops = [];
stopPointHoldRound();
scoreLives.clear();
for(const q of lateSlots.values())teamRecord(q,"result","round_end");
closeOpening();
manualSlots.clear();movedHud.clear();
seenAt.clear();joinAt.clear();deploymentAudit.clear();
lateSlots.clear(); enrolledIds.clear(); earlyLife.clear(); startRosterKnown=false;
initialStarted = false;
initialDispatched = false;
++initialEpoch;
mod.SetVariable(GameOngoingGlobalVar,false)
mod.PauseGameModeTime(true)
retireRoundGauges();
if (mod.LessThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
0)) {
ScoreUpdate(mod.GetTeam(1),0)
}
if (mod.LessThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),
0)) {
ScoreUpdate(mod.GetTeam(2),0)
}
if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)))) {
mod.SetMusicParam(mod.MusicParams.Core_IsWinning,1,mod.GetTeam(1))
} else if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)))) {
mod.SetMusicParam(mod.MusicParams.Core_IsWinning,1,mod.GetTeam(2))
} else {
}
Scoreboard()
await mod.Wait(1)
mod.PlayMusic(mod.MusicEvents.Core_EndOfRound_Loop)
mod.SetHUDTicker(mod.GameModeTicker.None)
await Ending_UI()
await mod.Wait(4)
if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)))) {
mod.EndGameMode(mod.GetTeam(1))
} else if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)))) {
mod.EndGameMode(mod.GetTeam(2))
} else {
mod.EndGameMode(mod.GetTeam(0))
}
await mod.Wait(1.6)
mod.SetCameraTypeForAll(mod.Cameras.Fixed,950)
}
async function OngoingGlobal_End_Game(conditionState: any) {
let newState = OngoingGlobal_End_Game_Condition();
if (!conditionState.update(newState)) {
return;
}
await OngoingGlobal_End_Game_Action();
}
function OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo: any): boolean {
const newState = mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar)));
return newState;
}
function OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar),true)
}
function OnPlayerEnterCapturePoint_CapturePoint_UI(conditionState: any, eventInfo: any) {
let newState = OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo);
if (!newState) {
return;
}
OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo);
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar));
return newState;
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OnPointPlayerVar),false)
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI(conditionState: any, eventInfo: any) {
let newState = OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo);
if (!newState) {
return;
}
OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo);
}
async function OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo: any) {
const point = mod.GetObjId(eventInfo.eventInteractPoint);
if (point === 998 || point === 999) {
if (mod.GetVariable(EnableTeamSwitchingGlobalVar)) await manualTeamSwitch(eventInfo.eventPlayer);
return;
}
if (mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventInteractPoint),
700), mod.LessThan(
mod.GetObjId(eventInfo.eventInteractPoint),
750))) {
RepelLogic(mod.Divide(
mod.DistanceBetween(
mod.GetObjectPosition(eventInfo.eventPlayer),
mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(
mod.GetObjId(eventInfo.eventInteractPoint),
50)))),
8),eventInfo)
}
}
async function OnPlayerInteract_Team_Switcher_and_Repel_Logic(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
await OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo);
}
function OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo: any): boolean {
const newState = mod.And(mod.NotEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger),1500), mod.Or(
mod.Or(
mod.And(mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventAreaTrigger),
1100), mod.LessThan(
mod.GetObjId(eventInfo.eventAreaTrigger),
1200)), mod.Equals(
mod.GetTeam(eventInfo.eventPlayer),
mod.GetTeam(2))),
mod.And(mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventAreaTrigger),
1200), mod.LessThan(
mod.GetObjId(eventInfo.eventAreaTrigger),
1300)), mod.Equals(
mod.GetTeam(eventInfo.eventPlayer),
mod.GetTeam(1)))),
mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventAreaTrigger),
1300), mod.LessThan(
mod.GetObjId(eventInfo.eventAreaTrigger),
1400))))
return newState;
}
async function OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo: any) {
if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar)))) {
await OutOfBounds(eventInfo)
}
}
async function OnPlayerEnterAreaTrigger_EnterArea(conditionState: any, eventInfo: any) {
let newState = OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo);
}
function OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo: any) {
if (mod.Equals(
mod.GetObjId(eventInfo.eventAreaTrigger),
1500)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,InvisibleWallTriggeredPlayerVar),false)
} else if (mod.Or(
mod.Or(
mod.Or(
mod.And(mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventAreaTrigger),
1100), mod.LessThan(
mod.GetObjId(eventInfo.eventAreaTrigger),
1200)), mod.Equals(
mod.GetTeam(eventInfo.eventPlayer),
mod.GetTeam(2))),
mod.And(mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventAreaTrigger),
1200), mod.LessThan(
mod.GetObjId(eventInfo.eventAreaTrigger),
1300)), mod.Equals(
mod.GetTeam(eventInfo.eventPlayer),
mod.GetTeam(1)))),
mod.And(mod.GreaterThanEqualTo(
mod.GetObjId(eventInfo.eventAreaTrigger),
1300), mod.LessThan(
mod.GetObjId(eventInfo.eventAreaTrigger),
1400))),
mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAlive)))) {
DisableOutOfBounds(eventInfo)
} else {
}
}
function OnPlayerExitAreaTrigger_Exit_Area(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}
function OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo: any): boolean {
const newState = mod.Equals(
mod.GetObjId(eventInfo.eventAreaTrigger),
1500)
return newState;
}
async function OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,InvisibleWallTriggeredPlayerVar),true)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerPositionPlayerVar),mod.GetObjectPosition(eventInfo.eventPlayer))
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerMovementPlayerVar),mod.CreateVector(mod.XComponentOf(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateVector.GetLinearVelocity)),0,mod.ZComponentOf(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateVector.GetLinearVelocity))))
if (mod.Equals(
mod.RoundToInteger(mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))),
0)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerRotationPlayerVar),mod.Add(
mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))))
} else {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerRotationPlayerVar),mod.Subtract(
mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))))
}
if (mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsVaulting)) {
await mod.Wait(0.35)
}
if (mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PushBackDistancePlayerVar),-5)
} else {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PushBackDistancePlayerVar),-0.6)
}
mod.Teleport(eventInfo.eventPlayer,mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerPositionPlayerVar)),
mod.Multiply(mod.Normalize(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerMovementPlayerVar))),mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PushBackDistancePlayerVar)))),mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerRotationPlayerVar)))
}
async function OnPlayerEnterAreaTrigger_Area_Trigger(conditionState: any, eventInfo: any) {
let newState = OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo);
}
async function OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo: any) {
const life=scoreLife(eventInfo.eventPlayer);
if(!life)return;
const id=mod.GetObjId(eventInfo.eventPlayer);
const current=()=>scoreLife(eventInfo.eventPlayer)===life && !life.held && !life.death;
await mod.Wait(0.1)
if (current()) {
if (mod.Or(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar)),
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,InvisibleWallTriggeredPlayerVar)))) {
await mod.Wait(0.6)
if (current()) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,IgnoreOOBPlayerVar),true)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,InvisibleWallTriggeredPlayerVar),false)
life.spawnOOB=true;
try { mod.UndeployPlayer(eventInfo.eventPlayer); }
catch(error){
life.spawnOOB=false;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,IgnoreOOBPlayerVar),false);
throw error;
}
miniNote(eventInfo.eventPlayer,"s101")
await mod.Wait(2)
life.spawnOOB=false;
if(!mod.IsPlayerValid(eventInfo.eventPlayer) || (scoreLives.has(id) && scoreLives.get(id)!==life))return;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,IgnoreOOBPlayerVar),false)
}
}
}
}
async function OnPlayerDeployed_Undeploy_Is_OOB(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
await OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo);
}
function OngoingGlobal_VO_Low_Time_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.And(mod.GetVariable(EnableVOGlobalVar), mod.LessThanEqualTo(mod.GetMatchTimeRemaining(),300)));
return newState;
}
function OngoingGlobal_VO_Low_Time_Action() {
mod.PlayVO(mod.GetVariable(VO5GlobalVar),mod.VoiceOverEvents2D.TimeLow,mod.VoiceOverFlags.Alpha,mod.GetTeam(1))
mod.PlayVO(mod.GetVariable(VO6GlobalVar),mod.VoiceOverEvents2D.TimeLow,mod.VoiceOverFlags.Alpha,mod.GetTeam(2))
}
function OngoingGlobal_VO_Low_Time(conditionState: any) {
let newState = OngoingGlobal_VO_Low_Time_Condition();
if (!conditionState.update(newState)) {
return;
}
OngoingGlobal_VO_Low_Time_Action();
}
function OngoingGlobal_VO_Winning_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.And(mod.GetVariable(EnableVOGlobalVar), mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)))))
return newState;
}
function OngoingGlobal_VO_Winning_Action() {
mod.PlayVO(mod.GetVariable(VO5GlobalVar),mod.VoiceOverEvents2D.ProgressMidWinning,mod.VoiceOverFlags.Alpha,mod.GetTeam(1))
mod.PlayVO(mod.GetVariable(VO6GlobalVar),mod.VoiceOverEvents2D.ProgressMidLosing,mod.VoiceOverFlags.Alpha,mod.GetTeam(2))
}
function OngoingGlobal_VO_Winning(conditionState: any) {
let newState = OngoingGlobal_VO_Winning_Condition();
if (!conditionState.update(newState)) {
return;
}
OngoingGlobal_VO_Winning_Action();
}
function OngoingGlobal_VO_Winning1_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.And(mod.GetVariable(EnableVOGlobalVar), mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)))))
return newState;
}
function OngoingGlobal_VO_Winning1_Action() {
mod.PlayVO(mod.GetVariable(VO5GlobalVar),mod.VoiceOverEvents2D.ProgressMidWinning,mod.VoiceOverFlags.Alpha,mod.GetTeam(2))
mod.PlayVO(mod.GetVariable(VO6GlobalVar),mod.VoiceOverEvents2D.ProgressMidLosing,mod.VoiceOverFlags.Alpha,mod.GetTeam(1))
}
function OngoingGlobal_VO_Winning1(conditionState: any) {
let newState = OngoingGlobal_VO_Winning1_Condition();
if (!conditionState.update(newState)) {
return;
}
OngoingGlobal_VO_Winning1_Action();
}
function OngoingGlobal_VO_Low_Tickets_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.And(mod.GetVariable(EnableVOGlobalVar), mod.LessThanEqualTo(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),mod.GetVariable(LowTicketMusicGlobalVar))));
return newState;
}
function OngoingGlobal_VO_Low_Tickets_Action() {
mod.PlayVO(mod.GetVariable(VO5GlobalVar),mod.VoiceOverEvents2D.PlayerCountFriendlyLow,mod.VoiceOverFlags.Alpha,mod.GetTeam(1))
mod.PlayVO(mod.GetVariable(VO6GlobalVar),mod.VoiceOverEvents2D.PlayerCountEnemyLow,mod.VoiceOverFlags.Alpha,mod.GetTeam(2))
}
function OngoingGlobal_VO_Low_Tickets(conditionState: any) {
let newState = OngoingGlobal_VO_Low_Tickets_Condition();
if (!conditionState.update(newState)) {
return;
}
OngoingGlobal_VO_Low_Tickets_Action();
}
function OngoingGlobal_VO_Low_Tickets1_Condition(): boolean {
const newState = mod.And(mod.GetVariable(GameOngoingGlobalVar), mod.And(mod.GetVariable(EnableVOGlobalVar), mod.LessThanEqualTo(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),mod.GetVariable(LowTicketMusicGlobalVar))));
return newState;
}
function OngoingGlobal_VO_Low_Tickets1_Action() {
mod.PlayVO(mod.GetVariable(VO5GlobalVar),mod.VoiceOverEvents2D.PlayerCountFriendlyLow,mod.VoiceOverFlags.Alpha,mod.GetTeam(2))
mod.PlayVO(mod.GetVariable(VO6GlobalVar),mod.VoiceOverEvents2D.PlayerCountEnemyLow,mod.VoiceOverFlags.Alpha,mod.GetTeam(1))
}
function OngoingGlobal_VO_Low_Tickets1(conditionState: any) {
let newState = OngoingGlobal_VO_Low_Tickets1_Condition();
if (!conditionState.update(newState)) {
return;
}
OngoingGlobal_VO_Low_Tickets1_Action();
}
async function OnSpawnerSpawned_AI_Scout_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,RuntimeSoldierAvailablePlayerVar),true)
initializePlayerCounters(eventInfo.eventPlayer)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar),true)
if (mod.Equals(
mod.GetTeam(eventInfo.eventPlayer),
mod.GetTeam(1))) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,botIDPlayerVar),mod.Multiply(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NameIndexTeamVar)),10))
} else {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,botIDPlayerVar),mod.Multiply(mod.Add(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NameIndexTeamVar)),
mod.CountOf(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),BotNamesTeamVar)))),10))
}
await mod.Wait(0.5)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
mod.SetPlayerIncomingDamageFactor(eventInfo.eventPlayer,0.5)
if (mod.Equals(
mod.GetVariable(AIDifficultyGlobalVar),
1)) {
mod.EnableInputRestriction(eventInfo.eventPlayer,mod.RestrictedInputs.Zoom,true)
}
await AI_Deploy(eventInfo)
}
}
async function OnSpawnerSpawned_AI_Scout(conditionState: any, eventInfo: any) {
let newState = true;
if (!newState) {
return;
}
await OnSpawnerSpawned_AI_Scout_Action(eventInfo);
}
function OnPlayerEnterCapturePoint_AI_Find_New_Objective_Condition(eventInfo: any): boolean {
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
const newState = mod.And(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar)), mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle)));
return newState;
}
async function OnPlayerEnterCapturePoint_AI_Find_New_Objective_Action(eventInfo: any) {
if (mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer),mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint))) {
await mod.Wait(1.5)
if(revivePaused(eventInfo.eventPlayer))return;
if(skipPoint(eventInfo.eventPlayer,eventInfo.eventCapturePoint))return;
if(activeContestByPoint(eventInfo.eventCapturePoint)&&keepDefense(eventInfo.eventPlayer))return;
const target = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_TargetPlayerVar));
if (target !== undefined && target !== null && mod.IsType(target,mod.Types.CapturePoint)) {
if (mod.Equals(
eventInfo.eventCapturePoint,
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_TargetPlayerVar)))) {
if (isRuntimeSoldierAvailable(eventInfo.eventPlayer) && mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAlive)) {
sprintRetire(eventInfo.eventPlayer,true);
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),0)
if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar))) {
mod.AIBattlefieldBehavior(eventInfo.eventPlayer)
} else {
mod.AIDefendPositionBehavior(eventInfo.eventPlayer,mod.GetObjectPosition(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_TargetPlayerVar))),0,20)
}
}
}
}
} else {
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
}
}
async function OnPlayerEnterCapturePoint_AI_Find_New_Objective(conditionState: any, eventInfo: any) {
let newState = OnPlayerEnterCapturePoint_AI_Find_New_Objective_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerEnterCapturePoint_AI_Find_New_Objective_Action(eventInfo);
}
function OnSpawnerSpawned_AI_Ready_For_Attack_Condition(eventInfo: any): boolean {
const newState = mod.And(mod.LessThanEqualTo(mod.GetVariable(MaxCustomAIGlobalVar),70), mod.NotEqualTo(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,LoopRunningAIReadyForAttackPlayerVar)),1));
return newState;
}
async function OnSpawnerSpawned_AI_Ready_For_Attack_Action(eventInfo: any) {
const epoch = initialEpoch;
const roundLoops = activeReadyAttackLoops;
const current = () => !readyAttackClosed && epoch === initialEpoch && mod.IsPlayerValid(eventInfo.eventPlayer);
if (!current()) return;
const playerId = mod.GetObjId(eventInfo.eventPlayer)
roundLoops.push(playerId)
try {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,LoopRunningAIReadyForAttackPlayerVar),1)
await mod.Wait(mod.RandomReal(2,3))
while (current()) {
if (isRuntimeSoldierAvailable(eventInfo.eventPlayer) && mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAlive)) {
if (mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle))) {
if (mod.LessThan(
mod.DistanceBetween(
mod.GetObjectPosition(mod.ClosestPlayerTo(mod.GetObjectPosition(eventInfo.eventPlayer),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),OtherTeamTeamVar)))),
mod.GetObjectPosition(eventInfo.eventPlayer)),
25)) {
defenseInterrupt(eventInfo.eventPlayer);
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_DefendingPlayerVar),true)
mod.AISetTarget(eventInfo.eventPlayer,mod.ClosestPlayerTo(mod.GetObjectPosition(eventInfo.eventPlayer),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),OtherTeamTeamVar))))
if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar))) {
mod.AISetMoveSpeed(eventInfo.eventPlayer,mod.MoveSpeed.Sprint)
mod.AIBattlefieldBehavior(eventInfo.eventPlayer)
} else {
mod.AIDefendPositionBehavior(eventInfo.eventPlayer,mod.GetObjectPosition(mod.ClosestPlayerTo(mod.GetObjectPosition(eventInfo.eventPlayer),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),OtherTeamTeamVar)))),10,25)
mod.AISetMoveSpeed(eventInfo.eventPlayer,mod.MoveSpeed.InvestigateRun)
}
await mod.Wait(15)
if (!current()) return;
const inAction = isRuntimeSoldierAvailable(eventInfo.eventPlayer)
? mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar))
: undefined;
if (inAction !== undefined && inAction !== null && mod.Not(inAction)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_DefendingPlayerVar),false)
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
if (!current()) return;
}
} else {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_DefendingPlayerVar),false)
}
}
}
await mod.Wait(1.5)
}
} finally {
if (current()) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,LoopRunningAIReadyForAttackPlayerVar),0)
}
const activeIndex = roundLoops.indexOf(playerId);
if (activeIndex >= 0) roundLoops.splice(activeIndex,1);
}
}
async function OnSpawnerSpawned_AI_Ready_For_Attack(conditionState: any, eventInfo: any) {
let newState = OnSpawnerSpawned_AI_Ready_For_Attack_Condition(eventInfo);
if (!newState) {
return;
}
await OnSpawnerSpawned_AI_Ready_For_Attack_Action(eventInfo);
}
function OnPlayerDamaged_AI_Target_Shooter_Condition(eventInfo: any): boolean {
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
const newState = mod.And(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar)), mod.And(mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar))), mod.And(mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer),mod.GetTeam(eventInfo.eventOtherPlayer)), mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle)))));
return newState;
}
async function OnPlayerDamaged_AI_Target_Shooter_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),0)
defenseInterrupt(eventInfo.eventPlayer);
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar),true)
mod.AISetTarget(eventInfo.eventPlayer,eventInfo.eventOtherPlayer)
if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),NecromorphsTeamVar))) {
mod.AISetMoveSpeed(eventInfo.eventPlayer,mod.MoveSpeed.Sprint)
mod.AIBattlefieldBehavior(eventInfo.eventPlayer)
} else {
mod.AIDefendPositionBehavior(eventInfo.eventPlayer,mod.GetObjectPosition(eventInfo.eventPlayer),0,15)
mod.AISetMoveSpeed(eventInfo.eventPlayer,mod.MoveSpeed.InvestigateRun)
if(!reviveSlots.has(mod.GetObjId(eventInfo.eventPlayer))||mod.IsInventorySlotActive(eventInfo.eventPlayer,mod.InventorySlots.PrimaryWeapon)===true||mod.IsInventorySlotActive(eventInfo.eventPlayer,mod.InventorySlots.SecondaryWeapon)===true)
mod.AIForceFire(eventInfo.eventPlayer,2)
}
await mod.Wait(10)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar))) {
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar),false)
}
}
}
async function OnPlayerDamaged_AI_Target_Shooter(conditionState: any, eventInfo: any) {
let newState = OnPlayerDamaged_AI_Target_Shooter_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerDamaged_AI_Target_Shooter_Action(eventInfo);
}
function OnPlayerExitVehicle_AI_Exit_Vehicle_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar));
return newState;
}
async function OnPlayerExitVehicle_AI_Exit_Vehicle_Action(eventInfo: any) {
await mod.Wait(3)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),0)
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
}
}
async function OnPlayerExitVehicle_AI_Exit_Vehicle(conditionState: any, eventInfo: any) {
let newState = OnPlayerExitVehicle_AI_Exit_Vehicle_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerExitVehicle_AI_Exit_Vehicle_Action(eventInfo);
}
function OnPlayerEnterVehicle_AI_Enter_Vehicle_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar));
return newState;
}
async function OnPlayerEnterVehicle_AI_Enter_Vehicle_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),0)
await mod.Wait(1)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,StartPositionPlayerVar),mod.GetObjectPosition(eventInfo.eventPlayer))
}
await mod.Wait(15)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
if (isRuntimeSoldierAvailable(eventInfo.eventPlayer) && mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle)) {
if (mod.LessThan(
mod.DistanceBetween(
mod.GetObjectPosition(eventInfo.eventPlayer),
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,StartPositionPlayerVar))),
3)) {
mod.ForcePlayerExitVehicle(eventInfo.eventPlayer,mod.GetVehicleFromPlayer(eventInfo.eventPlayer))
}
}
}
}
async function OnPlayerEnterVehicle_AI_Enter_Vehicle(conditionState: any, eventInfo: any) {
let newState = OnPlayerEnterVehicle_AI_Enter_Vehicle_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerEnterVehicle_AI_Enter_Vehicle_Action(eventInfo);
}
function OnAIMoveToFailed_AI_Retry_Move_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar));
return newState;
}
async function OnAIMoveToFailed_AI_Retry_Move_Action(eventInfo: any) {
if(defenseOrders.size)try{
const id=mod.GetObjId(eventInfo.eventPlayer),o=defenseOrders.get(id);
if(o&&scoreLives.get(id)===o.life){
defenseOrders.delete(id);defenseFailed.set(id,{life:o.life,until:mod.GetMatchTimeElapsed()+3});
}
}catch(error){defenseFault("failed",error);}
await AI_MoveFail(eventInfo)
}
async function OnAIMoveToFailed_AI_Retry_Move(conditionState: any, eventInfo: any) {
let newState = OnAIMoveToFailed_AI_Retry_Move_Condition(eventInfo);
if (!newState) {
return;
}
await OnAIMoveToFailed_AI_Retry_Move_Action(eventInfo);
}
function OnAIMoveToSucceeded_AI_Reach_Target_Condition(eventInfo: any): boolean {
const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar));
return newState;
}
async function OnAIMoveToSucceeded_AI_Reach_Target_Action(eventInfo: any) {
if(keepDefense(eventInfo.eventPlayer))return;
if (mod.And(mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar))), mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_DefendingPlayerVar))))) {
await AI_MoveFail(eventInfo)
} else {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),0)
}
}
async function OnAIMoveToSucceeded_AI_Reach_Target(conditionState: any, eventInfo: any) {
let newState = OnAIMoveToSucceeded_AI_Reach_Target_Condition(eventInfo);
if (!newState) {
return;
}
await OnAIMoveToSucceeded_AI_Reach_Target_Action(eventInfo);
}
function OnPlayerEarnedKill_AI_Target_Shooter_Condition(eventInfo: any): boolean {
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
const newState = mod.And(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar)), mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle)));
return newState;
}
async function OnPlayerEarnedKill_AI_Target_Shooter_Action(eventInfo: any) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),0)
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar),false)
}
async function OnPlayerEarnedKill_AI_Target_Shooter(conditionState: any, eventInfo: any) {
let newState = OnPlayerEarnedKill_AI_Target_Shooter_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerEarnedKill_AI_Target_Shooter_Action(eventInfo);
}
function OnPlayerEarnedKillAssist_AI_Target_Shooter_Condition(eventInfo: any): boolean {
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return false;
return mod.And(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CustomAIPlayerVar)), mod.And(mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer),mod.GetTeam(eventInfo.eventOtherPlayer)), mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle))));
}
async function OnPlayerEarnedKillAssist_AI_Target_Shooter_Action(eventInfo: any) {
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar),false)
}
async function OnPlayerEarnedKillAssist_AI_Target_Shooter(conditionState: any, eventInfo: any) {
let newState = OnPlayerEarnedKillAssist_AI_Target_Shooter_Condition(eventInfo);
if (!newState) {
return;
}
await OnPlayerEarnedKillAssist_AI_Target_Shooter_Action(eventInfo);
}
function Scoreboard() {
mod.SetScoreboardColumnNames(mod.Message("Score"),mod.Message("K"),mod.Message("D"),mod.Message("A"),mod.Message("Captures"))
mod.SetScoreboardHeader(mod.Message("{}: {}",mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),FactionTeamVar)),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar))),mod.Message("{}: {}",mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),FactionTeamVar)),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar))))
updateRoundTimer();
if (mod.Or(
mod.LessThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
mod.GetVariable(LowTicketMusicGlobalVar)),
mod.LessThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),
mod.GetVariable(LowTicketMusicGlobalVar)))) {
if (mod.LessThan(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)))) {
mod.SetVariable(EndMusicIntensityGlobalVar,mod.Multiply(mod.Divide(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1),TeamScoreTeamVar)),
mod.GetVariable(LowTicketMusicGlobalVar)),4))
} else {
mod.SetVariable(EndMusicIntensityGlobalVar,mod.Multiply(mod.Divide(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),TeamScoreTeamVar)),
mod.GetVariable(LowTicketMusicGlobalVar)),4))
}
if (mod.GreaterThan(
mod.GetVariable(EndMusicIntensityGlobalVar),
4)) {
mod.SetVariable(EndMusicIntensityGlobalVar,4)
}
}
}
function UpdatePlayerScoreboard(Player: any) {
const customAI = mod.GetVariable(mod.ObjectVariable(Player,CustomAIPlayerVar));
if (customAI === undefined || customAI === null || !customAI) {
mod.SetScoreboardPlayerValues(Player,getPlayerCounter(Player,ScorePlayerVar),getPlayerCounter(Player,PlayerKillsPlayerVar),getPlayerCounter(Player,PlayerDeathsPlayerVar),getPlayerCounter(Player,KillAssistsPlayerVar),getPlayerCounter(Player,CapturesPlayerVar))
} else {
const botId = mod.GetVariable(mod.ObjectVariable(Player,botIDPlayerVar));
if (typeof botId === 'number' && Number.isInteger(botId) && botId >= 0) {
AI_ScoreUpdate(Player,botId)
const stats = mod.GetVariable(botStatsGlobalVar);
mod.SetScoreboardPlayerValues(Player,numberOrZero(valueInArrayIfPresent(stats,botId+1)),numberOrZero(valueInArrayIfPresent(stats,botId+2)),numberOrZero(valueInArrayIfPresent(stats,botId+3)),numberOrZero(valueInArrayIfPresent(stats,botId+4)),numberOrZero(valueInArrayIfPresent(stats,botId+5)))
} else {
mod.SetScoreboardPlayerValues(Player,getPlayerCounter(Player,ScorePlayerVar),getPlayerCounter(Player,PlayerKillsPlayerVar),getPlayerCounter(Player,PlayerDeathsPlayerVar),getPlayerCounter(Player,KillAssistsPlayerVar),getPlayerCounter(Player,CapturesPlayerVar))
}
}
}
function CapturePointSetup(Objective: any) {
mod.SetCapturePointCapturingTime(Objective,mod.GetVariable(FlagCaptureTimeGlobalVar))
mod.SetCapturePointNeutralizationTime(Objective,mod.GetVariable(FlagNeutralTimeGlobalVar))
mod.EnableGameModeObjective(Objective,true)
mod.SetMaxCaptureMultiplier(Objective,3)
if (mod.GetVariable(ConquestAssaultGlobalVar)) {
mod.SetCapturePointOwner(Objective,mod.GetTeam(2))
}
}
function ObjectiveVehicleSpawn(eventInfo: any) {
mod.SetVariable(VehicleSpawnersGlobalVar,mod.Add(
mod.Multiply(mod.Subtract(
mod.GetObjId(eventInfo.eventCapturePoint),
200),10),
600))
if (mod.Equals(
mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint),
mod.GetTeam(1))) {
for (let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar); iteratorVar < mod.Add(
mod.GetVariable(VehicleSpawnersGlobalVar),
5); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar),true)
setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar),5),false)
}
} else if (mod.Equals(
mod.GetCurrentOwnerTeam(eventInfo.eventCapturePoint),
mod.GetTeam(2))) {
for (let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar); iteratorVar < mod.Add(
mod.GetVariable(VehicleSpawnersGlobalVar),
5); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar),false)
setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar),5),true)
}
} else {
for (let iteratorVar = mod.GetVariable(VehicleSpawnersGlobalVar); iteratorVar < mod.Add(
mod.GetVariable(VehicleSpawnersGlobalVar),
5); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
setVehicleSpawnerAutoSpawnIfValid(mod.GetVariable(iteratorGlobalVar),false)
setVehicleSpawnerAutoSpawnIfValid(mod.Add(mod.GetVariable(iteratorGlobalVar),5),false)
}
}
}
function AppendToArray(Value: string) {
mod.SetVariable(AppendGlobalVar,mod.AppendToArray(mod.GetVariable(AppendGlobalVar),Value))
}
function getCaptureVoiceFlag(capturePoint: any): any {
if (capturePoint === undefined || capturePoint === null) return undefined;
const capturePointId = mod.GetObjId(capturePoint);
if (typeof capturePointId !== 'number' || !Number.isInteger(capturePointId)) return undefined;
return valueInArrayIfPresent(mod.GetVariable(FlagAnnounceGlobalVar),capturePointId-200);
}
function UniquePlayerUI1() {
const flagLetters = mod.GetVariable(FlagLettersGlobalVar);
if (flagLetters === undefined || flagLetters === null) return;
mod.SetVariable(ID_PoolGlobalVar,mod.EmptyArray())
mod.SetVariable(AppendGlobalVar,mod.EmptyArray())
for (let iteratorVar = 0; iteratorVar < mod.CountOf(flagLetters); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
mod.SetVariable(tempGlobalVar,mod.ValueInArray(flagLetters,mod.GetVariable(iteratorGlobalVar)))
AppendToArray(mod.Concat(mod.GetVariable(tempGlobalVar),"a"))
AppendToArray(mod.Concat(mod.GetVariable(tempGlobalVar),"b"))
AppendToArray(mod.Concat(mod.GetVariable(tempGlobalVar),"c"))
AppendToArray(mod.Concat(mod.GetVariable(tempGlobalVar),"d"))
}
mod.SetVariable(ID_PoolGlobalVar,mod.GetVariable(AppendGlobalVar))
}
const BLACK = () => mod.CreateVector(0, 0, 0);
function find(name: string, root?: mod.UIWidget): mod.UIWidget {
return root === undefined ? mod.FindUIWidgetWithName(name) : mod.FindUIWidgetWithName(name, root);
}
function message(
value: string | number,
arg0?: string | number | mod.Player,
arg1?: string | number | mod.Player,
arg2?: string | number | mod.Player,
): mod.Message {
if (arg2 !== undefined && arg0 !== undefined && arg1 !== undefined) return mod.Message(value, arg0, arg1, arg2);
if (arg1 !== undefined && arg0 !== undefined) return mod.Message(value, arg0, arg1);
if (arg0 !== undefined) return mod.Message(value, arg0);
return mod.Message(value);
}
function addText(
name: string,
position: mod.Vector,
size: mod.Vector,
parent: mod.UIWidget,
msg: mod.Message,
textSize: number,
textColor: mod.Vector,
bgColor: mod.Vector,
bgAlpha: number,
bgFill: mod.UIBgFill,
receiver?: mod.Player | mod.Team,
): void {
if (receiver === undefined) {
mod.AddUIText(
name,
position,
size,
mod.UIAnchor.TopCenter,
parent,
true,
0,
bgColor,
bgAlpha,
bgFill,
msg,
textSize,
textColor,
1,
mod.UIAnchor.Center,
);
return;
}
mod.AddUIText(
name,
position,
size,
mod.UIAnchor.TopCenter,
parent,
true,
0,
bgColor,
bgAlpha,
bgFill,
msg,
textSize,
textColor,
1,
mod.UIAnchor.Center,
receiver,
);
}
type PointGaugeReading = { ownerId: number | undefined; stage: number; owned: boolean; neutral: boolean; growing: boolean; value?: number };
type PointGaugeEntry = { value: mod.UIWidget; panel: mod.UIWidget; marks: mod.UIWidget[]; x: number;
valueText: string; valueColor: string; markColors: string[]; markAlphas: number[]; marksVisible: boolean };
type PointGaugeSide = { backplate: mod.UIWidget; status: mod.UIWidget; total: mod.UIWidget; x: number; statusKind: string; totalCents: number };
type PointGaugeView = { viewerTeamId: number; receiver: mod.Team; name: string; root: mod.UIWidget;
entries: Map<number, PointGaugeEntry>; layout: string; friendly: PointGaugeSide; enemy: PointGaugeSide };
const POINT_GAUGE_IDS = [200, 201, 202, 203, 204, 205];
const pointGaugeViews = new Map<number, PointGaugeView>();
function pointGaugeReading(record: PointHoldRecord): PointGaugeReading {
if (!record.known || !record.listed) return { ownerId: undefined, stage: 0, owned: false, neutral: false, growing: false };
if (record.ownerId === NEUTRAL_TEAM_ID) return { ownerId: NEUTRAL_TEAM_ID, stage: 0, owned: false, neutral: true, growing: false };
if (record.ownerId !== TEAM_1_ID && record.ownerId !== TEAM_2_ID) return { ownerId: undefined, stage: 0, owned: false, neutral: false, growing: false };
return { ownerId: record.ownerId,
stage: Math.min(3, Math.floor(record.heldSeconds / (POINT_HOLD_MATURITY_SECONDS / 3))),
owned: true, neutral: false,
growing: pointHoldRoundActive && mod.GetVariable(GameOngoingGlobalVar) && !readyAttackClosed && record.heldSeconds < POINT_HOLD_MATURITY_SECONDS,
value: 2 * Math.min(record.heldSeconds / POINT_HOLD_MATURITY_SECONDS, 1) };
}
function pointGaugeColor(key: string): mod.Vector {
if (key === "friendly") return mod.CreateVector(77 / 255, 141 / 255, 1);
if (key === "enemy") return mod.CreateVector(1, 77 / 255, 77 / 255);
if (key === "empty") return mod.CreateVector(51 / 255, 64 / 255, 80 / 255);
return mod.CreateVector(167 / 255, 178 / 255, 193 / 255);
}
function pointGaugeDecimalMessage(key: string, cents: number): mod.Message {
return message(key, Math.floor(cents / 100), Math.floor(cents / 10) % 10, cents % 10);
}
function createPointGaugeSide(receiver: mod.Team, parent: mod.UIWidget, name: string, x: number, color: string): PointGaugeSide {
mod.AddUIContainer(name + "_Backplate", mod.CreateVector(x, 130, 0), mod.CreateVector(156, 49, 0), mod.UIAnchor.TopCenter,
parent, true, 0, BLACK(), 0.68, mod.UIBgFill.Solid, receiver);
const backplate = find(name + "_Backplate", parent);
addText(name + "_State", mod.CreateVector(0, 4, 0), mod.CreateVector(150, 22, 0), backplate,
message(mod.stringkeys.dev50_status_unknown), 17, pointGaugeColor(color), BLACK(), 0, mod.UIBgFill.None, receiver);
addText(name + "_Total", mod.CreateVector(0, 27, 0), mod.CreateVector(150, 18, 0), backplate,
message(mod.stringkeys.dev50_total_unknown), 11, pointGaugeColor(color), BLACK(), 0, mod.UIBgFill.None, receiver);
return { backplate, status: find(name + "_State", backplate), total: find(name + "_Total", backplate), x, statusKind: "unknown", totalCents: -1 };
}
function createPointGaugeHud(receiver: mod.Team, parent: mod.UIWidget, parentName: string): void {
const viewerTeamId = teamId(receiver);
const name = parentName + "_PointGauges";
if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
mod.AddUIContainer(name, mod.CreateVector(0, 0, 0), mod.CreateVector(2000, 2000, 0), mod.UIAnchor.TopCenter,
parent, true, 0, BLACK(), 0, mod.UIBgFill.None, receiver);
const root = find(name);
mod.SetUIWidgetDepth(root, mod.UIDepth.AboveGameUI);
const friendly = createPointGaugeSide(receiver, root, name + "_Friendly", -83, "friendly");
const enemy = createPointGaugeSide(receiver, root, name + "_Enemy", 83, "enemy");
pointGaugeViews.set(viewerTeamId, { viewerTeamId, receiver, name, root, entries: new Map<number, PointGaugeEntry>(), layout: "", friendly, enemy });
updatePointGaugeHud();
}
function createPointGaugeEntry(view: PointGaugeView, pointId: number, x: number): PointGaugeEntry {
const prefix = view.name + "_" + pointId;
mod.AddUIContainer(prefix + "_Panel", mod.CreateVector(x, 130, 0), mod.CreateVector(34, 32, 0), mod.UIAnchor.TopCenter,
view.root, false, 0, BLACK(), 0.55, mod.UIBgFill.Solid, view.receiver);
addText(prefix + "_Value", mod.CreateVector(x, 163, 0), mod.CreateVector(40, 18, 0), view.root,
message(mod.stringkeys.dev50_gauge_unknown), 12, pointGaugeColor("neutral"), BLACK(), 0, mod.UIBgFill.None, view.receiver);
const marks: mod.UIWidget[] = [];
for (let i = 0; i < 3; i += 1) {
const name = prefix + "_Mark_" + i;
mod.AddUIContainer(name, mod.CreateVector(x, 132 + i * 9, 0), mod.CreateVector(28, 6, 0), mod.UIAnchor.TopCenter,
view.root, false, 0, pointGaugeColor("empty"), 1, mod.UIBgFill.Solid, view.receiver);
marks.push(find(name, view.root));
}
return { value: find(prefix + "_Value", view.root), panel: find(prefix + "_Panel", view.root), marks, x,
valueText: "?", valueColor: "neutral", markColors: ["empty", "empty", "empty"], markAlphas: [1, 1, 1], marksVisible: false };
}
function updatePointGaugeSide(side: PointGaugeSide, total: number, kind: string): void {
if (side.statusKind !== kind) {
const key = kind === "advantage" ? mod.stringkeys.dev50_status_advantage : kind === "disadvantage" ? mod.stringkeys.dev50_status_disadvantage :
kind === "tie" ? mod.stringkeys.dev50_status_tie : mod.stringkeys.dev50_status_unknown;
mod.SetUITextLabel(side.status, message(key)); side.statusKind = kind;
}
const cents = kind === "unknown" ? -1 : Math.round(total * 100);
if (side.totalCents !== cents) {
mod.SetUITextLabel(side.total, cents < 0 ? message(mod.stringkeys.dev50_total_unknown) : pointGaugeDecimalMessage(mod.stringkeys.dev50_total, cents));
side.totalCents = cents;
}
}
function updatePointGaugeHud(): void {
if (pointGaugeViews.size === 0) return;
const ids = POINT_GAUGE_IDS.filter(id => pointHoldRecords.has(id));
const readings = ids.map(id => pointGaugeReading(pointHoldRecords.get(id)!));
const layout = ids.join(",");
const nextAlpha = gaugeSecond >= 0 && gaugeSecond % 2 === 0 ? 0.70 : 0.35;
const receivingTeamId = pointHoldReceivingTeamId();
const complete = pointHoldRoundActive && mod.GetVariable(GameOngoingGlobalVar) && !readyAttackClosed && pointHoldPressureAt >= 0 && receivingTeamId !== undefined;
for (const view of pointGaugeViews.values()) {
if (view.layout !== layout) {
for (let n = 0; n < ids.length; n += 1) {
const x = (n - (ids.length - 1) / 2) * 44;
let entry = view.entries.get(ids[n]);
if (entry === undefined) {
entry = createPointGaugeEntry(view, ids[n], x); view.entries.set(ids[n], entry);
} else if (entry.x !== x) {
mod.SetUIWidgetPosition(entry.value, mod.CreateVector(x, 163, 0));
mod.SetUIWidgetPosition(entry.panel, mod.CreateVector(x, 130, 0));
for (let i = 0; i < 3; i += 1) mod.SetUIWidgetPosition(entry.marks[i], mod.CreateVector(x, 132 + i * 9, 0));
entry.x = x;
}
}
const sideX = ids.length === 0 ? 83 : (ids.length - 1) * 22 + 100;
for (const [side, x] of [[view.friendly, -sideX], [view.enemy, sideX]] as [PointGaugeSide, number][]) {
if (side.x !== x) {
mod.SetUIWidgetPosition(side.backplate, mod.CreateVector(x, 130, 0)); side.x = x;
}
}
view.layout = layout;
}
const friendlyTotal = view.viewerTeamId === TEAM_1_ID ? pointHoldTeam1Pressure : pointHoldTeam2Pressure;
const enemyTotal = view.viewerTeamId === TEAM_1_ID ? pointHoldTeam2Pressure : pointHoldTeam1Pressure;
const friendlyKind = !complete ? "unknown" : receivingTeamId === NEUTRAL_TEAM_ID ? "tie" : receivingTeamId === view.viewerTeamId ? "disadvantage" : "advantage";
const enemyKind = !complete ? "unknown" : friendlyKind === "tie" ? "tie" : friendlyKind === "advantage" ? "disadvantage" : "advantage";
updatePointGaugeSide(view.friendly, friendlyTotal, friendlyKind);
updatePointGaugeSide(view.enemy, enemyTotal, enemyKind);
for (let n = 0; n < ids.length; n += 1) {
const entry = view.entries.get(ids[n])!;
const reading = readings[n];
const color = reading.owned ? reading.ownerId === view.viewerTeamId ? "friendly" : "enemy" : "neutral";
const cents = reading.owned ? Math.round(reading.value! * 100) : -1;
const valueText = reading.owned ? String(cents) : reading.neutral ? "—" : "?";
if (entry.valueText !== valueText) {
mod.SetUITextLabel(entry.value, reading.owned ? pointGaugeDecimalMessage(mod.stringkeys.dev50_decimal, cents) :
message(reading.neutral ? mod.stringkeys.dev50_gauge_neutral : mod.stringkeys.dev50_gauge_unknown));
entry.valueText = valueText;
}
if (entry.valueColor !== color) {
mod.SetUITextColor(entry.value, pointGaugeColor(color)); entry.valueColor = color;
}
for (let i = 0; i < 3; i += 1) {
const next = reading.growing && i === 2 - reading.stage;
const markColor = i >= 3 - reading.stage || next ? color : "empty";
const alpha = next ? nextAlpha : 1;
if (reading.owned && entry.markColors[i] !== markColor) {
mod.SetUIWidgetBgColor(entry.marks[i], pointGaugeColor(markColor)); entry.markColors[i] = markColor;
}
if (reading.owned && entry.markAlphas[i] !== alpha) {
mod.SetUIWidgetBgAlpha(entry.marks[i], alpha); entry.markAlphas[i] = alpha;
}
if (entry.marksVisible !== reading.owned) mod.SetUIWidgetVisible(entry.marks[i], reading.owned);
}
if (entry.marksVisible !== reading.owned) mod.SetUIWidgetVisible(entry.panel, reading.owned);
entry.marksVisible = reading.owned;
}
}
}
let gaugeSecond=-1;
let timerSecond=-1;
function widgetName(parts: Array<string | number | mod.Player | mod.Team | mod.CapturePoint>): string {
return parts.map((part) => (typeof part === "string" || typeof part === "number" ? part : String(mod.GetObjId(part)))).join("_");
}
function scoreRootName(teamValue: mod.Team): string {
return widgetName(["ConquestHUD", teamValue, "Root"]);
}
function createTeamHud(teamValue: mod.Team): void {
const rootName = scoreRootName(teamValue);
if (mod.HasUIWidgetWithName(rootName)) mod.DeleteUIWidget(find(rootName));
mod.AddUIContainer(rootName, mod.CreateVector(0, 0, 0), mod.CreateVector(2000, 2000, 0), mod.UIAnchor.TopCenter, teamValue);
const root = find(rootName);
mod.SetUIWidgetBgFill(root, mod.UIBgFill.None);
mod.SetUIWidgetDepth(root, mod.UIDepth.AboveGameUI);
createPointGaugeHud(teamValue, root, rootName);
}
const retiredPointGaugeRoots = new Map<string, mod.UIWidget>();
function clearPointGaugeHud(): void {
const ownedRoots = new Map<string, mod.UIWidget>(retiredPointGaugeRoots);
for (const view of pointGaugeViews.values()) ownedRoots.set(view.name, view.root);
for (const [name, root] of ownedRoots) {
if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(root);
}
pointGaugeViews.clear();
retiredPointGaugeRoots.clear();
}
function clearRoundHeader() {
clearPointGaugeHud();
gaugeSecond=-1;timerSecond=-1;
for(const name of ["container","container2","ver",scoreRootName(team(1)),scoreRootName(team(2))]){
if(mod.HasUIWidgetWithName(name))mod.DeleteUIWidget(find(name));
}
}
function showRoundGauges() {
if(pointGaugeViews.size || !mod.GetVariable(EnableHeaderUIGlobalVar))return;
createTeamHud(team(TEAM_1_ID));
createTeamHud(team(TEAM_2_ID));
}
function retireRoundGauges(): void {
for (const view of pointGaugeViews.values()) {
if (mod.HasUIWidgetWithName(view.name)) mod.SetUIWidgetVisible(view.root, false);
retiredPointGaugeRoots.set(view.name, view.root);
}
pointGaugeViews.clear();
}
function updateRoundGauges(now:number) {
if(!pointHoldRoundActive || !pointGaugeViews.size || !Number.isFinite(now))return;
const tick=Math.floor(now);
if(tick===gaugeSecond)return;
gaugeSecond=tick;
updatePointGaugeHud();
}
function updateRoundTimer(){
const remaining=Math.max(0,Math.floor(mod.GetMatchTimeRemaining()));
if(timerSecond===remaining)return;
timerSecond=remaining;
mod.SetUITextLabel(find("Timer"),message("{} : {}{}",Math.floor(remaining/60),Math.floor((remaining%60)/10),remaining%10));
}
function MainUI_ScoreandTime() {
clearRoundHeader();
mod.AddUIContainer("container",mod.CreateVector(0,0,0),mod.CreateVector(2000,2000,0),mod.UIAnchor.TopCenter)
mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container"),mod.UIBgFill.None)
mod.SetUIWidgetDepth(mod.FindUIWidgetWithName("container"),mod.UIDepth.AboveGameUI)
if (mod.Not(mod.GetVariable(EnableHeaderUIGlobalVar))) {
mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("container"),false)
}
mod.AddUIText("Timer",mod.CreateVector(0,40,0),mod.CreateVector(85,30,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName("container"),true,0,mod.CreateVector(0,0,0),0.8,mod.UIBgFill.None,mod.Message("{} : {}{}",0,0,0),18,mod.CreateVector(1,1,1),1,mod.UIAnchor.Center,mod.UIDepth.AboveGameUI)
updateRoundTimer();
if (mod.Not(mod.GetVariable(EnableTimerUIGlobalVar))) {
mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("Timer"),false)
}
mod.SetScoreboardType(mod.ScoreboardType.CustomTwoTeams)
mod.SetScoreboardColumnWidths(1,0.5,0.5,0.5,0.7)
}
function ObjectiveLetters() {
mod.SetVariable(FlagLettersGlobalVar,mod.EmptyArray())
mod.SetVariable(AppendGlobalVar,mod.EmptyArray())
AppendToArray("A")
AppendToArray("B")
AppendToArray("C")
AppendToArray("D")
AppendToArray("E")
AppendToArray("#")
AppendToArray("G")
AppendToArray("H")
AppendToArray("I")
AppendToArray("J")
AppendToArray("K")
AppendToArray("L")
AppendToArray("M")
AppendToArray("N")
AppendToArray("O")
AppendToArray("P")
AppendToArray("Q")
AppendToArray("R")
AppendToArray("S")
AppendToArray("T")
AppendToArray("U")
AppendToArray("V")
AppendToArray("W")
AppendToArray("X")
AppendToArray("Y")
AppendToArray("Z")
mod.SetVariable(FlagLettersGlobalVar,mod.GetVariable(AppendGlobalVar))
}
function Add_AI() {
if (readyAttackClosed || !mod.GetVariable(EnableCustomAIGlobalVar))return;
const limit=mod.GetVariable(MaxCustomAIGlobalVar),all=mod.GetAllPlayers(),total=mod.CountOf(all);
if(total>=limit||mod.GetMatchTimeElapsed()<aiQuotaPauseUntil)return;
const count=[0,0,0],listed=new Set<number>();
let humans=0;
for(let i=0;i<total;i++){
const p=mod.ValueInArray(all,i) as mod.Player;
if(!mod.IsPlayerValid(p)){++count[0];continue;}
const id=mod.GetObjId(p);
if(!Number.isInteger(id)||id<0||listed.has(id)){++count[0];continue;}
listed.add(id);
if(rosterAI(p,id)===false)++humans;
count[initialTeam(p)]++;
const m=classMembers.get(id);
if(m)m.awaitRoster=undefined;
}
const now=mod.GetMatchTimeElapsed();
expireClassRequests(now);
let reserved=0;
for(const q of classRequests)if(q.id===undefined||!listed.has(q.id)){
++reserved; count[q.side]++;
}
for(const [id,m] of classMembers)if(m.settled&&m.awaitRoster!==undefined&&now<m.awaitRoster&&!listed.has(id)&&mod.IsPlayerValid(m.player)){
++reserved; count[initialTeam(m.player)]++;
}
if(total+reserved>=Math.min(limit,rosterGoal(humans)))return;
const side=count[1]>count[2]?2:1;
if(count[side]+count[0]<limit/2)Add_AI_Team(900+side,mod.GetTeam(side));
}
function AddBotNames() {
mod.SetVariable(BotNamesGlobalVar,mod.EmptyArray())
mod.SetVariable(AppendGlobalVar,mod.EmptyArray())
AppendToArray("andy6170 (Bot)")
AppendToArray("TheOzzy (Bot)")
AppendToArray("Mancour (Bot)")
AppendToArray("gala_vs (Bot)")
AppendToArray("BattlefieldDad (Bot)")
AppendToArray("Matavatar (Bot)")
AppendToArray("ToughKarma (Bot)")
AppendToArray("extermin8or_ (Bot)")
AppendToArray("Draco25240 (Bot)")
AppendToArray("CodeName_Deus (Bot)")
AppendToArray("TonisGaming (Bot)")
AppendToArray("SCKGaming (Bot)")
AppendToArray("HybridBeard0 (Bot)")
AppendToArray("ClaraTheRed (Bot)")
AppendToArray("PrincessTeacup (Bot)")
AppendToArray("Haze (Bot)")
AppendToArray("Renette (Bot)")
AppendToArray("BT Zero (Bot)")
AppendToArray("Thirsty Wizard (Bot)")
AppendToArray("SwarmFly (Bot)")
AppendToArray("Sheer Iceman (Bot)")
AppendToArray("Daniel VNZ (Bot)")
AppendToArray("Languorian (Bot)")
AppendToArray("zbmts (Bot)")
AppendToArray("Joshua (Bot)")
AppendToArray("Richard (Bot)")
AppendToArray("Dirteebreaks (Bot)")
AppendToArray("Mystfit (Bot)")
AppendToArray("Shorty (Bot)")
AppendToArray("tango (Bot)")
AppendToArray("Beam (Bot)")
AppendToArray("C¥pher (Bot)")
AppendToArray("ThirdEyeAgent (Bot)")
AppendToArray("floris12fs (Bot)")
AppendToArray("oleole56 (Bot)")
AppendToArray("LadyArsenic (Bot)")
AppendToArray("Akira72 (Bot)")
AppendToArray("KieranPoole (Bot)")
AppendToArray("warcreator (Bot)")
AppendToArray("Cytochrome2 (Bot)")
AppendToArray("LT D.A.L.E. (Bot)")
AppendToArray("Kale (Bot)")
AppendToArray("OutlawSkot33 (Bot)")
AppendToArray("F4rus (Bot)")
AppendToArray("TabbedScamper (Bot)")
AppendToArray("reni2 (Bot)")
AppendToArray("AP_Atipoya (Bot)")
AppendToArray("m1kedeluca_ (Bot)")
AppendToArray("Ariistuujj (Bot)")
AppendToArray("Marcus (DJsparco) (Bot)")
AppendToArray("Hope (Bot)")
AppendToArray("pompom (Bot)")
AppendToArray("mindflexor (Bot)")
AppendToArray("Robert5974 (Bot)")
AppendToArray("Ricelletis (Bot)")
AppendToArray("cczzcx (Bot)")
AppendToArray("Fobia_BGa (Bot)")
AppendToArray("Nodone (Bot)")
AppendToArray("Crush (Bot)")
AppendToArray("EIGuimaraes (Bot)")
AppendToArray("Bennen (Bot)")
AppendToArray("Mary (Bot)")
AppendToArray("dzonzla_ (Bot)")
AppendToArray("L0gan-M-Sc0tt (Bot)")
AppendToArray("FaithWalker (Bot)")
AppendToArray("SgtHamster (Bot)")
AppendToArray("LoganTheBrawler (Bot)")
AppendToArray("bowie knife99 (Bot)")
AppendToArray("Atic (Bot)")
AppendToArray("Deco (Bot)")
AppendToArray("vixievpr (Bot)")
AppendToArray("Ty_ger07 (Bot)")
AppendToArray("AnOdderOtter (Bot)")
AppendToArray("Oml3t (Bot)")
mod.SetVariable(BotNamesGlobalVar,mod.GetVariable(AppendGlobalVar))
mod.SetVariable(BotNamesGlobalVar,mod.RandomizedArray(mod.GetVariable(BotNamesGlobalVar)))
TeamBotNames()
}
async function AI_ObjectiveSpawn(eventInfo: any) {
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
if (mod.Not(mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle))) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_SpawnPlayerVar),mod.EmptyArray())
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_SpawnPlayerVar),modlib.FilteredArray(
mod.GetAllCapturePoints(),
(currentArrayElement: any) => mod.And(mod.Equals(
mod.GetTeam(eventInfo.eventPlayer),
mod.GetCurrentOwnerTeam(currentArrayElement))&&!skipPoint(eventInfo.eventPlayer,currentArrayElement,true), mod.GreaterThan(
mod.DistanceBetween(
mod.GetObjectPosition(mod.ClosestPlayerTo(mod.GetObjectPosition(currentArrayElement),mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer),OtherTeamTeamVar)))),
mod.GetObjectPosition(currentArrayElement)),
40))))
if (mod.GreaterThan(
mod.CountOf(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_SpawnPlayerVar))),
0)) {
if (mod.And(mod.GetVariable(ConquestAssaultGlobalVar), mod.Equals(
mod.GetTeam(2),
mod.GetTeam(eventInfo.eventPlayer)))) {
mod.Teleport(eventInfo.eventPlayer,mod.GetObjectPosition(mod.RandomValueInArray(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_SpawnPlayerVar)))),1)
await AI_VehicleDeploy(60,eventInfo)
} else if (mod.LessThan(
mod.RoundToInteger(mod.RandomReal(0,5)),
5)) {
mod.Teleport(eventInfo.eventPlayer,mod.GetObjectPosition(mod.RandomValueInArray(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_SpawnPlayerVar)))),1)
await AI_VehicleDeploy(60,eventInfo)
} else {
await AI_VehicleDeploy(150,eventInfo)
}
} else {
if (mod.And(mod.GetVariable(ConquestAssaultGlobalVar), mod.Equals(
mod.GetTeam(2),
mod.GetTeam(eventInfo.eventPlayer)))) {
mod.UndeployPlayer(eventInfo.eventPlayer)
} else {
await AI_VehicleDeploy(150,eventInfo)
}
}
}
}
function FlagCalls() {
mod.SetVariable(FlagAnnounceGlobalVar,mod.EmptyArray())
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Alpha))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Bravo))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Charlie))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Delta))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Echo))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Foxtrot))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Golf))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.Hotel))
mod.SetVariable(FlagAnnounceGlobalVar,mod.AppendToArray(mod.GetVariable(FlagAnnounceGlobalVar),mod.VoiceOverFlags.India))
}
async function waitUntil(timeoutSeconds: number, predicate: () => boolean): Promise<void> {
const pollSeconds = 0.05;
let elapsed = 0;
while (elapsed < timeoutSeconds) {
if (predicate()) return;
const step = Math.min(pollSeconds, timeoutSeconds - elapsed);
await mod.Wait(step);
elapsed += step;
}
}
async function OutOfBounds(eventInfo: any) {
const newState = await mod.And(await mod.Not(await mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,IgnoreOOBPlayerVar))), mod.And(await mod.Not(await mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar))), await mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAlive)));
if (!newState) return;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar),true)
mod.SkipManDown(eventInfo.eventPlayer,true)
if (mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsAISoldier)) {
for (let CaptureTickVar = 10; CaptureTickVar > 0; CaptureTickVar += -1) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar), CaptureTickVar);
await waitUntil(1, () => !mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar)))
if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar)))) {
break
}
}
if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar))) {
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
mod.DealDamage(eventInfo.eventPlayer,10000,eventInfo.eventPlayer)
}
}
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar),-1)
} else {
PlayerOOBToggleIUI(true,eventInfo)
for (let CaptureTickVar = 10; CaptureTickVar > 0; CaptureTickVar += -1) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar), CaptureTickVar);
mod.SetUITextLabel(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBCounterPlayerVar)),mod.Message("{}",mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar))))
mod.PlaySound(mod.GetVariable(OOBSoundGlobalVar),0.7,eventInfo.eventPlayer)
await waitUntil(1, () => !mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar)))
if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar)))) {
break
}
}
if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar))) {
mod.DealDamage(eventInfo.eventPlayer,10000,eventInfo.eventPlayer)
}
PlayerOOBToggleIUI(false,eventInfo)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar),-1)
}
}
function DisableOutOfBounds(eventInfo: any) {
const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar));
if (!newState) return;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OutOfBoundsPlayerVar),false)
mod.SkipManDown(eventInfo.eventPlayer,false)
}
type SprintXYZ=[number,number,number];
type SupportNeeds={hp?:number;reserve?:number;mag?:number};
type SupportSubject={p:mod.Player;id:number;life:ScoreLife;side:number;bot:boolean;pos:SprintXYZ;down:boolean;needs:SupportNeeds};
type SupportChoice={actor:SupportSubject;target:SupportSubject;kind:"revive"|"supply";g:mod.Gadgets;reason:string;distance:number};
type SupportOrder=SupportChoice&{epoch:number;until:number;reported:boolean;slot?:mod.InventorySlots;original?:mod.InventorySlots;walk?:boolean};
let supportOrder:SupportOrder|undefined,supportDue=0,supportNext=0,supportRows=0,supportSummaryDue=0,supportFaulted=false;
const supportReviveDue=new Map<number,number>(),supportSupplyDue=new Map<number,number>();
function supportTrace(stage:string,now:number,x?:SupportChoice,note?:string){
if(supportRows>=32)return;
try{
console.log("[P3SUP] "+JSON.stringify({t:now,stage,kind:x?.kind,reason:x?.reason,note,
side:x?.actor.side,actor:x?.actor.id,target:x?.target.id,targetBot:x?.target.bot,
distance:x===undefined?undefined:Number(x.distance.toFixed(1))}));
++supportRows;
}catch{}
}
function supportStatus(now:number,note:string){
if(now<supportSummaryDue)return;
supportSummaryDue=now+22;
supportTrace("scan",now,undefined,note);
}
function supportStop(now:number,why:string,p?:mod.Player){
const o=supportOrder;
if(!o)return;
if(p!==undefined)try{if(!mod.Equals(p,o.actor.p)&&!mod.Equals(p,o.target.p))return;}catch{return;}
supportOrder=undefined;
try{
if(mod.IsPlayerValid(o.actor.p)===true&&scoreLife(o.actor.p)===o.actor.life){
try{if(o.kind==="supply")mod.AIStopUsingGadget(o.actor.p);}finally{if(o.kind==="revive")reviveRelease(o,why);}
supportTrace("cleared",now,o,why);
}
}catch{supportFaulted=true;supportTrace("clear_error",now,o,why);}
}
function supportReset(){
if(supportOrder)supportStop(0,"round_reset");
reviveSlots.clear();reviveRay=undefined;
supportReviveDue.clear();supportSupplyDue.clear();
supportDue=0;supportNext=0;supportRows=0;supportSummaryDue=0;supportFaulted=false;
}
function supportPlayerGone(id:number){
if(supportOrder&&(supportOrder.actor.id===id||supportOrder.target.id===id)){
try{supportStop(mod.GetMatchTimeElapsed(),"left");}catch{}
}
reviveSlots.delete(id);
supportReviveDue.delete(id);supportSupplyDue.delete(id);
}
function supportRetire(p:mod.Player,reason:string){
if(!supportOrder)return;
try{supportStop(mod.GetMatchTimeElapsed(),reason,p);}catch{}
}
function supportPaused(p:mod.Player){
if(!supportOrder)return false;
try{return mod.Equals(supportOrder.actor.p,p)===true;}catch{return false;}
}
function supportNeeds(p:mod.Player):SupportNeeds{
const r:SupportNeeds={};
try{
const current=mod.GetSoldierState(p,mod.SoldierStateNumber.CurrentHealth);
const full=mod.GetSoldierState(p,mod.SoldierStateNumber.MaxHealth);
if(Number.isFinite(current)&&Number.isFinite(full)&&current>0&&full>=current)r.hp=current/full;
}catch{}
try{
const slot=mod.InventorySlots.PrimaryWeapon;
const reserve=mod.GetInventoryAmmo(p,slot),mag=mod.GetInventoryMagazineAmmo(p,slot);
if(Number.isInteger(reserve)&&reserve>=0&&Number.isInteger(mag)&&mag>=0){r.reserve=reserve;r.mag=mag;}
}catch{}
return r;
}
function supportSubject(p:mod.Player,expectOwnRevive=false):SupportSubject|undefined{
try{
if(!p||mod.IsPlayerValid(p)!==true)return;
const id=mod.GetObjId(p),life=scoreLife(p),side=initialTeam(p),z=mod.SoldierStateBool;
if(!Number.isInteger(id)||id<0||!life||life.held||life.spawnOOB||(side!==1&&side!==2)||
mod.GetSoldierState(p,z.IsInVehicle)!==false)return;
const down=mod.GetSoldierState(p,z.IsManDown),bot=mod.GetSoldierState(p,z.IsAISoldier);
if(typeof down!=="boolean"||typeof bot!=="boolean")return;
if(down){
if(!expectOwnRevive&&mod.GetSoldierState(p,z.IsBeingRevived)!==false)return;
}else if(life.death||mod.GetSoldierState(p,z.IsAlive)!==true||
mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==true)return;
const pos=sprintPosition(p);
if(!pos)return;
return {p,id,life,side,bot,pos,down,needs:{}};
}catch{return;}
}
function supportReady(x:SupportSubject,starting:boolean){
try{
const z=mod.SoldierStateBool,p=x.p,m=classMembers.get(x.id);
return x.bot&&!x.down&&x.life.ticketAI===true&&m?.spawned===true&&mod.Equals(m.player,p)===true&&
mod.GetVariable(mod.ObjectVariable(p,CustomAIPlayerVar))===true&&
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(p),NecromorphsTeamVar))!==true&&
mod.IsSoldierClass(p,mod.SoldierClass.Support)===true&&!defenseCombat(p)&&
(!starting||mod.GetSoldierState(p,z.IsFiring)===false);
}catch{return false;}
}
function supportDistance(a:SprintXYZ,b:SprintXYZ){
return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
}
function supportSafe(r:SprintRoster,a:SupportSubject,b:SupportSubject){
if(!r.known||a.side!==b.side||a.id===b.id)return false;
return !r.sides[3-a.side].some(x=>supportDistance(a.pos,x)<=22||supportDistance(b.pos,x)<=22);
}
function supportHas(x:SupportSubject,g:mod.Gadgets){
try{return mod.HasEquipment(x.p,g)===true;}catch{return false;}
}
function rememberReviveKit(p:mod.Player){
try{
if(!mod.IsPlayerValid(p))return;
const id=mod.GetObjId(p);reviveSlots.delete(id);
const a=supportSubject(p);
if(a&&a.bot&&supportReady(a,true)&&supportHas(a,mod.Gadgets.Misc_Defibrillator))
reviveSlots.set(id,{life:a.life,slot:mod.InventorySlots.GadgetOne});
}catch{}
}
function reviveActiveKit(p:mod.Player,slot:mod.InventorySlots){
const n=mod.SoldierStateNumber;
return slot===mod.InventorySlots.GadgetOne&&mod.IsInventorySlotActive(p,slot)===true&&
mod.GetSoldierState(p,n.CurrentWeaponAmmo)===1&&mod.GetSoldierState(p,n.CurrentWeaponMagazineAmmo)===2&&
mod.GetInventoryAmmo(p,slot)===1&&mod.GetInventoryMagazineAmmo(p,slot)===2;
}
const reviveSlots=new Map<number,{life:ScoreLife;slot:mod.InventorySlots}>();
function reviveSlot(a:SupportSubject){
const v=reviveSlots.get(a.id);
return v?.life===a.life?v.slot:undefined;
}
function revivePaused(p:mod.Player){return supportOrder?.kind==="revive"&&supportPaused(p);}
function reviveClose(a:SupportSubject,b:SupportSubject){
const d=supportDistance(a.pos,b.pos);
return d>=.95&&d<=1.55&&Math.abs(a.pos[1]-b.pos[1])<=.50;
}
function reviveFacing(a:SupportSubject,b:SupportSubject){
const v=mod.GetSoldierState(a.p,mod.SoldierStateVector.GetFacingDirection),x=b.pos[0]-a.pos[0],z=b.pos[2]-a.pos[2];
const dx=mod.XComponentOf(v),dz=mod.ZComponentOf(v),scale=Math.hypot(x,z)*Math.hypot(dx,dz);
return Number.isFinite(scale)&&scale>.01&&(x*dx+z*dz)/scale>=.94;
}
function reviveStill(p:mod.Player){
const v=mod.GetSoldierState(p,mod.SoldierStateVector.GetLinearVelocity);
return Math.hypot(mod.XComponentOf(v),mod.YComponentOf(v),mod.ZComponentOf(v))<=.35;
}
function reviveRead(o:SupportOrder,close=false,armed=false,fresh=false){
if(supportOrder!==o||o.epoch!==initialEpoch||readyAttackClosed||!preOpen||supportFaulted||
mod.GetVariable(GameOngoingGlobalVar)!==true)return;
const now=mod.GetMatchTimeElapsed(),a=supportSubject(o.actor.p),b=supportSubject(o.target.p);
if(!Number.isFinite(now)||now>=o.until||!a||!b||!b.down||a.life!==o.actor.life||b.life!==o.target.life||
a.side!==o.actor.side||b.side!==o.target.side||a.bot!==true||b.bot!==o.target.bot||
!supportReady(a,true)||!supportHas(a,o.g)||mod.GetSoldierState(a.p,mod.SoldierStateBool.IsReviving)!==false||
supportDistance(a.pos,b.pos)>7||!supportSafe(sprintActors(now,fresh),a,b))return;
const slot=reviveSlot(a);
if(slot===undefined||slot!==o.slot||close&&(!reviveClose(a,b)||!reviveStill(a.p))||
armed&&!reviveActiveKit(a.p,slot))return;
return {a,b,slot,now};
}
type ReviveRay={o:SupportOrder;clear?:boolean};
let reviveRay:ReviveRay|undefined;
function reviveRayDone(p:mod.Player,clear:boolean){
const r=reviveRay;
if(!r||r.o!==supportOrder||r.clear!==undefined)return;
try{if(scoreLife(p)===r.o.actor.life&&mod.Equals(p,r.o.actor.p))r.clear=clear;}catch{}
}
export function OnPortalGadgetLaserToggle(eventPlayer:mod.Player,eventBoolean:boolean){invInput(eventPlayer,eventBoolean?"laser+":"laser-");}
export function OnPortalGadgetAimStart(eventPlayer:mod.Player){invInput(eventPlayer,"aim+");slAimStart(eventPlayer);}
export function OnPortalGadgetAimStop(eventPlayer:mod.Player){invInput(eventPlayer,"aim-");slStop(eventPlayer,true);}
export function OnPortalGadgetFireStart(eventPlayer:mod.Player){invInput(eventPlayer,"fire+");slFireStart(eventPlayer);}
export function OnPortalGadgetFireStop(eventPlayer:mod.Player){invInput(eventPlayer,"fire-");slStop(eventPlayer,false);}
export function OnPlayerUIButtonEvent(eventPlayer:mod.Player,eventUIWidget:mod.UIWidget,eventUIButtonEvent:mod.UIButtonEvent){
slButton(eventPlayer,eventUIWidget,eventUIButtonEvent);
}
export function OnRayCastHit(eventPlayer:mod.Player,_point:mod.Vector,_normal:mod.Vector){if(!artReply(eventPlayer,_point)&&!slRayReply(eventPlayer,_point))reviveRayDone(eventPlayer,false);}
export function OnRayCastMissed(eventPlayer:mod.Player){if(!artReply(eventPlayer)&&!slRayReply(eventPlayer))reviveRayDone(eventPlayer,true);}
function reviveAim(b:SupportSubject){return mod.CreateVector(b.pos[0],b.pos[1]+.3,b.pos[2]);}
async function reviveSight(o:SupportOrder){
const q=reviveRead(o,true,true,true);if(!q||!reviveFacing(q.a,q.b))return;
const p=q.a.p,eye=mod.GetSoldierState(p,mod.SoldierStateVector.EyePosition);
if(![mod.XComponentOf(eye),mod.YComponentOf(eye),mod.ZComponentOf(eye)].every(Number.isFinite))return;
const filter=mod.CreateRaycastFilter();
for(const f of [mod.RaycastFilters.Collision,mod.RaycastFilters.StaticModel,mod.RaycastFilters.Terrain,mod.RaycastFilters.Vehicle])mod.SetRaycastFilter(filter,f,true);
const ref:ReviveRay={o};reviveRay=ref;
mod.RayCast(p,eye,reviveAim(q.b),filter);
for(let i=0;i<6&&ref.clear===undefined&&supportOrder===o;i++)await mod.Wait(.1);
if(ref.clear!==true||reviveRay!==ref)return;
reviveRay=undefined;
return q;
}
async function nativeRevive(o:SupportOrder){
const p=o.actor.p;
let fired=false;
try{
let q=reviveRead(o,false,false,true);if(!q)return;
const slot=q.slot;
sprintRetire(p,true);
const defense=defenseOrders.get(q.a.id);if(defense?.life===q.a.life)defense.sent=false;
if(!reviveClose(q.a,q.b)){
const [x,y,z]=q.b.pos,dx=q.a.pos[0]-x,dz=q.a.pos[2]-z,len=Math.hypot(dx,dz);
if(len<=.25||Math.abs(q.a.pos[1]-y)>.50)return;
o.walk=true;mod.AISetMoveSpeed(p,mod.MoveSpeed.Walk);
mod.AIValidatedMoveToBehavior(p,mod.CreateVector(x+1.24*dx/len,y,z+1.24*dz/len));
for(let i=0;i<22;i++){
await mod.Wait(.18);q=reviveRead(o);if(!q)return;
if(reviveClose(q.a,q.b))break;
}
if(!reviveClose(q.a,q.b))return;
}
mod.AIIdleBehavior(p);
let prev=q.a.pos,stable=0;
for(let i=0;i<10&&stable<2;i++){
await mod.Wait(.2);q=reviveRead(o);if(!q)return;
stable=reviveStill(p)&&supportDistance(prev,q.a.pos)<=.12?stable+1:0;prev=q.a.pos;
}
if(stable<2||!reviveRead(o,true,false,true))return;
o.original=[mod.InventorySlots.PrimaryWeapon,mod.InventorySlots.SecondaryWeapon].find(s=>mod.IsInventorySlotActive(p,s)===true);
if(o.original===undefined&&mod.IsInventorySlotActive(p,slot)!==true)return;
if(o.original!==undefined)mod.ForceSwitchInventory(p,slot);
let active=0;
for(let i=0;i<10&&active<2;i++){
await mod.Wait(.17);q=reviveRead(o,true);if(!q)return;
active=mod.IsInventorySlotActive(p,slot)===true?active+1:0;
}
if(active<2)return;
mod.AISetFocusPoint(p,reviveAim(q.b),false);
for(let i=0;i<9;i++){
await mod.Wait(.17);q=reviveRead(o,true,true);if(!q)return;
if(reviveFacing(q.a,q.b))break;
}
const sight=await reviveSight(o);if(!sight)return;
q=reviveRead(o,true,true,true);
if(!q||!reviveFacing(q.a,q.b)||supportDistance(q.a.pos,sight.a.pos)>.12||supportDistance(q.b.pos,sight.b.pos)>.12)return;
mod.SetAiInput(p,mod.AiInput.FireWeapon,.1);fired=true;o.until=q.now+6;
supportTrace("H_input",q.now,o);
}finally{if(!fired&&supportOrder===o)supportStop(mod.GetMatchTimeElapsed(),"H_guard");}
}
function reviveRelease(o:SupportOrder,why:string){
if(reviveRay?.o===o)reviveRay=undefined;
const p=o.actor.p;
if(o.original!==undefined&&o.slot!==undefined)try{
if(mod.IsInventorySlotActive(p,o.slot))mod.ForceSwitchInventory(p,o.original);
}catch{}
if(o.walk)try{mod.AISetMoveSpeed(p,mod.MoveSpeed.InvestigateRun);}catch{}
if(["round_reset","infantry_combat","new_life","entered_vehicle","undeploy","supporter_death","left"].includes(why))return;
void mod.Wait(.5).then(()=>{
if(o.epoch===initialEpoch&&preOpen&&!readyAttackClosed&&scoreLife(p)===o.actor.life&&supportSubject(p)&&!defenseCombat(p)&&!supportPaused(p))
return AI_Scouting(p,{eventPlayer:p});
}).catch(()=>{});
}
function supportChoose(now:number,r:SprintRoster,reviveOnly=false):SupportChoice|undefined{
const subjects:SupportSubject[]=[];
for(const p of r.players){const member=supportSubject(p);if(member)subjects.push(member);}
const g=mod.Gadgets,revive=g.Misc_Defibrillator,bag=g.Class_Supply_Bag;
const senders=subjects.filter(x=>supportReady(x,true));
if(!senders.length){supportStatus(now,"no_eligible_support");return;}
let best:SupportChoice|undefined;
for(const target of subjects)for(const actor of senders){
const distance=supportDistance(actor.pos,target.pos);
if(distance>(target.down?6:9)||!supportSafe(r,actor,target))continue;
if(target.down){
if((supportReviveDue.get(actor.id)??0)>now||!supportHas(actor,revive)||reviveSlot(actor)===undefined)continue;
if(!best||best.kind!=="revive"||distance<best.distance)best={actor,target,kind:"revive",g:revive,reason:"friendly_down",distance};
continue;
}
if(reviveOnly||best?.kind==="revive"||(supportSupplyDue.get(actor.id)??0)>now||!supportHas(actor,bag))continue;
if(Object.keys(target.needs).length===0)target.needs=supportNeeds(target.p);
const hurt=target.needs.hp!==undefined&&target.needs.hp<=0.70;
const empty=target.needs.reserve===0&&target.needs.mag===0;
if(!(hurt||empty))continue;
if(!best||distance<best.distance)best={actor,target,kind:"supply",g:bag,reason:hurt?(empty?"injured_and_dry":"injured"):"dry_primary",distance};
}
if(!best)supportStatus(now,"no_safe_verified_need_or_equipment");
return best;
}
function supportTick(now:number){
if(!Number.isFinite(now)||now<supportDue||supportFaulted||readyAttackClosed||!preOpen)return;
supportDue=now+1;
try{
const o=supportOrder,g=o?.g;
const threat=sprintActors(now);
if(!threat.known){supportStop(now,"proximity_unknown");supportStatus(now,"proximity_unknown");return;}
if(o&&g!==undefined){
const a=supportSubject(o.actor.p),b=supportSubject(o.target.p,o.kind==="revive");
if(o.epoch!==initialEpoch||!a||!b||a.life!==o.actor.life||b.life!==o.target.life||
(o.kind==="revive"&&(!b.down||a.side!==o.actor.side||b.side!==o.target.side))||
!supportReady(a,false)||!supportSafe(threat,a,b)||!supportHas(a,g)||
supportDistance(a.pos,b.pos)>(o.kind==="revive"?7:11)){
supportStop(now,"unsafe_or_changed");return;}
if(o.kind==="supply"&&!o.reported){
const n=supportNeeds(b.p),old=o.target.needs;
if((old.reserve===0&&old.mag===0&&n.reserve!==undefined&&n.reserve>0)||
(old.hp!==undefined&&n.hp!==undefined&&n.hp>old.hp+.04)){
o.reported=true;supportTrace("benefit_observed_source_unknown",now,o);
}
}
if(now>=o.until){supportStop(now,"window_elapsed");return;}
if(o.kind==="revive"||now<supportNext)return;
const moreUrgent=supportChoose(now,threat,true);
if(!moreUrgent)return;
supportStop(now,"prioritize_safe_revive");
if(!supportFaulted)supportStart(moreUrgent,now);
return;
}
if(now<supportNext)return;
const x=supportChoose(now,threat);
if(x)supportStart(x,now);
}catch{}
}
function supportStart(x:SupportChoice,now:number){
const o:SupportOrder={...x,epoch:initialEpoch,until:now+(x.kind==="revive"?6:4),reported:false};
supportOrder=o;supportNext=now+2;
(x.kind==="revive"?supportReviveDue:supportSupplyDue).set(x.actor.id,now+(x.kind==="revive"?10:25));
try{
if(x.kind==="revive"){o.slot=reviveSlot(x.actor);o.until=now+17;void nativeRevive(o).catch(()=>{if(supportOrder===o)supportStop(now,"revive_error");});return;}
else mod.AIStartUsingGadget(x.actor.p,x.g,mod.GetObjectPosition(x.actor.p));
supportTrace("request_only",now,o);
}catch{supportTrace("request_error",now,o);supportStop(now,"request_error");}
}
function supportConfirmedRevive(p:mod.Player,giver:mod.Player){
const o=supportOrder;if(o?.kind!=="revive")return;
try{
if(o.epoch!==initialEpoch||!mod.Equals(o.target.p,p)||!mod.Equals(o.actor.p,giver)||
scoreLife(p)!==o.target.life||scoreLife(giver)!==o.actor.life)return;
const now=mod.GetMatchTimeElapsed();
supportTrace("native_revive_event",now,o);
supportStop(now,"revived_event");
}catch{}
}
type SprintRoster={until:number;known:boolean;sides:SprintXYZ[][];players:mod.Player[]};
type SprintNav={player:mod.Player;life:ScoreLife;side:number;epoch:number;until:number;speed?:boolean;
running:boolean;sample?:{t:number;pos:SprintXYZ;sprinting:boolean}};
const sprintNav=new Map<number,SprintNav>();
let sprintRoster:SprintRoster|undefined,sprintDue=0;
const sprintMoveEvidence=new Set<number>();
let sprintModeRows=0;
function sprintReset(){
sprintNav.clear();sprintRoster=undefined;sprintDue=0;sprintMoveEvidence.clear();sprintModeRows=0;
}
function sprintPosition(p:mod.Player):SprintXYZ|undefined{
const v=mod.GetObjectPosition(p),xyz:SprintXYZ=[mod.XComponentOf(v),mod.YComponentOf(v),mod.ZComponentOf(v)];
return xyz.every(Number.isFinite)?xyz:undefined;
}
function sprintActors(now:number,fresh=false){
if(!fresh&&sprintRoster&&now<sprintRoster.until)return sprintRoster;
const r:SprintRoster={until:now+0.75,known:true,sides:[[],[],[]],players:[]};
sprintRoster=r;
try{
const all=mod.GetAllPlayers(),n=mod.CountOf(all);
if(!Number.isInteger(n)||n<1||n>128){r.known=false;return r;}
for(let i=0;i<n;i++)try{
const p:mod.Player=mod.ValueInArray(all,i);
if(!p||mod.IsPlayerValid(p)!==true){r.known=false;continue;}
r.players.push(p);
if(mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))===false)continue;
const alive=mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive);
if(alive===false)continue;
if(alive!==true){r.known=false;continue;}
const down=mod.GetSoldierState(p,mod.SoldierStateBool.IsManDown);
if(down===true)continue;
const inVehicle=mod.GetSoldierState(p,mod.SoldierStateBool.IsInVehicle);
if(inVehicle===true)continue;
if(down!==false||inVehicle!==false){r.known=false;continue;}
const side=initialTeam(p),pos=sprintPosition(p);
if((side!==1&&side!==2)||!pos){r.known=false;continue;}
r.sides[side].push(pos);
}catch(e){
const ex=e as {name?:unknown;code?:unknown;message?:unknown}|null;
if(e!=="PlayerNotDeployed"&&ex?.name!=="PlayerNotDeployed"&&ex?.code!=="PlayerNotDeployed"&&
ex?.message!=="PlayerNotDeployed")r.known=false;
}
}catch{r.known=false;}
return r;
}
function sprintManaged(p:mod.Player){
try{return mod.IsPlayerValid(p)===true&&mod.GetVariable(mod.ObjectVariable(p,CustomAIPlayerVar))===true&&
mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)===true&&
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(p),NecromorphsTeamVar))!==true;}catch{return false;}
}
function sprintSpeed(n:SprintNav,id:number,fast:boolean,reason:string,now:number,force=false){
if(!force&&n.speed===fast)return;
try{
mod.AISetMoveSpeed(n.player,fast?mod.MoveSpeed.Sprint:mod.MoveSpeed.InvestigateRun);
n.speed=fast;
if(!fast)n.sample=undefined;
if(sprintModeRows<16){
console.log("[P3MOVE] "+JSON.stringify({t:now,id,side:n.side,stage:"speed_request",speed:fast?"sprint":"normal",reason}));
++sprintModeRows;
}
}catch{/* No reset of native pathing on a speed error. */}
}
function sprintRetire(p:mod.Player,restore=false){
if(!sprintNav.size)return;
try{
const id=mod.GetObjId(p),n=sprintNav.get(id);
if(!n||mod.Equals(n.player,p)!==true)return;
sprintNav.delete(id);
if(restore&&n.speed===true&&scoreLife(p)===n.life)sprintSpeed(n,id,false,"native_behavior_change",mod.GetMatchTimeElapsed());
}catch{}
}
function sprintObserve(n:SprintNav,id:number,now:number,pos:SprintXYZ){
if(sprintMoveEvidence.has(id)||sprintMoveEvidence.size>=12||n.speed!==true)return;
try{
const old=n.sample,sprinting=mod.GetSoldierState(n.player,mod.SoldierStateBool.IsSprinting)===true;
if(!old||now-old.t>=0.65)n.sample={t:now,pos,sprinting};
if(!old||now-old.t<0.65||now-old.t>2.5||!old.sprinting||!sprinting)return;
const dt=now-old.t,m=Math.hypot(pos[0]-old.pos[0],pos[2]-old.pos[2]);
if(m/dt<2||m/dt>12)return; // Exclude standing/teleports; require two genuine engine sprint-state samples.
console.log("[P3MOVE] "+JSON.stringify({t:now,id,side:n.side,stage:"observed_sprint_motion",
from:old.t,seconds:Number(dt.toFixed(2)),horizontalMeters:Number(m.toFixed(2)),sprintingAtBothSamples:true}));
sprintMoveEvidence.add(id);
}catch{}
}
function sprintCheck(n:SprintNav,id:number,now:number,force=false){
try{
const p=n.player;
if(n.epoch!==initialEpoch||now>=n.until||scoreLife(p)!==n.life||n.life.death||n.life.held||n.life.spawnOOB||
!sprintManaged(p)||initialTeam(p)!==n.side||mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true||
mod.GetSoldierState(p,mod.SoldierStateBool.IsInVehicle)!==false||
mod.GetSoldierState(p,mod.SoldierStateBool.IsManDown)!==false){
sprintRetire(p,true);return;
}
if(!preOpen||readyAttackClosed||mod.GetVariable(GameOngoingGlobalVar)!==true||
defenseCombat(p)||supportPaused(p)||mod.GetSoldierState(p,mod.SoldierStateBool.IsFiring)!==false){
sprintSpeed(n,id,false,"inactive_or_combat",now,force);return;
}
const snapshot=sprintActors(now),pos=sprintPosition(p);
if(!snapshot.known||!pos){sprintSpeed(n,id,false,"hostiles_unknown",now,force);return;}
const radius=n.speed===true?35:45,limit=radius*radius;
const near=snapshot.sides[3-n.side].some(q=>(q[0]-pos[0])**2+(q[1]-pos[1])**2+(q[2]-pos[2])**2<=limit);
sprintSpeed(n,id,!near,near?"hostile_infantry_near":"no_hostile_infantry_near",now,force);
if(!near&&!force)sprintObserve(n,id,now,pos);
}catch{sprintSpeed(n,id,false,"sdk_read_failure",now);}
}
function sprintMoveTo(p:mod.Player,destination:mod.Vector){
if(revivePaused(p))return;
mod.AIMoveToBehavior(p,destination);
try{
if(!sprintManaged(p))return;
const life=scoreLife(p),side=initialTeam(p),id=mod.GetObjId(p),now=mod.GetMatchTimeElapsed();
if(!life||(side!==1&&side!==2)||!Number.isInteger(id)||id<0||!Number.isFinite(now))return;
const old=sprintNav.get(id),same=old&&old.life===life&&old.epoch===initialEpoch;
const n:SprintNav={player:p,life,side,epoch:initialEpoch,until:now+120,running:false,
speed:same?old.speed:undefined};
sprintNav.set(id,n);
sprintCheck(n,id,now,true);
}catch{}
}
function sprintTick(now:number){
if(!sprintNav.size||!Number.isFinite(now)||now<sprintDue)return;
sprintDue=now+0.75;
for(const [id,n] of sprintNav)sprintCheck(n,id,now);
}
async function AI_Scouting(Player: any, eventInfo: any) {
if(revivePaused(Player))return;
if (!isRuntimeSoldierAvailable(Player)) return;
if (!mod.GetSoldierState(Player,mod.SoldierStateBool.IsAlive)) return;
if (mod.GetSoldierState(Player,mod.SoldierStateBool.IsInVehicle)) return;
if(keepDefense(Player))return;
const scoutingEventInfo = eventInfo !== undefined && eventInfo !== null && typeof eventInfo === 'object' ? {...eventInfo,eventPlayer:Player} : {eventPlayer:Player};
const enemyCapturePoints = modlib.FilteredArray(mod.GetAllCapturePoints(), (point: any) => !skipPoint(Player,point)&&mod.NotEqualTo(mod.GetTeam(Player),mod.GetCurrentOwnerTeam(point)));
if (mod.CountOf(enemyCapturePoints) === 0) {
const defensiveCandidates = modlib.FilteredArray(mod.GetAllCapturePoints(), (point: any) => !skipPoint(Player,point)&&mod.And(mod.Equals(mod.GetTeam(Player),mod.GetCurrentOwnerTeam(point)), mod.LessThan(mod.DistanceBetween(mod.GetObjectPosition(Player),mod.GetObjectPosition(point)),550)));
if (mod.CountOf(defensiveCandidates) > 0) {
const target = mod.RandomValueInArray(defensiveCandidates);
if (mod.IsValid(target)) {
mod.SetVariable(mod.ObjectVariable(Player,AI_TargetPlayerVar),target);
sprintRetire(Player,true);
mod.AIDefendPositionBehavior(Player,mod.GetObjectPosition(target),0,30);
}
} else {
await AI_MoveFail(scoutingEventInfo);
}
} else {
const attackCandidates = modlib.FilteredArray(enemyCapturePoints, (point: any) => mod.LessThan(mod.DistanceBetween(mod.GetObjectPosition(Player),mod.GetObjectPosition(point)),550));
if (mod.CountOf(attackCandidates) > 0) {
const target = mod.RandomValueInArray(attackCandidates);
if (mod.IsValid(target)) {
mod.SetVariable(mod.ObjectVariable(Player,AI_TargetPlayerVar),target);
sprintMoveTo(Player,mod.GetObjectPosition(target));
}
} else {
await AI_MoveFail(scoutingEventInfo);
}
}
if(sprintManaged(Player))return; // Keep the legacy speed branch for any other actor types.
const enemyTeam = mod.GetVariable(mod.ObjectVariable(mod.GetTeam(Player),OtherTeamTeamVar));
if (enemyTeam !== undefined && enemyTeam !== null && mod.IsType(enemyTeam,mod.Types.Team)) {
const closestEnemy = mod.ClosestPlayerTo(mod.GetObjectPosition(Player),enemyTeam);
if (mod.IsValid(closestEnemy) && mod.GreaterThan(mod.DistanceBetween(mod.GetObjectPosition(closestEnemy),mod.GetObjectPosition(Player)),30)) {
mod.AISetMoveSpeed(Player,mod.MoveSpeed.Sprint)
} else {
if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(Player),NecromorphsTeamVar))) {
mod.AISetMoveSpeed(Player,mod.MoveSpeed.Sprint)
} else {
mod.AISetMoveSpeed(Player,mod.MoveSpeed.InvestigateRun)
}
}
}
}
function Version() {
mod.AddUIText("ver",mod.CreateVector(10,2,0),mod.CreateVector(300,30,0),mod.UIAnchor.BottomLeft,mod.GetUIRoot(),true,0,mod.CreateVector(0,0,0),1,mod.UIBgFill.None,mod.Message("ViperStudiosAndy | andy6170 | Conquest Template V16.1"),12,mod.CreateVector(1,1,1),0.5,mod.UIAnchor.Center,mod.UIDepth.AboveGameUI)
}
function PlayerUISetup(eventInfo: any) {
let idPool = mod.GetVariable(ID_PoolGlobalVar);
if (idPool === undefined || idPool === null || (mod.IsType(idPool,mod.Types.Array) && mod.CountOf(idPool) === 0)) {
UniquePlayerUI1();
idPool = mod.GetVariable(ID_PoolGlobalVar);
}
if (idPool === undefined || idPool === null || !mod.IsType(idPool,mod.Types.Array)) return;
const uniqueId = valueInArrayIfPresent(idPool,0);
if (uniqueId === undefined || uniqueId === null) return;
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar),uniqueId)
if (modlib.IsTrueForAny(
mod.GetVariable(UniqueUI_ID_UsedGlobalVar),
(currentArrayElement: any) => mod.Equals(
currentArrayElement,
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))))) {
mod.DeleteUIWidget(mod.FindUIWidgetWithName("OOBBackground",mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
mod.DeleteUIWidget(mod.FindUIWidgetWithName("OOBText",mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
mod.DeleteUIWidget(mod.FindUIWidgetWithName("OOBCounter",mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
mod.DeleteUIWidget(mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))))
mod.SetVariable(UniqueUI_ID_UsedGlobalVar,modlib.FilteredArray(
mod.GetVariable(UniqueUI_ID_UsedGlobalVar),
(currentArrayElement: any) => mod.NotEqualTo(currentArrayElement,mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
}
mod.SetVariable(ID_PoolGlobalVar,modlib.FilteredArray(
mod.GetVariable(ID_PoolGlobalVar),
(currentArrayElement: any) => mod.NotEqualTo(currentArrayElement,mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
mod.SetVariable(UniqueUI_ID_UsedGlobalVar,mod.AppendToArray(mod.GetVariable(UniqueUI_ID_UsedGlobalVar),mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))))
mod.AddUIContainer(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)),mod.CreateVector(0,0,0),mod.CreateVector(10000,10000,0),mod.UIAnchor.TopCenter,eventInfo.eventPlayer)
mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))),mod.UIBgFill.None)
mod.SetUIWidgetDepth(mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))),mod.UIDepth.AboveGameUI)
if (mod.LessThanEqualTo(mod.CountOf(mod.GetVariable(ID_PoolGlobalVar)),1)) {
UniquePlayerUI1()
for (let iterator4Var = 0; iterator4Var < mod.CountOf(mod.GetAllPlayers()); iterator4Var += 1) {
mod.SetVariable(iterator4GlobalVar, iterator4Var);
mod.SetVariable(ID_PoolGlobalVar,modlib.FilteredArray(
mod.GetVariable(ID_PoolGlobalVar),
(currentArrayElement: any) => mod.NotEqualTo(currentArrayElement,mod.GetVariable(mod.ObjectVariable(mod.ValueInArray(mod.GetAllPlayers(),mod.GetVariable(iterator4GlobalVar)),UniqueIDPlayerVar)))))
}
}
mod.AddUIText("OOBBackground",mod.CreateVector(0,0,0),mod.CreateVector(10000,10000,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))),false,1,mod.CreateVector(0,0,0),0.9,mod.UIBgFill.Blur,mod.Message(""),24,mod.CreateVector(0,0,0),1,mod.UIAnchor.Center,eventInfo.eventPlayer)
mod.AddUIText("OOBText",mod.CreateVector(0,470,0),mod.CreateVector(450,150,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))),false,1,mod.GetVariable(EnemyBGColourGlobalVar),0.8,mod.UIBgFill.Blur,mod.Message("RETURN TO COMBAT"),56,mod.GetVariable(EnemyTextColourGlobalVar),1,mod.UIAnchor.TopCenter,eventInfo.eventPlayer)
mod.AddUIText("OOBCounter",mod.CreateVector(0,470,0),mod.CreateVector(450,150,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar))),false,1,mod.CreateVector(0,0,0),0,mod.UIBgFill.None,mod.Message("{}",mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,CaptureTickPlayerVar))),72,mod.GetVariable(EnemyTextColourGlobalVar),1,mod.UIAnchor.BottomCenter,eventInfo.eventPlayer)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBBackgroundPlayerVar),mod.FindUIWidgetWithName("OOBBackground",mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBTextPlayerVar),mod.FindUIWidgetWithName("OOBText",mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBCounterPlayerVar),mod.FindUIWidgetWithName("OOBCounter",mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,UniqueIDPlayerVar)))))
}
async function FX_Reset(eventInfo: any) {
while (mod.GetVariable(FX_ResetingGlobalVar)) {
await mod.Wait(1)
}
mod.SetVariable(FX_ResetingGlobalVar,true)
for (let iteratorVar = 0; iteratorVar < mod.CountOf(mod.GetVariable(FXGlobalVar)); iteratorVar += 1) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,iteratorPlayerVar), iteratorVar);
mod.EnableVFX(mod.ValueInArray(mod.GetVariable(FXGlobalVar),mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,iteratorPlayerVar))),false)
mod.EnableVFX(mod.ValueInArray(mod.GetVariable(FXGlobalVar),mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,iteratorPlayerVar))),true)
if (mod.Equals(
mod.RoundToInteger(mod.Modulo(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,iteratorPlayerVar)),
5)),
0)) {
await mod.Wait(0.066)
}
}
mod.SetVariable(FX_ResetingGlobalVar,false)
}
async function AI_Deploy(eventInfo: any) {
await AI_ObjectiveSpawn(eventInfo)
await mod.Wait(0.1)
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
}
function ConquestAssaultWinCheck() {
const newState = mod.And(mod.GetVariable(ConquestAssaultGlobalVar), mod.And(mod.GreaterThan(
mod.GetMatchTimeElapsed(),
120), mod.And(mod.Equals(
mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2),FlagsTeamVar)),
0), mod.Equals(
mod.CountOf(modlib.FilteredArray(
mod.GetAllPlayers(),
(currentArrayElement: any) => mod.And(mod.Equals(
mod.GetTeam(2),
mod.GetTeam(currentArrayElement)), mod.GetSoldierState(currentArrayElement,mod.SoldierStateBool.IsAlive)))),
0))))
if (!newState) return;
const b20Owner=mod.GetTeam(2),b20Old=b20Active?b20Read(b20Owner):null;
mod.SetVariable(mod.ObjectVariable(b20Owner,TeamScoreTeamVar),0)
b20Write(b20Owner,b20Old,4);
}
function PlayerOOBToggleIUI(Enable: boolean, eventInfo: any) {
mod.SetUIWidgetVisible(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBBackgroundPlayerVar)),Enable)
mod.SetUIWidgetVisible(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBTextPlayerVar)),Enable)
mod.SetUIWidgetVisible(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,OOBCounterPlayerVar)),Enable)
}
function NearEndMusic() {
const newState = mod.And(mod.Or(
mod.LessThanEqualTo(mod.GetMatchTimeRemaining(),60),
mod.GreaterThan(
mod.GetVariable(EndMusicIntensityGlobalVar),
0)), mod.GreaterThan(
mod.GetMatchTimeRemaining(),
5))
if (!newState) return;
if (mod.GreaterThan(
mod.Multiply(mod.Divide(
60,
mod.GetMatchTimeRemaining()),4),
mod.GetVariable(EndMusicIntensityGlobalVar))) {
mod.SetMusicParam(mod.MusicParams.Core_Urgency,mod.Subtract(
4,
mod.Multiply(mod.Divide(
mod.GetMatchTimeRemaining(),
60),4)))
} else {
mod.SetMusicParam(mod.MusicParams.Core_Urgency,mod.Subtract(
4,
mod.GetVariable(EndMusicIntensityGlobalVar)))
}
}
function scoreObjective(point:mod.CapturePoint, captured:boolean) {
const team=captured?mod.GetCurrentOwnerTeam(point):mod.GetOwnerProgressTeam(point);
const players=mod.GetPlayersOnPoint(point);
for(let i=0,n=mod.CountOf(players);i<n;i++){
const player=mod.ValueInArray(players,i) as mod.Player;
if(mod.IsPlayerValid(player)&&mod.Equals(mod.GetTeam(player),team))ObjectivePlayerData(player);
}
}
function ObjectivePlayerData(Player: any) {
mod.SetVariable(mod.ObjectVariable(Player,CapturesPlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(Player,CapturesPlayerVar)),
1))
mod.SetVariable(mod.ObjectVariable(Player,ScorePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(Player,ScorePlayerVar)),
200))
creditSquad(Player,200);
UpdatePlayerScoreboard(Player)
}
async function AI_VehicleDeploy(Distance: number, eventInfo: any) {
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
if (mod.GetSoldierState(eventInfo.eventPlayer,mod.SoldierStateBool.IsInVehicle)) return;
if (!await mod.LessThan(await mod.RandomReal(0,100),await mod.GetVariable(AIVehicleSpawnChanceGlobalVar))) return;
await mod.Wait(0.2)
if (!isRuntimeSoldierAvailable(eventInfo.eventPlayer)) return;
mod.SetVariable(tempGlobalVar,modlib.FilteredArray(
mod.GetAllVehicles(),
(currentArrayElement: any) => mod.LessThan(
mod.CountOf(mod.GetAllPlayersInVehicle(currentArrayElement)),
2)))
const availableVehicles = modlib.FilteredArray(
mod.GetVariable(tempGlobalVar),
(currentArrayElement: any) => mod.LessThan(
mod.DistanceBetween(
mod.GetVehicleState(currentArrayElement,mod.VehicleStateVector.VehiclePosition),
mod.GetObjectPosition(eventInfo.eventPlayer)),
Distance));
if (mod.GreaterThan(mod.CountOf(availableVehicles),0)) {
mod.SetVariable(tempGlobalVar,mod.RandomValueInArray(availableVehicles));
}
const selectedVehicle = mod.GetVariable(tempGlobalVar);
if (selectedVehicle !== undefined && selectedVehicle !== null && mod.IsType(selectedVehicle,mod.Types.Vehicle)) {
sprintRetire(eventInfo.eventPlayer,true);
if(revivePaused(eventInfo.eventPlayer))return;
mod.AIBattlefieldBehavior(eventInfo.eventPlayer)
mod.ForcePlayerToSeat(eventInfo.eventPlayer,mod.GetVariable(tempGlobalVar),-1)
}
}
function WeaponPackage() {
mod.SetVariable(NightWeaponPackageGlobalVar,mod.CreateNewWeaponPackage())
mod.AddAttachmentToWeaponPackage(mod.WeaponAttachments.Bottom_Flashlight,mod.GetVariable(NightWeaponPackageGlobalVar))
mod.AddAttachmentToWeaponPackage(mod.WeaponAttachments.Left_Flashlight,mod.GetVariable(NightWeaponPackageGlobalVar))
mod.AddAttachmentToWeaponPackage(mod.WeaponAttachments.Right_Flashlight,mod.GetVariable(NightWeaponPackageGlobalVar))
}
async function AI_MoveFail(eventInfo: any) {
if(revivePaused(eventInfo.eventPlayer))return;
sprintRetire(eventInfo.eventPlayer,true);
if (mod.LessThan(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar)),
2)) {
mod.AIDefendPositionBehavior(eventInfo.eventPlayer,mod.GetObjectPosition(eventInfo.eventPlayer),5,20)
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar),mod.Add(
mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,FailMovePlayerVar)),
1))
await mod.Wait(3)
if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,AI_InActionPlayerVar)))) {
await AI_Scouting(eventInfo.eventPlayer,eventInfo)
}
}
} else {
mod.AIBattlefieldBehavior(eventInfo.eventPlayer)
}
}
function ScoreUpdate(Team: any, Score: number, b20Reason=4, b20Patient?:mod.Player) {
const b20Old=b20Read(Team);
mod.SetVariable(mod.ObjectVariable(Team,TeamScoreTeamVar),Math.max(0,Math.floor(Score)))
b20Write(Team,b20Old,b20Reason,b20Patient);
if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(Team,TeamScoreTeamVar)),
0)) {
mod.SetGameModeScore(Team,mod.GetVariable(mod.ObjectVariable(Team,TeamScoreTeamVar)))
}
}
function TeamUI(String: string, Team: any) {
mod.AddUIText(mod.Concat(String,"left"),mod.GetVariable(ScorePositionLeftGlobalVar),mod.CreateVector(200,70,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName("container"),false,0,mod.GetVariable(FriendlyBGColourGlobalVar),0.4,mod.UIBgFill.Solid,mod.Message("{}",mod.GetVariable(mod.ObjectVariable(Team,TeamScoreTeamVar))),64,mod.GetVariable(FriendlyTextColourGlobalVar),1,mod.UIAnchor.Center,mod.UIDepth.AboveGameUI,Team)
mod.AddUIText(mod.Concat(String,"right"),mod.GetVariable(ScorePositionRightGlobalVar),mod.CreateVector(200,70,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName("container"),false,0,mod.GetVariable(EnemyBGColourGlobalVar),0.4,mod.UIBgFill.Solid,mod.Message("{}",mod.GetVariable(mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team,OtherTeamTeamVar)),TeamScoreTeamVar))),64,mod.GetVariable(EnemyTextColourGlobalVar),1,mod.UIAnchor.Center,mod.UIDepth.AboveGameUI,Team)
mod.AddUIText(mod.Concat(String,"result"),mod.CreateVector(0,200,0),mod.CreateVector(10000,0,0),mod.UIAnchor.TopCenter,mod.FindUIWidgetWithName("container"),true,0,mod.CreateVector(0.5,0.5,0.5),0.4,mod.UIBgFill.Solid,mod.Message(""),64,mod.CreateVector(1,1,1),1,mod.UIAnchor.Center,mod.UIDepth.AboveGameUI,Team)
if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(Team,TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team,OtherTeamTeamVar)),TeamScoreTeamVar)))) {
mod.SetUIWidgetBgColor(mod.FindUIWidgetWithName(mod.Concat(String,"result")),mod.GetVariable(FriendlyBGColourGlobalVar))
mod.SetUITextColor(mod.FindUIWidgetWithName(mod.Concat(String,"result")),mod.GetVariable(FriendlyTextColourGlobalVar))
mod.SetVariable(mod.ObjectVariable(Team,EndingTextTeamVar),"VICTORY")
} else if (mod.GreaterThan(
mod.GetVariable(mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team,OtherTeamTeamVar)),TeamScoreTeamVar)),
mod.GetVariable(mod.ObjectVariable(Team,TeamScoreTeamVar)))) {
mod.SetUIWidgetBgColor(mod.FindUIWidgetWithName(mod.Concat(String,"result")),mod.GetVariable(EnemyBGColourGlobalVar))
mod.SetUITextColor(mod.FindUIWidgetWithName(mod.Concat(String,"result")),mod.GetVariable(EnemyTextColourGlobalVar))
mod.SetVariable(mod.ObjectVariable(Team,EndingTextTeamVar),"DEFEAT")
} else {
mod.SetVariable(mod.ObjectVariable(Team,EndingTextTeamVar),"DRAW")
}
}
async function Ending_UI() {
mod.SetVariable(ScorePositionLeftGlobalVar,mod.CreateVector(-300,385,0))
mod.SetVariable(ScorePositionRightGlobalVar,mod.CreateVector(300,385,0))
mod.SetUIWidgetSize(mod.FindUIWidgetWithName("Timer"),mod.CreateVector(190,60,0))
mod.SetUITextSize(mod.FindUIWidgetWithName("Timer"),48)
mod.SetUIWidgetPosition(mod.FindUIWidgetWithName("Timer"),mod.CreateVector(0,390,0))
mod.SetUIWidgetBgColor(mod.FindUIWidgetWithName("container2"),mod.CreateVector(0,0,0))
mod.SetUIWidgetBgAlpha(mod.FindUIWidgetWithName("container2"),0.5)
mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"),mod.UIBgFill.Solid)
mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("container"),true)
mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("Timer"),true)
TeamUI("T1",mod.GetTeam(1))
TeamUI("T2",mod.GetTeam(2))
for (let iteratorVar = 0; iteratorVar < 80; iteratorVar += 5) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
mod.SetUIWidgetSize(mod.FindUIWidgetWithName("T1result"),mod.CreateVector(10000,mod.GetVariable(iteratorGlobalVar),0))
mod.SetUIWidgetSize(mod.FindUIWidgetWithName("T1result"),mod.CreateVector(10000,mod.GetVariable(iteratorGlobalVar),0))
await mod.Wait(0.033)
}
TeamUIEnable("T1",mod.GetTeam(1))
TeamUIEnable("T2",mod.GetTeam(2))
}
function TeamUIEnable(String: string, Team: any) {
mod.SetUIWidgetVisible(mod.FindUIWidgetWithName(mod.Concat(String,"left")),true)
mod.SetUIWidgetVisible(mod.FindUIWidgetWithName(mod.Concat(String,"right")),true)
mod.SetUITextLabel(mod.FindUIWidgetWithName(mod.Concat(String,"result")),mod.Message(mod.GetVariable(mod.ObjectVariable(Team,EndingTextTeamVar))))
}
function RepelLogic(Time: number, eventInfo: any) {
if (mod.Equals(
mod.RoundToInteger(mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))),
0)) {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerRotationPlayerVar),mod.Add(
mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))))
} else {
mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerRotationPlayerVar),mod.Subtract(
mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))))
}
if (mod.GreaterThan(
mod.YComponentOf(mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(
mod.GetObjId(eventInfo.eventInteractPoint),
50)))),
mod.YComponentOf(mod.GetObjectPosition(eventInfo.eventPlayer)))) {
} else {
}
mod.Teleport(eventInfo.eventPlayer,mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(
mod.GetObjId(eventInfo.eventInteractPoint),
50))),mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer,PlayerRotationPlayerVar)))
}
function AI_ScoreUpdate(player: any, id: number) {
if (!Number.isInteger(id) || id < 0) return;
let stats = mod.GetVariable(botStatsGlobalVar);
if (stats === undefined || stats === null || !mod.IsType(stats,mod.Types.Array)) {
stats = mod.EmptyArray();
mod.SetVariable(botStatsGlobalVar,stats);
}
const counters = [ScorePlayerVar,PlayerKillsPlayerVar,PlayerDeathsPlayerVar,KillAssistsPlayerVar,CapturesPlayerVar,RevivesPlayerVar];
for (let offset = 0; offset < counters.length; offset += 1) {
const index = id + offset + 1;
const prior = numberOrZero(valueInArrayIfPresent(stats,index));
const current = getPlayerCounter(player,counters[offset]);
mod.SetVariableAtIndex(botStatsGlobalVar,index,prior + current);
}
mod.SetVariable(mod.ObjectVariable(player,ScorePlayerVar),0);
mod.SetVariable(mod.ObjectVariable(player,PlayerKillsPlayerVar),0);
mod.SetVariable(mod.ObjectVariable(player,PlayerDeathsPlayerVar),0);
mod.SetVariable(mod.ObjectVariable(player,KillAssistsPlayerVar),0);
mod.SetVariable(mod.ObjectVariable(player,CapturesPlayerVar),0);
mod.SetVariable(mod.ObjectVariable(player,RevivesPlayerVar),0);
}
function TeamBotNames() {
mod.SetVariable(AppendGlobalVar,mod.EmptyArray())
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),BotNamesTeamVar),mod.EmptyArray())
for (let iteratorVar = 0; iteratorVar < mod.Floor(mod.Divide(
mod.CountOf(mod.GetVariable(BotNamesGlobalVar)),
2)); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
AppendToArray(mod.ValueInArray(mod.GetVariable(BotNamesGlobalVar),mod.GetVariable(iteratorGlobalVar)))
}
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1),BotNamesTeamVar),mod.GetVariable(AppendGlobalVar))
mod.SetVariable(AppendGlobalVar,mod.EmptyArray())
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),BotNamesTeamVar),mod.EmptyArray())
for (let iteratorVar = mod.Floor(mod.Divide(
mod.CountOf(mod.GetVariable(BotNamesGlobalVar)),
2)); iteratorVar < mod.CountOf(mod.GetVariable(BotNamesGlobalVar)); iteratorVar += 1) {
mod.SetVariable(iteratorGlobalVar, iteratorVar);
AppendToArray(mod.ValueInArray(mod.GetVariable(BotNamesGlobalVar),mod.GetVariable(iteratorGlobalVar)))
}
mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2),BotNamesTeamVar),mod.GetVariable(AppendGlobalVar))
}
function Add_AI_Team(Spawner: number, Team: any) {
if (readyAttackClosed) return;
const teamNames = mod.GetVariable(mod.ObjectVariable(Team,BotNamesTeamVar));
const nameIndex = mod.GetVariable(mod.ObjectVariable(Team,NameIndexTeamVar));
const uniform = mod.GetVariable(mod.ObjectVariable(Team,AI_UniformTeamVar));
const name = valueInArrayIfPresent(teamNames,nameIndex);
if (name === undefined || name === null || typeof nameIndex !== 'number' || !Number.isInteger(nameIndex) || uniform === undefined || uniform === null) return;
if(!spawnClassAI(mod.GetSpawner(Spawner),uniform,mod.Message(name),Team))return;
mod.SetVariable(mod.ObjectVariable(Team,NameIndexTeamVar),mod.Add(nameIndex,1))
if (mod.GreaterThanEqualTo(
mod.GetVariable(mod.ObjectVariable(Team,NameIndexTeamVar)),
mod.CountOf(mod.GetVariable(mod.ObjectVariable(Team,BotNamesTeamVar))))) {
mod.SetVariable(mod.ObjectVariable(Team,NameIndexTeamVar),0)
}
}
function FNB_Addon() {
if (mod.IsValid(mod.GetAreaTrigger(920))) {
mod.SetVariable(NightModeGlobalVar,true)
mod.SetVariable(GivePlayersNVGGlobalVar,true)
}
if (mod.IsValid(mod.GetAreaTrigger(921))) {
mod.SetVariable(EnableFogGlobalVar,true)
}
if (mod.IsValid(mod.GetAreaTrigger(922))) {
mod.SetVariable(EnableSnowGlobalVar,true)
}
if (mod.IsValid(mod.GetAreaTrigger(931))) {
mod.SetVariable(ColourFilterGlobalVar,1)
} else if (mod.IsValid(mod.GetAreaTrigger(932))) {
mod.SetVariable(ColourFilterGlobalVar,2)
} else if (mod.IsValid(mod.GetAreaTrigger(933))) {
mod.SetVariable(ColourFilterGlobalVar,3)
} else if (mod.IsValid(mod.GetAreaTrigger(934))) {
mod.SetVariable(ColourFilterGlobalVar,4)
} else if (mod.IsValid(mod.GetAreaTrigger(935))) {
mod.SetVariable(ColourFilterGlobalVar,5)
} else {
}
}
function ColourGrading(Saturation: number, Colour: any, Temperature: number) {
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ColorCorrection_Saturation,Saturation)
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Offset,mod.CreateVector(1,1,1))
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Highs,Colour)
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Mids,Colour)
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Mids,Colour)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.WhiteBalance_Temperature,Temperature)
}
function FogSetup(Start: number, End: number, Visibility: number, Strength: number) {
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ForwardLightScattering_Enable,false)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_HeightFog_Enable,false)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableSunLighting,true)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_CloudShadow_Enable,false)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableEmissiveAndAmbient,true)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableLocalLighting,true)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableSunVolumetricShadow,true)
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.EmptyArray())
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Capstone))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_Carrier))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_ClubHouse))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_MainStreet))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_Marina))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_MilitaryRnD))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_MilitaryStorage))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_TechCampus))
mod.SetVariable(NightMapsFogAlterationGlobalVar,mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar),mod.Maps.Granite_Underground))
if (mod.GetVariable(NightModeGlobalVar)) {
if (modlib.IsTrueForAny(
mod.GetVariable(NightMapsFogAlterationGlobalVar),
(currentArrayElement: any) => mod.IsCurrentMap(currentArrayElement))) {
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,true)
} else {
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,false)
}
} else {
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,true)
}
}
function CustomNVG() {
ColourGrading(0,mod.CreateVector(0,1,0.5),6000)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Exposure_Value,11.9)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Exposure_Compensation,0)
mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.ToneMap_LocalExposure_Enable,true)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_Intensity,1.5)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ShadowOffset,3)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_HighlightOffset,4)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_MidGrayBias,0.25)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_CoarsestMipLevel,10)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_GaussianRadius,9)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ClarityIntensity,1.3)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ClarityCoarsestMipLevel,0)
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ToneMap_LocalExposure_ClarityLuminanceRange,mod.CreateVector(0.88,1,0))
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ToneMap_Bloom_Scale,mod.CreateVector(0.88,1,0))
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Bloom_GaussianSharpness,0)
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtBias,mod.CreateVector(0,0,0))
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtFactor,mod.CreateVector(1,1,1))
mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtExponent,mod.CreateVector(1,1,1))
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LensEffects_LensDirtBloomGainMin,0)
mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LensEffects_LensDirtBloomGainMin,0.1)
}
const EnableSnowGlobalVar = mod.GlobalVariable(0)
const ColourFilterGlobalVar = mod.GlobalVariable(1)
const CustomNVGGlobalVar = mod.GlobalVariable(2)
const ConquestAssaultGlobalVar = mod.GlobalVariable(3)
const NightMapsFogAlterationGlobalVar = mod.GlobalVariable(4)
const EnableHeaderUIGlobalVar = mod.GlobalVariable(5)
const NightModeGlobalVar = mod.GlobalVariable(6)
const GivePlayersNVGGlobalVar = mod.GlobalVariable(7)
const GivePlayersGasMaskGlobalVar = mod.GlobalVariable(8)
const EnableTimerUIGlobalVar = mod.GlobalVariable(9)
const ScorePositionLeftGlobalVar = mod.GlobalVariable(10)
const ScorePositionRightGlobalVar = mod.GlobalVariable(11)
const FriendlyTextColourGlobalVar = mod.GlobalVariable(12)
const FriendlyBGColourGlobalVar = mod.GlobalVariable(13)
const EnemyTextColourGlobalVar = mod.GlobalVariable(14)
const EnemyBGColourGlobalVar = mod.GlobalVariable(15)
const FX_ResetingGlobalVar = mod.GlobalVariable(16)
const UniqueUI_ID_UsedGlobalVar = mod.GlobalVariable(17)
const tempGlobalVar = mod.GlobalVariable(18)
const FlagLettersGlobalVar = mod.GlobalVariable(19)
const GameOngoingGlobalVar = mod.GlobalVariable(20)
const SnowGlobalVar = mod.GlobalVariable(21)
const iteratorGlobalVar = mod.GlobalVariable(22)
const VO1GlobalVar = mod.GlobalVariable(23)
const VO3GlobalVar = mod.GlobalVariable(24)
const VO2GlobalVar = mod.GlobalVariable(25)
const EnableCustomAIGlobalVar = mod.GlobalVariable(26)
const VO4GlobalVar = mod.GlobalVariable(27)
const VO6GlobalVar = mod.GlobalVariable(28)
const VO5GlobalVar = mod.GlobalVariable(29)
const CapturedSoundGlobalVar = mod.GlobalVariable(30)
const botStatsGlobalVar = mod.GlobalVariable(31)
const OOBSoundGlobalVar = mod.GlobalVariable(33)
const EnableFogGlobalVar = mod.GlobalVariable(34)
const iterator4GlobalVar = mod.GlobalVariable(35)
const BotNamesGlobalVar = mod.GlobalVariable(36)
const MaxCustomAIGlobalVar = mod.GlobalVariable(37)
const VehicleSpawnersGlobalVar = mod.GlobalVariable(38)
const EnableTeamSwitchingGlobalVar = mod.GlobalVariable(40)
const NightWeaponPackageGlobalVar = mod.GlobalVariable(42)
const TimeLimitGlobalVar = mod.GlobalVariable(43)
const PlayersOnObjectiveGlobalVar = mod.GlobalVariable(44)
const temp2GlobalVar = mod.GlobalVariable(45)
const FlagAnnounceGlobalVar = mod.GlobalVariable(46)
const PlayerDeathsBleedGlobalVar = mod.GlobalVariable(47)
const StartingScoreGlobalVar = mod.GlobalVariable(48)
const FXGlobalVar = mod.GlobalVariable(49)
const AIDifficultyGlobalVar = mod.GlobalVariable(50)
const AIVehicleSpawnChanceGlobalVar = mod.GlobalVariable(51)
const FlagCaptureTimeGlobalVar = mod.GlobalVariable(52)
const WeatherFXGlobalVar = mod.GlobalVariable(53)
const EndMusicIntensityGlobalVar = mod.GlobalVariable(54)
const LowTicketMusicGlobalVar = mod.GlobalVariable(55)
const FlagNeutralTimeGlobalVar = mod.GlobalVariable(56)
const AppendGlobalVar = mod.GlobalVariable(57)
const ID_PoolGlobalVar = mod.GlobalVariable(58)
const EnableVOGlobalVar = mod.GlobalVariable(60)
const LoopRunningAIReadyForAttackPlayerVar = 0;
const botIDPlayerVar = 1;
const OOBTextPlayerVar = 2;
const OOBCounterPlayerVar = 3;
const AI_DefendingPlayerVar = 4;
const iteratorPlayerVar = 5;
const AI_SpawnPlayerVar = 6;
const ScorePlayerVar = 7;
const OnPointPlayerVar = 8;
const PlayerKillsPlayerVar = 9;
const KillAssistsPlayerVar = 10;
const RevivesPlayerVar = 11;
const OutOfBoundsPlayerVar = 12;
const CustomAIPlayerVar = 13;
const PlayerDeathsPlayerVar = 14;
const AI_TargetPlayerVar = 15;
const IgnoreOOBPlayerVar = 16;
const AI_InActionPlayerVar = 17;
const InvisibleWallTriggeredPlayerVar = 18;
const CaptureTickPlayerVar = 19;
const StartPositionPlayerVar = 20;
const FailMovePlayerVar = 21;
const OOBBackgroundPlayerVar = 22;
const CapturesPlayerVar = 23;
const PlayerPositionPlayerVar = 24;
const PlayerMovementPlayerVar = 25;
const UniqueIDPlayerVar = 26;
const PlayerRotationPlayerVar = 27;
const PushBackDistancePlayerVar = 28;
const RuntimeSoldierAvailablePlayerVar = 29;
const AI_UniformTeamVar = 0;
const StartingScoreTeamVar = 1;
const TeamScoreTeamVar = 2;
const OtherTeamTeamVar = 3;
const FactionTeamVar = 4;
const BotNamesTeamVar = 5;
const NameIndexTeamVar = 6;
const FlagsTeamVar = 7;
const EndingTextTeamVar = 8;
const NecromorphsTeamVar = 9;
const CQAssaultTicketsTeamVar = 10;
export function OngoingGlobal() {
const eventInfo = {};
let eventNum = 0;
OngoingGlobal_Initialise(modlib.getGlobalCondition(eventNum++));
openingHudTick();
OngoingGlobal_Update_Score_and_Time(modlib.getGlobalCondition(eventNum++));
OngoingGlobal_Update_Score_and_Time1(modlib.getGlobalCondition(eventNum++));
++eventNum; // reserve P3 slot 3 without the old modulo edge
if(pointHoldRoundActive && mod.GetVariable(GameOngoingGlobalVar)){
const now=mod.GetMatchTimeElapsed();
maybeBleedTickets(now);
updateRoundGauges(now);
squadTick(now);
slTick(now);
if(mod.GetVariable(EnableCustomAIGlobalVar)===true){
defenseTick(now);
supportTick(now);
sprintTick(now);
}
if(now>=mixDue){
mixPoll(now);
b20Sample("P");
if(!OngoingGlobal_End_Game_Condition() && mixLastTick===Math.round(now*10))mixSend(b20Stage(now));
}
}
OngoingGlobal_End_Game(modlib.getGlobalCondition(eventNum++));
OngoingGlobal_VO_Low_Time(modlib.getGlobalCondition(eventNum++));
OngoingGlobal_VO_Winning(modlib.getGlobalCondition(eventNum++));
OngoingGlobal_VO_Winning1(modlib.getGlobalCondition(eventNum++));
OngoingGlobal_VO_Low_Tickets(modlib.getGlobalCondition(eventNum++));
OngoingGlobal_VO_Low_Tickets1(modlib.getGlobalCondition(eventNum++));
}
export async function OnGameModeStarted() {
if(initialStarted)return;
readyAttackClosed = false;
resetSquadScores();
mixExported=false;mixLastTick=-1;mixStage=0;mixSentTick=-1;
resetClassMix();
scoreLives.clear();
takeInitialRoster();
const epoch=initialEpoch;
try {
ammoResupplyLastUsedByPlayerId.clear();
enableAmmoResupplyVFX();
await OnGameModeStarted_Mode_Setup_Action();
} finally {
try{if(epoch===initialEpoch&&!preOpen){closeOpening();preOpen=true;mod.EnableAllPlayerDeploy(true);}}finally{openingHudEnd(epoch);}
}
}
export function OnGameModeEnding(){
openingHudEnd();
if(b20Active){b20Sample("E");mixSend(8);}resetSquadScores();supportReset();supportFaulted=true;}
export function OnPlayerEarnedKill(eventPlayer: mod.Player, eventOtherPlayer: mod.Player, eventDeathType: mod.DeathType, eventWeaponUnlock: mod.WeaponUnlock) {
const eventInfo = {eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock};
let eventNum = 0;
OnPlayerEarnedKill_Earn_Kill(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
OnPlayerEarnedKill_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerEarnedKillAssist(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
const eventInfo = {eventPlayer, eventOtherPlayer};
let eventNum = 2;
OnPlayerEarnedKillAssist_Kill_assist(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
OnPlayerEarnedKillAssist_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnRevived(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
if(b20Active)++b20X[3];
supportConfirmedRevive(eventPlayer,eventOtherPlayer);
const eventInfo = {eventPlayer, eventOtherPlayer};
if (mod.IsPlayerValid(eventPlayer)) mod.SetVariable(mod.ObjectVariable(eventPlayer,RuntimeSoldierAvailablePlayerVar),true);
const revivedLife=scoreLife(eventPlayer);
if(revivedLife){slRevived(eventPlayer,revivedLife);cancelCasualty(revivedLife);revivedLife.death=undefined;revivedLife.pendingTicketRelease=undefined;}
OnRevived_Revive_Counter_Action(eventInfo);
}
export async function OnPlayerDied(eventPlayer: mod.Player, eventOtherPlayer: mod.Player, eventDeathType: mod.DeathType, eventWeaponUnlock: mod.WeaponUnlock) {
slDeath(eventPlayer);
if(defenseOrders.size||defenseFailed.size)try{if(mod.IsPlayerValid(eventPlayer))forgetDefense(mod.GetObjId(eventPlayer));}catch(error){defenseFault("release-life",error);}
if(b20Active)++b20X[b20Kind(eventPlayer)];
if(supportPaused(eventPlayer))supportRetire(eventPlayer,"supporter_death");
sprintRetire(eventPlayer);
rememberFirstLife(eventPlayer,false);
const life=scoreLife(eventPlayer);
if(mod.GetVariable(EnableCustomAIGlobalVar)===true)recordCasualty(eventPlayer,eventOtherPlayer,eventDeathType,life);
if(life){life.death={};life.spawnOOB=false;life.point=undefined;if(!mod.GetVariable(GameOngoingGlobalVar))scoreLives.delete(mod.GetObjId(eventPlayer));}
initialDeath(eventPlayer);
const eventInfo = {eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock};
mod.SetVariable(mod.ObjectVariable(eventPlayer,RuntimeSoldierAvailablePlayerVar),false);
const pending=life?.pendingTicketRelease;
if(pending&&life===scoreLife(eventPlayer)&&!life.held){
life.pendingTicketRelease=undefined;
finishScoreUndeploy(eventPlayer,mod.ObjectVariable(eventPlayer,RuntimeSoldierAvailablePlayerVar),life,pending.side);
}
await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}
export function OnPlayerDeployed(eventPlayer: mod.Player) {
slDeploy(eventPlayer);
supportRetire(eventPlayer,"new_life");
sprintRetire(eventPlayer);
if(defenseOrders.size||defenseFailed.size)try{if(mod.IsPlayerValid(eventPlayer))forgetDefense(mod.GetObjId(eventPlayer));}catch(error){defenseFault("release-life",error);}
if(mod.IsPlayerValid(eventPlayer)){
const b20Id=mod.GetObjId(eventPlayer);b20Charged.delete(b20Id);
scoreLives.set(b20Id,{player:eventPlayer,held:false,ticketAI:initialHuman(eventPlayer)===false});
mod.SetVariable(mod.ObjectVariable(eventPlayer,IgnoreOOBPlayerVar),false);
}
recordClassEvent(eventPlayer);
firstTeamRead(eventPlayer);
rememberFirstLife(eventPlayer,true);
initialDeployment(eventPlayer);
if(movedHud.size)void movedDeployment(eventPlayer);
const eventInfo = {eventPlayer};
mod.SetVariable(mod.ObjectVariable(eventPlayer,RuntimeSoldierAvailablePlayerVar),true);
initializePlayerCounters(eventPlayer);
OnPlayerDeployed_Add_Equipment_Action(eventInfo);
if(mod.GetVariable(EnableCustomAIGlobalVar)===true)rememberReviveKit(eventPlayer);
OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo);
}
export async function OnPlayerJoinGame(eventPlayer: mod.Player) {
if(eventPlayer==null||!mod.IsPlayerValid(eventPlayer))return;
const id=mod.GetObjId(eventPlayer);
squadJoin(eventPlayer,id);
if(initialStarted&&!joinAt.has(id)){
joinAt.set(id,teamTime());
if(initialSlots.has(id))seenAt.set(id,teamTime());
}
const preSlot=initialSlots.get(id)??lateSlots.get(id);
if(!preSlot||!mod.Equals(preSlot.player,eventPlayer))cancelInitial(eventPlayer);
admitLate(eventPlayer);
const eventInfo = {eventPlayer};
if (mod.IsPlayerValid(eventPlayer)) ammoResupplyLastUsedByPlayerId.delete(mod.GetObjId(eventPlayer));
await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}
export function OnPlayerLeaveGame(eventNumber: number) {
squadLeave(eventNumber);
b20Leave(eventNumber);
supportPlayerGone(eventNumber);
forgetDefense(eventNumber);
mixSeen.delete(eventNumber);mixLast.delete(eventNumber);
dropClassMember(eventNumber);
scoreLives.delete(eventNumber);
seenAt.delete(eventNumber);joinAt.delete(eventNumber);deploymentAudit.delete(eventNumber);
if(collectingRoster)leftOpening.add(eventNumber);
teamCancel(eventNumber,"left");initialSlots.delete(eventNumber);
manualSlots.delete(eventNumber);
movedHud.delete(eventNumber);
lateSlots.delete(eventNumber); enrolledIds.delete(eventNumber); earlyLife.delete(eventNumber);
ammoResupplyLastUsedByPlayerId.delete(eventNumber);
}
export function OnPlayerUndeploy(eventPlayer: mod.Player) {
if(supportOrder?.kind==="revive")supportRetire(eventPlayer,"undeploy");
if(eventPlayer==null||!mod.IsPlayerValid(eventPlayer))return;
const id=mod.GetObjId(eventPlayer);
if(!Number.isInteger(id)||id<0)return;
const marker=mod.ObjectVariable(eventPlayer,RuntimeSoldierAvailablePlayerVar);
if(marker==null||!mod.IsPlayerValid(eventPlayer))return;
let life:ScoreLife|undefined;
try{life=scoreLife(eventPlayer);}catch{return;}
if(!life&&scoreLives.has(id))return; // obsolete actor for a reused ID
if(!life)b20Release(eventPlayer,id);
if(life&&(!life.ticketAI||mod.GetVariable(EnableCustomAIGlobalVar)!==true)&&!life.death&&!life.spawnOOB&&!requestedSettlementRelease(eventPlayer,id)){
const b20Alive=settlementStillAlive(eventPlayer);
if(b20Active){if(b20Alive)++b20X[9];else if(life.pendingTicketRelease)++b20Y[0];}
if(!b20Alive&&!life.pendingTicketRelease&&mod.GetVariable(GameOngoingGlobalVar)){
life.pendingTicketRelease={side:initialTeam(eventPlayer)};
if(b20Active)++b20X[7];
}
return;
}
finishScoreUndeploy(eventPlayer,marker,life);
}
function finishScoreUndeploy(eventPlayer:mod.Player,marker:ReturnType<typeof mod.ObjectVariable>,life:ScoreLife|undefined,releaseSide?:number){
if(marker==null||!mod.IsPlayerValid(eventPlayer))return;
const id=mod.GetObjId(eventPlayer);
supportRetire(eventPlayer,"undeploy");
sprintRetire(eventPlayer);
if(life?.ticketAI)engineerRelease(eventPlayer);
if(defenseOrders.size||defenseFailed.size)try{if(mod.IsPlayerValid(eventPlayer))forgetDefense(id);}catch(error){defenseFault("release-life",error);}
mod.SetVariable(marker,false);
slInterrupt(eventPlayer,"release");
if(initialStarted&&!preOpen&&!scoreLives.has(id)&&!manualSlots.has(id)&&!lateSlots.has(id))return;
rememberFirstLife(eventPlayer,false);
const eventInfo = {eventPlayer,releaseSide};
if(life){
life.point=undefined;
if(life.death || life.spawnOOB){
mod.SetVariable(mod.ObjectVariable(eventPlayer,OutOfBoundsPlayerVar),false);
mod.SetVariable(mod.ObjectVariable(eventPlayer,InvisibleWallTriggeredPlayerVar),false);
}
}
if (initialUndeployed(eventPlayer)) {
if(b20Active)++b20Y[2];
if(life)life.held=true;
mod.SetVariable(mod.ObjectVariable(eventPlayer,OnPointPlayerVar),false);
return;
}
if(life&&mod.IsPlayerValid(eventPlayer))OnPlayerUndeploy_Death_Update(undefined,eventInfo);
}
export function OnCapturePointCaptured(eventCapturePoint: mod.CapturePoint) {
const eventInfo = {eventCapturePoint};
let eventNum = 0;
OnCapturePointCaptured_On_Capture(modlib.getCapturePointCondition(eventCapturePoint, eventNum++), eventInfo);
}
export function OnCapturePointLost(eventCapturePoint: mod.CapturePoint) {
const eventInfo = {eventCapturePoint};
let eventNum = 1;
OnCapturePointLost_Neutralised_Capturepoint(modlib.getCapturePointCondition(eventCapturePoint, eventNum++), eventInfo);
}
export function OnPlayerEnterCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
const eventInfo = {eventPlayer, eventCapturePoint};
const life=scoreLife(eventPlayer);
if(life && !life.held && mod.GetVariable(GameOngoingGlobalVar) && isRuntimeSoldierAvailable(eventPlayer) &&
mod.GetSoldierState(eventPlayer,mod.SoldierStateBool.IsAlive))life.point=mod.GetObjId(eventCapturePoint);
let eventNum = 10;
OnPlayerEnterCapturePoint_CapturePoint_UI(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
OnPlayerEnterCapturePoint_AI_Find_New_Objective(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerExitCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
const eventInfo = {eventPlayer, eventCapturePoint};
const life=scoreLife(eventPlayer);
if(life && life.point===mod.GetObjId(eventCapturePoint))life.point=undefined;
let eventNum = 12;
OnPlayerExitCapturePoint_Remove_CapturePoint_UI(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export async function OnPlayerInteract(eventPlayer: mod.Player, eventInteractPoint: mod.InteractPoint) {
if ([998,999].includes(mod.GetObjId(eventInteractPoint))) {
rememberFirstLife(eventPlayer,false);
if (initialSlots.size || lateSlots.size) interruptInitial(eventPlayer);
}
if (mod.GetVariable(GameOngoingGlobalVar) && mod.GetObjId(eventInteractPoint) === AMMO_RESUPPLY_INTERACT_ID) {
void resupplyPlayerAmmo(eventPlayer);
return;
}
const eventInfo = {eventPlayer, eventInteractPoint};
let eventNum = 13;
await OnPlayerInteract_Team_Switcher_and_Repel_Logic(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerEnterAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
const eventInfo = {eventPlayer, eventAreaTrigger};
let eventNum = 14;
OnPlayerEnterAreaTrigger_EnterArea(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
OnPlayerEnterAreaTrigger_Area_Trigger(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnPlayerExitAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
const eventInfo = {eventPlayer, eventAreaTrigger};
OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}
export function OnSpawnerSpawned(eventPlayer: mod.Player, eventSpawner: mod.Spawner) {
if (mod.GetVariable(EnableCustomAIGlobalVar)!==true || readyAttackClosed || !mod.IsPlayerValid(eventPlayer)) return;
cancelInitial(eventPlayer);
const eventInfo = {eventPlayer, eventSpawner};
if(eventSpawner!=null) recordClassEvent(eventPlayer,eventSpawner);
clearFinishedReadyAttackLoop(eventPlayer);
OnSpawnerSpawned_AI_Scout_Action(eventInfo);
OnSpawnerSpawned_AI_Ready_For_Attack(modlib.getPlayerCondition(eventPlayer, 18), eventInfo);
}
export async function OnPlayerDamaged(eventPlayer: mod.Player, eventOtherPlayer: mod.Player, eventDamageType: mod.DamageType, eventWeaponUnlock: mod.WeaponUnlock) {
const eventInfo = {eventPlayer, eventOtherPlayer, eventDamageType, eventWeaponUnlock};
engineerAuditPlayerHit(eventPlayer,eventOtherPlayer,eventWeaponUnlock);
let eventNum = 19;
await OnPlayerDamaged_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export async function OnPlayerExitVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
const eventInfo = {eventPlayer, eventVehicle};
let eventNum = 20;
await OnPlayerExitVehicle_AI_Exit_Vehicle(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export async function OnPlayerEnterVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
slInterrupt(eventPlayer,"vehicle");
supportRetire(eventPlayer,"entered_vehicle");
sprintRetire(eventPlayer);
if(defenseOrders.size||defenseFailed.size)try{if(mod.IsPlayerValid(eventPlayer))forgetDefense(mod.GetObjId(eventPlayer));}catch(error){defenseFault("release-life",error);}
const eventInfo = {eventPlayer, eventVehicle};
let eventNum = 21;
await OnPlayerEnterVehicle_AI_Enter_Vehicle(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export function OnAIMoveToRunning(eventPlayer:mod.Player){
if(!sprintNav.size)return;
try {
const id=mod.GetObjId(eventPlayer),n=sprintNav.get(id),now=mod.GetMatchTimeElapsed();
if(!n||n.running||!Number.isFinite(now)||mod.Equals(n.player,eventPlayer)!==true)return;
n.running=true; // Only reapply once when the engine actually begins the MoveTo action.
sprintCheck(n,id,now,true);
}catch{}
}
export async function OnAIMoveToFailed(eventPlayer: mod.Player) {
if(revivePaused(eventPlayer))return;
sprintRetire(eventPlayer,true);
const eventInfo = {eventPlayer};
let eventNum = 22;
await OnAIMoveToFailed_AI_Retry_Move(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
export async function OnAIMoveToSucceeded(eventPlayer: mod.Player) {
if(revivePaused(eventPlayer))return;
sprintRetire(eventPlayer,true);
const eventInfo = {eventPlayer};
let eventNum = 23;
await OnAIMoveToSucceeded_AI_Reach_Target(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}
type MixSeen={p:mod.Player,ai:boolean,slot:number};
const mixSeen=new Map<number,MixSeen>();
let mixLast=new Map<number,{life:ScoreLife,x:number,y:number,z:number}>(),mixDue=30;
function mixReset(){mixSeen.clear();mixLast.clear();mixDue=30;}
function mixObserve(p:mod.Player,ai:boolean,slot?:number){
try{
if(readyAttackClosed||typeof ai!=="boolean")return ai;
const id=mod.GetObjId(p),old=mixSeen.get(id);
if(slot===undefined&&old&&mod.Equals(old.p,p))return ai;
mixSeen.set(id,{p,ai,slot:slot??-1});
}catch{}
return ai;
}
let mixExported=false,mixExportAttempts=0,mixLastTick=-1,mixStage=0,mixSentTick=-1;
function mixSend(stage:number){
if(readyAttackClosed||!pointHoldRoundActive||stage<=mixStage||mixExportAttempts>=(stage===8?8:7))return;
mixStage=stage;
if(stage!==8&&mixSentTick>=0&&mixSentTick===mixLastTick)return;
mixSentTick=mixLastTick;
if(mod.GetVariable(EnableCustomAIGlobalVar)===true)defLogTotals(stage);
++mixExportAttempts;
try{console.log("[P3B20-TX] "+JSON.stringify({r:b20Round,n:b20N,s:stage,i:mixExportAttempts}));}catch{}
try{mod.SendPortalLogToAdmin()}catch{try{console.log("[P3CLASS-EXPORT-FAILED]")}catch{}}
}
function mixFinish(){
if(mixExported||readyAttackClosed||!pointHoldRoundActive)return;
mixExported=true;
b20Sample("E");
if(mod.GetVariable(EnableCustomAIGlobalVar)!==true){mixSend(8);return;}
const epoch=initialEpoch;
try{
const t=mod.GetMatchTimeElapsed();
defLogEnd(t);
const reused=mixLastTick>=0&&Math.round(t*10)===mixLastTick;
if(!reused)mixPoll(t,true);
else engineerGearSnapshot(t,true);
console.log("[P3CLASS-END] "+JSON.stringify({t,final:true,reused,sampleTick:mixLastTick,attempt:mixExportAttempts<8?mixExportAttempts+1:null}));
}catch{}
if(initialEpoch===epoch)mixSend(8);
}
function mixPoll(now:number,final=false){
if(!Number.isFinite(now)||(!final&&now<mixDue)||readyAttackClosed||!pointHoldRoundActive)return;
mixDue=(Math.floor(now/30)+1)*30;
if(mod.GetVariable(EnableCustomAIGlobalVar)!==true){mixLastTick=Math.round(now*10);return;}
const row=()=>({h:0,a:0,u:0,c:[0,0,0,0],pct:[] as number[],unc:0,live:0,same:0,mv:0});
const r=[row(),row(),row()],seen=new Set<number>(),next=new Map<number,{life:ScoreLife,x:number,y:number,z:number}>();
const observedLive=new Set<number>();
let err=0,raw=-1;
try{
const all=mod.GetAllPlayers();raw=mod.CountOf(all);
for(let i=0;i<raw;i++)try{
const p=mod.ValueInArray(all,i) as mod.Player;
if(!mod.IsPlayerValid(p))continue;
const id=mod.GetObjId(p);
if(!Number.isInteger(id)||id<0){err++;continue}
if(seen.has(id))continue;
const side=initialTeam(p),v=r[side===1||side===2?side-1:2],m=mixSeen.get(id);
const matched=m&&mod.Equals(m.p,p)?m:undefined;
const ai=rosterAI(p,id);
seen.add(id);
if(ai!==true){if(ai===false)v.h++;else v.u++;continue}
v.a++;
if(matched&&matched.slot>=0)v.c[matched.slot]++;else v.unc++;
const life=scoreLife(p);
if(!life||life.held||life.death||life.spawnOOB||mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==true)continue;
if(mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true)continue;
v.live++;observedLive.add(id);
const pos=mod.GetObjectPosition(p),x=mod.XComponentOf(pos),y=mod.YComponentOf(pos),z=mod.ZComponentOf(pos);
if(![x,y,z].every(Number.isFinite)){err++;continue}
const old=mixLast.get(id);
if(old&&old.life===life){v.same++;if((old.x-x)**2+(old.y-y)**2+(old.z-z)**2>1)v.mv++}
next.set(id,{life,x,y,z});
}catch{err++}
}catch{err++}
mixLast=next;
let def:ReturnType<typeof defenseSnapshot>|undefined;
if(DEFENSE.enabled&&defenseFlags.size)try{def=defenseSnapshot(now,observedLive);}catch{err++}
for(const v of r){const n=v.a-v.unc;if(n)v.pct=v.c.map(k=>Math.round(k*1000/n)/10)}
const target=rosterGoal(r[0].h+r[1].h+r[2].h);
engineerGearSnapshot(Math.round(now*10)/10,final);
try{console.log("[P3CLASS] "+JSON.stringify({t:Math.round(now*10)/10,raw,n:seen.size,target,delta:seen.size-target,r,err,final,def}));mixLastTick=Math.round(now*10)}catch{}
}
let b20Round=0,b20N=0,b20Active=false,b20Errors=0;
let b20Start:(number|null)[]=[];
let b20Loss:number[][]=[],b20X:number[]=[],b20Y:number[]=[];
const b20Charged=new Map<number,mod.Player>();
function b20Read(team:mod.Team,engine=false):number|null {
try{
const v=engine?mod.GetGameModeScore(team):mod.GetVariable(mod.ObjectVariable(team,TeamScoreTeamVar));
if(typeof v==="number"&&Number.isFinite(v))return v;
}catch{}
++b20Errors;return null;
}
function b20Kind(p:mod.Player):number{
try{
const m=mixSeen.get(mod.GetObjId(p));
if(m&&mod.Equals(m.p,p)===true)return m.ai===true?1:m.ai===false?0:2;
}catch{++b20Errors;}
return 2;
}
function b20Leave(id:number){
try{
const m=mixSeen.get(id);
if(b20Active)++b20X[m?.ai===true?5:m?.ai===false?4:6];
b20Charged.delete(id);
}catch{++b20Errors;}
}
function b20Release(p:mod.Player,id:number){
if(!b20Active)return;
++b20X[8];
try{
const prior=b20Charged.get(id);
if(prior&&mod.Equals(p,prior)===true)++b20Y[1];
}catch{++b20Errors;}
}
function b20Write(team:mod.Team,before:number|null,reason:number,patient?:mod.Player){
if(!b20Active||before===null)return;
try{
const now=b20Read(team);
if(now===null)return;
const side=mod.Equals(team,mod.GetTeam(1))===true?1:mod.Equals(team,mod.GetTeam(2))===true?2:0;
if(!side){++b20Errors;return;}
const loss=before-now;
if(loss<0)b20Loss[side][5]-=loss;
else if(loss>0){
const i=reason===0&&patient!=null?b20Kind(patient):reason===3?3:4;
b20Loss[side][i]+=loss;
if(reason===0&&patient!=null)b20Charged.set(mod.GetObjId(patient),patient);
}
}catch{++b20Errors;}
}
function b20Row(side:number,pop:number[]){
const a=b20Start[side],d=b20Loss[side];
let left:number|null=null,sdk:number|null=null;
try{const team=mod.GetTeam(side);left=b20Read(team);sdk=b20Read(team,true);}catch{++b20Errors;}
const delta=left===null||a==null?null:left-(a-d[0]-d[1]-d[2]-d[3]-d[4]+d[5]);
return [pop[0],pop[1],pop[2],a,left,sdk,d[0],d[1],d[2],d[3],d[4],d[5],delta];
}
function b20Sample(k:string){
if(!b20Active)return;
const n=++b20N;
try{
const pop=[[0,0,0],[0,0,0],[0,0,0]],seen=new Set<number>();
try{
const roster=mod.GetAllPlayers(),limit=mod.CountOf(roster);
for(let i=0;i<limit;i++)try{
const p=mod.ValueInArray(roster,i) as mod.Player;
if(!mod.IsPlayerValid(p)){++b20Errors;continue;}
const id=mod.GetObjId(p);
if(!Number.isInteger(id)||id<0||seen.has(id)){++b20Errors;continue;}
seen.add(id);++pop[initialTeam(p)][b20Kind(p)];
}catch{++b20Errors;}
}catch{++b20Errors;for(const row of pop)row[0]=row[1]=row[2]=-1;}
const t=Math.round(mod.GetMatchTimeElapsed()*10)/10;
const a=b20Row(1,pop[1]),b=b20Row(2,pop[2]);
console.log("[P3B20] "+JSON.stringify({r:b20Round,n,t,k,a,b,u:pop[0],x:b20X,y:b20Y,e:b20Errors}));
}catch{++b20Errors;}
if(k==="E")b20Active=false;
}
function b20Begin(){
++b20Round;b20N=b20Errors=0;b20Active=true;b20Charged.clear();
b20Start=[null,null,null];b20Loss=[[],[0,0,0,0,0,0],[0,0,0,0,0,0]];
b20X=[0,0,0,0,0,0,0,0,0,0];b20Y=[0,0,0,0];
for(let i=1;i<=2;i++)try{b20Start[i]=b20Read(mod.GetTeam(i));}catch{++b20Errors;}
b20Sample("S");
}
function b20Stage(t:number){
return t>=2400?7:t>=1800?6:t>=1200?5:t>=600?4:t>=300?3:t>=90?2:1;
}
// SquadScore only. Adapted from dev.71's team-scoped accounts and private HUD.
type SquadAccount={points:number};
const squadAccounts=new Map<string,SquadAccount>();
const squadScoreViews=new Map<number,{player:mod.Player;widget:mod.UIWidget;points:number;choice:number;seconds:number}>();
const squadDeparted=new Set<number>();
const squadOwners=new Map<number,mod.Player>();
const squadMembers=new Map<number,string>();
const squadMissing=new Set<number>();
const squadPendingUI=new Set<number>();
let squadLive=false,squadSecond=-1;
function squadAwaitingDeploy(id:number):boolean{
try{
const p=squadOwners.get(id),key=squadMembers.get(id);
if(!p||!key||squadDeparted.has(id)||!mod.IsPlayerValid(p)||mod.GetObjId(p)!==id)return false;
if(mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==false)return false;
const side=initialTeam(p);
return side===0||key.startsWith(side+"/");
}catch{return false;}
}
function expireVacantSquads(){
if(!squadAccounts.size&&!sqHandles.size)return;
const occupied=new Set<string>();
for(const key of squadMembers.values())occupied.add(key);
slVacant(occupied);
for(const [key,account] of squadAccounts)if(!occupied.has(key)){
sqBucket(key).x+=account.points;
squadAccounts.delete(key);
}
for(const key of sqHandles.keys())if(!occupied.has(key)){
sqHandles.delete(key);sqText.delete(key);
for(const [alias,bound] of sqAliases)if(bound===key)sqAliases.delete(alias);
}
}
type SQProbe={s:string;a:string;valid?:number};
type SQHuman=SQProbe&{q:string|null;v:number|null;ui:string;xy?:number[]};
type SQBucket={f:number[];g:number[];p:number[];x:number;spent:number;refund:number;last?:string};
const sqSummary=new Map<string,SQBucket>();
const sqHandles=new Map<string,mod.Squad>();
const sqAliases=new Map<string,string>();
const sqText=new Map<string,string>();
let sqF=[0,0,0],sqG=[0,0,0],sqD=[0,0,0],sqZ=[0,0,0,0,0,0],sqE=[0,0,0,0];
let sqP=[0,0,0],sqM=[0,0,0],sqW=[0,0,0,0];
let sqSkips=[0,0,0,0],sqDraw=[0,0,0],sqSerial=0;
function sqBucket(q:string){
let c=sqSummary.get(q);
if(!c){c={f:[0,0,0],g:[0,0,0],p:[0,0,0],x:0,spent:0,refund:0};sqSummary.set(q,c);}
return c;
}
function sqWho(p:mod.Player,id:number){
try{const m=mixSeen.get(id);if(m&&(m.p===p||mod.Equals(m.p,p)===true))return m.ai===true?1:m.ai===false?0:2;}catch{++sqE[0];}
return 2;
}
function sqStart(){
sqSummary.clear();sqHandles.clear();sqAliases.clear();sqSerial=0;
sqF=[0,0,0];sqG=[0,0,0];sqD=[0,0,0];sqZ=[0,0,0,0,0,0];sqE=[0,0,0,0];
sqSkips=[0,0,0,0];sqDraw=[0,0,0];sqText.clear();sqScan();
}
function sqScan(){
sqP=[0,0,0];sqM=[0,0,0];sqW=[0,0,0,0];
for(const c of sqSummary.values())c.p=[0,0,0];
}
function sqResolve(side:number,squad:mod.Squad,raw:unknown,p:mod.Player,probe:SQProbe){
const tag=side+"/";
let text="";
probe.a=typeof raw;
if(typeof raw==="string")text=raw.trim();
else if(typeof raw==="number"&&Number.isSafeInteger(raw)&&raw>=0)text=String(raw);
else if(raw!=null&&typeof raw==="object"){
try{if(mod.IsType(raw,mod.Types.PortalEnum))probe.a="PortalEnum";}catch{}
}
if(text.length>48||text==="[object Object]"||text==="undefined"||text==="null")text="";
const code=text?tag+text:"";
const named=typeof raw==="string"&&!!text&&!/^\d+$/.test(text);
if(code&&sqAliases.has(code)){
const key=sqAliases.get(code)!;
if(!named&&sqHandles.has(key)&&mod.Equals(squad,sqHandles.get(key))!==true){probe.s="alias_conflict";return;}
sqHandles.set(key,squad);
if(named)sqText.set(key,text);
probe.s="ok";return key;
}
if(!code){
probe.s="verify_handle";
const prior=squadMembers.get(mod.GetObjId(p));
if(prior&&prior.startsWith(tag)&&sqHandles.has(prior)){
try{if(mod.Equals(squad,sqHandles.get(prior))===true){probe.s="handle";return prior;}}catch{}
}
if(mod.Equals(squad,mod.GetSquad(p))!==true)return;
}
for(const [key,ref] of sqHandles){
if(!key.startsWith(tag)||named&&sqText.has(key)&&sqText.get(key)!==text)continue;
try{
if(mod.Equals(squad,ref)===true){
if(code)sqAliases.set(code,key);
if(named)sqText.set(key,text);
probe.s=code?"alias":"handle";
return key;
}
}catch{}
}
if(!code&&sqHandles.size>=96){probe.s="handle_limit";return;}
const key=code||tag+"@"+(++sqSerial);
sqHandles.set(key,squad);
if(named)sqText.set(key,text);
if(code)sqAliases.set(code,key);
probe.s=code?"ok":"handle";
return key;
}
function readSquadKey(player:mod.Player,probe:SQProbe):string|null|undefined{
try{
probe.s="player";
if(!mod.IsPlayerValid(player))return;
probe.s="team";
const side=initialTeam(player);
if(side!==1&&side!==2)return;
probe.s="get";
const squad=mod.GetSquad(player);
if(squad==null){probe.s="none";return null;}
probe.s="valid";
const valid=mod.IsValid(squad);
probe.valid=valid===true?1:0;
if(!valid){probe.s="invalid";return null;}
probe.s="name";
let raw:unknown;
try{raw=mod.GetSquadName(squad);}catch{++sqE[1];probe.a="throw";}
const fail=probe.a==="throw";
const key=sqResolve(side,squad,raw,player,probe);
if(fail)probe.a="throw";
return key;
}catch{++sqE[1];probe.s+="_throw";return;}
}
function creditSquad(player:mod.Player,delta:number){
if(!Number.isFinite(delta)||delta<=0)return;
let kind=2,reject=5,counted=false;
try{
const id=mod.GetObjId(player);
kind=sqWho(player,id);
if(!squadLive){reject=0;return;}
if(!Number.isInteger(id)||id<0||squadDeparted.has(id)){reject=1;return;}
const owner=squadOwners.get(id);
if(owner&&owner!==player&&mod.Equals(owner,player)!==true){reject=2;return;}
const probe={s:"",a:"-"};
const key=readSquadKey(player,probe),prior=squadMembers.get(id);
if(key===undefined){if(probe.s==="team")reject=3;return;}
if(key===null){
reject=4;
if(prior&&!squadAwaitingDeploy(id)){squadMembers.delete(id);reconcileSquadScores(false);}
return;
}
const c=sqBucket(key);
c.f[kind]+=delta;
squadMembers.set(id,key);
squadOwners.set(id,player);
squadMissing.delete(id);
const account=squadAccounts.get(key);
if(account)account.points+=delta;
else squadAccounts.set(key,{points:delta});
counted=true;c.g[kind]+=delta;
if(prior&&prior!==key)reconcileSquadScores(false);
}catch{++sqE[1];}
finally{
sqF[kind]+=delta;
if(counted)sqG[kind]+=delta;
else{sqD[kind]+=delta;sqZ[reject]+=delta;}
}
}
function clearSquadScoreView(id:number){
const name="ConquestSquadScore_"+id;
if(!squadScoreViews.delete(id)&&!squadPendingUI.has(id))return;
squadPendingUI.add(id);
try{
if(mod.HasUIWidgetWithName(name)){
const widget=find(name);
try{mod.SetUIWidgetVisible(widget,false);}catch{}
mod.DeleteUIWidget(widget);
}
squadPendingUI.delete(id);
}catch{}
}
function displaySquadScore(player:mod.Player,id:number,h:SQHuman){
const name="ConquestSquadScore_"+id;
const points=h.v??-1;
try{
const req=h.q?slBusy.get(h.q):undefined;
const remaining=req&&req.epoch===initialEpoch?Math.ceil(req.due-slNow()):0;
const seconds=req?.art?.index?req.art.index:remaining>0?Math.min(req?.sm?SM_DELAY:ART.delay,remaining):0;
const choice=req&&seconds?(req.art?.index?slOptions.length+1:req.sm?.burstAt!==undefined?slOptions.length:req.choice):-1;
const size=()=>mod.CreateVector(seconds?411:214,32,0);
const text=()=>seconds?message(mod.stringkeys[slTimeStrings[choice]],points,seconds):message(mod.stringkeys.squad_score,points>=0?points:"--");
h.ui="has";
let view=squadScoreViews.get(id);
if(view&&(view.player===player||mod.Equals(view.player,player))&&mod.HasUIWidgetWithName(name)){
if(view.points!==points||view.choice!==choice||view.seconds!==seconds){
if(!!view.seconds!==!!seconds)mod.SetUIWidgetSize(view.widget,size());
h.ui="update";mod.SetUITextLabel(view.widget,text());view.points=points;view.choice=choice;view.seconds=seconds;++sqDraw[1];
}
}else{
clearSquadScoreView(id);
h.ui="cleanup";
if(squadPendingUI.has(id))return;
squadPendingUI.add(id);
if(mod.HasUIWidgetWithName(name))mod.DeleteUIWidget(find(name));
h.ui="add";
mod.AddUIText(name,mod.CreateVector(340,286,0),size(),mod.UIAnchor.BottomLeft,text(),player);
h.ui="find";
const widget=find(name);
if(widget==null)return;
view={player,widget,points,choice,seconds};
squadScoreViews.set(id,view);
squadPendingUI.delete(id);
++sqDraw[0];
h.ui="style";
try{
mod.SetUIWidgetVisible(widget,true);
mod.SetUIWidgetDepth(widget,mod.UIDepth.AboveGameUI);
mod.SetUITextSize(widget,19);
mod.SetUITextColor(widget,mod.CreateVector(1,1,1));
mod.SetUITextAlpha(widget,1);
mod.SetUITextAnchor(widget,mod.UIAnchor.Center);
mod.SetUIWidgetBgFill(widget,mod.UIBgFill.Solid);
mod.SetUIWidgetBgColor(widget,BLACK());
mod.SetUIWidgetBgAlpha(widget,0.72);
}catch{++sqE[2];}
}
h.ui="read";
try{
let visible=mod.GetUIWidgetVisible(view.widget);
if(visible===false){
++sqDraw[2];mod.SetUIWidgetVisible(view.widget,true);visible=mod.GetUIWidgetVisible(view.widget);
}
h.ui=visible===true?"visible":visible===false?"hidden":"unknown";
}catch{++sqE[2];}
}catch{++sqE[2];h.ui+="_throw";clearSquadScoreView(id);}
}
function reconcileSquadScores(draw:boolean){
if(!squadLive)return;
try{
if(draw)sqScan();
const roster=mod.GetAllPlayers(),count=mod.CountOf(roster);
if(!Number.isInteger(count)||count<0){++sqE[0];return;}
const present=new Set<number>();
let complete=true;
for(let i=0;i<count;i++)try{
const player=mod.ValueInArray(roster,i) as mod.Player;
if(!mod.IsPlayerValid(player)){complete=false;++sqSkips[0];continue;}
const id=mod.GetObjId(player);
if(!Number.isInteger(id)||id<0){complete=false;++sqSkips[0];continue;}
if(squadDeparted.has(id)){++sqSkips[1];continue;}
if(present.has(id)){++sqSkips[2];continue;}
const owner=squadOwners.get(id);
if(owner&&owner!==player&&mod.Equals(owner,player)!==true){complete=false;++sqSkips[3];continue;}
present.add(id);
squadOwners.set(id,player);
const probe:SQProbe={s:"",a:"-"};
const key=readSquadKey(player,probe);
squadMissing.delete(id);
if(key)squadMembers.set(id,key);
else if(key===null&&!squadAwaitingDeploy(id))squadMembers.delete(id);
if(!draw)continue;
const kind=sqWho(player,id);
++sqP[kind];
if(key){++sqM[kind];++sqBucket(key).p[kind];}
if(kind!==0){clearSquadScoreView(id);continue;}
const h:SQHuman={q:key??null,v:key?(squadAccounts.get(key)?.points??0):null,s:probe.s,a:probe.a,valid:probe.valid,ui:"init"};
displaySquadScore(player,id,h);
++sqW[0];++sqW[h.ui==="visible"?1:h.ui==="hidden"?2:3];
}catch{complete=false;++sqE[0];}
if(draw)for(const id of squadScoreViews.keys())if(!present.has(id))clearSquadScoreView(id);
if(draw&&complete)for(const id of squadOwners.keys())if(!present.has(id)){
if(squadAwaitingDeploy(id)){squadMissing.delete(id);continue;}
if(!squadMissing.has(id)){squadMissing.add(id);continue;}
squadMissing.delete(id);squadMembers.delete(id);squadOwners.delete(id);
}
expireVacantSquads();
}catch{++sqE[0];}
}
function squadTick(now:number){
if(!squadLive||!Number.isFinite(now)||squadSecond===Math.floor(now))return;
squadSecond=Math.floor(now);
for(const id of squadPendingUI)clearSquadScoreView(id);
reconcileSquadScores(true);
}
function squadJoin(player:mod.Player,id:number){
try{
const prior=squadOwners.get(id);
if(prior&&mod.Equals(prior,player)!==true){
clearSquadScoreView(id);squadMembers.delete(id);expireVacantSquads();
}
squadMissing.delete(id);
squadOwners.set(id,player);
squadDeparted.delete(id);
}catch{}
}
function squadLeave(id:number){
slLeave(id);
squadDeparted.add(id);
squadMembers.delete(id);squadMissing.delete(id);
squadOwners.delete(id);
clearSquadScoreView(id);
if(squadAccounts.size){reconcileSquadScores(false);expireVacantSquads();}
}
function resetSquadScores(){
slReset();
squadLive=false;squadSecond=-1;sqStart();
squadAccounts.clear();squadOwners.clear();squadDeparted.clear();
squadMembers.clear();squadMissing.clear();
for(const id of squadPendingUI)clearSquadScoreView(id);
for(const id of squadScoreViews.keys())clearSquadScoreView(id);
}
// Squad support
const SUPPORT_COST_PT = {
smoke: 1500,     // 煙幕
artillery: 5000  // 砲撃
} as const;
const slOptions=["sr_art","sr_smoke"];
const slNames=["artillery","smoke"];
const slReadyStrings=slOptions.map(k=>k+"_ready"),slTimeStrings=[...slOptions.map(k=>k+"_time"),"sr_dense_time","sr_impact_time"];
const slCancelId=slOptions.length,slMenuOrder=[1,0,slCancelId];
const SM_DELAY=8,SM_GAP=1;
function slSmoke(c:number){return c===1;}
const slPrices=[SUPPORT_COST_PT.artillery,SUPPORT_COST_PT.smoke];
type SLState={quote?:SquadAccount;shown?:number;inv?:SLInv;p:mod.Player;id:number;q:string;side:number;life:ScoreLife;epoch:number;
menu:string;until:number;aim:boolean;fire:boolean;pick:number;ready:number;dot:string;flash:number};
type SLRay={wallet:SquadAccount;op:SLState;serial:number;choice:number;expires:number;start:mod.Vector;aim:mod.Vector};
type SLRequest={wallet:SquadAccount;refunded?:boolean;art?:ArtPlan;sm?:SMPlan;cost:number;serial:number;choice:number;q:string;side:number;epoch:number;due:number;seconds:number;point:number[]};
const slOps=new Map<number,SLState>(),slRays=new Map<number,SLRay>(),slDraining=new Map<number,{p:mod.Player;until:number;n:number}>();
const SL_RAY_TIMEOUT=5,SL_LATE_GRACE=2;
const slReserved=new Map<string,SLRay>(),slBusy=new Map<string,SLRequest>(),slAccepted=new Set<SLRequest>();
const slUnlock=new Map<number,mod.Player>(),slTrash=new Set<string>();
let slSeq=0,slNext=0,slCheck=-1;
function slNow(){return mod.GetMatchTimeElapsed();}
function slLog(event:string,data:object){
try{
if(event==="accepted"||event==="complete"||event==="refund"||event==="failed")
console.log("[SQREQ] "+JSON.stringify({r:b20Round,t:Math.round(slNow()*10)/10,event,...data}));
}catch{}
}
function slSame(a:mod.Player,b:mod.Player){
try{return a===b||mod.Equals(a,b)===true;}catch{return false;}
}
function slVec(x:number,y:number,z=0){return mod.CreateVector(x,y,z);}
function slXYZ(p:mod.Vector){return [mod.XComponentOf(p),mod.YComponentOf(p),mod.ZComponentOf(p)];}
function slNotice(p:mod.Player,k:string){
miniNote(p,k);
}
function slClear(name:string){
if(!name)return;
try{
if(mod.HasUIWidgetWithName(name)){
const w=mod.FindUIWidgetWithName(name);
try{mod.SetUIWidgetVisible(w,false);}catch{}
mod.DeleteUIWidget(w);
}
slTrash.delete(name);
}catch{slTrash.add(name);}
}
function slFree(id:number,p:mod.Player){
try{
if(mod.IsPlayerValid(p))mod.EnableUIInputMode(false,p);
slUnlock.delete(id);
}catch{slUnlock.set(id,p);}
}
function slClose(o:SLState){
if(o.menu){const name=o.menu;o.menu="";slFree(o.id,o.p);slClear(name);}
}
function slHide(o:SLState){
if(o.dot){slClear(o.dot+"_ready");slClear(o.dot);o.dot="";o.flash=-1;}
}
function slCancel(o:SLState){
o.quote=undefined;
slClose(o);slHide(o);o.pick=-1;
}
function slPermitted(p:mod.Player,id:number){
if(!squadLive||!mod.IsPlayerValid(p)||squadDeparted.has(id)||activeMove(id)||sqWho(p,id)!==0)return;
const life=scoreLife(p),priorKit=slKits.get(id);
if(priorKit?.dead&&priorKit.life===life&&(!priorKit.revived||!slSame(priorKit.p,p)))return;
if(!life||life.held||life.death||life.spawnOOB||life.ticketAI||
mod.GetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar))!==true)return;
const z=mod.SoldierStateBool;
if(mod.GetSoldierState(p,z.IsAISoldier)!==false||mod.GetSoldierState(p,z.IsAlive)!==true||
mod.GetSoldierState(p,z.IsManDown)!==false||mod.GetSoldierState(p,z.IsInVehicle)!==false||
mod.IsSquadLeader(p)!==true)return;
const q=readSquadKey(p,{s:"",a:"-"}),side=initialTeam(p);
if(!q||!side||!q.startsWith(side+"/")||squadMembers.get(id)!==q)return;
if(priorKit?.dead&&priorKit.life===life){priorKit.dead=false;priorKit.revived=false;}
return {life,q,side};
}
function slAuth(o:SLState,p:mod.Player,held=true){
if(slOps.get(o.id)!==o||o.epoch!==initialEpoch||!slSame(o.p,p))return false;
const a=slPermitted(p,o.id);
return !!a&&a.life===o.life&&a.q===o.q&&a.side===o.side&&(!held||slHolding(p));
}
function slInput(p:mod.Player){
const id=mod.GetObjId(p),o=slOps.get(id);
if(!o||!slSame(o.p,p))return;
if(!slAuth(o,p)){slEndOp(id,"permission");return;}
return o;
}
function slBalance(q:string){return squadAccounts.get(q)?.points??0;}
function slCanPay(q:string,c:number){
const cost=slPrices[c],balance=slBalance(q);
return (c===0||c===1)&&Number.isSafeInteger(cost)&&cost>0&&Number.isFinite(balance)&&balance>=cost;
}
function slFundsLabel(balance:number){return mod.Message(mod.stringkeys.sr_balance,balance);}
function slPriceLabel(c:number,balance:number){
const cost=slPrices[c],short=cost-balance;
return short>0?mod.Message(mod.stringkeys[slOptions[c]+"_short"],cost,short)
:mod.Message(mod.stringkeys[slOptions[c]+"_cost"],cost);
}
function slRefreshMenu(o:SLState){
const balance=slBalance(o.q);
if(!o.menu||o.shown===balance)return;
mod.SetUITextLabel(find(o.menu+"_funds"),slFundsLabel(balance));
for(let c=0;c<slOptions.length;c++){
const ok=slCanPay(o.q,c),w=find(o.menu+"_text"+c);
mod.SetUIButtonEnabled(find(o.menu+"_"+c),ok);
mod.SetUITextLabel(w,slPriceLabel(c,balance));
mod.SetUITextColor(w,ok?slVec(.93,.97,1):slVec(1,.68,.49));
}
o.shown=balance;
}
function slCommit(ray:SLRay,xyz:number[],t:number){
const o=ray.op,q=o.q,n=ray.serial,c=ray.choice,cost=slPrices[c],wallet=ray.wallet;
if(!slAuth(o,o.p)||slBusy.has(q)||slReserved.has(q)||squadAccounts.get(q)!==wallet||!slCanPay(q,c)){
slLog("failed",{q,n,c,cost,balance:slBalance(q),stage:"accept"});return false;
}
const delay=slSmoke(c)?SM_DELAY:ART.delay;
const req:SLRequest={wallet,cost,serial:n,choice:c,q,side:o.side,epoch:o.epoch,due:t+delay,seconds:delay,point:xyz};
if(c===0)req.art=artBegin(xyz,t);
if(slSmoke(c))req.sm=smBegin(xyz);
const at=xyz.map(x=>Math.round(x*100)/100),ledger=sqBucket(q),before=wallet.points,after=before-cost;
let charged=false;
try{
if(cost>0){wallet.points=after;charged=true;ledger.spent+=cost;}
slBusy.set(q,req);slAccepted.add(req);
if(slBusy.get(q)!==req||!slAccepted.has(req))throw Error("unregistered");
}catch{
if(charged){wallet.points=before;ledger.refund+=cost;}
if(slBusy.get(q)===req)slBusy.delete(q);
slAccepted.delete(req);
slLog(charged?"refund":"failed",{q,n,c,cost,before,after:wallet.points,stage:"register"});
return false;
}
slLog("accepted",{q,n,c,variant:slNames[c],team:req.side,at,cost,before,after,due:req.due});
if(req.art)artAlertStart(req);
return true;
}
function slMenu(o:SLState){
const p=o.p,name="SRMenu_"+o.id+"_"+(++slSeq),a=mod.UIAnchor,d=mod.UIDepth.AboveGameUI;
const dark=slVec(.025,.06,.09),light=slVec(.93,.97,1),accent=slVec(.30,.82,.91);
o.menu=name;o.until=slNow()+30;o.shown=undefined;
try{
mod.AddUIContainer(name,slVec(0,0),slVec(520,248),a.Center,mod.GetUIRoot(),true,0,dark,.96,mod.UIBgFill.Solid,d,p);
const root=mod.FindUIWidgetWithName(name);
const label=(suffix:string,value:mod.Message,y:number,height:number,size:number,color:mod.Vector)=>{
mod.AddUIText(name+suffix,slVec(0,y),slVec(494,height),a.TopCenter,root,true,0,dark,0,mod.UIBgFill.None,
value,size,color,1,a.Center,d,p);
};
label("_title",mod.Message(mod.stringkeys.sr_title),10,38,24,light);
const balance=slBalance(o.q);
label("_funds",slFundsLabel(balance),49,28,17,accent);
for(let row=0;row<slMenuOrder.length;row++){
const i=slMenuOrder[row],b=name+"_"+i,y=86+52*row;
mod.AddUIButton(b,slVec(0,y),slVec(480,44),a.TopCenter,root,true,0,dark,.8,mod.UIBgFill.Solid,true,
light,i===slCancelId?.06:.14,dark,.6,accent,.35,accent,.45,accent,.6,d,p);
mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b),mod.UIButtonEvent.ButtonUp,true);
label("_text"+i,i===slCancelId?mod.Message(mod.stringkeys.sr_cancel):slPriceLabel(i,balance),y,44,19,i===slCancelId?accent:light);
}
slRefreshMenu(o);
mod.EnableUIInputMode(true,p);
slLog("open",{q:o.q,balance,prices:slPrices});
}catch{slCancel(o);slLog("menu_error",{q:o.q});}
}
function slDot(o:SLState,t:number){
if(o.pick<0||o.menu||t<o.ready||slBusy.has(o.q)||slReserved.has(o.q)||slBlocked(o.id,t)){slHide(o);return;}
if(!o.dot){
const name="SRAim_"+o.id+"_"+(++slSeq),a=mod.UIAnchor,d=mod.UIDepth.AboveGameUI;
o.dot=name;
mod.AddUIContainer(name,slVec(0,0),slVec(9,9),a.Center,mod.GetUIRoot(),true,0,slVec(0,0),1,mod.UIBgFill.Solid,d,o.p);
const root=mod.FindUIWidgetWithName(name);
mod.AddUIContainer(name+"_dot",slVec(0,0),slVec(3,3),a.Center,root,true,0,slVec(1,1,1),1,mod.UIBgFill.Solid,d,o.p);
mod.AddUIText(name+"_ready",slVec(0,64),slVec(392,34),a.Center,mod.GetUIRoot(),true,0,slVec(0,0),.72,mod.UIBgFill.Solid,
mod.Message(mod.stringkeys[slReadyStrings[o.pick]]),20,slVec(1,.25,.20),1,a.Center,d,o.p);
}
const phase=Math.floor(t*2)%2;
if(phase!==o.flash){mod.SetUITextAlpha(mod.FindUIWidgetWithName(o.dot+"_ready"),phase?.5:1);o.flash=phase;}
}
type SLKit={p:mod.Player;life:ScoreLife;dead:boolean;revived?:boolean;attempted?:boolean;confirmed?:boolean;tries?:number};
const slKits=new Map<number,SLKit>();
function slOwnsDevice(p:mod.Player){return mod.HasEquipment(p,mod.Gadgets.Misc_PortalGadget)===true;}
function slHolding(p:mod.Player){return slOwnsDevice(p)&&mod.IsInventorySlotActive(p,mod.InventorySlots.GadgetTwo)===true;}
function slGrant(o:SLState){
const p=o.p,g=mod.Gadgets.Misc_PortalGadget;
let kit=slKits.get(o.id);
if(!kit||kit.life!==o.life){
kit={p,life:o.life,dead:false};
slKits.set(o.id,kit);
}
if(kit.dead||kit.confirmed||(kit.tries??0)>=4||!slAuth(o,p,false))return;
if(!o.inv)invSample(o,slNow(),"start");
kit.tries=(kit.tries??0)+1;
let have=mod.HasEquipment(p,g);
if(have===false&&!kit.attempted){
kit.attempted=true;
mod.AddEquipment(p,g,mod.InventorySlots.GadgetTwo);
have=mod.HasEquipment(p,g);
invSample(o,slNow(),"grant");
}
if(have===true){
kit.confirmed=true;
slLog(kit.attempted?"grant":"preexisting",{q:o.q,have:true});
}else if(kit.tries===4)slLog("unconfirmed",{q:o.q,attempted:kit.attempted===true});
}
function slRevived(p:mod.Player,life:ScoreLife){
try{
if(!squadLive||!life.death||life.held||life.ticketAI||!mod.IsPlayerValid(p))return;
const id=mod.GetObjId(p),kit=slKits.get(id),owner=squadOwners.get(id);
if(!kit?.dead||kit.life!==life||!slSame(kit.p,p)||squadDeparted.has(id)||!owner||!slSame(owner,p)||sqWho(p,id)!==0)return;
kit.revived=true;
}catch{}
}
function slDeath(p:mod.Player){
try{artHide(mod.GetObjId(p));}catch{}
try{
const id=mod.GetObjId(p),life=scoreLife(p);
if(life&&sqWho(p,id)===0)slKits.set(id,{p,life,dead:true});
}catch{}
slInterrupt(p,"death");
}
function slDeploy(p:mod.Player){
try{invBirth.set(mod.GetObjId(p),{p,t:slNow()});}catch{}
try{
const id=mod.GetObjId(p),kit=slKits.get(id);
if(kit&&slSame(kit.p,p))slKits.delete(id);
}catch{}
slInterrupt(p,"deploy");
}
function slReleaseRay(ray:SLRay){
if(slRays.get(ray.op.id)===ray)slRays.delete(ray.op.id);
if(slReserved.get(ray.op.q)===ray)slReserved.delete(ray.op.q);
}
function slAbandon(ray:SLRay,why:string){
slReleaseRay(ray);
artStale.add(ray.op.id);const until=ray.expires+SL_LATE_GRACE;
slDraining.set(ray.op.id,{p:ray.op.p,until,n:ray.serial});
slLog(why,{n:ray.serial,until});
}
function slBlocked(id:number,t:number){
if(artRays.has(id)||(artStale.has(id)&&artCooling.has(id)))return true;
const wait=slDraining.get(id);
if(!wait)return false;
if(t<wait.until)return true;
slDraining.delete(id);slLog("retry_ready",{id,n:wait.n});
return false;
}
function slEndOp(id:number,reason:string){
const o=slOps.get(id);if(!o)return;
const ray=slRays.get(id);
if(ray)slAbandon(ray,reason);
slOps.delete(id);slCancel(o);
}
function slInterrupt(p:mod.Player,why:string){
if(!slOps.size)return;
try{
const id=mod.GetObjId(p),o=slOps.get(id);
if(o&&slSame(p,o.p))slEndOp(id,why);
}catch{}
}
function slStartRay(o:SLState,t:number){
const p=o.p,eye=mod.GetSoldierState(p,mod.SoldierStateVector.EyePosition);
const aim=mod.Normalize(mod.GetSoldierState(p,mod.SoldierStateVector.GetFacingDirection));
const start=mod.Add(eye,aim),end=mod.Add(start,mod.Multiply(aim,2000));
if(![...slXYZ(start),...slXYZ(end)].every(Number.isFinite))return;
const wallet=squadAccounts.get(o.q);
if(!wallet||o.quote!==wallet||!slCanPay(o.q,o.pick)){
slLog("failed",{q:o.q,c:o.pick,stage:"fire",balance:slBalance(o.q),cost:slPrices[o.pick]});
slCancel(o);slNotice(p,"sr_failed");return;
}
const ray:SLRay={wallet,op:o,serial:++slSeq,choice:o.pick,expires:t+SL_RAY_TIMEOUT,start,aim};
slCancel(o);slRays.set(o.id,ray);slReserved.set(o.q,ray);
slLog("ray",{q:o.q,n:ray.serial,c:ray.choice});
try{mod.RayCast(p,start,end);}
catch{if(slRays.get(o.id)===ray){slReleaseRay(ray);slLog("ray_error",{n:ray.serial});slNotice(p,"sr_miss");}}
}
function slRayReply(p:mod.Player,point?:mod.Vector){
if(!slDraining.size&&!slRays.size)return false;
try{
const id=mod.GetObjId(p),late=slDraining.get(id);
if(late&&slSame(late.p,p)){slDraining.delete(id);slLog("late",{id,n:late.n});return true;}
const ray=slRays.get(id);
if(!ray||!slSame(ray.op.p,p))return false;
const o=ray.op,q=o.q,t=slNow();
const reserved=slReserved.get(q)===ray;
if(!reserved||!Number.isFinite(t)||t>=ray.expires||!slAuth(o,p)||slBusy.has(q)){
slReleaseRay(ray);slLog("stale",{n:ray.serial});return true;
}
if(!point){slReleaseRay(ray);slNotice(p,"sr_miss");slLog("miss",{n:ray.serial});return true;}
const xyz=slXYZ(point),from=slXYZ(ray.start),axis=slXYZ(ray.aim);
const diff=xyz.map((v,i)=>v-from[i]),along=diff[0]*axis[0]+diff[1]*axis[1]+diff[2]*axis[2];
if(!xyz.every(Number.isFinite)||!Number.isFinite(along)||along<-.05||along>2000.5||
diff.some((v,i)=>Math.abs(v-axis[i]*along)>.5)){
slLog("bad_point",{n:ray.serial});return true;
}
slReleaseRay(ray);
if(!slCommit(ray,xyz,t))slNotice(p,"sr_failed");
else slRefreshScore(q);
return true;
}catch{slLog("reply_error",{});return false;}
}
function slRefreshScore(q:string){
for(const [id,key] of squadMembers)try{
if(key!==q||squadDeparted.has(id))continue;
const p=squadOwners.get(id);
if(!p||!mod.IsPlayerValid(p)||sqWho(p,id)!==0)continue;
const probe:SQProbe={s:"",a:"-"},live=readSquadKey(p,probe);
displaySquadScore(p,id,{q:live??null,v:live?(squadAccounts.get(live)?.points??0):null,s:probe.s,a:probe.a,valid:probe.valid,ui:"init"});
}catch{++sqE[2];}
}
function slVacant(occupied:Set<string>){
for(const q of slBusy.keys())if(!occupied.has(q))slBusy.delete(q);
for(const [id,o] of slOps)if(!occupied.has(o.q))slEndOp(id,"empty");
}
function slLeave(id:number){
artHide(id);
miniClear(id);
const ar=artRays.get(id);if(ar)artRayEnd(ar,"left");
invBirth.delete(id);
slEndOp(id,"leave");slKits.delete(id);slDraining.delete(id);
}
function slReset(){
artAlertReset();
for(const id of miniNotes.keys())miniClear(id);
artRays.clear();artStale.clear();artCooling.clear();
smReset();
invReset();
for(const id of slOps.keys())slEndOp(id,"round_end");
for(const [id,p] of slUnlock)slFree(id,p);
for(const name of slTrash)slClear(name);
slKits.clear();slDraining.clear();slReserved.clear();slBusy.clear();slAccepted.clear();
slNext=0;slCheck=-1;
}
function slTick(t:number){
if(squadLive)invFast(t);
if(!squadLive||!Number.isFinite(t))return;
if(slDraining.size)for(const id of slDraining.keys())slBlocked(id,t);
if(t<slNext){
let due=false;for(const r of slAccepted)if((r.sm||r.art)&&smStageDue(r,t)){due=true;break;}
if(!due)return;
}
slNext=t+.2;
try{
for(const [id,p] of slUnlock)slFree(id,p);
for(const name of slTrash)slClear(name);
for(const [id,note] of miniNotes)if(t>=note.until)miniClear(id);
smTick(t);artTick(t);
for(const req of slAccepted)if(smStageDue(req,t)||req.epoch!==initialEpoch){
if(req.epoch===initialEpoch&&req.art&&!artStep(req,t)){if(slBusy.get(req.q)===req)slRefreshScore(req.q);continue;}
if(req.epoch===initialEpoch&&req.sm&&req.sm.burstAt===undefined){
smDispatch(req,t);
if(slBusy.get(req.q)===req)slRefreshScore(req.q);
continue;
}
slAccepted.delete(req);
if(req.art)artAlertEnd(req);
if(req.epoch===initialEpoch){
if(req.sm)smDispatch(req,t);
}
if(slBusy.get(req.q)===req){slBusy.delete(req.q);slRefreshScore(req.q);}
}
for(const req of slAccepted)if(req.art&&req.epoch===initialEpoch)artProbe(req,t);
artAlertTick(t);
const scan=slCheck!==Math.floor(t);
if(scan){
slCheck=Math.floor(t);
for(const [id,p] of squadOwners)try{
if(slOps.has(id)||squadDeparted.has(id)||mixSeen.get(id)?.ai!==false)continue;
const a=slPermitted(p,id);
if(!a)continue;
slOps.set(id,{id,p,q:a.q,side:a.side,life:a.life,epoch:initialEpoch,menu:"",until:0,aim:false,fire:false,pick:-1,ready:0,dot:"",flash:-1});
}catch{}
}
let granted=false;
for(const [id,o] of slOps)try{
const ray=slRays.get(id);
if(ray&&t>=ray.expires){slAbandon(ray,"timeout");slNotice(o.p,"sr_expired");}
if(!scan&&!o.menu&&o.pick<0&&!ray&&slKits.has(id))continue;
if(!slAuth(o,o.p,false)){slEndOp(id,"role");continue;}
const kit=slKits.get(id);
if(!granted&&invReady(o,t)&&(!kit||kit.life!==o.life||scan&&!kit.confirmed&&(kit.tries??0)<4)){granted=true;slGrant(o);}
else if(scan&&kit?.confirmed&&kit.life===o.life&&!kit.dead)invPoll(o,kit,t);
if(!o.menu&&o.pick<0&&!ray)continue;
if(!slHolding(o.p)){
if(ray)slAbandon(ray,"switched");
slCancel(o);o.aim=false;o.fire=false;continue;
}
if(o.menu&&t>=o.until){slCancel(o);slLog("menu_timeout",{q:o.q});}
if(o.menu)slRefreshMenu(o);
slDot(o,t);
}catch{slEndOp(id,"sync_error");}
for(const req of slBusy.values()){
const seconds=req.art?.index?req.art.index:Math.ceil(req.due-t);
if(seconds!==req.seconds){req.seconds=seconds;slRefreshScore(req.q);}
}
}catch{slLog("tick_error",{});}
}
function slAimStart(p:mod.Player){
let o:SLState|undefined;
try{
o=slInput(p);if(!o||o.aim)return;
o.aim=true;
if(o.menu){slCancel(o);slLog("cancel",{q:o.q});return;}
if(slBlocked(o.id,slNow())){slNotice(p,"sr_expired");return;}
if(slUnlock.has(o.id)||slBusy.has(o.q)||slReserved.has(o.q))return;
slCancel(o);slMenu(o);
}catch{if(o)slCancel(o);}
}
function slStop(p:mod.Player,aim:boolean){
try{
const o=slOps.get(mod.GetObjId(p));if(!o||!slSame(p,o.p))return;
if(aim)o.aim=false;else o.fire=false;
}catch{}
}
function slButton(p:mod.Player,b:mod.UIWidget,e:mod.UIButtonEvent){
let o:SLState|undefined;
try{
if(!mod.Equals(e,mod.UIButtonEvent.ButtonUp))return;
o=slInput(p);if(!o?.menu)return;
const name=mod.GetUIWidgetName(b);
let choice=-1;
for(let i=0;i<=slCancelId;i++)if(name===o.menu+"_"+i)choice=i;
if(choice<0)return;
const t=slNow();
if(choice<slCancelId&&Number.isFinite(t)&&t<o.until&&!slCanPay(o.q,choice)){
slLog("short",{q:o.q,c:choice,stage:"select",balance:slBalance(o.q),cost:slPrices[choice]});
slRefreshMenu(o);return;
}
slCancel(o);
if(choice===slCancelId||!Number.isFinite(t)||t>=o.until||slUnlock.has(o.id)||slReserved.has(o.q)||slBusy.has(o.q)){
slLog("cancel",{q:o.q});return;
}
o.quote=squadAccounts.get(o.q);o.pick=choice;o.ready=t+.5;
slLog("select",{q:o.q,c:choice,cost:slPrices[choice],balance:slBalance(o.q)});
slNotice(p,"sr_selected");
}catch{if(o)slCancel(o);}
}
function slFireStart(p:mod.Player){
let o:SLState|undefined;
try{
o=slInput(p);if(!o||o.fire)return;
o.fire=true;
if(o.menu||o.pick<0)return;
const t=slNow();
if(!Number.isFinite(t)||t<o.ready||!o.dot||slUnlock.has(o.id)||slBlocked(o.id,t)||slReserved.has(o.q)||slBusy.has(o.q))return;
slStartRay(o,t);
}catch{if(o)slCancel(o);}
}
type SLInv={i:number;start:number;last:number;beat:number;n:number;g:number;a:string;since:number;h:number;safe:boolean;lost:number;grant:number};
const invBirth=new Map<number,{p:mod.Player;t:number}>();
let invSerial=0,invNext=0,invUntil=0,invFocus:SLState|undefined,invRows=0,invEdges=0,invEvents=0;
function invReset(){
invBirth.clear();invSerial=invNext=invUntil=invRows=invEdges=invEvents=0;invFocus=undefined;
}
function invReady(o:SLState,t:number){
const b=invBirth.get(o.id);
return !b||!slSame(o.p,b.p)||t>=b.t+1;
}
function invSlots(p:mod.Player){
const k=mod.InventorySlots,a:string[]=[];
function test(s:mod.InventorySlots,label:string){
const active=mod.IsInventorySlotActive(p,s);
if(active===true)a.push(label);else if(active!==false)a.push("?");
}
test(k.GadgetTwo,"G2");test(k.PrimaryWeapon,"P");test(k.SecondaryWeapon,"S");
if(!a.length){
test(k.GadgetOne,"G1");test(k.ClassGadget,"C");test(k.MeleeWeapon,"M");
test(k.Throwable,"T");test(k.MiscGadget,"X");test(k.Callins,"L");
}
return a.join("+")||"-";
}
function invSample(o:SLState,t:number,e="",input=false){
try{
let v=o.inv;
if(!v){
if(e!=="start")return;
o.inv=v={i:++invSerial,start:t,last:t,beat:t,n:0,g:0,a:"",since:t,h:-1,safe:true,lost:-1,grant:-1};
if(!invUntil)invUntil=t+90;
if(!invFocus&&t<invUntil){invFocus=o;invNext=t+.1;}
}
if(input)v.safe=false;
if(e==="grant"||e==="retry"){v.g++;v.grant=t;}
let a="?",h=-1;
try{a=invSlots(o.p);}catch{}
try{const b=mod.HasEquipment(o.p,mod.Gadgets.Misc_PortalGadget);h=b===true?1:b===false?0:-1;}catch{}
const was=v.a,ms=Math.round((t-v.since)*1000),changed=a!==was||h!==v.h;
if(a!=="P"||h<0||t-v.last>1.5)v.safe=false;
if(a!==was)v.since=t;
v.a=a;v.h=h;v.last=t;v.n++;
if(h!==0)v.lost=-1;
}catch{}
}
function invInput(p:mod.Player,e:string){
try{const o=slOps.get(mod.GetObjId(p));if(o&&slSame(o.p,p))invSample(o,slNow(),e,true);}catch{}
}
function invFast(t:number){
const o=invFocus;
if(t>invUntil){invFocus=undefined;return;}
if(!o||t<invNext||!Number.isFinite(t))return;
invNext=t+.1;
if(slOps.get(o.id)!==o||!o.inv||o.inv.n>1050){invFocus=undefined;return;}
invSample(o,t);
}
function invPoll(o:SLState,kit:SLKit,t:number){
try{
if(!o.inv)invSample(o,t,"start");else invSample(o,t);
const v=o.inv;
if(!v||!kit.attempted||!kit.confirmed||kit.dead||kit.life!==o.life||!v.safe||v.g!==1||v.h!==0||
t-v.grant>3.25||t-v.grant<.5||o.menu||o.pick>=0||o.aim||o.fire||slRays.has(o.id)||slUnlock.has(o.id))return;
if(v.lost<0){v.lost=t;return;}
if(t-v.lost<.75||!slAuth(o,o.p,false)||invSlots(o.p)!=="P"||mod.HasEquipment(o.p,mod.Gadgets.Misc_PortalGadget)!==false)return;
v.safe=false;
try{mod.AddEquipment(o.p,mod.Gadgets.Misc_PortalGadget,mod.InventorySlots.GadgetTwo);}
finally{invSample(o,t,"retry");}
}catch{}
}
type SMPlan={burstAt?:number;burstCount?:number;spots:number[][]};
const SMOKE_FX = {
scale: 3,
speed: 0.2,
offsetM: 7.5,
radiusM: 15,
cleanupSec: 60
} as const;
const smOffsets=[[1,0],[-1,0],[0,1],[0,-1]].map(([x,z])=>[x*SMOKE_FX.offsetM,z*SMOKE_FX.offsetM]);
function smBegin(center:number[]){
const [x,y,z]=center;
const spots=[center,...smOffsets.map(([dx,dz])=>[x+dx,y,z+dz])];
return {spots};
}
type SMHandle={at:number[];index:number;failure?:string;raw:mod.Object|undefined;fx?:mod.VFX;id?:number;enabled:boolean;skip?:boolean};
type SMGroup={variant:SMVariant|"artillery";choice:number;serial:number;items:SMHandle[];until:number;attempts:number};
const smGroups=new Set<SMGroup>();
function smClean(group:SMGroup,t:number,reason:string){
const remaining:SMHandle[]=[],ids=group.items.map(h=>h.id??null);let stopErrors=0;
for(const h of group.items){
if(h.skip)continue;
if(h.enabled&&h.fx!=null)try{mod.EnableVFX(h.fx,false);h.enabled=false;}catch{stopErrors++;}
if(h.raw==null){remaining.push(h);continue;}
try{mod.UnspawnObject(h.raw);}catch{remaining.push(h);}
}
group.items=remaining;group.attempts++;
if(!remaining.length||group.attempts>=3||reason==="round_end")smGroups.delete(group);
else group.until=t+1;
}
function smTick(t:number){
for(const group of smGroups)if(t>=group.until)smClean(group,t,"limit");
}
function smReset(){
for(const group of smGroups)smClean(group,0,"round_end");
}
function slRefund(req:SLRequest){
if(req.refunded||req.cost<=0)return 0;
const account=req.wallet,q=req.q;
if(squadAccounts.get(q)!==account){
return 0;
}
const ledger=sqBucket(q),before=account.points;
account.points+=req.cost;ledger.refund+=req.cost;req.refunded=true;
slLog("refund",{q,n:req.serial,c:req.choice,cost:req.cost,before,after:account.points,stage:req.art?"artillery":"smoke"});
return req.cost;
}
function smStageDue(req:SLRequest,t:number){
return t+(req.sm||req.art ? .001 : 0)>=req.due; // tolerate game clock float rounding at both stages
}
type SMVariant="airburst"|"cluster"|"upgraded";
function smPrefab(variant:SMVariant|"artillery"){
if(variant==="artillery")throw Error("separate artillery FX");
const f=mod.RuntimeSpawn_Common;
if(variant==="airburst")return f.FX_Gadget_SmokeBarrage_AirBurst_Det;
if(variant==="cluster")return f.FX_Gadget_SmokeBarrage_Cluster_Det;
return f.FX_Grenade_Smoke_Detonation_Upgraded;
}
function smDispatch(req:SLRequest,t:number){
const a=req.sm!,q=req.q,n=req.serial;
const first=a.burstAt===undefined;
const variants:SMVariant[]=first?["airburst"]:["cluster","upgraded"];
const spots=a.spots;
const groups:SMGroup[]=variants.map(variant=>({variant,choice:req.choice,serial:n,items:[],until:t+SMOKE_FX.cleanupSec,attempts:0}));
const ids=new Set<number>();
for(const g of smGroups)for(const h of g.items)if(h.id!==undefined)ids.add(h.id);
for(const g of groups)smGroups.add(g);
for(let i=0;i<spots.length;i++)for(const group of groups){
const v=spots[i],h:SMHandle={index:i,at:v,raw:undefined,enabled:false};
group.items.push(h);
let stage="spawn";
try{
const raw=mod.SpawnObject(smPrefab(group.variant),slVec(v[0],v[1],v[2]),slVec(0,0));
if(raw==null||raw===false)throw Error("missing object");
if(typeof raw!=="number")h.raw=raw;
stage="id";
const id=typeof raw==="number"?raw:mod.GetObjId(raw);
if(!Number.isInteger(id)||id<0)throw Error("invalid id");
h.id=id;
if(ids.has(id)){stage="duplicate";h.skip=true;throw Error("reused id");}
ids.add(id);
stage="lookup";
const fx=mod.GetVFX(id);
if(fx==null||mod.GetObjId(fx)!==id)throw Error("invalid VFX");
h.fx=fx;if(h.raw==null)h.raw=fx;
if(mod.IsValid(fx)===false)throw Error("invalid VFX handle");
stage="scale";mod.SetVFXScale(fx,SMOKE_FX.scale);
stage="speed";mod.SetVFXSpeed(fx,SMOKE_FX.speed);
}catch{h.failure=stage;}
}
let started=0;
for(let i=0;i<spots.length;i++)for(const group of groups){
const h=group.items[i];
if(h.failure)continue;
try{h.enabled=true;mod.EnableVFX(h.fx!,true);started++;}
catch{h.failure="enable";}
}
let firedAt=t;
try{const now=slNow();if(Number.isFinite(now)&&now>firedAt)firedAt=now;}catch{}
const scheduled=req.due;
if(first){a.burstAt=firedAt;a.burstCount=started;req.due=firedAt+SM_GAP;req.seconds=1;}
const refunded=!first&&started===0&&!a.burstCount?slRefund(req):0;
for(const group of groups){
group.until=firedAt+SMOKE_FX.cleanupSec;
const {variant,items}=group;
const errors=items.filter(h=>!!h.failure);
group.items=items.filter(h=>!h.failure);
if(!group.items.length)smGroups.delete(group);
if(errors.length){
const cleanup:SMGroup={variant,choice:req.choice,serial:n,items:errors,until:t,attempts:0};
smGroups.add(cleanup);smClean(cleanup,t,"abort");
}
}
if(!first){
const total=(a.burstCount??0)+started;
slLog("complete",{q,n,c:req.choice,cost:req.cost,effect:"smoke_fx",airburst:a.burstCount,
cluster:groups.find(g=>g.variant==="cluster")!.items.length,upgraded:groups.find(g=>g.variant==="upgraded")!.items.length,
ground:total,started:total,full:total===15,burstAt:a.burstAt,clusterAt:firedAt,upgradedAt:firedAt,gap:smRound(firedAt-a.burstAt!),visible:"unknown"});
}
}
const openingHudName="TOKAI_OpeningDeploy_";
type OpeningHud={epoch:number;start:number;step:number;shown:number[];next:number;errors:number[]};
let openingHud:OpeningHud|undefined,openingHudCleanup=0;
function openingHudRemove(){
if(openingHudCleanup<=0)return;
--openingHudCleanup;
let pending=0;
for(const side of [1,2])try{
const name=openingHudName+side;
if(mod.HasUIWidgetWithName(name)){
const w=mod.FindUIWidgetWithName(name);
try{mod.SetUIWidgetVisible(w,false);}catch{}
mod.DeleteUIWidget(w);
}
if(mod.HasUIWidgetWithName(name))pending|=side;
}catch{pending|=side;}
if(!pending)openingHudCleanup=0;
}
function openingHudEnd(epoch?:number){
if(epoch!==undefined&&openingHud?.epoch!==epoch)return;
if(openingHud){
openingHud=undefined;openingHudCleanup=8;
}
openingHudRemove();
}
function openingHudBegin(epoch:number){
if(epoch!==initialEpoch||!initialStarted||preOpen)return;
openingHudCleanup=0;
openingHud={epoch,start:teamTime(),step:0,shown:[-1,-1],next:-1,errors:[0,0]};
openingHudTick();
}
function openingHudStep(epoch:number,step:number){
if(!openingHud||openingHud.epoch!==epoch)return;
openingHud.step=step;openingHud.next=-1;
openingHudTick();
}
function openingHudTick(){
const a=openingHud;
if(!a){if(openingHudCleanup)openingHudRemove();return;}
if(a.epoch!==initialEpoch||preOpen||!initialStarted){openingHudEnd(a.epoch);return;}
const now=teamTime();
if(a.next>=0&&(!Number.isFinite(now)||now<a.next))return;
a.next=Number.isFinite(now)?now+.25:0;
const elapsed=a.step===0&&now-a.start>=1?1:a.step;
const seconds=collectingRoster?Math.max(0,OPEN_ROSTER_SECONDS-elapsed):0;
for(const side of [1,2]){
const i=side-1,name=openingHudName+side;
try{
const v=pointGaugeViews.get(side);
const root=v?v.root:mod.GetUIRoot(),receiver=v?v.receiver:mod.GetTeam(side);
const label=()=>seconds?mod.Message(mod.stringkeys.deploy_countdown,seconds):mod.Message(mod.stringkeys.deploy_balancing);
const exists=mod.HasUIWidgetWithName(name);
if(!exists)addText(name,mod.CreateVector(0,190,0),mod.CreateVector(382,40,0),root,label(),21,
mod.CreateVector(1,1,1),mod.CreateVector(.02,.05,.08),.82,mod.UIBgFill.Solid,receiver);
const w=mod.FindUIWidgetWithName(name,root);
if(exists&&a.shown[i]!==seconds)mod.SetUITextLabel(w,label());
a.shown[i]=seconds;
if(mod.GetUIWidgetVisible(w)===false)mod.SetUIWidgetVisible(w,true);
}catch{a.shown[i]=-1;++a.errors[i];}
}
}
const miniNotes=new Map<number,{name:string;until:number}>();
function miniClear(id:number){
const n=miniNotes.get(id);
if(n){slClear(n.name);miniNotes.delete(id);}
}
function miniNote(p:mod.Player,k:string,seconds=3,arg?:number){
try{
const id=mod.GetObjId(p),name="TOKAI_Mini_"+id,now=slNow();
if(!Number.isFinite(now)||!mod.IsPlayerValid(p))return;
miniClear(id);
const label=arg===undefined?mod.Message(mod.stringkeys[k]):mod.Message(mod.stringkeys[k],arg);
miniNotes.set(id,{name,until:now+seconds});
mod.AddUIText(name,slVec(340,328),slVec(554,26),mod.UIAnchor.BottomLeft,label,p);
const w=mod.FindUIWidgetWithName(name);
mod.SetUITextSize(w,15);mod.SetUITextAnchor(w,mod.UIAnchor.Center);
mod.SetUIWidgetDepth(w,mod.UIDepth.AboveGameUI);
mod.SetUIWidgetBgFill(w,mod.UIBgFill.Solid);mod.SetUIWidgetBgColor(w,slVec(.02,.05,.08));mod.SetUIWidgetBgAlpha(w,.7);
mod.SetUITextAlpha(w,1);mod.SetUITextColor(w,slVec(1,1,1));
}catch{}
}
function smRound(x:number){return Math.round(x*100)/100;}
const ART={delay:12,spacing:1,ring:7.5,range:5,timeout:1.5,ttl:12,rayBudget:12} as const;
type ArtSpot={axis:number[];at?:number[];status:string};
type ArtPlan={accepted:number;spots:ArtSpot[];index:number;fx:number;lastProbe:number;pending:number;calls:number};
type ArtRay={req:SLRequest;p:mod.Player;id:number;end:number;reply:(state:string,point?:mod.Vector)=>void};
const artRays=new Map<number,ArtRay>(),artCooling=new Map<number,number>(),artStale=new Set<number>();
let artBudget=0;
function artBegin(xyz:number[],t:number):ArtPlan{
const spots:ArtSpot[]=[{axis:xyz,status:"new"}];
for(let k=0;k<7;k++){
const a=2*Math.PI*k/7;
spots.push({axis:[xyz[0]+ART.ring*Math.cos(a),xyz[1],xyz[2]+ART.ring*Math.sin(a)],status:"new"});
}
return {accepted:t,spots,index:0,fx:0,lastProbe:t,pending:0,calls:0};
}
function artRayEnd(r:ArtRay,state:string,point?:mod.Vector){
if(artRays.get(r.id)!==r)return;
artRays.delete(r.id);
const late=state==="timeout"||state==="left";
if(late)artStale.add(r.id);
artCooling.set(r.id,late?r.end+5.5:slNow()+.20);
if(r.req.epoch!==initialEpoch||!squadLive)return;
try{r.reply(state,point);}catch{slLog("art_ray_error",{n:r.req.serial,id:r.id});}
}
function artReply(p:mod.Player,point?:mod.Vector){
if(!artRays.size)return false;
try{
const r=artRays.get(mod.GetObjId(p));
if(!r||!slSame(r.p,p))return false;
const t=slNow();
artRayEnd(r,!Number.isFinite(t)||t>=r.end?"timeout":point?"hit":"miss",point);
return true;
}catch{return false;}
}
function artRay(req:SLRequest,t:number,from:number[],to:number[],reply:ArtRay["reply"]){
if(artBudget<=0)return false;
const vertical=from[1]-to[1]>2000;
let pick:mod.Player|undefined,rank=3;
for(const [id,p] of squadOwners)try{
if(artRays.has(id)||(artStale.has(id)&&!vertical)||artCooling.has(id)||squadDeparted.has(id)||slRays.has(id)||slDraining.has(id)||!mod.IsPlayerValid(p))continue;
const o=slOps.get(id);
if(o&&(o.menu||o.pick>=0||o.aim||o.fire||slBusy.get(o.q)!==req||!vertical||t+7>req.due+(7-req.art!.index)*ART.spacing))continue;
const m=mixSeen.get(id);
if(!m||!slSame(m.p,p))continue;
const priority=m.ai?0:o?2:1;
if(priority<rank){pick=p;rank=priority;if(!rank)break;}
}catch{}
if(!pick)return false;
const id=mod.GetObjId(pick),r:ArtRay={req,p:pick,id,end:t+ART.timeout,reply};
artRays.set(id,r);artBudget--;
try{
const filter=mod.CreateRaycastFilter();
mod.SetAllRaycastFilters(filter,false);
mod.SetRaycastFilter(filter,mod.RaycastFilters.Terrain,true);
mod.SetRaycastFilter(filter,mod.RaycastFilters.StaticModel,true);
mod.SetRaycastFilter(filter,mod.RaycastFilters.Collision,true);
if(!vertical)mod.SetRaycastFilter(filter,mod.RaycastFilters.Vehicle,true);
mod.RayCast(pick,slVec(from[0],from[1],from[2]),slVec(to[0],to[1],to[2]),filter);
}catch{artRayEnd(r,"error");}
return true;
}
function artTick(t:number){
artBudget=ART.rayBudget;
for(const [id,end] of artCooling)if(t>=end)artCooling.delete(id);
for(const r of artRays.values())if(t>=r.end)artRayEnd(r,"timeout");
}
function artProbe(req:SLRequest,t:number){
const a=req.art!;
if(t-a.lastProbe<.20||a.index>=a.spots.length)return;
for(let i=0;i<4&&artBudget>0;i++){
const spot=a.spots.find((s,k)=>s.status==="new"&&k>=a.index&&t+.001<req.due+(k-a.index)*ART.spacing);
if(!spot)return;
const [x,y,z]=spot.axis;
spot.status="waiting";
if(artRay(req,t,[x,y+2000,z],[x,y-500,z],(state,point)=>{
if(spot.status!=="waiting")return;
spot.status=state;
if(state!=="hit"||!point)return;
const v=slXYZ(point);
if(!v.every(Number.isFinite)||Math.abs(v[0]-x)>.1||Math.abs(v[2]-z)>.1||v[1]>y+2000||v[1]<y-500){spot.status="off_axis";return;}
spot.at=v;
}))a.lastProbe=t;
else {spot.status="new";return;}
}
}
const ART_VISUAL={lift:.25,scale:2,speed:.65} as const;
function artFx(req:SLRequest,at:number[],t:number){
const visual=[at[0],at[1]+ART_VISUAL.lift,at[2]];
const h:SMHandle={index:req.art!.index,at,raw:undefined,enabled:false};
const group:SMGroup={variant:"artillery",choice:0,serial:req.serial,items:[h],until:t+ART.ttl,attempts:0};
let step="spawn";
try{
const raw=mod.SpawnObject(mod.RuntimeSpawn_Common.FX_ArtilleryStrike_Explosion_GS,slVec(visual[0],visual[1],visual[2]),slVec(0,0));
if(raw==null||raw===false)throw Error(step);
if(typeof raw!=="number")h.raw=raw;
step="id";
const id=typeof raw==="number"?raw:mod.GetObjId(raw);
if(!Number.isInteger(id)||id<0)throw Error(step);
h.id=id;
for(const g of smGroups)if(g.items.some(i=>i.id===id)){h.skip=true;step="duplicate";throw Error(step);}
step="lookup";
const fx=mod.GetVFX(id);
if(fx==null||mod.GetObjId(fx)!==id||mod.IsValid(fx)===false)throw Error(step);
h.fx=fx;if(h.raw==null)h.raw=fx;
let scale=false,speed=false;
try{mod.SetVFXScale(fx,ART_VISUAL.scale);scale=true;}catch{}
try{mod.SetVFXSpeed(fx,ART_VISUAL.speed);speed=true;}catch{}
step="enable";h.enabled=true;mod.EnableVFX(fx,true);
smGroups.add(group);req.art!.fx++;
return {id,ok:true};
}catch{
if(h.raw!=null&&!h.skip){smGroups.add(group);smClean(group,t,"abort");}
return {id:h.id,ok:false,error:step};
}
}
function artDistance(a:number[],b:number[]){
return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
}
function artStep(req:SLRequest,t:number){
const a=req.art!;
if(a.index<a.spots.length){
const spot=a.spots[a.index],at=spot.at;
const fx=at?artFx(req,at,t):undefined;
if(at&&fx?.ok)try{mod.ApplyAreaImpulseAndDamage(slVec(at[0],at[1],at[2]),AREA15.radius,AREA15.impulse,AREA15.damage);a.calls++;}catch{}
if(!at)spot.status="skipped";
a.index++;
if(a.index<a.spots.length){req.due=Math.max(t,slNow())+ART.spacing;return false;}
}
if(!a.calls)slRefund(req);
slLog("complete",{q:req.q,n:req.serial,c:req.choice,cost:req.cost,effect:"artillery",shells:a.index,
fx:a.fx,damageCalls:a.calls,pending:a.pending,refunded:req.refunded===true});
return true;
}
const AREA15={radius:5,impulse:1,damage:100} as const;
const WARN17={lead:1,volume:.75,audible:85};
type ArtAlert={icon?:mod.WorldIcon;sound?:mod.SFX;last:number;played:number};
const artWarnings=new Map<SLRequest,ArtAlert>();
const artBadges=new Map<number,{name:string;p:mod.Player;side:number}>();
const artTrash=new Map<mod.Object,number>();
let artSerial=0;
function artDispose(obj:mod.Object){
 try{mod.UnspawnObject(obj);artTrash.delete(obj);}
 catch{const k=(artTrash.get(obj)??0)+1;if(k>=3){artTrash.delete(obj);slLog("art_dispose_error",{});}else artTrash.set(obj,k);}
}
function artHide(id:number){
 const b=artBadges.get(id);if(b){slClear(b.name);artBadges.delete(id);}
}
function artWarnPlayers(){
 const keep=new Set<number>();
 if(artWarnings.size)for(const [id,p] of squadOwners)try{
  if(squadDeparted.has(id)||sqWho(p,id)!==0||!mod.IsPlayerValid(p))continue;
  const side=initialTeam(p),b=mod.SoldierStateBool;
  if((side!==1&&side!==2)||mod.GetSoldierState(p,b.IsAlive)!==true||mod.GetSoldierState(p,b.IsManDown)!==false)continue;
  const [x,,z]=slXYZ(mod.GetSoldierState(p,mod.SoldierStateVector.GetPosition));
  if(!Number.isFinite(x)||!Number.isFinite(z))continue;
  let req:SLRequest|undefined;
  for(const r of artWarnings.keys())if(r.side===side&&r.epoch===initialEpoch&&
   Math.hypot(r.point[0]-x,r.point[2]-z)<=ART.ring+AREA15.radius){req=r;break;}
  if(!req)continue;
  const old=artBadges.get(id);
  if(old&&old.side===side&&slSame(old.p,p)&&mod.HasUIWidgetWithName(old.name)){keep.add(id);continue;}
  artHide(id);
  const name="TOKAI_ArtWarn_"+id+"_"+(++artSerial);
  artBadges.set(id,{name,p,side});
  mod.AddUIText(name,slVec(0,242),slVec(560,54),mod.UIAnchor.TopCenter,mod.GetUIRoot(),true,0,
   slVec(.53,.025,.015),.97,mod.UIBgFill.Solid,mod.Message(mod.stringkeys.sr_evacuate),32,
   slVec(1,1,1),1,mod.UIAnchor.Center,mod.UIDepth.AboveGameUI,p);
  const widget=mod.FindUIWidgetWithName(name);
  mod.SetUIWidgetVisible(widget,true);
  keep.add(id);slLog("art_warn",{id,side,n:req.serial});
 }catch{}
 for(const id of artBadges.keys())if(!keep.has(id))artHide(id);
}
function artAlertStart(req:SLRequest){
 if((req.side!==1&&req.side!==2)||!req.art)return;
 const a:ArtAlert={last:-1,played:0},[x,y,z]=req.point;
 artWarnings.set(req,a);
 let marker=false;
 try{
  const raw=mod.SpawnObject(mod.RuntimeSpawn_Common.WorldIcon,slVec(x,y+1.5,z),slVec(0,0));
  if(raw==null||raw===false||raw===-1)throw Error();
  const icon:mod.WorldIcon=typeof raw==="number"?mod.GetWorldIcon(raw):raw;
  a.icon=icon;
  mod.EnableWorldIconImage(icon,false);mod.EnableWorldIconText(icon,false);
  const team=mod.GetTeam(req.side);
  if(team==null||!mod.Equals(team,mod.GetTeam(req.side)))throw Error();
  mod.SetWorldIconOwner(icon,team);
  mod.SetWorldIconImage(icon,mod.WorldIconImages.DangerPing);
  mod.SetWorldIconColor(icon,slVec(1,.26,.04));
  mod.SetWorldIconText(icon,mod.Message(mod.stringkeys.sr_art_marker));
  mod.EnableWorldIconImage(icon,true);mod.EnableWorldIconText(icon,true);marker=true;
 }catch{if(a.icon!=null){artDispose(a.icon);a.icon=undefined;}}
 try{
  const raw=mod.SpawnObject(mod.RuntimeSpawn_Common.SFX_Projectiles_FlyBys_Shells_Artillery_Incoming_OneShot3D,slVec(x,y,z),slVec(0,0));
  if(raw!=null&&raw!==false&&raw!==-1)a.sound=typeof raw==="number"?mod.GetSFX(raw):raw;
 }catch{}
 slLog("art_alert",{n:req.serial,side:req.side,marker,sound:a.sound!=null,radius:ART.ring+AREA15.radius});
 artWarnPlayers();
}
function artAlertEnd(req:SLRequest){
 const a=artWarnings.get(req);if(!a)return;
 artWarnings.delete(req);
 if(a.icon!=null){
  try{mod.EnableWorldIconText(a.icon,false);}catch{}
  try{mod.EnableWorldIconImage(a.icon,false);}catch{}
  artDispose(a.icon);
 }
 if(a.sound!=null){try{mod.StopSound(a.sound);}catch{}artDispose(a.sound);}
 slLog("art_alert_end",{n:req.serial,played:a.played});
}
function artAlertTick(t:number){
 for(const obj of artTrash.keys())artDispose(obj);
 for(const [r,a] of artWarnings)try{
  const plan=r.art;
  if(r.epoch!==initialEpoch||!slAccepted.has(r)||!plan){artAlertEnd(r);continue;}
  if(a.sound==null||a.last===plan.index||t+.001<r.due-WARN17.lead||t+.001>=r.due)continue;
  a.last=plan.index;
  const spot=plan.spots[plan.index],[x,y,z]=spot.at??spot.axis;
  mod.PlaySound(a.sound,WARN17.volume,slVec(x,y,z),WARN17.audible);a.played++;
 }catch{slLog("art_sound_error",{n:r.serial,shell:a.last+1});}
 artWarnPlayers();
}
function artAlertReset(){
 for(const r of artWarnings.keys())artAlertEnd(r);
 for(const id of artBadges.keys())artHide(id);
 for(let i=0;i<2;i++)for(const obj of artTrash.keys())artDispose(obj);
}
