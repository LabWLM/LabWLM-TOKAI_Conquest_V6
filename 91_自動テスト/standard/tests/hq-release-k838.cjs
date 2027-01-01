"use strict";
const fs=require("node:fs");
let helper=fs.readFileSync("tests/team-fix-focused.cjs","utf8").split("\n(async()=>{")[0];
helper=helper.replace("if(mode==='old')return;", "if(mode.startsWith('burst'))for(let t=.10;t<=1.95;t+=.05)later(t,()=>e.OnPlayerUndeploy(p));\\n    if(mode==='old'||mode==='burstOld')return;".replace("\\n","\n"));
helper=helper.replace("if(mode==='respawn')later", "if(mode==='respawn'||mode==='burstRespawn')later");
helper=helper.replace("['sticky','ordinary','missing','slow','realTwice'].includes(mode)","['sticky','ordinary','missing','slow','realTwice','burst'].includes(mode)");
eval(helper+"\n(async()=>{for(const mode of ['burst','burstOld','burstRespawn']) { const v=await hqReleaseState(mode); if(mode==='burst')assert.equal(v.events.filter(e=>e==='set').length,1); } console.log(JSON.stringify({tests:3,failures:0}));})().catch(e=>{console.error(e);process.exitCode=1})");
