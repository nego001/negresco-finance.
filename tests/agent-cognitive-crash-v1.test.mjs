import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdtemp,rm,readFile,readdir,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {runPersistentCognitiveFixtures} from '../packages/contracts/src/agent-cognitive-recovery-v1.mjs';
const childPath=fileURLToPath(new URL('./fixtures/cognitive-crash-child.mjs',import.meta.url));
const jobs=[{jobId:'first',priority:3,job:{operation:'COMPARE_CENTS',values:[10,20]}},{jobId:'second',priority:1,job:{operation:'COMPARE_CENTS',values:[20,20]}}];
const policy={timeoutMs:10000,maxJobsPerRun:2,resumeInterrupted:false};
async function temp(t){const d=await mkdtemp(join(tmpdir(),'cognitive-crash-'));t.after(()=>rm(d,{recursive:true,force:true}));return d;}
async function checkpoint(dir){
 const e=JSON.parse(await readFile(join(dir,'checkpoint.json'),'utf8'));
 assert.equal(createHash('sha256').update(JSON.stringify(e.payload)).digest('hex'),e.sha256);
 return e.payload;
}
async function pausedChild(t,dir,phase,target){
 const child=fork(childPath,[dir,phase,String(target)],{execArgv:[],stdio:['ignore','ignore','ignore','ipc']});
 let exited=false;
 const exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{exited=true;resolve({code,signal});});});
 // Attach a handler immediately so a spawn failure cannot become unhandled.
 exit.catch(()=>{});
 const kill=async()=>{
  if(!exited)child.kill('SIGKILL');
  return await exit;
 };
 t.after(async()=>{await kill().catch(()=>{});});
 const msg=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('child checkpoint boundary timed out')),25000);
  child.once('message',m=>{clearTimeout(timer);resolve(m);});
  exit.then(v=>{clearTimeout(timer);reject(new Error('child exited before boundary: '+JSON.stringify(v)));},e=>{clearTimeout(timer);reject(e);});
 });
 assert.equal(msg.type,'PAUSED',JSON.stringify(msg));assert.equal(msg.phase,phase);assert.equal(msg.count,target);assert.equal(msg.pid,child.pid);
 return {child,kill};
}
async function confirmKilled(c){
 const e=await c.kill();
 assert.equal(e.code,null);assert.equal(e.signal,'SIGKILL');
}
async function operatorUnlock(dir){
 // Lab operator knows the exact child has exited, never auto-steals a lock.
 await unlink(join(dir,'runtime.lock'));
}
test('crash lab kills real child after in-flight checkpoint and recovers only interrupted comparison', {timeout:40000},async t=>{
 const d=await temp(t),c=await pausedChild(t,d,'AFTER_RENAME',4);
 const before=await checkpoint(d);
 assert.deepEqual(before.rows.map(r=>r.status),['COMPLETED','IN_FLIGHT']);
 assert.equal(before.rows[1].attempts,1);
 await confirmKilled(c);
 await assert.rejects(runPersistentCognitiveFixtures(d,jobs,policy),{code:'EEXIST'});
 await operatorUnlock(d);
 const wait=await runPersistentCognitiveFixtures(d,jobs,policy);
 assert.equal(wait.workersStarted,0);assert.deepEqual(wait.rows,before.rows);
 const recovered=await runPersistentCognitiveFixtures(d,jobs,{...policy,resumeInterrupted:true});
 assert.equal(recovered.workersStarted,1);assert.equal(recovered.completeCount,2);
 assert.deepEqual(recovered.rows[0],before.rows[0]);assert.equal(recovered.rows[1].attempts,2);
 assert.equal(recovered.exactlyOnceGuaranteed,false);
});
test('crash lab preserves committed checkpoint when killed before atomic rename', {timeout:40000},async t=>{
 const d=await temp(t),c=await pausedChild(t,d,'BEFORE_RENAME',4),before=await checkpoint(d);
 assert.deepEqual(before.rows.map(r=>r.status),['COMPLETED','PENDING']);
 assert.ok((await readdir(d)).some(n=>n.startsWith('checkpoint-')&&n.endsWith('.tmp')));
 await confirmKilled(c);await operatorUnlock(d);
 const v=await runPersistentCognitiveFixtures(d,jobs,policy);
 assert.equal(v.workersStarted,1);assert.equal(v.completeCount,2);assert.deepEqual(v.rows[0],before.rows[0]);
 assert.equal(v.rows[1].attempts,1);
});
test('crash lab preserves completed results when killed after final rename before normal cleanup', {timeout:40000},async t=>{
 const d=await temp(t),c=await pausedChild(t,d,'AFTER_RENAME',5),before=await checkpoint(d);
 assert.deepEqual(before.rows.map(r=>r.status),['COMPLETED','COMPLETED']);
 await confirmKilled(c);await operatorUnlock(d);
 const v=await runPersistentCognitiveFixtures(d,jobs,{...policy,resumeInterrupted:true});
 assert.equal(v.workersStarted,0);assert.equal(v.completeCount,2);assert.equal(v.revision,before.revision);assert.deepEqual(v.rows,before.rows);
});
test('crash lab rejects competing process while real child holds exclusive lock', {timeout:40000},async t=>{
 const d=await temp(t),c=await pausedChild(t,d,'AFTER_RENAME',2);
 const lock=await readFile(join(d,'runtime.lock'),'utf8');
 assert.equal(JSON.parse(lock).pid,c.child.pid);
 await assert.rejects(runPersistentCognitiveFixtures(d,jobs,policy),{code:'EEXIST'});
 assert.equal(await readFile(join(d,'runtime.lock'),'utf8'),lock);
 await confirmKilled(c);await operatorUnlock(d);
 const v=await runPersistentCognitiveFixtures(d,jobs,{...policy,resumeInterrupted:true});
 assert.equal(v.completeCount,2);assert.equal(v.rows[0].attempts,2);
});
test('lease recovery verifies real child exit and preserves checkpoint across explicit recovery', {timeout:40000,skip:process.platform!=='linux'},async t=>{
 const {inspectCognitiveLease,recoverAbandonedCognitiveLease}=await import('../packages/contracts/src/agent-cognitive-lease-v1.mjs');
 const d=await temp(t),c=await pausedChild(t,d,'AFTER_RENAME',4),before=await checkpoint(d);
 const active=await inspectCognitiveLease(d);
 assert.equal(active.status,'ACTIVE');assert.equal(active.pid,c.child.pid);
 await assert.rejects(recoverAbandonedCognitiveLease(d,active.lockId),RangeError);
 await confirmKilled(c);
 const dead=await inspectCognitiveLease(d);assert.equal(dead.status,'OWNER_EXITED');assert.equal(dead.lockId,active.lockId);
 const receipt=await recoverAbandonedCognitiveLease(d,active.lockId);
 assert.equal(receipt.status,'ABANDONED_LEASE_REMOVED');assert.equal(receipt.ownershipTransferred,false);
 const record=JSON.parse(await readFile(join(d,'lease-recovery-'+receipt.eventId+'.json'),'utf8'));
 assert.equal(record.action,'RECOVERY_INTENT');assert.equal(record.priorLockId,active.lockId);
 await assert.rejects(recoverAbandonedCognitiveLease(d,active.lockId),RangeError);
 const v=await runPersistentCognitiveFixtures(d,jobs,{...policy,resumeInterrupted:true});
 assert.equal(v.workersStarted,1);assert.equal(v.completeCount,2);assert.deepEqual(v.rows[0],before.rows[0]);
});
