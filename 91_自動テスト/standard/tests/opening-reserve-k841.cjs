"use strict";
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
process.env.TYPESCRIPT_PATH='node:module';
const {setup}=require('./sdk.cjs');
const source=fs.readFileSync('script.ts','utf8');
const code=new vm.Script(stripTypeScriptTypes(source.replace(/^import .*$/m,'const modlib=require("modlib");').replace(/^export /gm,'')));
function fixture(immediate=false){
 const x=setup(code),{m,run,sdk,c}=x;
 c.Date=class extends Date{static now(){return 1800000000000+m.t*1000}};
 m.players=[{id:10,side:1,ai:false,alive:false},{id:11,side:1,ai:false,alive:false},...Array.from({length:31},(_,i)=>({id:100+i,side:2,ai:false,alive:false}))];
 const calls=[],logs=[]; c.console.log=s=>logs.push(String(s));
 sdk.SetTeam=(p,to)=>{calls.push([p.id,to]);if(immediate)p.side=to};
 run('takeInitialRoster()');m.t=10;
 run('shuffle.qualifiedAt.set(initialSlots.get(10),{ms:Date.now()-3000,pre:true});shuffle.qualifiedAt.set(initialSlots.get(11),{ms:Date.now()-3000,pre:true})');
 assert.equal(run('shuffle.send(initialSlots.get(10),2,false)'),true);
 return {...x,calls,logs};
}
let tests=0;
{
 const {run,calls,logs}=fixture();
 assert.equal(run('capacityBlock(initialSlots.get(11),2,"shuffle",true)'),"team_full");
 run('initialSlots.delete(10)');
 assert.equal(run('capacityBlock(initialSlots.get(11),2,"shuffle_set",true)'),"team_full");
 const plan=JSON.parse(logs.find(s=>s.includes('"event":"shuffle_plan_only"')).split('[P3MOVE] ')[1]);
 assert.deepEqual([plan.actual,plan.reserved,plan.retired,plan.unknown],[31,1,1,0]);
 assert.deepEqual(calls,[[10,2]]);tests++;
}
{
 const {run,m}=fixture();
 run('initialSlots.delete(10)');
 // A confirmed target seat is counted once; if readback rolls back, claim is again counted.
 m.players[0].side=2;m.players.pop();
 const seen=run('(()=>{const s={free:0};const why=capacityBlock(initialSlots.get(11),2,"shuffle",true,s);return JSON.stringify([why,s.free])})()');
 assert.deepEqual(JSON.parse(seen),["",1]);
 m.players[0].side=1;m.players.push({id:140,side:2,ai:false,alive:false});
 assert.equal(run('capacityBlock(initialSlots.get(11),2,"shuffle",true)'),"team_full");tests++;
}
{
 const {run,m,c,calls}=fixture();
 run('initialSlots.delete(10);enrolledIds.delete(10)');
 c.replacement={id:10,side:1,ai:false,alive:false};m.players[0]=c.replacement;
 run('openingMember(replacement,"scan");shuffle.qualifiedAt.set(initialSlots.get(10),{ms:Date.now()-3000,pre:true})');
 assert.equal(run('shuffle.send(initialSlots.get(10),2,false)'),false);
 assert.deepEqual(calls,[[10,2]]);tests++;
}
{
 const {run,m,calls}=fixture(true);
 // Normal confirmed response: there is no retired claim, no extra hold.
 assert.equal(run('shuffle.retiredReservations().length'),0);
 assert.equal(run('capacityBlock(initialSlots.get(11),2,"shuffle",true)'),"team_full");
 m.players.pop();
 assert.equal(run('shuffle.send(initialSlots.get(11),2,false)'),true);
 assert.deepEqual(calls,[[10,2],[11,2]]);
 run('closeOpening()');assert.equal(run('shuffle===undefined'),true);tests++;
}
console.log(JSON.stringify({tests,failures:0}));
