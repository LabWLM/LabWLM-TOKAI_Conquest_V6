'use strict';
// Actual generated ContributionAudit + sameRosterPlayer and B20 snapshot entry.
// Isolated VM with only a synthetic identity/score-observation SDK. No game.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(process.argv[2]||path.resolve('script.ts'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return source.slice(i,j);}
const clazz=between('class ContributionAudit {','const contributionAudit=new ContributionAudit();');
const eq=between('function sameRosterPlayer(','function obsoleteRosterActor(');
const bkind=between('  b20Kind(p:','  b20Leave(');
const bsample=between('  b20Sample(k:','  b20Begin()');
const script=new vm.Script(stripTypeScriptTypes(eq+'\n'+clazz+'\nconst contributionAudit=new ContributionAudit();\nclass B20Probe { b20Active=true;b20Round=1;b20N=0;b20Errors=0;b20X=[];b20Y=[];\nb20Row(side,pop){return pop;}\n'+bkind+'\n'+bsample+'\n}\nglobalThis.ca=contributionAudit;globalThis.b20=new B20Probe();'));
const person=(id,actor,side=1,ai=false)=>({id,actor,side,ai,valid:true});
const clone=p=>({...p});
function setup(){
  const owners=new Map(),leaves=new Map(),changes=new Map(),mixSeen=new Map(),logs=[],squad=[];
  const calls={valid:0,id:0,equals:0,all:0},game={players:[],t:0};
  const sdk={
    IsPlayerValid:p=>{calls.valid++;return p?.valid===true;},
    GetObjId:p=>{calls.id++;if(p?.idThrow)throw Error('synthetic id failure');return p?.id;},
    Equals:(a,b)=>{calls.equals++;if(a?.eqThrow||b?.eqThrow)throw Error('synthetic eq failure');
      if(a?.eqUnknown||b?.eqUnknown)return undefined;
      return a?.id===b?.id&&a?.actor===b?.actor;},
    GetAllPlayers:()=>{calls.all++;return game.players;}, CountOf:r=>r.length,GetMatchTimeElapsed:()=>game.t
  };
  const context=vm.createContext({mod:sdk,rosterOwners:owners,pendingRosterLeaves:leaves,pendingRosterChanges:changes,mixSeen,
    portalIndices:n=>Array.from({length:n},(_,i)=>i),portalValue:(r,i)=>r[i],initialTeam:p=>p.side,
    squadScores:{sqEmit:(...x)=>squad.push(x)},console:{log:s=>logs.push(s)}});
  script.runInContext(context);
  const ca=context.ca;ca.begin(1);
  const attach=p=>{const owner={player:p};owners.set(p.id,owner);return owner;};
  const entry=(p,more={})=>({id:p.id,p,side:p.side,kind:p.ai?1:0,...more});
  const sample=(t,items,complete=true,dupes=[])=>ca.sample(t,items,complete,2,'P',dupes);
  const byId=id=>ca.current.get(id);
  const sec=(row,side=1,kind=0)=>row?.parts.get(side*3+kind)?.sec??0;
  const score=(row,category=0,side=1,kind=0)=>row?.parts.get(side*3+kind)?.score[category]??0;
  const total=()=>ca.unknownAwards.reduce((a,b)=>a+b,0)+ca.rows.reduce((a,r)=>a+[...r.parts.values()].reduce((v,p)=>v+p.score.reduce((q,x)=>q+x,0),0),0);
  const resetCalls=()=>Object.keys(calls).forEach(k=>calls[k]=0);
  const b20sample=(t,players)=>{game.t=t;game.players=players;context.b20.b20Sample('P');};
  return {owners,leaves,changes,mixSeen,logs,squad,calls,game,sdk,ca,attach,entry,sample,byId,sec,score,total,resetCalls,b20sample,b20:context.b20};
}
const parseLog=(logs,tag)=>logs.filter(s=>s.startsWith('['+tag+'] ')).map(s=>JSON.parse(s.slice(tag.length+3)));
let tests=0,failures=0;
function check(name,fn){tests++;try{fn();console.log(JSON.stringify({name,pass:true}));}catch(err){failures++;console.log(JSON.stringify({name,pass:false,error:String(err),stack:err.stack}));}}
check('direct ref stable time',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);s.sample(30,[s.entry(p)]);
 assert.equal(s.sec(s.byId(1)),30);assert.equal(s.calls.equals,0);assert.equal(s.calls.all,0);
});
check('fresh wrappers SDK true bounded single compare per row',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(clone(p))]);s.sample(30,[s.entry(clone(p))]);
 assert.equal(s.sec(s.byId(1)),30);assert.equal(s.calls.equals,2);assert.equal(s.calls.valid,4);assert.equal(s.calls.id,4);assert.equal(s.calls.all,0);
});
check('same snapshot positive owner proof skips redundant compare',()=>{
 const s=setup(),p=person(1,'a'),owner=s.attach(p);
 s.sample(0,[s.entry(clone(p),{witness:p,proofOwner:owner})]);assert(s.byId(1));assert.equal(s.calls.equals,0);
});
check('stale owner proof does not override direct false',()=>{
 const s=setup(),old=person(1,'old'),owner=s.attach(old),next=person(1,'new');s.attach(next);
 s.sample(0,[s.entry(old,{witness:old,proofOwner:owner})]);assert.equal(s.ca.rows.length,0);assert.equal(s.calls.equals,1);
});
check('unrelated bare witness cannot override false',()=>{
 const s=setup(),p=person(1,'owner'),q=person(1,'other');s.attach(p);
 s.sample(0,[s.entry(q,{witness:p})]);assert.equal(s.ca.rows.length,0);assert.equal(s.calls.equals,1);
});
check('SDK comparison throw and unknown reject',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);
 s.sample(0,[s.entry({...p,eqThrow:true})]);s.sample(30,[s.entry({...p,eqUnknown:true})]);assert.equal(s.ca.rows.length,0);
});
check('invalid observed or owner wrapper rejects even supplied proof',()=>{
 const s=setup(),p=person(1,'a'),owner=s.attach(p);
 s.sample(0,[s.entry({...p,valid:false},{witness:p,proofOwner:owner})]);assert.equal(s.ca.rows.length,0);
 p.valid=false;s.sample(30,[s.entry({...p,valid:true},{witness:p,proofOwner:owner})]);assert.equal(s.ca.rows.length,0);
});
check('leave pending clears attribution at sample and award',()=>{
 const s=setup(),p=person(1,'a'),owner=s.attach(p);s.sample(0,[s.entry(p)]);
 s.leaves.set(1,{owner});s.ca.award(p,10,0);s.sample(30,[s.entry(p)]);
 assert.equal(s.ca.unknownAwards[0],10);assert.equal(s.sec(s.byId(1)),0);assert.equal(s.byId(1).gap,30);
});
check('change pending blocks both fast and fresh award/observation',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);s.changes.set(1,{});
 s.ca.award(p,5,0);s.ca.award(clone(p),7,0);s.sample(30,[s.entry(clone(p))]);
 assert.equal(s.ca.unknownAwards[0],12);assert.equal(s.sec(s.byId(1)),0);
});
check('award before first sample stays global unknown',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.ca.award(p,13,3);s.sample(0,[s.entry(p)]);
 assert.equal(s.ca.unknownAwards[3],13);assert.equal(s.score(s.byId(1),3),0);
});
check('fresh award exactly one candidate and flag accounting, no persistent refs',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);s.resetCalls();
 const size=s.ca.refs.size;s.ca.award(clone(p),50,5,201);
 assert.equal(s.score(s.byId(1),5),50);assert.equal(s.byId(1).parts.get(3).point[1],1);
 assert.equal(s.calls.equals,1);assert.equal(s.calls.valid,2);assert.equal(s.calls.id,2);assert.equal(s.calls.all,0);assert.equal(s.ca.refs.size,size);
});
check('cached distinct wrapper award revalidates one positive compare, no scan',()=>{
 const s=setup(),p=person(1,'a'),q=clone(p);s.attach(p);s.sample(0,[s.entry(q)]);s.resetCalls();s.ca.award(q,20,0);
 assert.equal(s.score(s.byId(1)),20);assert.equal(s.calls.equals,1);assert.equal(s.calls.all,0);assert.equal(s.calls.valid,2);assert.equal(s.calls.id,2);
});
check('cached wrapper later false or throw cannot inherit snapshot proof',()=>{
 const s=setup(),p=person(1,'a'),q=clone(p);s.attach(p);s.sample(0,[s.entry(q)]);
 q.actor='other';s.ca.award(q,17,0);q.actor='a';q.eqThrow=true;s.ca.award(q,19,0);
 assert.equal(s.ca.unknownAwards[0],36);assert.equal(s.score(s.byId(1)),0);
});
check('invalid cached wrapper or invalid owner does not credit',()=>{
 const s=setup(),p=person(1,'a'),q=clone(p);s.attach(p);s.sample(0,[s.entry(q)]);
 q.valid=false;s.ca.award(q,17,0);q.valid=true;p.valid=false;s.ca.award(q,19,0);
 assert.equal(s.ca.unknownAwards[0],36);assert.equal(s.score(s.byId(1)),0);
});
check('ID reuse rejects old cache without fallback and preserves previous alias',()=>{
 const s=setup(),old=person(1,'old'),next=person(1,'new');s.attach(old);s.sample(0,[s.entry(old)]);
 s.ca.award(old,3,0);s.attach(next);s.resetCalls();s.ca.award(old,5,0);assert.equal(s.calls.equals,0);
 s.sample(30,[s.entry(next)]);s.ca.award(old,7,0);s.ca.award(next,11,0);
 assert.equal(s.ca.rows.length,2);assert.equal(s.score(s.ca.rows[0]),3);assert.equal(s.score(s.byId(1)),11);assert.equal(s.ca.unknownAwards[0],12);
});
check('same ref double observation counts one interval',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);s.sample(30,[s.entry(p),s.entry(p)]);
 assert.equal(s.ca.rows.length,1);assert.equal(s.sec(s.byId(1)),30);assert.equal(s.ca.rejected,0);
});
check('SDK positive distinct wrappers repeated identical evidence counts one',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);s.sample(30,[s.entry(clone(p)),s.entry(clone(p))]);
 assert.equal(s.sec(s.byId(1)),30);assert.equal(s.ca.rejected,0);
});
check('distinct person same ID quarantines first and later, prior row dirty',()=>{
 const s=setup(),p=person(1,'a'),q=person(1,'b');s.attach(p);s.sample(0,[s.entry(p)]);s.sample(30,[s.entry(p),s.entry(q)]);s.ca.award(p,8,0);
 assert.equal(s.sec(s.byId(1)),0);assert.equal(s.byId(1).dirty,true);assert.equal(s.ca.unknownAwards[0],8);
});
check('same ref conflicting side/kind rejects both',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p),s.entry(p,{side:2})]);
 assert.equal(s.ca.rows.length,0);assert(s.ca.rejected>=2);
});
check('actual B20 duplicate conflict keeps population legacy first row but CA excludes first',()=>{
 const s=setup(),p=person(1,'a'),q=person(1,'b',2);s.attach(p);s.mixSeen.set(1,{p,ai:false});s.b20sample(0,[p,q]);
 const b=parseLog(s.logs,'P3B20').at(-1);assert.equal(b.a[0],1);assert.equal(b.b[0],0);assert.equal(b.e,1);
 assert.equal(s.ca.rows.length,0);assert.equal(s.squad.length,1);
});
check('actual B20 same-owner witness reused only for that sampled generation',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.mixSeen.set(1,{p,ai:false});s.b20sample(0,[clone(p)]);
 assert(s.byId(1));assert.equal(s.calls.equals,1,'B20 positive proof only, no redundant comparison');assert.equal(s.calls.all,1);
});
check('actual B20 mix witness distinct from owner is no identity proof',()=>{
 const s=setup(),p=person(1,'owner'),q=person(1,'other');s.attach(p);s.mixSeen.set(1,{p:q,ai:false});s.b20sample(0,[clone(q)]);
 assert.equal(s.ca.rows.length,0);assert.equal(s.calls.equals,2);
});
check('incomplete/missing/team boundary gap and no stale award; fresh stable next state',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);s.sample(30,[],false);s.ca.award(p,3,0);
 p.side=2;s.ca.invalidate(1);s.sample(60,[s.entry(p)]);s.ca.award(clone(p),5,0);s.sample(90,[s.entry(p)]);
 assert.equal(s.sec(s.byId(1),1),0);assert.equal(s.sec(s.byId(1),2),30);assert.equal(s.byId(1).gap,60);assert.equal(s.ca.unknownAwards[0],3);assert.equal(s.score(s.byId(1),0,2),5);
});
check('retirement and round reset protect different life and old references',()=>{
 const s=setup(),p=person(1,'old');s.attach(p);s.sample(0,[s.entry(p)]);s.ca.retire(1);s.ca.award(p,2,0);
 assert.equal(s.ca.unknownAwards[0],2);s.sample(30,[s.entry(p)]);assert.equal(s.byId(1),undefined);
 s.ca.end(31,4,false);s.ca.award(p,9,0);s.ca.begin(2);const q=person(1,'new');s.attach(q);s.sample(0,[s.entry(q)]);s.ca.award(p,3,0);
 assert.equal(s.ca.rows.length,1);assert.equal(s.ca.unknownAwards[0],3);assert.equal(s.score(s.byId(1)),0);
});
check('all eligible award points preserved across good, false, throw, dirty and unknown flags',()=>{
 const s=setup(),p=person(1,'a');s.attach(p);s.sample(0,[s.entry(p)]);
 s.ca.award(p,10,0);s.ca.award(clone(p),20,6,-1);s.ca.award(person(1,'other'),30,1);
 s.ca.award({...p,eqThrow:true},40,2);s.ca.invalidate(1);s.ca.award(p,50,3);
 assert.equal(s.total(),150);assert.equal(s.score(s.byId(1),0),10);assert.equal(s.score(s.byId(1),6),20);assert.equal(s.byId(1).parts.get(3).point[13],1);
 assert.equal(s.ca.unknownAwards[1],30);assert.equal(s.ca.unknownAwards[2],40);assert.equal(s.ca.unknownAwards[3],50);
});
console.log(JSON.stringify({tests,failures}));if(failures)process.exitCode=1;