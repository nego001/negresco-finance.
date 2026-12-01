import {getAgentProfile} from './agent-catalog-v1.mjs';
import {readFinancialMemory} from './financial-memory-v1.mjs';

// AI-02.1: pure context eligibility contract. No trusted authentication,
// persistence, remote calls, automatic learning, or delegation authority.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const agent=x=>getAgentProfile(x)?.visible===true;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number(x.slice(0,4))>=1900&&Number(x.slice(0,4))<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const kinds=Object.freeze(['PREFERENCE','GOAL','DECISION']);
const purposes=Object.freeze(['FINANCIAL_EDUCATION','FINANCIAL_ANALYSIS','CONVERSATION']);
function dense(a,max,fn){
  check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid array');
  const result=[];
  for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid slot');result.push(fn(a[i]));}
  return result;
}
function unique(a,key){check(new Set(a.map(key)).size===a.length,'duplicate identifier');return a;}
function enums(a,allowed){const v=unique(dense(a,allowed.length,x=>{check(allowed.includes(x),'unsupported option');return x;}),x=>x);check(v.length>0,'empty options');return v.sort(cmp);}
function members(a){const v=unique(dense(a,17,x=>{check(agent(x),'unknown participant');return x;}),x=>x);check(v.length>0,'empty participants');return v.sort(cmp);}
function session(x){
  check(exact(x,['id','mode','agentIds','openedOn','validThrough'])&&id(x.id)&&['DIRECT','TEAM'].includes(x.mode)&&day(x.openedOn)&&day(x.validThrough)&&days(x.openedOn,x.validThrough)>=0&&days(x.openedOn,x.validThrough)<=7,'invalid conversation session');
  const agentIds=members(x.agentIds);
  check(x.mode==='DIRECT'?agentIds.length===1:agentIds.length>=2,'invalid participant count');
  return {id:x.id,mode:x.mode,agentIds,openedOn:x.openedOn,validThrough:x.validThrough};
}
function grant(x){
  check(exact(x,['id','sessionId','agentId','purpose','kinds','grantedOn','validThrough','memoryRevision'])&&id(x.id)&&id(x.sessionId)&&agent(x.agentId)&&purposes.includes(x.purpose)&&Number.isSafeInteger(x.memoryRevision)&&x.memoryRevision>=0&&day(x.grantedOn)&&day(x.validThrough)&&days(x.grantedOn,x.validThrough)>=0&&days(x.grantedOn,x.validThrough)<=7,'invalid context grant');
  return {id:x.id,sessionId:x.sessionId,agentId:x.agentId,purpose:x.purpose,kinds:enums(x.kinds,kinds),grantedOn:x.grantedOn,validThrough:x.validThrough,memoryRevision:x.memoryRevision};
}
function validate(s,userId){
  check(id(userId)&&exact(s,['schemaVersion','userId','revision','lastChangedOn','sessions','grants','retiredSessionIds','retiredGrantIds'])&&s.schemaVersion===1&&s.userId===userId&&Number.isSafeInteger(s.revision)&&s.revision>=0&&day(s.lastChangedOn),'invalid context state or owner');
  const sessions=unique(dense(s.sessions,32,session),x=>x.id);
  const grants=unique(dense(s.grants,128,grant),x=>x.id);
  const retired=(a)=>unique(dense(a,4096,x=>{check(id(x),'invalid retired id');return x;}),x=>x);
  const retiredSessionIds=retired(s.retiredSessionIds),retiredGrantIds=retired(s.retiredGrantIds);
  for(const x of sessions)check(x.openedOn<=s.lastChangedOn&&!retiredSessionIds.includes(x.id),'invalid session history');
  for(const g of grants){
    const x=sessions.find(v=>v.id===g.sessionId);
    check(x&&x.agentIds.includes(g.agentId)&&g.grantedOn>=x.openedOn&&g.grantedOn<=s.lastChangedOn&&g.validThrough<=x.validThrough&&!retiredGrantIds.includes(g.id),'grant outside conversation');
  }
  check(new Set(grants.map(g=>g.sessionId+':'+g.agentId+':'+g.purpose)).size===grants.length,'duplicate grant subject');
  return {schemaVersion:1,userId,revision:s.revision,lastChangedOn:s.lastChangedOn,sessions,grants,retiredSessionIds,retiredGrantIds};
}
export function createAgentContext(userId,asOf){
  check(id(userId)&&day(asOf),'invalid context owner or date');
  return {schemaVersion:1,userId,revision:0,lastChangedOn:asOf,sessions:[],grants:[],retiredSessionIds:[],retiredGrantIds:[]};
}
export function changeAgentContext(state,userId,command){
  const s=validate(state,userId);
  check(plain(command)&&['action','expectedRevision','date'].every(k=>data(command,k))&&command.expectedRevision===s.revision&&s.revision<Number.MAX_SAFE_INTEGER&&day(command.date)&&command.date>=s.lastChangedOn,'invalid or stale context command');
  const {action,date}=command, common=['action','expectedRevision','date'];
  const fields={OPEN:['session'],CLOSE:['sessionId'],GRANT:['grant'],REVOKE:['grantId'],CLEAR:[]};
  check(typeof action==='string'&&own(fields,action)&&exact(command,[...common,...fields[action]]),'invalid command fields');
  function retireGrants(predicate){const removed=s.grants.filter(predicate);s.retiredGrantIds.push(...removed.map(g=>g.id));s.grants=s.grants.filter(g=>!predicate(g));}
  if(action==='OPEN'){
    const x=session(command.session);
    check(x.openedOn===date&&s.sessions.length<32&&!s.sessions.some(v=>v.id===x.id)&&!s.retiredSessionIds.includes(x.id),'invalid or reused session');
    s.sessions.push(x);
  }else if(action==='CLOSE'){
    check(s.sessions.some(x=>x.id===command.sessionId),'unknown conversation');
    s.sessions=s.sessions.filter(x=>x.id!==command.sessionId);s.retiredSessionIds.push(command.sessionId);
    retireGrants(g=>g.sessionId===command.sessionId);
  }else if(action==='GRANT'){
    const g=grant(command.grant),x=s.sessions.find(v=>v.id===g.sessionId);
    check(x&&date>=x.openedOn&&date<=x.validThrough&&g.grantedOn===date&&g.validThrough<=x.validThrough&&x.agentIds.includes(g.agentId),'grant outside active conversation');
    check(s.grants.length<128&&!s.grants.some(v=>v.id===g.id||v.sessionId===g.sessionId&&v.agentId===g.agentId&&v.purpose===g.purpose)&&!s.retiredGrantIds.includes(g.id),'duplicate or reused grant');
    s.grants.push(g);
  }else if(action==='REVOKE'){
    check(s.grants.some(g=>g.id===command.grantId),'unknown grant');retireGrants(g=>g.id===command.grantId);
  }else{
    s.retiredSessionIds.push(...s.sessions.map(x=>x.id));s.sessions=[];retireGrants(()=>true);
  }
  s.revision++;s.lastChangedOn=date;return validate(s,userId);
}
export function readAgentContext(state,userId,asOf){
  const s=validate(state,userId);
  check(day(asOf)&&asOf>=s.lastChangedOn,'invalid context date');
  return {schemaVersion:1,revision:s.revision,asOf,sessions:s.sessions.map(x=>({...x,status:x.validThrough>=asOf?'ACTIVE':'EXPIRED'})),
    grants:s.grants.map(g=>({...g,status:g.validThrough>=asOf?'ACTIVE':'EXPIRED'})),
    persisted:false,authorizationGranted:false};
}
// Financial memory V1 has no owner field. The trusted storage layer must bind
// its snapshot to the owner independently; this envelope is only a contract.
export function prepareAgentMemoryContext(state,userId,memoryEnvelope,request){
  const s=validate(state,userId);
  check(exact(request,['sessionId','agentId','purpose','asOf','recordIds','expectedContextRevision','expectedMemoryRevision'])&&id(request.sessionId)&&agent(request.agentId)&&purposes.includes(request.purpose)&&day(request.asOf)&&request.asOf>=s.lastChangedOn&&Number.isSafeInteger(request.expectedMemoryRevision)&&request.expectedMemoryRevision>=0,'invalid context request');
  const requested=unique(dense(request.recordIds,20,x=>{check(id(x),'invalid record reference');return x;}),x=>x);
  const result=(status,records=[])=>({status,contextRevision:s.revision,sessionId:request.sessionId,agentId:request.agentId,purpose:request.purpose,records,authorizationGranted:false,externalSharing:false,persisted:false,executed:false});
  if(request.expectedContextRevision!==s.revision)return result('STALE_CONTEXT');
  const x=s.sessions.find(v=>v.id===request.sessionId);
  if(!x||x.validThrough<request.asOf||!x.agentIds.includes(request.agentId))return result('SESSION_INELIGIBLE');
  const g=s.grants.find(v=>v.sessionId===x.id&&v.agentId===request.agentId&&v.purpose===request.purpose&&v.validThrough>=request.asOf);
  if(!g)return result('CONSENT_REQUIRED');
  if(!exact(memoryEnvelope,['userId','memory'])||memoryEnvelope.userId!==userId)return result('MEMORY_OWNER_MISMATCH');
  const memory=readFinancialMemory(memoryEnvelope.memory,request.asOf);
  if(memory.revision!==request.expectedMemoryRevision)return result('STALE_MEMORY');
  if(memory.status!=='CONSENTED_CONTEXT')return result('MEMORY_OPT_OUT');
  // V1 has no durable consent epoch. Bind the grant conservatively to the
  // exact memory revision so edits, clearing and revoke/regrant require review.
  if(g.memoryRevision!==memory.revision)return result('CONSENT_REVIEW_REQUIRED');
  const chosen=memory.active.filter(v=>requested.includes(v.id)&&g.kinds.includes(v.kind));
  // All or nothing prevents silent partial answers based on expired or denied facts.
  if(chosen.length!==requested.length)return result('REQUESTED_CONTEXT_UNAVAILABLE');
  return result('ELIGIBLE_LOCAL_CONTEXT',chosen.map(v=>({...v,value:{...v.value},provenance:'USER_DECLARED_FINANCIAL_MEMORY',memoryRevision:memory.revision})));
}
