"use strict";
const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict");
const {stripTypeScriptTypes}=require("node:module");
process.env.TYPESCRIPT_PATH="node:module"; // the bundled SDK mock imports but never calls TS.
const {setup,flush}=require("./sdk.cjs");
const src=fs.readFileSync(process.argv[2]||"script.ts","utf8");
const names=[...src.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const js=stripTypeScriptTypes(src.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''));
const code=new vm.Script(js+'\nObject.assign(exports,{'+names.join(',')+'});');
let n=0,fail=0;
async function check(label, fn){try{await fn();console.log("PASS",label);n++}catch(e){console.log("FAIL",label,e.message);fail++}}
async function rig(old=900, remember=true, onClose="valid"){
 const {c,run,m,sdk}=setup(code);const e=c.exports;let permits=0;
 const allow=sdk.EnableAllPlayerDeploy;sdk.EnableAllPlayerDeploy=v=>{if(v)permits++;return allow(v)};
 const time=(t,left=2700-t)=>{m.t=t;m.time=left};
 const poll=async(t,left)=>{time(t,left);e.OngoingGlobal();await flush()};
 const again=async(number,t,left)=>{for(let j=0;j<number;j++)await poll(t,left)};
 time(0);await e.OnGameModeStarted();await flush();
 if(remember)await poll(old);else time(old);
 const et=sdk.GetMatchTimeElapsed, rt=sdk.GetMatchTimeRemaining;
 if(onClose==="err"||onClose==="both_err")sdk.GetMatchTimeElapsed=()=>{throw Error("end unreadable")};
 if(onClose==="zero")sdk.GetMatchTimeElapsed=()=>0;
 if(onClose==="both_err")sdk.GetMatchTimeRemaining=()=>{throw Error("countdown unreadable")};
 e.OnGameModeEnding();sdk.GetMatchTimeElapsed=et;sdk.GetMatchTimeRemaining=rt;
 const start=async(n=1)=>{for(let j=0;j<n;j++)await e.OnGameModeStarted();await flush()};
 const expect=(phase,scores,unlocks)=>assert.deepEqual([run("opening.phase"),m.count.SetGameModeInitialScore,permits],[phase,scores,unlocks]);
 const hold=()=>expect("closed",2,1), live=()=>expect("live",4,2);
 return {e,start,poll,again,time,hold,live,run,m,sdk};
}
(async()=>{
 for(const close of ["err","zero","both_err"])await check("end "+close+" with old high watermark, held old clock then genuine advancing reset",async()=>{
  const r=await rig(900,true,close);await r.start(3);await r.again(160,900,1800);r.hold();
  for(const t of [0,.05,.15,.25])await r.poll(t);r.live()
 });
 await check("all old evidence unreadable, no previously observed match clock => no guess",async()=>{
  const r=await rig(900,false,"both_err");await r.start();for(let j=0;j<60;j++)await r.poll(j/10);r.hold()
 });
 await check("no old elapsed, restored countdown corroborated 6 independent global polls",async()=>{
  const r=await rig(900,false,"err");await r.start(8);await r.again(5,0);r.hold();await r.poll(0);r.live()
 });
 for(const t of [899.75,899,899.001,898.5,400])await check("never start on old clock tick "+t, async()=>{
  const r=await rig();await r.start();await r.again(150,t);r.hold()
 });
 await check("short real round 2.5s resets to 0; quarter-second old jitter rejected",async()=>{
  const r=await rig(2.5);await r.start();await r.again(40,2.25);r.hold();await r.again(6,0);r.live()
 });
 await check("identical short/zero epochs are explicitly held, even with repeated starts",async()=>{
  const r=await rig(0);await r.start(4);await r.again(160,0);r.hold()
 });
 await check("one bad two-clock frame / repeated callback notifications cannot commit",async()=>{
  const r=await rig();r.time(0);await r.start(8);r.e.OnGameModeEnding();await r.poll(0);r.hold();await r.poll(900);r.hold();
  await r.again(5,0);r.hold();await r.poll(0);r.live()
 });
 await check("elapsed advances with old remaining => no unlock",async()=>{
  const r=await rig();await r.start();for(let j=0;j<91;j++)await r.poll(j/10,1800);r.hold();await r.again(6,0);r.live()
 });
 await check("near-start elapsed but remaining + elapsed > configured time => no unlock",async()=>{
  const r=await rig();await r.start();for(const t of [25,25.5,26,27,28,29])await r.poll(t,2700);r.hold()
 });
 await check("missing new remaining cannot grant; observed recovery unblocks",async()=>{
  const r=await rig();await r.start();const saved=r.sdk.GetMatchTimeRemaining;
  r.sdk.GetMatchTimeRemaining=()=>{throw Error("no countdown")};await r.again(10,0);r.hold();
  r.sdk.GetMatchTimeRemaining=saved;await r.again(6,0);r.live()
 });
 await check("actual reset before notification tracked, explicit delayed Start at 45s required",async()=>{
  const r=await rig();for(let i=0;i<=450;i++)await r.poll(i/10);r.hold();await r.start(4);r.hold();await r.poll(45.1);r.live();await r.start(5);r.live()
 });
 await check("missed complete new-round observation window => closed, no timeout override",async()=>{
  const r=await rig();await r.start();await r.again(650,50);r.hold()
 });
 console.log(JSON.stringify({pass:n,fail}));if(fail)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
