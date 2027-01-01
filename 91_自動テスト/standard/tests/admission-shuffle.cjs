'use strict';
// Dev40. Drive real Portal callbacks while the match clock is frozen, then open it.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');
process.env.TYPESCRIPT_PATH='node:module';
const {setup,flush} = require('./sdk.cjs');
const source=fs.readFileSync('script.ts','utf8');
const names=[...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''))+
  '\nObject.assign(exports,{'+names.join(',')+'});');
const human=(id,side)=>({id,side,ai:false,alive:false});
const team=(side,h,b=0)=>Array.from({length:h+b},(_,i)=>({...human(100*side+i,side),ai:i>=h}));
const two=(ha=8,hb=8,ba=0,bb=0)=>team(1,ha,ba).concat(team(2,hb,bb));
const count=(m,side)=>m.players.filter(p=>p.side===side).length;
const people=m=>[1,2].map(t=>m.players.filter(p=>p.side===t&&p.ai===false).length);
function fill(m) {
  for (const side of [1,2]) while(m.players.length<64 && count(m,side)<32)
    m.players.push({id:500+m.players.length,side,ai:true,alive:false});
}

async function pre(players,opts={}){
  const x=setup(code),{m,c,run,sdk}=x,e=c.exports;
  m.players=players; m.flags.forEach(p=>p.owner=0);
  const sent=[],log=[],gates=[],unsafe=[],timers=[],jobs=[];
  let before=true;
  c.wall=0;
  run('Date.now=()=>wall;let seed='+(opts.seed??45)+';Math.random=()=>((seed=seed*16807%2147483647)/2147483647)');
  const join=p=>jobs.push(e.OnPlayerJoinGame(p));
  const tick=()=>opts.tick?.(x,sent,join);
  // No timers from a previous callback may advance the game clock before Start.
  function pump(){
    for(const q of timers.slice())if(q.when<=c.wall){
      timers.splice(timers.indexOf(q),1);
      q.fire();
    }
  }
  c.console.log=line=>{
    const z=String(line).match(/^\[([^\]]+)\] (\{.*\})$/);
    if(!z)return;
    if(opts.brokenLog && /40$/.test(z[1]))throw Error('diagnostics disabled');
    log.push({tag:z[1],...JSON.parse(z[2])});
  };
  Object.assign(sdk,{
    GetCapturePoint:id=>m.flags.find(p=>p.id===id), IsValid:v=>v!=null,
    XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2],
    EnableAllPlayerDeploy:on=>{m.gate=on;gates.push({on,t:m.t,ms:c.wall,before});},
    Wait:async dt=>{
      if(before)return new Promise(fire=>timers.push({when:c.wall+Math.round(dt*1000),fire}));
      m.t+=dt; c.wall+=Math.round(dt*1000);pump();tick();
    },
    SetTeam:(p,to)=>{
      if(p.ai!==false||p.alive!==false||m.gate===true||!m.players.includes(p)||
        ![1,2].includes(to)||![1,2].includes(p.side)||p.side===to||count(m,to)>=32)
        unsafe.push([p.id,p.side,to]);
      const pending=sent.filter(s=>s.to===to&&m.players.some(q=>q.id===s.id&&q.side!==to)).length;
      sent.push({id:p.id,from:p.side,to,before,ms:c.wall,space:32-count(m,to)-pending});
      if(opts.reject===sent.length || opts.reject==='all')return;
      if(opts.delay)timers.push({when:c.wall+opts.delay,fire:()=>{p.side=to;}});
      else p.side=to;
    }
  });
  opts.setup?.(x);
  tick();
  if(opts.earlyDeploy)e.OnPlayerDeployed(m.players[0]);
  join(m.players[0]);
  if(opts.duplicate)for(const p of m.players){join(p);join(p);}
  for(let j=1;j<=(opts.steps??32);j++){
    c.wall=j*250;tick();pump();await flush();
  }
  assert.equal(m.t,0);
  assert.equal(gates.length,0);
  assert.equal(m.s1,undefined);
  assert.equal(run('initialStarted'),false);
  before=false;
  await x.start();
  await flush();
  assert.equal(run('opening.phase'),'live');
  assert.equal(run('initialSlots.size'),0);
  assert.equal(gates.filter(g=>g.on).length,1);
  assert.equal(new Set(sent.map(s=>s.id)).size,sent.length);
  assert.deepEqual(unsafe,[]);
  const at=stage=>log.filter(l=>l.tag==='P3MIX40'&&l.stage===stage).at(-1);
  const gate=at('gate');
  if(opts.deploy){
    if(opts.swapAfter)for(const p of m.players)p.side=3-p.side;
    for(const p of m.players.filter(p=>p.ai===false)){
      p.alive=true;
      e.OnPlayerDeployed(p);
      if(opts.repeatDeploy)e.OnPlayerDeployed(p);
    }
    run('shuffleAudit.deployReport(true)');
  }
  if(!opts.brokenLog){
    assert(gate);
    assert.equal(gate.sent,sent.length);
    assert.equal(gate.early,sent.filter(s=>s.before).length);
    const set=log.filter(l=>l.tag==='P3SET40');
    assert.deepEqual(set.map(q=>[q.id,q.from,q.to,q.free]),sent.map(q=>[q.id,q.from,q.to,q.space]));
    assert.equal(log.filter(l=>l.tag==='P3OPEN').length,61);
    assert.equal(log.filter(l=>l.tag==='P3PRE40'&&l.stage==='start').length,1);
    assert.equal(log.filter(l=>l.tag==='P3MIX40'&&l.stage==='gate').length,1);
  }
  return {m,x,log,gate,sent,allowedAt:gates.find(g=>g.on).ms,deploy:at('deploy'),people:people(m)};
}
let total=0,failed=0;
async function test(name,job){
  total++;
  try{const result=await job();console.log(JSON.stringify({name,ok:true,result}));}
  catch(error){failed++;console.log(JSON.stringify({name,ok:false,detail:error.stack}));}
}
(async()=>{
await test('a mixed team before the first clock tick',async()=>{
  const r=await pre(two(8,8),{deploy:true,repeatDeploy:true});
  assert.equal(r.gate.outcome,'mixed');assert.deepEqual(r.gate.after,[8,8]);
  assert.equal(r.gate.moved,r.sent.length);assert.equal(r.gate.early,r.sent.length);
  assert.equal(r.deploy.confirmed,r.sent.length);assert.equal(r.deploy.changedAfterGate,0);
  const k=r.gate.moved/2;
  assert.equal(r.gate.pairs,56);assert.equal(r.gate.split,2*k*(8-k));
  assert.deepEqual(r.gate.matrix,r.deploy.matrix);return r.gate;
});
await test('fill finishes before OnGameModeStarted',async()=>{
  const r=await pre(two(12,12,7,3),{tick:({c,m})=>{if(c.wall>=3600)fill(m)}});
  assert.equal(r.gate.outcome,'mixed');assert(r.sent.every(s=>s.before&&s.ms<3600));
  assert.equal(r.gate.moved,r.sent.length);assert.deepEqual(r.gate.after,[12,12]);
  assert.equal(r.log.find(q=>q.tag==='P3OPEN').size,64);
});
await test('same players at start, no second draw',async()=>{
  const r=await pre(two(),{steps:9,duplicate:true,deploy:true});
  assert(r.gate.early>0);assert.equal(r.deploy.n,16);assert.equal(r.gate.sent,r.deploy.moved);
});
await test('initially all unassigned',async()=>{
  const r=await pre(two(),{tick:({c,m})=>{if(c.wall<2000)m.players.forEach(p=>p.side=0);
    if(c.wall===2000)m.players.forEach(p=>p.side=Math.floor(p.id/100));}});
  assert(r.sent.length>0&&r.sent.every(s=>s.ms>=2500));assert.equal(r.gate.outcome,'mixed');
});
await test('never transfer the only human',async()=>{
  const r=await pre(two(1,0,24,24),{deploy:true});assert.equal(r.gate.outcome,'solo');
  assert.equal(r.gate.splitPct,null);assert.equal(r.deploy.n,1);assert(!r.sent.length);
});
await test('full before arrival',async()=>{
  const r=await pre(two(8,8,24,24));assert(!r.sent.length);assert(r.gate.blocked>0);
  assert.equal(r.gate.outcome,'unchanged');assert.equal(r.gate.splitPct,0);
});
await test('one vacancy opens while loading',async()=>{
  const r=await pre(two(8,8,24,24),{tick:({c,m})=>{if(c.wall===3500)m.players.pop()}});
  assert.equal(r.gate.outcome,'mixed');assert.equal(r.sent[0].ms,3500);assert.equal(r.sent[0].to,2);
});
await test('delayed readback with one free seat',async()=>{
  const r=await pre(two(8,8,23,24),{delay:250});assert.equal(r.gate.outcome,'mixed');
  assert.deepEqual(r.people,[8,8]);assert.equal(r.gate.sent,r.gate.confirmed);
});
await test('first refusal is not a successful switch',async()=>{
  const r=await pre(two(),{reject:'all'});assert.equal(r.gate.confirmed,0);
  assert.equal(r.gate.outcome,'unchanged');assert.equal(r.sent.length,2);
  assert.notEqual(r.sent[0].id,r.sent[1].id);
  assert(r.sent[1].ms>=2000 && r.sent[1].ms-r.sent[0].ms>=1250);
});
await test('recover after a refused first attempt without retrying the same person',async()=>{
  const r=await pre(two(),{reject:1,deploy:true});
  assert(r.sent.length>=3);assert.equal(r.sent.length,r.gate.confirmed+1);
  assert.equal(r.gate.outcome,'mixed');assert.deepEqual(r.people,[8,8]);
  assert.equal(r.deploy.changedAfterGate,0);return r.gate;
});
await test('a refused transfer with only one vacancy leaves that seat reserved',async()=>{
  for(const [a,b] of [[23,24],[24,23]]){
    const r=await pre(two(8,8,a,b),{reject:'all'});
    assert.equal(r.sent.length,1);assert.equal(r.gate.confirmed,0);
    assert.deepEqual(r.people,[8,8]);
  }
});
await test('at parity avoid an unreturnable exchange shortly before backfill',async()=>{
  for(const [a,b] of [[23,24],[24,23],[23,23]]){
    const p=two(8,8,a,b);p.at(-1).ai=undefined;
    const wait=await pre(p);assert.equal(wait.gate.unidentified,1);
    assert(!wait.sent.length);
    const ready=await pre(p,{tick:({c})=>{if(c.wall===2500)p.at(-1).ai=true;}});
    assert(ready.sent.length>0&&ready.sent[0].ms===2500);
    assert.deepEqual(ready.people,[8,8]);
  }
});
await test('refused second leg cannot snowball',async()=>{
  const r=await pre(two(),{reject:2});assert(r.gate.confirmed<r.gate.sent);
  assert.deepEqual(r.people,[8,8]);assert.equal(r.gate.outcome,'mixed');
  assert.equal(r.gate.sent,r.gate.confirmed+1);return r.gate;
});
await test('initial unknown type is not converted to a human',async()=>{
  const p=two(6,6,5,4);p[0].ai=undefined;
  const r=await pre(p);assert.equal(r.gate.unidentified,1);assert(!r.sent.some(q=>q.id===100));
});
await test('a first life before join cannot be moved',async()=>{
  const p=two();p[0].alive=true;
  const r=await pre(p,{earlyDeploy:true,tick:({m,c})=>{if(c.wall===500){p[0].alive=false;m.players[0].alive=false;}}});
  assert(!r.sent.some(q=>q.id===100));
});
await test('overwritten before release',async()=>{
  const r=await pre(two(),{tick:({m,c},sent)=>{if(c.wall===5500)for(const s of sent)m.players.find(p=>p.id===s.id).side=s.from;}});
  assert(r.gate.sent>0);assert.equal(r.gate.confirmed,0);assert.equal(r.gate.moved,0);
});
await test('overwritten at deploy',async()=>{
  const r=await pre(two(),{deploy:true,swapAfter:true});assert.equal(r.deploy.changedAfterGate,16);
  assert.notDeepEqual(r.deploy.confirmed,r.gate.confirmed);
});
await test('no amplification if only sides flip',async()=>{
  const r=await pre(two(8,8,24,24),{deploy:true,swapAfter:true});
  assert.equal(r.deploy.movedPct,100);assert.equal(r.deploy.splitPct,0);assert.equal(r.deploy.outcome,'side_flip');
});
await test('log sink throws, decisions unchanged',async()=>{
  const a=await pre(two()),b=await pre(two(),{brokenLog:true});assert.deepEqual(a.sent,b.sent);
});
await test('asymmetric arrival with room',async()=>{
  for(const [a,b] of [[10,6],[6,10],[2,4],[4,2],[9,6],[6,9]]){
    const r=await pre(two(a,b));assert.equal(r.gate.outcome,'mixed');
    assert(Math.abs(r.people[0]-r.people[1])<=1);
  }
});
await test('2 real players 1 per team cannot mix',async()=>{
  const r=await pre(two(1,1));assert(!r.sent.length);assert.equal(r.gate.outcome,'no_pairs');
});
await test('three people can split former teammates while keeping a one-person gap',async()=>{
  for(const [a,b] of [[1,2],[2,1]]){
    const r=await pre(two(a,b,8,8),{deploy:true});
    assert.equal(r.gate.outcome,'mixed');assert.equal(r.gate.splitPct,100);
    assert.equal(r.gate.confirmed,2);assert.deepEqual(r.people,[a,b]);
    assert.equal(r.deploy.changedAfterGate,0);assert.deepEqual(r.gate.matrix,r.deploy.matrix);
  }
});
await test('one-sided groups use randomized identities, not registration order',async()=>{
  const sets=new Set();
  for(const seed of [1,1123,9876,102442,353847,1020048,1893372,6038222]){
    const r=await pre(two(6,0,8,8),{seed});
    assert.deepEqual(r.people,[3,3]);assert.equal(r.gate.splitPct,60);
    assert.equal(r.sent.length,3);sets.add(r.sent.map(s=>s.id).sort().join('/'));
  }
  assert(sets.size>3,'fixed first or last people were moved');return {distinct:sets.size};
});
await test('no lone human is moved into a larger full-opponent group',async()=>{
  const r=await pre(two(2,1,26,31));
  assert(!r.sent.length);assert.deepEqual(r.people,[2,1]);
});
await test('a spare seat is used despite an unresolved occupant when the human gap is certain',async()=>{
  for(const side of [1,2]){
    const all=side===1?two(5,0,20,31):two(0,5,31,20);
    const pending=all.find(p=>p.side===3-side);pending.ai=undefined;
    const r=await pre(all);
    assert.equal(r.sent.length,1);assert.equal(r.sent[0].to,3-side);assert.equal(r.gate.unidentified,1);
    assert(!r.sent.some(s=>s.id===pending.id));
  }
});
await test('uncertain two-person advantage does not qualify for a unilateral move',async()=>{
  const p=two(2,0,2,30);p.at(-1).ai=undefined;
  const r=await pre(p);assert.equal(r.gate.unidentified,1);
  assert(!r.sent.length);
});
await test('balance respects an unassigned human even when all known players are on one side',async()=>{
  const p=two(2,0,20,27).concat([human(900,0)]);
  const r=await pre(p);assert.equal(r.gate.unidentified,1);assert(!r.sent.length);
});
await test('unknown occupants are not authorizations to use the last seat',async()=>{
  const p=two(10,0,16,31); p.push({...human(901,0),ai:undefined});
  const r=await pre(p);assert(!r.sent.length);assert.deepEqual(r.people,[10,0]);
});
await test('first move is never sent to the larger side with one person difference',async()=>{
  for (const [a,b] of [[7,6],[6,7]]){
    const r=await pre(two(a,b,a<b?32-a:6,b<a?32-b:6),{reject:1});
    assert(!r.sent.length);
  }
});
// Both teams have six confirmed bots. Four human entries arrive together, after
// the first exchanges, just before backfill consumes all remaining vacancies.
await test('preserve both original groups through the final four arrivals on one side',async()=>{
  const details=[];
  for(const to of [1,2])for(const delay of [0,80]){
    const a=two(to===1?6:10,to===1?10:6,6,6);
    let closed=false;
    const r=await pre(a,{delay,deploy:true,tick:({m,c},sent,join)=>{
      if(closed||c.wall<5250)return;
      closed=true;
      for(let j=0;j<4;j++){const q=human(801+j,to);m.players.push(q);join(q)}
      fill(m);
    }});
    details.push([to,delay,r.gate.before,r.people,r.gate.moved,r.gate.outcome]);
    assert.deepEqual(r.gate.before,[10,10]);
    assert.deepEqual(r.people,[10,10]);
    assert.equal(r.gate.outcome,'mixed');
    assert.equal(r.gate.sent,r.gate.confirmed);
    assert.equal(r.deploy.changedAfterGate,0);
  }
  return details;
});
await test('last vacancy is not a license to change team after first spawn',async()=>{
  const results=[];
  for (const side of [1,2]) for (const delay of [250,1800,3100]) {
    let removed=false;
    const r=await pre(two(8,8,24,24),{delay,deploy:true,tick:({m,c})=>{
      if(removed || c.wall<23700)return;
      removed=true;
      m.players.splice(m.players.findIndex(p=>p.ai&&p.side===side),1);
    }});
    assert(r.sent.length>0);
    assert(r.sent.every(q=>q.ms+delay<=r.allowedAt),'a change was still pending at deployment');
    assert.equal(r.gate.confirmed,r.sent.length);
    assert(r.allowedAt<=27000,'bounded release');
    assert.equal(r.deploy.changedAfterGate,0);
    results.push([side,delay,r.allowedAt-8000]);
  }
  return results;
});
await test('a refused last move releases everyone at a bounded time',async()=>{
  let removed=false;
  const r=await pre(two(8,8,24,24),{reject:'all',deploy:true,tick:({c,m})=>{
    if(removed||c.wall<23700)return;
    removed=true;
    m.players.pop();
  }});
  assert.equal(r.sent.length,1);
  assert.equal(r.gate.confirmed,0);
  assert(r.allowedAt<=27000);
  assert.deepEqual(r.people,[8,8]);
  return {release:r.allowedAt-8000};
});
await test('Start after bounded pre observer',async()=>{
  const r=await pre(two(),{steps:260});assert.equal(r.gate.outcome,'mixed');
  assert(r.log.filter(l=>l.tag==='P3PRE40'&&l.stage==='pre').length<=240);
});
await test('teardown before Start cancels observer',async()=>{
  const {m,c,run,sdk}=setup(code);m.players=two();m.schedule=true;let n=0;
  sdk.SetTeam=()=>n++;
  const job=c.exports.OnPlayerJoinGame(m.players[0]);
  c.exports.OnGameModeEnding();assert(run('roundFinishing'));
  assert.equal(run('initialSlots.size'),0);assert.equal(run('collectingRoster'),false);assert.equal(n,0);
});
console.log(JSON.stringify({total,failed}));
if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
