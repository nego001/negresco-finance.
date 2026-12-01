import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createCognitiveIntegrityKey,sealCognitiveGenesis,advanceCognitiveSnapshot,inspectCognitiveKeyRing,rotateCognitiveSnapshot,verifyRotatingCognitiveHistory,advanceRotatingCognitiveSnapshot} from '../packages/contracts/src/agent-cognitive-integrity-v1.mjs';
import {rotateAuthenticatedCognitiveStore} from '../packages/contracts/src/agent-cognitive-authenticated-store-v1.mjs';
import {runAuthenticatedCognitiveFixtures} from '../packages/contracts/src/agent-cognitive-recovery-v1.mjs';
function fixture(){
 const k1=createCognitiveIntegrityKey(),k2=createCognitiveIntegrityKey(),k3=createCognitiveIntegrityKey();
 const entries=[{keyId:'k1',status:'RETIRED',key:k1},{keyId:'k2',status:'ACTIVE',key:k2}];
 const p={schemaVersion:1,manifestHash:'a'.repeat(64),revision:0,rows:[{jobId:'a',status:'PENDING',attempts:0,result:null}]};
 const g=sealCognitiveGenesis(p,'runtime','k1',k1);
 const q=structuredClone(p);q.revision=1;q.rows[0].status='IN_FLIGHT';q.rows[0].attempts=1;
 const n=advanceCognitiveSnapshot(g.envelope,q,k1,g.anchor),history=[g.envelope,n.envelope];
 const r=rotateCognitiveSnapshot(history,entries,n.anchor);
 return {k1,k2,k3,entries,g,n,r,history:[...history,r.envelope]};
}
test('key lifecycle rotates without changing results and continues authenticated revisions',()=>{
 const x=fixture(),v=verifyRotatingCognitiveHistory(x.history,x.entries,x.r.anchor);
 assert.deepEqual(v.keyEpochs,['k1','k2']);assert.deepEqual(v.payload.rows,x.n.envelope.payload.rows);
 const p=structuredClone(v.payload);p.revision++;p.rows[0].status='COMPLETED';p.rows[0].result={count:2,distinctCount:2,allEqual:false};
 const a=advanceRotatingCognitiveSnapshot(x.history,p,x.entries,x.r.anchor);
 assert.equal(a.anchor.keyId,'k2');assert.equal(verifyRotatingCognitiveHistory([...x.history,a.envelope],x.entries,a.anchor).rotationCount,1);
});
test('key lifecycle rejects revoked or missing historical keys and wrong active policy',()=>{
 const x=fixture();
 for(const entries of [[{keyId:'k1',status:'REVOKED',key:null},x.entries[1]],[x.entries[1]],[{...x.entries[0],status:'ACTIVE'},{...x.entries[1],status:'RETIRED'}]]){
  assert.throws(()=>verifyRotatingCognitiveHistory(x.history,entries,x.r.anchor),RangeError);
 }
});
test('key lifecycle refuses duplicate material, duplicate ids and multiple active keys',()=>{
 const x=fixture();
 for(const entries of [[{...x.entries[0],key:x.k2},x.entries[1]],[x.entries[0],{...x.entries[1],keyId:'k1'}],[{...x.entries[0],status:'ACTIVE'},x.entries[1]]])assert.throws(()=>inspectCognitiveKeyRing(entries),RangeError);
});
test('key lifecycle refuses reactivation of a prior epoch and rollback to old head',()=>{
 const x=fixture(),old=[{...x.entries[0],status:'ACTIVE'},{...x.entries[1],status:'RETIRED'}];
 assert.throws(()=>rotateCognitiveSnapshot(x.history,old,x.r.anchor),RangeError);
 assert.throws(()=>verifyRotatingCognitiveHistory(x.history.slice(0,2),x.entries,x.n.anchor),RangeError);
 assert.throws(()=>verifyRotatingCognitiveHistory(x.history.slice(0,2),x.entries,x.r.anchor),RangeError);
});
test('key lifecycle supports second distinct rotation and rejects altered transition',()=>{
 const x=fixture(),entries=[{...x.entries[0]},{...x.entries[1],status:'RETIRED'},{keyId:'k3',status:'ACTIVE',key:x.k3}];
 const r=rotateCognitiveSnapshot(x.history,entries,x.r.anchor);
 assert.deepEqual(verifyRotatingCognitiveHistory([...x.history,r.envelope],entries,r.anchor).keyEpochs,['k1','k2','k3']);
 const altered=structuredClone(r.envelope);altered.payload.rows[0].attempts=2;
 assert.throws(()=>verifyRotatingCognitiveHistory([...x.history,altered],entries,r.anchor),RangeError);
});
const jobs=[{jobId:'a',priority:2,job:{operation:'COMPARE_CENTS',values:[10,20]}},{jobId:'b',priority:1,job:{operation:'COMPARE_CENTS',values:[20,20]}}];
const policy={timeoutMs:10000,maxJobsPerRun:1,resumeInterrupted:false};
async function disk(t){
 const root=await mkdtemp(join(tmpdir(),'cognitive-key-lifecycle-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=join(root,'data'),anchorDirectory=join(root,'trusted'),k1=createCognitiveIntegrityKey(),k2=createCognitiveIntegrityKey();
 const single={anchorDirectory,storeId:'runtime',keyId:'k1',key:k1,initialize:true};
 const config={anchorDirectory,storeId:'runtime',keyId:'k2',keyRing:[{keyId:'k1',status:'RETIRED',key:k1},{keyId:'k2',status:'ACTIVE',key:k2}],initialize:false,rotate:true};
 return {dir,anchorDirectory,single,config};
}
test('key lifecycle rotates actual disk store and resumes workers with new active key',async t=>{
 const x=await disk(t),a=await runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,x.single);
 const r=await rotateAuthenticatedCognitiveStore(x.dir,x.config);
 assert.equal(r.head.revision,a.trustedHead.revision+1);assert.equal(r.head.keyId,'k2');
 const b=await runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,{...x.config,rotate:false});
 assert.equal(b.completeCount,2);assert.equal(b.workersStarted,1);assert.deepEqual(b.rows[0],a.rows[0]);
 await assert.rejects(runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,{...x.single,initialize:false}),RangeError);
 await assert.rejects(rotateAuthenticatedCognitiveStore(x.dir,x.config),RangeError);
});
test('key lifecycle rejects uncommitted rotation as active head and requires explicit rotation',async t=>{
 const x=await disk(t),a=await runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,x.single);
 await assert.rejects(runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,{...x.config,rotate:false}),RangeError);
 assert.deepEqual(JSON.parse(await readFile(join(x.anchorDirectory,'head.json'),'utf8')),a.trustedHead);
 const r=await rotateAuthenticatedCognitiveStore(x.dir,x.config);
 // Restore old anchor only as controlled fixture: current trusted policy rejects it.
 await writeFile(join(x.anchorDirectory,'head.json'),JSON.stringify(a.trustedHead));
 await assert.rejects(runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,{...x.config,rotate:false}),RangeError);
 await writeFile(join(x.anchorDirectory,'head.json'),JSON.stringify(r.head));
 const b=await runAuthenticatedCognitiveFixtures(x.dir,jobs,policy,{...x.config,rotate:false});assert.equal(b.completeCount,2);
});
