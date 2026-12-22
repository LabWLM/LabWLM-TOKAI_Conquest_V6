'use strict';
const fs0=require('node:fs'), assert=require('node:assert/strict');
const helper=fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0]
 .replace("fs.readFileSync('script.ts','utf8')","fs.readFileSync(process.argv[2] || 'script.ts','utf8')");
eval(helper+`
(async()=>{
let cases=0,failed=0;
async function test(name,fn){cases++;try{await fn();console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+' '+e.message)}}
async function fixture(){
 const {m,sdk,e,run,c}=await match();let frame=0,wait=[];
 const wallDelay=t=>new Promise(cb=>wait.push([frame+Math.max(1,Math.ceil(t*20)),cb]));
 sdk.Wait=wallDelay;
 const time=(t,left=2700-t)=>{m.t=t;m.time=left};
 const step=async(n=1,start=undefined)=>{for(let i=0;i<n;i++){frame++;if(start!==undefined)time(start+i/20);
 for(const [at,cb] of wait.splice(0))if(at<=frame)cb();else wait.push([at,cb]);e.OngoingGlobal();await flush()}};
 await step(20,899);e.OnGameModeEnding();void e.OnGameModeStarted();await step(480,0);
 assert.equal(run('opening.phase'),'live');await step(20,599);
 e.OnGameModeEnding(); // ambiguous delayed End while this round is healthy
 sdk.Wait=()=>undefined;
 return {m,sdk,e,run,c,time,step}
}
for(const kind of ['leave-before-new-life','leave-rejoin-with-global-witness','release-before-undeploy-lifecycle'])await test(kind,async()=>{
 const x=await fixture(),{m,e,run,c,time,step}=x;
 const old={id:71,side:1,ai:false,alive:true}, replacement={id:71,side:2,ai:false,alive:true};
 m.players=[old];c.old=old;c.replacement=replacement;await e.OnPlayerJoinGame(old);e.OnPlayerDeployed(old);await flush();
 assert.equal(run('playerScores.life(old)?.player===old'),true);
 time(.01);
 if(kind==='leave-rejoin-with-global-witness')await step();
 if(kind==='release-before-undeploy-lifecycle'){old.alive=false;await e.OnPlayerDied(old);e.OnPlayerUndeploy(old);}
 else e.OnPlayerLeaveGame(71);
 time(600.05);m.players=[replacement];
 if(kind==='release-before-undeploy-lifecycle')e.OnPlayerLeaveGame(71);
 void e.OnPlayerJoinGame(replacement);e.OnPlayerDeployed(replacement);
 await step(3);
 assert.equal(run('playerScores.life(replacement)?.player===replacement'),true,'replacement deployment vanished during queued replay');
 assert.equal(run('opening.deferredLifecycle.length'),0);
 if(kind==='release-before-undeploy-lifecycle')assert.deepEqual([m.s1,m.s2],[1499,1500]);
});
console.log(JSON.stringify({cases,failed}));if(failed)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1});
`);
