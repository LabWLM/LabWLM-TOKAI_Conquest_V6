'use strict';
// Run from the package root with Node.js 24. Tests the real exported callbacks
// plus the SDK mock accompanying the package. Uses independent wall/engine clocks.
const fs0 = require('node:fs'), assert = require('node:assert/strict');
const helper = fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0];
eval(helper + `
(async()=>{
let total=0, failed=0;
async function trial(name, fn) {
  total++; try { await fn(); console.log('PASS '+name) }
  catch(e){failed++; console.log('FAIL '+name+' '+(e.stack||e))}
}
async function fixture() {
 const {m,sdk,e,run}=await match();
 let frame=0, queued=[], enables=0, ends=0, camera=0;
 sdk.EnableAllPlayerDeploy=on=>{if(on)enables++;m.gate=on};
 sdk.EndGameMode=()=>{ends++};
 sdk.SetCameraTypeForAll=()=>{camera++};
 sdk.Wait=t=>new Promise(r=>queued.push([frame+Math.max(1,Math.ceil(t*20)),r]));
 const step=async(n=1, clock=()=>{})=>{
    for(let i=0;i<n;i++){frame++;clock(i);
      for(const [due,f] of queued.splice(0))if(due<=frame)f();else queued.push([due,f]);
      e.OngoingGlobal();await flush();
    }
 };
 const init=()=>m.count.SetGameModeInitialScore;
 const phase=()=>run('opening.phase');
 const held=()=>assert.deepEqual([phase(),init(),enables],['closed',2,0]);
 const opened=(writes=4)=>assert.deepEqual([phase(),init(),enables],['live',writes,1]);
 const set=t=>{m.t=t;m.time=2700-t};
 const stepTime=(n,start)=>step(n,i=>set(start+i/20));
 const old=async(t=900)=>{await stepTime(16,t-.75)};
 const next=async(t=0,n=560,writes=4)=>{await stepTime(n,t);opened(writes)};
 return {m,sdk,e,run,step,stepTime,held,opened,old,next,set,init,enables:()=>enables,ends:()=>ends,camera:()=>camera,phase};
}
for(const label of ['invalid-end','zero-end','quarter-second-jitter','transient-reset','new-clock-errors','normal']) await trial(label,async()=>{
 const x=await fixture(),{m,sdk,e,step,set,held,next,old}=x;
 await old();
 const read=()=>m.t;
 if(label==='invalid-end')sdk.GetMatchTimeElapsed=()=>{throw Error('old clock unavailable')};
 if(label==='zero-end')sdk.GetMatchTimeElapsed=()=>0;
 e.OnGameModeEnding();sdk.GetMatchTimeElapsed=read;
 if(label==='quarter-second-jitter')set(899.75);
 if(label==='transient-reset')set(0);
 if(label==='new-clock-errors')sdk.GetMatchTimeElapsed=()=>{throw Error('new clock unavailable')};
 void e.OnGameModeStarted();void e.OnGameModeStarted();await step(1);
 if(label==='transient-reset')set(900);
 await step(460);
 held();sdk.GetMatchTimeElapsed=read;await next();
 void e.OnGameModeStarted();await step(100);x.opened();
});
await trial('clock reset without Start stays closed',async()=>{
 const x=await fixture();await x.old();x.e.OnGameModeEnding();await x.stepTime(240,0);x.held();
});
await trial('stale ending-effects continuation cannot write after new start',async()=>{
 const x=await fixture();await x.old();
 x.run('tickets.setScore(team(1),0)');
 await x.step(); // enters end effects and suspends at Wait(1)
 assert.equal(x.phase(),'closed');
 x.e.OnGameModeEnding();void x.e.OnGameModeStarted();
 // Supply a reset before the old effect continuation is due.
 assert.equal(x.init(),4); // Both zero-basis writes must precede the new opening.
 await x.next(0,560,6);assert.equal(x.ends(),0);assert.equal(x.camera(),0);
});
await trial('new elapsed and remaining both reset, but clock is paused',async()=>{
 const x=await fixture();await x.old();
 x.e.OnGameModeEnding();void x.e.OnGameModeStarted();await x.step(20);x.held();
 x.set(0);await x.step(720);x.opened();
});
await trial('low elapsed with old remaining is not a reset',async()=>{
 const x=await fixture();await x.old();
 x.e.OnGameModeEnding();x.m.t=0;void x.e.OnGameModeStarted();
 await x.step(160);x.held();await x.next();
});
await trial('low advancing elapsed with a stale opposing clock is not a reset',async()=>{
 const x=await fixture();await x.old();
 x.e.OnGameModeEnding();void x.e.OnGameModeStarted();
 await x.step(120,i=>{x.m.t=i/20;x.m.time=1799.95});
 x.held();await x.next();
});
await trial('overfull combined clock pair does not establish a reset',async()=>{
 const x=await fixture();await x.old();x.e.OnGameModeEnding();
 x.m.t=25;x.m.time=2700;void x.e.OnGameModeStarted();
 await x.step(140);x.held();await x.next();
});
await trial('unknown old remaining with meaningful old elapsed recovers once coherent fresh time progresses',async()=>{
 const x=await fixture();await x.old();
 x.sdk.GetMatchTimeRemaining=()=>{throw Error('old countdown offline')};
 x.e.OnGameModeEnding();x.sdk.GetMatchTimeRemaining=()=>x.m.time;
 void x.e.OnGameModeStarted();await x.step(40);x.held();await x.next();
});
await trial('short match with distinguishable reset',async()=>{
 const x=await fixture();await x.old(2);x.e.OnGameModeEnding();
 void x.e.OnGameModeStarted();await x.step(40);x.held();await x.next();
});
await trial('ten repeated same-map epoch transitions',async()=>{
 const x=await fixture();
 for(let i=0;i<10;i++){
   await x.old(90+i);
   // This fixture models externally forced positive-ticket endings: only the
   // first in-process round can attribute this bare event; later ones await reset.
   x.e.OnGameModeEnding();x.e.OnGameModeEnding();
   void x.e.OnGameModeStarted();void x.e.OnGameModeStarted();
   await x.step(80);
   assert.deepEqual([x.phase(),x.init(),x.enables()],[i===0?'closed':'live',2+2*i,i]);
   await x.stepTime(560,0);
   assert.deepEqual([x.phase(),x.init(),x.enables()],['live',4+2*i,i+1]);
 }
});
// Untagged engine Ending is not the same as an old script continuation.
for(const elapsed of [5,22]){
 const x=await fixture();await x.old();x.run('tickets.setScore(team(1),0)');await x.step(240);
 assert.equal(x.ends(),1,'simulated prior end command');
 void x.e.OnGameModeStarted();await x.stepTime(elapsed*20,0);
 const prior=x.phase();x.e.OnGameModeEnding();await flush();
 console.log('OBS untagged Ending after unacknowledged previous end',JSON.stringify({elapsed,prior,after:x.phase(),currentScoreInit:x.init()}));
}
console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
