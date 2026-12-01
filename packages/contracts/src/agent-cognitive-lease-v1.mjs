import {open,readFile,readlink,lstat,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
// Cooperative locking in a trusted private local directory. No network FS,
// cross-namespace recovery, or adversarial writer guarantee. A crash during
// the short transition guard requires offline manual recovery.
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const pidValid=x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647;
const exact=(o,keys)=>o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
async function identity(pid){
 const s=await readFile('/proc/'+pid+'/stat','utf8'),i=s.lastIndexOf(')');
 const fields=s.slice(i+2).trim().split(/\s+/);
 check(i>0&&s.startsWith(String(pid)+' (')&&/^[0-9]+$/.test(fields[19]??''),'invalid proc stat');
 return fields[19];
}
async function context(){
 if(process.platform!=='linux')return null;
 try{
  const bootId=(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim();
  const namespace=await readlink('/proc/self/ns/pid');
  const startTicks=await identity(process.pid);
  check(uuid(bootId)&&/^pid:\[[0-9]+\]$/.test(namespace),'invalid proc context');
  return {bootId,namespace,startTicks};
 }catch{return null;}
}
async function readLock(dir){
 const path=join(dir,'runtime.lock');
 try{
  const st=await lstat(path);if(!st.isFile()||st.size>4096)return {status:'UNVERIFIABLE'};
  let row;try{row=JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return {status:'ABSENT'};return {status:'UNVERIFIABLE'};}
  if(!exact(row,['schemaVersion','pid','lockId','identity'])||row.schemaVersion!==1||!pidValid(row.pid)||!uuid(row.lockId))return {status:'UNVERIFIABLE'};
  return {status:'PRESENT',row};
 }catch(e){if(e.code==='ENOENT')return {status:'ABSENT'};throw e;}
}
async function classify(dir){
 const r=await readLock(dir);if(r.status!=='PRESENT')return r;
 const row=r.row,c=await context(),x=row.identity;
 const result=(status)=>({status,lockId:row.lockId,pid:row.pid});
 if(!c||!exact(x,['bootId','namespace','startTicks'])||!uuid(x.bootId)||!/^pid:\[[0-9]+\]$/.test(x.namespace)||typeof x.startTicks!=='string'||!/^\d+$/.test(x.startTicks))return result('UNVERIFIABLE');
 if(c.bootId!==x.bootId||c.namespace!==x.namespace)return result('FOREIGN_CONTEXT');
 try{
  const ticks=await identity(row.pid);
  return result(ticks===x.startTicks?'ACTIVE':'PID_REUSED');
 }catch(e){return result(e.code==='ENOENT'||e.code==='ESRCH'?'OWNER_EXITED':'UNVERIFIABLE');}
}
export async function inspectCognitiveLease(dir){
 const v=await classify(dir);
 return {...v,recoverable:['OWNER_EXITED','PID_REUSED'].includes(v.status),observationOnly:true,identityAuthenticated:false};
}
async function withGuard(dir,fn){
 const path=join(dir,'runtime.transition.lock'),g=await open(path,'wx',0o600);
 try{return await fn();}finally{await g.close();await unlink(path);}
}
export async function acquireCognitiveLease(dir){
 return withGuard(dir,async()=>{
  const row={schemaVersion:1,pid:process.pid,lockId:randomUUID(),identity:await context()};
  const f=await open(join(dir,'runtime.lock'),'wx',0o600);
  try{await f.writeFile(JSON.stringify(row));await f.sync();}finally{await f.close();}
  return {lockId:row.lockId};
 });
}
export async function releaseCognitiveLease(dir,lockId){
 return withGuard(dir,async()=>{
  const r=await readLock(dir);
  check(r.status==='PRESENT'&&r.row.lockId===lockId&&r.row.pid===process.pid,'lease ownership changed');
  await unlink(join(dir,'runtime.lock'));
 });
}
// Explicit compare-and-recover; all cooperative acquisition/release paths
// share the transition guard, so a stale observation cannot delete a new lock.
export async function recoverAbandonedCognitiveLease(dir,expectedLockId){
 check(uuid(expectedLockId),'expected lease identity required');
 return withGuard(dir,async()=>{
  const v=await classify(dir);
  check(v.lockId===expectedLockId&&['OWNER_EXITED','PID_REUSED'].includes(v.status),'lease recovery refused');
  const eventId=randomUUID(),auditPath=join(dir,'lease-recovery-'+eventId+'.json');
  const intent={schemaVersion:1,eventId,action:'RECOVERY_INTENT',priorLockId:v.lockId,priorPid:v.pid,reason:v.status,operatorPid:process.pid};
  const f=await open(auditPath,'wx',0o600);
  try{await f.writeFile(JSON.stringify(intent));await f.sync();}finally{await f.close();}
  await unlink(join(dir,'runtime.lock'));
  return {status:'ABANDONED_LEASE_REMOVED',eventId,priorLockId:v.lockId,reason:v.status,ownershipTransferred:false,
   auditIntentPersisted:true,identityAuthenticated:false,fixtureOnly:true};
 });
}
