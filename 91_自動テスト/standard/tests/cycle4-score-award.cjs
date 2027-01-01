'use strict';
// Node.js 24. Launch from the directory containing the shipping script.ts.
// The mock runs the actual exported event handlers. Both the engine clock and
// the queue for delayed callbacks are controlled independently.
const fs0 = require('node:fs'), assert = require('node:assert/strict');
const helper = fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0];
eval(helper + `
(async()=>{
let total=0,failed=0;
async function test(name,fn){total++;try{await fn();console.log('PASS '+name)}
catch(e){failed++;console.log('FAIL '+name+' '+e.message)}}
async function fixture() {
 const {m,sdk,e,run,p,u}=await match();
 let frame=0,queued=[],ends=0,enables=0;
 sdk.Wait=t=>new Promise(r=>queued.push([frame+Math.max(1,Math.ceil(t*20)),r]));
 sdk.EndGameMode=()=>{ends++};
 sdk.EnableAllPlayerDeploy=on=>{if(on)enables++;m.gate=on};
 const time=(t,left=2700-t)=>{m.t=t;m.time=left};
 const step=async(n=1,clock=()=>{})=>{for(let i=0;i<n;i++){frame++;clock(i);
   for(const [due,f] of queued.splice(0))if(due<=frame)f();else queued.push([due,f]);
   e.OngoingGlobal();await flush();
 }};
 const advance=(start,n)=>step(n,i=>time(start+i/20));
 // Opening writes both scores. A non-draw script end adds two zero-basis writes.
 const snap=()=>[run('opening.phase'),run('endingStage'),m.count.SetGameModeInitialScore,enables,ends];
 await advance(899,20);
 return {e,m,sdk,run,time,step,advance,snap,p,u};
}
async function missingAck(x,openingSeconds=22) {
 x.run('tickets.setScore(team(1),0)');await x.step(240);
 assert.deepEqual(x.snap(),['closed','returned',4,0,1]);
 void x.e.OnGameModeStarted();await x.advance(0,openingSeconds*20);
 assert.equal(x.snap()[2],6);
}
async function expectLive(x,oldEndClock) {
 await x.advance(oldEndClock,40);
 assert.deepEqual(x.snap(),['live','none',6,1,1]);
}
for(const mode of ['rollover','rebound']) await test('personal points do not cross a clock boundary: '+mode,async()=>{
 const x=await fixture();await missingAck(x,52);const {p,u,m,e,run}=x;
 m.players=[p,u];p.alive=true;u.alive=true;e.OnPlayerDeployed(p);e.OnPlayerDeployed(u);await flush();
 const score=()=>run('mod.GetVariable(mod.ObjectVariable(p,ScorePlayerVar))');
 const initial=score();assert.equal(initial,0);
 void e.OnGameModeStarted();x.time(0);await x.step(1);
 e.OnPlayerEarnedKill(p,u,'normal',undefined);
 e.OnPlayerEarnedKillAssist(p,u);
 await flush();
 assert.equal(score(),initial);
 if(mode==='rollover'){
   await x.advance(0,500);
   assert.deepEqual(x.snap(),['live','none',8,2,1]);
   assert.equal(score(),initial);
 }else{
   await x.advance(52,80);
   assert.equal(score(),initial+150);
   assert.deepEqual(x.snap(),['live','none',6,1,1]);
 }
});

for(const [name,invoke] of [['capture','OnCapturePointCaptured'],['neutralize','OnCapturePointLost']])
for(const mode of ['rollover','rebound']) await test('objective points and order: '+name+' '+mode,async()=>{
 const x=await fixture();await missingAck(x,52);const {p,m,e,run}=x;
 m.players=[p];p.alive=true;e.OnPlayerDeployed(p);await flush();
 const point=m.flags[0];point.owner=1;m.onPoint=[p];
 const score=()=>run('mod.GetVariable(mod.ObjectVariable(p,ScorePlayerVar))');
 const initial=score();assert.equal(initial,0);
 void e.OnGameModeStarted();x.time(0);await x.step(1);
 e[invoke](point);await flush();
 assert.equal(score(),initial);
 if(mode==='rollover'){
   await x.advance(0,500);
   assert.deepEqual(x.snap(),['live','none',8,2,1]);
   assert.equal(score(),initial);
 }else{
   await x.advance(52,80);
   assert.equal(score(),initial+200);
   assert.deepEqual(x.snap(),['live','none',6,1,1]);
 }
});
console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
