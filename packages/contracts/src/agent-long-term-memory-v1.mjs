import {getAgentProfile} from './agent-catalog-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';

// AI-02.2 — typed, user-declared memory distinct from the financial ledger.
// Pure state transitions; owner and consent are caller assertions until trusted
// authentication/storage is integrated. No automatic extraction or model calls.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const span=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const purposes=['CONVERSATION','FINANCIAL_EDUCATION','FINANCIAL_ANALYSIS'];
const topics=['WORK','LEARNING','PLANNING'];
const specs={
  EMPLOYMENT_STATUS:{kind:'SEMANTIC',topic:'WORK',values:['EMPLOYED','APPRENTICE','SELF_EMPLOYED','UNEMPLOYED','STUDENT','OTHER','UNSPECIFIED']},
  INCOME_PATTERN:{kind:'SEMANTIC',topic:'WORK',values:['FIXED','VARIABLE','NONE','UNSPECIFIED']},
  CONTRACT_END:{kind:'SEMANTIC',topic:'WORK',date:true},
  STUDY_DEPTH:{kind:'PREFERENCE',topic:'LEARNING',values:['SIMPLE','BALANCED','ADVANCED']},
  STUDY_FORMAT:{kind:'PREFERENCE',topic:'LEARNING',values:['EXAMPLES','EXERCISES','PROJECTS','MIXED']},
  PLANNING_PRIORITY:{kind:'PREFERENCE',topic:'PLANNING',values:['ESSENTIALS','RESERVE','DEBT','STUDY','GOALS','UNSPECIFIED']},
  LIFE_EVENT:{kind:'EPISODIC',topic:'WORK',values:['JOB_STARTED','JOB_ENDED','INCOME_CHANGED','CONTRACT_CHANGED','EXPENSE_SHOCK','GOAL_CHANGED','OTHER']}
};
function dense(a,max,fn){
  check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid array');
  const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid slot');out.push(fn(a[i]));}return out;
}
function distinct(a){check(new Set(a).size===a.length,'duplicate value');return a;}
function choices(a,allowed,max){const out=distinct(dense(a,max,x=>{check(allowed(x),'invalid option');return x;}));check(out.length>0,'empty options');return out.sort(cmp);}
function cleanRecord(r){
  check(exact(r,['id','key','subjectId','value','observedOn','validThrough','agentIds','purposes'])&&id(r.id)&&typeof r.key==='string'&&own(specs,r.key)&&day(r.observedOn)&&day(r.validThrough)&&span(r.observedOn,r.validThrough)>=0&&span(r.observedOn,r.validThrough)<=366,'invalid memory record');
  const spec=specs[r.key];
  check(spec.kind==='EPISODIC'?id(r.subjectId):r.subjectId===null,'invalid memory subject');
  let value=r.value;
  if(spec.kind==='EPISODIC'){
    check(exact(value,['event','occurredOn'])&&spec.values.includes(value.event)&&day(value.occurredOn)&&value.occurredOn<=r.observedOn,'invalid episode');
    value={event:value.event,occurredOn:value.occurredOn};
  }else check(spec.date?value===null||day(value):spec.values.includes(value),'invalid memory value');
  return {id:r.id,key:r.key,subjectId:r.subjectId,value,observedOn:r.observedOn,validThrough:r.validThrough,
    agentIds:choices(r.agentIds,x=>getAgentProfile(x)?.visible===true,17),
    purposes:choices(r.purposes,x=>purposes.includes(x),3)};
}
const subject=r=>r.key+':'+(r.subjectId??'');
const current=r=>r.status!=='SUPERSEDED';
function validate(s,userId){
  check(id(userId)&&exact(s,['schemaVersion','userId','revision','consent','lastChangedOn','records'])&&s.schemaVersion===1&&s.userId===userId&&Number.isSafeInteger(s.revision)&&s.revision>=0&&typeof s.consent==='boolean'&&day(s.lastChangedOn),'invalid state or owner');
  const records=dense(s.records,500,r=>{
    check(exact(r,['record','status','version'])&&['ACTIVE','CONTESTED','SUPERSEDED'].includes(r.status)&&Number.isSafeInteger(r.version)&&r.version>0&&r.version<=s.revision,'invalid memory version');
    const record=cleanRecord(r.record);check(record.observedOn<=s.lastChangedOn,'future memory');return {...record,status:r.status,version:r.version};
  });
  distinct(records.map(r=>r.id));check(s.consent||records.length===0,'revoked memory not empty');
  const groups=new Map();
  for(const r of records.filter(current)){const k=subject(r);groups.set(k,[...(groups.get(k)??[]),r]);}
  for(const group of groups.values())check(group.length===1||group.every(r=>r.status==='CONTESTED'),'ambiguous active state');
  return {schemaVersion:1,userId,revision:s.revision,consent:s.consent,lastChangedOn:s.lastChangedOn,records};
}
function pack(s){
  return {...s,records:s.records.map(({status,version,...record})=>({record,status,version}))};
}
export function createLongTermMemory(userId,asOf){
  check(id(userId)&&day(asOf),'invalid owner or date');
  return {schemaVersion:1,userId,revision:0,consent:false,lastChangedOn:asOf,records:[]};
}
export function changeLongTermMemory(state,userId,command){
  const s=validate(state,userId);
  check(plain(command)&&['action','expectedRevision','date'].every(k=>data(command,k))&&command.expectedRevision===s.revision&&s.revision<Number.MAX_SAFE_INTEGER&&day(command.date)&&command.date>=s.lastChangedOn,'stale or invalid command');
  const {action,date}=command;
  const fields={GRANT:[],REVOKE:[],CLEAR:[],ADD:['record'],REVISE:['priorId','record'],CHALLENGE:['record'],RESOLVE:['recordId'],DELETE:['recordId'],PURGE_EXPIRED:[]};
  check(typeof action==='string'&&own(fields,action)&&exact(command,['action','expectedRevision','date',...fields[action]]),'invalid command fields');
  if(action==='GRANT'){check(!s.consent,'already opted in');s.consent=true;}
  else{
    check(s.consent,'memory consent required');
    if(action==='REVOKE'||action==='CLEAR'){s.records=[];if(action==='REVOKE')s.consent=false;}
    else if(action==='DELETE'){
      check(s.records.some(r=>r.id===command.recordId),'unknown record');
      s.records=s.records.filter(r=>r.id!==command.recordId);
    }else if(action==='PURGE_EXPIRED'){
      s.records=s.records.filter(r=>r.validThrough>=date);
    }else if(action==='RESOLVE'){
      const chosen=s.records.find(r=>r.id===command.recordId);
      check(chosen?.status==='CONTESTED'&&chosen.validThrough>=date,'invalid conflict selection');
      for(const r of s.records.filter(r=>subject(r)===subject(chosen)&&current(r)))r.status=r.id===chosen.id?'ACTIVE':'SUPERSEDED';
    }else{
      const r=cleanRecord(command.record);
      check(r.observedOn===date&&s.records.length<500&&!s.records.some(x=>x.id===r.id),'invalid new memory');
      const group=s.records.filter(x=>subject(x)===subject(r)&&current(x));
      if(action==='ADD')check(group.length===0,'subject already exists; revise or challenge explicitly');
      if(action==='REVISE'){
        check(group.length===1&&group[0].status==='ACTIVE'&&group[0].id===command.priorId,'explicit active prior required');
        group[0].status='SUPERSEDED';
      }
      if(action==='CHALLENGE'){
        check(group.length>0&&group.every(x=>JSON.stringify(x.value)!==JSON.stringify(r.value)),'distinct conflict required');
        for(const x of group)x.status='CONTESTED';
      }
      s.records.push({...r,status:action==='CHALLENGE'?'CONTESTED':'ACTIVE',version:s.revision+1});
    }
  }
  s.revision++;s.lastChangedOn=date;
  const out=pack(s);validate(out,userId);return out;
}
const topicOf=r=>r.key==='LIFE_EVENT'&&['EXPENSE_SHOCK','GOAL_CHANGED'].includes(r.value.event)?'PLANNING':specs[r.key].topic;
function view(r,asOf){
  const {status,...rest}=r;
  return {...rest,kind:specs[r.key].kind,topic:topicOf(r),
    provenance:'USER_DECLARED',status:status==='ACTIVE'&&r.validThrough<asOf?'EXPIRED':status,
    currentFact:status==='ACTIVE'&&r.validThrough>=asOf&&specs[r.key].kind==='SEMANTIC'&&r.value!==null&&r.value!=='UNSPECIFIED'};
}
export function reviewLongTermMemory(state,userId,asOf){
  const s=validate(state,userId);check(day(asOf)&&asOf>=s.lastChangedOn,'invalid read date');
  return {revision:s.revision,consent:s.consent,records:s.records.map(r=>view(r,asOf)),persisted:false,authorizationGranted:false};
}
export function retrieveLongTermContext(state,userId,contextState,request){
  return retrieveSelected(state,userId,contextState,request,null);
}
// Key selection happens before truncation, so recent episodes cannot crowd out
// a required current fact. The original retrieval contract remains unchanged.
export function retrieveLongTermContextByKeys(state,userId,contextState,request,keys){
  const selected=choices(keys,x=>typeof x==='string'&&own(specs,x),Object.keys(specs).length);
  return retrieveSelected(state,userId,contextState,request,selected);
}
function retrieveSelected(state,userId,contextState,request,selected){
  const s=validate(state,userId);
  check(exact(request,['sessionId','agentId','purpose','asOf','topics','limit','expectedMemoryRevision','expectedContextRevision'])&&id(request.sessionId)&&getAgentProfile(request.agentId)?.visible===true&&purposes.includes(request.purpose)&&day(request.asOf)&&request.asOf>=s.lastChangedOn&&Number.isSafeInteger(request.expectedMemoryRevision)&&Number.isSafeInteger(request.expectedContextRevision)&&Number.isInteger(request.limit)&&request.limit>=1&&request.limit<=20,'invalid retrieval request');
  const wanted=distinct(dense(request.topics,3,x=>{check(topics.includes(x),'unknown topic');return x;}));check(wanted.length>0,'empty topics');
  const result=(status,records=[])=>({status,revision:s.revision,sessionId:request.sessionId,agentId:request.agentId,records,authorizationGranted:false,externalSharing:false,persisted:false,executed:false});
  if(request.expectedMemoryRevision!==s.revision)return result('STALE_MEMORY');
  if(!s.consent)return result('OPT_OUT');
  const ctx=readAgentContext(contextState,userId,request.asOf);
  if(ctx.revision!==request.expectedContextRevision)return result('STALE_CONTEXT');
  if(!ctx.sessions.some(x=>x.id===request.sessionId&&x.status==='ACTIVE'&&x.agentIds.includes(request.agentId)))return result('SESSION_INELIGIBLE');
  // Record-level consent is explicit, persistent and independent of V1 financial
  // memory grants. A team session alone is never a sharing authorization.
  const eligible=s.records.filter(r=>r.status==='ACTIVE'&&r.validThrough>=request.asOf&&r.agentIds.includes(request.agentId)&&r.purposes.includes(request.purpose)&&wanted.includes(topicOf(r))&&(!selected||selected.includes(r.key)));
  eligible.sort((a,b)=>wanted.indexOf(topicOf(a))-wanted.indexOf(topicOf(b))||cmp(b.observedOn,a.observedOn)||b.version-a.version||cmp(a.id,b.id));
  return result(eligible.length?'ELIGIBLE_LOCAL_CONTEXT':'NO_ELIGIBLE_CONTEXT',eligible.slice(0,request.limit).map(r=>{const {agentIds,purposes,...minimal}=view(r,request.asOf);return minimal;}));
}
