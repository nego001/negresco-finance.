import {readAgentContext} from './agent-context-v1.mjs';
import {getAgentProfile} from './agent-catalog-v1.mjs';

// AI-05.3A: procedural council lifecycle, not actual meeting attendance,
// evidence verification, opinion generation, voting or financial authorization.
// The trusted host must authenticate actors, time and the journal.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const time=x=>int(x,0,4102444800000);
const day=x=>new Date(x).toISOString().slice(0,10);
const topics=['CASH_FLOW','CAREER','CREDIT','GOALS','SHOPPING','EDUCATION','SECURITY','AUDIT','INVESTMENTS','COORDINATION'];
const modes=['EXECUTIVE','EMERGENCY','INVESTMENT','PURCHASE','AUDIT','TECHNICAL','SECOND_OPINION','ACADEMIC','CUSTOM'];
function list(a,max,fn){check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid list');const o=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid slot');o.push(fn(a[i]));}return o;}
function members(a,max,allowed){
  const v=list(a,max,x=>{check(id(x)&&allowed(x),'invalid participant');return x;});
  check(v.length&&new Set(v).size===v.length,'empty or duplicate participant list');return v.sort();
}
function configuration(c){
  check(exact(c,['councilId','sessionId','contextRevision','mode','participants','agenda','quorum','maxRounds','maxDurationMs'])&&id(c.councilId)&&id(c.sessionId)&&int(c.contextRevision,0,Number.MAX_SAFE_INTEGER)&&modes.includes(c.mode)&&int(c.maxRounds,1,5)&&int(c.maxDurationMs,1000,3600000),'invalid council config');
  const participants=members(c.participants,17,x=>getAgentProfile(x)?.visible===true);
  check(participants.includes('cto')&&participants.length>=3&&int(c.quorum,2,participants.length-1),'invalid council quorum');
  const agenda=list(c.agenda,8,a=>{
    check(exact(a,['id','topic','priority','agentIds','quorum'])&&id(a.id)&&topics.includes(a.topic)&&['HIGH','NORMAL','LOW'].includes(a.priority),'invalid agenda item');
    const agentIds=members(a.agentIds,16,x=>x!=='cto'&&participants.includes(x));
    check(int(a.quorum,1,agentIds.length),'invalid agenda quorum');return {...a,agentIds};
  });
  check(agenda.length&&new Set(agenda.map(a=>a.id)).size===agenda.length,'empty or duplicate agenda');
  check(participants.every(x=>x==='cto'||agenda.some(a=>a.agentIds.includes(x))),'participant without agenda assignment');
  return {...c,participants,agenda};
}
function current(c,owner,ctx,createdAt,at){
  check(time(at)&&at>=createdAt,'invalid observation time');
  const v=readAgentContext(ctx,owner,day(at)),s=v.sessions.find(x=>x.id===c.sessionId);
  check(v.revision===c.contextRevision&&s?.mode==='TEAM'&&s.status==='ACTIVE'&&day(createdAt)>=s.openedOn&&day(createdAt+c.maxDurationMs)<=s.validThrough&&c.participants.every(a=>s.agentIds.includes(a)),'council session unavailable');
}
const phases=['CONVENED','EVIDENCE_COLLECTION','INDEPENDENT_REVIEW','CROSS_REVIEW','SYNTHESIS'];
const terminal=s=>['CLOSED','CANCELLED'].includes(s.phase);
const joined=s=>s.c.participants.filter(a=>a!=='cto'&&s.attendance.get(a)==='JOINED');
function tally(s,a){
  const present=a.agentIds.filter(x=>s.attendance.get(x)==='JOINED');
  const responses=s.responses.filter(x=>x.round===s.round&&x.agendaId===a.id);
  return {joined:present.length,quorum:a.quorum,responded:responses.length,ready:responses.filter(x=>x.disposition==='READY').length,abstained:responses.filter(x=>x.disposition==='ABSTAIN').length,needsData:responses.filter(x=>x.disposition==='NEED_DATA').length};
}
function attendanceQuorum(s){return joined(s).length>=s.c.quorum&&s.c.agenda.every(a=>tally(s,a).joined>=a.quorum);}
function responseQuorum(s){return attendanceQuorum(s)&&s.c.agenda.every(a=>tally(s,a).responded>=a.quorum);}
function event(e){
  const fields={JOIN:[],DECLINE:[],ADVANCE:['phase'],DISPOSITION:['agendaId','disposition','reason'],NEXT_ROUND:['reason'],CLOSE:['outcome'],CANCEL:['reason']};
  check(plain(e)&&data(e,'action')&&typeof e.action==='string'&&own(fields,e.action)&&exact(e,['action','eventId','actor','at',...fields[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at),'invalid council event');
  return e;
}
function apply(s,e){
  event(e);check(!terminal(s)&&e.at>=s.lastAt&&e.at<s.endsAt&&!s.ids.has(e.eventId)&&s.c.participants.includes(e.actor),'terminal, expired, duplicate or invalid actor');
  const coordinator=e.actor==='cto';
  if(['JOIN','DECLINE'].includes(e.action)){
    check(s.phase==='CONVENED'&&!coordinator&&s.attendance.get(e.actor)==='INVITED','attendance already declared or phase locked');
    s.attendance.set(e.actor,e.action==='JOIN'?'JOINED':'DECLINED');
  }else if(e.action==='DISPOSITION'){
    const a=s.c.agenda.find(a=>a.id===e.agendaId);
    check(s.phase==='INDEPENDENT_REVIEW'&&!coordinator&&a?.agentIds.includes(e.actor)&&s.attendance.get(e.actor)==='JOINED','disposition outside assignment');
    const reasons={READY:[null],ABSTAIN:['OUTSIDE_COMPETENCE','CONFLICT_OF_INTEREST','UNAVAILABLE','NO_POSITION'],NEED_DATA:['MISSING_EVIDENCE','MISSING_ASSUMPTION','INCONSISTENT_DATA']};
    check(typeof e.disposition==='string'&&own(reasons,e.disposition)&&reasons[e.disposition].includes(e.reason)&&!s.responses.some(r=>r.round===s.round&&r.agendaId===e.agendaId&&r.agentId===e.actor),'invalid or repeated disposition');
    s.responses.push({round:s.round,agendaId:a.id,agentId:e.actor,disposition:e.disposition,reason:e.reason});
  }else{
    check(coordinator,'coordinator required');
    if(e.action==='ADVANCE'){
      check(phases[phases.indexOf(s.phase)+1]===e.phase&&phases.includes(e.phase),'invalid phase transition');
      if(s.phase==='CONVENED')check(attendanceQuorum(s),'attendance quorum not met');
      if(s.phase==='INDEPENDENT_REVIEW')check(responseQuorum(s),'response quorum not met');
      s.phase=e.phase;
    }else if(e.action==='NEXT_ROUND'){
      check(s.phase==='CROSS_REVIEW'&&s.round<s.c.maxRounds&&['NEW_EVIDENCE','UNRESOLVED_QUESTION','MATERIAL_DIVERGENCE'].includes(e.reason),'round unavailable');
      s.round++;s.phase='EVIDENCE_COLLECTION';
    }else if(e.action==='CLOSE'){
      check(['PROCEDURE_COMPLETE','INCONCLUSIVE'].includes(e.outcome),'invalid closure');
      if(e.outcome==='PROCEDURE_COMPLETE')check(s.phase==='SYNTHESIS'&&responseQuorum(s)&&s.c.agenda.every(a=>tally(s,a).ready>0&&tally(s,a).needsData===0),'procedural readiness missing');
      s.phase='CLOSED';s.outcome=e.outcome;
    }else{
      check(e.action==='CANCEL'&&['USER_REQUEST','CONTEXT_CHANGED','SESSION_REVOKED'].includes(e.reason),'invalid cancellation');
      s.phase='CANCELLED';s.outcome=e.reason;
    }
  }
  s.ids.add(e.eventId);s.lastAt=e.at;
}
function replay(state,owner){
  check(exact(state,['schemaVersion','owner','config','createdAt','revision','events'])&&state.schemaVersion===1&&id(owner)&&state.owner===owner&&time(state.createdAt),'invalid council state');
  const c=configuration(state.config),s={c,phase:'CONVENED',round:1,outcome:null,attendance:new Map(c.participants.map(a=>[a,a==='cto'?'FACILITATOR':'INVITED'])),responses:[],ids:new Set(),lastAt:state.createdAt,endsAt:state.createdAt+c.maxDurationMs};
  const events=list(state.events,1024,event);check(state.revision===events.length,'invalid journal revision');for(const e of events)apply(s,e);return s;
}
export function createAgentCouncil(owner,context,c,createdAt){
  check(id(owner)&&time(createdAt),'invalid creation');const config=configuration(c);current(config,owner,context,createdAt,createdAt);
  return {schemaVersion:1,owner,config,createdAt,revision:0,events:[]};
}
export function changeAgentCouncil(state,owner,context,command){
  const s=replay(state,owner);check(exact(command,['expectedRevision','event'])&&command.expectedRevision===state.revision&&state.events.length<1024,'stale council revision or journal limit');
  const e=event(command.event);
  // A logical cancellation does not read session data after revocation.
  if(e.action!=='CANCEL')current(s.c,owner,context,state.createdAt,e.at);
  apply(s,e);
  return {schemaVersion:1,owner,config:s.c,createdAt:state.createdAt,revision:state.revision+1,events:[...state.events.map(x=>({...x})),{...e}]};
}
export function readAgentCouncil(state,owner,context,actor,at){
  const s=replay(state,owner);current(s.c,owner,context,state.createdAt,at);
  check(at>=s.lastAt&&s.c.participants.includes(actor),'reader unavailable');
  const coordinator=actor==='cto',phase=!terminal(s)&&at>=s.endsAt?'EXPIRED':s.phase;
  const agenda=s.c.agenda.filter(a=>coordinator||a.agentIds.includes(actor)).map(a=>coordinator?{...a,agentIds:[...a.agentIds],counts:tally(s,a)}:{id:a.id,topic:a.topic,priority:a.priority,ownDisposition:s.responses.find(r=>r.round===s.round&&r.agendaId===a.id&&r.agentId===actor)?.disposition??null});
  return {schemaVersion:1,councilId:s.c.councilId,revision:coordinator?state.revision:null,actor,mode:s.c.mode,phase,round:s.round,maxRounds:s.c.maxRounds,endsAt:s.endsAt,outcome:s.outcome,
    ownAttendance:s.attendance.get(actor),attendance:coordinator?[...s.attendance].map(([agentId,status])=>({agentId,status})):null,
    attendanceQuorum:coordinator?attendanceQuorum(s):null,responseQuorum:coordinator?responseQuorum(s):null,agenda,
    ownHistory:coordinator?[]:s.responses.filter(r=>r.agentId===actor).map(r=>({...r})),
    fixtureOnly:true,identityVerified:false,opinionsGenerated:false,evidenceVerified:false,consensusEstablished:false,decisionAuthorized:false,authorizationGranted:false,executed:false,persisted:false};
}


// AI-05.3B: independent submissions are host-local sealed-by-projection
// records. No encryption, verified identity, model independence, evidence
// authorization or factual validation is implied. Do not expose raw state.
const positions=['SUPPORT','OPPOSE','CONDITIONAL','ALTERNATIVE','ABSTAIN','NEED_DATA'];
const reviewReasons=['RISK','TRADEOFF','METHOD','EVIDENCE_REVIEW','LIMITATION'];
function refs(a,max){
  const v=list(a,max,x=>{check(id(x),'invalid reference');return x;});
  check(new Set(v).size===v.length,'duplicate reference');return v.sort();
}
function propositionsFor(a,c){
  const v=list(a,8,x=>{check(exact(x,['agendaId','propositionId'])&&id(x.agendaId)&&id(x.propositionId)&&c.agenda.some(a=>a.id===x.agendaId),'invalid proposition binding');return {...x};});
  check(v.length===c.agenda.length&&new Set(v.map(x=>x.agendaId)).size===v.length&&new Set(v.map(x=>x.propositionId)).size===v.length,'one proposition per agenda required');return v;
}
function normalizeOpinion(o,c,actor,propositions){
  check(exact(o,['id','agendaId','propositionId','position','reason','assumptionIds','evidenceIds','alternativeId','recipients'])&&id(o.id)&&id(o.agendaId)&&positions.includes(o.position),'invalid opinion');
  const a=c.agenda.find(a=>a.id===o.agendaId);
  check(a?.agentIds.includes(actor)&&propositions.some(p=>p.agendaId===o.agendaId&&p.propositionId===o.propositionId),'opinion outside agenda or proposition');
  const disposition=o.position==='ABSTAIN'?'ABSTAIN':o.position==='NEED_DATA'?'NEED_DATA':'READY';
  const validReasons=disposition==='READY'?reviewReasons:disposition==='ABSTAIN'?['OUTSIDE_COMPETENCE','CONFLICT_OF_INTEREST','UNAVAILABLE','NO_POSITION']:['MISSING_EVIDENCE','MISSING_ASSUMPTION','INCONSISTENT_DATA'];
  check(validReasons.includes(o.reason),'invalid opinion reason');
  const assumptionIds=refs(o.assumptionIds,8),evidenceIds=refs(o.evidenceIds,8);
  check(o.position==='ALTERNATIVE'?id(o.alternativeId):o.alternativeId===null,'invalid alternative');
  check(disposition==='READY'||!assumptionIds.length&&!evidenceIds.length,'non-position cannot cite analysis');
  const recipients=refs(o.recipients,16);
  check(recipients.every(x=>x!==actor&&(x==='cto'||a.agentIds.includes(x))),'opinion audience outside agenda');
  return {opinion:{...o,assumptionIds,evidenceIds,recipients},disposition,reason:disposition==='READY'?null:o.reason};
}
function inspectIndependent(state,owner){
  check(exact(state,['schemaVersion','owner','council','propositions','submissions'])&&state.schemaVersion===1&&state.owner===owner,'invalid independent council');
  const s=replay(state.council,owner),propositions=propositionsFor(state.propositions,s.c),byEvent=new Map(),opinionIds=new Set();
  for(const x of list(state.submissions,1024,x=>x)){
    check(exact(x,['eventId','actor','round','opinion'])&&id(x.eventId)&&id(x.actor)&&int(x.round,1,s.c.maxRounds)&&!byEvent.has(x.eventId),'invalid submission');
    const n=normalizeOpinion(x.opinion,s.c,x.actor,propositions);
    check(n.opinion.recipients.every(a=>a==='cto'||s.attendance.get(a)==='JOINED'),'recipient not attending');
    check(!opinionIds.has(n.opinion.id),'reused opinion ID');opinionIds.add(n.opinion.id);
    byEvent.set(x.eventId,{eventId:x.eventId,actor:x.actor,round:x.round,...n});
  }
  let round=1;const revealed=new Set(),ordered=[];
  for(const e of state.council.events){
    if(e.action==='DISPOSITION'){
      const x=byEvent.get(e.eventId);
      check(x&&x.actor===e.actor&&x.round===round&&x.opinion.agendaId===e.agendaId&&x.disposition===e.disposition&&x.reason===e.reason,'submission journal mismatch');
      ordered.push({eventId:x.eventId,actor:x.actor,round:x.round,opinion:x.opinion});byEvent.delete(e.eventId);
    }else if(e.action==='ADVANCE'&&e.phase==='CROSS_REVIEW'){
      // All joined assigned specialists must submit a position or abstain.
      // A partial council can close inconclusively instead of forcing an opinion.
      for(const a of s.c.agenda)for(const actor of a.agentIds)if(s.attendance.get(actor)==='JOINED')
        check(ordered.some(x=>x.round===round&&x.actor===actor&&x.opinion.agendaId===a.id),'incomplete sealed round');
      revealed.add(round);
    }else if(e.action==='NEXT_ROUND')round++;
  }
  check(byEvent.size===0,'orphaned opinion');
  return {s,ordered,revealed,opinionIds,propositions};
}
export function createIndependentCouncil(owner,context,c,at,propositions){
  const council=createAgentCouncil(owner,context,c,at);
  return {schemaVersion:1,owner,council,propositions:propositionsFor(propositions,council.config),submissions:[]};
}
export function changeIndependentCouncil(state,owner,context,command){
  const x=inspectIndependent(state,owner),s=x.s;
  check(exact(command,['expectedRevision','event'])&&command.expectedRevision===state.council.revision&&plain(command.event)&&data(command.event,'action'),'stale independent council revision');
  const e=command.event;
  let base=e,submissions=x.ordered;
  if(e.action==='SUBMIT'){
    check(exact(e,['action','eventId','actor','at','opinion'])&&id(e.eventId)&&id(e.actor)&&time(e.at),'invalid submission event');
    const n=normalizeOpinion(e.opinion,s.c,e.actor,x.propositions);
    check(!x.opinionIds.has(n.opinion.id),'reused opinion ID');
    check(n.opinion.recipients.every(a=>a==='cto'||s.attendance.get(a)==='JOINED'),'recipient not attending');
    base={action:'DISPOSITION',eventId:e.eventId,actor:e.actor,at:e.at,agendaId:n.opinion.agendaId,disposition:n.disposition,reason:n.reason};
    submissions=[...submissions,{eventId:e.eventId,actor:e.actor,round:s.round,opinion:n.opinion}];
  }else check(e.action!=='DISPOSITION','use sealed submission');
  const council=changeAgentCouncil(state.council,owner,context,{expectedRevision:command.expectedRevision,event:base});
  const next={schemaVersion:1,owner,council,propositions:x.propositions,submissions};inspectIndependent(next,owner);return next;
}
export function readIndependentCouncil(state,owner,context,actor,at){
  const {s,ordered,revealed,propositions}=inspectIndependent(state,owner);
  const v=readAgentCouncil(state.council,owner,context,actor,at);
  const canReadPeers=!['CANCELLED','EXPIRED'].includes(v.phase)&&(actor==='cto'||v.ownAttendance==='JOINED');
  const opinions=ordered.filter(x=>x.actor===actor||canReadPeers&&revealed.has(x.round)&&x.opinion.recipients.includes(actor)).map(x=>{
    const {recipients,...o}=x.opinion;
    return {round:x.round,agentId:x.actor,...o, ...(x.actor===actor?{recipients:[...recipients]}:{}),assumptionIds:[...o.assumptionIds],evidenceIds:[...o.evidenceIds],revealed:revealed.has(x.round),provenance:'DECLARED_OPINION',referencesVerified:false};
  });
  // Hide disposition aggregates from the facilitator even after reveal;
  // only explicitly addressed opinions are visible. Quorum is procedural.
  const agenda=v.agenda.map(a=>{
    const propositionId=propositions.find(p=>p.agendaId===a.id).propositionId;
    if(actor!=='cto')return {...a,propositionId};
    const {counts,...rest}=a;return {...rest,propositionId,counts:{joined:counts.joined,quorum:counts.quorum,responded:counts.responded}};
  });
  return {...v,agenda,opinions,sealedRound:!revealed.has(s.round),logicalSeparation:true,cryptographicallySealed:false,modelIndependenceVerified:false,referencesVerified:false,opinionsGenerated:false,consensusEstablished:false};
}
