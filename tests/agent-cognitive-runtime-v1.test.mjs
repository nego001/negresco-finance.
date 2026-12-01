import test from 'node:test';
import assert from 'node:assert/strict';
import {runCognitiveFixtureBatch,scheduleCognitiveFixtureJobs} from '../packages/contracts/src/agent-cognitive-runtime-v1.mjs';
const policy={maxConcurrent:2,timeoutMs:10000};
test('runtime executes real workers for integer cents and measures local resources',async()=>{
 const v=await runCognitiveFixtureBatch([{operation:'COMPARE_CENTS',values:[15000,5000,15000]},{operation:'COMPARE_CENTS',values:[0,0]}],policy);
 assert.equal(v.completedCount,2);assert.equal(v.peakConcurrentSlots,2);assert.equal(v.allWorkersExited,true);
 assert.deepEqual(v.results.map(r=>r.result),[{count:3,distinctCount:2,allEqual:false},{count:2,distinctCount:1,allEqual:true}]);
 for(const r of v.results){assert.ok(r.metrics.wallMs>=0);assert.ok(r.metrics.workerWallMs>=0);assert.ok(r.metrics.heapAfterBytes>0);assert.ok(r.metrics.threadCpuMicros===null||r.metrics.threadCpuMicros>=0);}
 assert.equal(v.osSandboxEstablished,false);assert.equal(v.heapLimitIsNotRssLimit,true);
});
test('runtime times out a held worker and waits for exit without fabricating a result',async()=>{
 const v=await runCognitiveFixtureBatch([{operation:'LIFECYCLE_PROBE',holdMs:1000}],{maxConcurrent:1,timeoutMs:25});
 assert.equal(v.results[0].status,'TIMED_OUT');assert.equal(v.results[0].workerStarted,true);
 assert.equal(v.results[0].result,null);assert.equal(v.allWorkersExited,true);assert.equal(v.completedCount,0);
});
test('runtime pre-aborted batch never starts a worker',async()=>{
 const c=new AbortController();c.abort();
 const v=await runCognitiveFixtureBatch([{operation:'COMPARE_CENTS',values:[1,2]}],policy,c.signal);
 assert.equal(v.results[0].status,'CANCELLED');assert.equal(v.results[0].workerStarted,false);assert.equal(v.allWorkersExited,true);
});
test('runtime cancels active worker and queued jobs without starting queued workers',async()=>{
 const c=new AbortController(),jobs=Array.from({length:3},()=>({operation:'LIFECYCLE_PROBE',holdMs:1000}));
 const promise=runCognitiveFixtureBatch(jobs,{maxConcurrent:1,timeoutMs:10000},c.signal);c.abort();
 const v=await promise;
 assert.deepEqual(v.results.map(r=>r.status),['CANCELLED','CANCELLED','CANCELLED']);
 assert.deepEqual(v.results.map(r=>r.workerStarted),[true,false,false]);assert.equal(v.allWorkersExited,true);
});
test('runtime respects serial slot limit and preserves batch order',async()=>{
 const v=await runCognitiveFixtureBatch([{operation:'COMPARE_CENTS',values:[1,2]},{operation:'COMPARE_CENTS',values:[2,2,2]}],{maxConcurrent:1,timeoutMs:10000});
 assert.equal(v.peakConcurrentSlots,1);assert.deepEqual(v.results.map(r=>r.result.count),[2,3]);assert.equal(v.allWorkersExited,true);
});
test('runtime rejects arbitrary operations, malformed inputs, and exceeded budgets before worker startup',async()=>{
 for(const jobs of [[{operation:'EXECUTE_PAYMENT',values:[1,2]}],[{operation:'COMPARE_CENTS',values:[1,NaN]}],[{operation:'COMPARE_CENTS',values:[1]}],[{operation:'LIFECYCLE_PROBE',holdMs:2001}],Array(9).fill({operation:'COMPARE_CENTS',values:[1,2]})]){
  await assert.rejects(runCognitiveFixtureBatch(jobs,policy),RangeError);
 }
 await assert.rejects(runCognitiveFixtureBatch([{operation:'COMPARE_CENTS',values:[1,2]}],{maxConcurrent:3,timeoutMs:10000}),RangeError);
});

