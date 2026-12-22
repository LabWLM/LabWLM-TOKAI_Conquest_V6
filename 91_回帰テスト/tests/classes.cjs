const fs=require('fs'),ts=require(process.env.TYPESCRIPT_PATH);
const source=fs.readFileSync('script.ts','utf8');
const tree=ts.createSourceFile('script.ts',source,ts.ScriptTarget.ES2020,true);
const groups=require('./members.json');
// Load the production classes as-is. Legacy fixture globals refer to the very same
// fields/methods. Pre-existing SDK/test doubles override only explicit stubs.
module.exports=function withScores(fragment){
const parse=s=>ts.createSourceFile('fixture.ts',s,ts.ScriptTarget.ES2020,true);
const isClass=n=>ts.isClassDeclaration(n)&&Object.values(groups).some(g=>g.name===n.name?.text);
const isObject=n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>Object.hasOwn(groups,d.name.getText()));
const selected=tree.statements.filter(n=>isClass(n)||isObject(n)||ts.isFunctionDeclaration(n)&&['portalIndices','portalValue'].includes(n.name.text)).map(n=>n.getText());
const prefix=selected.join('\n');
const body=parse(fragment).statements.filter(n=>!isClass(n)&&!isObject(n)&&!(ts.isFunctionDeclaration(n)&&['portalIndices','portalValue'].includes(n.name.text))).map(n=>n.getText()).join('\n');
return prefix+'\n'+body+'\n'+Object.entries(groups).flatMap(([object,g])=>Object.entries(g.members).map(([name,member])=>{
const ref=object+'.'+member;
return 'if(Object.hasOwn(globalThis,"'+name+'"))'+ref+'=globalThis.'+name+';else Object.defineProperty(globalThis,"'+name+'",{get:()=>typeof '+ref+'==="function"?'+ref+'.bind('+object+'):'+ref+',set:v=>'+ref+'=v,configurable:true});';
})).join('\n');
};

