'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

// Stage every profile on the same volume. Swap whole folders so the two
// generations can never appear together. Keep backups until all swaps succeed.
module.exports = function publish(results) {
  const root = '01_Portalアップロード用';
  const stage = '.portal-publish';
  const names = ['script.ts','strings.json'];
  const swaps = [], undo = [];
  const time = new Date();
  fs.mkdirSync(stage); // Exclusive. Never discard an interrupted build's backups.
  let cleanup = true;
  function plan(target) {
    const next = path.join(stage, 'new-'+swaps.length);
    swaps.push({target,next,old:path.join(stage,'old-'+swaps.length)});
    return next;
  }
  try {
    fs.mkdirSync(root,{recursive:true});
    for (const {folder,bytes,ranges} of results) {
      const dest = path.join(root,folder);
      if (fs.existsSync(dest)) {
        assert(fs.lstatSync(dest).isDirectory(), 'Invalid output directory: '+dest);
        for (const entry of fs.readdirSync(dest,{withFileTypes:true})) {
          assert(names.includes(entry.name) && entry.isFile(), 'Move extra item out of '+dest+': '+entry.name);
        }
      }
      const next = plan(dest);
      fs.mkdirSync(next);
      for (const name of names) {
        const file = path.join(next,name);
        fs.writeFileSync(file,bytes[name]);
        assert(fs.readFileSync(file).equals(Buffer.from(bytes[name])), 'Output mismatch: '+name);
        fs.utimesSync(file,time,time);
      }
      const [a,b] = names.map(n=>fs.statSync(path.join(next,n),{bigint:true}).mtimeNs);
      assert.equal(a,b,'Output timestamps differ');
      if (ranges) {
        const index = plan(path.join('04_検査結果',folder,'built-lines.json'));
        fs.writeFileSync(index,JSON.stringify(ranges,null,2)+'\n');
      }
    }
    function move(from,to) {
      fs.renameSync(from,to);
      undo.push(()=>fs.renameSync(to,from));
    }
    for (const {target,next,old} of swaps) {
      if (fs.existsSync(target)) move(target,old);
      move(next,target);
    }
  } catch (error) {
    for (const restore of undo.reverse()) {
      try { restore(); } catch (failure) {
        cleanup = false;
        console.error('Rollback failed. Recover files from '+stage, failure);
      }
    }
    throw error;
  } finally {
    if (cleanup) {
      try { fs.rmSync(stage,{recursive:true,force:true}); }
      catch (error) { console.warn('Check '+stage+' before the next build.',error.message); }
    }
  }
};