const schedulerPolicy={maxConcurrent:2,timeoutMs:10000,retryTimeoutMs:10000,maxRetries:0,maxBatchMs:30000,minFreeBytes:0,parallelFreeBytes:0};
const task=(jobId,priority,values=[1,2])=>({jobId,priority,job:{operation:'COMPARE_CENTS',values}});
test('scheduler dispatches higher priority first and preserves caller result order',async()=>{
 const v=await scheduleCognitiveFixtureJobs([task('low',0),task('high',3),task('medium',2)],{...schedulerPolicy,maxConcurrent:1});
 assert.deepEqual(v.dispatchOrder.map(r=>r.jobId),['high','medium','low']);
 assert.deepEqual(v.results.map(r=>r.jobId),['low','high','medium']);
 assert.equal(v.completedCount,3);assert.equal(v.peakConcurrentSlots,1);assert.equal(v.allWorkersExited,true);
 assert.ok(v.results.every(r=>r.localResultChecked));assert.equal(v.receiptAuthenticityVerified,false);
});
test('scheduler uses bounded parallel waves and locally checks result without granting authority',async()=>{
 const v=await scheduleCognitiveFixtureJobs([task('a',2,[1,1]),task('b',2,[2,3]),task('c',0)],schedulerPolicy);
 assert.equal(v.peakConcurrentSlots,2);assert.equal(v.completedCount,3);assert.equal(v.results[0].result.allEqual,true);
 assert.equal(v.results[1].result.allEqual,false);assert.equal(v.financialRecommendationApproved,false);assert.equal(v.independentAlgorithm,false);
});
test('scheduler defers all jobs under configured memory admission threshold',async()=>{
 const v=await scheduleCognitiveFixtureJobs([task('a',3)],{...schedulerPolicy,minFreeBytes:Number.MAX_SAFE_INTEGER,parallelFreeBytes:Number.MAX_SAFE_INTEGER});
 assert.equal(v.results[0].status,'DEFERRED_MEMORY_PRESSURE');assert.equal(v.workersStarted,0);
 assert.equal(v.memorySamples[0].admittedSlots,0);assert.equal(v.memoryAdmissionIsNotHardRssLimit,true);
});
test('scheduler reduces concurrency when parallel memory threshold is not met',async()=>{
 const v=await scheduleCognitiveFixtureJobs([task('a',1),task('b',1)],{...schedulerPolicy,parallelFreeBytes:Number.MAX_SAFE_INTEGER});
 assert.equal(v.peakConcurrentSlots,1);assert.equal(v.completedCount,2);assert.ok(v.memorySamples.every(s=>s.admittedSlots===1));
});
test('scheduler bounds retries and never retries cancelled tasks or lifecycle probes',async()=>{
 const probe={jobId:'probe',priority:1,job:{operation:'LIFECYCLE_PROBE',holdMs:1000}};
 const v=await scheduleCognitiveFixtureJobs([probe],{...schedulerPolicy,timeoutMs:20,maxRetries:1});
 assert.equal(v.results[0].status,'TIMED_OUT');assert.equal(v.results[0].attempts.length,1);assert.equal(v.allWorkersExited,true);
 const c=new AbortController();c.abort();
 const w=await scheduleCognitiveFixtureJobs([task('a',1)],{...schedulerPolicy,maxRetries:1},c.signal);
 assert.equal(w.results[0].status,'CANCELLED');assert.equal(w.workersStarted,0);assert.equal(w.dispatchOrder.length,0);
});
test('scheduler retries a timed out deterministic comparison at most once with increased budget',async()=>{
 const v=await scheduleCognitiveFixtureJobs([task('a',1)],{...schedulerPolicy,timeoutMs:1,maxRetries:1});
 const a=v.results[0].attempts;assert.ok(a.length>=1&&a.length<=2);
 if(a[0].status==='TIMED_OUT'||a[0].status==='WORKER_FAILED'){assert.equal(a.length,2);assert.ok(a[1].timeoutMs>a[0].timeoutMs);}
 assert.equal(v.allWorkersExited,true);
 if(v.results[0].status==='COMPLETED')assert.equal(v.results[0].localResultChecked,true);
});
test('scheduler stops queued work when cancelled during an active wave',async()=>{
 const c=new AbortController(),probe={jobId:'probe',priority:3,job:{operation:'LIFECYCLE_PROBE',holdMs:1000}};
 const p=scheduleCognitiveFixtureJobs([probe,task('queued',0)],{...schedulerPolicy,maxConcurrent:1,maxRetries:1},c.signal);c.abort();
 const v=await p;assert.deepEqual(v.results.map(r=>r.status),['CANCELLED','CANCELLED']);
 assert.equal(v.workersStarted,1);assert.equal(v.allWorkersExited,true);
});
test('scheduler rejects duplicate identities, arbitrary operations and invalid policies',async()=>{
 for(const jobs of [[task('a',0),task('a',1)],[task('a',4)],[{jobId:'a',priority:0,job:{operation:'EXECUTE_PAYMENT',values:[1,2]}}]]){
  await assert.rejects(scheduleCognitiveFixtureJobs(jobs,schedulerPolicy),RangeError);
 }
 await assert.rejects(scheduleCognitiveFixtureJobs([task('a',1)],{...schedulerPolicy,maxRetries:2}),RangeError);
 await assert.rejects(scheduleCognitiveFixtureJobs([task('a',1)],{...schedulerPolicy,minFreeBytes:10,parallelFreeBytes:0}),RangeError);
});
