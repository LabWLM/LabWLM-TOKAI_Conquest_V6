
'use strict';
// Run against the actual recombined Portal upload script; no actual server or game.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const upload=path.resolve('script.ts');
process.env.TYPESCRIPT_PATH='node:module';
const {setup,flush,hash}=require('./sdk.cjs');
const source=fs.readFileSync(upload,'utf8');
const names=[...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''))+'\nObject.assign(exports,{'+names.join(',')+'});');
let total=0,failed=0;
async function check(name,run){
  total++;
  try{const detail=await run();console.log(JSON.stringify({name,pass:true,detail}));}
  catch(err){failed++;console.log(JSON.stringify({name,pass:false,error:String(err),stack:err.stack}));}
}
const row=(id,side,ai=false,alive=false)=>({id,side,ai,alive});
const roster=(a,b,ha,hb)=>[...Array.from({length:a},(_,i)=>row(100+i,1,i>=ha)),...Array.from({length:b},(_,i)=>row(200+i,2,i>=hb))];
function logs(x){
  const entries=[];
  x.c.console.log=line=>{
    const match=String(line).match(/^\[([^\]]+)\] (.*)$/);
    if(match)try{entries.push({tag:match[1],...JSON.parse(match[2])})}catch{}
  };
  return entries;
}
function moves(x){
  const sent=[];
  x.sdk.SetTeam=(p,to)=>{
    assert.equal(p.ai,false,'never move a bot');
    assert([1,2].includes(to),'no Team0');
    assert(x.m.players.filter(q=>q.side===to).length<32,'do not submit known-full destination');
    sent.push({id:p.id,from:p.side,to,t:x.m.t});
    p.side=to;
  };
  return sent;
}
async function match(){
  const x=setup(code),{m,c,run,sdk}=x;
  x.e=c.exports;
  Object.assign(sdk,{GetCapturePoint:id=>m.flags.find(p=>p.id===id),IsValid:v=>v!=null,
    XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2]});
  m.flags.forEach(f=>f.owner=0);
  run('OngoingGlobal_Initialise_Action()'); await x.start(); await flush();
  assert.equal(run('preOpen'),true);
  x.log=logs(x);
  x.m.t=100;
  return x;
}
async function openCase(mode){
  const x=setup(code),{m,run,sdk}=x;
  const entries=logs(x),sent=moves(x);
  m.players=roster(32,32,12,12);
  if(mode==='free'){m.players.splice(m.players.findIndex(q=>q.ai&&q.side===1),1)}
  if(mode==='unknown')m.players.at(-1).side=0;
  if(mode==='invalid')m.players.at(-1).invalid=true;
  if(mode==='duplicate')m.players.at(-1).id=m.players.at(-2).id;
  let vacated=false;
  sdk.Wait=async t=>{
    m.t+=t;
    if(mode==='appears'&&m.t>=15.75&&!vacated){m.players.splice(m.players.findIndex(q=>q.ai&&q.side===1),1);vacated=true;}
  };
  m.t=0;run('let seed=45; Math.random=()=>((seed=seed*16807%2147483647)/2147483647);takeInitialRoster()');
  m.t=15;await run('dispatchInitial(initialEpoch)');run('closeOpening()');
  const summary=entries.find(e=>e.tag==='R35-SHUFFLE');
  assert(summary&&summary.sent===sent.length);
  assert.equal(run('initialSlots.size'),0);
  assert(m.t<=19);
  if(['free','appears'].includes(mode)){
    assert(sent.length>0,mode);
    assert.equal(summary.confirmed,sent.length);
    assert.equal(summary.failed,0);
  }else{
    assert.equal(sent.length,0,mode);
    assert.equal(summary.confirmed,0);
    assert(summary.blocked>0);
  }
  assert.equal(sent.length,new Set(sent.map(s=>s.id)).size);
  return {summary,roster:m.players.length,elapsed:m.t};
}
async function lateCase(mode){
  const x=await match(),{m,e,run,sdk}=x;
  const sent=moves(x),p=row(100,1,false,false);
  m.players=roster(32,32,6,1);
  m.players[0]=p;
  if(mode==='keep'){m.players=roster(32,32,1,6);m.players[0]=p;}
  if(mode==='unknown')p.ai=undefined;
  const queue=[];
  sdk.Wait=t=>new Promise(resolve=>queue.push([m.t+t,resolve]));
  if(mode==='unlockRetry'){
    const original=sdk.EnablePlayerDeploy;let fails=1;
    sdk.EnablePlayerDeploy=(p,on)=>{if(on&&fails-- >0)throw Error('transient unlock');return original(p,on);}
  }
  if(mode==='setException')sdk.SetTeam=(p,to)=>{sent.push({id:p.id,to});throw Error('SDK rejection');};
  let vacated=false;
  const promise=e.OnPlayerJoinGame(p);
  for(let t=100.25;t<=117;t+=.25){
    m.t=t;
    if(['appears','unlockRetry','setException'].includes(mode)&&t>=108&&!vacated){
      m.players.splice(m.players.findIndex(q=>q.ai&&q.side===2),1);vacated=true;
    }
    if(mode==='deployEarly'&&t===102){p.alive=true;e.OnPlayerDeployed(p);}
    for(const [due,res] of queue.splice(0)){if(due<=t+1e-8)res();else queue.push([due,res]);}
    run('lateWatch()');
    await flush();
  }
  await promise;
  assert.equal(run('lateSlots.size'),0,mode);
  assert.equal(run('lateUnlocks.size'),0,mode);
  assert.equal(m.locks.size,0,mode);
  const result=x.log.filter(l=>l.tag==='P3TEAM'&&l.id===p.id&&l.event==='result').at(-1);
  if(mode==='appears'||mode==='unlockRetry'){
    assert.equal(sent.length,1,mode);assert.equal(p.side,2);assert.equal(result?.why,'confirmed');
    assert(x.log.some(l=>l.tag==='P3GATE'&&l.event==='waiting_capacity'));
    if(mode==='unlockRetry')assert(x.log.some(l=>l.tag==='P3GATE'&&l.event==='retry'));
  }else if(mode==='setException'){
    assert.equal(sent.length,1);assert.equal(p.side,1);assert.equal(result?.why,'exception');
  }else {
    assert.equal(sent.length,0,mode);assert.equal(p.side,1);
    if(mode==='full')assert.equal(result?.why,'team_full');
    if(mode==='keep')assert.equal(result?.why,'balance_keep');
    if(mode==='deployEarly')assert.equal(result?.why,'already_deployed');
  }
  return {mode,sent,result,locks:m.locks.size};
}
async function joinGateCase(mode) {
  const x=await match(),{m,e,run,sdk}=x;
  const p=row(93,1),base=roster(20,mode==='full'?32:20,6,2);
  m.players=[...base,p];
  const sent=moves(x),timers=[];
  sdk.Wait=dt=>new Promise(fire=>timers.push({at:m.t+dt,fire}));
  const state=sdk.GetSoldierState,raw=sdk.EnablePlayerDeploy;
  const toggles=[];
  sdk.EnablePlayerDeploy=(actor,allow)=>{toggles.push([actor.id,allow,m.t]);return raw(actor,allow)};
  sdk.GetSoldierState=(actor,key)=>{
    if(actor===p && key==='IsAlive' && (mode==='unavailable'||(mode==='transient'&&m.t<102)))
      throw Error('PlayerNotDeployed');
    return state(actor,key);
  };
  if(mode==='unknownThenHuman')p.ai=undefined;
  if(mode==='aliveBeforeCallback')p.alive=true;
  const job=e.OnPlayerJoinGame(p);
  for(let i=1;i<=68;i++) {
    m.t=100+i*.25;
    if(mode==='unknownThenHuman'&&i===4)p.ai=false;
    if(mode==='deployDuringRead'&&i===5){p.alive=true;e.OnPlayerDeployed(p)}
    for(const q of timers.slice())if(q.at<=m.t+1e-8){timers.splice(timers.indexOf(q),1);q.fire();}
    run('lateWatch()');await flush();
  }
  await job;
  const count=Number(['transient','normal','unknownThenHuman'].includes(mode));
  assert.equal(sent.length,count,mode+' move count');
  assert.equal(run('lateSlots.size+lateUnlocks.size'),0);
  assert.equal(m.locks.size,0);
  if(mode==='aliveBeforeCallback')assert.equal(toggles.length,0);
  else {
    assert.deepEqual(toggles.map(v=>v[1]),[false,true],'gate toggles');
    if(count)assert(sent[0].t<toggles[1][2]);
  }
  const side=p.side;
  if(['normal','unknownThenHuman','transient','full','unavailable'].includes(mode)){
    p.alive=true;e.OnPlayerDeployed(p);await flush();
    const deploy=x.log.find(v=>v.tag==='P3TEAM'&&v.kind==='late'&&v.event==='deploy'&&v.id===p.id);
    assert(deploy,'late first deployment must be observable');
    assert.equal(deploy.actual,side);
    assert.equal(deploy.why,'matched');
    assert.equal(deploy.gate,side);
    const post=()=>x.log.filter(v=>v.tag==='P3POST40'&&v.id===p.id);
    assert.equal(post().length,0,'observation should be delayed');
    if(mode==='full')p.side=3-side; // a real engine override would need reporting only
    if(mode==='unavailable'){p.alive=false;e.OnPlayerUndeploy(p);}
    if(mode==='transient'){p.alive=false;e.OnPlayerUndeploy(p);p.alive=true;e.OnPlayerDeployed(p);}
    for(let n=1;n<=10;n++){
      m.t+=.25;
      for(const q of timers.slice())if(q.at<=m.t+1e-8){timers.splice(timers.indexOf(q),1);q.fire();}
      await flush();
    }
    assert.equal(post().length,['unavailable','transient'].includes(mode)?0:1,'suppress stale followup');
    if(post().length){
      assert.equal(post()[0].deployed,side);
      assert.equal(post()[0].actual,p.side);
      assert.equal(post()[0].result,mode==='full'?'changed':'stable');
    }
  }
  assert.equal(sent.length,count,'no movement on first spawn');
  return {mode,toggles,sent,side};
}
// Several independent arrivals plus SDK lag. A sent move reserves one seat,
// but a single pending request must not stall every other joining player.
async function arrivalWave(from, mode){
  const x=await match(),{m,e,run,sdk}=x,other=3-from;
  const n=mode==='slow'?16:12,joins=Array.from({length:n},(_,i)=>row(300+i,from));
  m.players=[...roster(16,16,4,4),...joins];
  const clocks=[],attempts=[],releases=[];
  const after=(dt,fn)=>clocks.push([m.t+dt,fn]),gate=sdk.EnablePlayerDeploy;
  sdk.EnablePlayerDeploy=(q,on)=>{
    if(on) releases.push({id:q.id,at:m.t,side:q.side});
    gate(q,on);
  };
  sdk.Wait=dt=>new Promise(r=>after(dt,r));
  sdk.SetTeam=(q,to)=>{
    attempts.push({id:q.id,at:m.t,from:q.side,to,locked:m.locks.has(q.id)});
    if(mode==='rejected'&&attempts.length===1)return;
    after(mode==='slow'?1.25:.1,()=>{q.side=to});
  };
  const promises=joins.map(q=>e.OnPlayerJoinGame(q));
  for(let tick=1;tick<=360;tick++){
    m.t=100+tick/20;
    for(const [at,fn] of clocks.splice(0))if(at<=m.t+1e-7)fn();else clocks.push([at,fn]);
    if(tick%5===0)run('lateWatch()');
    await flush();
  }
  await Promise.all(promises);
  const people=[1,2].map(s=>m.players.filter(q=>!q.ai&&q.side===s).length);
  assert.equal(people[0],people[1],mode);
  assert.equal(attempts.length,n/2+Number(mode==='rejected'));
  assert.equal(new Set(attempts.map(q=>q.id)).size,attempts.length);
  assert(attempts.every(a=>a.locked&&a.from===from&&a.to===other&&a.at>=105));
  assert.equal(releases.length,n);assert.equal(new Set(releases.map(q=>q.id)).size,n);
  assert(releases.every(a=>a.at<=115&&joins.find(q=>q.id===a.id).side===a.side));
  assert.equal(run('lateSlots.size+lateUnlocks.size'),0);assert.equal(m.locks.size,0);
  return {n,from,people,attempted:attempts.length,latest:Math.max(...releases.map(r=>r.at))-100};
}
async function classificationGap(mode){
  const x=await match(),{m,e,run,sdk}=x,q=row(90,1),timers=[],toggles=[],sent=moves(x);
  m.players=[q,...roster(15,15,8,2)];
  const gate=sdk.EnablePlayerDeploy;
  sdk.EnablePlayerDeploy=(p,on)=>{toggles.push([on,m.t-100]);gate(p,on)};
  sdk.Wait=dt=>new Promise(resolve=>timers.push([m.t+dt,resolve]));
  q.ai=undefined;
  const join=e.OnPlayerJoinGame(q);
  const held=m.locks.has(q.id);
  for(let i=1;i<=65;i++){
    m.t=100+i*.25;
    if(i===(mode==='slow'?12:4)&&mode!=='unknown')q.ai=mode==='bot';
    if(mode==='early'&&i===1){q.alive=true;e.OnPlayerDeployed(q)}
    for(const [at,f] of timers.splice(0))if(at<=m.t)f();else timers.push([at,f]);
    run('lateWatch()');await flush();
  }
  await join;
  assert(held,'initial classification gap left open');
  assert.equal(sent.length,Number(mode==='human'||mode==='slow'));
  assert.equal(m.locks.size,0);assert.equal(run('lateSlots.size+lateUnlocks.size'),0);
  if(mode==='unknown'||mode==='bot'||mode==='early')assert.deepEqual(toggles,[[false,0],[true,mode==='unknown'?5:mode==='bot'?1:.25]]);
  if(mode==='slow')assert.deepEqual(toggles.map(t=>t[0]),[false,true]);
  return {mode,toggles,sent};
}
async function interactionRace(manualFirst,fill){
  const x=await match(),{m,e,p,run,sdk}=x,late=row(350,1),timers=[];
  p.alive=true;p.ai=false;p.side=1;
  m.players=[p,late,...roster(16,31,9,3)];
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900)');
  const sent=moves(x),undeployed=[];
  sdk.Wait=dt=>new Promise(resolve=>timers.push([m.t+dt,resolve]));
  sdk.UndeployPlayer=actor=>{undeployed.push(actor.id);actor.alive=false;e.OnPlayerUndeploy(actor)};
  const join=e.OnPlayerJoinGame(late);
  let action;
  for(let i=1;i<=320;i++){
    m.t=100+i*.05;
    if(i===(manualFirst?98:101))action=e.OnPlayerInteract(p,{id:998});
    if(fill&&i===99)m.players.push(row(994,2,true));
    for(const [at,f] of timers.splice(0))if(at<=m.t+1e-7)f();else timers.push([at,f]);
    if(i%5===0)run('lateWatch()');
    await flush();
  }
  await Promise.all([join,action]);
  assert.equal(m.players.filter(q=>q.side===2).length,32);
  assert.equal(sent.length,fill?0:1);
  if(!fill)assert.equal(sent[0].id,manualFirst?p.id:late.id);
  assert.equal(undeployed.length,manualFirst?1:0);
  assert.equal(run('manualSlots.size+lateSlots.size+lateUnlocks.size'),0);
  assert.equal(m.locks.size,0);assert.equal(m.s1,1000);assert.equal(m.s2,900);
  return {manualFirst,fill,sent,undeployed};
}
async function changingLead(stage) {
  const x=await match(),{m,e,p,run,sdk}=x;
  p.alive=true;p.side=1;p.ai=false;
  m.players=[p,...roster(0,31,0,0)];
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(1),1000);tickets.setScore(team(2),990)');
  if(stage==='joining')run('joinAt.set(p.id,99)');
  const sent=moves(x);let releases=0,changed=false;
  sdk.Wait=async t=>{
    m.t+=t;
    if(!changed&&(stage==='joining'||x.log.some(l=>l.event==='ack'))){
      run('tickets.setScore(team(1),'+(stage==='tie'?990:989)+')');changed=true;
    }
  };
  sdk.UndeployPlayer=actor=>{releases++;actor.alive=false;e.OnPlayerUndeploy(actor);};
  await e.OnPlayerInteract(p,{id:998});
  assert(changed);
  assert.equal(releases,stage==='joining'?0:1,'release count');
  assert.equal(sent.length,0,'do not join a side that caught up during confirmation');
  assert.equal(p.side,1);assert.equal(run('manualSlots.size'),0);
  assert.equal(m.s1,stage==='tie'?990:989);assert.equal(m.s2,990);
  assert(x.log.some(l=>l.tag==='P3MOVE'&&l.why==='tickets'));
  return {stage,releases,sent};
}
async function manualCase(mode){
  const x=await match(),{m,e,p,run,sdk}=x;
  p.alive=true;p.ai=false;p.side=1;
  m.players=[p,...roster(0,mode==='full'?32:31,0,0)];
  const sent=moves(x);
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900)');
  let releases=0;
  sdk.Wait=async t=>{
    m.t+=t;
    if(mode==='fillAfterAck'&&x.log.some(l=>l.event==='ack')&&!m.players.some(q=>q.id===9990))m.players.push(row(9990,2,true));
  };
  sdk.UndeployPlayer=actor=>{
    releases++;
    if(mode==='noAck')return;
    actor.alive=false;e.OnPlayerUndeploy(actor);e.OnPlayerUndeploy(actor);
  };
  if(mode==='disabled')run('mod.SetVariable(EnableTeamSwitchingGlobalVar,false)');
  if(mode==='notLive')run('mod.SetVariable(GameOngoingGlobalVar,false)');
  if(mode==='bot')p.ai=true;
  if(mode==='notDeployed')run('mod.SetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar),false)');
  if(mode==='dead')p.alive=false;
  if(mode==='unknownTeam')p.side=0;
  if(mode==='equal')run('tickets.setScore(team(2),1000)');
  if(mode==='losing')run('tickets.setScore(team(2),1100)');
  if(mode==='active')run('manualSlots.set(p.id,{id:p.id,player:p,target:2,phase:"running",manual:true})');
  if(mode==='setRefused')sdk.SetTeam=(p,to)=>{sent.push({id:p.id,to});};
  if(mode==='setException')sdk.SetTeam=(p,to)=>{sent.push({id:p.id,to});throw Error('SDK refusal');};
  if(mode==='wrongPoint')await e.OnPlayerInteract(p,{id:42});
  else await e.OnPlayerInteract(p,{id:998});
  const raw=x.log.filter(l=>l.tag==='P3MOVE');
  if(mode==='wrongPoint')assert(!raw.some(l=>l.event==='E_entry'));
  else assert(raw.some(l=>l.event==='E_entry'&&l.point===998),'SDK event entry missing');
  const deny={disabled:'disabled',notLive:'not_live',bot:'not_confirmed_human',notDeployed:'not_deployed',dead:'not_alive',
    unknownTeam:'team_unknown',equal:'tickets',losing:'tickets',active:'active_move',full:'team_full'};
  if(deny[mode])assert(raw.some(l=>l.event==='E_denied'&&l.why===deny[mode]),mode);
  if(['success','setRefused','setException','fillAfterAck','noAck'].includes(mode))assert.equal(releases,1,mode);
  else assert.equal(releases,0,mode);
  if(mode==='success'){
    assert.equal(p.side,2);assert.equal(sent.length,1);
    assert(raw.some(l=>l.event==='verify'&&l.after===2));
  }else if(mode==='setRefused'||mode==='setException'){
    assert.equal(sent.length,1);assert.equal(p.side,1);
    assert(raw.some(l=>mode==='setException'?l.event==='exception':l.event==='verify'&&l.after===1));
  }else assert.equal(sent.length,0,mode);
  if(mode==='noAck')assert(raw.some(l=>l.event==='expired'));
  if(mode==='fillAfterAck')assert(raw.some(l=>l.event==='team_full'&&l.stage==='manual_set'));
  if(mode==='active')run('manualSlots.clear()');
  assert.equal(run('manualSlots.size'),0,mode);
  assert.equal(m.s1,1000,mode+' no ticket penalty for manual move');
  assert.equal(m.s2,mode==='equal'?1000:mode==='losing'?1100:900);
  if(mode==='success'){
    p.alive=true;e.OnPlayerDeployed(p);await flush();
    p.alive=false;await e.OnPlayerDied(p);e.OnPlayerUndeploy(p);e.OnPlayerUndeploy(p);await flush();
    assert.equal(m.s1,1000);assert.equal(m.s2,899,'ordinary death after transfer must still debit once');
  }
  return {releases,sent,side:p.side,events:raw.map(l=>[l.event,l.why,l.stage]),tickets:[m.s1,m.s2]};
}
// Non-instant Portal callbacks and SDK reads, including callbacks from older lives.
async function scheduleMatch(){
  const x=await match(),{m,sdk,run}=x,pending=[];
  const later=(dt,fn)=>pending.push({when:m.t+dt,fn});
  sdk.Wait=dt=>new Promise(f=>later(dt,f));
  const advance=async seconds=>{
    const start=m.t;
    for(let i=1;i<=Math.round(seconds*20);i++){
      m.t=start+i*.05;
      for(const a of pending.splice(0)) if(a.when<=m.t+1e-7)a.fn();else pending.push(a);
      if(i%5===0)run('lateWatch();pollPlayerLeaves()');
      await flush();
    }
    assert.equal(run('lateSlots.size+manualSlots.size+lateUnlocks.size'),0);
    assert.equal(m.locks.size,0,'residual deploy lock');
  };
  return {...x,later,advance};
}
async function concurrentGate(side,mode){
  const x=await scheduleMatch(),{m,e,run,sdk,advance,later}=x;
  const a=row(80,side),b=row(81,3-side),sent=[];
  const manual=mode.startsWith('manual');
  const same=mode==='undo';
  if(same)b.side=side;
  m.players=[a,b,row(51,side,false,true)];
  if(manual||same)m.players.push(row(52,3-side,false,true));
  run('let tieChoice=['+(side===1?'0.9,0.1':'0.1,0.9')+'];Math.random=()=>tieChoice.shift()??.5');
  sdk.SetTeam=(actor,to)=>{
    sent.push([actor.id,to,m.t]);
    assert(!actor.alive);
    if(actor===a){
      if(mode==='reject'||mode==='manualReject')return;
      if(mode==='undo'||mode==='manualUndo')later(.9,()=>{a.side=side});
    }
    actor.side=to;
  };
  if(manual){
    a.alive=true;e.OnPlayerDeployed(a);await flush();
    run('tickets.setScore(team('+side+'),1000);tickets.setScore(team('+(3-side)+'),900)');
    sdk.UndeployPlayer=p=>{if(mode!=='manualNoAck'){p.alive=false;e.OnPlayerUndeploy(p)}};
    later(4.30,()=>e.OnPlayerInteract(a,{id:997+side}));
  }else e.OnPlayerJoinGame(a);
  e.OnPlayerJoinGame(b);
  await advance(18);
  const n=m.players.filter(q=>q.side===1).length;
  assert(Math.abs(2*n-m.players.length)<=1,'unconfirmed transfer distorted balance');
  assert.equal(new Set(sent.map(r=>r[0])).size,sent.length);
  if(mode==='reject'||mode==='manualReject')assert.deepEqual(sent.map(r=>r[0]),[a.id]);
  if(mode==='manualNoAck')assert.equal(sent.length,0);
  if(mode==='undo')assert.deepEqual(sent.map(r=>r[0]),[a.id,b.id]);
  if(mode==='manualOK')assert.equal(sent.length,2);
  if(mode==='manualUndo')assert.deepEqual(sent.map(r=>r[0]),[a.id]);
  return {sent,people:[n,m.players.length-n]};
}
async function identityGate(mode){
  const {m,e,run,sdk,later,advance,log}=await scheduleMatch();
  const q=row(84,1),a=row(82,1,false,true),b=row(83,1,false,true),c=row(85,2,false,true);
  m.players=[a,b,c];
  const old=row(84,1,false,true);
  if(mode.startsWith('reuse')){
    m.players.push(old);e.OnPlayerDeployed(old);await flush();
    if(mode==='reuseRelease'){old.alive=false;e.OnPlayerDied(old,c);e.OnPlayerUndeploy(old);}
    e.OnPlayerLeaveGame(old.id);m.players.pop();
    if(mode==='reuseRelease')later(1.6,()=>e.OnPlayerUndeploy(old));
  }
  const start=mode.startsWith('reuse')?2:0;
  if(mode==='invalid') {later(.9,()=>q.invalid=true);later(1.25,()=>q.invalid=false);}
  if(mode==='unknown'){q.ai=undefined;later(3,()=>q.ai=false);}
  if(mode==='expire'){
    later(14,()=>q.invalid=true);later(15.8,()=>q.invalid=false);
    m.players.push(...roster(0,31,0,0));
    // Leave the request unconfirmed through the external unlock watchdog.
    m.players.pop();sdk.SetTeam=()=>{};
  }
  const attempt=()=>{m.players.push(q);e.OnPlayerJoinGame(q)};
  if(start)later(start,attempt);else attempt();
  if(mode==='revived')later(1.75,()=>{q.alive=true;e.OnRevived(q,a)});
  let locked;
  later(start+2.3,()=>{locked=m.locks.has(q.id)});
  await advance(19);
  assert.equal(locked,mode!=='revived',mode);
  assert.equal(q.side,mode==='revived'||mode==='expire'?1:2,mode);
  assert(!log.some(r=>r.tag==='P3GATE'&&r.event==='discard'));
  return {side:q.side,locked,released:!m.locks.has(q.id)};
}
async function locator(side){
  const {m,sdk,e,run,c,ui}=await match();
  const player=row(41,side,false,true),bot=row(42,side,true,true),icons=[],messages=[];
  m.players=[player,bot];
  e.OnPlayerDeployed(player);e.OnPlayerDeployed(bot);await flush();
  let distance=21;
  const add=sdk.AddUIText,set=sdk.SetUITextLabel,depths=[],owners=[];
  Object.assign(sdk,{
    AddUIText:(name,...a)=>{
      if(name.startsWith('TOKAI_HQ_')){
        owners.push(a.at(-1));messages.push(a[9][0]);
      }
      return add(name,...a);
    },
    SetUITextLabel:(name,msg)=>{if(name.startsWith('TOKAI_HQ_'))messages.push(msg[0]);return set(name,msg)},
    SetUIWidgetDepth:(name,d)=>{if(name.startsWith('TOKAI_HQ_'))depths.push(d)},
    SpawnObject:()=>{const icon={};icons.push(icon);return icon},
    SetWorldIconOwner:(icon,p)=>icon.owner=p,
    SetWorldIconText:(icon,msg)=>messages.push(msg[0]),
    DistanceBetween:()=>distance,UnspawnObject:icon=>icon.gone=true
  });
  c.side=side;
  run('resetHqMarkers();hqTargets=[{x:0,y:0,z:0},{x:12,y:0,z:0}];tickets.setScore(team(1),1000);tickets.setScore(team(2),1000)');
  run('tickHqMarkers(100)');assert.equal(icons.length,0);
  distance=20;run('tickHqMarkers(101)');
  assert.equal(icons.length,1);assert.equal(icons[0].owner,player);
  distance=4;run('tickHqMarkers(102);tickHqMarkers(103)');
  run('tickets.setScore(team(side),999);tickHqMarkers(104);tickets.setScore(team(side),1001);tickHqMarkers(105)');
  distance=5;run('tickHqMarkers(106)');distance=20.01;run('tickHqMarkers(107)');
  assert.deepEqual(messages,['hq_change_team','hq_tied','hq_behind','hq_lead','hq_change_team']);
  assert.equal(icons.length,1);assert(icons[0].gone);assert.equal(run('hqMarks.size'),0);
  assert.deepEqual(depths,Array(3).fill('AboveGameUI'));
  assert.equal(owners.length,1);assert.equal(owners[0],player);
  assert(![...ui.keys()].some(n=>n.startsWith('TOKAI_HQ_')));
  return messages;
}
async function holdNotice(mode){
  const {m,sdk,e,run,advance,later,ui}=await scheduleMatch();
  const q=row(91,1),b=row(92,1,true),many=mode==='full'||mode==='opens';
  m.players=[q,b,...roster(4,many?32:3,4,1)];
  const labels=[],users=[],changed=[],depths=[],prefix='TOKAI_Admission_';
  sdk.SetUIWidgetDepth=(name,d)=>{if(name.startsWith(prefix))depths.push(d)};
  const add=sdk.AddUIText,set=sdk.SetUITextLabel;
  sdk.AddUIText=(name,...a)=>{
    if(name.startsWith(prefix)){
      labels.push(a[9][0]);users.push(a.at(-1));
      if(mode==='uiFail')throw Error('unavailable HUD');
    }
    return add(name,...a);
  };
  sdk.SetUITextLabel=(name,msg)=>{
    if(name.startsWith(prefix))labels.push(msg[0]);
    return set(name,msg);
  };
  const toggle=sdk.EnablePlayerDeploy;
  sdk.EnablePlayerDeploy=(p,on)=>{changed.push([p.id,on]);toggle(p,on)};
  if(mode==='opens')later(7,()=>m.players.pop());
  if(mode==='exit')later(2,()=>{m.players.shift();e.OnPlayerLeaveGame(q.id)});
  if(mode==='syncDeploy')sdk.SetTeam=(p,t)=>{p.side=t;p.alive=true;e.OnPlayerDeployed(p)};
  e.OnPlayerJoinGame(q);e.OnPlayerJoinGame(b);
  await advance(17);
  assert.equal([...ui.keys()].filter(s=>s.startsWith(prefix)).length,0);
  assert.equal(labels[0],'deploy_balancing');
  if(mode!=='uiFail')assert.deepEqual(depths,labels.map(()=>'AboveGameUI'));
  assert.equal(labels.includes('late_capacity'),many);
  assert.equal(labels.includes('late_verify'),!['full','exit','syncDeploy'].includes(mode));
  assert(users.length&&users.every(p=>p===q));
  assert.deepEqual(changed,[[q.id,false],[q.id,true]]);
  assert.equal(q.side,mode==='full'||mode==='exit'?1:2);
  return {mode,labels};
}
// Reproduce both observed server states. A real release can retain IsAlive.
// A stale notice alone must never move an active soldier.
async function hqReleaseState(mode){
  const {m,e,run,sdk,advance,later,p,log}=await scheduleMatch();
  const foe=row(83,1,false,true),mate=row(84,2,false,true);
  p.alive=true;p.side=2;p.ai=false;m.players=[p,foe,mate];
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(2),1475);tickets.setScore(team(1),1450)');
  let gone=false,condition='',sent=[];
  const old=sdk.GetSoldierState;
  sdk.GetSoldierState=(q,k)=>q===p&&k===condition?true:old(q,k);
  sdk.DistanceBetween=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  sdk.GetObjectPosition=q=>{
    if(gone&&mode==='posError')throw Error('position');
    if(gone&&mode==='invalidDistance')return [NaN,0,0];
    return gone&&mode!=='normalPosition'?[14308603854848,0,0]:[-179,50,486];
  };
  sdk.IsInventorySlotActive=(q,s)=>{
    if(gone&&mode==='slotError')throw Error('slot');
    return gone&&mode!=='normalInventory'?undefined:s==='PrimaryWeapon';
  };
  sdk.UndeployPlayer=()=>{
    if(mode!=='noEvent')later(.05,()=>e.OnPlayerUndeploy(p));
    if(mode==='old')return;
    if(mode==='staleFalse'){p.alive=false;return}
    later(mode==='slow'?.70:.10,()=>{
      gone=true;
      if(mode==='ordinary')p.alive=false;
      if(mode==='missing')p.alive=undefined;
      condition=({down:'IsManDown',briefDown:'IsManDown',patient:'IsBeingRevived',reviver:'IsReviving'})[mode]||'';
    });
    if(mode==='oneFrame')later(.21,()=>gone=false);
    if(mode==='returning')later(.39,()=>gone=false);
    if(mode==='respawn')later(.25,()=>{gone=false;e.OnPlayerDeployed(p)});
    if(mode==='revived')later(.25,()=>{gone=false;e.OnRevived(p,mate)});
    if(mode==='refilled')later(.25,()=>m.players.push(...roster(31,0,0,0)));
    if(mode==='tie')later(.25,()=>run('tickets.setScore(team(1),1475)'));
    if(mode==='briefDown'||mode==='realTwice')later(.25,()=>{condition='';e.OnPlayerUndeploy(p)});
  };
  sdk.SetTeam=(q,side)=>{sent.push([q.side,side]);q.side=side};
  const request=e.OnPlayerInteract(p,{id:999});await advance(4);await request;
  const ok=['sticky','ordinary','missing','slow','realTwice'].includes(mode);
  const events=log.filter(l=>l.tag==='P3MOVE').map(l=>l.event);
  assert.deepEqual(sent,ok?[[2,1]]:[],events.join('/'));
  if(ok)assert(events.includes('release_confirmed')&&events.includes('ack')&&events.includes('verify'));
  assert.equal(m.s2,1475);assert.equal(m.s1,mode==='tie'?1475:1450);
  if(mode==='old'||mode==='staleFalse')assert.equal(run('playerScores.lifeById('+p.id+').held'),false);
  return {events,sent};
}
async function hqDown(stage){
  const {m,e,run,sdk,advance,later,p,log}=await scheduleMatch();
  const mate=row(84,1,false,true),foe=row(85,2,false,true),calls=[];
  p.alive=true;p.side=1;p.ai=false;m.players=[p,mate,foe];
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900)');
  let down=stage==='atEntry';
  const state=sdk.GetSoldierState;
  sdk.GetSoldierState=(q,k)=>q===p&&k==='IsManDown'?down:state(q,k);
  sdk.UndeployPlayer=()=>{
    calls.push('release');
    if(stage==='old'){
      later(.05,()=>e.OnPlayerUndeploy(p));
      later(.25,()=>{down=true;p.alive=false});
    }else{
      p.alive=false;
      if(stage==='atRelease')down=true;
      e.OnPlayerUndeploy(p);
      if(stage==='afterAck')later(.05,()=>down=true);
    }
  };
  sdk.SetTeam=()=>calls.push('set');
  later(.75,()=>{down=false;p.alive=true;e.OnRevived(p,mate)});
  const action=e.OnPlayerInteract(p,{id:998});
  await advance(4);await action;
  assert.deepEqual(calls,stage==='atEntry'?[]:['release']);
  assert.equal(m.s1,1000);assert.equal(m.s2,900);
  assert.equal(m.locks.size,0);
  assert.equal(run('playerScores.lifeById('+p.id+').held'),false);
  return {stage,calls,events:log.filter(l=>l.tag==='P3MOVE').map(l=>l.event)};
}
async function hqPending(mode){
  const {m,e,run,sdk,advance,later,p,log}=await scheduleMatch();
  const mate=row(84,1,false,true),foe=row(85,2,false,true),sets=[],opens=[];
  p.alive=true;p.side=1;p.ai=false;m.players=[p,mate,foe];
  sdk.GetPlayer=id=>m.players.find(q=>q.id===id);
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900)');
  const gate=sdk.EnablePlayerDeploy;
  sdk.EnablePlayerDeploy=(q,on)=>{if(on)opens.push(q);gate(q,on)};
  const repeat=mode.startsWith('second');
  const replace=mode==='replace',leave=mode==='leave'||replace;
  sdk.UndeployPlayer=()=>{
    if(repeat){
      later(.05,()=>e.OnPlayerUndeploy(p));
      const when=mode==='secondEarly'?.55:.85;
      later(when,()=>e.OnPlayerUndeploy(p));
      later(when+.15,()=>p.alive=false);
    }else{
      p.alive=false;e.OnPlayerUndeploy(p);
    }
  };
  sdk.SetTeam=(q,to)=>{
    sets.push([q.side,to,q.alive]);
    if(!leave)later(.7,()=>q.side=to);
    if(mode==='delayedNotice')later(.8,()=>e.OnPlayerSwitchTeam(q,to));
    if(mode==='earlyNotice')later(.1,()=>e.OnPlayerSwitchTeam(q,to));
    if(mode==='syncNotice')e.OnPlayerSwitchTeam(q,to);
  };
  let blocked;
  if(leave)later(.3,()=>{
    e.OnPlayerLeaveGame(p.id);m.players.shift();
    if(replace){const bot=row(p.id,1,true);m.players.push(bot);e.OnPlayerJoinGame(bot);}
  });
  if(mode==='oldDeploy')later(.3,()=>e.OnPlayerDeployed(p));
  if(mode==='oldRevive')later(.3,()=>e.OnRevived(p,mate));
  later(.5,()=>blocked=m.locks.has(p.id));
  const action=e.OnPlayerInteract(p,{id:998});
  await advance(4);await action;
  assert.deepEqual(sets,[[1,2,false]]);
  assert.equal(opens.length,1);
  assert.equal(opens[0],p,'never unlock a same-ID successor');
  if(!leave&&!repeat)assert.equal(blocked,true);
  assert.equal(m.s1,1000);assert.equal(m.s2,900);
  if(mode.endsWith('Notice')){
    const r=log.find(l=>l.tag==='P3SW40');
    assert(r&&r.context==='manual'&&r.notice===2);
    assert.equal(r.actual,mode==='delayedNotice'?2:1);
    assert.equal(r.phase,mode==='delayedNotice'?'recent':'sent');
    assert.equal(r.gated,mode==='earlyNotice');
  }
  return {mode,sets,blocked};
}

