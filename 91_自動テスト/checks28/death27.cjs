const fs=require('fs')
const s=fs.readFileSync('checks27/repro.cjs','utf8')
eval(s.slice(0,s.indexOf('(async()=>{for(const ai'))+'(async()=>{for(const ai of [false,true])for(const order of ["U-KRE","U-KURE","U-KKRE","U-KKURE","U-KUE","U-KE","U-KTRE","U-KTURE","KU-TURE","KU-TRE","KU-TE","UK-TURE","UK-TRE","UK-TE"])await probe(ai,order)})()')
