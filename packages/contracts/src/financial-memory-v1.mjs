// INT-11.1: in-memory, explicitly consented financial context contract.
// No disk, synchronization, external service, automatic learning or free text.
// Revision is an optimistic concurrency token, not authentication or encryption.
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number(s.slice(0,4))<1900||Number(s.slice(0,4))>2100)return false;
  const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const kinds=['PREFERENCE','GOAL','DECISION'];
const actions=['GRANT','ADD','EDIT','DELETE','CLEAR','REVOKE'];
const cents=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function normalizeValue(kind,v){
  if(kind==='PREFERENCE'){
    check(exact(v,['key','value']),'invalid preference');
    const allowed={PURCHASE_STYLE:['CASH','CREDIT','LOWEST_COST','NO_PREFERENCE'],
      RISK_TOLERANCE:['CAUTIOUS','BALANCED','UNSPECIFIED'],GOAL_FOCUS:['STUDY','WORK','RESERVE','OTHER','UNSPECIFIED']};
    check(Object.hasOwn(allowed,v.key)&&allowed[v.key].includes(v.value),'unsupported preference');
    return {key:v.key,value:v.value};
  }
  if(kind==='GOAL'){
    check(exact(v,['goalId','priority','targetDate'])&&id(v.goalId)&&Number.isInteger(v.priority)&&
      v.priority>=1&&v.priority<=5&&date(v.targetDate),'invalid remembered goal');
    return {goalId:v.goalId,priority:v.priority,targetDate:v.targetDate};
  }
  check(kind==='DECISION'&&exact(v,['decision','purpose','amountCents'])&&
    ['DEFER','CASH','CREDIT','CHEAPER_ALTERNATIVE','NO_PURCHASE'].includes(v.decision)&&
    ['WORK','STUDY','ESSENTIAL','DISCRETIONARY','OTHER'].includes(v.purpose)&&cents(v.amountCents),'invalid remembered decision');
  return {decision:v.decision,purpose:v.purpose,amountCents:v.amountCents};
}
function normalizeRecord(r){
  check(exact(r,['id','kind','value','updatedOn','validThrough'])&&id(r.id)&&kinds.includes(r.kind)&&
    date(r.updatedOn)&&date(r.validThrough)&&r.updatedOn<=r.validThrough&&
    (Date.parse(r.validThrough)-Date.parse(r.updatedOn))/86400000<=366,'invalid memory record or validity');
  return {id:r.id,kind:r.kind,value:normalizeValue(r.kind,r.value),updatedOn:r.updatedOn,validThrough:r.validThrough};
}
function normalizeState(s){
  check(exact(s,['schemaVersion','revision','consent','lastChangedOn','records','audit'])&&s.schemaVersion===1&&
    Number.isSafeInteger(s.revision)&&s.revision>=0&&typeof s.consent==='boolean'&&date(s.lastChangedOn)&&
    Array.isArray(s.records)&&s.records.length<=200&&Array.isArray(s.audit)&&s.audit.length<=500,'invalid memory state');
  check(s.consent||s.records.length===0&&s.audit.length===0,'revoked memory must be empty');
  const records=s.records.map(normalizeRecord);
  const unique=new Set(),semantic=new Set();
  for(const r of records){
    check(!unique.has(r.id)&&r.updatedOn<=s.lastChangedOn,'duplicate or future memory record');unique.add(r.id);
    const key=r.kind==='PREFERENCE'?'P:'+r.value.key:r.kind==='GOAL'?'G:'+r.value.goalId:null;
    if(key!==null){check(!semantic.has(key),'duplicate memory subject');semantic.add(key);}
  }
  let prior=0,priorDate=null;
  const audit=s.audit.map(a=>{
    check(exact(a,['revision','date','action','kind'])&&Number.isSafeInteger(a.revision)&&
      a.revision>prior&&a.revision<=s.revision&&date(a.date)&&a.date<=s.lastChangedOn&&
      (priorDate===null||a.date>=priorDate)&&actions.includes(a.action)&&
      (['ADD','EDIT','DELETE'].includes(a.action)?kinds.includes(a.kind):a.kind===null),'invalid memory audit');
    prior=a.revision;priorDate=a.date;
    return {revision:a.revision,date:a.date,action:a.action,kind:a.kind};
  });
  check(!s.consent||audit.length>0&&audit.at(-1).revision===s.revision&&audit.at(-1).date===s.lastChangedOn,'missing current audit');
  return {...s,records:records.sort((a,b)=>cmp(a.id,b.id)),audit};
}
export function createFinancialMemory(asOf){
  check(date(asOf),'invalid memory date');
  return {schemaVersion:1,revision:0,consent:false,lastChangedOn:asOf,records:[],audit:[]};
}
export function changeFinancialMemory(state,command){
  const s=normalizeState(state);
  check(command&&actions.includes(command.action)&&Number.isSafeInteger(command.expectedRevision)&&
    command.expectedRevision===s.revision&&date(command.date)&&command.date>=s.lastChangedOn&&
    s.revision<Number.MAX_SAFE_INTEGER,'stale or invalid memory command');
  const {action}=command;
  const common=['action','expectedRevision','date'];
  const fields=action==='ADD'||action==='EDIT'?['record']:action==='DELETE'?['id']:[];
  check(exact(command,[...common,...fields]),'unexpected memory command fields');
  let kind=null;
  if(action==='GRANT'){check(!s.consent,'consent already granted');s.consent=true;}
  else {
    check(s.consent,'memory consent required');
    if(action==='REVOKE'){s.consent=false;s.records=[];s.audit=[];}
    else if(action==='CLEAR'){s.records=[];s.audit=[];}
    else if(action==='DELETE'){
      const record=s.records.find(r=>r.id===command.id);check(record,'unknown memory');kind=record.kind;
      s.records=s.records.filter(r=>r.id!==record.id);
    }else{
      const r=normalizeRecord(command.record);kind=r.kind;
      check(r.updatedOn===command.date,'record must be freshly declared');
      const prior=s.records.find(x=>x.id===r.id);
      if(action==='ADD')check(!prior&&s.records.length<200,'duplicate memory or capacity exceeded');
      else check(prior&&prior.kind===r.kind,'unknown memory or kind change');
      s.records=[...s.records.filter(x=>x.id!==r.id),r];
    }
  }
  s.revision++;s.lastChangedOn=command.date;
  // Metadata only; no record identifiers, amounts, values or deleted content.
  if(s.consent)s.audit=[...s.audit,{revision:s.revision,date:command.date,action,kind}].slice(-500);
  return normalizeState(s);
}
export function readFinancialMemory(state,asOf){
  const s=normalizeState(state);
  check(date(asOf)&&asOf>=s.lastChangedOn,'invalid memory read date');
  const active=s.records.filter(r=>r.validThrough>=asOf&&
    (r.kind!=='GOAL'||r.value.targetDate>=asOf));
  const activeIds=new Set(active.map(r=>r.id));
  return {asOf,revision:s.revision,status:s.consent?'CONSENTED_CONTEXT':'OPT_OUT',
    active,staleRecordIds:s.records.filter(r=>!activeIds.has(r.id)).map(r=>r.id),
    audit:s.audit,externalSharing:false,persisted:false,executed:false};
}
