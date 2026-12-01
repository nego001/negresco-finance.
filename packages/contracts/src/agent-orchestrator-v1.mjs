import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';

// AI-03.3: replayable orchestration state machine; no real worker or dispatch.
// Events are caller reports, not proof of execution or financial authorization.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const time=x=>rev(x)&&x<=8640000000000000;
const failures=['TRANSIENT','INVALID_INPUT','UNAVAILABLE','REJECTED','TIMEOUT'];
const reasons=['USER_CANCELLED','SESSION_REVOKED','CONTEXT_CHANGED','USER_PAUSED'];
function policy(p){
  check(exact(p,['maxAttempts','maxAttemptMs','maxRunMs','maxLifetimeUnits'])&&Number.isInteger(p.maxAttempts)&&p.maxAttempts>=1&&p.maxAttempts<=3&&Number.isSafeInteger(p.maxAttemptMs)&&p.maxAttemptMs>=1000&&p.maxAttemptMs<=300000&&Number.isSafeInteger(p.maxRunMs)&&p.maxRunMs>=p.maxAttemptMs&&p.maxRunMs<=1800000&&Number.isInteger(p.maxLifetimeUnits)&&p.maxLifetimeUnits>=1&&p.maxLifetimeUnits<=300,'invalid orchestration policy');
  return {...p};
}
function sourceVersions(v){
  check(exact(v,['context','longTerm','financial'])&&rev(v.context)&&rev(v.longTerm)&&(v.financial===null||rev(v.financial)),'invalid context versions');
  return {...v};
}
const sameVersions=(a,b)=>a.context===b.context&&a.longTerm===b.longTerm&&a.financial===b.financial;
function requestFor(q,owner){
  const p=buildCognitivePlan(q);check(p.userId===owner,'owner mismatch');return p;
}
function initial(plan){
  return plan.tasks.map(t=>({id:t.id,agentId:t.agentId,attempts:0,attemptId:null,startedAt:null,evidenceId:null,failure:null,
    status:t.status==='PLANNED_LEGACY_SCOPE'?'WAITING':t.status}));
}
const running=s=>s.tasks.filter(t=>t.status==='ACTIVE_ATTEMPT');
function refresh(s,now){
  if(s.mode==='CANCELLED')return;
  if(now-s.createdAt>=s.policy.maxRunMs){
    s.mode='EXPIRED';
    for(const t of s.tasks)if(['WAITING','READY','ACTIVE_ATTEMPT','RETRY_PENDING'].includes(t.status)){
      t.status='EXPIRED';t.failure='TIMEOUT';
    }
    return;
  }
  for(const t of running(s))if(now-t.startedAt>=s.policy.maxAttemptMs){
    t.failure='TIMEOUT';t.status=t.attempts<s.policy.maxAttempts?'RETRY_PENDING':'FAILED';
  }
  for(const t of s.tasks){
    if(!['WAITING','READY','RETRY_PENDING'].includes(t.status))continue;
    const spec=s.plan.tasks.find(x=>x.id===t.id);
    const deps=spec.dependencies.map(x=>s.tasks.find(v=>v.id===x));
    if(deps.some(d=>['FAILED','DEPENDENCY_FAILED','CANCELLED','EXPIRED'].includes(d.status))){t.status='DEPENDENCY_FAILED';continue;}
    if(t.status==='RETRY_PENDING')continue;
    t.status=deps.every(d=>d.status==='REPORTED_SUCCESS')?'READY':'WAITING';
  }
}
function eventShape(e){
  check(plain(e)&&data(e,'action')&&data(e,'at')&&time(e.at)&&data(e,'eventId')&&id(e.eventId),'invalid event');
  const fields={START:['taskId','attemptId','versions'],REPORT:['taskId','attemptId','outcome','evidenceId','failure','versions'],
    TICK:[],PAUSE:['reason'],RESUME:['versions'],CANCEL:['reason'],REPLAN:['request','versions']};
  check(typeof e.action==='string'&&own(fields,e.action)&&exact(e,['action','at','eventId',...fields[e.action]]),'invalid event fields');
  return e;
}
function apply(s,e){
  eventShape(e);check(e.at>=s.lastAt&&!s.eventIds.has(e.eventId),'nonmonotonic or duplicate event');
  s.eventIds.add(e.eventId);refresh(s,e.at);
  const terminal=['CANCELLED','EXPIRED'].includes(s.mode);
  check(!terminal||(s.mode==='EXPIRED'&&e.action==='TICK'),'run is terminal');
  if(e.action==='CANCEL'){
    check(reasons.includes(e.reason)&&e.reason!=='USER_PAUSED','invalid cancellation reason');
    s.mode='CANCELLED';
    for(const t of s.tasks)if(t.status!=='REPORTED_SUCCESS'&&t.status!=='FAILED')t.status='CANCELLED';
  }else if(e.action==='PAUSE'){
    check(s.mode==='OPEN'&&e.reason==='USER_PAUSED','invalid pause');
    s.mode='PAUSED'; // in-flight reports remain acceptable; no new starts.
  }else if(e.action==='RESUME'){
    check(s.mode==='PAUSED'&&sameVersions(sourceVersions(e.versions),s.versions),'resume needs current versions');s.mode='OPEN';
  }else if(e.action==='REPLAN'){
    const p=requestFor(e.request,s.owner);
    check(p.planId===s.plan.planId&&p.sessionId===s.plan.sessionId&&p.asOf>=s.plan.asOf,'replan identity mismatch');
    const next=sourceVersions(e.versions);
    check(next.context>=s.versions.context&&next.longTerm>=s.versions.longTerm&&(s.versions.financial===null||next.financial===null||next.financial>=s.versions.financial),'version rollback');
    check(!running(s).length||!sameVersions(next,s.versions),'settle active attempts or declare changed context');
    check(s.generation<8,'replan limit');
    s.generation++;s.plan=p;s.versions=next;s.tasks=initial(p); // invalidate ALL old results conservatively.
  }else if(e.action==='START'){
    check(s.mode==='OPEN'&&['PLAN_READY','PARTIAL_PLAN'].includes(s.plan.status),'plan unavailable');
    check(sameVersions(sourceVersions(e.versions),s.versions),'context changed; replan');
    check(typeof e.taskId==='string'&&id(e.attemptId)&&!s.attemptIds.has(e.attemptId),'invalid or reused attempt');
    const t=s.tasks.find(x=>x.id===e.taskId),spec=s.plan.tasks.find(x=>x.id===e.taskId);
    check(t&&['READY','RETRY_PENDING'].includes(t.status)&&t.attempts<s.policy.maxAttempts,'task not ready');
    check(spec.dependencies.every(d=>s.tasks.find(x=>x.id===d).status==='REPORTED_SUCCESS'),'dependency incomplete');
    check(running(s).length<s.plan.request.limits.maxParallel,'parallel limit');
    check(s.units+spec.estimatedUnits<=s.policy.maxLifetimeUnits,'lifetime workload limit');
    s.attemptIds.add(e.attemptId);s.units+=spec.estimatedUnits;t.attempts++;t.status='ACTIVE_ATTEMPT';
    t.attemptId=e.attemptId;t.startedAt=e.at;t.evidenceId=null;t.failure=null;
  }else if(e.action==='REPORT'){
    check(sameVersions(sourceVersions(e.versions),s.versions),'stale report context');
    const t=s.tasks.find(x=>x.id===e.taskId);
    check(t?.status==='ACTIVE_ATTEMPT'&&t.attemptId===e.attemptId,'stale or inactive attempt');
    if(e.outcome==='SUCCESS'){
      check(id(e.evidenceId)&&e.failure===null&&!s.evidenceIds.has(e.evidenceId),'invalid or duplicate evidence reference');
      s.evidenceIds.add(e.evidenceId);t.evidenceId=e.evidenceId;t.status='REPORTED_SUCCESS';
    }else{
      check(e.outcome==='FAILURE'&&e.evidenceId===null&&failures.includes(e.failure),'invalid failure report');
      t.failure=e.failure;t.status=['TRANSIENT','TIMEOUT'].includes(e.failure)&&t.attempts<s.policy.maxAttempts?'RETRY_PENDING':'FAILED';
    }
  }
  s.lastAt=e.at;refresh(s,e.at);
}
function replay(state,owner){
  check(id(owner)&&exact(state,['schemaVersion','owner','initialRequest','initialVersions','policy','createdAt','revision','events'])&&state.schemaVersion===1&&state.owner===owner&&time(state.createdAt)&&rev(state.revision)&&Array.isArray(state.events)&&state.events.length<=256&&state.revision===state.events.length&&Reflect.ownKeys(state.events).length===state.events.length+1,'invalid run state');
  const plan=requestFor(state.initialRequest,owner);
  const s={owner,plan,versions:sourceVersions(state.initialVersions),policy:policy(state.policy),createdAt:state.createdAt,lastAt:state.createdAt,mode:'OPEN',generation:1,tasks:initial(plan),units:0,eventIds:new Set(),attemptIds:new Set(),evidenceIds:new Set()};
  refresh(s,s.lastAt);
  for(let i=0;i<state.events.length;i++){check(data(state.events,String(i)),'invalid event slot');apply(s,state.events[i]);}
  return s;
}
function clone(x){return JSON.parse(JSON.stringify(x));}
export function createOrchestration(request,versions,p,createdAt){
  const plan=buildCognitivePlan(request);check(time(createdAt),'invalid start time');
  return {schemaVersion:1,owner:plan.userId,initialRequest:plan.request,initialVersions:sourceVersions(versions),policy:policy(p),createdAt,revision:0,events:[]};
}
export function changeOrchestration(state,owner,command){
  const s=replay(state,owner);
  check(exact(command,['expectedRevision','event'])&&command.expectedRevision===state.revision&&state.events.length<256,'stale command or event capacity');
  apply(s,command.event);
  // Canonicalize replan requests through the planner before copying.
  const e=command.event.action==='REPLAN'?{...command.event,request:s.plan.request,versions:s.versions}:command.event;
  return {...clone(state),revision:state.revision+1,events:[...clone(state.events),clone(e)]};
}
export function readOrchestration(state,owner,asOf){
  const s=replay(state,owner);check(time(asOf)&&asOf>=s.lastAt,'invalid observation time');refresh(s,asOf);
  const counts={};for(const t of s.tasks)counts[t.status]=(counts[t.status]??0)+1;
  const allReported=s.tasks.length>0&&s.tasks.every(t=>t.status==='REPORTED_SUCCESS');
  const possible=s.tasks.some(t=>['READY','WAITING','ACTIVE_ATTEMPT','RETRY_PENDING'].includes(t.status));
  const status=s.mode!=='OPEN'?s.mode:allReported?'ALL_RESULTS_REPORTED':s.plan.status==='NEEDS_CONFIRMATION'?'NEEDS_CONFIRMATION':s.plan.status==='LIMIT_EXCEEDED'?'LIMIT_EXCEEDED':possible?'IN_PROGRESS_CONTRACT':'PARTIAL_OR_BLOCKED';
  const capacity=Math.max(0,s.plan.request.limits.maxParallel-running(s).length);
  const ready=s.mode==='OPEN'&&['PLAN_READY','PARTIAL_PLAN'].includes(s.plan.status)?s.tasks.filter(t=>['READY','RETRY_PENDING'].includes(t.status)&&s.units+s.plan.tasks.find(x=>x.id===t.id).estimatedUnits<=s.policy.maxLifetimeUnits).slice(0,capacity).map(t=>t.id):[];
  return {schemaVersion:1,revision:state.revision,generation:s.generation,planId:s.plan.planId,sessionId:s.plan.sessionId,status:status==='IN_PROGRESS_CONTRACT'&&!ready.length&&!running(s).length?'PARTIAL_OR_BLOCKED':status,asOf,versions:s.versions,counts,tasks:s.tasks.map(t=>({...t,evidenceVerified:false})),readyTaskIds:ready,usedEstimatedUnits:s.units,maxLifetimeUnits:s.policy.maxLifetimeUnits,
    progress:{reportedSuccess:counts.REPORTED_SUCCESS??0,total:s.tasks.length,verifiedSuccess:0},authorizationGranted:false,executed:false,persisted:false};
}
