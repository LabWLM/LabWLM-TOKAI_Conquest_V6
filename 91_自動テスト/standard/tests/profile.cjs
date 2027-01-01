const assert = require('node:assert/strict');
const setupSource = require('node:fs').readFileSync('external/request25-extra.cjs','utf8').split('async function flags(')[0];
async function profileTest(){
  // Opening policy: true visible vacancy only. Never treat blocked or rejected
  // transfers as successful shuffling; test the real generated entry.
  for (const mode of ['vacancy','delayed','twoFree','refused','paired','exception','unknown','allHuman']) {
    const {m,c,sdk,run}=setup(code);
    const sizes=mode==='twoFree'?[30,30]:['vacancy','delayed','refused','exception'].includes(mode)?[31,32]:[32,32];
    m.players=sizes.flatMap((n,k)=>Array.from({length:n},(_,i)=>({
      id:100+k*100+i, side:k+1, alive:false, ai:i>=8 && mode!=='allHuman'
    })));
    if(mode==='unknown') m.players.at(-1).side=0;
    const sent=[],events=[],deferred=[],summary=[];
    c.console.log=line=>{
      if(line.startsWith('[P3TEAM] ')) events.push(JSON.parse(line.slice(9)));
      if(line.startsWith('[R35-SHUFFLE] ')) summary.push(JSON.parse(line.slice(14)));
    };
    sdk.Wait=async t=>{m.t+=t;for(const apply of deferred.splice(0))apply()};
    sdk.SetTeam=(p,to)=>{
      assert(to===1||to===2,mode);
      assert(m.players.filter(x=>x.side===to).length<32,mode+' known-full submission');
      sent.push(p);
      if(mode==='exception')throw Error('simulated refusal');
      if(mode==='refused'||mode==='paired')return;
      if(mode==='delayed')deferred.push(()=>{p.side=to});else p.side=to;
    };
    m.t=0;
    run('let seed=45;Math.random=()=>((seed=seed*16807%2147483647)/2147483647);takeInitialRoster()');
    m.t=15;
    await run('dispatchInitial(initialEpoch)');
    run('closeOpening()');
    const count=why=>events.filter(e=>e.why===why).length;
    assert.equal(sent.length,new Set(sent).size,mode);
    assert(sent.every(p=>!p.ai),mode);
    assert(m.t<=19,mode);
    assert.equal(summary.length,1,mode);
    assert.equal(summary[0].sent,sent.length,mode);
    assert.equal(summary[0].confirmed,count('confirmed'),mode);
    if(['vacancy','twoFree'].includes(mode))assert.equal(count('confirmed'),8,mode);
    if(mode==='delayed')assert(sent.length>=4 && count('confirmed')===sent.length,mode);
    if(mode==='refused'||mode==='exception'){
      assert.equal(sent.length,1,mode);
      assert.equal(count(mode==='exception'?'exception':'unconfirmed'),1,mode);
      assert.equal(summary[0].failed,1,mode);
    }
    if(['paired','unknown','allHuman'].includes(mode)){
      assert.equal(sent.length,0,mode);
      assert.equal(count('confirmed'),0,mode);
      assert(summary[0].blocked>0,mode);
    }
    const occupants=[1,2].map(side=>m.players.filter(p=>p.side===side).length);
    assert(occupants.every(n=>n<=32),mode);
    assert.equal(occupants.reduce((a,b)=>a+b,0),mode==='unknown'?63:sizes[0]+sizes[1],mode);
  }
  console.log('PASS opening shuffle: 8 capacity and refusal cases');
  // Real handlers with the local SDK. Check both the normal path and silent log sinks.
  for(const quiet of [false,true]){
    const {sdk,run,c,p,u,m}=await match();
    if(quiet)run('invRecord=invLogReset=resetBotSamples=()=>{}; invLogAllowed=()=>false');
    run('mixReset(); mixObserve(p,false); mixObserve(u,true)');
    assert.equal(run('squadScores.sqWho(p,p.id)'),0);
    assert.equal(run('squadScores.sqWho(u,u.id)'),1);
    assert.equal(run('OBJECTIVE_IDS.join(",")'),'200,201,202,203,204,205');
    let have=false,grants=0;
    sdk.HasEquipment=()=>have;
    sdk.AddEquipment=()=>{have=true;grants++};
    sdk.IsInventorySlotActive=(_,slot)=>slot==='PrimaryWeapon';
    c.op={id:p.id,p,life:{},pick:-1};
    m.t=100;
    run('slAuth=()=>true; invBirth.set(p.id,{p,t:100})');
    assert.equal(run('invReady(op,100.9)'),false);
    assert.equal(run('invReady(op,101)'),true);
    m.t=101;
    run('slGrant(op)');
    assert.equal(grants,1);
    have=false;
    run('invPoll(op,slKits.get(p.id),101.6); invPoll(op,slKits.get(p.id),102.4)');
    assert.equal(grants,2);
    have=false;
    run('invPoll(op,slKits.get(p.id),103); invPoll(op,slKits.get(p.id),104)');
    assert.equal(grants,2);
    run('mixReset()');
    assert.equal(run('mixSeen.size'),0);
  }
  for(const scenario of ['full','noAck','liveAck','success']){
    const {sdk,run,m,p}=await match();
    m.t=100;
    m.players=[p,...Array.from({length:scenario==='full'?32:31},(_,i)=>({id:i+100,side:2,ai:true,alive:true}))];
    run('tickets.setScore(team(1),1000);tickets.setScore(team(2),900);mod.SetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar),true)');
    let released=0;
    sdk.Wait=async seconds=>{m.t+=seconds};
    sdk.UndeployPlayer=()=>{
      released++;
      if(scenario==='success')p.alive=false;
      // An acknowledgement alone cannot authorize a transfer on a live soldier.
      if(scenario==='success'||scenario==='liveAck')
        run('mod.SetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar),false);initialUndeployed(p)');
    };
    await run('manualTeamSwitch(p)');
    assert.equal(released,scenario==='full'?0:1,scenario);
    assert.equal(p.side,scenario==='success'?2:1,scenario);
    assert.equal(run('manualSlots.size'),0);
  }
  console.log('PASS roster, device retry with/without logs, objective IDs and manual transfer');
  for(const side of [1,2]) for(const ai of [false,true]) for(const failure of ['internal','afterWrite','sdk','silent','retry','sdkPending','read']){
    const {m,p,e,run,sdk,tick,equalScores}=await match();
    m.players=[p];p.ai=ai;p.side=side;m.t=100;e.OnPlayerDeployed(p);await flush();
    m.schedule=true; equalScores(1500);
    const key=run('mod.ObjectVariable(mod.GetTeam(p.side),TeamScoreTeamVar)');
    const write=sdk.SetVariable, send=sdk.SetGameModeScore;
    let faults=0;
    const read=sdk.GetVariable;
    sdk.GetVariable=k=>{
      if(k===key && failure==='read' && !faults){faults++;throw Error('transient read')}
      return read(k);
    };
    sdk.SetVariable=(k,v)=>{
      if(k===key && v===1499 && (failure==='internal'||failure==='afterWrite') && !faults){
        faults++;
        if(failure==='afterWrite')write(k,v);
        throw Error('one internal failure');
      }
      if(k===key && failure==='retry' && m.t===100){faults++;return}
      write(k,v);
    };
    sdk.SetGameModeScore=(team,v)=>{
      if(team===side && failure==='sdkPending' && m.t===100){faults++;return}
      if(team===side && v===1499 && (failure==='sdk'||failure==='silent') && !faults){
        faults++;
        if(failure==='sdk')throw Error('one SDK failure');
        return;
      }
      send(team,v);
    };
    p.alive=false;void e.OnPlayerDied(p);
    e.OnPlayerUndeploy(p);e.OnPlayerUndeploy(p);
    const delayed=failure==='retry'||failure==='sdkPending';
    if(delayed)run('tickets.add(team(p.side),-2)');
    await tick(101);await tick(102);
    const expected=delayed?1497:1499;
    assert(faults>0,failure);
    assert.equal(sdk.GetVariable(key),expected,failure);
    assert.equal(sdk.GetGameModeScore(side),expected,failure);
    assert.equal(sdk.GetGameModeScore(3-side),1500);
    assert.equal(run('playerScores.hasLife(p.id)'),false);
    assert.equal(run('mod.GetVariable(mod.ObjectVariable(p,PlayerDeathsPlayerVar))'),1);
  }
  {
    const {run,c,p,sdk}=await match();
    c.op={p,id:p.id,epoch:run('initialEpoch'),q:'1/@1',side:1,life:{},pick:-1};
    run('slOps.set(p.id,op); squadScores.activeRound=true; squadScores.wallet(op.q,true).points=100');
    sdk.IsSquadLeader=()=>true;
    run('mixObserve(p,false); playerScores.beginLife(p.id,{player:p,held:false});mod.SetVariable(mod.ObjectVariable(p,RuntimeSoldierAvailablePlayerVar),true)');
    const snapshot=()=>run('JSON.stringify([squadScores.sqHandles,squadScores.sqAliases,squadScores.sqText].map(m=>Array.from(m)))');
    run('squadScores.readKey(p,{})');
    const before=snapshot();
    p.sq=77;
    run('invSample(op,100,"start");invInput(p,"aim+")');
    assert.equal(snapshot(),before);
    run('squadScores.readKey(p,{})');
    assert.notEqual(snapshot(),before);
    run('invLogReset=()=>{throw Error("diagnostic")};squadScores.reset()');
    assert.equal(run('squadScores.live'),false);
    assert.equal(run('squadScores.wallet(op.q)'),undefined);
  }
  for(const fresh of [false,true]){
    const {sdk,run,m}=await match();
    m.t=100;
    const original=sdk.SetGameModeScore;
    sdk.SetGameModeScore=()=>{};
    run('tickets.setScore(team(1),1499)');
    sdk.SetGameModeScore=original;
    run('acceptEngineEnd('+fresh+')');
    assert.equal(sdk.GetGameModeScore(1),fresh?1500:1499);
  }
  console.log('PASS ticket write retries, duplicate releases, diagnostic isolation');
  const custom = process.argv[2]==='custom', calls=[];
  const {m,run,sdk,c,e} = await match(({sdk})=>{sdk.SpawnAIFromAISpawner=(...args)=>calls.push(args)});
  assert.equal(run('mod.GetVariable(EnableCustomAIGlobalVar)'),custom);
  for(const name of ['Add_AI','AI_Scouting','resetClassMix','supportReset','resetDefense'])
    assert.equal(run('typeof '+name),custom?'function':'undefined',name);
  assert.equal(calls.length,0);
  if(custom){
    const baseType=sdk.IsType;
    sdk.IsType=(v,t)=>t==="Array" ? Number.isInteger(sdk.CountOf(v)) : baseType(v,t);
    for(const humans of [0,30,64]){
      m.t=100;
      m.players=Array.from({length:humans},(_,i)=>({id:100+i,side:1+i%2,ai:false,alive:true}));
      calls.length=0;
      run('resetClassMix()'); for(const p of m.players){ c.probe=p; run('mixObserve(probe,false)') }
      run('for (const t of [1,2]) {mod.SetVariable(mod.ObjectVariable(t,BotNamesTeamVar),Array(32).fill("Bot").reduce((a,n)=>mod.AppendToArray(a,n),mod.EmptyArray()));mod.SetVariable(mod.ObjectVariable(t,AI_UniformTeamVar),1);mod.SetVariable(mod.ObjectVariable(t,NameIndexTeamVar),0)}');
      for(let i=0;i<65;i++)run('Add_AI()');
      if(!humans)for(const side of [1,2]){
        const classes=calls.filter(a=>a[4]===side).map(a=>a[1]);
        assert.deepEqual(['Assault','Engineer','Support','Recon'].map(k=>classes.filter(v=>v===k).length),[3,10,5,2]);
      }
      console.log(humans,'humans,',calls.length,'reservations');
      assert.equal(calls.length,Math.min(40,64-humans));
      for(const team of [1,2])assert.equal(calls.filter(a=>a[0]===900+team && a[4]===team).length,calls.length/2);
    }
  }
  run('modlib.getPlayerCondition=()=>({update:()=>false})');
  sdk.Wait=()=>new Promise(()=>{});
  m.players=[c.u];
  e.OnSpawnerSpawned(c.u,902);
  assert.equal(run('mod.GetVariable(mod.ObjectVariable(u,CustomAIPlayerVar))===true'),custom);
  console.log('PASS '+process.argv[2]);
}
eval(setupSource+'('+profileTest.toString()+')().catch(err=>{console.error(err);process.exitCode=1})');
