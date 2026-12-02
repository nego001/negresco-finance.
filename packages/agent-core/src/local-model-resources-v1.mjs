import {freemem,totalmem,availableParallelism,platform} from 'node:os';
import {readFile} from 'node:fs/promises';
const GiB=1073741824;
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const tag=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(s)&&!/(cloud|remote)/i.test(s);
const kinds=['CONVERSATION','STRUCTURED_ANALYSIS','MULTI_AGENT_REVIEW'];
const flags={fixtureOnly:true,capacityGuaranteed:false,qualityVerified:false,modelIdentityVerified:false,offlineOperationVerified:false,productionModelSelected:false,automaticRoutingEnabled:false,financialRecommendationApproved:false};
function resourceOK(r){return exact(r,['totalBytes','availableBytes','logicalCpuCount','source','cgroupLimitKnown'])&&int(r.totalBytes,1,Number.MAX_SAFE_INTEGER)&&int(r.availableBytes,0,r.totalBytes)&&int(r.logicalCpuCount,1,4096)&&['HOST_OS','LINUX_CGROUP_V2','LINUX_LIMIT_UNKNOWN'].includes(r.source)&&typeof r.cgroupLimitKnown==='boolean';}
export async function observeLocalModelResources(){
 let totalBytes=totalmem(),availableBytes=Math.min(freemem(),totalBytes),source='HOST_OS',cgroupLimitKnown=false;
 if(platform()==='linux'){
  // MemAvailable accounts for reclaimable page cache; fall back to freemem.
  try{const meminfo=await readFile('/proc/meminfo','utf8'),m=/^MemAvailable:\s+(\d+)\s+kB$/m.exec(meminfo);if(m&&int(Number(m[1])*1024,0,Number.MAX_SAFE_INTEGER))availableBytes=Math.min(totalBytes,Number(m[1])*1024);}catch{}
  // Only Linux cgroup v2 root files visible to this process are read. These
  // may not represent all ancestor constraints or the Ollama process.
  source='LINUX_LIMIT_UNKNOWN';
  try{
   const [lim,used]=await Promise.all([readFile('/sys/fs/cgroup/memory.max','utf8'),readFile('/sys/fs/cgroup/memory.current','utf8')]);
   const limit=lim.trim(),current=Number(used.trim());
   if(/^\d+$/.test(limit)&&int(Number(limit),1,Number.MAX_SAFE_INTEGER)&&int(current,0,Number.MAX_SAFE_INTEGER)){
    totalBytes=Math.min(totalBytes,Number(limit));availableBytes=Math.min(availableBytes,totalBytes,Math.max(0,Number(limit)-current));source='LINUX_CGROUP_V2';cgroupLimitKnown=true;
   }
  }catch{}
 }
 return {totalBytes,availableBytes,logicalCpuCount:availableParallelism(),source,cgroupLimitKnown};
}
export async function inspectLocalModelInventory(port,signal){
 check(int(port,1024,65535),'invalid loopback port');check(signal===undefined||signal instanceof AbortSignal,'invalid signal');
 const deadline=AbortSignal.timeout(4000),combined=signal?AbortSignal.any([signal,deadline]):deadline;
 const result=(status,models=[])=>({status,models,...flags});
 if(combined.aborted)return result('CANCELLED');
 try{
  const r=await fetch('http://127.0.0.1:'+port+'/api/tags',{redirect:'error',signal:combined});
  if(!r.ok){await r.body?.cancel();return result('INVENTORY_HTTP_ERROR');}
  const reader=r.body?.getReader();check(reader,'missing body');let bytes=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;check(bytes<=262144,'inventory too large');chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  check(Array.isArray(v.models)&&v.models.length<=128,'invalid inventory');
  const seen=new Set(),models=[];
  for(const m of v.models){
   // Unknown or remote-looking tags are excluded, not fetched.
   if(!m||!tag(m.name)||m.model!==m.name||!int(m.size,1,64*GiB)||typeof m.digest!=='string'||!/^[a-f0-9]{64}$/.test(m.digest)||seen.has(m.name)||m.details?.format!=='gguf')continue;
   if(m.remote_host||m.remote_model||m.details?.remote_host||m.details?.remote_model)continue;
   seen.add(m.name);models.push({model:m.name,sizeBytes:m.size,digest:m.digest});
  }
  if(combined.aborted)return result(signal?.aborted?'CANCELLED':'INVENTORY_TIMEOUT');
  return result('INVENTORY_REPORTED',models);
 }catch{return result(signal?.aborted?'CANCELLED':deadline.aborted?'INVENTORY_TIMEOUT':'INVENTORY_UNAVAILABLE_OR_INVALID');}
}
export function planLocalModelResources(request,resources,inventory){
 check(exact(request,['taskKind','question','reserveMiB','maxModelMiB','fixtureOnly'])&&request.fixtureOnly===true&&kinds.includes(request.taskKind)&&typeof request.question==='string'&&request.question.trim().length>0&&request.question.length<=400&&int(request.reserveMiB,512,32768)&&int(request.maxModelMiB,512,32768),'invalid resource request');
 check(resourceOK(resources),'invalid resource observation');
 check(inventory?.status==='INVENTORY_REPORTED'&&Array.isArray(inventory.models)&&inventory.models.length<=128||inventory&&typeof inventory.status==='string'&&inventory.status!=='INVENTORY_REPORTED'&&Array.isArray(inventory.models)&&inventory.models.length===0,'invalid model inventory');
 const seen=new Set();
 for(const m of inventory.models){check(exact(m,['model','sizeBytes','digest'])&&tag(m.model)&&int(m.sizeBytes,1,64*GiB)&&typeof m.digest==='string'&&/^[a-f0-9]{64}$/.test(m.digest)&&!seen.has(m.model),'invalid inventory model');seen.add(m.model);}
 const budgetBytes=Math.min(Math.max(0,resources.availableBytes-request.reserveMiB*1048576),request.maxModelMiB*1048576);
 // Heuristic, not measured peak RAM: 1.5x disk weights + 1 GiB runtime
 // reserve. Model context, backend, GPU and other processes may change it.
 const rows=inventory.models.map(m=>({...m,estimatedMemoryBytes:Math.ceil(m.sizeBytes*1.5)+GiB})).map(m=>({...m,eligible:m.estimatedMemoryBytes<=budgetBytes})).sort((a,b)=>a.sizeBytes-b.sizeBytes||a.model.localeCompare(b.model));
 const text=request.question.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const complex=request.taskKind!=='CONVERSATION'||text.length>180||/\b(calcul|compar|projec|auditor|juros|parcel|orcament|investiment|divid|financ|simula|risco)\w*/u.test(text);
 const eligible=rows.filter(m=>m.eligible);
 // Larger file size is merely a sizing preference for experiments.
 const selected=complex?eligible.at(-1):eligible[0];
 return {status:inventory.status!=='INVENTORY_REPORTED'?'INVENTORY_UNAVAILABLE':selected?'EXPERIMENTAL_CANDIDATE':'NO_MODEL_WITHIN_ESTIMATE',taskKind:request.taskKind,complexity:complex?'HIGHER_ESTIMATED':'LOWER_ESTIMATED',budgetBytes,resources:structuredClone(resources),models:rows,suggestedModel:selected?.model??null,selectionMethod:complex?'LARGEST_FILE_WITHIN_ESTIMATE':'SMALLEST_FILE_WITHIN_ESTIMATE',...flags};
}
export async function inspectAndPlanLocalModels(request,port,signal){
 const [resources,inventory]=await Promise.all([observeLocalModelResources(),inspectLocalModelInventory(port,signal)]);
 return planLocalModelResources(request,resources,inventory);
}
