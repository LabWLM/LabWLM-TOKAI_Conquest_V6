const ts=require(process.env.TYPESCRIPT_PATH),vm=require("vm"),fs=require("fs"),assert=require("node:assert/strict"),crypto=require("crypto");
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
const noop=()=>{}, flush=()=>new Promise(r=>setImmediate(r));
function setup(code){
const hidden=new WeakMap(),pack=a=>{const h=Object.freeze({});hidden.set(h,a);return h},read=h=>hidden.get(h)??h;
const p={id:71,side:1,alive:true,ai:false},u={id:72,side:2,alive:true,ai:true},m={t:0,fail:"",roster:[{id:200,owner:1},{id:201,owner:0}]},vars={},calls=[],wait=[];
const bot={id:73,ai:true,alive:true,side:1},ui=new Map(),board=new Map();
m.players=[]; m.flags=[...m.roster,...[202,203,204,205].map(id=>({id,owner:0}))];
m.count={};m.total=0;m.locks=new Set();m.goal=[];m.log={};const sdk={EnableAllPlayerDeploy:b=>m.gate=b,EnablePlayerDeploy:(p,b)=>b?m.locks.delete(p.id):m.locks.add(p.id),EndGameMode:w=>m.goal.push(w),GetHQ:n=>n,GetCapturePoint:id=>m.flags.find(r=>r.id===id),GetAreaTrigger:()=>undefined,GetObjectPosition:p=>p.pos??0,ClosestPlayerTo:()=>m.nearest,DistanceBetween:(a,b)=>Math.abs(a-b),SetTeam:(p,t)=>{if(m.players.filter(a=>a.side===t).length<32)p.side=t},GetAllVehicles:()=>pack([]),GetAllPlayersInVehicle:()=>pack([]),GetAllVehicleSpawners:()=>pack([]),AddUIContainer:n=>ui.set(n,null),IsSquadLeader:()=>false,GetAllPlayers:()=>pack(m.players),GetSquad:p=>p.sq??p.side,GetSquadName:s=>"q"+s,GetPlayersOnPoint:()=>pack(m.onPoint||[]),GetOwnerProgressTeam:p=>p.owner,EventDeathTypeCompare:(a,b)=>a===b,
SetScoreboardPlayerValues:(p,...a)=>board.set(p.id,a),HasUIWidgetWithName:n=>ui.has(n),AddUIText:(n,x,y,...v)=>ui.set(n,v.find(Array.isArray)??v[0]),SetUITextLabel:(n,v)=>ui.set(n,v),DeleteUIWidget:n=>ui.delete(n),Wait:t=>m.schedule?new Promise(r=>wait.push([m.t+t,r])):undefined,IsType:(v,t)=>typeof v===String(t).toLowerCase(),GlobalVariable:i=>"g"+i,ObjectVariable:(o,k)=>(o.id?"obj"+o.id:"team"+o)+":"+k,GetVariable:k=>vars[k],SetVariable:(k,v)=>vars[k]=v,GetTeam:x=>x.side??x,GetObjId:x=>x.id??x,Equals:(a,b)=>a===b,NotEqualTo:(a,b)=>a!==b,
IsCurrentMap:v=>v==='Capstone',GetAllCapturePoints:()=>pack(m.flags),GetCurrentOwnerTeam:x=>x.owner,GetMatchTimeElapsed:()=>m.t,GetMatchTimeRemaining:()=>m.time??1000,AllPlayers:()=>pack(m.players),RandomizedArray:a=>a,Floor:Math.floor,Divide:(a,b)=>a/b,GetAllVFXs:()=>pack(m.fx||[]),EnableVFX:(fx,on)=>{if(m.grow&&fx.id===2001){m.grow=false;m.fx.push({id:2002})}},CountOf:a=>read(a).length,ValueInArray:(a,i)=>read(a)[i],EmptyArray:()=>pack([]),AppendToArray:(a,b)=>pack([...read(a),b]),GetSpawner:x=>x,IsValid:p=>p!=null,IsPlayerValid:x=>!!x&&!x.invalid,GetSoldierState:(x,k)=>k==="IsAlive"?x.alive:k==="IsAISoldier"?x.ai:false,GetGameModeScore:x=>m["s"+x]??1500,SetGameModeInitialScore:(x,n)=>m["s"+x]=n,SetGameModeScore:(x,n)=>m["s"+x]=n,
Add:(a,b)=>a+b,Subtract:(a,b)=>a-b,And:(a,b)=>a&&b,Or:(a,b)=>a||b,Not:a=>!a,GreaterThan:(a,b)=>a>b,LessThan:(a,b)=>a<b,GreaterThanEqualTo:(a,b)=>a>=b,LessThanEqualTo:(a,b)=>a<=b,CreateVector:(...a)=>a,RandomReal:()=>m.draw??70,RoundToInteger:Math.round,FindUIWidgetWithName:x=>x,Message:(...a)=>a,Modulo:(a,b)=>a%b,Concat:(a,b)=>a+b};
const mod=new Proxy(sdk,{get:(o,k)=>new Proxy((...a)=>{m.total++;m.count[k]=(m.count[k]||0)+1;if(k===m.fail||m.fault?.(k,a))throw Error(k);return (o[k]||noop)(...a)},{get:(o,key)=>key})});
const state={};const c=vm.createContext({require:()=>({IsTrueForAny:(a,p)=>read(a).some(p),FilteredArray:(a,p)=>pack(read(a).filter(p)),getPlayerCondition:noop,getGlobalCondition:i=>({update:v=>{const old=state[i];state[i]=v;return i!==0&&!!v&&!old}}),getCapturePointCondition:noop}),exports:{},console:{log:s=>{const k=String(s).startsWith("[R")?String(s).slice(0,80):String(s).split(" ")[0];m.log[k]=(m.log[k]||0)+1}},mod,p,u,delay:()=>new Promise(r=>wait.push(r)),noop});
const run=x=>vm.runInContext(x,c);
code.runInContext(c);

run("OngoingGlobal_Initialise_Action()");
c.bot=bot; c.m=m;
return {p,u,bot,m,c,run,calls,wait,ui,board,n:k=>calls.filter(a=>a[0]===k).length,start:()=>run("OnGameModeStarted()")};
}


