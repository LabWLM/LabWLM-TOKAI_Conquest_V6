const fs0=require('fs'),assert=require('node:assert/strict');
eval(fs0.readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0]+`
(async()=>{
for(const missing of [200,202])for(const lead of [0,1,2]){
 const {m,c,tick,run}=await match(({m,sdk})=>{
 m.flags.length=5;m.flags.forEach((f,i)=>f.owner=[1,1,2,2,lead][i]);sdk.IsCurrentMap=x=>x==='Plaza';
 m.fault=(k,args)=>m.t>=40&&m.t<100&&k==='GetCurrentOwnerTeam'&&args[0].id===missing;
 });
 for(let t=1;t<=300;t++){
 await tick(t);if(![32,110,180,300].includes(t))continue;
 for(const side of [1,2]){
 c.out=[];c.viewer=side;
 run('pointGaugeViews.set(99,{viewerTeamId:viewer,layout:"200,201,202,203,204",entries:new Map()});updatePointGaugeSide=(_,v,k)=>{out.push([v,k]);if(out.length===2)throw Error("done")}')
 try{run('updatePointGaugeHud()')}catch(e){if(e.message!=='done')throw e}finally{run('pointGaugeViews.clear()')}
 const [[v,k],[v2,k2]]=c.out;
 const diff=run('pressure.guaranteedDifference()')*(side===1?1:-1);
 assert(Math.abs(v-v2-diff)<1e-6);
 const unknown=!lead&&[110,180].includes(t);
 assert.equal(k,unknown?'unknown':!lead?'tie':side===lead?'advantage':'disadvantage');
 assert.equal(k2,unknown?'unknown':!lead?'tie':side===lead?'disadvantage':'advantage');
 if(!lead)assert(m.s1===1500&&m.s2===1500)
 console.log(missing,lead,t,side,k,v,k2,v2)
 }
 }
}
})().catch(e=>{console.error(e);process.exitCode=1})
`)
