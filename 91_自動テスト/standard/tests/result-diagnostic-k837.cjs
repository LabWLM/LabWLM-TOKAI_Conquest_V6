"use strict";
const fs=require("node:fs"), assert=require("node:assert/strict");
const helper=fs.readFileSync("external/request25-extra.cjs","utf8").split("async function flags(")[0];
eval(helper+`
(async()=>{
 let tests=0;
 for(const [a,b,w] of [[110,0,1],[0,110,2],[32,32,0]]) {
  const x=await match(),{m,sdk,e,run,c}=x;
  const rows=[];c.console.log=s=>{if(String(s).startsWith("[P3RESULTVIEW] ")) rows.push(JSON.parse(String(s).slice(15)))};
  m.players=[{id:71,side:1,ai:false},{id:72,side:2,ai:true}];
  sdk.IsFaction=(t,f)=>t===1?f==="NATO":f==="PaxArmata";
  m.t=2699.8;m.time=.2;run("tickets.setScore(team(1),"+a+");tickets.setScore(team(2),"+b+")");
  const trace=[],initial=sdk.SetGameModeInitialScore;
  sdk.SetGameModeTargetScore=n=>trace.push(['target',n]);
  sdk.SetGameModeInitialScore=(team,n)=>{trace.push(['initial',team,n]);return initial(team,n)};
  sdk.EndGameMode=team=>{m.goal.push(team);e.OnGameModeEnding();e.OnGameModeEnding()};
  await run("OngoingGlobal_End_Game_Action()"); await flush();
  assert.deepEqual(trace,w===0?[]:[['target',Math.max(a,b)],['initial',1,0],['initial',2,0]]);
  assert.deepEqual([m.s1,m.s2],[a,b]);
  assert.deepEqual(m.goal,[w]);assert.deepEqual(rows.map(x=>x.phase),["before_call","accepted_end","call_return"]);
  assert.deepEqual(rows[0].frozen,[a,b]);assert.equal(rows[0].intendedWinner,w);
  assert.deepEqual(rows[0].teams.map(t=>t.sdk),[a,b]);assert.deepEqual(rows[0].roster.players.map(p=>p.side),[1,2]);
  assert.equal(rows[1].stage,"calling");assert.equal(rows[2].stage,"observed");tests++;
 }
 const x=await match(),{m,sdk,run,c}=x;const rows=[];
 c.console.log=s=>{if(String(s).startsWith("[P3RESULTVIEW] "))rows.push(JSON.parse(String(s).slice(15)))};
 sdk.GetAllPlayers=()=>{throw Error("missing")};sdk.IsFaction=()=>{throw Error("missing")};
 run('resultScreenAudit("probe",false,true)');
 assert.equal(rows[0].roster.count,null);assert.equal(rows[0].teams[0].NATO,null);tests++;
 run('resultScreenAudit("fresh",true,true)');
 assert.deepEqual(rows[1].teams,[]);assert.equal(rows[1].roster,null);tests++;
 c.console.log=()=>{throw Error("log")};run('resultScreenAudit("throw",false,true)');tests++;
 console.log(JSON.stringify({tests,failures:0}));
})().catch(e=>{console.error(e);process.exitCode=1})
`);
