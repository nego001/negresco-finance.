import fs from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
// Test-only child: pause at an actual checkpoint rename boundary.
// Parent kills this process; production code contains no fault-injection hook.
const [dir,phase,targetText]=process.argv.slice(2),target=Number(targetText);
if(!process.send||!dir||!['BEFORE_RENAME','AFTER_RENAME'].includes(phase)||!Number.isSafeInteger(target)||target<1)throw new Error('invalid crash laboratory arguments');
const original=fs.rename;
let count=0;
const pause=async()=>{
 await new Promise((resolve,reject)=>process.send({type:'PAUSED',phase,count,pid:process.pid},e=>e?reject(e):resolve()));
 await new Promise(()=>{setInterval(()=>{},1000);});
};
fs.rename=async function(from,to){
 if(!String(to).endsWith('checkpoint.json'))return original(from,to);
 count++;
 if(count===target&&phase==='BEFORE_RENAME')await pause();
 await original(from,to);
 if(count===target&&phase==='AFTER_RENAME')await pause();
};
syncBuiltinESMExports();
const {runPersistentCognitiveFixtures}=await import('../../packages/contracts/src/agent-cognitive-recovery-v1.mjs');
const jobs=[{jobId:'first',priority:3,job:{operation:'COMPARE_CENTS',values:[10,20]}},{jobId:'second',priority:1,job:{operation:'COMPARE_CENTS',values:[20,20]}}];
try{
 await runPersistentCognitiveFixtures(dir,jobs,{timeoutMs:10000,maxJobsPerRun:2,resumeInterrupted:false});
 process.send({type:'UNEXPECTED_COMPLETION'},()=>process.disconnect());
}catch(e){process.send({type:'ERROR',message:String(e)},()=>process.disconnect());process.exitCode=1;}
