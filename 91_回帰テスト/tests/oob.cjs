const fs=require('fs'),assert=require('node:assert/strict'),vm=require('vm'),ts=require(process.env.TYPESCRIPT_PATH);
const text=fs.readFileSync('script.ts','utf8'),tree=ts.createSourceFile('script.ts',text,99,true);
const names='roundStep roundFault scoreLife initialHuman waitUntil OutOfBounds DisableOutOfBounds hasOobUi dropOobUi ensureOobUi PlayerUISetup PlayerOOBToggleIUI OnPlayerEnterAreaTrigger_EnterArea_Condition OnPlayerEnterAreaTrigger_EnterArea_Action OnPlayerEnterAreaTrigger_EnterArea OnPlayerExitAreaTrigger_Exit_Area_Action'.split(' ');
const body='const oobUi=new Map();'+tree.statements.filter(x=>ts.isFunctionDeclaration(x)&&names.includes(x.name.text)).map(x=>x.getText()).join('\n');
const js=ts.transpileModule(require('./classes.cjs')(body),{compilerOptions:{target:7}}).outputText;
async function run(ai,mode){
const p={id:10,alive:true,ai},info={eventPlayer:p,eventAreaTrigger:{id:1300}},queue=[],damage=[],visible=[],count=[],widgets=new Set,ui=[];
let now=0,creates=0;
const N=()=>{},env={scoreLives:new Map([[10,{player:p}]]),console:{log:N},mod:{
GetObjId:x=>x.id,IsPlayerValid:x=>x===p,SoldierStateBool:{IsAISoldier:'ai',IsAlive:'alive'},GetSoldierState:(p,k)=>p[k],GetTeam:x=>typeof x==='number'?x:1,GetVariable:k=>p[k],SetVariable:(k,v)=>p[k]=v,ObjectVariable:(p,k)=>k,Equals:(a,b)=>a===b,NotEqualTo:(a,b)=>a!==b,GreaterThanEqualTo:(a,b)=>a>=b,LessThan:(a,b)=>a<b,And:(a,b)=>a&&b,Or:(a,b)=>a||b,Not:a=>!a,SkipManDown:N,Wait:n=>new Promise(done=>queue.push([now+Math.round(n*1000),done])),DealDamage:()=>damage.push(now),
UIAnchor:{},UIBgFill:{},UIDepth:{},SetUIWidgetDepth:N,SetUIWidgetBgFill:N,CreateVector:N,AddUIContainer:k=>{widgets.add(k);creates++},HasUIWidgetWithName:k=>widgets.has(k),FindUIWidgetWithName:k=>k,DeleteUIWidget:k=>widgets.delete(k),AddUIText:k=>ui.push(k),SetUIWidgetVisible:(k,v)=>{if(k==='OOBCounter')visible.push([now,v])},Message:(k,v)=>v,SetUITextLabel:(k,v)=>count.push([now,v]),PlaySound:()=>{if(mode==='sound')throw Error('sound')}
}};
for(const k of body.match(/\w+(?:GlobalVar|PlayerVar)/g))env[k]=k;
vm.runInNewContext(js,env);
const enter=()=>env.OnPlayerEnterAreaTrigger_EnterArea(null,info),leave=()=>env.OnPlayerExitAreaTrigger_Exit_Area_Action(info);
const advance=async t=>{await new Promise(setImmediate);while(queue.length&&queue.sort((a,b)=>a[0]-b[0])[0][0]<=t){const [u,done]=queue.shift();now=u;done();await new Promise(setImmediate)}now=t};
p.ai=undefined;env.ensureOobUi(p);assert.equal(creates,0);p.ai=ai;env.ensureOobUi(p);env.ensureOobUi(p);assert.equal(creates,ai?0:1);
const tasks=[enter()];
if(mode==='same'){leave()}
if(mode==='fast'||mode==='normal'||mode==='instant'){
 const start=mode==='instant'?5000:9010;
 await advance(start);leave();await advance(start+(mode==='fast'?20:mode==='instant'?0:100));tasks.push(enter());
}
if(mode==='generation'){await advance(6010);env.scoreLives.set(10,{player:p});}
await advance(21000);await Promise.all(tasks);
const expected={fast:[19030],normal:[19110],same:[],instant:[15000],generation:[],sound:[10000],stay:[10000]}[mode];
assert.deepEqual(damage,expected);if(ai){assert.equal(count.length+visible.length+ui.length,0)}else{
assert.equal(ui.length,3);if(mode==='fast')assert.deepEqual(visible,[[0,true],[9010,false],[9030,true],[19030,false]]);
}
env.dropOobUi(10);env.dropOobUi(10);assert.equal(widgets.size,0);
console.log('PASS',ai?'BOT':'human',mode,damage,ui.length);
}
(async()=>{for(const ai of [false,true])for(const mode of ['fast','normal','instant','same','stay','generation','sound'])await run(ai,mode)})().catch(e=>{console.error(e);process.exitCode=1});
