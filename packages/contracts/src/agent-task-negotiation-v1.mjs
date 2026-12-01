import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';
import {inspectAgentScope} from './agent-catalog-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';

// AI-05.2A: local negotiation contract, not worker allocation or authorization.
// All actors, times and context revisions are caller declarations. No messages
// are sent; accepted terms are advisory and cannot change the planner's DAG.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const time=x=>int(x,0,4102444800000);
const day=x=>new Date(x).toISOString().slice(0,10);
const taskId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const reasons=['CAPACITY','NEED_INPUT','NEED_MORE_TIME','NEED_MORE_EFFORT','SPLIT_REQUESTED','SCOPE_MISMATCH','UNAVAILABLE','USER_REQUEST','PRIORITY_CHANGED'];
function policy(p,plan){
  check(exact(p,['maxRounds','maxOpen','maxPerAgent','maxUnits','maxDurationMs'])&&int(p.maxRounds,1,5)&&int(p.maxOpen,1,32)&&int(p.maxPerAgent,1,8)&&int(p.maxUnits,1,plan.request.limits.maxEstimatedUnits)&&int(p.maxDurationMs,1000,1800000),'invalid negotiation policy');
  return {...p};
}
function session(plan,context,revision,at){
  const s=readAgentContext(context,plan.userId,day(at));
  check(s.revision===revision,'stale context revision');
  const x=s.sessions.find(x=>x.id===plan.sessionId);
  check(x?.mode==='TEAM'&&x.status==='ACTIVE'&&x.openedOn<=plan.asOf&&day(at)>=plan.asOf&&x.agentIds.includes('cto'),'session unavailable');
  return x;
}
function fields(e){
  const defs={OFFER:['taskId','offerId','units','dueAt'],COUNTER:['taskId','offerId','priorOfferId','units','dueAt','reason'],ACCEPT:['taskId','offerId'],DECLINE:['taskId','offerId','reason'],WITHDRAW:['taskId','offerId','reason'],TICK:[]};
  check(plain(e)&&data(e,'action')&&typeof e.action==='string'&&own(defs,e.action)&&exact(e,['action','eventId','actor','at',...defs[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at),'invalid negotiation event');
  if(e.action!=='TICK')check(taskId(e.taskId)&&id(e.offerId),'invalid offer reference');
  if(['COUNTER','DECLINE','WITHDRAW'].includes(e.action))check(reasons.includes(e.reason),'invalid negotiation reason');
  return e;
}
const reserving=r=>['OFFERED','ACCEPTED'].includes(r.status);
function refresh(s,at){
  for(const r of s.rows)if(reserving(r)&&(at>=r.dueAt||at>=s.endsAt)){r.status='EXPIRED';r.reason='DEADLINE';}
}
function reserve(s,r,units){
  const others=s.rows.filter(x=>x!==r&&reserving(x));
  check(others.reduce((n,x)=>n+x.units,0)+units<=s.p.maxUnits,'effort budget exceeded');
  check(others.filter(x=>x.agentId===r.agentId).length<s.p.maxPerAgent,'specialist capacity exceeded');
}
function terms(s,r,e){
  check(int(e.units,r.estimatedUnits,s.p.maxUnits)&&time(e.dueAt)&&e.dueAt>e.at&&e.dueAt<=s.endsAt,'invalid offer terms');
  check(!s.offerIds.has(e.offerId)&&r.rounds<s.p.maxRounds,'offer reuse or round limit');
  reserve(s,r,e.units);
  check(s.rows.filter(x=>x!==r&&x.status==='OFFERED').length<s.p.maxOpen,'open offer limit');
  r.status='OFFERED';r.offerId=e.offerId;r.proposedBy=e.actor;r.units=e.units;r.dueAt=e.dueAt;r.rounds++;r.reason=e.reason??null;s.offerIds.add(e.offerId);
}
function apply(s,e,members){
  fields(e);check(e.at>=s.lastAt&&!s.eventIds.has(e.eventId)&&members.includes(e.actor),'invalid actor, duplicate or time rollback');
  refresh(s,e.at);
  if(e.action==='TICK'){check(e.actor==='cto','coordinator required');}
  else{
    check(e.at<s.endsAt,'negotiation expired');
    const r=s.rows.find(x=>x.taskId===e.taskId);
    check(r&&r.eligible&&members.includes(r.agentId),'task unavailable');
    check(e.actor==='cto'||e.actor===r.agentId,'actor outside task');
    if(e.action==='OFFER'){
      check(e.actor==='cto'&&r.status==='UNPROPOSED','initial offer not allowed');
      terms(s,r,e);
    }else if(e.action==='COUNTER'){
      check(r.status==='OFFERED'&&r.offerId===e.priorOfferId&&e.actor!==r.proposedBy,'stale or self counteroffer');
      check(e.units!==r.units||e.dueAt!==r.dueAt,'counteroffer must change terms');
      terms(s,r,e);
    }else{
      check(r.status==='OFFERED'&&r.offerId===e.offerId,'stale or closed offer');
      if(e.action==='ACCEPT'){
        check(e.actor!==r.proposedBy,'self acceptance prohibited');
        r.status='ACCEPTED';r.acceptedBy=e.actor;r.reason=null;
      }else if(e.action==='DECLINE'){
        check(e.actor!==r.proposedBy,'decline must be by receiving party');
        r.status='DECLINED';r.reason=e.reason;
      }else{
        check(e.actor===r.proposedBy,'withdrawal by proposer only');
        r.status='WITHDRAWN';r.reason=e.reason;
      }
    }
  }
  s.eventIds.add(e.eventId);s.lastAt=e.at;
}
function replay(state,owner){
  check(exact(state,['schemaVersion','owner','request','contextRevision','members','policy','createdAt','revision','events'])&&state.schemaVersion===1&&id(owner)&&state.owner===owner&&time(state.createdAt)&&int(state.contextRevision,0,Number.MAX_SAFE_INTEGER),'invalid negotiation state');
  const plan=buildCognitivePlan(state.request),p=policy(state.policy,plan);
  check(plan.userId===owner&&day(state.createdAt)>=plan.asOf,'plan owner or date mismatch');
  const members=state.members;
  check(Array.isArray(members)&&members.length>=2&&members.length<=17&&Reflect.ownKeys(members).length===members.length+1,'invalid member list');
  for(let i=0;i<members.length;i++)check(data(members,String(i))&&id(members[i]),'invalid member');
  check(new Set(members).size===members.length&&members.includes('cto'),'invalid members');
  const rows=plan.tasks.map(t=>{
    const eligible=['PLAN_READY','PARTIAL_PLAN'].includes(plan.status)&&t.status==='PLANNED_LEGACY_SCOPE'&&t.agentId!=='negresco'&&t.agentId!=='cto'&&members.includes(t.agentId)&&inspectAgentScope(t.agentId,t.scope).eligible;
    return {taskId:t.id,agentId:t.agentId,scope:t.scope,dependencies:[...t.dependencies],estimatedUnits:t.estimatedUnits,eligible,status:eligible?'UNPROPOSED':'BLOCKED',offerId:null,proposedBy:null,acceptedBy:null,units:null,dueAt:null,rounds:0,reason:null};
  });
  const s={plan,p,rows,lastAt:state.createdAt,endsAt:state.createdAt+p.maxDurationMs,eventIds:new Set(),offerIds:new Set()};
  check(Array.isArray(state.events)&&state.events.length<=256&&Reflect.ownKeys(state.events).length===state.events.length+1&&state.revision===state.events.length,'invalid event log');
  for(let i=0;i<state.events.length;i++){check(data(state.events,String(i)),'invalid event slot');apply(s,state.events[i],members);}
  return s;
}
function current(state,s,context,at){
  check(time(at)&&at>=s.lastAt,'invalid observation time');
  const x=session(s.plan,context,state.contextRevision,at);
  check(state.members.length===x.agentIds.length&&state.members.every(a=>x.agentIds.includes(a)),'session membership changed');
  check(day(s.endsAt)<=x.validThrough,'negotiation exceeds session');
  refresh(s,at);
}
export function createTaskNegotiation(request,context,contextRevision,p,createdAt){
  check(time(createdAt)&&int(contextRevision,0,Number.MAX_SAFE_INTEGER),'invalid creation');
  const plan=buildCognitivePlan(request),x=session(plan,context,contextRevision,createdAt),pol=policy(p,plan);
  check(day(createdAt+pol.maxDurationMs)<=x.validThrough,'negotiation exceeds session');
  return {schemaVersion:1,owner:plan.userId,request:plan.request,contextRevision,members:[...x.agentIds],policy:pol,createdAt,revision:0,events:[]};
}
export function changeTaskNegotiation(state,owner,context,command){
  const s=replay(state,owner);
  check(exact(command,['expectedRevision','event'])&&command.expectedRevision===state.revision&&state.events.length<256,'stale revision or event limit');
  const e=fields(command.event);current(state,s,context,e.at);apply(s,e,state.members);
  return {schemaVersion:1,owner,request:s.plan.request,contextRevision:state.contextRevision,members:[...state.members],policy:s.p,createdAt:state.createdAt,revision:state.revision+1,events:[...state.events.map(x=>({...x})),{...e}]};
}
export function readTaskNegotiation(state,owner,context,actor,at){
  const s=replay(state,owner);current(state,s,context,at);
  check(state.members.includes(actor),'reader outside session');
  const coordinator=actor==='cto';
  const rows=s.rows.filter(r=>coordinator||r.agentId===actor);
  // Planner supplies a topological DAG; every ancestor must retain agreement.
  const agreed=new Set();
  for(const r of s.rows)if(r.status==='ACCEPTED'&&r.dependencies.every(d=>agreed.has(d)))agreed.add(r.taskId);
  const candidates=coordinator?[...agreed]:[];
  return {schemaVersion:1,planId:s.plan.planId,sessionId:s.plan.sessionId,revision:state.revision,actor,asOf:at,status:at>=s.endsAt?'EXPIRED':s.plan.status,
    tasks:rows.map(({dependencies,...r})=>({...r,dependencyCount:dependencies.length})),negotiatedCandidateIds:candidates,
    reservedUnits:rows.filter(reserving).reduce((n,r)=>n+r.units,0),maxUnits:coordinator?s.p.maxUnits:null,
    fixtureOnly:true,identityVerified:false,dependenciesExecuted:false,authorizationGranted:false,dispatched:false,executed:false,persisted:false};
}
