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
 const {m,sdk,e,run,p}=await match();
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
 return {e,m,sdk,run,time,step,advance,snap,p};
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
await test('old player death and release while fresh reset is plausible must not write tickets',async()=>{
 const x=await fixture();await missingAck(x,45);const {p,m,e}=x;
 m.players=[p];p.alive=true;e.OnPlayerDeployed(p);await flush();
 x.e.OnGameModeEnding();void x.e.OnGameModeStarted();
 x.time(0);await x.step();assert.equal(x.snap()[2],6);
 const before=m.count.SetGameModeScore||0;
 p.alive=false;void e.OnPlayerDied(p,p,'normal');e.OnPlayerUndeploy(p);await flush();
 assert.equal(m.count.SetGameModeScore||0,before);
 await x.advance(0,500);assert.deepEqual(x.snap(),['live','none',8,2,1]);
});
await test('a transient reset sample rebounds to the old running clock and replays death exactly once',async()=>{
 const x=await fixture();await missingAck(x,45);const {p,m,e}=x;
 m.players=[p];p.alive=true;e.OnPlayerDeployed(p);await flush();
 e.OnGameModeEnding();void e.OnGameModeStarted();
 x.time(0);await x.step();
 const writes=m.count.SetGameModeScore||0, prior=m.s1;
 p.alive=false;void e.OnPlayerDied(p,p,'normal');e.OnPlayerUndeploy(p);e.OnPlayerUndeploy(p);await flush();
 assert.equal(m.count.SetGameModeScore||0,writes);
 await x.advance(45,80);
 assert.equal(m.count.SetGameModeScore,writes+1);
 assert.equal(m.s1,prior-1);
 assert.deepEqual(x.snap(),['live','none',6,1,1]);
});
await test('callbacks before the first global reset poll cannot write old tickets',async()=>{
 const x=await fixture();await missingAck(x,45);const {p,m,e}=x;
 m.players=[p];p.alive=true;e.OnPlayerDeployed(p);await flush();
 e.OnGameModeEnding();void e.OnGameModeStarted();
 x.time(0);
 const writes=m.count.SetGameModeScore||0;
 p.alive=false;void e.OnPlayerDied(p,p,'normal');e.OnPlayerUndeploy(p);await flush();
 assert.equal(m.count.SetGameModeScore||0,writes);
 await x.advance(0,500);
 assert.deepEqual(x.snap(),['live','none',8,2,1]);
});
await test('old duplicate End at first plausible reset cannot misread reset ticket zero as old expiry',async()=>{
 const x=await fixture();await missingAck(x,54);const {e,sdk}=x;
 e.OnGameModeEnding();void e.OnGameModeStarted();x.time(0);
 await x.step(1);
 const get=sdk.GetVariable;
 sdk.GetVariable=k=>k==='team1:2'?0:get(k);
 e.OnGameModeEnding();e.OnGameModeEnding();
 sdk.GetVariable=get;
 assert.deepEqual(x.snap(),['live','none',6,1,1]);
 await x.advance(0,500);
 assert.deepEqual(x.snap(),['live','none',8,2,1]);
});
console.log(JSON.stringify({total,failed}));if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
