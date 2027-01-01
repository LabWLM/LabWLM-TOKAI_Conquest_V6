'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
process.env.TYPESCRIPT_PATH='node:module';
const {setup,flush}=require('./sdk.cjs');
const source=fs.readFileSync('script.ts','utf8');
const names=[...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''))+'\nObject.assign(exports,{'+names.join(',')+'});');
const layouts=JSON.parse(fs.readFileSync('tests/official-nine-layouts.json','utf8'));
let total=0,failed=0;
async function check(name,fn){total++;try{await fn();console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+' '+(e.stack||e));}}
async function make(config=()=>{}) {
  const x=setup(code),{m,sdk,run,c}=x;
  x.e=c.exports;
  Object.assign(sdk,{GetCapturePoint:id=>m.flags.find(p=>p.id===id),IsValid:v=>v!=null,
    XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2]});
  m.flags.forEach(f=>f.owner=0);
  config(x);
  run('OngoingGlobal_Initialise_Action()');await x.start();await flush();
  assert.equal(run('opening.phase'),'live');
  return x;
}
async function endRig(){
  const x=await make(),{m,sdk,run,c,e}=x;
  m.t=1024.8;m.time=1675.2;
  let frame=0,queue=[],ends=[],pause=[],events=[];
  sdk.Wait=t=>new Promise(cb=>queue.push([frame+Math.max(1,Math.ceil(t*20)),cb]));
  sdk.EndGameMode=w=>ends.push({w,frame,scores:[m.s1,m.s2]});
  sdk.PauseGameModeTime=v=>pause.push(v);
  c.console.log=line=>{if(String(line).startsWith('[P3FINAL] '))events.push(JSON.parse(line.slice(10)))};
  const scores=(a,b)=>run('tickets.setScore(team(1),'+a+');tickets.setScore(team(2),'+b+')');
  const tick=async(n,clock)=>{for(let i=0;i<n;i++){frame++;if(clock){m.t=clock(i);m.time=2700-m.t;}for(const [due,cb] of queue.splice(0)){if(due<=frame)cb();else queue.push([due,cb]);}e.OngoingGlobal();await flush();}};
  const begin=async()=>{assert.equal(run('OngoingGlobal_End_Game_Condition()'),true);void run('OngoingGlobal_End_Game_Action()');await flush();};
  const state=()=>run('endingStage');
  return {...x,scores,tick,begin,ends,pause,events,state,frame:()=>frame};
}
// A failed score mirror must reject BOTH setters. Otherwise the new zero
// basis itself supplies the desired losing score, bypassing the fault.
function blockZeroBasis(sdk, blocked) {
  const set=sdk.SetGameModeInitialScore;
  sdk.SetGameModeInitialScore=(side,value)=>{
    if(side===2 && value===0 && blocked()) throw Error('SDK initial score unavailable');
    return set(side,value);
  };
}
async function finalFault(mode,recover) {
  const x=await endRig(),{sdk,run,m,ends,events,pause}=x;
  x.scores(358,1000);
  const rawKey=run('mod.ObjectVariable(team(2),TeamScoreTeamVar)'),set=sdk.SetVariable,get=sdk.GetVariable,engineSet=sdk.SetGameModeScore,engineGet=sdk.GetGameModeScore;
  const blocked=()=>recover===false||x.frame()<55;
  if(mode==='internalWrite')sdk.SetVariable=(k,v)=>{if(k===rawKey&&blocked())throw Error('internal write unavailable');return set(k,v)};
  if(mode==='internalRead')sdk.GetVariable=k=>{if(k===rawKey&&blocked())throw Error('internal read unavailable');return get(k)};
  if(mode==='sdkWrite')blockZeroBasis(sdk,blocked);
  if(mode==='sdkWrite')sdk.SetGameModeScore=(team,n)=>{if(team===2&&blocked())throw Error('SDK write unavailable');return engineSet(team,n)};
  if(mode==='sdkRead')sdk.GetGameModeScore=team=>{if(team===2&&blocked())throw Error('SDK read unavailable');return engineGet(team)};
  run('tickets.setScore(team(2),0)');
  assert.equal(run('tickets.scoreForSide(2)'),0);
  await x.begin();await x.tick(50);assert.equal(ends.length,0);
  await x.tick(100);
  if(recover){
    assert.equal(x.state(),'returned');
    assert.equal(ends.length,1);assert.equal(ends[0].w,1);
    assert.deepEqual(ends[0].scores,[358,0]);
    assert(ends[0].frame>=55);
    assert.equal(sdk.GetVariable(rawKey),0);
    assert.equal(events.at(-1).status,'verified_dispatch_intent');
    assert.deepEqual(events.at(-1).internal,[358,0]);
    assert.deepEqual(events.at(-1).sdk,[358,0]);
  }else{
    assert.equal(x.state(),'unverified');assert.equal(ends.length,0);
    assert.equal(pause.at(-1),false);
    assert.equal(events.at(-1).status,'unverified_no_dispatch');
    assert.equal(events.at(-1).attempts,20);
    await x.tick(200);assert.equal(ends.length,0);assert.equal(events.length,1);
  }
}
async function tieFault(recover,wrong=false) {
  const x=await endRig(),{sdk,run,ends,events,pause}=x; x.scores(0,0);
  const get=sdk.GetTeam;
  sdk.GetTeam=q=>{if(q===0&&(!recover||x.frame()<55)){if(wrong)return 2;throw Error('neutral lookup failure');}return get(q)};
  await x.begin();await x.tick(50);assert.equal(ends.length,0);await x.tick(100);
  if(recover){assert.equal(x.state(),'returned');assert.deepEqual(ends.map(z=>z.w),[0]);assert.equal(events.at(-1).winnerId,0);}
  else{assert.equal(x.state(),'unverified');assert.equal(ends.length,0);assert.equal(pause.at(-1),false);assert.equal(events.at(-1).attempts,20);}
}
async function pressureRig(layout,opt={}){
  const x=await make(({m,sdk})=>{
    const count=layout.anchors.length;
    m.flags=layout.anchors.map(([id,...pos],i)=>({id,pos,owner:opt.owners?.[i]??(i===count-1?2:1)}));
    if(opt.partial)m.flags=m.flags.slice(0,1);
    if(opt.extra)m.flags.push({id:203,pos:[900,900,900],owner:2},{id:204,pos:[901,901,901],owner:2});
    sdk.IsCurrentMap=k=>k===layout.key;
    sdk.GetObjectPosition=p=>p.pos;
  });
  const {m,sdk}=x;
  if(opt.conflict)m.flags[1].pos=layouts.find(q=>q.name==='Aftermath').anchors[1].slice(1);
  sdk.IsCurrentMap=k=>{if(opt.enumThrow)throw Error('enum unavailable');return !opt.unknown&&k===layout.key;};
  sdk.GetCapturePoint=id=>{if(opt.directA&&id===200)throw Error('A unavailable');return m.flags.find(p=>p.id===id);};
  sdk.GetObjectPosition=p=>{
    if(opt.badAll||(opt.recoverAt&&m.t<opt.recoverAt)||opt.badA&&p.id===200||opt.onlyA&&p.id!==200)throw Error('anchor unavailable');
    return p.pos;
  };
  x.m.t=0;x.m.time=2700;
  x.run('pressure.prepare();pressure.start()');
  const out={};
  for(let n=0;n<=2400;n++){x.m.t=n/4;x.m.time=2700-x.m.t;x.run('pressure.tick(m.t)');if([0,30,180,300,600].includes(x.m.t))out[x.m.t]=[x.m.s1,x.m.s2,x.run('pressure.verifiedCount'),x.run('pressure.layoutPending'),x.run('pressure.records.size'),x.run('pressure.missingBound')];}
  return out;
}
(async()=>{
 for(const mode of ['internalWrite','internalRead','sdkWrite','sdkRead'])for(const recover of [true,false])
  await check('final score '+mode+' / recover='+recover,()=>finalFault(mode,recover));
 await check('neutral team transient recovery produces draw',()=>tieFault(true));
 await check('neutral team permanent failure does not invent winner',()=>tieFault(false));
 await check('wrong team reference cannot turn draw into win',()=>tieFault(false,true));
 await check('death with persistent variable read failure selects authoritative ledger and debits once',async()=>{
  const {m,p,e,run,sdk}=await make();m.players=[p];m.t=100;p.alive=true;e.OnPlayerDeployed(p);await flush();
  const key=run('mod.ObjectVariable(team(1),TeamScoreTeamVar)'),get=sdk.GetVariable;
  sdk.GetVariable=k=>{if(k===key)throw Error('read outage');return get(k)};
  p.alive=false;void e.OnPlayerDied(p);e.OnPlayerUndeploy(p);e.OnPlayerUndeploy(p);await flush();
  assert.equal(run('tickets.scoreForSide(1)'),1499);assert.equal(m.s1,1499);
  assert.equal(run('playerScores.hasLife(p.id)'),false);
  sdk.GetVariable=get;run('tickets.retryScores()');e.OnPlayerUndeploy(p);
  assert.equal(sdk.GetVariable(key),1499);assert.equal(m.s1,1499);
 });
 for(const scenario of ['zero','bothZero','badElapsed','badRemaining','readThrow','negative','rawFalseZero'])
  await check('R1 clock/score anomaly does not end: '+scenario,async()=>{
   const x=await endRig(),{m,sdk,run}=x;x.scores(358,357);
   if(scenario==='zero')m.time=0;
   if(scenario==='bothZero'){m.t=0;m.time=0;}
   if(scenario==='badElapsed'){m.time=0;sdk.GetMatchTimeElapsed=()=>NaN;}
   if(scenario==='badRemaining')m.time=NaN;
   if(scenario==='readThrow')sdk.GetMatchTimeRemaining=()=>{throw Error('clock')};
   if(scenario==='negative')m.time=-1;
   if(scenario==='rawFalseZero'){const key=run('mod.ObjectVariable(team(2),TeamScoreTeamVar)'),get=sdk.GetVariable;sdk.GetVariable=k=>k===key?0:get(k);}
   assert.equal(run('OngoingGlobal_End_Game_Condition()'),false);await x.tick(2);
   assert.equal(x.state(),'none');assert.equal(x.ends.length,0);
  });
 await check('short ticket-driven match ends despite both invalid clocks',async()=>{
  const x=await endRig(),{m,sdk}=x;x.scores(0,900);m.t=2;m.time=NaN;
  sdk.GetMatchTimeRemaining=()=>{throw Error('clock')};await x.begin();await x.tick(40);
  assert.deepEqual(x.ends.map(z=>z.w),[2]);assert.deepEqual(x.ends[0].scores,[0,900]);
 });
 await check('coherent R1 timeout uses greater balance',async()=>{
  const x=await endRig();x.scores(358,357);x.m.t=2699.8;x.m.time=.2;await x.begin();await x.tick(40);assert.deepEqual(x.ends.map(z=>z.w),[1]);
 });
 await check('engine/manual end during pending finalization cannot trigger a second result',async()=>{
  const x=await endRig();const old=x.sdk.SetGameModeScore;x.sdk.SetGameModeScore=(side,n)=>{if(side===2)throw Error('pending');return old(side,n)};
  blockZeroBasis(x.sdk,()=>true);
  x.scores(358,0);await x.begin();assert.equal(x.m.s2,1500);await x.tick(35);assert.equal(x.ends.length,0);
  x.e.OnGameModeEnding();await x.tick(100);assert.equal(x.state(),'observed');assert.equal(x.ends.length,0);
 });
 await check('unverified close does not carry old scores into next round',async()=>{
  const x=await endRig(),{sdk,e,run,m}=x;const old=sdk.SetGameModeScore;sdk.SetGameModeScore=(side,n)=>{if(side===2)throw Error('pending');return old(side,n)};
  blockZeroBasis(sdk,()=>true);
  x.scores(358,0);await x.begin();assert.equal(m.s2,1500);await x.tick(140);assert.equal(x.state(),'unverified');
  sdk.SetGameModeScore=old;e.OnGameModeEnding();void e.OnGameModeStarted();
  await x.tick(580,i=>i/20);
  assert.equal(run('opening.phase'),'live');assert.deepEqual([m.s1,m.s2],[1500,1500]);assert.equal(x.ends.length,0);
 });
 await check('hung pre-dispatch Wait has bounded global poll fallback',async()=>{
  const x=await endRig();x.sdk.Wait=()=>new Promise(()=>{});
  x.scores(358,0);await x.begin();await x.tick(1250);
  assert.equal(x.state(),'unverified');assert.equal(x.ends.length,0);assert.equal(x.pause.at(-1),false);
 });
 const metro=layouts.find(x=>x.name==='Metro');
 await check('unresolved objective identity does not suppress death ticket debit',async()=>{
  const x=await make(({m,sdk})=>{m.flags=metro.anchors.map(([id,...pos])=>({id,pos,owner:1}));sdk.IsCurrentMap=k=>k==='Aftermath';sdk.GetObjectPosition=p=>p.pos});
  x.sdk.IsCurrentMap=()=>false;x.sdk.GetObjectPosition=()=>{throw Error('anchors')};
  x.run('pressure.prepare();pressure.start()');assert.equal(x.run('pressure.layoutPending'),true);
  const {p,m,e,run}=x;m.players=[p];m.t=100;p.alive=true;e.OnPlayerDeployed(p);await flush();
  p.alive=false;void e.OnPlayerDied(p);e.OnPlayerUndeploy(p);await flush();
  assert.equal(run('tickets.scoreForSide(1)'),1499);assert.equal(m.s1,1499);
 });
 for(const layout of layouts)await check('official '+layout.name+' enum and inferred identical ticket behavior',async()=>{
  const a=await pressureRig(layout),b=await pressureRig(layout,{unknown:true,enumThrow:true});
  assert.deepEqual(a,b);
  assert.equal(a[600][2],layout.anchors.length);assert.equal(a[600][3],false);assert(a[600][1]<1500);
 });
 await check('Metro A position unavailable, alternate B/C match',async()=>{const a=await pressureRig(metro);assert.deepEqual(await pressureRig(metro,{badA:true}),a);assert.deepEqual(await pressureRig(metro,{unknown:true,badA:true}),a);});
 await check('Metro direct A handle unavailable, roster fallback',async()=>{assert.deepEqual(await pressureRig(metro,{directA:true,unknown:true}),await pressureRig(metro));});
 await check('known Aftermath family with only reliable Metro A retains normal rate',async()=>{assert.deepEqual(await pressureRig(metro,{onlyA:true}),await pressureRig(metro));});
 await check('unknown enum with only one anchor does not guess count',async()=>{const x=await pressureRig(metro,{onlyA:true,unknown:true});assert.deepEqual(x[600],[1500,1500,0,true,3,0]);});
 await check('all Metro position readings fail, no invented missing objectives',async()=>{const x=await pressureRig(metro,{badAll:true});assert.deepEqual(x[600],[1500,1500,0,true,3,0]);});
 await check('conflicting independent layout anchors fail closed',async()=>{const x=await pressureRig(metro,{conflict:true,unknown:true});assert.deepEqual(x[600],[1500,1500,0,true,3,0]);});
 await check('late Metro identity recovery resumes without retroactive deduction',async()=>{const a=await pressureRig(metro),x=await pressureRig(metro,{recoverAt:30});assert(x[600][1]>a[600][1]&&x[600][1]<1500);assert.equal(x[600][2],3);assert.equal(x[600][3],false);});
 await check('confirmed Metro with incomplete actual roster preserves missing-point bounds',async()=>{const x=await pressureRig(metro,{partial:true});assert.equal(x[600][2],3);assert.equal(x[600][4],1);assert.equal(x[600][5],2);assert.equal(x[600][1],1500);});
 await check('non-layout objective handles cannot inflate Metro count or alter deductions',async()=>{assert.deepEqual(await pressureRig(metro,{extra:true,unknown:true}),await pressureRig(metro));});
 await check('Metro unchanged coefficient and three-objective game balance',async()=>{const a=await pressureRig(metro),b=await pressureRig(metro,{owners:[1,1,1]});assert.deepEqual(a[600].slice(0,2),[1500,1048]);assert.deepEqual(b[600].slice(0,2),[1500,277]);});
 console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=2});
