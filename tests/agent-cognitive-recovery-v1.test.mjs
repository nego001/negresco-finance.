import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {runPersistentCognitiveFixtures} from '../packages/contracts/src/agent-cognitive-recovery-v1.mjs';
const jobs=[{jobId:'first',priority:3,job:{operation:'COMPARE_CENTS',values:[10,20]}},{jobId:'second',priority:1,job:{operation:'COMPARE_CENTS',values:[20,20]}}];
const policy={timeoutMs:10000,maxJobsPerRun:1,resumeInterrupted:false};
async function temp(t){const d=await mkdtemp(join(tmpdir(),'cognitive-recovery-'));t.after(()=>rm(d,{recursive:true,force:true}));return d;}
async function mutate(d,fn,rehash=true){const path=join(d,'checkpoint.json'),v=JSON.parse(await readFile(path,'utf8'));fn(v.payload);if(rehash)v.sha256=createHash('sha256').update(JSON.stringify(v.payload)).digest('hex');await writeFile(path,JSON.stringify(v));}
test('persistent runtime resumes real disk checkpoint and avoids recomputing completed jobs',async t=>{
 const d=await temp(t),a=await runPersistentCognitiveFixtures(d,jobs,policy);
 assert.equal(a.completeCount,1);assert.equal(a.pendingCount,1);assert.equal(a.workersStarted,1);
 const b=await runPersistentCognitiveFixtures(d,jobs,policy);
 assert.equal(b.resumed,true);assert.equal(b.completeCount,2);assert.equal(b.workersStarted,1);
 assert.deepEqual(b.rows[0],a.rows[0]);
 const c=await runPersistentCognitiveFixtures(d,jobs,policy);
 assert.equal(c.workersStarted,0);assert.equal(c.revision,b.revision);assert.equal(c.exactlyOnceGuaranteed,false);
});
test('persistent runtime requires explicit recovery of simulated in-flight checkpoint',async t=>{
 const d=await temp(t);await runPersistentCognitiveFixtures(d,jobs,policy);
 await mutate(d,p=>{p.rows[0].status='IN_FLIGHT';p.rows[0].result=null;});
 const a=await runPersistentCognitiveFixtures(d,jobs,policy);
 assert.equal(a.rows[0].status,'IN_FLIGHT');assert.equal(a.rows[1].status,'COMPLETED');
 const b=await runPersistentCognitiveFixtures(d,jobs,{...policy,resumeInterrupted:true});
 assert.equal(b.rows[0].status,'COMPLETED');assert.equal(b.rows[0].attempts,2);assert.equal(b.workersStarted,1);
});
test('persistent runtime stops interrupted job when retry budget exhausted',async t=>{
 const d=await temp(t);await runPersistentCognitiveFixtures(d,jobs,policy);
 await mutate(d,p=>{p.rows[0].status='IN_FLIGHT';p.rows[0].result=null;p.rows[0].attempts=2;});
 const v=await runPersistentCognitiveFixtures(d,jobs,{...policy,resumeInterrupted:true});
 assert.equal(v.rows[0].status,'STOPPED');assert.equal(v.rows[0].attempts,2);
});
test('persistent runtime rejects corrupt checksum and mismatched manifest',async t=>{
 const d=await temp(t);await runPersistentCognitiveFixtures(d,jobs,policy);
 await assert.rejects(runPersistentCognitiveFixtures(d,[...jobs].reverse(),policy),RangeError);
 await mutate(d,p=>p.revision++,false);
 await assert.rejects(runPersistentCognitiveFixtures(d,jobs,policy),RangeError);
});
test('persistent runtime rejects incorrect completed result even with recomputed checksum',async t=>{
 const d=await temp(t);await runPersistentCognitiveFixtures(d,jobs,policy);
 await mutate(d,p=>p.rows[0].result.allEqual=true);
 await assert.rejects(runPersistentCognitiveFixtures(d,jobs,policy),RangeError);
});
test('persistent runtime refuses existing lock rather than stealing or deleting it',async t=>{
 const d=await temp(t);await writeFile(join(d,'runtime.lock'),'existing');
 await assert.rejects(runPersistentCognitiveFixtures(d,jobs,policy),{code:'EEXIST'});
 assert.equal(await readFile(join(d,'runtime.lock'),'utf8'),'existing');
});
test('persistent runtime pre-cancellation keeps pending jobs and does not dispatch',async t=>{
 const d=await temp(t),c=new AbortController();c.abort();
 const v=await runPersistentCognitiveFixtures(d,jobs,policy,c.signal);
 assert.equal(v.workersStarted,0);assert.equal(v.pendingCount,2);assert.equal(v.persisted,true);
 assert.equal(v.checkpointAuthenticityVerified,false);
});
test('persistent runtime rejects non-deterministic jobs and invalid policies',async t=>{
 const d=await temp(t);
 await assert.rejects(runPersistentCognitiveFixtures(d,[{jobId:'probe',priority:0,job:{operation:'LIFECYCLE_PROBE',holdMs:1}}],policy),RangeError);
 await assert.rejects(runPersistentCognitiveFixtures(d,jobs,{...policy,maxJobsPerRun:9}),RangeError);
});
