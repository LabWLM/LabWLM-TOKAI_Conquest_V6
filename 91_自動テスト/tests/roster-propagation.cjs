'use strict';
const fs0=require('node:fs'),assert=require('node:assert/strict');
const helper=fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0]
.replace("fs.readFileSync('script.ts','utf8')","fs.readFileSync(process.argv[2] || 'script.ts','utf8')");
eval(helper+`
(async()=>{
let cases=0,fail=0;
async function test(label,f){cases++;try{await f();console.log('PASS '+label)}catch(e){fail++;console.log('FAIL '+label+' '+e.message)}}
async function live() {
  const x=await match(),{m,sdk,e,run}=x;let frame=0, queue=[], switches=[];
  sdk.Wait=t=>new Promise(r=>queue.push([frame+Math.max(1,Math.ceil(t*20)),r]));
  sdk.EnableAllPlayerDeploy=b=>{switches.push(b);m.gate=b};
  const set=t=>{m.t=t;m.time=2700-t};
  const step=async(n,clock)=>{for(let i=0;i<n;i++){frame++;if(clock)set(clock(i));
    for(const [f,r] of queue.splice(0))if(f<=frame)r();else queue.push([f,r]);
    e.OngoingGlobal();await flush();
  }};
  assert.equal(run('opening.phase'),'live');
  await step(20,i=>899+i/20);
  return {...x,set,step,switches};
}
async function player(x,alias,id=71,side=1){
  const p={id,side,ai:false,alive:true};
  x.m.players=[p];x.c[alias]=p;
  const wait=x.sdk.Wait;x.sdk.Wait=()=>undefined;await x.e.OnPlayerJoinGame(p);x.e.OnPlayerDeployed(p);await flush();x.sdk.Wait=wait;
  assert.equal(x.run('playerScores.life('+alias+')?.player === '+alias),true);
  return p;
}
async function kill(x,p){
  p.alive=false;void x.e.OnPlayerDied(p);x.e.OnPlayerUndeploy(p);await flush();
}
for(const mode of ['poll-promotes-both','deploy-before-poll','recover-equality'])await test('real B Join after roster propagation / '+mode,async()=>{
  const x=await live(),{m,e,sdk,step,run,c}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');
  const b={id:71,side:2,ai:false,alive:true};c.b=b;
  const eq=sdk.Equals;
  if(mode==='recover-equality'){
    m.players=[b];
    sdk.Equals=(p,q)=>{if((p===a&&q===b)||(p===b&&q===a))throw Error('pair unresolved');return eq(p,q)};
  }
  await e.OnPlayerJoinGame(b);
  if(mode!=='deploy-before-poll')e.OnPlayerDeployed(b);
  assert.equal(run('playerScores.life(a)?.player === a'),true,'A still current until B is authorized');
  m.players=[b];sdk.Equals=eq;
  if(mode==='deploy-before-poll')e.OnPlayerDeployed(b);
  await step(30,i=>901+i/20);
  assert.equal(run('openingJoins.get(71)?.p === b'),true,'genuine delayed Join must not be lost');
  assert.equal(run('playerScores.life(b)?.player === b'),true);
  await kill(x,b);assert.equal(m.s2,1499);
});
console.log(JSON.stringify({cases,fail}));if(fail)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1});
`);
