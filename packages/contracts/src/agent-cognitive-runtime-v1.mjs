import {Worker} from 'node:worker_threads';
import {freemem} from 'node:os';
import {performance} from 'node:perf_hooks';
import {readCognitiveExecutionGovernance,readMetacognitiveIntelligence,readEpistemicRegistry} from './agent-epistemic-registry-v1.mjs';
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const exact=(o,keys)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable&&Object.hasOwn(d,'value')});
const boundedInt=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
function normalize(job){
 check(job&&typeof job==='object','invalid runtime job');
 if(exact(job,['operation','values'])&&job.operation==='COMPARE_CENTS'){
  const a=job.values;
  check(Array.isArray(a)&&a.length>=2&&a.length<=64&&Reflect.ownKeys(a).length===a.length+1,'invalid comparison values');
  const values=[];for(let i=0;i<a.length;i++){const d=Object.getOwnPropertyDescriptor(a,String(i));check(d?.enumerable&&Object.hasOwn(d,'value')&&Number.isSafeInteger(d.value),'invalid cents value');values.push(d.value);}
  return {operation:'COMPARE_CENTS',values};
 }
 check(exact(job,['operation','holdMs'])&&job.operation==='LIFECYCLE_PROBE'&&boundedInt(job.holdMs,0,2000),'unsupported runtime operation');
 return {operation:'LIFECYCLE_PROBE',holdMs:job.holdMs};
}
function runWorker(job,timeoutMs,signal){
 const start=performance.now();
 return new Promise(resolve=>{
  let worker=null,timer=null,received=null,terminal=null,finished=false;
  const end=status=>{
   if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
   const complete=status==='COMPLETED';
   resolve({operation:job.operation,status,result:complete?received.result:null,
    metrics:{wallMs:performance.now()-start,workerWallMs:complete?received.metrics.workerWallMs:null,heapBeforeBytes:complete?received.metrics.heapBeforeBytes:null,heapAfterBytes:complete?received.metrics.heapAfterBytes:null,threadCpuMicros:complete?received.metrics.threadCpuMicros:null},
    workerStarted:worker!==null,workerExited:true,fixtureOnly:true,executionAuthorized:false,financialRecommendationApproved:false,bankVerified:false});
  };
  const stop=status=>{if(terminal||finished)return;terminal=status;if(worker){worker.terminate().catch(()=>{});}else end(status);};
  const abort=()=>stop('CANCELLED');
  if(signal?.aborted){end('CANCELLED');return;}
  try{
   worker=new Worker(new URL('./agent-cognitive-runtime-worker-v1.mjs',import.meta.url),{workerData:job,execArgv:[],env:{},resourceLimits:{maxOldGenerationSizeMb:32,maxYoungGenerationSizeMb:8,stackSizeMb:2}});
  }catch{end('WORKER_FAILED');return;}
  worker.on('message',message=>{
   if(terminal)return;
   if(received||!message||!message.result||!message.metrics){stop('WORKER_FAILED');return;}
   received=message;
  });
  worker.on('error',()=>{if(!terminal)terminal='WORKER_FAILED';});
  worker.on('exit',code=>end(terminal??(code===0&&received?'COMPLETED':'WORKER_FAILED')));
  timer=setTimeout(()=>stop('TIMED_OUT'),timeoutMs);
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
 });
}
export async function runCognitiveFixtureBatch(jobs,policy,signal){
 check(exact(policy,['maxConcurrent','timeoutMs'])&&boundedInt(policy.maxConcurrent,1,2)&&boundedInt(policy.timeoutMs,1,10000),'invalid runtime policy');
 check(signal===undefined||signal instanceof AbortSignal,'invalid cancellation signal');
 check(Array.isArray(jobs)&&jobs.length>=1&&jobs.length<=8&&Reflect.ownKeys(jobs).length===jobs.length+1,'invalid runtime batch');
 const input=[];for(let i=0;i<jobs.length;i++){const d=Object.getOwnPropertyDescriptor(jobs,String(i));check(d?.enumerable&&Object.hasOwn(d,'value'),'invalid job slot');input.push(normalize(d.value));}
 const started=performance.now(),results=new Array(input.length);
 let next=0,active=0,peak=0;
 async function lane(){
  while(next<input.length){
   const i=next++;active++;peak=Math.max(peak,active);
   try{results[i]=await runWorker(input[i],policy.timeoutMs,signal);}finally{active--;}
  }
 }
 await Promise.all(Array.from({length:Math.min(policy.maxConcurrent,input.length)},lane));
 return {schemaVersion:1,results,wallMs:performance.now()-started,peakConcurrentSlots:peak,
  completedCount:results.filter(r=>r.status==='COMPLETED').length,allWorkersExited:results.every(r=>r.workerExited),
  heapLimitIsNotRssLimit:true,osSandboxEstablished:false,fixtureOnly:true,financialRecommendationApproved:false,bankVerified:false};
}
// Only the preselected reconciliation reservation may invoke the fixed worker.
// Logical journal time is not trusted wall time; enforce a separate local budget.
export async function runGovernedCognitiveFixture(state,owner,previous,rounds,linkGroups,lineage,journal,governancePolicy,actor,at,timeoutMs,signal){
 check(boundedInt(timeoutMs,1,10000),'invalid runtime timeout');
 const governance=readCognitiveExecutionGovernance(state,owner,previous,rounds,linkGroups,lineage,journal,governancePolicy,actor,at);
 const r=governance.records.find(r=>r.reservationId===governance.activeReservationId);
 check(r?.status==='RESERVED'&&r.strategy==='RECONCILE_COMPETING_DECLARATIONS'&&r.deadline>at,'active reconciliation reservation required');
 const audit=readMetacognitiveIntelligence(state,owner,previous,rounds,linkGroups,lineage,actor,at),c=audit.claims.find(c=>c.claimId===r.claimId);
 const latest=rounds.at(-1),view=readEpistemicRegistry(latest.registry,owner,latest.bundle,actor,at);
 const ids=[c.replacementId,...c.competingClaimIds],claims=ids.map(id=>view.claims.find(v=>v.id===id));
 check(claims.length>=2&&claims.every(v=>v?.unit==='BRL_CENTS'&&Number.isSafeInteger(v.value)),'comparison requires visible integer cents claims');
 const batch=await runCognitiveFixtureBatch([{operation:'COMPARE_CENTS',values:claims.map(c=>c.value)}],{maxConcurrent:1,timeoutMs:Math.min(timeoutMs,r.deadline-at)},signal);
 return {schemaVersion:1,reservationId:r.reservationId,claimId:r.claimId,registryId:governance.registryId,registryRevision:governance.registryRevision,
  runtime:batch.results[0],governanceJournalChanged:false,advisoryEligibilityChanged:false,receiptAuthenticityVerified:false,fixtureOnly:true,financialRecommendationApproved:false,bankVerified:false};
}

