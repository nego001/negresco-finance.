import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {acquireCognitiveLease,releaseCognitiveLease,inspectCognitiveLease,recoverAbandonedCognitiveLease} from '../packages/contracts/src/agent-cognitive-lease-v1.mjs';
async function temp(t){const d=await mkdtemp(join(tmpdir(),'cognitive-lease-'));t.after(()=>rm(d,{recursive:true,force:true}));return d;}
test('lease identifies current owner and refuses recovery of live process',async t=>{
 const d=await temp(t),l=await acquireCognitiveLease(d),v=await inspectCognitiveLease(d);
 assert.equal(v.lockId,l.lockId);assert.equal(v.pid,process.pid);assert.equal(v.recoverable,false);
 if(process.platform==='linux')assert.equal(v.status,'ACTIVE');
 await assert.rejects(recoverAbandonedCognitiveLease(d,l.lockId),RangeError);
 await assert.rejects(acquireCognitiveLease(d),{code:'EEXIST'});
 await releaseCognitiveLease(d,l.lockId);assert.equal((await inspectCognitiveLease(d)).status,'ABSENT');
});
test('lease compares lock identity before release or recovery',async t=>{
 const d=await temp(t),l=await acquireCognitiveLease(d);
 await assert.rejects(releaseCognitiveLease(d,randomUUID()),RangeError);
 await assert.rejects(recoverAbandonedCognitiveLease(d,randomUUID()),RangeError);
 assert.equal((await inspectCognitiveLease(d)).lockId,l.lockId);
 await releaseCognitiveLease(d,l.lockId);
});
test('lease refuses unverified legacy locks and foreign identity contexts',async t=>{
 const d=await temp(t),path=join(d,'runtime.lock');
 await writeFile(path,JSON.stringify({pid:process.pid,lockId:randomUUID()}));
 assert.equal((await inspectCognitiveLease(d)).status,'UNVERIFIABLE');
 await rm(path);const l=await acquireCognitiveLease(d);
 const row=JSON.parse(await readFile(path,'utf8'));
 if(row.identity){
  row.identity.bootId=randomUUID();await writeFile(path,JSON.stringify(row));
  assert.equal((await inspectCognitiveLease(d)).status,'FOREIGN_CONTEXT');
 }
 await assert.rejects(recoverAbandonedCognitiveLease(d,l.lockId),RangeError);
});
test('lease transition guard fails closed without removing another transition lock',async t=>{
 const d=await temp(t),p=join(d,'runtime.transition.lock');
 await writeFile(p,'held');
 await assert.rejects(acquireCognitiveLease(d),{code:'EEXIST'});
 await assert.rejects(recoverAbandonedCognitiveLease(d,randomUUID()),{code:'EEXIST'});
 assert.equal(await readFile(p,'utf8'),'held');
});
test('lease rejects simultaneous acquisitions and preserves winning ownership',async t=>{
 const d=await temp(t),v=await Promise.allSettled([acquireCognitiveLease(d),acquireCognitiveLease(d)]);
 assert.equal(v.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(v.find(x=>x.status==='rejected').reason.code,'EEXIST');
 const l=v.find(x=>x.status==='fulfilled').value;
 assert.equal((await inspectCognitiveLease(d)).lockId,l.lockId);
 await releaseCognitiveLease(d,l.lockId);
});
test('lease detects reused PID identity in synthetic metadata without claiming authentication', {skip:process.platform!=='linux'},async t=>{
 const d=await temp(t),l=await acquireCognitiveLease(d),p=join(d,'runtime.lock');
 const row=JSON.parse(await readFile(p,'utf8'));
 row.identity.startTicks=String(BigInt(row.identity.startTicks)+1n);await writeFile(p,JSON.stringify(row));
 const v=await inspectCognitiveLease(d);
 assert.equal(v.status,'PID_REUSED');assert.equal(v.recoverable,true);assert.equal(v.identityAuthenticated,false);
 // This test only classifies altered fixture metadata; it never steals a live lease.
 await releaseCognitiveLease(d,l.lockId);
});