const hooks=require("node:async_hooks");
async function test(raw,long,rounds,rate){
 const code=new vm.Script(ts.transpileModule(raw.toString(),{compilerOptions:{target:7,module:1}}).outputText);
 const {m,c,run,ui,board,wait}=setup(code),e=c.exports;
 const idle=new Set(),vmPromise=run("Promise"),hook=hooks.createHook({init:(id,kind,parent,obj)=>{if(kind==="PROMISE"&&obj instanceof vmPromise)idle.add(id)},promiseResolve:id=>idle.delete(id)});hook.enable();
 const tree=ts.createSourceFile("script.ts",raw.toString(),99,true);
 const names=tree.statements.filter(ts.isVariableStatement).flatMap(v=>v.declarationList.declarations.filter(d=>d.initializer&&ts.isIdentifier(d.name)&&(/new (Map|Set|PlayerScores|SquadScores|ObjectivePressure|TeamTickets)|^\[/.test(d.initializer.getText()))).map(d=>d.name.text));
 const inspect=run('()=>{const a={};for(const [k,v] of Object.entries({'+names.join(",")+'})){if(v instanceof Map||v instanceof Set)a[k]=v.size;else if(Array.isArray(v))a[k]=v.length;else if(v)for(const [kk,w] of Object.entries(v)){if(w instanceof Map||w instanceof Set)a[k+"."+kk]=w.size;else if(Array.isArray(w))a[k+"."+kk]=w.length}}return a}');
 let prior=m.total,priorCount={};const result={hash:hash(raw),rate,rounds:[],snapshots:[]};
 const snapshot=(r,t)=>{let api=m.total-prior;prior=m.total;const counts={};for(const k in m.count)counts[k]=m.count[k]-(priorCount[k]??0);priorCount={...m.count};
 const fields={r,t,api,promises:idle.size,waits:wait.length,size:inspect(),ui:ui.size,lock:m.locks.size,deploy:m.gate,scores:[m.s1,m.s2],counts};
 result.snapshots.push(fields);return fields};
 const tick=async t=>{m.t=t;m.time=long-t;if(process.env.TRACE&&[0,1,2,3,59,60,75,85].includes(t))console.log(t,run("[mod.GetVariable(GameOngoingGlobalVar),mod.GetVariable(PlayerDeathsBleedGlobalVar),roundFinishing,initialStarted,playerScores.lives.size]"),m.s1,m.s2,wait.slice(0,2).map(v=>v[0]));for(const [when,f]of wait.splice(0)){if(when<=t+1e-7)f();else wait.push([when,f])}e.OngoingGlobal();await flush()};
 for(let r=1;r<=rounds;r++){
  m.t=0;m.time=long;m.fx=[{id:2001}];m.flags[0].owner=1;m.flags[1].owner=2;
  m.players=Array.from({length:64},(_,j)=>({id:j+1,side:j%2+1,sq:Math.floor(j/8)+1,alive:false,ai:j>=16}));
  m.schedule=false;await Promise.all([e.OnGameModeStarted(),e.OnGameModeStarted()]);await flush();
  // A held fresh clock stays zero until configure() unpauses it.
  for(let j=0;j<12;j++){e.OngoingGlobal();await flush()}
  assert.equal(run("opening.phase"), "live");
  assert.equal(m.count.SetGameModeInitialScore,r*2);
  for(const p of m.players)await e.OnPlayerJoinGame(p);
  await flush();m.schedule=true;
  for(const p of m.players){p.alive=true;e.OnPlayerDeployed(p)}
  await tick(0);snapshot(r,0);let deaths=[0,0];
  for(let i=1;i<=long*rate;i++){
   const t=i/rate;
   if(i%(10*rate)===rate&&t<long-2){
    const n=Math.floor(t/10),p=m.players[n%64],a=m.players[(n+1)%64];p.alive=false;e.OnPlayerEarnedKill(a,p,"normal");void e.OnPlayerDied(p,a);e.OnPlayerUndeploy(p);e.OnPlayerUndeploy(p);deaths[p.side-1]++;
    p.alive=true;e.OnPlayerDeployed(p)
   }
   if(i%(30*rate)===2*rate){const p=m.players[(Math.floor(t/30)*2)%64];e.OnPlayerEnterAreaTrigger(p,{id:1300});e.OnPlayerExitAreaTrigger(p,{id:1300})}
   await tick(t);if(i%(300*rate)===0)snapshot(r,t);
  }
  for(let i=1;i<=50;i++)await tick(long+i*.5);
  e.OnGameModeEnding();e.OnGameModeEnding();await flush();
  const after=snapshot(r,long+25),end={r,deaths,scores:after.scores,expected:deaths.map(n=>1500-n),ends:m.goal.length,deploy:m.gate,locks:m.locks.size,pending:idle.size,waits:wait.length,ui:ui.size,hud:[...ui.keys()].filter(n=>/Opening|SquadScore|Mini/.test(n)).length};
  result.rounds.push(end);console.log(end);m.schedule=false
 }
 hook.disable();result.total=m.total;result.finalUiKeys=[...ui.keys()];result.log=m.log;return result
}
module.exports={setup,hash,flush};if(require.main===module)(async()=>{const mode="request28-fix", raw=fs.readFileSync("../script.ts");
 const long=+(process.argv[3]||2700),n=+(process.argv[4]||10),rate=+(process.argv[5]||1);
 for(const [t,k,r]of (process.env.EXTENDED?[[long,n,rate]]:[[long,1,rate],[60,n,1]])){
 const v=await test(raw,t,k,r);fs.writeFileSync(mode+"-"+t+"x"+k+".json",JSON.stringify(v,null,2));console.log("summary",v.hash,t,k,v.total,v.log)
 }
})().catch(e=>{console.error(e);process.exitCode=1})










