const assert=require('node:assert/strict'), fs0=require('node:fs');
const before=fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0];
eval(before + `
(async()=>{
let fails=0, cases=0;
const check=(name,fn)=>{cases++;try{fn();console.log('PASS',name)}catch(e){fails++;console.log('FAIL',name,e.message)}};
for (const mode of ['early','ack-first','repeated','fresh','ack-lost']) {
 const {m,sdk,e,run}=await match();
 // Round 1 has two opening and two result-basis writes. Round 2 adds two.
 const scored=()=>m.count.SetGameModeInitialScore||0;
 let frame=0, queued=[];
 let deploys=0;
 sdk.EnableAllPlayerDeploy=on=>{if(on)deploys++;m.gate=on};
 sdk.Wait=t=>new Promise(resolve=>queued.push([frame+Math.ceil(t*30),resolve]));
 const step=async()=>{frame++;for(const [due,cb] of queued.splice(0))if(due<=frame)cb();else queued.push([due,cb]);e.OngoingGlobal();await flush()};
 m.t=911;m.time=1789;
 run('tickets.setScore(team(1),0)');await step();
 if(['early','repeated','ack-lost'].includes(mode)){void e.OnGameModeStarted();await flush()}
 for(let j=0;j<280;j++)await step();
 if(mode!=='ack-lost') e.OnGameModeEnding();
 await flush();
 if(mode==='fresh'){m.t=.2;m.time=2699.8}
 if(['ack-first','repeated','fresh'].includes(mode)){void e.OnGameModeStarted();await flush()}
 if(mode!=='fresh'){
   for(let j=0;j<660;j++) {m.t=911+j/30;await step()}
   check(mode+' keeps old clock closed',()=>{assert.equal(scored(),4);assert.equal(deploys,0);assert.equal(run('opening.phase'),'closed')});
 }
 for(let j=0;j<760;j++){m.t=j/30;m.time=2700-m.t;await step()}
 check(mode+' opens next only once',()=>{assert.equal(scored(),6);assert.equal(deploys,1);assert.equal(run('opening.phase'),'live')});
}
for(const [name,assign] of [['equal_with_uncertainty',60],['lead_with_uncertainty',84],['genuine_tie',0]]) {
 const {m,c,run}=await match(({m,sdk})=>{m.flags.length=5;m.flags[0].owner=1;if(assign===0)m.flags[2].owner=2;sdk.IsCurrentMap=x=>x==='Plaza'});
 run('pressure.begin(0)');
 m.fault=(k,a)=>Boolean(assign)&&k==='GetCurrentOwnerTeam'&&a[0].id===200&&m.t>=40&&m.t<100;
 const read=t=>{m.t=t;run('pressure.refreshTicketBleedOwnership('+t+')')};
 read(40); m.flags[2].owner=2; if(assign)read(assign);read(100);
 for(const side of [1,2]){
   c.out=[];c.viewer=side;
   run('pointGaugeViews.set(99,{viewerTeamId:viewer,layout:"200,201,202,203,204",entries:new Map()});updatePointGaugeSide=(_,v,k)=>{out.push([v,k]);if(out.length===2)throw Error("done")}');
   try{run('updatePointGaugeHud()')}catch(e){if(e.message!=='done')throw e}finally{run('pointGaugeViews.clear()')}
   check(name+' side '+side,()=>{
     assert.equal(c.out.length,2);
     if(name==='equal_with_uncertainty'){assert.equal(run('pressure.receivingTeam()'),0);assert.deepEqual(Array.from(c.out,x=>x[1]),['unknown','unknown']);}
     else if(name==='genuine_tie')assert.deepEqual(Array.from(c.out,x=>x[1]),['tie','tie']);
     else {const d=run('pressure.guaranteedDifference()');assert(d>0);assert.equal(c.out[side===1?0:1][0],d);assert.equal(c.out[side===1?1:0][0],0)}
   })
 }
}
console.log('total='+cases+' failed='+fails);if(fails)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
`);
