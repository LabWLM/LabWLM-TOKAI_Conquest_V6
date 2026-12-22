const ts=require(process.env.TYPESCRIPT_PATH),vm=require("vm"),fs=require("fs"),assert=require("node:assert/strict"),crypto=require("crypto");
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
const noop=()=>{}, flush=()=>new Promise(r=>setImmediate(r));
function setup(code){
const hidden=new WeakMap(),pack=a=>{const h=Object.freeze({});hidden.set(h,a);return h},read=h=>hidden.get(h)??h;
const p={id:71,side:1,alive:true,ai:false},u={id:72,side:2,alive:true,ai:true},m={t:0,fail:"",roster:[{id:200,owner:1},{id:201,owner:0}]},vars={},calls=[],wait=[];
const bot={id:73,ai:true,alive:true,side:1},ui=new Map(),board=new Map();
m.players=[]; m.flags=[...m.roster,...[202,203,204,205].map(id=>({id,owner:0}))];
m.count={};m.total=0;m.locks=new Set();m.goal=[];m.log={};const sdk={EnableAllPlayerDeploy:b=>m.gate=b,EnablePlayerDeploy:(p,b)=>b?m.locks.delete(p.id):m.locks.add(p.id),EndGameMode:w=>m.goal.push(w),GetHQ:n=>n,GetObjectPosition:p=>p.pos??0,ClosestPlayerTo:()=>m.nearest,DistanceBetween:(a,b)=>Math.abs(a-b),SetTeam:(p,t)=>{if(m.players.filter(a=>a.side===t).length<32)p.side=t},GetAllVehicles:()=>pack([]),GetAllPlayersInVehicle:()=>pack([]),GetAllVehicleSpawners:()=>pack([]),AddUIContainer:n=>ui.set(n,null),IsSquadLeader:()=>false,GetAllPlayers:()=>pack(m.players),GetSquad:p=>p.sq??p.side,GetSquadName:s=>"q"+s,GetPlayersOnPoint:()=>pack(m.onPoint||[]),GetOwnerProgressTeam:p=>p.owner,EventDeathTypeCompare:(a,b)=>a===b,
SetScoreboardPlayerValues:(p,...a)=>board.set(p.id,a),HasUIWidgetWithName:n=>ui.has(n),AddUIText:(n,x,y,...v)=>ui.set(n,v.find(Array.isArray)??v[0]),SetUITextLabel:(n,v)=>ui.set(n,v),DeleteUIWidget:n=>ui.delete(n),Wait:t=>m.schedule?new Promise(r=>wait.push([m.t+t,r])):undefined,IsType:(v,t)=>typeof v===String(t).toLowerCase(),GlobalVariable:i=>"g"+i,ObjectVariable:(o,k)=>(o.id?"obj"+o.id:"team"+o)+":"+k,GetVariable:k=>vars[k],SetVariable:(k,v)=>vars[k]=v,GetTeam:x=>x.side??x,GetObjId:x=>x.id??x,Equals:(a,b)=>a===b,NotEqualTo:(a,b)=>a!==b,
IsCurrentMap:v=>v==='Capstone',GetAllCapturePoints:()=>pack(m.flags),GetCurrentOwnerTeam:x=>x.owner,GetMatchTimeElapsed:()=>m.t,GetMatchTimeRemaining:()=>m.time??1000,AllPlayers:()=>pack(m.players),RandomizedArray:a=>a,Floor:Math.floor,Divide:(a,b)=>a/b,GetAllVFXs:()=>pack(m.fx||[]),EnableVFX:(fx,on)=>{if(m.grow&&fx.id===2001){m.grow=false;m.fx.push({id:2002})}},CountOf:a=>read(a).length,ValueInArray:(a,i)=>read(a)[i],EmptyArray:()=>pack([]),AppendToArray:(a,b)=>pack([...read(a),b]),GetSpawner:x=>x,IsValid:()=>true,IsPlayerValid:x=>!!x&&!x.invalid,GetSoldierState:(x,k)=>k==="IsAlive"?x.alive:k==="IsAISoldier"?x.ai:false,GetGameModeScore:x=>m["s"+x]??1500,SetGameModeInitialScore:(x,n)=>m["s"+x]=n,SetGameModeScore:(x,n)=>m["s"+x]=n,
Add:(a,b)=>a+b,Subtract:(a,b)=>a-b,And:(a,b)=>a&&b,Or:(a,b)=>a||b,Not:a=>!a,GreaterThan:(a,b)=>a>b,LessThan:(a,b)=>a<b,GreaterThanEqualTo:(a,b)=>a>=b,LessThanEqualTo:(a,b)=>a<=b,CreateVector:(...a)=>a,RandomReal:()=>m.draw??70,RoundToInteger:Math.round,FindUIWidgetWithName:x=>x,Message:(...a)=>a,Modulo:(a,b)=>a%b,Concat:(a,b)=>a+b};
const mod=new Proxy(sdk,{get:(o,k)=>new Proxy((...a)=>{m.total++;m.count[k]=(m.count[k]||0)+1;if(k===m.fail||m.fault?.(k,a))throw Error(k);return (o[k]||noop)(...a)},{get:(o,key)=>key})});
const state={};const c=vm.createContext({require:()=>({IsTrueForAny:(a,p)=>read(a).some(p),FilteredArray:(a,p)=>pack(read(a).filter(p)),getPlayerCondition:noop,getGlobalCondition:i=>({update:v=>{const old=state[i];state[i]=v;return i!==0&&!!v&&!old}}),getCapturePointCondition:noop}),exports:{},console:{log:s=>{const k=String(s).startsWith("[R")?String(s).slice(0,80):String(s).split(" ")[0];m.log[k]=(m.log[k]||0)+1}},mod,p,u,delay:()=>new Promise(r=>wait.push(r)),noop});
const run=x=>vm.runInContext(x,c);
code.runInContext(c);


c.bot=bot; c.m=m;
return {p,u,bot,sdk,vars,m,c,run,calls,wait,ui,board,n:k=>calls.filter(a=>a[0]===k).length,start:()=>run("OnGameModeStarted()")};
}


module.exports={setup,flush,hash};
