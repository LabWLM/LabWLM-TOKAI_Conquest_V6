'use strict';
// Dev40. Replay the actual Portal entry and real shuffle, never a second implementation.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');
process.env.TYPESCRIPT_PATH='node:module';
const {setup} = require('./sdk.cjs');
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
async function scenario(players, opts={}) {
  const x=setup(code),{m,c,run,sdk}=x;
  // Drive wall time and the SDK wait with the same simulated frame clock.
  c.Date = class extends Date { static now(){return 1800000000000 + Math.round(m.t*1000)} };
  m.players=players; m.flags.forEach(f=>f.owner=0);
  const sent=[], probes=[], samples=[], events=[], gates=[], summary=[], deferred=[], bad=[];
  const e=c.exports;
  let ended=false;
  Object.assign(sdk,{
    GetCapturePoint:id=>m.flags.find(p=>p.id===id), IsValid:v=>v!=null,
    XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2],
    EnableAllPlayerDeploy:on=>{m.gate=on;gates.push([m.t,on]);},
    Wait:async dt=>{
      if(!Number.isFinite(dt)||dt<=0)bad.push(['delay',dt]);
      m.t+=opts.hz?Math.ceil(dt*opts.hz-1e-8)/opts.hz:dt;
      for(const apply of deferred.splice(0))apply();
      if(opts.tick)opts.tick(x,sent);
      if(opts.end && !ended && m.t>=opts.end){ended=true;e.OnGameModeEnding();}
    },
    SetTeam:(p,to)=>{
      if (p.ai === true) {
        probes.push([p.id,p.side,to]);
        return;
      }
      if(p.ai!==false||p.alive!==false||m.gate!==false||!m.players.includes(p)||
          ![1,2].includes(to)||to===p.side||count(m,to)>=32||ended)bad.push(['unsafe',m.t,p.id,to]);
      sent.push({id:p.id,from:p.side,to,t:m.t});
      if(opts.reject==='throw')throw Error('rejected');
      if(opts.reject)return;
      if(opts.defer)deferred.push(()=>{if(count(m,to)>=32)bad.push(['reservation',to]);p.side=to;});
      else p.side=to;
    }
  });
  if(opts.before)opts.before(x);
  c.console.log=line=>{
    const z=String(line).match(/^\[([^\]]+)\] (\{.*\})$/);
    if(!z)return;
    const item=JSON.parse(z[2]);
    if(z[1]==='P3OPEN'){
      if(opts.noLog)throw Error('diagnostic failure');
      samples.push(item);
      if(opts.dump)console.log(line);
      if(m.gate!==false)bad.push(['gate',m.t]);
    }
    if(z[1]==='P3TEAM')events.push(item);
    if(z[1]==='R35-SHUFFLE')summary.push(item);
  };
  run('let seed='+(opts.seed??45)+'; Math.random=()=>((seed=seed*16807%2147483647)/2147483647)');
  await x.start();
  assert.deepEqual(bad,[]);
  assert.deepEqual(probes,[],'Dev40 cannot move a BOT, including a team-zero probe');
  assert.equal(new Set(sent.map(q=>q.id)).size,sent.length,'repeated SetTeam');
  assert.equal(run('initialSlots.size'),0);
  assert.equal(run('collectingRoster'),false);
  if(!ended) {
    assert.equal(run('opening.phase'),'live');
    const release=gates.filter(g=>g[1]);
    assert.equal(release.length,1);
    assert(release[0][0]>=14.99 && release[0][0]<21,'gate '+JSON.stringify(gates));
    assert(sent.every(q=>q.t<release[0][0]));
    assert.equal(summary.length,1);
    assert.equal(summary[0].sent,sent.length);
    assert.equal(summary[0].confirmed,events.filter(d=>d.why==='confirmed').length);
    if(!opts.noLog) {
      assert.equal(samples.length,61);
      for(const [i,r] of samples.entries()){
        assert.equal(r.n,i);assert.equal(r.at,i/4);
        assert(Math.abs(r.ms-i*250)<35,JSON.stringify(r));
        if(!opts.clock)assert(Math.abs(r.t-i/4)<.035,JSON.stringify(r));
        if(r.size>=0)assert.equal([...r.a,...r.b,...r.u].reduce((a,b)=>a+b)+r.e,r.size);
      }
    }
  }else{
    assert.equal(run('roundFinishing'),true);assert(!gates.some(g=>g[1]));
    assert(samples.length<61);assert.equal(summary.length,0);
  }
  return {m,sent,samples,events,gates,summary:summary[0],humans:people(m),run};
}
let total=0,failed=0;
async function test(name,job){
  total++;
  try{const result=await job();console.log(JSON.stringify({name,ok:true,result}));}
  catch(error){failed++;console.log(JSON.stringify({name,ok:false,detail:error.stack}));}
}
(async()=>{
await test('19:15 to 32:32 before 15s, 24 people',async()=>{
  const r=await scenario(two(12,12,7,3),{tick:({m})=>{if(m.t>=6)fill(m)},dump:!!process.env.DUMP_OPENING});
  assert.deepEqual(r.samples[0].a,[12,7,0]);assert.deepEqual(r.samples[0].b,[12,3,0]);
  assert.deepEqual(r.samples[60].a,[12,20,0]);assert.deepEqual(r.samples[60].b,[12,20,0]);
  assert(r.sent.length>0 && r.sent.every(p=>p.t>=2&&p.t<6));
  assert.equal(r.summary.confirmed,r.sent.length);
  assert.deepEqual(r.humans,[12,12]);
  return {first:r.sent[0].t,last:r.sent.at(-1).t,h:r.humans,summary:r.summary};
});
await test('full at 0s',async()=>{
  const r=await scenario(two(12,12,20,20));assert.equal(r.sent.length,0);assert(r.summary.blocked>0);return r.summary;
});
await test('64 humans',async()=>assert.equal((await scenario(two(32,32))).sent.length,0));
await test('full before qualification',async()=>{
  const r=await scenario(two(),{tick:({m})=>{if(m.t>=1.5)fill(m)}});assert.equal(r.sent.length,0);
});
await test('vacancy after full',async()=>{
  const r=await scenario(two(8,8,24,24),{tick:({m})=>{if(m.t===8)m.players.pop()}});
  assert(r.sent.length>0&&r.sent[0].t===8);assert.equal(r.summary.confirmed,r.sent.length);
  return r.summary;
});
await test('single vacancy, delayed acknowledgement',async()=>{
  const r=await scenario(two(8,8,23,24),{defer:true});
  assert(r.sent.length>0);assert.equal(r.summary.confirmed,r.sent.length);assert.deepEqual(r.humans,[8,8]);
});
for(const reject of ['void','throw'])await test('refusal '+reject,async()=>{
  const r=await scenario(two(8,8,23,24),{reject});
  assert.equal(r.sent.length,1);assert.equal(r.summary.confirmed,0);assert.equal(r.summary.failed,1);
});
await test('ID, team and classification unknown; no fabricated AI',async()=>{
  const roster=two(2,2,1,1);roster[0].ai=undefined;roster[4].side=0;
  roster.push({...roster[5]},{id:812,invalid:true});
  const r=await scenario(roster);
  assert.deepEqual(r.samples[0].a,[1,1,1]);assert.deepEqual(r.samples[0].u,[1,0,0]);
  assert.equal(r.samples[0].e,2);assert(!r.sent.some(q=>q.id===100||q.id===201));
});
await test('read failure and recovery',async()=>{
  const r=await scenario(two(),{before:({m,sdk})=>{const read=sdk.AllPlayers;sdk.AllPlayers=()=>{if(m.t===2)throw Error();return read()} }});
  assert.equal(r.samples[8].size,-1);assert.equal(r.samples[8].e,1);
  assert(r.sent.length>0&&r.sent[0].t>=2.75);
});
await test('new cohort at 7s and 14.75s',async()=>{
  const r=await scenario(two(6,2),{tick:({m})=>{
    if(m.t===7)m.players.push(...[1,2,3,4].map(i=>human(700+i,1)));
    if(m.t===14.75)m.players.push(human(799,1),human(800,1));
  }});
  assert(r.sent.some(q=>q.t<7));assert(r.sent.some(q=>q.id>700&&q.t>=9&&q.t<15));
  assert(r.sent.some(q=>q.id>=799&&q.t>=16.75));assert.deepEqual(r.humans,[7,7]);
  return {h:r.humans,gate:r.gates};
});
await test('late classification, no AI transfer',async()=>{
  const roster=two(9,3,2,2);const orig=roster.map(x=>x.ai);for(const p of roster)p.ai=undefined;
  const r=await scenario(roster,{tick:({m})=>{if(m.t===4)roster.forEach((p,i)=>p.ai=orig[i])}});
  assert(r.sent.length>0&&r.sent[0].t>=4.5);assert.deepEqual(r.samples[0].a,[0,0,11]);
  assert.deepEqual(r.humans,[6,6]);return r.sent[0].t;
});
await test('solo and bots only',async()=>{
  for(const h of [0,1])assert.equal((await scenario(two(h,0,20,20))).sent.length,0);
});
await test('30Hz timing',async()=>{
  const r=await scenario(two(),{hz:30});return {first:r.samples[0].t,last:r.samples[60].t};
});
await test('30Hz with staircase match seconds',async()=>{
  const r=await scenario(two(),{hz:30,clock:true,before:({sdk,m})=>{sdk.GetMatchTimeElapsed=()=>Math.floor(m.t)}});
  assert(r.samples.at(-1).ms >= 15000 && r.samples.at(-1).ms < 15035);
  return {lastMs:r.samples.at(-1).ms};
});
await test('missing clock',async()=>{
  const r=await scenario(two(),{clock:true,before:({sdk})=>{sdk.GetMatchTimeElapsed=()=>NaN}});
  assert.equal(r.sent.length,0);assert(r.samples.every(s=>s.t===null));
});
await test('deployment during roster collection',async()=>{
  const r=await scenario(two(),{tick:({m,run})=>{if(m.t===1.75){m.players[0].alive=true;run('initialDeployment(m.players[0])')}}});
  assert(!r.sent.some(q=>q.id===100));
});
await test('round ends before or during dispatch',async()=>{
  for(const end of [1,2.25,12])await scenario(two(),{end});
});
await test('log sink failure cannot affect assignment',async()=>{
  const a=await scenario(two()),b=await scenario(two(),{noLog:true});
  assert.deepEqual(a.sent,b.sent);assert.deepEqual(a.humans,b.humans);
});
await test('overwritten assignment distinguished from success',async()=>{
  const r=await scenario(two(),{tick:({m},sent)=>{if(m.t===9&&sent.length)m.players.find(p=>p.id===sent[0].id).side=sent[0].from}});
  assert(r.events.some(q=>q.why==='overwritten'));
});
await test('multiple arrivals, different seeds',async()=>{
  for(let seed=1;seed<=25;seed++) {
    const r=await scenario(two(5,3),{seed,tick:({m})=>{
      if(m.t>=4&&m.t<=10&&Number.isInteger(m.t))m.players.push(human(600+m.t,1));
    }});
    assert.equal(Math.abs(r.humans[0]-r.humans[1]),1);
    assert.equal(r.sent.length,r.summary.confirmed);
  }
});
await test('two humans leave one side before final vacancy check',async()=>{
  const r=await scenario(two(),{tick:({m,run,c})=>{
    if(m.t===6){
      for(const p of m.players.filter(p=>p.side===1).slice(0,2)){
        m.players.splice(m.players.indexOf(p),1);c.exports.OnPlayerLeaveGame(p.id);
      }
    }
    run('pollPlayerLeaves()');
  }});
  assert.deepEqual(r.humans,[7,7]);
  assert.equal(r.sent.filter(q=>q.t===15).length,1);
  return {h:r.humans,summary:r.summary};
});
await test('confirmed departure, ID reused by a BOT',async()=>{
  const r=await scenario(two(),{tick:({m,run,c})=>{
    if(m.t===.5){const p=m.players.shift();c.exports.OnPlayerLeaveGame(p.id);}
    run('pollPlayerLeaves()');
    if(m.t===2.5)m.players.push({id:100,side:1,ai:true,alive:false});
  }});
  assert(!r.sent.some(s=>s.id===100));assert.equal(r.samples[60].a[1],1);
});
await test('mixed delayed acknowledgement before 30Hz backfill',async()=>{
  const r=await scenario(two(9,9),{hz:30,defer:true,tick:({m})=>{if(m.t>=4)fill(m)}});
  assert(r.sent.length>0);assert(r.samples[60].matched===r.sent.length);
  assert.equal(r.summary.confirmed,r.sent.length);
  assert(r.sent.every(s=>s.t<4));
});
await test('readable humans but a temporarily unavailable soldier state',async()=>{
  const r=await scenario(two(),{before:({m,sdk})=>{const get=sdk.GetSoldierState;
    sdk.GetSoldierState=(p,k)=>{if(m.t<3&&k==='IsAlive')throw Error('PlayerNotDeployed');return get(p,k)};}});
  assert(r.sent.length>0&&r.sent[0].t>=3.5);
  assert.equal(r.samples[0].a[0],8);
});
console.log(JSON.stringify({total,failed}));
if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
