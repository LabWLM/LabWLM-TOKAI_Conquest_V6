'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const helper=fs.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0];
eval(helper+`
(async()=>{
let tests=0,failures=0;
async function check(name,fn){tests++;try{await fn();console.log('PASS '+name)}catch(e){failures++;console.log('FAIL '+name+' '+e.message)}}
const rows=[
 ['T1_zero_T2',358,0,1024.8,1675.2,1],
 ['T2_zero_T1',0,358,1024.8,1675.2,2],
 ['both_zero_draw',0,0,1024.8,1675.2,0],
 ['time_T1',358,100,2699.8,.2,1],
 ['time_T2',100,358,2699.8,.2,2],
 ['time_draw',321,321,2699.8,.2,0]
];
for(const row of rows) await check(row[0]+' native result, no custom result',async()=>{
 const [,a,b,t,remaining,winner]=row;
 const {m,sdk,e,run,ui}=await match();
 const scheduled=[],endCalls=[],hudAdds=[],old=sdk.AddUIText,oldLabel=sdk.SetUITextLabel,labels=[];
 let frame=0;
 sdk.AddUIText=(name,...args)=>{hudAdds.push(name);return old(name,...args)};
 sdk.SetUITextLabel=(name,...args)=>{labels.push(name);return oldLabel(name,...args)};
 sdk.Wait=seconds=>new Promise(cb=>scheduled.push([frame+Math.ceil(seconds*100),cb]));
 sdk.EndGameMode=team=>endCalls.push([team,frame]);
 m.t=t;m.time=remaining;run('tickets.setScore(team(1),'+a+');tickets.setScore(team(2),'+b+')');
 assert.equal(run('OngoingGlobal_End_Game_Condition()'),true);
 void run('OngoingGlobal_End_Game_Action()');await flush();
 assert.equal(run('endingStage'),'effects');
 assert.equal(run('opening.phase'),'closed');
 for(frame=1;frame<=100;frame++) {
   for(const [due,cb] of scheduled.splice(0))if(due<=frame)cb();else scheduled.push([due,cb]);
   await flush();
   if(frame<100)assert.equal(endCalls.length,0);
 }
 assert.deepEqual(endCalls,[[winner,100]]);
 assert.deepEqual([m.s1,m.s2],[a,b]);
 assert(![...hudAdds,...labels,...ui.keys()].some(k=>/^(?:T1|T2)(?:result|left|right)$/.test(k)),'custom result widget leaked');
 for(const id of ['container','Timer'])assert(ui.has(id),'round HUD unexpectedly destroyed: '+id);
 e.OnGameModeEnding();e.OnGameModeEnding();await flush();
 for(frame=101;frame<=280;frame++){
   for(const [due,cb] of scheduled.splice(0))if(due<=frame)cb();else scheduled.push([due,cb]);
   await flush();
 }
 assert.equal(run('endingStage'),'observed');assert.deepEqual(endCalls,[[winner,100]]);
});
console.log(JSON.stringify({tests,failures}));if(failures)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
`);
