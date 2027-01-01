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
 const {m,sdk,e,run}=await match();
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
 return {e,m,sdk,run,time,step,advance,snap};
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
for(const elapsed of [5,10,22,150]) await test('delayed old End at elapsed '+elapsed+' and duplicate',async()=>{
 const x=await fixture();await missingAck(x,elapsed);
 x.e.OnGameModeEnding();x.e.OnGameModeEnding();await flush();
 if(elapsed<22) await x.advance(elapsed,(22-elapsed)*20); // also lets scheduled mock shuffle waits resolve
 await expectLive(x,Math.max(elapsed,22));x.e.OnGameModeEnding();await expectLive(x,Math.max(elapsed+4,26));
});
await test('SDK read exception on ambiguous End preserves live state; later duplicate remains harmless',async()=>{
 const x=await fixture();await missingAck(x);
 const elapsed=x.sdk.GetMatchTimeElapsed,remain=x.sdk.GetMatchTimeRemaining;
 x.sdk.GetMatchTimeElapsed=()=>{throw Error('elapsed unavailable')};
 x.sdk.GetMatchTimeRemaining=()=>{throw Error('remaining unavailable')};
 x.e.OnGameModeEnding();x.e.OnGameModeEnding();
 x.sdk.GetMatchTimeElapsed=elapsed;x.sdk.GetMatchTimeRemaining=remain;
 await expectLive(x,22);
});
await test('current round true engine timeout survives prior unacknowledged End',async()=>{
 const x=await fixture();await missingAck(x);
 x.time(22);x.e.OnGameModeEnding();await x.step(6);
 x.time(2699.5,.5);x.e.OnGameModeEnding();await x.step(8);
 assert.deepEqual(x.snap(),['closed','observed',6,1,1]);
});
await test('current round true zero-ticket End survives prior unacknowledged End',async()=>{
 const x=await fixture();await missingAck(x);
 x.time(22);x.e.OnGameModeEnding();await x.step(6);
 x.run('tickets.setScore(team(1),0)');x.e.OnGameModeEnding();await x.step(8);
 assert.deepEqual(x.snap(),['closed','observed',6,1,1]);
});
await test('current script-owned ending still calls engine once without notification',async()=>{
 const x=await fixture();await missingAck(x);
 x.e.OnGameModeEnding();x.e.OnGameModeEnding();
 x.run('tickets.setScore(team(1),0)');await x.step(240);
 assert.deepEqual(x.snap(),['closed','returned',8,1,2]);
});
await test('forced engine End without unresolved predecessor remains accepted',async()=>{
 const x=await fixture();x.time(915);x.e.OnGameModeEnding();await x.step(6);
 assert.deepEqual(x.snap(),['closed','observed',2,0,0]);
});
await test('acknowledged predecessor late duplicate is not a new-round End',async()=>{
 const x=await fixture();x.e.OnGameModeEnding();void x.e.OnGameModeStarted();
 await x.advance(0,22*20);assert.deepEqual(x.snap(),['live','none',4,1,0]);
 x.e.OnGameModeEnding();x.e.OnGameModeEnding();await x.advance(22,40);
 assert.deepEqual(x.snap(),['live','none',4,1,0]);
});
await test('late End plus duplicate Start with old clock cannot reinitialize',async()=>{
 const x=await fixture();await missingAck(x);x.e.OnGameModeEnding();
 void x.e.OnGameModeStarted();void x.e.OnGameModeStarted();await expectLive(x,22);
});
for(const invalid of [-1,NaN,0]) await test('an anomalous remaining '+invalid+' does not certify an ambiguous End',async()=>{
 const x=await fixture();await missingAck(x);
 const get=x.sdk.GetMatchTimeRemaining;x.sdk.GetMatchTimeRemaining=()=>invalid;
 x.e.OnGameModeEnding();x.sdk.GetMatchTimeRemaining=get;await expectLive(x,22);
});
await test('forced engine End followed by coherent Start resets, without reissuing End',async()=>{
 const x=await fixture();await missingAck(x,45);x.e.OnGameModeEnding();
 await x.advance(45,40);assert.deepEqual(x.snap(),['live','none',6,1,1]);
 void x.e.OnGameModeStarted();await x.advance(0,500);
 assert.deepEqual(x.snap(),['live','none',8,2,1]);
});
await test('old End during the current script ending presentation does not preempt engine end',async()=>{
 const x=await fixture();await missingAck(x);
 x.run('tickets.setScore(team(1),0)');await x.step(1);
 assert.deepEqual(x.snap(),['closed','effects',8,1,1]);
 x.e.OnGameModeEnding();x.e.OnGameModeEnding();await x.step(240);
 assert.deepEqual(x.snap(),['closed','returned',8,1,2]);
});
await test('guard remains in later generations after a valid end acknowledged',async()=>{
 const x=await fixture();await missingAck(x);
 x.time(2699.5,.5);x.e.OnGameModeEnding();await x.step(6);
 void x.e.OnGameModeStarted();await x.advance(0,22*20);
 assert.deepEqual(x.snap(),['live','none',8,2,1]);
 x.e.OnGameModeEnding();x.e.OnGameModeEnding();await x.advance(22,40);
 assert.deepEqual(x.snap(),['live','none',8,2,1]);
});
await test('real reset during old finishing never sends the old End command into the fresh engine round',async()=>{
 const x=await fixture();await missingAck(x,48);
 x.run('tickets.setScore(team(1),0)');await x.step(1);
 assert.deepEqual(x.snap(),['closed','effects',8,1,1]);
 x.e.OnGameModeEnding();void x.e.OnGameModeStarted();
 await x.advance(0,500);
 assert.deepEqual(x.snap(),['live','none',10,2,1]);
});
await test('64 reproducible no-reset stale-End interleavings stay Live',async()=>{
 const x=await fixture();await missingAck(x);
 let seed=0xc001d00d;
 const next=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0);
 for(let i=0;i<64;i++){
   const t=25+3*i;x.time(t);
   const real=x.sdk.GetMatchTimeRemaining,q=next()%5;
   if(q===0)x.sdk.GetMatchTimeRemaining=()=>0;
   if(q===1)x.sdk.GetMatchTimeRemaining=()=>-1;
   if(q===2)x.sdk.GetMatchTimeRemaining=()=>{throw Error('transient')};
   if(next()%2)void x.e.OnGameModeStarted();
   for(let j=0,n=1+next()%4;j<n;j++)x.e.OnGameModeEnding();
   if(next()%2)void x.e.OnGameModeStarted();
   x.sdk.GetMatchTimeRemaining=real;
   await x.advance(t,10);
   assert.deepEqual(x.snap(),['live','none',6,1,1], 'interleave '+i);
 }
});
console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
