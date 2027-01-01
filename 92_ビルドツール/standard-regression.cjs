'use strict';
const botFolder = require('./bot-folder.cjs');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');

// Each case runs in its own process with its own mock SDK state.
const cases = {
  'independent-followup':27, 'roster-propagation':3, 'live-start-without-end':7,
  'clock-witness-regressions':18, 'held-after-close-clock-error':1, 'live-sdk-clock':2,
  'independent-countdown-fallback':4, 'late-end-reaudit':19, 'end-notification':18, 'standard-end-screen':6, 'winner-metro':44, 'staged-shuffle':25,'admission-shuffle':34,'team-fix-focused':142,'integrated-team-winner':9,'area-map-regression':13,'final-layout-reaudit':8,
  'cycle2-lifecycle-order':3, 'cycle4-score-award':6, 'cycle5-deploy-continuation':4,
  'capture-award-boundary':2,'cross-boundary-experiment':4,'deploy-continuation-boundary':2,
  'no-end-experiment':1,'request28-fix-regression':15,'round-boundary':15,
  'round-boundary-guarded':15,'score-award-boundary':2,
  'oob':14,'wall':15,'request':6,'warnings':10
};
module.exports = function regression(dir,log,sha,profile){
  function run(test,cwd=dir,args=[]){
    const r = spawnSync(process.execPath,['--no-warnings',test+'.cjs',...args],{
      cwd,encoding:'utf8',timeout:300000,windowsHide:true,env:{...process.env,EXTENDED:'1'}
    });
    const file = '04_検査結果/'+botFolder(profile)+'/'+path.basename(test)+'.txt';
    fs.writeFileSync(file,(r.stdout||'')+(r.stderr||''));
    if(r.error) throw r.error;
    assert.equal(r.status,0,test+' failed; see '+file);
    const rows = r.stdout.trim().split(/\r?\n/);
    assert(!rows.some(line=>/^FAIL\b/.test(line)),file);
    return rows;
  }
  const releaseCheck = path.resolve('91_自動テスト/release270102');
  const paid = run(path.join(releaseCheck,'drop-test'),dir,[dir]);
  log('PASS '+paid.at(-1));
  const artillery = run(path.join(releaseCheck,'artillery'),dir,[dir]);
  log('PASS '+artillery.at(-1));
  assert.equal(run('tests/profile',dir,[profile]).at(-1),'PASS '+profile);
  log('PASS AI profile '+profile);
  for(const [test,count] of Object.entries(cases)){
    const rows = run('tests/'+test);
    const last = rows.at(-1);
    if(['oob','wall','request','warnings'].includes(test)){
      assert.equal(rows.length,count,test+' trace count');
    } else if(test==='request28-fix-regression'){
      assert.equal(last,'total=15 failed=0');
    } else {
      const result = JSON.parse(last);
      assert.equal(result.total??result.cases??result.tests??result.pass,count,test);
      assert.equal(result.failed??result.fail??result.failures,0,test);
    }
    log('PASS '+test);
  }
  if(profile==='standard') { const result=JSON.parse(run('tests/result-diagnostic-k837').at(-1)); assert.deepEqual(result,{tests:6,failures:0}); log('PASS K8-37 result diagnostic'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/hq-release-k838').at(-1)); assert.deepEqual(result,{tests:3,failures:0}); log('PASS K8-38 duplicate release regression'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/hagental-timing-k840').at(-1)); assert.deepEqual(result,{tests:2,failures:0}); log('PASS K8-40 current Hagental integration'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/opening-reserve-k841').at(-1)); assert.deepEqual(result,{tests:4,failures:0}); log('PASS K8-41 opening retained reservation'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/carried-reserve-k842').at(-1)); assert.deepEqual(result,{tests:7,failures:0}); log('PASS K8-42 carried capacity reservation'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/k843-reviewed-deltas').at(-1)); assert.deepEqual(result,{tests:5,failures:0}); log('PASS K8-43 reviewed deltas'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/k847-boundaries').at(-1)); assert.deepEqual(result,{tests:6,failures:0}); log('PASS K8-47 identity and delayed manual confirmation'); }
  if(profile==='standard') { const result=JSON.parse(run('tests/k852-contribution').at(-1)); assert.equal(result.failures,0); assert.equal(result.tests,25); log('PASS K8-52 contribution identity and accounting'); }
  const ext = run('external/boundary-witness-extra');
  assert.deepEqual(JSON.parse(ext.at(-1)),{total:31,differences:0});
  assert.equal(JSON.parse(ext[0]).sha256,sha);
  const deaths = run('checks28/death27').map(line=>JSON.parse(line));
  assert.equal(deaths.length,28);
  for(const row of deaths){
    assert.equal(row.left,row.order.includes('R')?10:9,row.order);
    assert.equal(row.right,10);
  }
  assert.equal(run('checks28/hud').length,48);
  log('PASS external 31, death 28, HUD 48');
  log('Running 64-player simulation: 10 x 45 minutes at 10 Hz ...');
  const audit = path.join(dir,'audit');
  run('soak-boundary',audit,['check','2700','10','10']);
  const result = path.join(audit,'request28-fix-2700x10.json');
  fs.copyFileSync(result,'04_検査結果/'+botFolder(profile)+'/soak.json');
  const data = JSON.parse(fs.readFileSync(result,'utf8'));
  assert.equal(data.hash,sha);
  assert.equal(data.rate,10);
  assert.equal(data.rounds.length,10);
  data.rounds.forEach((r,i)=>{
    assert.deepEqual(r.deaths,[135,135]);
    assert.deepEqual(r.scores,[1365,1365]);
    assert.deepEqual(r.scores,r.expected);
    assert.equal(r.ends,i+1);
    assert.deepEqual([r.deploy,r.pending,r.locks,r.waits],[true,0,0,0]);
    assert.equal(r.ui,data.rounds[0].ui);
  });
  log('PASS 10 rounds, 1365/1365, no pending tasks, locks or waits');
};
