import {getAgentProfile,evaluateAgentCatalogDelegation} from './agent-catalog-v1.mjs';
import {readAgentContext,prepareAgentMemoryContext} from './agent-context-v1.mjs';
import {retrieveLongTermContextByKeys} from './agent-long-term-memory-v1.mjs';

// AI-02.3: deterministic selection, minimization and preflight only.
// Trusted authentication, fresh snapshots, provider consent and dispatch remain separate.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const plans={
  CAREER_TRANSITION:{purpose:'FINANCIAL_ANALYSIS',required:['EMPLOYMENT_STATUS','INCOME_PATTERN'],optional:['CONTRACT_END','PLANNING_PRIORITY','LIFE_EVENT'],topics:['WORK','PLANNING'],financial:['PREFERENCE','GOAL','DECISION'],hypotheses:['INCOME_INTERRUPTION','INCOME_REDUCTION','INCOME_RECOVERY']},
  STUDY_PLAN:{purpose:'FINANCIAL_EDUCATION',required:[],optional:['STUDY_DEPTH','STUDY_FORMAT','PLANNING_PRIORITY'],topics:['LEARNING','PLANNING'],financial:[],hypotheses:[]},
  PURCHASE_DECISION:{purpose:'FINANCIAL_ANALYSIS',required:['INCOME_PATTERN'],optional:['EMPLOYMENT_STATUS','CONTRACT_END','PLANNING_PRIORITY'],topics:['WORK','PLANNING'],financial:['PREFERENCE','GOAL','DECISION'],hypotheses:['INCOME_INTERRUPTION','EXPENSE_INCREASE']},
  GOAL_PLAN:{purpose:'FINANCIAL_ANALYSIS',required:['INCOME_PATTERN'],optional:['PLANNING_PRIORITY','EMPLOYMENT_STATUS','CONTRACT_END','LIFE_EVENT'],topics:['PLANNING','WORK'],financial:['PREFERENCE','GOAL'],hypotheses:['INCOME_REDUCTION','EXPENSE_INCREASE','INCOME_RECOVERY']},
  CASH_FLOW:{purpose:'FINANCIAL_ANALYSIS',required:['INCOME_PATTERN'],optional:['EMPLOYMENT_STATUS','CONTRACT_END','LIFE_EVENT'],topics:['WORK','PLANNING'],financial:['PREFERENCE'],hypotheses:['INCOME_INTERRUPTION','INCOME_REDUCTION','EXPENSE_INCREASE','INCOME_RECOVERY']}
};
function array(a,max,accept){
  check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid list');
  const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i))&&accept(a[i]),'invalid item');out.push(a[i]);}
  check(new Set(out).size===out.length,'duplicate item');return out;
}
function normalizeRequest(q){
  check(exact(q,['sessionId','agentId','intent','asOf','expectedContextRevision','expectedLongTermRevision','expectedFinancialRevision','financialRecordIds','hypotheses','maxRecords','maxBytes'])&&id(q.sessionId)&&getAgentProfile(q.agentId)?.visible===true&&typeof q.intent==='string'&&own(plans,q.intent)&&date(q.asOf)&&rev(q.expectedContextRevision)&&rev(q.expectedLongTermRevision)&&(q.expectedFinancialRevision===null||rev(q.expectedFinancialRevision))&&Number.isInteger(q.maxRecords)&&q.maxRecords>=1&&q.maxRecords<=20&&Number.isInteger(q.maxBytes)&&q.maxBytes>=256&&q.maxBytes<=8192,'invalid assembly request');
  const p=plans[q.intent];
  const financialRecordIds=array(q.financialRecordIds,20,id).sort(cmp),hypotheses=array(q.hypotheses,p.hypotheses.length,x=>p.hypotheses.includes(x)).sort(cmp);
  check(financialRecordIds.length? p.financial.length>0&&q.expectedFinancialRevision!==null:q.expectedFinancialRevision===null,'invalid financial selection');
  return {...q,financialRecordIds,hypotheses};
}
function bytes(x){
  let n=0;for(const c of JSON.stringify(x)){const p=c.codePointAt(0);n+=p<128?1:p<2048?2:p<65536?3:4;}return n;
}
function longRecord(r){
  return {source:'AGENT_MEMORY',id:r.id,key:r.key,value:r.value,observedOn:r.observedOn,validThrough:r.validThrough,version:r.version,
    category:r.kind==='SEMANTIC'?(r.currentFact?'DECLARED_FACT':'UNKNOWN_DECLARATION'):r.kind==='PREFERENCE'?'PREFERENCE':'HISTORICAL_EVENT',verified:false};
}
function financialRecord(r){
  return {source:'FINANCIAL_MEMORY',id:r.id,key:r.kind,value:r.value,observedOn:r.updatedOn,validThrough:r.validThrough,version:r.memoryRevision,
    category:r.kind==='PREFERENCE'?'PREFERENCE':r.kind==='GOAL'?'DECLARED_GOAL':'HISTORICAL_DECISION',verified:false};
}
export function describeContextIntents(){
  return Object.entries(plans).map(([intent,p])=>({intent,purpose:p.purpose,requiredKeys:[...p.required],optionalKeys:[...p.optional],financialKinds:[...p.financial],hypotheses:[...p.hypotheses]}));
}
export function assembleAgentContext(states,userId,request){
  check(id(userId)&&exact(states,['context','longTerm','financial']),'invalid context sources');
  const q=normalizeRequest(request),p=plans[q.intent];
  const payload={records:[],hypotheses:[]};
  const result=(status,gaps=[],sourceStatus={longTerm:'NOT_READ',financial:'NOT_REQUESTED'},omitted=0)=>({
    schemaVersion:1,userId,request:q,status,purpose:p.purpose,payload,sourceStatus,gaps,omitted,
    budget:{records:payload.records.length,bytes:bytes(payload),maxRecords:q.maxRecords,maxBytes:q.maxBytes,tokenCount:null,optionalCandidateLimit:20},
    authorizationGranted:false,externalSharing:false,persisted:false,executed:false});
  const ctx=readAgentContext(states.context,userId,q.asOf);
  if(ctx.revision!==q.expectedContextRevision)return result('STALE_CONTEXT');
  if(!ctx.sessions.some(s=>s.id===q.sessionId&&s.status==='ACTIVE'&&s.agentIds.includes(q.agentId)))return result('SESSION_INELIGIBLE');
  const base={sessionId:q.sessionId,agentId:q.agentId,purpose:p.purpose,asOf:q.asOf,topics:p.topics,limit:20,
    expectedMemoryRevision:q.expectedLongTermRevision,expectedContextRevision:q.expectedContextRevision};
  const required=p.required.length?retrieveLongTermContextByKeys(states.longTerm,userId,states.context,base,p.required):null;
  const optional=retrieveLongTermContextByKeys(states.longTerm,userId,states.context,base,p.optional);
  const ls=required?.status==='STALE_MEMORY'||optional.status==='STALE_MEMORY'?'STALE_MEMORY':optional.status==='OPT_OUT'?'OPT_OUT':
    (required?.records.length||optional.records.length)?'ELIGIBLE_LOCAL_CONTEXT':'NO_ELIGIBLE_CONTEXT';
  const sources={longTerm:ls,financial:'NOT_REQUESTED'};
  if(ls==='STALE_MEMORY')return result('STALE_MEMORY',[],sources);
  let fs=[];
  if(q.financialRecordIds.length){
    const f=prepareAgentMemoryContext(states.context,userId,states.financial,{sessionId:q.sessionId,agentId:q.agentId,purpose:p.purpose,asOf:q.asOf,
      recordIds:q.financialRecordIds,expectedContextRevision:q.expectedContextRevision,expectedMemoryRevision:q.expectedFinancialRevision});
    sources.financial=f.status;
    if(f.status==='STALE_MEMORY'||f.status==='STALE_CONTEXT')return result(f.status,[],sources);
    if(f.status==='ELIGIBLE_LOCAL_CONTEXT'){
      if(f.records.some(r=>!p.financial.includes(r.kind)))sources.financial='INTENT_SCOPE_MISMATCH';
      else fs=f.records.map(financialRecord);
    }
  }
  const needed=(required?.records??[]).map(longRecord).sort((a,b)=>p.required.indexOf(a.key)-p.required.indexOf(b.key)||cmp(a.id,b.id));
  const extras=optional.records.map(longRecord);
  // Required facts precede explicitly requested financial records and optional context.
  const candidates=[...needed,...fs,...extras];
  let omitted=0;
  for(const r of candidates){
    if(payload.records.length>=q.maxRecords||bytes({...payload,records:[...payload.records,r]})>q.maxBytes){omitted++;continue;}
    payload.records.push(r);
  }
  for(const code of q.hypotheses){
    const h={category:'HYPOTHESIS',code,verified:false};
    if(bytes({...payload,hypotheses:[...payload.hypotheses,h]})<=q.maxBytes)payload.hypotheses.push(h);else omitted++;
  }
  const gaps=p.required.filter(k=>!payload.records.some(r=>r.source==='AGENT_MEMORY'&&r.key===k&&r.category==='DECLARED_FACT')).map(key=>({key,reason:'NOT_AVAILABLE_AS_CURRENT_DECLARATION'}));
  if(q.financialRecordIds.length&&sources.financial!=='ELIGIBLE_LOCAL_CONTEXT')gaps.push({key:'FINANCIAL_CONTEXT',reason:'REQUESTED_CONTEXT_UNAVAILABLE'});
  if(payload.records.filter(r=>r.source==='FINANCIAL_MEMORY').length<fs.length)gaps.push({key:'FINANCIAL_CONTEXT',reason:'BUDGET_OMISSION'});
  // Optional retrieval is bounded to twenty candidates; not an exhaustive memory inventory.
  return result(gaps.length||omitted?'PARTIAL_CONTEXT':payload.records.length||payload.hypotheses.length?'READY_CONTEXT':'NO_CONTEXT',gaps,sources,omitted);
}
// Reject accessors, hidden properties and custom serialization. Compare only
// ordinary data against the regenerated packet, not an attacker-controlled toJSON.
function sameData(a,b){
  if(a===b)return true;
  if(b===null||typeof b!=='object'||a===null||typeof a!=='object')return false;
  if(Array.isArray(b)){
    if(!Array.isArray(a)||a.length!==b.length||Reflect.ownKeys(a).length!==b.length+1)return false;
    return b.every((v,i)=>data(a,String(i))&&sameData(a[i],v));
  }
  return exact(a,Object.keys(b))&&Object.keys(b).every(k=>sameData(a[k],b[k]));
}
export function revalidateAgentContextPacket(states,userId,request,packet,asOf){
  check(date(asOf),'invalid dispatch date');
  const q=normalizeRequest(request);
  const deny=reason=>({eligible:false,reason,authorizationGranted:false,executed:false});
  if(asOf!==q.asOf)return deny('DATE_CHANGED_REASSEMBLE');
  const fresh=assembleAgentContext(states,userId,q);
  if(!['READY_CONTEXT','PARTIAL_CONTEXT','NO_CONTEXT'].includes(fresh.status))return deny(fresh.status);
  // Compare the complete regenerated snapshot; no caller-supplied hash or signature is trusted.
  if(!sameData(packet,fresh))return deny('PACKET_CHANGED_REASSEMBLE');
  return {eligible:true,reason:'CURRENT_LOCAL_PACKET',authorizationGranted:false,executed:false};
}
export function preflightContextDelegation(states,userId,request,packet,asOf,task,access){
  const q=normalizeRequest(request);
  const deny=reason=>({eligible:false,reason,authorizationGranted:false,executed:false});
  if(!task||task.userId!==userId||task.targetAgent!==q.agentId||task.sessionId!==q.sessionId||task.purpose!==q.intent)return deny('DELEGATION_BINDING_MISMATCH');
  const checked=revalidateAgentContextPacket(states,userId,q,packet,asOf);
  if(!checked.eligible)return checked;
  if(packet.status==='PARTIAL_CONTEXT')return deny('CONTEXT_REVIEW_REQUIRED');
  const catalog=evaluateAgentCatalogDelegation(task,access);
  if(!catalog.eligible)return deny(catalog.reason);
  return {eligible:true,reason:'LOCAL_DELEGATION_PREFLIGHT_PASSED',authorizationGranted:false,executed:false};
}
