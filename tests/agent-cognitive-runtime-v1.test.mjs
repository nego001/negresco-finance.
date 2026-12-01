import test from 'node:test';
import assert from 'node:assert/strict';
import {runCognitiveFixtureBatch} from '../packages/contracts/src/agent-cognitive-runtime-v1.mjs';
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
