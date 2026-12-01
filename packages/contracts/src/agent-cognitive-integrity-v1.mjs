import {createHmac,createHash,timingSafeEqual,createSecretKey,randomBytes} from 'node:crypto';
// Authenticated fixture snapshots. The host must protect the key and pin the
// latest anchor independently of the untrusted snapshot store. No key storage,
// automatic legacy migration, or runtime dispatch is provided by this module.
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const equal=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const keyOK=k=>k?.type==='secret'&&k.symmetricKeySize===32;
const anchorKeys=['storeId','keyId','manifestHash','revision','tag'];
function anchor(a){
 check(exact(a,anchorKeys)&&id(a.storeId)&&id(a.keyId)&&hex(a.manifestHash)&&int(a.revision,0,64)&&hex(a.tag),'invalid trusted anchor');
 return {storeId:a.storeId,keyId:a.keyId,manifestHash:a.manifestHash,revision:a.revision,tag:a.tag};
}
function payload(p){
 check(exact(p,['schemaVersion','manifestHash','revision','rows'])&&p.schemaVersion===1&&hex(p.manifestHash)&&int(p.revision,0,64),'invalid snapshot');
 check(Array.isArray(p.rows)&&int(p.rows.length,1,8)&&Reflect.ownKeys(p.rows).length===p.rows.length+1,'invalid rows');
 const rows=[],ids=new Set();
 for(let i=0;i<p.rows.length;i++){
  const d=Object.getOwnPropertyDescriptor(p.rows,String(i));check(d?.enumerable&&Object.hasOwn(d,'value'),'invalid row slot');
  const r=d.value;
  check(exact(r,['jobId','status','attempts','result'])&&id(r.jobId)&&!ids.has(r.jobId)&&int(r.attempts,0,2)&&['PENDING','IN_FLIGHT','COMPLETED','STOPPED','CANCELLED'].includes(r.status),'invalid row');
  check(r.status==='PENDING'?r.attempts===0:r.attempts>=1,'invalid attempts');
  let result=null;
  if(r.status==='COMPLETED'){
   const v=r.result;check(exact(v,['count','distinctCount','allEqual'])&&int(v.count,2,64)&&int(v.distinctCount,1,v.count)&&v.allEqual===(v.distinctCount===1),'invalid result shape');
   result={count:v.count,distinctCount:v.distinctCount,allEqual:v.allEqual};
  }else check(r.result===null,'noncompleted result');
  ids.add(r.jobId);rows.push({jobId:r.jobId,status:r.status,attempts:r.attempts,result});
 }
 return {schemaVersion:1,manifestHash:p.manifestHash,revision:p.revision,rows};
}
function body(s){
 check(exact(s,['schemaVersion','storeId','keyId','previousTag','payload','tag'])&&s.schemaVersion===1&&id(s.storeId)&&id(s.keyId)&&hex(s.tag)&&(s.previousTag===null||hex(s.previousTag)),'invalid authenticated snapshot');
 return {schemaVersion:1,storeId:s.storeId,keyId:s.keyId,previousTag:s.previousTag,payload:payload(s.payload)};
}
function mac(b,key){
 check(keyOK(key),'256-bit secret KeyObject required');
 return createHmac('sha256',key).update('negresco-cognitive-checkpoint-v1\0').update(JSON.stringify(b)).digest('hex');
}
function pin(b,tag){return {storeId:b.storeId,keyId:b.keyId,manifestHash:b.payload.manifestHash,revision:b.payload.revision,tag};}
function authenticate(s,key){
 const b=body(s);check(equal(mac(b,key),s.tag),'snapshot authentication failed');
 return {body:b,anchor:pin(b,s.tag)};
}
export function createCognitiveIntegrityKey(){return createSecretKey(randomBytes(32));}
export function sealCognitiveGenesis(snapshot,storeId,keyId,key){
 const p=payload(snapshot);check(id(storeId)&&id(keyId)&&p.revision===0&&p.rows.every(r=>r.status==='PENDING'),'genesis must be initial pending state');
 const b={schemaVersion:1,storeId,keyId,previousTag:null,payload:p},tag=mac(b,key);
 return {envelope:{...b,tag},anchor:pin(b,tag)};
}
export function verifyCognitiveSnapshot(envelope,key,trustedAnchor){
 const a=anchor(trustedAnchor),v=authenticate(envelope,key);
 check(a.storeId===v.anchor.storeId&&a.keyId===v.anchor.keyId&&a.manifestHash===v.anchor.manifestHash&&a.revision===v.anchor.revision&&equal(a.tag,v.anchor.tag),'snapshot does not match trusted head');
 return {payload:v.body.payload,anchor:v.anchor,authenticationVerified:true,rollbackCheckAgainstSuppliedAnchor:true,
  trustedAnchorStorageVerified:false,keyCustodyVerified:false,financialRecommendationApproved:false,fixtureOnly:true};
}
function transition(before,after){
 check(before.manifestHash===after.manifestHash&&after.revision===before.revision+1&&before.rows.length===after.rows.length,'nonadjacent snapshot');
 let changes=0;
 for(let i=0;i<before.rows.length;i++){
  const a=before.rows[i],b=after.rows[i];check(a.jobId===b.jobId,'job identity changed');
  if(digest(a)===digest(b))continue;
  changes++;
  const valid=a.status==='PENDING'&&b.status==='IN_FLIGHT'&&b.attempts===1||
   a.status==='IN_FLIGHT'&&b.status==='IN_FLIGHT'&&b.attempts===a.attempts+1||
   a.status==='IN_FLIGHT'&&['COMPLETED','STOPPED','CANCELLED'].includes(b.status)&&b.attempts===a.attempts;
  check(valid,'illegal checkpoint transition');
 }
 check(changes===1,'exactly one checkpoint row must advance');
}
export function advanceCognitiveSnapshot(previous,envelopePayload,key,trustedAnchor){
 const old=verifyCognitiveSnapshot(previous,key,trustedAnchor),next=payload(envelopePayload);
 transition(old.payload,next);
 const b={schemaVersion:1,storeId:old.anchor.storeId,keyId:old.anchor.keyId,previousTag:old.anchor.tag,payload:next},tag=mac(b,key);
 return {envelope:{...b,tag},anchor:pin(b,tag)};
}
export function verifyCognitiveHistory(envelopes,key,trustedAnchor){
 const head=anchor(trustedAnchor);
 check(Array.isArray(envelopes)&&int(envelopes.length,1,65)&&Reflect.ownKeys(envelopes).length===envelopes.length+1,'invalid history');
 let previous=null;
 for(let i=0;i<envelopes.length;i++){
  const d=Object.getOwnPropertyDescriptor(envelopes,String(i));check(d?.enumerable&&Object.hasOwn(d,'value'),'invalid history slot');
  const v=authenticate(d.value,key),b=v.body;
  check(b.storeId===head.storeId&&b.keyId===head.keyId&&b.payload.manifestHash===head.manifestHash,'history scope changed');
  if(!previous)check(b.previousTag===null&&b.payload.revision===0&&b.payload.rows.every(r=>r.status==='PENDING'),'history genesis missing');
  else{check(equal(b.previousTag,previous.anchor.tag),'history chain broken');transition(previous.body.payload,b.payload);}
  previous=v;
 }
 const verified=verifyCognitiveSnapshot(envelopes.at(-1),key,head);
 return {...verified,historyLength:envelopes.length,chainVerified:true,historyCompletenessRelativeToAnchor:true,externalFinancialTruthVerified:false};
}
