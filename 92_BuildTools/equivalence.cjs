const ts=require('../93_同梱ライブラリ/typescript'),assert=require('node:assert/strict');
function declarations(text){
  const file=ts.createSourceFile('script.ts',text,ts.ScriptTarget.Latest,true);
  const ordered=[],functions=new Map();
  for(const n of file.statements){
    if(ts.isFunctionDeclaration(n)||ts.isTypeAliasDeclaration(n)){
      const name=n.name.text;
      assert(!functions.has(name),'duplicate '+name);
      functions.set(name,n.getText());
    }else ordered.push(n.getText());
  }
  return {ordered,functions};
}
module.exports=function compare(original,current,log){
  const old=declarations(original),next=declarations(current);
  assert.equal(next.functions.size,old.functions.size);
  for(const [name,body] of old.functions)assert.equal(next.functions.get(name),body,name+' changed');
  assert.equal(next.ordered.length,old.ordered.length);
  old.ordered.forEach((stmt,i)=>assert.equal(next.ordered[i],stmt,'initialization order '+i));
  log('PASS Request31: '+old.functions.size+' identical functions/types, '+old.ordered.length+' other statements in original order');
};
