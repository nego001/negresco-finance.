import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createCognitiveIntegrityKey} from '../packages/contracts/src/agent-cognitive-integrity-v1.mjs';
import {runAuthenticatedCognitiveFixtures,runPersistentCognitiveFixtures} from '../packages/contracts/src/agent-cognitive-recovery-v1.mjs';
const jobs=[{jobId:'a',priority:2,job:{operation:'COMPARE_CENTS',values:[10,20]}},{jobId:'b',priority:1,job:{operation:'COMPARE_CENTS',values:[20,20]}}];
const policy={timeoutMs:10000,maxJobsPerRun:1,resumeInterrupted:false};
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'cognitive-auth-store-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=join(root,'data'),anchorDirectory=join(root,'trusted'),key=createCognitiveIntegrityKey();
 const config={anchorDirectory,storeId:'runtime1',keyId:'key1',key,initialize:true};
 return {dir,anchorDirectory,config,run:(patch={})=>runAuthenticatedCognitiveFixtures(dir,jobs,policy,{...config,...patch})};
}
test('authenticated store persists actual worker intent and result and resumes without recomputing',async t=>{
 const x=await fixture(t),a=await x.run();
 assert.equal(a.completeCount,1);assert.equal(a.trustedHead.revision,2);assert.equal(a.checkpointAuthenticityVerified,true);
 const b=await x.run({initialize:false});assert.equal(b.completeCount,2);assert.equal(b.workersStarted,1);assert.equal(b.trustedHead.revision,4);
 const c=await x.run({initialize:false});assert.equal(c.workersStarted,0);assert.deepEqual(c.trustedHead,b.trustedHead);
 assert.equal((await readdir(x.dir)).filter(n=>n.startsWith('snapshot-')).length,5);
 assert.equal(c.trustedAnchorStorageVerified,false);assert.equal(c.keyCustodyVerified,false);
});
test('authenticated store rejects wrong key, missing current snapshot, and initialization over existing head',async t=>{
 const x=await fixture(t),a=await x.run();
 await assert.rejects(x.run({initialize:false,key:createCognitiveIntegrityKey()}),RangeError);
 await assert.rejects(x.run(),RangeError);
 await unlink(join(x.dir,'snapshot-'+a.trustedHead.tag+'.json'));
 await assert.rejects(x.run({initialize:false}),RangeError);
});
test('authenticated store rejects replacement of current revision by valid old snapshot',async t=>{
 const x=await fixture(t),a=await x.run();
 const b=await x.run({initialize:false});
 const old=await readFile(join(x.dir,'snapshot-'+a.trustedHead.tag+'.json'));
 await writeFile(join(x.dir,'snapshot-'+b.trustedHead.tag+'.json'),old);
 await assert.rejects(x.run({initialize:false}),RangeError);
});
test('authenticated store refuses unsigned downgrade and missing anchor without creating new genesis',async t=>{
 const x=await fixture(t);await x.run();
 await assert.rejects(runPersistentCognitiveFixtures(x.dir,jobs,policy),RangeError);
 await unlink(join(x.anchorDirectory,'head.json'));
 await assert.rejects(x.run({initialize:false}),RangeError);await assert.rejects(x.run(),RangeError);
});
test('authenticated store refuses legacy checkpoint without explicit migration',async t=>{
 const x=await fixture(t);await runPersistentCognitiveFixtures(x.dir,jobs,policy);
 await assert.rejects(x.run(),RangeError);
});
test('authenticated store ignores unreferenced candidate left before trusted head commit',async t=>{
 const x=await fixture(t),a=await x.run();
 await writeFile(join(x.dir,'snapshot-'+'0'.repeat(64)+'.json'),'uncommitted candidate');
 const b=await x.run({initialize:false});
 assert.equal(b.completeCount,2);assert.deepEqual(b.rows[0],a.rows[0]);assert.equal(b.workersStarted,1);
});
test('authenticated store separates anchor location and does not serialize secret key',async t=>{
 const x=await fixture(t);
 await assert.rejects(x.run({anchorDirectory:x.dir}),RangeError);
 await assert.rejects(x.run({anchorDirectory:join(x.dir,'inside')}),RangeError);
 const a=await x.run(),raw=await readFile(join(x.anchorDirectory,'head.json'),'utf8');
 assert.deepEqual(JSON.parse(raw),a.trustedHead);assert.equal(raw.includes(x.config.key.export().toString('hex')),false);
 assert.equal(Object.hasOwn(a,'key'),false);
});
