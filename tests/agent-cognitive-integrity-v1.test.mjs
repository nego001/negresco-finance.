import test from 'node:test';
import assert from 'node:assert/strict';
import {createSecretKey,createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runPersistentCognitiveFixtures} from '../packages/contracts/src/agent-cognitive-recovery-v1.mjs';
import {createCognitiveIntegrityKey,sealCognitiveGenesis,advanceCognitiveSnapshot,verifyCognitiveSnapshot,verifyCognitiveHistory} from '../packages/contracts/src/agent-cognitive-integrity-v1.mjs';
function fixture(){
 const key=createCognitiveIntegrityKey(),p={schemaVersion:1,manifestHash:'a'.repeat(64),revision:0,rows:[{jobId:'a',status:'PENDING',attempts:0,result:null}]};
 const g=sealCognitiveGenesis(p,'store1','key1',key),q=structuredClone(p);q.revision=1;q.rows[0].status='IN_FLIGHT';q.rows[0].attempts=1;
 const n=advanceCognitiveSnapshot(g.envelope,q,key,g.anchor),r=structuredClone(q);r.revision=2;r.rows[0].status='COMPLETED';r.rows[0].result={count:2,distinctCount:2,allEqual:false};
 const f=advanceCognitiveSnapshot(n.envelope,r,key,n.anchor);return {key,p,q,r,g,n,f};
}
test('integrity authenticates a complete adjacent snapshot chain against pinned head',()=>{
 const x=fixture(),v=verifyCognitiveHistory([x.g.envelope,x.n.envelope,x.f.envelope],x.key,x.f.anchor);
 assert.equal(v.historyLength,3);assert.equal(v.chainVerified,true);assert.deepEqual(v.payload,x.r);assert.equal(v.authenticationVerified,true);
 assert.equal(v.trustedAnchorStorageVerified,false);assert.equal(v.financialRecommendationApproved,false);
});
test('integrity rejects modified result and incorrect key',()=>{
 const x=fixture(),s=structuredClone(x.f.envelope);s.payload.rows[0].result={count:2,distinctCount:1,allEqual:true};
 assert.throws(()=>verifyCognitiveSnapshot(s,x.key,x.f.anchor),RangeError);
 assert.throws(()=>verifyCognitiveSnapshot(x.f.envelope,createCognitiveIntegrityKey(),x.f.anchor),RangeError);
 assert.throws(()=>sealCognitiveGenesis(x.p,'store1','key1',createSecretKey(Buffer.alloc(16))),RangeError);
});
test('integrity rejects rollback even when old snapshot has valid MAC',()=>{
 const x=fixture();assert.equal(verifyCognitiveSnapshot(x.n.envelope,x.key,x.n.anchor).authenticationVerified,true);
 assert.throws(()=>verifyCognitiveSnapshot(x.n.envelope,x.key,x.f.anchor),RangeError);
 assert.throws(()=>verifyCognitiveHistory([x.g.envelope,x.n.envelope],x.key,x.f.anchor),RangeError);
});
test('integrity rejects missing reordered and cross-store chain entries',()=>{
 const x=fixture();
 for(const a of [[x.g.envelope,x.f.envelope],[x.n.envelope,x.g.envelope,x.f.envelope],[x.f.envelope]]){
  assert.throws(()=>verifyCognitiveHistory(a,x.key,x.f.anchor),RangeError);
 }
 const y=sealCognitiveGenesis(x.p,'other','key1',x.key);
 assert.throws(()=>verifyCognitiveHistory([y.envelope,x.n.envelope,x.f.envelope],x.key,x.f.anchor),RangeError);
});
test('integrity rejects nonadjacent revisions and terminal row rewrites',()=>{
 const x=fixture(),p=structuredClone(x.r);p.revision=3;p.rows[0].status='IN_FLIGHT';p.rows[0].result=null;p.rows[0].attempts=2;
 assert.throws(()=>advanceCognitiveSnapshot(x.f.envelope,p,x.key,x.f.anchor),RangeError);
 assert.throws(()=>advanceCognitiveSnapshot(x.g.envelope,x.r,x.key,x.g.anchor),RangeError);
 assert.throws(()=>sealCognitiveGenesis(x.r,'store1','key1',x.key),RangeError);
});
test('integrity rejects a valid competing fork against pinned head',()=>{
 const x=fixture(),p=structuredClone(x.q);p.revision=2;p.rows[0].status='STOPPED';
 const fork=advanceCognitiveSnapshot(x.n.envelope,p,x.key,x.n.anchor);
 assert.throws(()=>verifyCognitiveSnapshot(fork.envelope,x.key,x.f.anchor),RangeError);
 assert.throws(()=>verifyCognitiveHistory([x.g.envelope,x.n.envelope,fork.envelope],x.key,x.f.anchor),RangeError);
});
test('integrity authenticates captured real runtime checkpoint through explicit adjacent laboratory chain',async t=>{
 const d=await mkdtemp(join(tmpdir(),'cognitive-integrity-'));t.after(()=>rm(d,{recursive:true,force:true}));
 const jobs=[{jobId:'a',priority:1,job:{operation:'COMPARE_CENTS',values:[10,20]}}],policy={timeoutMs:10000,maxJobsPerRun:1,resumeInterrupted:false};
 const c=new AbortController();c.abort();await runPersistentCognitiveFixtures(d,jobs,policy,c.signal);
 const initial=JSON.parse(await readFile(join(d,'checkpoint.json'),'utf8')).payload,key=createCognitiveIntegrityKey();
 const g=sealCognitiveGenesis(initial,'runtime1','key1',key);
 await runPersistentCognitiveFixtures(d,jobs,policy);
 const final=JSON.parse(await readFile(join(d,'checkpoint.json'),'utf8')).payload;
 // Explicit fixture reconstruction of the intermediate intent, not observed historical proof.
 const intent=structuredClone(initial);intent.revision=1;intent.rows[0].status='IN_FLIGHT';intent.rows[0].attempts=1;
 const n=advanceCognitiveSnapshot(g.envelope,intent,key,g.anchor),f=advanceCognitiveSnapshot(n.envelope,final,key,n.anchor);
 assert.deepEqual(verifyCognitiveHistory([g.envelope,n.envelope,f.envelope],key,f.anchor).payload,final);
});
test('integrity outputs detached snapshots and never serializes the secret key',()=>{
 const x=fixture(),v=verifyCognitiveSnapshot(x.f.envelope,x.key,x.f.anchor);
 v.payload.rows[0].result.count=99;assert.equal(x.f.envelope.payload.rows[0].result.count,2);
 assert.equal(Object.hasOwn(x.f.envelope,'key'),false);assert.equal(v.keyCustodyVerified,false);
 assert.equal(x.key.export().length,32);
});
