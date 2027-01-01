
'use strict';
const {spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
const cases=['Capstone','Paradise','Plaza','Aftermath','Abbasid','Eastwood','Battery','Aftermath_Portal','Subsurface'].map(x=>[x,'none']);
cases.push(...['map_error','sdk_error','fx_error','ray_miss'].map(x=>['Capstone',x]));
let failed=0;
for(const [map,fault] of cases){
 const r=spawnSync(process.execPath,['--no-warnings','tests/area-map-fix.cjs','fixed',map,fault],{encoding:'utf8',windowsHide:true,timeout:30000});
 if(r.status!==0||r.error){failed++;console.log(JSON.stringify({map,fault,pass:false,error:r.error?.message,stdout:r.stdout,stderr:r.stderr}));continue}
 const row=JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
 assert.equal(row.label,map);assert.equal(row.fault,fault);
 console.log(JSON.stringify({map,fault,pass:true,detail:row}));
}
console.log(JSON.stringify({total:cases.length,failed}));if(failed)process.exitCode=1;
