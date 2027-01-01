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
await test('single SDK elapsed read failure on stable Live frame does not escape or end round',async()=>{
 const x=await fixture();
 const get=x.sdk.GetMatchTimeElapsed;x.sdk.GetMatchTimeElapsed=()=>{throw Error('simulated elapsed outage')};
 await x.step(1);x.sdk.GetMatchTimeElapsed=get;
 await x.advance(900,40);
 assert.deepEqual(x.snap(),['live','none',2,0,0]);
});
await test('real zero-ticket ending survives a failed elapsed read without escaping handler',async()=>{
 const x=await fixture();
 x.run('tickets.setScore(team(1),0)');
 const get=x.sdk.GetMatchTimeElapsed;x.sdk.GetMatchTimeElapsed=()=>{throw Error('simulated elapsed outage')};
 await x.step(1);x.sdk.GetMatchTimeElapsed=get;
 await x.step(240);
 assert.deepEqual(x.snap(),['closed','returned',4,0,1]);
});
console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
