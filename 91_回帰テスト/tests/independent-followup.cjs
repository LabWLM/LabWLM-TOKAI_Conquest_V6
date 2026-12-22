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
for(const mode of ['current-roster','one-miss','throw','old-handle-valid','duplicate-old-leave'])
await test('new life still costs one ticket / '+mode,async()=>{
  const x=await live(),{m,e,sdk,step}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');m.players=[];
  a.invalid=mode!=='old-handle-valid';
  const b=await player(x,'b');
  const restoreRoster=sdk.AllPlayers,restoreGet=sdk.GetAllPlayers;
  if(mode==='one-miss') m.players=[];
  if(mode==='throw') sdk.AllPlayers=sdk.GetAllPlayers=()=>{throw Error('transient roster unavailable')};
  e.OnPlayerLeaveGame(71);
  if(mode==='duplicate-old-leave')e.OnPlayerLeaveGame(71);
  sdk.AllPlayers=restoreRoster;sdk.GetAllPlayers=restoreGet;m.players=[b];
  await step(16,i=>901+i/20);
  await kill(x,b);
  assert.equal(m.s1,1499);
  await kill(x,b);
  assert.equal(m.s1,1499,'duplicate charge');
});
for(const age of ['invalid','valid-but-absent']) await test('genuine departure with stale roster eventually releases the old life / '+age,async()=>{
  const x=await live(),{m,e,run,step,sdk}=x;sdk.Wait=()=>undefined;
  const b=await player(x,'b');e.OnPlayerLeaveGame(71);await step(2,i=>901+i/20);
  m.players=[];b.invalid=age==='invalid';
  await step(120,i=>902+i/20);
  assert.equal(run('playerScores.lives.has(71)'),false);
  assert.equal(m.s1,1500);
  const replacement=await player(x,'replacement');
  await kill(x,replacement);assert.equal(m.s1,1499);
});
for(const window of [6,15])await test('live duplicate Start and paired frozen clock x'+window,async()=>{
  const x=await live(),{m,e,run,step,switches}=x;
  x.equalScores(1234);
  const before=m.count.SetGameModeInitialScore;const count=switches.length;
  void e.OnGameModeStarted();void e.OnGameModeStarted();
  await step(window,()=>0);
  await step(120,i=>900+i/20);
  assert.deepEqual([m.s1,m.s2,m.count.SetGameModeInitialScore,switches.length,run('opening.phase')],[1234,1234,before,count,'live']);
});
for(const first of [31,45,95])await test('independent End then Start and first valid clock at '+first,async()=>{
  const x=await live(),{m,e,run,set,step,switches}=x;
  const before=m.count.SetGameModeInitialScore;const count=switches.length;
  e.OnGameModeEnding();
  assert.equal(run('opening.phase'),'closed');
  set(NaN);void e.OnGameModeStarted();
  await step(130);
  await step(480,i=>first+i/20);
  assert.deepEqual([m.s1,m.s2,m.count.SetGameModeInitialScore,run('opening.phase'),switches.slice(count).filter(Boolean).length],[1500,1500,before+2,'live',1]);
});
await test('false clock reset, held death callbacks replay exactly once on rebound',async()=>{
  const x=await live(),{m,e,run,set,step,switches}=x;
  const p=await player(x,'p');
  x.equalScores(1234);
  const before=m.count.SetGameModeInitialScore;const count=switches.length;
  void e.OnGameModeStarted();
  await step(5,()=>0);
  await kill(x,p);
  await step(23,()=>0);
  await step(30,i=>900+i/20);
  assert.deepEqual([m.s1,m.s2,m.count.SetGameModeInitialScore,switches.length,run('opening.deferredLifecycle.length')],[1233,1234,before,count,0]);
});
await test('genuine running reset without End from a previously long live round',async()=>{
  const x=await live(),{m,e,run,set,step,switches}=x;
  x.equalScores(1234);
  const before=m.count.SetGameModeInitialScore;const count=switches.length;
  void e.OnGameModeStarted();set(0);
  await step(500,i=>i/20);
  assert.deepEqual([m.s1,m.s2,m.count.SetGameModeInitialScore,run('opening.phase'),switches.slice(count).filter(Boolean).length],[1500,1500,before+2,'live',1]);
});
await test('confirmed closed round holds even with retained coherent old clock',async()=>{
  const x=await live(),{m,e,run,step}=x;
  const before=m.count.SetGameModeInitialScore;
  e.OnGameModeEnding();void e.OnGameModeStarted();
  await step(100,()=>899.95);
  assert.deepEqual([m.count.SetGameModeInitialScore,run('opening.phase')],[before,'closed']);
});
await test('confirmed old End allows genuinely paused full countdown to initialize once',async()=>{
  const x=await live(),{m,e,run,step,switches}=x;
  const before=m.count.SetGameModeInitialScore;const count=switches.length;
  e.OnGameModeEnding();void e.OnGameModeStarted();
  await step(440,()=>0);
  assert.deepEqual([m.count.SetGameModeInitialScore,run('opening.phase'),switches.slice(count).filter(Boolean).length],[before+2,'live',1]);
});
await test('short paired roster/lookup lapse over several frames does not erase B',async()=>{
  const x=await live(),{m,e,step,sdk}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');a.invalid=true;
  const b=await player(x,'b');await step(20,i=>901+i/20);
  e.OnPlayerLeaveGame(71);m.players=[];
  await step(5,i=>902+i/20); // 250ms of coarse shared engine staleness
  m.players=[b];await step(28,i=>902.25+i/20);await kill(x,b);
  assert.equal(m.s1,1499);
});
await test('clock above opening window: advancing elapsed but fixed countdown is not proof',async()=>{
  const x=await live(),{m,e,sdk,run,step}=x;
  const before=m.count.SetGameModeInitialScore;
  e.OnGameModeEnding();void e.OnGameModeStarted();
  sdk.GetMatchTimeRemaining=()=>2669;
  await step(14,i=>31+i/20);
  assert.deepEqual([m.count.SetGameModeInitialScore,run('opening.phase')],[before,'closed']);
});
for(const oldEvent of ['join','deploy'])await test('obsolete '+oldEvent+' with current roster B does not overwrite B',async()=>{
  const x=await live(),{m,e,c,run,step,sdk}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');
  const b=await player(x,'b');
  sdk.GetPlayer=id=>m.players.find(p=>p.id===id);
  if(oldEvent==='join')await e.OnPlayerJoinGame(a);
  else e.OnPlayerDeployed(a);
  await step(30,i=>901+i/20);
  assert.equal(run('playerScores.life(b)?.player===b'),true);
  await kill(x,b);assert.equal(m.s1,1499);
});
await test('LIVE false startup with moving elapsed but parked remaining does not initialize',async()=>{
  const x=await live(),{m,e,sdk,run,step,switches}=x;
  x.equalScores(1234);
  const before=m.count.SetGameModeInitialScore;const count=switches.length;
  const saved=sdk.GetMatchTimeRemaining;
  void e.OnGameModeStarted();sdk.GetMatchTimeRemaining=()=>2700;
  await step(16,i=>i/20);
  sdk.GetMatchTimeRemaining=saved;await step(100,i=>900+i/20);
  assert.deepEqual([m.s1,m.s2,m.count.SetGameModeInitialScore,switches.length,run('opening.phase')],[1234,1234,before,count,'live']);
});
await test('explicit Deploy with new roster processes queued Join first, without waiting for poll',async()=>{
  const x=await live(),{m,e,c,run,sdk}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');
  const b={id:71,side:1,ai:false,alive:true};c.b=b;
  sdk.GetPlayer=id=>m.players.find(p=>p.id===id);
  await e.OnPlayerJoinGame(b);
  m.players=[b];
  e.OnPlayerDeployed(b);await flush();
  assert.equal(run('openingJoins.get(71)?.p===b'),true);
  assert.equal(run('playerScores.life(b)?.player===b'),true);
  await kill(x,b);assert.equal(m.s1,1499);
});
for(const order of ['DU','UD'])await test('new occupant loses exactly one ticket when lifecycle beats roster propagation '+order,async()=>{
  const x=await live(),{m,e,c,run,sdk,step}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');
  const b={id:71,side:1,ai:false,alive:true};c.b=b;
  sdk.GetPlayer=id=>m.players.find(p=>p.id===id);
  await e.OnPlayerJoinGame(b);
  e.OnPlayerDeployed(b);
  b.alive=false;
  for(const event of order) {
    if(event==='D')void e.OnPlayerDied(b);
    else e.OnPlayerUndeploy(b);
  }
  await flush();
  m.players=[b];a.invalid=true;
  await step(30,i=>901+i/20);
  assert.equal(run('openingJoins.get(71)?.p===b'),true);
  assert.equal(m.s1,1499);
  await kill(x,b);assert.equal(m.s1,1499);
});
await test('a stale pending Leave adds at most 22 roster reads over 200 LIVE polls',async()=>{
  const counts=[];
  for(const pending of [false,true]){
    const x=await live(),{m,e,sdk,step}=x;sdk.Wait=()=>undefined;
    const a=await player(x,'a');a.invalid=true;
    const b=await player(x,'b');
    sdk.GetPlayer=id=>m.players.find(p=>p.id===id);
    if(pending)e.OnPlayerLeaveGame(71);
    const before=m.count.GetAllPlayers||0;
    await step(200,i=>901+i/20);
    counts.push((m.count.GetAllPlayers||0)-before);
  }
  assert.ok(counts[1]-counts[0]<=22,'extra reads '+(counts[1]-counts[0]));
});
await test('obsolete Died does not clear live replacement RuntimeSoldierAvailable flag',async()=>{
  const x=await live(),{m,e,c,run,sdk}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');
  const b=await player(x,'b');
  sdk.GetPlayer=id=>m.players.find(p=>p.id===id);
  assert.equal(run('mod.GetVariable(mod.ObjectVariable(b, RuntimeSoldierAvailablePlayerVar))'),true);
  a.alive=false;void e.OnPlayerDied(a);await flush();
  assert.equal(run('mod.GetVariable(mod.ObjectVariable(b, RuntimeSoldierAvailablePlayerVar))'),true);
  await kill(x,b);assert.equal(m.s1,1499);
});
await test('obsolete Revived does not mark downed replacement as active or cancel its debt',async()=>{
  const x=await live(),{m,e,run,sdk}=x;sdk.Wait=()=>undefined;
  const a=await player(x,'a');
  const b=await player(x,'b');
  const medic={id:72,side:1,ai:false,alive:true};m.players=[b,medic];
  sdk.GetPlayer=id=>m.players.find(p=>p.id===id);
  b.alive=false;await e.OnPlayerDied(b);
  assert.equal(run('mod.GetVariable(mod.ObjectVariable(b, RuntimeSoldierAvailablePlayerVar))'),false);
  e.OnRevived(a,medic);await flush();
  assert.equal(run('mod.GetVariable(mod.ObjectVariable(b, RuntimeSoldierAvailablePlayerVar))'),false);
  e.OnPlayerUndeploy(b);await flush();assert.equal(m.s1,1499);
});
console.log(JSON.stringify({cases,fail}));if(fail)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
`);
