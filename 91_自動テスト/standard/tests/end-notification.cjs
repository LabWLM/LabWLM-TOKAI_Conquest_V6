'use strict';
// Execute from package root with Node.js 24. Tests exported engine callbacks.
const fs0=require('node:fs'), assert=require('node:assert/strict');
const sdkHelper=fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0]
 .replace("fs.readFileSync('script.ts','utf8')","fs.readFileSync(process.argv[2] || 'script.ts','utf8')");
eval(sdkHelper + `
(async()=>{
let tests=0,failures=0;
async function check(name,fn){tests++;try{await fn();console.log('PASS '+name)}catch(e){failures++;console.log('FAIL '+name+' '+e.message)}}
async function rig(priorAcknowledged=false, secondAt=25, hook=()=>{}) {
 const {m,sdk,e,run}=await match();let f=0,wait=[],open=0,ends=0;const effects=[];
 sdk.EnableAllPlayerDeploy=on=>{if(on)open++;m.gate=on};
 sdk.EndGameMode=()=>{ends++};
 sdk.SetCameraTypeForAll=()=>effects.push(['camera',m.t]);
 sdk.Wait=t=>new Promise(cb=>wait.push([f+Math.ceil(t*20),cb]));
 const set=(t,left=2700-t)=>{m.t=t;m.time=left};
 const poll=async(n=1,clock=()=>{})=>{for(let i=0;i<n;i++){f++;clock(i);for(const [at,cb] of wait.splice(0))if(at<=f)cb();else wait.push([at,cb]);e.OngoingGlobal();await flush()}};
 const tick=(n,t)=>poll(n,i=>set(t+i/20));
 const phase=()=>run('opening.phase');
 const stage=()=>run('endingStage');
 // Two writes at each opening and two more per script-owned non-draw end.
 const counts=()=>[m.count.SetGameModeInitialScore,open,ends];
 const live=(scores=6,deploy=1,ended=1)=>assert.deepEqual([phase(),...counts()],['live',scores,deploy,ended]);
 const start=()=>{void e.OnGameModeStarted()};
 const end=(n=1)=>{for(let i=0;i<n;i++)e.OnGameModeEnding()};
 await tick(10,900);run('tickets.setScore(team(1),0)');await poll(150);
 assert.equal(ends,1);
 if(priorAcknowledged)end();
 start();
 await tick(Math.floor(secondAt*20),0);
 await hook({m,sdk,e,poll,set,start,end,run,phase});
 return {m,sdk,e,run,poll,tick,set,start,end,live,stage,phase,counts, effects};
}
for(const ack of [false,true])for(const time of [22,155]) await check('late/duplicate End after previous acknowledged='+ack+' : '+time+'s',async()=>{
 const x=await rig(ack);x.set(time);x.end(4);await x.poll(4);x.live()
});
await check('duplicate End during reused shuffle does not abort initialization',async()=>{
 const x=await rig(false,3);assert.equal(x.phase(),'shuffle');x.end(3);await x.tick(500,3);x.live()
});
for(const bad of ['throw','zero','negative','NaN','one-ticket-read-throws'])await check('bad ending reads: '+bad,async()=>{
 const x=await rig();const {m,sdk}=x, old=sdk.GetMatchTimeRemaining;
 if(bad==='one-ticket-read-throws') {
   const get=sdk.GetVariable;sdk.GetVariable=k=>{if(k==='team1:2')throw Error('team1 read');return get(k)};
   x.end(3);sdk.GetVariable=get;
 } else {
   sdk.GetMatchTimeRemaining=()=>{
     if(bad==='throw')throw Error('remaining read');
     return bad==='zero'?0:bad==='negative'?-99:NaN
   };
   x.end(3);sdk.GetMatchTimeRemaining=old;
 }
 await x.poll(4);x.live()
});
await check('independent depleted T2 confirms local ending despite unreadable T1',async()=>{
 const x=await rig();const {sdk}=x,get=sdk.GetVariable;
 x.run('tickets.setScore(team(2),0)');sdk.GetVariable=k=>{if(k==='team1:2')throw Error('team1 read');return get(k)};
 x.end();sdk.GetVariable=get;assert.equal(x.phase(),'closed');assert.equal(x.stage(),'observed')
});
await check('credible current expiry with real elapsed is accepted',async()=>{
 const x=await rig();x.set(2699.8,.2);x.end(3);assert.equal(x.phase(),'closed');assert.equal(x.stage(),'observed');assert.deepEqual(x.counts(),[6,1,1])
});
await check('natural script ending still happens after a stale pending event',async()=>{
 const x=await rig();x.end(3);x.live();x.run('tickets.setScore(team(1),0)');await x.poll();
 assert.equal(x.stage(),'effects');x.end(5);assert.equal(x.stage(),'effects');await x.poll(150);
 assert.equal(x.stage(),'returned');assert.deepEqual(x.counts(),[8,1,2]);x.end(3);assert.equal(x.stage(),'observed')
});
await check('externally forced end needs matching Start and independently confirmed reset',async()=>{
 const x=await rig();await x.tick(21,600);x.end(4);await x.poll(60);x.live();
 x.start();x.start();await x.poll(60);x.live();
 x.set(0,2100);await x.poll(20);x.live();x.set(601);await x.poll(2);x.live();
 x.set(0);await x.poll(1);assert.deepEqual(x.counts(),[6,1,1]);x.set(601);await x.poll(2);x.live();
 await x.tick(510,0);x.live(8,2,1)
});
await check('externally forced End after current Start still needs reset',async()=>{
 const x=await rig();await x.tick(21,600);x.start();x.end();await x.poll(4);x.live();await x.tick(510,0);x.live(8,2,1)
});
await check('old presentation timer cannot end newly running engine round',async()=>{
 const x=await rig();await x.tick(11,600);x.run('tickets.setScore(team(1),0)');await x.poll(1);
 assert.equal(x.stage(),'effects');x.end();x.start();await x.tick(510,0);x.live(10,2,1)
});
await check('early Start on the still-running old clock does not cancel natural dispatch',async()=>{
 const x=await rig();await x.tick(21,600);x.run('tickets.setScore(team(1),0)');await x.poll();
 assert.equal(x.stage(),'effects');x.start();await x.poll(160);assert.equal(x.stage(),'returned');
 assert.deepEqual(x.counts(),[8,1,2])
});
await check('first closing round: fresh Start and reset outrun scheduled End without acknowledgement',async()=>{
 const {m,sdk,e,run}=await match();let polls=0,w=[],ends=0;
 sdk.EndGameMode=()=>ends++;
 sdk.Wait=t=>new Promise(cb=>w.push([polls+Math.ceil(20*t),cb]));
 const tick=async(t)=>{polls++;m.t=t;m.time=2700-t;for(const [at,cb] of w.splice(0))if(at<=polls)cb();else w.push([at,cb]);e.OngoingGlobal();await flush()};
 await tick(900);run('tickets.setScore(team(1),0)');await tick(900.1);
 assert.equal(run('endingStage'),'effects');void e.OnGameModeStarted();
 for(let k=0;k<510;k++)await tick(k/20);
 assert.equal(run('opening.phase'),'live');assert.equal(m.count.SetGameModeInitialScore,6);assert.equal(ends,0)
});
console.log(JSON.stringify({tests,failures}));if(failures)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1});
`);
