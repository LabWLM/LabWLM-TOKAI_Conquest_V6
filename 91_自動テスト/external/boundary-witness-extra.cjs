'use strict';
// Node.js 24. Run from the extracted Request25 root. No files are written.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
// The supplied mock imports TypeScript but never calls it.
process.env.TYPESCRIPT_PATH = 'node:module';
const {setup,flush,hash} = require(path.resolve('tests/sdk.cjs'));
const source = fs.readFileSync('script.ts','utf8');
const names = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
const js = stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,''));
const code = new vm.Script(js+'\nObject.assign(exports,{'+names.join(',')+'});');
let total=0, differences=0;
function check(name, actual, expected) {
  total++;
  const ok=JSON.stringify(actual)===JSON.stringify(expected);
  if (!ok) differences++;
  console.log(JSON.stringify({name,actual,expected,ok}));
}
async function match(configure=()=>{}) {
  const x=setup(code),{m,c,run,wait,sdk}=x;
  x.e=c.exports;
  Object.assign(sdk,{GetCapturePoint:id=>m.flags.find(p=>p.id===id),
    IsValid:v=>v!=null,XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2]});
  m.flags.forEach(f=>f.owner=0);
  configure(x);
  run('OngoingGlobal_Initialise_Action()');
  await x.start();
  await flush();
  x.tick=async t=>{
    m.t=t;
    for(const [due,f] of wait.splice(0)) {
      if(due<=t+1e-6) f(); else wait.push([due,f]);
    }
    x.e.OngoingGlobal();
    await flush();
  };
  x.equalScores=n=>run('tickets.setScore(team(1),'+n+');tickets.setScore(team(2),'+n+')');
  return x;
}
async function flags(when,id,n) {
  const {m,tick,equalScores}=await match(({m,sdk})=>{
    m.flags.length=5;
    m.flags.forEach((f,i)=>f.owner=[1,1,2,2,0][i]);
    sdk.IsCurrentMap=x=>x==='Plaza';
  });
  equalScores(n);
  let faulted=false;
  m.fault=(k,a)=>{
    if(!faulted && m.t>=when && k==='GetCurrentOwnerTeam' && a[0].id===id) return faulted=true;
    return false;
  };
  for(let i=0;i<=440*4&&!m.goal.length;i++) await tick(i/4);
  check(['flag',when,id,n].join('/'),[faulted,m.s1,m.s2,m.goal],[id!==-1,n,n,[]]);
}
async function layout(mode) {
  const {m,tick,run}=await match(({m,sdk})=>{
    m.flags.length=3; // Only the first three of five points can be read.
    m.flags.forEach((f,i)=>{f.owner=[1,1,2][i]; f.pos=[-570.7238,53.9695,-143.9811]});
    sdk.IsCurrentMap=x=>x==='Aftermath' && (mode!=='lateMap'||m.t>10);
    if(mode==='positionError') sdk.GetObjectPosition=()=>{throw Error('missing')};
  });
  for(let i=0;i<=440*4;i++) await tick(i/4);
  // A coordinate outage no longer invents five objectives.
  check('layout/'+mode,[run('pressure.verifiedCount'),m.s1,m.s2],[mode==='positionError'?0:5,1500,1500]);
}
async function death(ai,order,extra) {
  const {m,p,e,tick,equalScores}=await match();
  m.players=[p];p.ai=ai;p.alive=true;m.t=100;
  e.OnPlayerDeployed(p);
  await flush();
  m.schedule=true;
  equalScores(1);
  function fire(list){
    for(const a of list) {
      if(a==='U') e.OnPlayerUndeploy(p); else void e.OnPlayerDied(p);
    }
  }
  fire(order);
  m.t=100.05;p.alive=false;
  fire(extra);
  for(const d of [.1,.25,.5,1]) await tick(100+d);
  // Use a real coherent expiry, not a fabricated early one-second clock.
  m.time=1;
  await tick(2699);
  for(let d=1;d<32;d++){m.time=Math.max(0,1-d);await tick(2699+d);}
  check(['death',ai?'bot':'human',order,extra||'once'].join('/'),[m.s1,m.s2,m.goal],[0,1,[2]]);
}
async function boundary(mode) {
  const {m,e,tick,run}=await match();
  m.schedule=true;m.time=0;
  await tick(2699);
  if(mode==='effects') {void e.OnGameModeStarted();await flush()}
  for(let i=1;i<=50;i++)await tick(2699+i*.5);
  m.schedule=false;m.time=2700;m.t=0;
  if(mode==='returned')await e.OnGameModeStarted();
  e.OnGameModeEnding();
  await flush();await flush();
  if(mode==='ordered')await e.OnGameModeStarted();
  for(let j=0;j<7;j++){m.time=2700-j/30;await tick(j/30)}
  check('boundary/'+mode,[run('opening.phase'),run('mod.GetVariable(GameOngoingGlobalVar)'),m.count.SetGameModeInitialScore],['live',true,4]);
}
(async()=>{
  console.log(JSON.stringify({node:process.version,sha256:hash(source),exports:names.length}));
  await flags(40,-1,1500);
  for(const id of [200,202]) {
    for(const n of [1500,90])await flags(200,id,n);
    for(const n of [1500,10])await flags(40,id,n);
  }
  for(const mode of ['correct','positionError','lateMap'])await layout(mode);
  for(const ai of [false,true])for(const order of ['KU','UK'])for(const extra of ['','K','U','KU'])await death(ai,order,extra);
  for(const mode of ['ordered','effects','returned'])await boundary(mode);
  console.log(JSON.stringify({total,differences}));
  if(differences)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=2});
