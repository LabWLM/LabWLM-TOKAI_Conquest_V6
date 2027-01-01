"use strict";
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
process.env.TYPESCRIPT_PATH='node:module';const {setup}=require('./sdk.cjs');
const source=fs.readFileSync('script.ts','utf8');
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,'')));
function fixture(open=true,immediate=false){
 const x=setup(code),{m,run,sdk,c}=x;
 c.Date=class extends Date{static now(){return 1800000000000+m.t*1000}};
 m.players=[{id:10,side:1,ai:false,alive:false},{id:11,side:1,ai:false,alive:false},...Array.from({length:31},(_,i)=>({id:100+i,side:2,ai:false,alive:false}))];
 sdk.SetTeam=(p,to)=>{if(immediate)p.side=to};
 c.old=m.players[0];c.joiner=m.players[1];
 run('takeInitialRoster()');m.t=10;
 if(open){run('shuffle.qualifiedAt.set(initialSlots.get(10),{ms:Date.now()-3000,pre:true})');assert.equal(run('shuffle.send(initialSlots.get(10),2,false)'),true);}
 if(immediate)run('initialSlots.get(10).gateSide=2');
 run('closeOpening();lateSlots.set(11,{id:11,player:joiner,target:2,phase:"queued",late:true})');
 return x;
}
const cap=run=>run('capacityBlock(lateSlots.get(11),2,"late_set",true)');
let tests=0;
{
 const {run,m}=fixture();
 assert.equal(run('carriedTeamClaims.size'),1);assert.equal(cap(run),"team_full");
 m.players[0].side=2;m.players.pop();assert.equal(cap(run),""); // not double-counted
 assert.equal(run('carriedTeamClaims.size'),1);
 m.players[0].side=1;m.players.push({id:140,side:2,ai:false,alive:false});
 assert.equal(cap(run),"team_full");tests++;
}
{
 const {run}=fixture(false);
 run('lateSlots.set(10,{id:10,player:old,target:2,phase:"sent",late:true});lateFinish(lateSlots.get(10),"unconfirmed")');
 assert.equal(run('lateSlots.has(10)'),false);assert.equal(run('carriedTeamClaims.size'),1);assert.equal(cap(run),"team_full");
 assert.equal(run('lateUnlocks.size'),0);tests++;
}
{
 const {run}=fixture(false);
 run('lateSlots.set(10,{id:10,player:old,target:2,phase:"sent",late:true});retainTeamClaim(lateSlots.get(10),"late_readback_pending");lateSlots.get(10).phase="ready"');
 assert.equal(cap(run),"team_full");
 run('lateFinish(lateSlots.get(10),"unconfirmed")');
 assert.equal(run('carriedTeamClaims.size'),1);assert.equal(cap(run),"team_full");tests++;
}
{
 const {run,m,c}=fixture();
 const sample=run('lateTarget(lateSlots.get(11),1);lateSlots.get(11).sample');
 const shadow=run('carriedTeamClaims.get(10)');c.shadow=shadow;
 run('carriedTeamClaims.clear()');
 assert.equal(run('lateTarget(lateSlots.get(11),1);lateSlots.get(11).sample'),sample);
 run('carriedTeamClaims.set(10,shadow)');
 c.repl={id:10,side:1,ai:false,alive:false};
 run('forgetTeamClaim(10,repl)');assert.equal(run('carriedTeamClaims.size'),1);
 run('forgetTeamClaim(10,old)');assert.equal(run('carriedTeamClaims.size'),0);
 assert.equal(cap(run),"");tests++;
}
{
 const {run,m,c}=fixture(true,true);
 assert.equal(run('carriedTeamClaims.size'),0); // normal opening confirmed at gate
 const x=fixture();
 c.other={id:12,side:1,ai:false,alive:false};
 x.run('lateSlots.set(10,{id:10,player:old,target:1,late:true,phase:"queued"})');
 assert.notEqual(x.run('capacityBlock(lateSlots.get(10),1,"late_set",true)'),"");
 x.run('resetTeamMoves(true)'); assert.equal(x.run('carriedTeamClaims.size'),0);
 tests++;
}
const helper=fs.readFileSync("tests/team-fix-focused.cjs","utf8").split("\n(async()=>{")[0];
eval(helper+"\n(async()=>{\n for(const rollback of [false,true]){\n  const {m,e,run,sdk,later,advance,log}=await scheduleMatch();\n  const q=row(93,1),a=row(82,1,false,true),b=row(83,1,false,true),c=row(85,2,false,true);\n  m.players=[a,b,c,q];const sent=[];\n  sdk.SetTeam=(p,to)=>{sent.push([p.id,to,m.t]);later(4.25,()=>{p.side=to});if(rollback)later(4.50,()=>{p.side=1})};\n  const job=e.OnPlayerJoinGame(q);await advance(17);await job;\n  assert.equal(sent.length,1);\n  assert(log.some(l=>l.id===93&&l.event===\"carry_reservation\"&&l.why===\"late_readback_pending\"));\n  const result=log.filter(l=>l.id===93&&l.event===\"result\").at(-1);\n  if(!rollback){\n   assert.equal(q.side,2);assert.equal(result.why,\"confirmed\");\n   assert.equal(run(\"carriedTeamClaims.size\"),0);\n   assert(log.some(l=>l.id===93&&l.event===\"carry_release\"&&l.why===\"late_confirmed\"));\n   const next={id:93,player:q,target:1,phase:\"queued\",manual:true};run(\"globalThis.nextClaimTest=\"+JSON.stringify({id:93,target:1,phase:\"queued\",manual:true}));run(\"nextClaimTest.player=mod.ValueInArray(mod.AllPlayers(),3)\");\n   assert.equal(run('capacityBlock(nextClaimTest,1,\"manual_entry\",true)'),\"\");\n  }else{\n   assert.equal(q.side,1);assert.notEqual(result.why,\"confirmed\");assert.equal(run(\"carriedTeamClaims.size\"),1);\n  }\n  assert.equal(m.locks.size,0);\n  console.log(JSON.stringify({rollback,send:sent[0][2],reason:result.why,claims:run(\"carriedTeamClaims.size\"),side:q.side}));\n }\n console.log(JSON.stringify({tests:7,failures:0}));\n})().catch(e=>{console.error(e);process.exitCode=1})\n");
