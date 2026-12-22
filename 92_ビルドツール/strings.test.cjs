'use strict';
const assert=require('node:assert/strict');
const ts=require('../93_同梱ライブラリ/typescript');
const {parse,analyze}=require('./strings.cjs');
assert.throws(()=>parse('{'),/strings.json/);
assert.throws(()=>parse('[]'),/JSON object/);
assert.throws(()=>parse('{"a":"A","\\u0061":"B"}'),/重複キー a/);
assert.throws(()=>parse('{"g":{"k":1,"k":2}}'),/重複キー k/);
const data=parse('{"hp":"HP {}","idle":"x","a_ok":"A","b_ok":"B","g":{"k":"K"},"ammo":"{} {}"}');
const input=[
  '// mod.Message(mod.stringkeys.comment)',
  'const noise = "mod.stringkeys.ignored";',
  'const keys = mod.stringkeys;',
  'mod.Message(keys.hp, 10);',
  'mod.Message(mod.stringkeys["hp"]);',
  'mod.Message(mod.stringkeys.g.k);',
  'mod.Message(mod.stringkeys.missing);',
  'mod.Message(mod.stringkeys["mis"+"sing2"]);',
  'const items=["a","b"] as const;',
  'const ready=items.map(x=>x+"_ok");',
  'mod.Message(mod.stringkeys[ready[index]]);',
  'mod.Message(mod.stringkeys[items[index]+"_ok"]);',
  'function notice(key:string){mod.Message(mod.stringkeys[key],1,2)}',
  'function wrap(k:string){notice(k)}',
  'wrap("ammo");',
  'mod.Message(mod.stringkeys[externalKey]);',
  'mod.Message("literal {}" ,1);',
  'function local(mod:any){mod.Message(mod.stringkeys.fake)}',
  'mod.Message(choose ? mod.stringkeys.hp : mod.stringkeys["hp"],1);'
].join('\n');
const opts={noLib:true,noResolve:true};
const host=ts.createCompilerHost(opts);
host.getSourceFile=name=>ts.createSourceFile(name,input,ts.ScriptTarget.Latest,true);
const program=ts.createProgram(['fixture.ts'],opts,host);
const result=analyze(program.getSourceFile('fixture.ts'),program.getTypeChecker(),data);
assert.deepEqual(result.missing.map(r=>r.key),['missing','missing2']);
assert.deepEqual(result.unused,['idle']);
assert.deepEqual(result.mismatch.map(r=>[r.key,r.expected,r.count]),[['hp',1,0]]);
assert.equal(result.dynamic.length,1);
assert.equal(result.inline[0].key,'literal {}');
assert.equal(result.uses.get('ammo')[0].site.getText(),'wrap("ammo")');
for(const k of ['a_ok','b_ok']) assert.equal(result.uses.get(k).length,2);
console.log('PASS strings: syntax, duplicates, scope, missing, unused, placeholders, wrappers, arrays, dynamic keys');
