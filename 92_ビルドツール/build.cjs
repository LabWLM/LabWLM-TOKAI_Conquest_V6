'use strict';
const botFolder = require('./bot-folder.cjs');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const hash = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const root = path.resolve(__dirname, '..');
process.chdir(root);
const baseline = {
  'script.ts':'315ce44ae716c7111965061517a1c5e52004265592e73fe576057e056cba8e0f',
  'strings.json':'a414e544df94bf8c910209950123c982222f799292c9628f430137f927ed1561'
};
const mode = process.argv[2] || 'build';
const selected = process.argv[3] || 'standard';
const profiles = mode==='verify' && selected==='all' ? ['standard','custom'] : [selected];
function context(profile) {
  assert(['standard','custom'].includes(profile),'Expected standard or custom');
  const folder = botFolder(profile);
  const logs = '04_検査結果/'+folder;
  const latest = logs+(mode==='docs'?'/docs.txt':'/latest.txt');
  const log = message => {
    console.log(message);
    fs.appendFileSync(latest,message+'\n');
  };
  return {profile,folder,logs,latest,log};
}
const read = file => fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
const json = file => JSON.parse(read(file));

function assemble(dir,{profile,logs,log}) {
  const order = json('結合するtsファイル一覧.json');
  assert.equal(hash(JSON.stringify(order)),'f7c549a74c79734d005ac8e70ee731f8cbd0fe2162f8d7728b4a6f52992de971','Review initialization order before changing 結合するtsファイル一覧.json');
  const {script,locations,origins,slots} = require('./profile.cjs')(order,profile);
  fs.writeFileSync(logs+'/lines.csv','first,last,file\n'+locations.map(row=>row.join(',')).join('\n')+'\n');
  const bytes = {'script.ts':Buffer.from(script),'strings.json':fs.readFileSync(profile === 'standard' ? '02_ソースコード/Standard/strings.json' : '02_ソースコード/strings.json')};
  const strings=require('./strings.cjs').parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes['strings.json']));
  log('Dev40 '+profile+' / '+locations.length+' parts / '+slots+' hooks');
  const release = {
    standard:'c7642b3c1f2eee3ee05c87099f3d708891fc6473f64d05afcef572fadbc7172b',
    custom:'edf32fd67372e07fb63fa45db73bc52fe79ecb39a7ae45882c53c9354e5389a5'
  };
  for(const [file,data] of Object.entries(bytes)){
    assert.equal(hash(fs.readFileSync('90_比較用原本/'+file)),baseline[file],'Reference modified: '+file);
    const digest = hash(data);
    log(file+' '+data.length+' bytes SHA256 '+digest);
    if(mode==='verify'){
      const expected = file==='script.ts' ? release[profile] : (profile==='standard' ? '51a797b5f79ad929229a681a8ff665709c05a6e51d84f53488bcfe2a33f1ba65' : baseline[file]);
      assert.equal(digest,expected,'Dev40 mismatch: '+file);
    }
    fs.writeFileSync(path.join(dir,file),data);
  }
  return {bytes,locations,origins,strings};
}

function typecheck(dir, locations, origins, strings, {profile,logs,log}){
  const sdk = path.resolve(process.env.PORTAL_SDK || path.join(require('node:os').homedir(),'Desktop','PortalSDK 2.1.3'));
  assert(fs.existsSync(path.join(sdk,'tsconfig.json')),'Set PORTAL_SDK to the Portal SDK directory. Tried '+sdk);
  process.env.TYPESCRIPT_PATH = path.join(root,'93_同梱ライブラリ','typescript');
  const ts = require(process.env.TYPESCRIPT_PATH);
  assert.equal(ts.version,'5.9.3');
  const config = {extends:path.join(sdk,'tsconfig.json'),files:['script.ts'],include:[],
    compilerOptions:{module:'esnext',moduleResolution:'bundler',strict:true,noEmit:true,incremental:false}};
  const parsed = ts.parseJsonConfigFileContent(config,ts.sys,dir);
  const program = ts.createProgram(parsed.fileNames,parsed.options);
  const errors = [...parsed.errors,...ts.getPreEmitDiagnostics(program)];
  if(errors.length)throw Error(ts.formatDiagnostics(errors, {
    getCanonicalFileName:x=>x,getCurrentDirectory:()=>dir,getNewLine:()=>'\n'
  })+'See '+logs+'/lines.csv for the source part.');
  const api = text => ts.createSourceFile('script.ts',text,ts.ScriptTarget.Latest,true).statements
    .filter(n=>n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))
    .map(n=>n.getText().split('{')[0].replace(/\s+/g,' ').trim()).sort();
  const exports = api(read(path.join(dir,'script.ts')));
  const expected = api(read('90_比較用原本/script.ts'));
  if (profile==='standard') expected.push('export function OnPlayerSwitchTeam(eventPlayer: mod.Player, eventTeam: mod.Team)');
  assert.deepEqual(exports,expected.sort(),'Portal event signatures changed');
  require('./dependencies.cjs')(ts,program,path.join(dir,'script.ts'),locations,log,profile,origins,strings);
  log('PASS TypeScript '+ts.version+' strict, '+exports.length+' exports; SDK '+path.basename(sdk));
}

function build(dir,ctx){
  const {profile,log,folder} = ctx;
  assert(['build','verify','check','docs'].includes(mode),'Use build, verify, docs or check');
  assert(Number(process.versions.node.split('.')[0])>=24,'Node.js 24 LTS required');
  const {bytes,locations,origins,strings} = assemble(dir,ctx);
  typecheck(dir,locations,origins,strings,ctx);
  if (mode==='check' || mode==='docs') return log('PASS checks only. No 01_Portalアップロード用 update.');
  fs.cpSync('91_自動テスト',dir,{recursive:true});
  if (profile === 'standard') {
    fs.cpSync(path.join('91_自動テスト','standard'),dir,{recursive:true});
    require('./standard-regression.cjs')(dir,log,hash(bytes['script.ts']),profile);
  } else require('./regression.cjs')(dir,log,hash(bytes['script.ts']),profile);
  for(const [file,data] of Object.entries(bytes)){
    assert(data.equals(fs.readFileSync(path.join(dir,file))),'Test input changed: '+file);
  }
  return {folder,bytes};
}
const targets = profiles.map(context);
const lock = path.join(root,'.building');
try{fs.mkdirSync(lock)}catch{console.error('Cannot acquire .building lock. Check for another build.');process.exit(1)}
try {
  for (const {logs,latest} of targets) {
    fs.mkdirSync(logs,{recursive:true});
    fs.writeFileSync(latest,new Date().toISOString()+' '+mode+' Node '+process.version+'\n');
  }
  const results = targets.map(ctx=>{
    const dir = path.join(lock,ctx.profile);
    fs.mkdirSync(dir);
    return build(dir,ctx);
  });
  if (mode==='build' || mode==='verify') {
    require('./publish.cjs')(results);
    for (const ctx of targets) ctx.log('PASS all checks. Portal files: 01_Portalアップロード用/'+ctx.folder);
  }
} catch(error) {
  process.exitCode = 1;
  for (const ctx of targets) ctx.log('FAIL '+error.stack+'\nDo not import 01_Portalアップロード用. Read '+ctx.latest+'.');
} finally {
  fs.rmSync(lock,{recursive:true,force:true});
}
