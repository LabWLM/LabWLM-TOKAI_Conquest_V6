
'use strict';
// Cross-feature regression against the actual recombined script, isolated SDK mock.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
process.env.TYPESCRIPT_PATH='node:module';
const {setup,flush,hash}=require('./sdk.cjs');
const source=fs.readFileSync('script.ts','utf8');
const names=[...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''))+'\nObject.assign(exports,{'+names.join(',')+'});');
const layouts=JSON.parse(fs.readFileSync('tests/official-nine-layouts.json','utf8'));
const row=(id,side,ai=false,alive=false)=>({id,side,ai,alive});
let total=0,failed=0;
async function check(name,f){total++;try{console.log(JSON.stringify({name,pass:true,detail:await f()}))}catch(e){failed++;console.log(JSON.stringify({name,pass:false,error:String(e),stack:e.stack}))}}
// A failed score mirror must reject BOTH setters. Otherwise the new zero
// basis itself supplies the desired losing score, bypassing the fault.
function blockZeroBasis(sdk, blocked) {
  const set=sdk.SetGameModeInitialScore;
  sdk.SetGameModeInitialScore=(side,value)=>{
    if(side===2 && value===0 && blocked()) throw Error('SDK initial score unavailable');
    return set(side,value);
  };
}
async function make(layout){
 const x=setup(code),{m,c,run,sdk}=x;
 x.e=c.exports;
 Object.assign(sdk,{GetCapturePoint:id=>m.flags.find(p=>p.id===id),IsValid:v=>v!=null,
    XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2]});
 if(layout){
    m.flags=layout.anchors.map(([id,...pos],i)=>({id,pos,owner:i===layout.anchors.length-1?2:1}));
    sdk.IsCurrentMap=k=>k===layout.key; sdk.GetObjectPosition=p=>p.pos??[0,0,0];
 }else m.flags.forEach(f=>f.owner=0);
 run('OngoingGlobal_Initialise_Action()');await x.start();await flush();
 assert.equal(run('opening.phase'),'live');
 const records=[];
 c.console.log=line=>{const m=String(line).match(/^\[([^\]]+)\] (.*)$/);if(m)try{records.push({tag:m[1],...JSON.parse(m[2])})}catch{}};
 x.log=records;x.m.t=100;x.m.time=2600;
 x.scores=(a,b)=>run('tickets.setScore(team(1),'+a+');tickets.setScore(team(2),'+b+')');
 x.ledger=()=>[run('tickets.scoreForSide(1)'),run('tickets.scoreForSide(2)')];
 x.clock=()=>{let frame=0,queue=[];sdk.Wait=t=>new Promise(cb=>queue.push([frame+Math.max(1,Math.ceil(t*20)),cb]));return async(n,clock)=>{for(let i=0;i<n;i++){frame++;if(clock){m.t=clock(i);m.time=2700-m.t}for(const [due,cb] of queue.splice(0)){if(due<=frame)cb();else queue.push([due,cb]);}x.e.OngoingGlobal();await flush()}}};
 return x;
}
async function manualRig(layout){
 const x=await make(layout),{p,m,e,sdk,run}=x;
 p.alive=true;p.side=1;p.ai=false;
 m.players=[p,...Array.from({length:31},(_,i)=>row(200+i,2,true))];
 e.OnPlayerDeployed(p);await flush();
 const sent=[],released=[];
 sdk.SetTeam=(actor,to)=>{assert.equal(actor.ai,false);assert([1,2].includes(to));assert(m.players.filter(q=>q.side===to).length<32);sent.push([actor.id,to]);actor.side=to};
 sdk.UndeployPlayer=actor=>{released.push(actor.id);actor.alive=false;e.OnPlayerUndeploy(actor);e.OnPlayerUndeploy(actor)};
 sdk.Wait=async seconds=>{m.t+=seconds;m.time=2700-m.t};
 return {...x,sent,released};
}
function staleMirrors(x,a,b,failRead=false){
 const {run,sdk}=x;
 const k1=run('mod.ObjectVariable(team(1),TeamScoreTeamVar)'),k2=run('mod.ObjectVariable(team(2),TeamScoreTeamVar)');
 sdk.SetVariable(k1,a);sdk.SetVariable(k2,b);sdk.SetGameModeScore(1,a);sdk.SetGameModeScore(2,b);
 if(failRead){const read=sdk.GetVariable;sdk.GetVariable=k=>{if(k===k1||k===k2)throw Error('raw mirror read unavailable');return read(k)}}
}
(async()=>{
 console.log(JSON.stringify({scriptSha:hash(source),exports:names.length}));
 await check('manual eligibility follows winning logical ledger, not reversed mirrors',async()=>{
    const x=await manualRig();x.scores(1000,900);staleMirrors(x,800,1100);
    await x.e.OnPlayerInteract(x.p,{id:998});assert.equal(x.sent.length,1);assert.equal(x.p.side,2);
    assert.deepEqual(x.ledger(),[1000,900]);
    assert(x.log.some(l=>l.event==='E'&&l.allow===true&&l.own===1000&&l.other===900));
    return {ledger:x.ledger(),sent:x.sent};
 });
 await check('manual eligibility denies a logical losing side even if mirrors show lead',async()=>{
    const x=await manualRig();x.scores(900,1000);staleMirrors(x,1400,800);
    await x.e.OnPlayerInteract(x.p,{id:998});assert.equal(x.released.length,0);assert.equal(x.sent.length,0);
    assert(x.log.some(l=>l.event==='E_denied'&&l.why==='tickets'));
    return {ledger:x.ledger(),released:x.released};
 });
 await check('manual eligibility survives unreadable mirror with available ledger',async()=>{
    const x=await manualRig();x.scores(1000,900);staleMirrors(x,1500,1500,true);
    await x.e.OnPlayerInteract(x.p,{id:998});assert.equal(x.sent.length,1);assert.deepEqual(x.ledger(),[1000,900]);
    return {ledger:x.ledger(),sent:x.sent};
 });
 await check('manual pending release before final result cannot issue SetTeam afterward',async()=>{
    const x=await manualRig();x.scores(1000,900);const tick=x.clock();
    const old=x.e.OnPlayerInteract(x.p,{id:998});await flush();
    assert.equal(x.released.length,1);assert.equal(x.sent.length,0);
    x.scores(1000,0);x.e.OngoingGlobal();await flush();
    assert.equal(x.run('roundFinishing'),true);
    await x.e.OnPlayerInteract(x.p,{id:998});
    await tick(80);await old;
    assert.equal(x.sent.length,0);assert.equal(x.released.length,1);
    assert(x.log.some(l=>l.event==='E_denied'&&l.why==='round_finishing'));
    assert.deepEqual(x.m.goal,[1]);assert.equal(x.run('manualSlots.size'),0);
    return {goal:x.m.goal,ledger:x.ledger(),sent:x.sent};
 });
 await check('opening pending on capacity/qualification cannot dispatch into ended match',async()=>{
    const x=setup(code),{m,run,sdk,c}=x;const e=c.exports;
    m.players=[...Array.from({length:32},(_,i)=>row(100+i,1,i>=12)),...Array.from({length:32},(_,i)=>row(200+i,2,i>=12))];
    let sent=0,waits=0;
    sdk.SetTeam=()=>sent++;
    sdk.Wait=async t=>{m.t+=t;if(++waits===3){e.OnGameModeEnding();m.players.pop()}};
    m.t=0;run('let seed=45;Math.random=()=>((seed=seed*16807%2147483647)/2147483647);takeInitialRoster()');
    m.t=15;await run('dispatchInitial(initialEpoch)');
    assert.equal(sent,0);assert.equal(run('initialSlots.size'),0);assert.equal(run('roundFinishing'),true);
    return {sent,waits,stage:run('endingStage')};
 });
 await check('unconfirmed transfer, redeploy, then death charges original side once and determines winner',async()=>{
    const x=await manualRig();x.scores(1000,900);
    x.sdk.SetTeam=(p,to)=>x.sent.push([p.id,to]); // void rejection, not a completed transfer
    await x.e.OnPlayerInteract(x.p,{id:998});assert.equal(x.sent.length,1);assert.equal(x.p.side,1);
    assert.deepEqual(x.ledger(),[1000,900]);
    x.p.alive=true;x.e.OnPlayerDeployed(x.p);await flush();
    x.scores(1,900);
    x.p.alive=false;await x.e.OnPlayerDied(x.p);x.e.OnPlayerUndeploy(x.p);x.e.OnPlayerUndeploy(x.p);
    assert.deepEqual(x.ledger(),[0,900]);
    const tick=x.clock();x.e.OngoingGlobal();await tick(85);
    assert.deepEqual(x.m.goal,[2]);
    return {goal:x.m.goal,ledger:x.ledger()};
 });
 await check('Metro pressure and logical ticket condition stay consistent during manual transfer',async()=>{
    const metro=layouts.find(x=>x.name==='Metro'),x=await manualRig(metro);
    x.m.t=0;x.m.time=2700;x.run('pressure.prepare();pressure.start()');
    for(let n=0;n<=2400;n++){x.m.t=n/4;x.m.time=2700-x.m.t;x.run('pressure.tick(m.t)')}
    const before=x.ledger();
    assert.deepEqual(before,[1500,1048]);assert.equal(x.run('pressure.verifiedCount'),3);
    staleMirrors(x,800,1400);
    await x.e.OnPlayerInteract(x.p,{id:998});assert.equal(x.sent.length,1);assert.equal(x.p.side,2);
    assert.deepEqual(x.ledger(),before);assert.equal(x.run('pressure.verifiedCount'),3);
    return {before,after:x.ledger(),sent:x.sent};
 });
 await check('Metro rollover to another map clears all manual reservations and initializes new ledger',async()=>{
    const metro=layouts.find(x=>x.name==='Metro'),plaza=layouts.find(x=>x.name==='Plaza'),x=await manualRig(metro);
    x.scores(1000,900);const tick=x.clock();
    const old=x.e.OnPlayerInteract(x.p,{id:998});await flush();
    assert.equal(x.released.length,1);x.scores(1000,0);x.e.OngoingGlobal();await tick(80);await old;
    assert.deepEqual(x.m.goal,[1]);assert.equal(x.sent.length,0);
    x.e.OnGameModeEnding();
    x.sdk.IsCurrentMap=k=>k===plaza.key;
    x.m.flags=plaza.anchors.map(([id,...pos],i)=>({id,pos,owner:0}));
    x.m.t=0;x.m.time=2700;x.p.alive=false;x.m.players=[];
    void x.e.OnGameModeStarted();await tick(600,i=>i/20);
    assert.equal(x.run('opening.phase'),'live');
    assert.deepEqual(x.ledger(),[1500,1500]);
    assert.equal(x.run('manualSlots.size+lateSlots.size+initialSlots.size+lateUnlocks.size'),0);
    assert.equal(x.run('pressure.verifiedCount'),plaza.anchors.length);assert.equal(x.sent.length,0);
    return {ledger:x.ledger(),layout:x.run('pressure.verifiedCount'),sent:x.sent};
 });
 await check('persistent final mirror fault never sends unsupported winner or admits manual move',async()=>{
    const x=await manualRig();x.scores(1000,900);
    const write=x.sdk.SetGameModeScore;x.sdk.SetGameModeScore=(team,n)=>{if(team===2)throw Error('permanent engine score failure');return write(team,n)};
    blockZeroBasis(x.sdk,()=>true);
    x.scores(1000,0);const tick=x.clock();x.e.OngoingGlobal();await tick(150);
    assert.equal(x.m.s2,900);
    assert.equal(x.run('endingStage'),'unverified');assert.deepEqual(x.m.goal,[]);
    await x.e.OnPlayerInteract(x.p,{id:998});assert.equal(x.released.length,0);assert.equal(x.sent.length,0);
    assert(x.log.some(l=>l.event==='E_denied'&&l.why==='round_finishing'));
    assert(x.log.some(l=>l.tag==='P3FINAL'&&l.status==='unverified_no_dispatch'));
    return {ledger:x.ledger(),sdk:[x.m.s1,x.m.s2],goal:x.m.goal};
 });
 console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=2});