// Dispatch is not confirmation. A void call can throw after the change was queued.
async function lateReadback(mode){
  const {m,e,sdk,later,advance,log}=await scheduleMatch();
  const q=row(96,1),raw=sdk.EnablePlayerDeploy,allowed=[];
  m.players=[q,...roster(15,15,5,1)];
  sdk.EnablePlayerDeploy=(p,on)=>{if(p===q&&on)allowed.push(m.t);return raw(p,on)};
  const calls=[];
  sdk.SetTeam=(p,to)=>{
    calls.push([p.id,to,m.t]);
    if(mode==='override'||mode==='settles'){
      p.side=to;
      later(1.9,()=>p.side=1);
      if(mode==='settles')later(2.4,()=>p.side=to);
      return;
    }
    if(mode!=='rejected')later(1.1,()=>p.side=to);
    if(mode==='queuedThrow'||mode==='rejected')throw Error('no local reply');
    if(mode==='delayed')return;
    const key=mode==='invalid'?'IsPlayerValid':'GetObjId',f=sdk[key];
    sdk[key]=(...args)=>{
      sdk[key]=f;
      if(mode==='invalid')return false;
      throw Error('readback not ready');
    };
  };
  const job=e.OnPlayerJoinGame(q);
  await advance(17);await job;
  assert.equal(calls.length,1);assert.equal(calls[0][1],2);
  assert.equal(allowed.length,1);assert(allowed[0]<=115.3);
  const moved=!['override','rejected'].includes(mode);
  assert.equal(q.side,moved?2:1);
  const r=log.find(l=>l.tag==='P3TEAM'&&l.kind==='late'&&l.event==='result'&&l.id===q.id);
  assert.equal(r?.why==='confirmed',moved);
  if(moved)assert(allowed[0]>=calls[0][2]+(mode==='settles'?4.4:3.1)-1e-6,'gate released before stable readback');
  else assert(allowed[0]>=114.99,'do not allow a premature deploy');
  assert.equal(r.actual,q.side);
  return {mode,calls,allowed,reason:r?.why,side:q.side};
}
async function manualSignals(mode){
  const {m,e,run,sdk,advance,later,p}=await scheduleMatch();
  const mate=row(84,1,false,true),foe=row(85,2,false,true),sets=[];
  p.alive=true;p.side=1;p.ai=false;m.players=[p,mate,foe];
  e.OnPlayerDeployed(p);await flush();
  run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900)');
  const release=()=>{p.alive=false;e.OnPlayerUndeploy(p)};
  sdk.UndeployPlayer=()=>{
    if(mode==='staleAck'||mode==='lagLive'||mode==='transientAlive'){
      later(.10,()=>e.OnPlayerUndeploy(p));
      if(mode==='lagLive')later(.25,()=>p.alive=false);
      if(mode==='transientAlive')later(.45,release);
      return;
    }
    if(mode==='staleDied')later(.1,()=>e.OnPlayerDied(p,foe));
    if(mode==='duplicateJoin')later(.1,()=>e.OnPlayerJoinGame(p));
    if(mode==='realDied')later(.1,()=>{p.alive=false;e.OnPlayerDied(p,foe)});
    later(.35,release);
    if(mode==='revive')later(.4,()=>{p.alive=true;e.OnRevived(p,mate)});
    if(mode==='ai')later(.4,()=>p.ai=true);
    if(mode==='respawn')later(.4,()=>{p.alive=true;e.OnPlayerDeployed(p)});
    if(mode==='alive')later(.4,()=>p.alive=true);
  };
  sdk.SetTeam=(q,to)=>{
    sets.push([q.side,to,q.alive,q.ai]);
    if(['lagTeam','unlock','queuedThrow'].includes(mode)){
      later(1.2,()=>{q.side=to});
      if(mode==='queuedThrow')throw Error('no local reply');
    }else q.side=to;
  };
  if(mode==='unlock'){
    let fail=true;
    const original=sdk.EnablePlayerDeploy;
    sdk.EnablePlayerDeploy=(q,open)=>{if(open&&fail){fail=false;throw Error('transient')};original(q,open)};
  }
  let locked;
  later(.9,()=>{locked=m.locks.has(p.id)});
  const action=e.OnPlayerInteract(p,{id:998});
  await advance(4);await action;
  const ok=['lagLive','transientAlive','lagTeam','queuedThrow','staleDied','duplicateJoin','unlock'].includes(mode);
  assert.deepEqual(sets,ok?[[1,2,false,false]]:[]);
  assert.equal(locked,['lagTeam','unlock','queuedThrow'].includes(mode));
  assert.equal(m.s1,mode==='realDied'?999:1000);
  assert.equal(m.s2,900);
  if(!p.alive){p.alive=true;p.ai=false;e.OnPlayerDeployed(p);await flush();}
  p.alive=false;const death=e.OnPlayerDied(p,foe);e.OnPlayerUndeploy(p);e.OnPlayerUndeploy(p);await advance(1);await death;
  assert.equal(m.s1,(mode==='realDied'?999:1000)-Number(!ok),'charge the next death on the correct team');
  assert.equal(m.s2,900-Number(ok));
  return {mode,sets,locked,score:[m.s1,m.s2]};
}

