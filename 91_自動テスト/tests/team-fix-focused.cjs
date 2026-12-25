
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
    if(mode==='fillAfterAck'&&t===.5&&!m.players.some(q=>q.id===9990))m.players.push(row(9990,2,true));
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
(async()=>{
  console.log(JSON.stringify({script:upload,sha256:hash(source),exports:names.length}));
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
  console.log(JSON.stringify({total,failed}));
  if(failed)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=2});
