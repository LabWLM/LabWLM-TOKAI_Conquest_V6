// Isolated negative controls. Never write to the project sources.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname,'..'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'R34 checks '));
try {
  for (const f of ['02_ソースコード','92_ビルドツール','90_比較用原本','93_同梱ライブラリ','結合するtsファイル一覧.json','05_許可する依存関係/カスタムBOT_依存許可一覧.txt','05_許可する依存関係/標準BOT_依存許可一覧.txt'])
    fs.cpSync(f,path.join(tmp,f),{recursive:true});
  function check(label,file,edit,expected) {
    const target = path.join(tmp,file);
    const data = fs.readFileSync(target,'utf8');
    fs.writeFileSync(target,edit(data));
    const result = spawnSync(process.execPath,['92_ビルドツール/build.cjs','check'],{cwd:tmp,encoding:'utf8'});
    fs.writeFileSync(target,data);
    const out = result.stdout+result.stderr;
    assert(result.status===(expected?1:0) && out.includes(expected||'PASS checks only'),out);
    console.log('PASS '+label);
  }
  const src = '02_ソースコード/Core/Portal.ts';
  const add = code => text => text+'\nfunction checkProbe() { '+code+' }\n';
  check('local shadow',src,add('const tickets = 1; return tickets;'));
  check('unapproved method',src,add('playerScores.resetLives();'),'NEW Core/Portal.ts');
  check('bracket access',src,add('playerScores["resetLives"]();'),'playerScores.resetLives');
  check('write to read-only dependency','02_ソースコード/Core/RoundClock.ts',add('initialEpoch++;'),'!initialEpoch');
  const clock='02_ソースコード/Core/RoundClock.ts';
  for(const code of ['[initialEpoch] = [0];','({initialEpoch} = {initialEpoch:0});',
    '({x:[initialEpoch = 0]} = {x:[1]});','for(initialEpoch of [1]) {}'])
    check(code,clock,add(code),'!initialEpoch');
  for (const code of [
    'opening.phase="closed";',
    'const alias=opening; alias.phase="closed";',
    'const a=opening,b=a; b["phase"]="closed";',
    'let a=opening; ({p:a.phase}={p:"closed" as const});',
    'function close(x:typeof opening){x.phase="closed"} close(opening);',
    'const [a]=[opening]; a.phase="closed";',
    'const {x}={x:opening}; x.phase="closed";',
    'const id=<T>(x:T)=>x; const a=id(opening); a.phase="closed";',
    'function set([x]:[typeof opening]){x.phase="closed"} set([opening]);',
    'const close=(x:any)=>{x.phase="closed"}; const a=opening; close(a);'
  ]) check(code,clock,add(code),'!opening.phase');
  check('local copy',clock,add('const a={...opening}; a.phase="closed";'));
  check('copy reassignment',clock,add('let a=opening; a={...opening}; a.phase="closed";'));
  check('alias read only',clock,add('const a=opening; return a.phase;'));
  check('read in destructuring default',clock,add('const [a=initialEpoch] = []; return a;'));
  check('local destructuring shadow',clock,add('let initialEpoch=0; [initialEpoch]=[1];'));
  check('private life storage',src,add('playerScores.lives.clear();'),'TS2341');
  check('read-only objectives',src,add('pressure.records.clear();'),'TS2339');
  check('unused permission','05_許可する依存関係/標準BOT_依存許可一覧.txt',s=>s+'\nCore/Portal.ts Players/Scores.ts playerScores.endLife\n','UNUSED');
  check('initialization order','結合するtsファイル一覧.json',s=>JSON.stringify(JSON.parse(s).reverse()),'initialization order');
  check('shuffle cannot call ammo','02_ソースコード/Players/Shuffle.ts',add('enableAmmoResupplyVFX();'),'Players/Ammo.ts enableAmmoResupplyVFX');
  check('manual transfer cannot run shuffle','02_ソースコード/Players/TeamTransfer.ts',add('void dispatchInitial(0);'),'Players/Shuffle.ts dispatchInitial');
  check('artillery cannot dispatch smoke','02_ソースコード/Squads/Artillery.ts',add('return smDispatch;'),'Squads/Smoke.ts smDispatch');
  check('pressure cannot depend on gauge','02_ソースコード/Objectives/Pressure.ts',add('return pointGaugeViews.size;'),'HUD/PointGauge.ts pointGaugeViews.size');
  check('bot classification independent of diagnostic data','02_ソースコード/Squads/Terminal.ts',add('return mixLast.size;'),'Diagnostics/Bots.ts mixLast.size');
  check('diagnostics cannot grant device','02_ソースコード/Diagnostics/Inventory.ts',add('return slGrant;'),'Squads/Device.ts slGrant');
  const compare=require('./equivalence.cjs');
  const original='const a=1; const b=2; function test(){return a;}';
  assert.throws(()=>compare(original,original.replace('return a','return b'),()=>{}),/test changed/);
  assert.throws(()=>compare(original,original.replace('const a=1; const b=2;', 'const b=2; const a=1;'),()=>{}),/initialization order/);
  console.log('PASS function change and initialization order controls');
  fs.renameSync(path.join(tmp,'02_ソースコード','CustomAI'),path.join(tmp,'offlineAI'));
  check('standard without CustomAI',src,text=>text);
  assert(!fs.existsSync(path.join(tmp,'01_Portalアップロード用')));
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
