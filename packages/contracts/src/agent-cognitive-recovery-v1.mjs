import {open,readFile,rename,unlink,mkdir,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {scheduleCognitiveFixtureJobs} from './agent-cognitive-runtime-v1.mjs';
import {acquireCognitiveLease,releaseCognitiveLease} from './agent-cognitive-lease-v1.mjs';
import {withAuthenticatedCheckpointStore} from './agent-cognitive-authenticated-store-v1.mjs';
// Trusted, private, local directory required. SHA-256 detects accidental changes,
// not malicious rewriting. Crash-left locks require offline operator recovery.
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const exact=(o,keys)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable&&Object.hasOwn(d,'value')});
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const expected=j=>({count:j.values.length,distinctCount:new Set(j.values).size,allEqual:j.values.every(v=>v===j.values[0])});
const equalResult=(a,b)=>exact(a,Object.keys(b))&&Object.keys(b).every(k=>a[k]===b[k]);
function normalize(jobs){
 check(Array.isArray(jobs)&&jobs.length>=1&&jobs.length<=8&&Reflect.ownKeys(jobs).length===jobs.length+1,'invalid recovery jobs');
 const ids=new Set(),out=[];
 for(let i=0;i<jobs.length;i++){
  const d=Object.getOwnPropertyDescriptor(jobs,String(i));check(d?.enumerable&&Object.hasOwn(d,'value'),'invalid job slot');
  const j=d.value;check(exact(j,['jobId','priority','job'])&&typeof j.jobId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(j.jobId)&&!ids.has(j.jobId)&&int(j.priority,0,3),'invalid job');
  check(exact(j.job,['operation','values'])&&j.job.operation==='COMPARE_CENTS','only deterministic comparisons may be persisted');
  const a=j.job.values;check(Array.isArray(a)&&int(a.length,2,64)&&Reflect.ownKeys(a).length===a.length+1,'invalid values');
  const values=[];for(let k=0;k<a.length;k++){const v=Object.getOwnPropertyDescriptor(a,String(k));check(v?.enumerable&&Object.hasOwn(v,'value')&&Number.isSafeInteger(v.value),'invalid value');values.push(v.value);}
  ids.add(j.jobId);out.push({jobId:j.jobId,priority:j.priority,job:{operation:'COMPARE_CENTS',values}});
 }
 return out;
}
async function readCheckpoint(path,manifest){
 let raw;
 try{const st=await lstat(path);check(st.isFile()&&st.size<=131072,'invalid checkpoint file');raw=await readFile(path,'utf8');}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
 const envelope=JSON.parse(raw);
 check(exact(envelope,['payload','sha256'])&&hash(envelope.payload)===envelope.sha256,'checkpoint checksum mismatch');
 return validatePayload(envelope.payload,manifest);
}
function validatePayload(p,manifest){
 check(exact(p,['schemaVersion','manifestHash','revision','rows'])&&p.schemaVersion===1&&p.manifestHash===hash(manifest)&&int(p.revision,0,64)&&Array.isArray(p.rows)&&p.rows.length===manifest.length,'checkpoint manifest mismatch');
 for(let i=0;i<p.rows.length;i++){
  const r=p.rows[i];check(exact(r,['jobId','status','attempts','result'])&&r.jobId===manifest[i].jobId&&int(r.attempts,0,2)&&['PENDING','IN_FLIGHT','COMPLETED','STOPPED','CANCELLED'].includes(r.status),'invalid checkpoint row');
  check(r.status==='PENDING'?r.attempts===0&&r.result===null:r.attempts>=1,'invalid checkpoint attempt');
  check(r.status==='COMPLETED'?equalResult(r.result,expected(manifest[i].job)):r.result===null,'checkpoint result mismatch');
 }
 return p;
}
async function saveCheckpoint(dir,path,payload){
 const tmp=join(dir,'checkpoint-'+randomUUID()+'.tmp');
 let f;
 try{
  f=await open(tmp,'wx',0o600);
  await f.writeFile(JSON.stringify({payload,sha256:hash(payload)}),'utf8');await f.sync();await f.close();f=null;
  await rename(tmp,path);
  // Directory fsync is supported on typical Linux filesystems, but not all OSes.
  // Fail closed on unexpected IO errors; do not claim power-loss durability.
  if(process.platform!=='win32'){const d=await open(dir,'r');try{await d.sync();}finally{await d.close();}}
 }finally{if(f)await f.close();await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
async function runPersistent(directory,jobs,policy,signal,storage=null){
 check(typeof directory==='string'&&directory.length>0,'invalid checkpoint directory');
 check(exact(policy,['timeoutMs','maxJobsPerRun','resumeInterrupted'])&&int(policy.timeoutMs,1,10000)&&int(policy.maxJobsPerRun,1,8)&&typeof policy.resumeInterrupted==='boolean','invalid recovery policy');
 check(signal===undefined||signal instanceof AbortSignal,'invalid cancellation signal');
 const manifest=normalize(jobs),dir=resolve(directory);
 await mkdir(dir,{recursive:true,mode:0o700});check((await lstat(dir)).isDirectory(),'private directory required');
 const path=join(dir,'checkpoint.json');
 const lease=await acquireCognitiveLease(dir);
 try{
  if(!storage){try{await lstat(join(dir,'authenticated.mode'));throw new RangeError('authenticated store requires authentication');}catch(e){if(e.code!=='ENOENT')throw e;}}
  const save=p=>storage?storage.save(p):saveCheckpoint(dir,path,p);
  let p=storage?await storage.read():await readCheckpoint(path,manifest);
  if(p!==null)p=validatePayload(p,manifest);
  let resumed=p!==null,workersStarted=0,completedThisRun=0,processed=0;
  if(!p){p={schemaVersion:1,manifestHash:hash(manifest),revision:0,rows:manifest.map(j=>({jobId:j.jobId,status:'PENDING',attempts:0,result:null}))};await save(p);}
  const commit=async()=>{p.revision++;await save(p);};
  const queue=manifest.map((j,i)=>({j,i})).sort((a,b)=>b.j.priority-a.j.priority||a.i-b.i);
  for(const {j,i} of queue){
   if(signal?.aborted||processed>=policy.maxJobsPerRun)break;
   const r=p.rows[i];
   if(!['PENDING','IN_FLIGHT'].includes(r.status))continue;
   if(r.status==='IN_FLIGHT'){
    if(!policy.resumeInterrupted)continue;
    if(r.attempts>=2){r.status='STOPPED';await commit();continue;}
   }
   // Persist intent BEFORE dispatch. A crash between execution and completion
   // checkpoint may cause safe recomputation, never exactly-once guarantees.
   r.status='IN_FLIGHT';r.attempts++;await commit();processed++;
   const batch=await scheduleCognitiveFixtureJobs([j],{maxConcurrent:1,timeoutMs:policy.timeoutMs,retryTimeoutMs:policy.timeoutMs,maxRetries:0,maxBatchMs:policy.timeoutMs+1000,minFreeBytes:0,parallelFreeBytes:0},signal);
   workersStarted+=batch.workersStarted;const result=batch.results[0];
   if(result.status==='COMPLETED'&&result.localResultChecked&&equalResult(result.result,expected(j.job))){
    r.status='COMPLETED';r.result=result.result;completedThisRun++;
   }else r.status=result.status==='CANCELLED'?'CANCELLED':'STOPPED';
   await commit();
  }
  return {schemaVersion:1,resumed,revision:p.revision,rows:structuredClone(p.rows),workersStarted,completedThisRun,
   completeCount:p.rows.filter(r=>r.status==='COMPLETED').length,pendingCount:p.rows.filter(r=>['PENDING','IN_FLIGHT'].includes(r.status)).length,
   persisted:true,fixtureOnly:true,exactlyOnceGuaranteed:false,checkpointAuthenticityVerified:storage?.authenticated===true,trustedHead:storage?.head??null,trustedAnchorStorageVerified:false,keyCustodyVerified:false,powerLossDurabilityGuaranteed:false,
   externalExecutionAuthorized:false,financialRecommendationApproved:false,bankVerified:false};
 }finally{await releaseCognitiveLease(dir,lease.lockId);}
}

export async function runPersistentCognitiveFixtures(directory,jobs,policy,signal){
 return runPersistent(directory,jobs,policy,signal);
}
export async function runAuthenticatedCognitiveFixtures(directory,jobs,policy,config,signal){
 return withAuthenticatedCheckpointStore(directory,config,(dir,storage)=>runPersistent(dir,jobs,policy,signal,storage));
}
