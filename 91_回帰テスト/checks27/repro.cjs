'use strict';
// Node.js 24. Run from the extracted Request26 root. No files are written.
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
async function probe(ai,order) {
 const {m,p,e,tick,equalScores,run}=await match();m.players=[p];p.ai=ai;p.alive=true;m.t=100;e.OnPlayerDeployed(p);await flush();m.schedule=true;equalScores(10);
 let trace=[];
 for(const a of order){
 if(a==='K')void e.OnPlayerDied(p);
 if(a==='U')e.OnPlayerUndeploy(p);
 if(a==='?')p.alive=undefined; if(a==='+')p.alive=true;
 if(a==='-')p.alive=false;
 if(a==='R'){p.alive=true;e.OnRevived(p,{id:74,side:1,ai:false,alive:true})}
 if(a==='L')e.OnPlayerLeaveGame(p.id);
 if(a==='T')await tick(m.t+.1);
 if(a==='D'){p.alive=true;e.OnPlayerDeployed(p)}
 if(a==='E')e.OnGameModeEnding();
 if(a==='I')p.invalid=true;
 if(a==='S')p.side=2;
 if(a==='W')m.t+=12;
 await flush();
 trace.push([a,m.s1,m.s2,run('Object.keys(playerScores.lives.get(71)??{}).filter(k=>playerScores.lives.get(71)[k]).join(",")')])
 }
 console.log(JSON.stringify({ai,order,left:m.s1,right:m.s2,trace}))
}
(async()=>{for(const ai of [false,true])for(const order of new Set(['-KUKUE','-KRUE','KU-TE','KU-LE','KU-TILE','KU-DE','KU-UE','KU-UUE','KU-URE','KU-UURE','UK-KRE','UK-KURE','?KUE','?UKE','?UWKRE','KU-TSE','-KSUE','KU-TURE','KU-TRE','KU-TE','KU-E','KU-L','KU-D','?UWKRDE','?UWRDE','KU-TKRE','KU-TUKRE','?UWKDE','?UW-KRE','?U+WKRE','?U+WKDE','KU-TR-KUE','KU-TEE','KU-TRDE','KU-UUD-KUE']))await probe(ai,order)})()


// Node 24.15.0 from TOKAI-Request26 root, source SHA256 BB6BB2B8523EFFFE7932886507E2B780863C92858CDC2BD782AFC3225D7DD053
// First 41 lines from external/request25-extra.cjs. Initial alive=true, score=10/10.
// K death, U undeploy, R revive, L leave, D deploy, E ending, S team switch, I invalidate.
// - false, + true, ? undefined (IsAlive). T advance 100ms with global tick. W jump 12s without tick.
// Observational mock only. No assumption about likelihood of event permutations on servers.
