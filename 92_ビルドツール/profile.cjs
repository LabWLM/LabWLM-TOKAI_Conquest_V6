'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

const read = name => {
  const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(fs.readFileSync('02_ソースコード/'+name));
  assert(!text.startsWith('\uFEFF') && text.endsWith('\n'),name+' must be UTF-8 without BOM and end in LF');
  return text;
};

module.exports = function compose(order, profile) {
  assert(['standard','custom'].includes(profile),'Unknown profile');
  const custom = profile==='custom';
  const included = f => f.startsWith('Standard/') === !custom;
  const files = fs.readdirSync('02_ソースコード',{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>f.endsWith('.ts') && included(f));
  const parts = order.filter(included);
  assert.deepEqual([...parts].sort(),files.sort(),'Check 結合するtsファイル一覧.json and src');
  const hooks = new Map(), origins = [];
  function mapLines(text, file, start) {
    const count = text.split('\n').length - 1;
    for (let i=0; i<count; i++) origins.push([file,start+i]);
    return count;
  }
  if (custom) {
    const chunks = read('CustomAI/Hooks.inc').split(/^\/\/ @hook (\w+)\r?\n/m);
    assert.equal(chunks[0],'','Unexpected text before first hook');
    let bodyLine = 2;
    for (let i=1;i<chunks.length;i+=2) {
      const key=chunks[i];
      assert(!hooks.has(key) && chunks[i+1].trim(),'Duplicate or empty hook: '+key);
      hooks.set(key,{text:chunks[i+1], line:bodyLine});
      bodyLine += chunks[i+1].split('\n').length;
    }
  }
  const used = new Set(), locations = [];
  let line = 1;
  const text = parts.map(file=>{
    const input = read(file);
    let cursor = 0, row = 1;
    const source = input.replace(/^ *\/\/ @ai (\w+)\r?\n|^ *\/\/ @standard (\w+)\r?\n([\s\S]*?)^ *\/\/ @end\r?\n/gm,
      (match,insert,replace,standard,offset)=>{
        row += mapLines(input.slice(cursor,offset),file,row);
        const first = row+1;
        cursor = offset+match.length;
        row += match.split('\n').length-1;
        const key = insert || replace;
        assert(!used.has(key),'Duplicate slot '+key);
        used.add(key);
        if (!custom) {
          mapLines(standard || '',file,first);
          return standard || '';
        }
        assert(hooks.has(key),'Missing hook '+key);
        const body=hooks.get(key);
        hooks.delete(key);
        mapLines(body.text,'CustomAI/Hooks.inc',body.line);
        return body.text;
      });
    assert(!/^ *\/\/ @(ai|standard|end|hook)\b/m.test(source),'Malformed slot in '+file);
    const count = source.split('\n').length-1;
    mapLines(input.slice(cursor),file,row);
    assert.equal(origins.length,line+count-1,file);
    locations.push([line,line+count-1,file]);
    line += count;
    return source;
  }).join('');
  assert(!hooks.size,'Unused hooks: '+[...hooks.keys()]);
  const flag='mod.SetVariable(EnableCustomAIGlobalVar, false);';
  assert.equal(text.split('mod.SetVariable(EnableCustomAIGlobalVar,').length,2);
  assert(text.includes(flag),'AI mode is controlled by the builder');
  if (!custom) assert(!/\b(SpawnAIFromAISpawner|Add_AI|AI_Scouting|nativeRevive|defenseTick|sprintTick|applyEngineerGear)\b/.test(text),'Custom logic leaked into standard');
  const script=custom ? text.replace(flag,flag.replace('false','true')) : text;
  return {script,locations,origins,slots:used.size};
};
