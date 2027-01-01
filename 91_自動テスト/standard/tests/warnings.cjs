const fs=require('fs'),setup=fs.readFileSync('tests/request.cjs','utf8').split('e.device=true;tick(5);')[0].replace('env.creditSquad(p,500);','').replace("['smoke','upgraded'","['arty','smoke','upgraded'");
const run=String.raw`
mod.RuntimeSpawn_Common.FX_ArtilleryStrike_Explosion_GS='arty';
mod.RuntimeSpawn_Common.WorldIcon='marker';mod.RuntimeSpawn_Common.SFX_Projectiles_FlyBys_Shells_Artillery_Incoming_OneShot3D='sound';
mod.CreateRaycastFilter=()=>({});mod.RaycastFilters={Terrain:1,Collision:2,StaticModel:3,Vehicle:4};mod.SetAllRaycastFilters=()=>{};mod.SetRaycastFilter=(f,k,v)=>{f[k]=v};
mod.Maps={Abbasid:1,Subsurface:2};mod.IsCurrentMap=m=>m===mod.Maps.Abbasid;mod.SoldierStateNumber={MaxHealth:'max',CurrentHealth:'hp'};mod.SoldierStateVector.GetPosition='pos';
mod.GetAllVehicles=()=>[];
const calls=[],markers=[],sounds=[],plays=[],despawn=[],baseSpawn=mod.SpawnObject,baseRemove=mod.UnspawnObject;
const direct=[];
mod.ApplyAreaImpulseAndDamage=(...args)=>calls.push([...args,t]);
mod.DealDamage=(victim,amount,giver)=>direct.push({victim,amount,giver});
mod.SpawnObject=(kind,pos,rot)=>{
 if(kind==='arty')return baseSpawn(kind,pos,rot);
 if(mode==='absent')return -1;
 const h={kind,pos,id:900+markers.length+sounds.length};
 (kind==='marker'?markers:sounds).push(h);return mode==='numeric'?h.id:h
};
mod.GetWorldIcon=id=>markers.find(x=>x.id===id);mod.GetSFX=id=>sounds.find(x=>x.id===id);
let retry=mode==='retry';
mod.UnspawnObject=h=>{if(h.kind==='arty')return baseRemove(h);if(retry){retry=false;throw Error()}despawn.push(h)};
mod.WorldIconImages={DangerPing:44};
let leaks=0;
mod.SetWorldIconOwner=(h,side)=>{if(mode==='owner')throw Error('denied');h.side=side};
mod.EnableWorldIconImage=(h,b)=>{if(b&&!h.side)leaks++;h.visible=b};
mod.EnableWorldIconText=(h,b)=>{if(b&&!h.side)leaks++;h.txt=b};
mod.SetWorldIconImage=(h,k)=>h.key=k;mod.SetWorldIconColor=noop;mod.SetWorldIconText=(h,s)=>h.label=s;
mod.PlaySound=(...args)=>{if(mode==='mute')throw Error('audio');plays.push([...args,t])};
mod.StopSound=h=>h.stopped=true;
for(const x of roster){x.pos=[15,5,1];x.hp=x.max=100}
o.pos=[31.26,5,1];f.pos=[31.25,5,1];
const impacts=read('artBegin([15,5,1],0).spots');
assert.equal(impacts.length,8);
for(const {axis:[x,y,z]} of impacts){
  assert.equal(y,5);
  assert(Math.hypot(x-15,z-1)<=11.25+1e-10);
}
if(mode==='normal'){
  const sample=read('(()=>{const rand=Math.random;try{const draws=[0,.25,.25,1];Math.random=()=>draws.shift()??0;return artBegin([0,0,0],0).spots}finally{Math.random=rand}})()');
  assert.deepEqual([...sample[0].axis],[5.625,0,0]);
  assert(Math.abs(sample[1].axis[0])<1e-10);
  assert.equal(sample[1].axis[2],11.25);
}
const badge=x=>[...ui.values()].filter(w=>w.p===x&&w.name.startsWith('TOKAI_ArtWarn_')).length;
const draw=mod.AddUIText,placements=[];
mod.AddUIText=(...a)=>{if(a[0].startsWith('TOKAI_ArtWarn_'))placements.push(a);draw(...a)};
tick(5);env.creditSquad(p,10000);env.creditSquad(o,5000);launch(p,0);hit(p);
assert.equal(placements.length,2);
for(const args of placements){assert.deepEqual([...args[1]],[0,242,0]);assert.deepEqual([...args[2]],[560,54,0]);assert.equal(args[3],mod.UIAnchor.TopCenter);assert.equal(args[4],mod.GetUIRoot());assert.equal(args[5],true);assert.equal(args[10],labels.sr_evacuate);assert.equal(args[11],32);assert.deepEqual([...args[12]],[1,1,1]);assert.equal(args[13],1);assert.equal(args[14],mod.UIAnchor.Center);assert.equal(args[15],mod.UIDepth.AboveGameUI);assert([p,f].includes(args[16]));assert.equal(args[8],.97);assert.equal(args[9],mod.UIBgFill.Solid);}
const lum=v=>v.reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0);
assert(1.05/(.05+lum(placements[0][7].map(c=>.97*c+.03)))>7);
assert(labels.sr_evacuate.length*32<=560&&242>190+40&&242+54<720/2);
if(mode==='restore'){del(ui.get(placements[0][0]));tick();assert.equal(placements.length,3);assert.equal(badge(p),1)}
const at=t-(mode==='restore'?.25:0);
assert.equal(badge(p),1);assert.equal(badge(f),1);assert.equal(badge(o)+badge(b)+badge(e),0);assert.equal(leaks,0);
if(mode!=='absent'&&mode!=='owner'){assert.equal(markers[0].side,1);assert(markers[0].visible&&markers[0].txt);assert.equal(markers[0].key,44)}
if(mode==='owner')assert(!markers[0].visible);
let offset=1;
function step(){
 tick();while(offset<rays.length){const r=rays[offset++];if(r.p===o&&r.a[1]<10&&read('slRays.has(5)')){hit(o);continue}
 if(r.a[1]>1000)env.OnRayCastHit(r.p,[r.a[0],5,r.a[2]],[0,1,0]);else env.OnRayCastMissed(r.p)}
}
if(mode==='reset'){for(let i=0;i<8;i++)step();env.resetSquadScores();tick(50);assert(!badge(f));assert(!calls.length);if(mode==='normal')assert.equal(placements.length,2);assert.equal(despawn.length,2);return}
if(mode==='change'){
 e.side=1;f.side=2;step();assert.equal(badge(f),0);assert.equal(badge(e),1);
 env.slDeath(p);p.alive=false;assert.equal(badge(p),0);step();
 env.squadLeave(e.id);roster=roster.filter(x=>x!==e);assert.equal(badge(e),0);
 const fresh=actor(7,'S',false,false,1);fresh.pos=[14,6,2];register(fresh);roster.push(fresh);step();assert.equal(badge(fresh),1);fresh.pos=[0,5,1];step();assert.equal(badge(fresh),1);fresh.pos=[-2,5,1];step();assert.equal(badge(fresh),0);
}
if(mode==='parallel'){menu(o);click(o,button(o,0));step();step();step();fire(o);stop(o);offset=rays.length;hit(o);assert.equal(badge(f),1);assert.equal(markers.length,2);}
while(t<at+19)step();
if(mode==='parallel'){assert.equal(badge(f),1);assert.equal(markers[0].visible,false);assert.equal(markers[1].visible,true);for(let i=0;i<3;i++)step();}
const count=mode==='parallel'?16:8;
assert.equal(badge(f)+badge(p)+badge(o)+badge(e),0);
assert.equal(calls.length,count);assert(calls.every(c=>c[1]===5&&c[2]===1&&c[3]===0));
assert(!events.some(row=>row.event==='art_k81_error'));
assert(direct.every(({victim,amount,giver})=>victim.side===2&&giver.side===1&&victim!==giver&&amount===100));
assert.equal(plays.length,['mute','absent'].includes(mode)?0:count);
if(plays.length&&mode!=='parallel')for(let i=0;i<8;i++){assert.equal(plays[i][4],at+11+i);assert.equal(calls[i][4]-plays[i][4],1);}
assert.equal(read('artWarnings.size+artBadges.size+artTrash.size+slAccepted.size+slBusy.size'),0);
assert.equal(despawn.length,markers.length+sounds.length);assert(sounds.every(s=>s.stopped));assert(markers.every(m=>!m.visible&&!m.txt));
if(mode==='normal'){launch(p,0);hit(p);assert.equal(badge(p),1);env.resetSquadScores();assert(!badge(p))}
`;
for(const mode of ['normal','restore','change','parallel','owner','numeric','retry','absent','mute','reset']){new Function('require','mode',setup+run)(require,mode);console.log('PASS',mode)}
