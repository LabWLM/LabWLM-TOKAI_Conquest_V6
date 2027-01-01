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
e.device=true;tick(5);env.creditSquad(p,9500);env.creditSquad(e,1500);env.creditSquad(o,5000);assert.deepEqual(grants,[p,o]);assert(!f.device&&!b.device);fire(f);stop(f);fire(b);stop(b);assert(!inputs.size);
aim(p);up(p);assert(!inputs.has(p));
menu(p);const first=button(p,0);fire(p);stop(p);assert.equal(button(p,0),first);
env.OnPlayerUIButtonEvent(p,first,mod.UIButtonEvent.ButtonUp);assert(inputs.has(p));assert.equal(op(p).pick,-1);
click(p,button(p,5));assert(!inputs.size);
choose(p,0);aim(p);up(p);assert.equal(op(p).pick,-1);assert(!inputs.size&&!rays.length);
underground=true;
menu(p);
for(const i of [0,1,3,4]){
  assert.equal(button(p,i).enabled,false);
  assert.equal(ui.get(op(p).menu+'_ban'+i).label,'使用禁止');
  click(p,button(p,i));
  assert(inputs.has(p)&&op(p).pick===-1);
}
assert.equal(read('slCancelId'),5);assert.equal(button(p,6),undefined);
assert.equal(button(p,2).enabled,true);assert.equal(ui.has(op(p).menu+'_ban2'),false);
assert.deepEqual([...read('slPrices')],[5000,1500,1000,3500,10000]);
click(p,button(p,5));assert(!inputs.size && !rays.length && wallet()===10000);
underground=false;
menu(p);click(p,first);assert(inputs.has(p));click(p,button(p,5));assert(!inputs.size);assert.equal(rays.length,0);
menu(p);fire(p);click(p,button(p,0));tick(3);fire(p);assert.equal(rays.length,0);stop(p);
assert.equal(wallet(),10000);fire(p);fire(p);stop(p);assert.equal(rays.length,1);assert.deepEqual(rays[0].a,[2,5,1]);assert.deepEqual(rays[0].b,[2002,5,1]);
hit(p);hit(p);assert.equal(accepted(),1);assert.equal(wallet(),5000);assert.equal(clock(p).label,labels.g81_wait.replace('{}','12'));assert.equal(clock(f).label,labels.sr_art_time.replace('{}','5000').replace('{}','12'));assert(!clock(e)&&!clock(o)&&!clock(b));
fire(p);stop(p);assert(!inputs.size);
console.log('PASS human leaders only, existing device kept, left release, right cancel, menu cancel, stale button, held Fire blocked, one ray, 5000 pt, squad-private countdown');
p.leader=false;f.leader=true;tick(5);assert(f.device&&p.device);fire(p);stop(p);fire(f);stop(f);assert(!inputs.size);
launch(e,1);hit(e);assert.equal(accepted(),2);assert(clock(e));env.squadLeave(p.id);roster=roster.filter(x=>x!==p);tick(40);assert(view(f).label.includes('砲撃中'));
tick(70);assert(!clock(f));assert.equal(wallet(),5000);assert.equal(events.filter(x=>x.event==='complete').length,2);
console.log('PASS accepted request survives leader change and leave; separate enemy squad concurrent; no post-effect CD');
launch(f,1);f.leader=false;aim(f);f.leader=true;hit(f);assert.equal(accepted(),2);assert.equal(read('slReserved.size'),0);tick(5);
launch(f);f.squad='Other';hit(f);assert.equal(accepted(),2);f.squad='SHADOW';tick(5);
launch(f);f.leader=false;hit(f);assert.equal(accepted(),2);f.leader=true;tick(5);
menu(f);f.leader=false;click(f,button(f,1));assert(!inputs.has(f));f.leader=true;tick(5);
choose(f);f.squad=null;fire(f);assert(!read('slRays.size'));f.squad='SHADOW';tick(5);
launch(f);env.OnRayCastMissed(f);assert.equal(accepted(),2);
launch(f);env.OnRayCastHit(f,[15,20,0],[0,1,0]);assert.equal(accepted(),2);assert(read("slRays.has(2)"));env.OnRayCastMissed(f);
console.log('PASS selection, Fire, callback recheck leadership, no squad, role loss+instant regain, miss, off-ray rejection');
launch(f);tick(21);assert(read('slDraining.has(2)'));fire(f);stop(f);assert(!inputs.has(f));hit(f);assert.equal(accepted(),2);
choose(f);failRay=true;fire(f);stop(f);failRay=false;assert(!read('slDraining.has(2)'));assert.equal(read('slRays.size'),0);
launch(f,1);hit(f);assert.equal(accepted(),3);
env.slDeath(f);tick(5);assert(!op(f));assert(clock(f)||view(f).label.includes("砲撃中"));assert.equal(wallet(),3500);
env.slDeploy(f);register(f);tick(5);assert(op(f));assert.equal(grants.filter(x=>x===f).length,1);
console.log('PASS timed-out ray quarantined, late reply discarded, synchronous exception recoverable, death invalidates, fresh life rechecks kit');
menu(o);o.vehicle=true;tick();assert(!inputs.has(o));o.vehicle=false;tick(5);
choose(o);o.slot=false;tick();assert.equal(op(o).pick,-1);o.slot=true;tick(5);
failMenu=true;fire(o);stop(o);failMenu=false;assert(!inputs.has(o));menu(o);failUnlock=true;click(o,button(o,5));assert(inputs.has(o));failUnlock=false;tick();assert(!inputs.has(o));
menu(o);tick(121);assert(!inputs.has(o));assert.equal(read('slBusy.size'),0);
launch(o);env.squadLeave(o.id);roster=roster.filter(x=>x!==o);
const replacement=actor(o.id,'CHARLIE');roster.push(replacement);register(replacement);env.creditSquad(replacement,5000);tick(5);launch(replacement);hit(o);assert.equal(accepted(),3);hit(replacement);assert.equal(accepted(),4);
menu(e);env.resetSquadScores();assert(!inputs.size);assert.equal(read('slAccepted.size+slBusy.size+slRays.size+slOps.size+slDraining.size'),0);
assert(![...ui.keys()].some(n=>n.startsWith('SR')));assert.equal(wallet(),undefined);
console.log('PASS vehicle, switch, UI exception and timeout restore input, ID reuse, round cleanup; accepted paid smoke and artillery in isolated mock');
const extra=s.slice(s.indexOf('let areaTx ='));
assert(extra.startsWith('let areaTx ='));
assert.deepEqual([...read('slOptions')],['sr_art','sr_smoke','sr_supply','sr_apc','sr_jb2']);
assert(!/mod\.(SpotTarget|SetFriendlyFire|ForceSwitchInventory|RemoveEquipment|EnableInputRestriction)/.test(extra));
const sourceFns=tree.statements.filter(x=>ts.isFunctionDeclaration(x)&&x.name&&x.getStart()>=s.indexOf('let areaTx ='));
assert.deepEqual(sourceFns.filter(fn=>fn.getText().includes('mod.DealDamage(')).map(fn=>fn.name.text),['k81Fire','jb2Hit']);
console.log('PASS five priced supports, damage only via checked artillery and JB-2 paths, no forced selection');