// AI-05.4F.13: bounded priority scheduler with sampled host memory admission.
// Retry only deterministic comparisons that timed out or failed; never retry
// cancellation, deferment, or probes. A completed result is locally checked,
// not an authenticated receipt or proof of external financial truth.
export async function scheduleCognitiveFixtureJobs(jobs,policy,signal){
 check(exact(policy,['maxConcurrent','timeoutMs','retryTimeoutMs','maxRetries','maxBatchMs','minFreeBytes','parallelFreeBytes'])&&
 boundedInt(policy.maxConcurrent,1,2)&&boundedInt(policy.timeoutMs,1,10000)&&boundedInt(policy.retryTimeoutMs,policy.timeoutMs,10000)&&
 boundedInt(policy.maxRetries,0,1)&&boundedInt(policy.maxBatchMs,1,60000)&&
 boundedInt(policy.minFreeBytes,0,Number.MAX_SAFE_INTEGER)&&boundedInt(policy.parallelFreeBytes,policy.minFreeBytes,Number.MAX_SAFE_INTEGER),'invalid scheduler policy');
 check(signal===undefined||signal instanceof AbortSignal,'invalid cancellation signal');
 check(Array.isArray(jobs)&&jobs.length>=1&&jobs.length<=8&&Reflect.ownKeys(jobs).length===jobs.length+1,'invalid scheduled jobs');
 const ids=new Set(),pending=[],results=new Array(jobs.length),dispatchOrder=[],memorySamples=[];
 for(let i=0;i<jobs.length;i++){
  const slot=Object.getOwnPropertyDescriptor(jobs,String(i));check(slot?.enumerable&&Object.hasOwn(slot,'value'),'invalid job slot');
  const j=slot.value;
  check(exact(j,['jobId','priority','job'])&&typeof j.jobId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(j.jobId)&&!ids.has(j.jobId)&&boundedInt(j.priority,0,3),'invalid scheduled job');
  ids.add(j.jobId);pending.push({jobId:j.jobId,priority:j.priority,job:normalize(j.job),index:i,attempts:[]});
 }
 const config={...policy},started=performance.now();
 const availableMemory=()=>typeof process.availableMemory==='function'?process.availableMemory():freemem();
 const finish=(j,status,result=null,localResultChecked=false)=>{results[j.index]={jobId:j.jobId,priority:j.priority,status,result,localResultChecked,attempts:j.attempts};};
 let peak=0,startedCount=0;
 while(pending.length){
  if(signal?.aborted||performance.now()-started>=config.maxBatchMs){
   const status=signal?.aborted?'CANCELLED':'BATCH_DEADLINE_EXCEEDED';
   for(const j of pending.splice(0))finish(j,status);break;
  }
  const freeBytes=availableMemory();
  const slots=freeBytes<config.minFreeBytes?0:freeBytes<config.parallelFreeBytes?1:config.maxConcurrent;
  memorySamples.push({freeBytes,admittedSlots:slots});
  if(!slots){for(const j of pending.splice(0))finish(j,'DEFERRED_MEMORY_PRESSURE');break;}
  pending.sort((a,b)=>b.priority-a.priority||a.attempts.length-b.attempts.length||a.index-b.index);
  const wave=pending.splice(0,slots);
  peak=Math.max(peak,wave.length);
  await Promise.all(wave.map(async j=>{
   if(signal?.aborted){finish(j,'CANCELLED');return;}
   const remaining=Math.floor(config.maxBatchMs-(performance.now()-started));
   if(remaining<=0){finish(j,'BATCH_DEADLINE_EXCEEDED');return;}
   const timeoutMs=Math.min(remaining,j.attempts.length?config.retryTimeoutMs:config.timeoutMs);
   dispatchOrder.push({jobId:j.jobId,attempt:j.attempts.length+1});
   const r=await runWorker(j.job,timeoutMs,signal);
   if(r.workerStarted)startedCount++;
   let status=r.status,verified=false;
   if(status==='COMPLETED'){
    const expected=j.job.operation==='COMPARE_CENTS'?{count:j.job.values.length,distinctCount:new Set(j.job.values).size,allEqual:j.job.values.every(v=>v===j.job.values[0])}:{probeCompleted:true};
    verified=exact(r.result,Object.keys(expected))&&Object.keys(expected).every(k=>r.result[k]===expected[k]);
    if(!verified)status='RESULT_MISMATCH';
   }
   j.attempts.push({status,timeoutMs,metrics:r.metrics,workerStarted:r.workerStarted,workerExited:r.workerExited});
   if(['TIMED_OUT','WORKER_FAILED'].includes(status)&&j.job.operation==='COMPARE_CENTS'&&j.attempts.length<=config.maxRetries&&!signal?.aborted){pending.push(j);return;}
   finish(j,status,verified?r.result:null,verified);
  }));
 }
 return {schemaVersion:1,results,dispatchOrder,memorySamples,peakConcurrentSlots:peak,workersStarted:startedCount,
  wallMs:performance.now()-started,completedCount:results.filter(r=>r.status==='COMPLETED').length,
  allWorkersExited:results.every(r=>r.attempts.every(a=>a.workerExited)),
  memorySignal:typeof process.availableMemory==='function'?'PROCESS_AVAILABLE_MEMORY':'OS_FREE_MEMORY',
  memoryAdmissionIsNotHardRssLimit:true,deadlineIsCooperative:false,receiptAuthenticityVerified:false,independentAlgorithm:false,
  fixtureOnly:true,executionAuthorized:false,financialRecommendationApproved:false,bankVerified:false,persisted:false};
}
