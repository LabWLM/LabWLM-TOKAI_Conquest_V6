const fs=require('fs'),ts=require(process.env.TYPESCRIPT_PATH),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('crypto'),path=require('path');
const old='',read=f=>fs.readFileSync(f,'utf8');
async function simulate(f){
console.log(path.basename(f),crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'));
const ast=ts.createSourceFile(f,read(f),99,true),names=['OnPlayerEnterAreaTrigger_Area_Trigger_Condition','OnPlayerEnterAreaTrigger_Area_Trigger_Action','OnPlayerEnterAreaTrigger_Area_Trigger','pushBackFromInvisibleWall','OnPlayerEnterAreaTrigger'];
const code=ts.transpileModule(ast.statements.filter(x=>ts.isFunctionDeclaration(x)&&names.includes(x.name.text)).map(x=>x.getText().replace(/^export /,'')).join('\n'),{compilerOptions:{target:7}}).outputText;
for(const vehicle of [false,true])for(const [speed,mode,id=1500] of [[0,'vertical'],[NaN,'invalid'],[Infinity,'invalid'],[1e-12,'tiny'],[3,'walk'],[-3,'back'],[3,'other',1300]]){
let dest,attempted=false,exception=false;const p={},trigger={id},N=()=>{},mod={IsPlayerValid:()=>true,GetObjId:p=>p.id,Equals:(a,b)=>a===b,GetObjectPosition:()=>[10,20,30],GetObjectRotation:()=>[0,1,0],GetSoldierState:(p,k)=>k==='velocity'?[speed,4,0]:k==='vehicle'?vehicle:false,SoldierStateVector:{GetLinearVelocity:'velocity'},SoldierStateBool:{IsInVehicle:'vehicle',IsVaulting:'vault'},ObjectVariable:(p,k)=>k,GetVariable:k=>p[k],SetVariable:(k,v)=>p[k]=v,CreateVector:(...v)=>v,XComponentOf:v=>v[0],YComponentOf:v=>v[1],ZComponentOf:v=>v[2],RoundToInteger:Math.round,Add:(a,b)=>Array.isArray(a)?a.map((n,i)=>n+b[i]):a+b,Multiply:(a,b)=>a.map(x=>x*b),Normalize:v=>{attempted=true;assert.deepEqual(v,[speed,0,0]);if(mode==='throw')throw Error('normalize');if(mode==='zero')return [0,0,0];return v.map(x=>x/Math.hypot(...v))},Teleport:(who,v)=>{assert.equal(who,p);dest=v}};
const e={mod,state:{gameOngoing:true},INVISIBLE_WALL_AREA_TRIGGER_ID:1500,playerState:()=>p,isOobTriggerForPlayer:()=>false,modlib:{getPlayerCondition:N},OnPlayerEnterAreaTrigger_EnterArea:N};
for(const k of code.match(/\w+PlayerVar/g)||[])e[k]=k;
vm.runInNewContext(code,e);
let pending;
const key=f===old?'pushBackFromInvisibleWall':'OnPlayerEnterAreaTrigger_Area_Trigger',handler=e[key];e[key]=(...a)=>pending=handler(...a);
try{e.OnPlayerEnterAreaTrigger(p,trigger);await pending}catch(err){if(err.message!=='normalize')throw err;exception=true}
assert(!attempted&&!exception);if(id===1500&&Math.abs(speed)===3)assert.equal(dest[0],10-Math.sign(speed)*(vehicle?5:0.6));else assert.equal(dest,undefined);
console.log('id',id,'vehicle',vehicle,'vx',speed,'assume',mode,'dest',dest,'exception',exception);
}}
(async()=>{await simulate('script.ts')})().catch(e=>{console.error(e);process.exitCode=1});

