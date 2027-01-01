
'use strict';
// Independent findings replay, on the generated BF6 game script with SDK mock.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
process.env.TYPESCRIPT_PATH='node:module';
const {setup,flush,hash}=require('./sdk.cjs');
const source=fs.readFileSync('script.ts','utf8');
const names=[...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''))+'\nObject.assign(exports,{'+names.join(',')+'});');
const layouts=JSON.parse(fs.readFileSync('tests/official-nine-layouts.json','utf8'));
const metro=layouts.find(x=>x.name==='Metro'),cap=layouts.find(x=>x.name==='Capstone');
const baseOnly=process.argv[2]==='baseline';
let total=0,failed=0;
async function check(name,baseline,fn){
 if(baseOnly&&!baseline)return;
 total++;
 try{console.log(JSON.stringify({name,pass:true,detail:await fn()}))}
 catch(e){failed++;console.log(JSON.stringify({name,pass:false,error:String(e),stack:e.stack}))}
}
const flags=layout=>layout.anchors.map(([id,...pos],i)=>({id,pos,owner:i===layout.anchors.length-1?2:1}));
async function make(config=()=>{}){
 const x=setup(code),{m,sdk,run,c}=x;x.e=c.exports;
 Object.assign(sdk,{GetCapturePoint:id=>m.flags.find(p=>p.id===id),IsValid:v=>v!=null,
   XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2]});
 m.flags.forEach(f=>f.owner=0);config(x);run('OngoingGlobal_Initialise_Action()');await x.start();await flush();
 assert.equal(run('opening.phase'),'live');return x;
}
async function finalCross(mode){
 const x=await make(),{m,sdk,run,e,c}=x;
 m.t=1024.8;m.time=1675.2;
 let frame=0,queue=[],ends=[],events=[],pause=[];
 sdk.Wait=t=>new Promise(cb=>queue.push([frame+Math.max(1,Math.ceil(t*20)),cb]));
 sdk.EndGameMode=w=>ends.push({w,frame,scores:[m.s1,m.s2]});
 sdk.PauseGameModeTime=v=>pause.push(v);
 c.console.log=line=>{if(String(line).startsWith('[P3FINAL] '))events.push(JSON.parse(line.slice(10)))};
 run('tickets.setScore(team(1),358);tickets.setScore(team(2),1000)');
 const k1=run('mod.ObjectVariable(team(1),TeamScoreTeamVar)'),k2=run('mod.ObjectVariable(team(2),TeamScoreTeamVar)');
 const old=sdk.SetGameModeScore,write=sdk.SetVariable;
 // The same unavailable T2 score mirror must also ignore the zero-basis
 // write. Otherwise alignment alone makes the losing score correct, and
 // the cross-write fault is never reached.
 const basis=[], initial=sdk.SetGameModeInitialScore;
 let permit=false, crossWrites=0, reverseWrites=0;
 sdk.SetGameModeTargetScore=n=>basis.push(['target',n]);
 sdk.SetGameModeInitialScore=(side,n)=>{
   basis.push(['initial',side,n]);
   if(side===2&&n===0&&!permit)return;
   return initial(side,n);
 };
 sdk.SetGameModeScore=(side,n)=>{
    if(side===2&&n===0){
      if(!permit)throw Error('T2 initial write rejected');
      old(side,n);crossWrites++;
      if(mode==='raw')write(k1,0);else m.s1=0;
      return;
    }
    old(side,n);
    if(mode==='persistent'&&side===1&&n===358&&permit){m.s2=1000;reverseWrites++;}
 };
 if(mode==='raw'){
   // The T2 raw mirror is initially unavailable; later SDK write clobbers T1 raw.
   sdk.SetVariable=(key,n)=>{if(key===k2&&n===0&&!permit)throw Error('T2 raw initial write rejected');return write(key,n)};
 }
 run('tickets.setScore(team(2),0)');
 assert.equal(run('tickets.scoreForSide(2)'),0);
 void run('OngoingGlobal_End_Game_Action()');await flush();
 assert.deepEqual(basis,[['target',358],['initial',1,0],['initial',2,0]]);
 assert.equal(m.s2,1000,'T2 SDK mirror must remain stale until recovery');
 for(frame=1;frame<=160;frame++){
   if(frame===20)permit=true;
   for(const [due,cb] of queue.splice(0)){if(due<=frame)cb();else queue.push([due,cb]);}
   e.OngoingGlobal();await flush();
 }
 assert(crossWrites>0,'T2 must clobber T1 before the final readback');
 if(mode==='persistent'){
   assert(reverseWrites>0,'T1 must also clobber T2 in the permanent fault');
   assert.equal(run('endingStage'),'unverified',JSON.stringify({ends,events}));
   assert.equal(ends.length,0,JSON.stringify(ends));assert.equal(pause.at(-1),false);
   assert.equal(events.at(-1).status,'unverified_no_dispatch');assert.equal(events.at(-1).attempts,20);
 }else{
   assert.equal(ends.length,1,JSON.stringify({ends,events}));assert.equal(ends[0].w,1);
   assert.deepEqual(ends[0].scores,[358,0],JSON.stringify({ends,events}));
   assert.equal(sdk.GetVariable(k1),358);assert.equal(sdk.GetVariable(k2),0);
   assert.deepEqual(events.at(-1).sdk,[358,0]);assert.deepEqual(events.at(-1).internal,[358,0]);
   assert(events.at(-1).attempts>=2);
 }
 return {mode,ends,final:events.at(-1),sdk:[m.s1,m.s2],raw:[sdk.GetVariable(k1),sdk.GetVariable(k2)]};
}
async function layoutCross(mode){
 let family=mode==='wrongEnum'?'Capstone':mode==='oldFull'?undefined:'Aftermath';
 let selected=mode==='oldFull'?cap:metro;
 const x=await make(({m,sdk})=>{m.flags=flags(selected);sdk.IsCurrentMap=k=>family===k;sdk.GetObjectPosition=p=>p.pos;});
 const {m,sdk,run,c}=x;
 let readPosition=true,setOwner=0;
 sdk.GetObjectPosition=p=>{if(!readPosition)throw Error('temporary unavailable position');return p.pos};
 sdk.SetCapturePointOwner=()=>{setOwner++};
 m.t=0;m.time=2700;run('pressure.prepare();pressure.start()');
 const at=t=>({t,s:[m.s1,m.s2],count:run('pressure.verifiedCount'),missing:run('pressure.missingBound'),pending:run('pressure.layoutPending'),
   name:run('pressure.layoutName'),holds:Array.from(run('pressure.records.values()'),r=>r.heldSeconds)});
 let snapshots=[],switchAt;
 for(let n=0;n<=2400;n++){
   m.t=n/4;m.time=2700-m.t;
   if(m.t===30){
     if(mode==='wrongEnum'||mode==='oldFull'){family='Aftermath';selected=metro;m.flags=flags(metro);}
     if(mode==='missing'){family=undefined;readPosition=false;}
     if(mode==='transient'){family='Capstone';m.flags=flags(cap);}
     if(mode==='dirty'){family='Capstone';m.flags=flags(cap);}
   }
   if(m.t===32&&mode==='dirty'){
     for(let i=0;i<10;i++)run('pressure.refreshRoster(m.t)');
     snapshots.push({...at(m.t),label:'same-clock-many-scans'});
   }
   if(m.t===40&&(mode==='missing'||mode==='transient')){
     family='Aftermath';readPosition=true;m.flags=flags(metro);
   }
   run('pressure.tick(m.t)');
   if([0,24,30,32,40,48,56,64,600].includes(m.t))snapshots.push(at(m.t));
   if(mode==='oldFull'&&switchAt===undefined&&run('pressure.verifiedCount')===3&&!run('pressure.layoutPending')){
      switchAt=m.t;assert(Math.max(...at(m.t).holds)<=.25,'new layout must not inherit old hold');
   }
 }
 const end=at(600);
 if(mode==='wrongEnum'||mode==='oldFull'){
   assert.equal(end.count,3,JSON.stringify(snapshots));assert.equal(end.missing,0);
   assert.equal(end.pending,false);assert(end.s[1]<1500&&end.s[1]>1048,JSON.stringify(snapshots));
   assert.equal(setOwner,0,'re-reading layout cannot force objective owner');
   if(mode==='oldFull')assert(switchAt>=46&&switchAt<=64);
 }else if(mode==='missing'){
   assert.equal(end.count,3);assert.equal(end.pending,false);assert.deepEqual(end.s,[1500,1048]);
   assert(snapshots.every(r=>!r.pending&&r.count===3));
 }else if(mode==='transient'){
   assert.equal(end.count,3);assert.equal(end.pending,false);assert(end.s[1]<=1500&&end.s[1]>=1048);
   assert(snapshots.every(r=>r.count===3),'never adopt one contradictory scan');
   assert.equal(setOwner,0);
 }else if(mode==='dirty'){
   const repeated=snapshots.find(x=>x.label==='same-clock-many-scans');
   assert.equal(repeated.count,3);assert.equal(repeated.pending,true);
   assert.equal(end.count,6);assert.equal(end.pending,false);assert.equal(end.missing,0);
 }
 return {mode,end,switchAt,setOwner,snapshots};
}
(async()=>{
 console.log(JSON.stringify({scriptSha:hash(source),exports:names.length,mode:baseOnly?'baseline':'r2'}));
 await check('final/sdk cross-write clobber rechecked after all writes',true,()=>finalCross('sdk'));
 await check('final/raw cross-write clobber rechecked after all writes',false,()=>finalCross('raw'));
 await check('final/permanent mutual cross-clobber never sends wrong winner',false,()=>finalCross('persistent'));
 await check('layout/stale Capstone enum with actual Metro recovers',true,()=>layoutCross('wrongEnum'));
 await check('layout/old six-point Capstone observation replaced by verified Metro without old hold',true,()=>layoutCross('oldFull'));
 await check('layout/temporary missing observations do not change verified Metro',false,()=>layoutCross('missing'));
 await check('layout/single transient coherent false layout cannot switch',false,()=>layoutCross('transient'));
 await check('layout/same-clock dirty notifications cannot accelerate a switch',false,()=>layoutCross('dirty'));
 console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=2});
