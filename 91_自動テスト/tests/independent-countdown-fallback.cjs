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
async function fixture(observeOld=true) {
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
 const snap=()=>[run('opening.phase'),run('endingStage'),m.count.SetGameModeInitialScore,enables,ends];
 if(observeOld)await advance(899,20);else time(900);
 return {e,m,sdk,run,time,step,advance,snap};
}
async function missingAck(x,openingSeconds=22) {
 x.run('tickets.setScore(team(1),0)');await x.step(240);
 assert.deepEqual(x.snap(),['closed','returned',2,0,1]);
 void x.e.OnGameModeStarted();await x.advance(0,openingSeconds*20);
 assert.equal(x.snap()[2],4);
}
async function expectLive(x,oldEndClock) {
 await x.advance(oldEndClock,40);
 assert.deepEqual(x.snap(),['live','none',4,1,1]);
}
for(const remaining of [1800,0,2700,NaN]) await test('no old elapsed fallback, observed old remaining '+remaining,async()=>{
 const x=await fixture(false),{e,sdk}=x;
 const oldNow=sdk.GetMatchTimeElapsed,oldRemaining=sdk.GetMatchTimeRemaining;
 sdk.GetMatchTimeElapsed=()=>{throw Error('no old elapsed')};
 sdk.GetMatchTimeRemaining=()=>remaining;e.OnGameModeEnding();
 sdk.GetMatchTimeElapsed=oldNow;sdk.GetMatchTimeRemaining=oldRemaining;
 void e.OnGameModeStarted();x.time(0);
 await x.step(5);assert.deepEqual(x.snap(),['closed','observed',2,0,0]);
 await x.step(580);
 if(remaining===1800)assert.deepEqual(x.snap(),['live','none',4,1,0]);
 else assert.deepEqual(x.snap(),['closed','observed',2,0,0]);
});
console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