(async()=>{
  console.log(JSON.stringify({script:path.basename(upload),sha256:hash(source),exports:names.length}));
  for(const mode of ['full','free','appears','unknown','invalid','duplicate'])await check('opening/'+mode,()=>openCase(mode));
  for(const mode of ['full','appears','keep','unknown','deployEarly','unlockRetry','setException'])await check('late/'+mode,()=>lateCase(mode));
  await check('late/two pending joins share only one real vacancy',async()=>{
    const x=await match(),{m,e,run,sdk}=x;
    const sent=moves(x),p=row(100,1),q=row(101,1);
    m.players=roster(32,31,8,1);m.players.splice(0,2,p,q);
    const queue=[];sdk.Wait=t=>new Promise(resolve=>queue.push([m.t+t,resolve]));
    const joins=[e.OnPlayerJoinGame(p),e.OnPlayerJoinGame(q)];
    for(let t=100.25;t<=117;t+=.25){
      m.t=t;
      for(const [due,res] of queue.splice(0)){if(due<=t+1e-8)res();else queue.push([due,res]);}
      run('lateWatch()');await flush();
    }
    await Promise.all(joins);
    assert.equal(sent.length,1);assert.equal(m.players.filter(q=>q.side===2).length,32);
    assert.equal(run('lateSlots.size+lateUnlocks.size'),0);assert.equal(m.locks.size,0);
    return {sent,actual:[p.side,q.side],locks:m.locks.size};
  });
  await check('late/round rollover cancels old gated request',async()=>{
    const x=await match(),{m,e,run,sdk}=x;
    const sent=moves(x),p=row(100,1);m.players=roster(32,32,6,1);m.players[0]=p;
    const queue=[];sdk.Wait=t=>new Promise(resolve=>queue.push([m.t+t,resolve]));
    const joined=e.OnPlayerJoinGame(p);
    for(let t=100.25;t<=117;t+=.25){
      m.t=t;
      if(t===106){
        run('resetTeamMoves(false);initialStarted=false;++initialEpoch');
        m.players.splice(m.players.findIndex(q=>q.ai&&q.side===2),1);
      }
      for(const [due,res] of queue.splice(0)){if(due<=t+1e-8)res();else queue.push([due,res]);}
      run('lateWatch()');await flush();
    }
    await joined;
    assert.equal(sent.length,0);assert.equal(m.locks.size,0);
    assert.equal(run('lateSlots.size+lateUnlocks.size'),0);
    return {sent,locks:m.locks.size};
  });
  await check('late/stable tie random excludes joiner',async()=>{
    const x=await match(),{m,c,run}=x;
    c.p=row(100,1,false,false);m.players=[c.p,row(101,1),row(200,2)];
    run('let q={id:p.id,player:p,target:0,phase:"queued"};Math.random=()=>0.9');
    assert.equal(run('lateTarget(q,1)'),2);
    run('Math.random=()=>0.1');assert.equal(run('lateTarget(q,1)'),2);
    run('q={id:p.id,player:p,target:0,phase:"queued"}');assert.equal(run('lateTarget(q,1)'),1);
    return 'tie selected once per request';
  });
  await check('late/old actor cannot clear another request',async()=>{
    const x=await match(),{c,run}=x;
    c.old=row(100,1);c.fresh=row(100,1);
    run('manualSlots.set(fresh.id,{id:fresh.id,player:fresh,target:2,phase:"requested",manual:true});cancelInitial(old)');
    assert.equal(run('manualSlots.size'),1);
    run('cancelInitial(fresh)');assert.equal(run('manualSlots.size'),0);
    return 'stale actor ignored';
  });
  await check('points/retry exact 998 and 999 without input claim',async()=>{
    const x=await match(),{sdk,run,m}=x;
    let reads=0;const enabled=[];
    sdk.GetInteractPoint=id=>++reads===1?undefined:{id};
    sdk.EnableInteractPoint=(p,on)=>enabled.push([p.id,on]);
    run('resetTeamPoints();watchTeamPoints(100);watchTeamPoints(100.5);watchTeamPoints(102);watchTeamPoints(103)');
    assert.deepEqual(enabled,[[999,true],[998,true]]);
    assert.equal(x.log.filter(l=>l.tag==='P3MOVE'&&l.event==='E_entry').length,0);
    assert.equal(run('teamPointsReady.size'),2);
    return {reads,enabled};
  });
  for(const mode of ['disabled','notLive','bot','notDeployed','dead','unknownTeam','equal','losing','active','full','noAck','fillAfterAck','setRefused','setException','success','wrongPoint'])await check('manual/'+mode,()=>manualCase(mode));
  for(const which of ['normal','transient','unavailable','full','unknownThenHuman','aliveBeforeCallback','deployDuringRead'])await check('admission/'+which,()=>joinGateCase(which));
  for(const from of [1,2])for(const mode of ['normal','slow','rejected'])await check('late/wave '+from+' '+mode,()=>arrivalWave(from,mode));
  for(const mode of ['human','slow','bot','unknown','early'])await check('late/classification '+mode,()=>classificationGap(mode));
  for(const [first,fill] of [[true,false],[false,false],[true,true]])await check('manual/last seat vs late '+first+' '+fill,()=>interactionRace(first,fill));
  for(const stage of ['joining','tie','lead_lost'])await check('manual/recheck '+stage,()=>changingLead(stage));
  await check('manual/repeated callback while waiting for ACK',async()=>{
    const x=await match(),{m,e,p,run,sdk}=x;
    p.alive=true;p.side=1;m.players=[p,...roster(0,31,0,0)];
    e.OnPlayerDeployed(p);await flush();
    run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900)');
    const sent=moves(x),queue=[];let releases=0;
    sdk.Wait=t=>new Promise(resolve=>queue.push([m.t+t,resolve]));
    sdk.UndeployPlayer=()=>{releases++};
    const first=e.OnPlayerInteract(p,{id:998});
    await flush();
    const second=e.OnPlayerInteract(p,{id:998});await second;
    assert.equal(releases,1);
    assert(x.log.some(l=>l.event==='E_denied'&&l.why==='active_move'));
    p.alive=false;e.OnPlayerUndeploy(p);
    for(let t=100.1;t<104;t+=.1){
      m.t=t;
      for(const [due,res] of queue.splice(0)){if(due<=t+1e-8)res();else queue.push([due,res]);}
      await flush();
    }
    await first;
    assert.equal(sent.length,1);assert.equal(releases,1);
    assert.equal(run('manualSlots.size'),0);assert.equal(m.s1,1000);assert.equal(m.s2,900);
    return {sent,releases};
  });
  for(const side of [1,2])for(const mode of ['manualNoAck','manualOK','manualReject','manualUndo','reject','undo'])
    await check('overlap/'+side+'/'+mode,()=>concurrentGate(side,mode));
  for(const mode of ['unknown','invalid','reuseRelease','reuseLive','revived','expire'])
    await check('identity/'+mode,()=>identityGate(mode));
  for(const mode of ['staleAck','staleDied','lagLive','transientAlive','revive','ai','respawn','alive','duplicateJoin','realDied','lagTeam','unlock','queuedThrow'])
    await check('HQ signals/'+mode,()=>manualSignals(mode));
  for(const mode of ['secondEarly','secondLate','leave','replace','oldDeploy','oldRevive','delayedNotice','earlyNotice','syncNotice'])
    await check('HQ pending/'+mode,()=>hqPending(mode));
  for(const stage of ['atEntry','old','atRelease','afterAck'])
    await check('HQ down/'+stage,()=>hqDown(stage));
  await check('switch notice/readonly and unknown actor',async()=>{
    const {m,e,sdk,p,log}=await match();
    const sent=[];
    p.ai=false;p.alive=true;p.side=1;m.players=[p];
    sdk.SetTeam=(...args)=>sent.push(args);
    e.OnPlayerSwitchTeam(row(23,1,true),2);
    e.OnPlayerSwitchTeam({id:24,invalid:true},1);
    e.OnPlayerSwitchTeam(p,2);
    const a=log.filter(r=>r.tag==='P3SW40');
    assert.equal(a.length,1);
    assert.equal(a[0].context,'none');
    assert.equal(a[0].notice,2);
    assert.equal(a[0].actual,1);
    assert.equal(a[0].alive,true);
    assert.equal(sent.length,0);
    assert.equal(m.locks.size,0);
    return a;
  });
  for(const mode of ['delayed','queuedThrow','rejected','invalid','idError','override','settles'])
    await check('late readback/'+mode,()=>lateReadback(mode));
  for(const mode of ["sticky","ordinary","missing","slow","realTwice","old","staleFalse","oneFrame","noEvent","normalPosition","normalInventory","slotError","posError","invalidDistance","down","patient","reviver","briefDown","respawn","revived","returning","refilled","tie"])await check('HQ release/'+mode,()=>hqReleaseState(mode));
  for(const side of [1,2])await check('HQ locator/'+side,()=>locator(side));
  for(const mode of ['normal','full','opens','exit','uiFail','syncDeploy'])
    await check('late notice/'+mode,()=>holdNotice(mode));
  console.log(JSON.stringify({total,failed}));
  if(failed)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=2});
