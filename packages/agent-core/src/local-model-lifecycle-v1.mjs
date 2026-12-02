import {observeLocalModelResources} from './local-model-resources-v1.mjs';
const MiB=1048576;
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const tag=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(s)&&!/(cloud|remote)/i.test(s);
export function chooseModelRetention(taskKind,budgetBytes,estimatedMemoryBytes){
 check(['CONVERSATION','STRUCTURED_ANALYSIS','MULTI_AGENT_REVIEW'].includes(taskKind)&&int(budgetBytes,0,Number.MAX_SAFE_INTEGER)&&int(estimatedMemoryBytes,1,budgetBytes),'invalid retention inputs');
 const headroomBytes=budgetBytes-estimatedMemoryBytes;
 const keepAliveSeconds=headroomBytes<512*MiB?0:headroomBytes<1024*MiB?30:taskKind==='MULTI_AGENT_REVIEW'?60:120;
 return {keepAliveSeconds,headroomBytes,retentionRequestedOnly:true,releaseVerified:false};
}
export function readProviderRuntime(reply,keepAliveSeconds){
 check([0,30,60,120].includes(keepAliveSeconds),'invalid retention duration');
 const duration=k=>int(reply?.[k],0,Number.MAX_SAFE_INTEGER)?reply[k]/1000000:null;
 const generated=int(reply?.eval_count,0,1000000)?reply.eval_count:null,evalMs=duration('eval_duration');
 return {keepAliveSeconds,providerTotalMs:duration('total_duration'),providerLoadMs:duration('load_duration'),providerGenerationMs:evalMs,
 generatedTokensPerSecond:generated!==null&&evalMs>0?generated/(evalMs/1000):null,providerMetricsVerified:false,releaseVerified:false};
}
export async function inspectResidentModels(port,signal){
 check(int(port,1024,65535),'invalid loopback port');
 check(signal===undefined||signal instanceof AbortSignal,'invalid signal');
 const deadline=AbortSignal.timeout(4000),combined=signal?AbortSignal.any([signal,deadline]):deadline;
 const result=(status,models=[])=>({status,models,providerReportedOnly:true,releaseVerified:false,capacityGuaranteed:false});
 if(combined.aborted)return result('CANCELLED');
 try{
  const r=await fetch('http://127.0.0.1:'+port+'/api/ps',{redirect:'error',signal:combined});
  if(!r.ok){await r.body?.cancel();return result('RESIDENCY_HTTP_ERROR');}
  const reader=r.body?.getReader();check(reader,'missing body');const chunks=[];let bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;check(bytes<=262144,'oversized residency');chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  check(Array.isArray(v.models)&&v.models.length<=128,'invalid residency');
  const models=[],seen=new Set();
  for(const m of v.models){
   if(!m||!tag(m.name)||m.model!==m.name||seen.has(m.name)||!int(m.size,0,Number.MAX_SAFE_INTEGER)||!int(m.size_vram,0,m.size)||typeof m.digest!=='string'||!/^[a-f0-9]{64}$/.test(m.digest)||m.remote_host||m.remote_model)continue;
   seen.add(m.name);
   const expiresAt=typeof m.expires_at==='string'&&m.expires_at.length<=80&&Number.isFinite(Date.parse(m.expires_at))?new Date(m.expires_at).toISOString():null;
   models.push({model:m.name,reportedBytes:m.size,reportedVramBytes:m.size_vram,reportedDigest:m.digest,expiresAt});
  }
  if(combined.aborted)return result(signal?.aborted?'CANCELLED':'RESIDENCY_TIMEOUT');
  return result('RESIDENCY_REPORTED',models);
 }catch{return result(signal?.aborted?'CANCELLED':deadline.aborted?'RESIDENCY_TIMEOUT':'RESIDENCY_UNAVAILABLE_OR_INVALID');}
}
export async function readRuntimeDiagnostics(port,signal){
 const [resources,residency]=await Promise.all([observeLocalModelResources(),inspectResidentModels(port,signal)]);
 return {resources,residency,fixtureOnly:true,processMemoryMeasured:false,releaseVerified:false,capacityGuaranteed:false};
}
