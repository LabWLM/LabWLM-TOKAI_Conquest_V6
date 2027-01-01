const fs=require('fs'),assert=require('node:assert/strict'),vm=require('vm'),ts=require(process.env.TYPESCRIPT_PATH||'typescript');
const s=fs.readFileSync("script.ts","utf8"),tree=ts.createSourceFile("script.ts",s,ts.ScriptTarget.ES2020,true),labels=JSON.parse(fs.readFileSync('strings.json'));
const names=['message','find','initialTeam','scoreLife','OnPlayerUIButtonEvent','OnRayCastHit','OnRayCastMissed','OnPortalGadgetAimStart','OnPortalGadgetAimStop','OnPortalGadgetFireStart','OnPortalGadgetFireStop'];
const source=tree.statements.filter(x=>ts.isFunctionDeclaration(x)&&names.includes(x.name.text)).map(x=>x.getText(tree).replace(/^export /,'')).join('\n')+'\n'+s.slice(s.indexOf('let areaTx ='));
const js=ts.transpileModule(require('./classes.cjs')(source),{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
const actor=(id,squad='SHADOW',leader=true,bot=false,side=1)=>({id,squad,leader,bot,side,alive:true,down:false,vehicle:false,valid:true,avail:true,slot:true,device:false});
const p=actor(1),f=actor(2,'SHADOW',false),b=actor(3,'SHADOW',true,true),e=actor(4,'SHADOW',true,false,2),o=actor(5,'CHARLIE');
let roster=[p,f,b,e,o],t=0,rays=[],events=[],notices=[],inputs=new Set,ui=new Map,grants=[],otherRays=0,failRay=false,failMenu=false,failUnlock=false,uncertain=false,ignoreGrant=false;
const vec=(x,y,z)=>[x,y,z],same=(a,b)=>a===b;
function add(name,parent,p,label){assert(!ui.has(name));ui.set(name,{name,parent,p,label,alpha:1});}
function del(w){ui.delete(w.name);for(const item of ui.values())if(item.parent===w)del(item);}
let underground=false;
const noop=()=>{},mod={VehicleList:{Marauder:'Marauder',Vector:'Vector',Flyer60:'Flyer60'},Maps:{Subsurface:"Subsurface"},IsCurrentMap:m=>underground&&m==="Subsurface",GetMatchTimeElapsed:()=>t,GetAllPlayers:()=>roster,CountOf:r=>r.length,ValueInArray:(r,i)=>r[i],IsPlayerValid:p=>!!p?.valid,GetObjId:p=>p.id,GetTeam:p=>typeof p==='number'?p:p.side,Equals:same,GetSquad:p=>p.squad,IsValid:x=>!!x,GetSquadName:q=>q,IsSquadLeader:p=>p.leader,GetVariable:k=>k[0][k[1]],ObjectVariable:(p,key)=>[p,key],GetSoldierState:(p,k)=>k==='eye'?[1,5,1]:k==='look'?[1,0,0]:p[k],SoldierStateBool:{IsAISoldier:'bot',IsAlive:'alive',IsManDown:'down',IsInVehicle:'vehicle'},SoldierStateVector:{EyePosition:'eye',GetFacingDirection:'look'},
 Gadgets:{Misc_PortalGadget:'device'},InventorySlots:{GadgetTwo:'two'},HasEquipment:(p,k)=>uncertain?undefined:p[k],AddEquipment:(p,k,slot)=>{assert.equal(slot,'two');assert.equal(k,'device');assert(p.leader&&!p.bot);grants.push(p);if(!ignoreGrant)p[k]=true},IsInventorySlotActive:(p,k)=>p.slot&&k==='two',
 CreateVector:vec,XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2],Add:(a,b)=>a.map((x,i)=>x+b[i]),Multiply:(a,b)=>a.map(x=>x*b),Normalize:v=>v,RayCast:(p,a,b)=>{if(failRay)throw Error('sync');rays.push({p,a,b})},
 UIAnchor:{TopCenter:'tc',Center:'c',BottomLeft:'bl'},UIButtonEvent:{ButtonDown:0,ButtonUp:1},UIBgFill:{Solid:1,None:0},UIDepth:{AboveGameUI:1},GetUIRoot:()=>null,GetUIWidgetName:b=>b.name,FindUIWidgetWithName:n=>{assert(ui.has(n),n);return ui.get(n)},HasUIWidgetWithName:n=>ui.has(n),DeleteUIWidget:del,SetUIWidgetVisible:noop,EnableUIInputMode:(active,p)=>{if(!active&&failUnlock)throw Error('unlock');if(active)inputs.add(p);else inputs.delete(p)},AddUIContainer:(...a)=>add(a[0],a[4],a.at(-1)),AddUIButton:(...a)=>{if(failMenu)throw Error('menu');add(a[0],a[4],a.at(-1))},SetUIButtonEnabled:(w,b)=>w.enabled=b,EnableUIButtonEvent:noop,AddUIText:(...a)=>add(a[0],a.length===6?null:a[4],a.at(-1),a.length===6?a[4]:a[10]),SetUITextLabel:(w,v)=>w.label=v,SetUITextAlpha:(w,v)=>w.alpha=v,SetUITextSize:(w,z)=>w.font=z,SetUIWidgetSize:(w,z)=>w.size=z,GetUIWidgetVisible:()=>true,GetUIWidgetPosition:()=>[340,286,0],GetUITextSize:w=>w.font,GetUITextAlpha:w=>1,SetUIWidgetDepth:noop,SetUIWidgetBgFill:noop,SetUIWidgetBgColor:noop,SetUIWidgetBgAlpha:noop,SetUITextColor:noop,SetUITextAnchor:noop,stringkeys:labels,Message:(k,...values)=>{assert(k);return values.reduce((s,v)=>s.replace('{}',v),k)},DisplayNotificationMessage:(m,p)=>notices.push({m,p})};
const spawned=[],started=[],removed=[],stopped=[];
Object.assign(mod,{IsValid:obj=>!!obj,RuntimeSpawn_Common:{FX_Grenade_Smoke_Detonation:"smoke",FX_Grenade_Smoke_Detonation_Upgraded:"upgraded",FX_Gadget_SmokeBarrage_Cluster_Det:"cluster",FX_Gadget_SmokeBarrage_AirBurst_Det:"airburst"},
 SpawnObject:(kind,pos)=>{assert(['smoke','upgraded','cluster','airburst'].includes(kind));const obj={kind,id:spawned.length+100,pos,t};spawned.push(obj);return obj},
 SetVFXScale:(h,x)=>h.scale=x,SetVFXSpeed:(h,x)=>h.speed=x,GetVFX:id=>spawned.find(v=>v.id===id),EnableVFX:(h,b)=>(b?started:stopped).push(h.id),UnspawnObject:h=>removed.push(h.id)});
const env={mod,BLACK:()=>[0,0,0],b20Round:1,initialEpoch:1,roundFinishing:false,rosterOwners:new Map,pendingRosterChanges:new Map,pendingRosterLeaves:new Map,RuntimeSoldierAvailablePlayerVar:'avail',mixSeen:new Map,scoreLives:new Map,activeMove:p=>null,reviveRayDone:()=>otherRays++,console:{log:l=>events.push(JSON.parse(l.slice(8)))}};
const read=x=>vm.runInNewContext(x,env);read(js);read('squadScores.setRoundActive(true)');
const register=p=>{env.rosterOwners.set(p.id,{player:p});env.mixSeen.set(p.id,{p,ai:p.bot});env.scoreLives.set(p.id,{player:p,held:false,ticketAI:p.bot});env.squadJoin(p,p.id);env.reconcileSquadScores(false)};
roster.forEach(register);env.creditSquad(p,500);const wallet=()=>read('squadAccounts.get("1/SHADOW")?.points');
const tick=(n=1)=>{for(let i=0;i<n;i++){t+=.25;env.slTick(t)}};
const aim=p=>env.OnPortalGadgetAimStart(p),up=p=>env.OnPortalGadgetAimStop(p),fire=p=>env.OnPortalGadgetFireStart(p),stop=p=>env.OnPortalGadgetFireStop(p);
const op=p=>read('slOps.get('+p.id+')'),button=(p,i)=>ui.get(op(p).menu+'_'+i),click=(p,b)=>{env.OnPlayerUIButtonEvent(p,b,mod.UIButtonEvent.ButtonDown);env.OnPlayerUIButtonEvent(p,b,mod.UIButtonEvent.ButtonUp)};
const menu=p=>{fire(p);assert(!inputs.has(p),'not while held');stop(p);assert(inputs.has(p),'menu '+p.id)};
const choose=(p,c=0)=>{menu(p);click(p,button(p,c));assert(!inputs.has(p));tick(3);assert(op(p).dot,'reticle');};
const launch=(p,c=0)=>{choose(p,c);fire(p);stop(p);assert(read('slRays.has('+p.id+')'));};
const hit=p=>env.OnRayCastHit(p,[15,5,1],[0,1,0]);
const accepted=()=>events.filter(x=>x.event==='accepted').length;
const view=p=>ui.get('ConquestSquadScore_'+p.id),clock=p=>/砲撃開始まで|残り|炸裂まで|強化煙幕まで/.test(view(p)?.label)?view(p):undefined;

const mode=process.argv[2], label=process.argv[3], fault=process.argv[4]||'none';
const map=label==='Aftermath_Portal'?'Aftermath':label;
let mapError=false, fxFailed=false, damageAttempts=[], tx=0, rayIndex=0;
Object.assign(mod,{
 Maps:{Abbasid:'Abbasid',Aftermath:'Aftermath',Battery:'Battery',Capstone:'Capstone',Eastwood:'Eastwood',Paradise:'Paradise',Plaza:'Plaza',Subsurface:'Subsurface'},
 IsCurrentMap:m=>{if(mapError)throw Error('mock map read');return map===m},
 CreateRaycastFilter:()=>({}), SetAllRaycastFilters:noop, SetRaycastFilter:noop,
 RaycastFilters:{Terrain:'terrain',StaticModel:'static',Collision:'collision',Vehicle:'vehicle'},
 GetAllVehicles:()=>[], GetObjectPosition:o=>o.pos||[15,5,1],
 ApplyAreaImpulseAndDamage:(at,radius,impulse,damage)=>{if(fault==='sdk_error')throw Error('mock SDK call');damageAttempts.push({at,radius,impulse,damage,t})},
 DealDamage:(victim,amount,giver)=>direct.push({victim,amount,giver,t}),
 SendPortalLogToAdmin:()=>{tx++}
});
mod.RuntimeSpawn_Common.FX_ArtilleryStrike_Explosion_GS='artillery';
const initialSpawn=mod.SpawnObject;
mod.SpawnObject=(kind,pos)=>{if(kind==='artillery'){if(fault==='fx_error'){fxFailed=true;throw Error('mock fx failure')};const obj={kind,id:spawned.length+100,pos,t};spawned.push(obj);return obj}return initialSpawn(kind,pos)};
// Keep the enemy at ground zero. Alternate clear and obstructed cover replies.
const direct=[];
read('Math.random=()=>0');
for (const a of roster) a.pos=[15,5,1];
mod.SoldierStateVector.GetPosition='pos';
mod.SoldierStateNumber={CurrentHealth:'hp',MaxHealth:'maxHp'};
for (const a of roster) {a.hp=100;a.maxHp=100}
env.readyAttackClosed=false; env.pressure={active:true};
env.mixExportAttempts=0; env.mixSentTick=-1; env.mixStage=0;
try{read('tickets.b20Stage = () => 0')}catch{}
e.device=true;tick(5);env.creditSquad(p,9500);env.creditSquad(e,1500);env.creditSquad(o,5000);
assert.equal(wallet(),10000);
if(map==='Subsurface'){
 menu(p);
 for(const c of [0,1,3,4]){
   assert.equal(button(p,c).enabled,false);
   click(p,button(p,c));assert.equal(op(p).pick,-1);
 }
 assert.equal(button(p,2).enabled,true);click(p,button(p,5));assert(!inputs.has(p));assert.equal(wallet(),10000);assert.equal(accepted(),0);
 assert.equal(rays.length,0);assert.equal(damageAttempts.length,0);
 console.log(JSON.stringify({mode,label,fault,accepted:0,points:wallet(),fx:0,damageCalls:0,mapPolicy:'denied'}));
 process.exit(0);
}
launch(p,0);assert.equal(rays.length,1);rayIndex=rays.length;hit(p);
assert.equal(accepted(),1);assert.equal(wallet(),5000);
assert.equal(read('slAccepted.size'),1);
const accept=events.find(x=>x.event==='accepted');
assert.equal(accept.cost,5000);
assert.equal(accept.before,10000);assert.equal(accept.after,5000);
if(fault==='map_error')mapError=true;
for(let i=0;i<160;i++){
 tick();
 while(rayIndex<rays.length){
   const ray=rays[rayIndex++];
   const v=ray.a[1]-ray.b[1]>2000;
   if(v && fault==='ray_miss')env.OnRayCastMissed(ray.p);
   else if(v)env.OnRayCastHit(ray.p,[ray.a[0],5,ray.a[2]],[0,1,0]);
    else if(ray.a[1]>5&&ray.a[1]<5.1&&fault==='none'&&damageAttempts.length%2===0)
      env.OnRayCastHit(ray.p,[15,5.03,1],[0,1,0]);
    else env.OnRayCastMissed(ray.p);
 }
 if(i>120 && events.some(x=>x.event==='complete'&&x.effect==='artillery'))break;
}
const impacts=events.filter(x=>x.event==='art_impact'), done=events.filter(x=>x.event==='complete'&&x.effect==='artillery');
assert.equal(impacts.length,8,JSON.stringify({impacts,events:events.slice(-8)}));
assert.equal(done.length,1,JSON.stringify(events.slice(-8)));
const complete=done[0];
const wanted=fault==='none'?(mode==='fixed'||map==='Abbasid'?8:0):0;
const expectedFX=['fx_error','ray_miss'].includes(fault)?0:8;
assert.equal(complete.shells,8);assert.equal(complete.fx,expectedFX);
assert.equal(complete.damageCalls,wanted);assert.equal(damageAttempts.length,wanted);assert.equal(complete.verified,false);
assert.equal(wallet(),5000);assert.equal(read('slAccepted.size'),0);assert.equal(read('slBusy.size'),0);
assert.equal(impacts.filter(x=>x.fx?.ok===true).length,expectedFX);
if(fault==='none')assert.deepEqual([...new Set(impacts.map(x=>x.area))],[wanted?'issued':'wrong_map']);
if(fault==='map_error')assert.deepEqual([...new Set(impacts.map(x=>x.area))],['prohibited_or_unavailable']);
if(fault==='sdk_error')assert.deepEqual([...new Set(impacts.map(x=>x.area))],['error']);
if(fault==='fx_error')assert.equal(fxFailed,true);
if(wanted){for(const a of damageAttempts){assert.equal(a.radius,5);assert.equal(a.impulse,1);assert.equal(a.damage,0);assert(a.at.every(Number.isFinite))}}
assert.equal(direct.length,wanted/2);
for(const d of direct){assert.equal(d.victim,e);assert.equal(d.amount,100);assert.equal(d.giver,p)}
if(wanted){
 const cover=events.filter(x=>x.event==='art_k81_cover');
 assert.deepEqual(cover.map(x=>x.state),['miss','hit','miss','hit','miss','hit','miss','hit']);
 assert.deepEqual(events.filter(x=>x.event==='art_k81_return').map(x=>x.shell),[1,3,5,7]);
}
const scheduled=read('areaTx'),diagnosticTx=events.filter(x=>x.event==='art_tx').length;
assert.equal(diagnosticTx>0||scheduled>=0||tx>0, mode==='fixed'?fault!=='map_error':map==='Abbasid',JSON.stringify({diagnosticTx,scheduled,tx}));
console.log(JSON.stringify({mode,label,fault,accepted:accepted(),points:wallet(),fx:complete.fx,damageCalls:complete.damageCalls,shells:complete.shells,area:[...new Set(impacts.map(x=>x.area??'no-call'))],verified:complete.verified,diagnosticTx,scheduled,tx}));
