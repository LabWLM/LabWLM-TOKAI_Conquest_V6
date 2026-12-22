'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const publish = require('./publish.cjs');
const cwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'portal-pair-'));
const names = ['script.ts','strings.json'];
const batches = ['標準','別版'].map(folder=>({
  folder,bytes:{'script.ts':'// original','strings.json':'{}\n'},ranges:[[1,2,'a.ts']]
}));
const dir = p=>path.join('01_Portalアップロード用',p.folder);
const snapshot = ()=>batches.map(p=>{
  assert.deepEqual(fs.readdirSync(dir(p)).sort(),names);
  const files = names.map(n=>{
    const f = path.join(dir(p),n);
    return [fs.readFileSync(f,'utf8'),fs.statSync(f,{bigint:true}).mtimeNs];
  });
  assert.equal(files[0][1],files[1][1]);
  return [...files,fs.readFileSync(path.join('04_検査結果',p.folder,'built-lines.json'),'utf8')];
});
try {
  process.chdir(tmp);
  for (const p of batches) fs.mkdirSync(path.join('04_検査結果',p.folder),{recursive:true});
  publish(batches);
  for (const p of batches) for (const n of names) fs.utimesSync(path.join(dir(p),n),1,1);
  const before = snapshot();
  publish(batches);
  const ok = snapshot();
  for (let i=0;i<2;i++) for (let j=0;j<2;j++) {
    assert(ok[i][j][1]>before[i][j][1]);
    assert.equal(ok[i][j][0],before[i][j][0]);
  }
  const changed = batches.map(p=>({...p,bytes:{'script.ts':'// new','strings.json':'{"a":1}'},ranges:[]}));
  const rename = fs.renameSync;
  try {
    fs.renameSync = (a,b)=>{
      if (b===dir(batches[1]) && path.basename(a).startsWith('new-')) throw Error('swap test');
      rename(a,b);
    };
    assert.throws(()=>publish(changed),/swap test/);
  } finally { fs.renameSync = rename; }
  assert.deepEqual(snapshot(),ok);
  const extra = path.join(dir(batches[1]),'personal.txt');
  fs.writeFileSync(extra,'keep');
  assert.throws(()=>publish(changed),/extra item/);
  assert.equal(fs.readFileSync(extra,'utf8'),'keep');
  fs.unlinkSync(extra);
  assert.deepEqual(snapshot(),ok);
  assert(!fs.existsSync('.portal-publish'));
  console.log('PASS pair timestamps, rebuild, rollback, line index, extra-file protection');
} finally {
  process.chdir(cwd);
  fs.rmSync(tmp,{recursive:true,force:true});
}
