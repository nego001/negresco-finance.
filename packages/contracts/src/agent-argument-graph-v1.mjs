import {readIndependentCouncil} from './agent-council-v1.mjs';

// AI-05.4A: one shared-audience, one-agenda, one-round argument graph.
// Journal and council snapshot are host-only. References are declarations,
// not resolved evidence, independent reasoning or established causal facts.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const time=x=>int(x,0,4102444800000);
function list(a,max,fn){check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid list');const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid slot');out.push(fn(a[i]));}return out;}
function copy(x,d=0,b={left:100000}){
  check(d<=16&&--b.left>=0,'complexity limit');
  if(x===null||typeof x==='boolean'||Number.isSafeInteger(x)||typeof x==='string'&&x.length<=256)return x;
  if(Array.isArray(x))return list(x,1024,v=>copy(v,d+1,b));
  check(plain(x),'invalid object');const o={};for(const k of Reflect.ownKeys(x)){check(typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_]*$/.test(k)&&!['constructor','prototype','toJSON'].includes(k)&&data(x,k),'invalid field');o[k]=copy(x[k],d+1,b);}return o;
}
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>same(a[i],v));
  return exact(a,Object.keys(b))&&Object.keys(b).every(k=>same(a[k],b[k]));
}
function config(c){
  check(exact(c,['graphId','agendaId','audience','maxNodes','maxEdges'])&&id(c.graphId)&&id(c.agendaId)&&int(c.maxNodes,1,128)&&int(c.maxEdges,1,512),'invalid graph config');
  const audience=list(c.audience,17,x=>{check(id(x),'invalid audience');return x;}).sort();
  check(audience.length>=2&&new Set(audience).size===audience.length,'invalid audience');return {...c,audience};
}
function scope(owner,c,council,context,at){
  check(id(owner)&&time(at),'invalid owner or time');
  const views=c.audience.map(actor=>readIndependentCouncil(council,owner,context,actor,at));
  check(views.every(v=>v.phase==='CROSS_REVIEW'&&!v.sealedRound&&v.agenda.some(a=>a.id===c.agendaId)&&(v.actor==='cto'||v.ownAttendance==='JOINED')),'graph requires revealed shared agenda');
  const first=views[0],propositionId=first.agenda.find(a=>a.id===c.agendaId).propositionId;
  check(views.every(v=>v.round===first.round&&v.agenda.find(a=>a.id===c.agendaId).propositionId===propositionId),'agenda mismatch');
  const anchors=first.opinions.filter(o=>o.revealed&&o.round===first.round&&o.agendaId===c.agendaId&&views.every(v=>v.opinions.some(x=>x.id===o.id&&x.revealed)));
  return {round:first.round,propositionId,councilId:first.councilId,anchors:anchors.map(o=>({id:o.id,agentId:o.agentId,position:o.position,assumptionIds:[...o.assumptionIds],evidenceIds:[...o.evidenceIds],alternativeId:o.alternativeId}))};
}
const kinds=['CLAIM','EVIDENCE','PREMISE','HYPOTHESIS','ALTERNATIVE','OBJECTION','RESPONSE','REVISION'];
const relations=['SUPPORTS','CONTRADICTS','LIMITS','DEPENDS_ON','SUPERSEDES'];
function shape(e){
  const fields={ADD:['node'],RETRACT:['nodeId','reason']};
  check(plain(e)&&data(e,'action')&&typeof e.action==='string'&&own(fields,e.action)&&exact(e,['action','eventId','actor','at',...fields[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at),'invalid argument event');return e;
}
function statuses(s){
  const map=new Map();
  for(const n of s.nodes.values()){
    const status=s.withdrawn.has(n.id)?'RETRACTED':s.replaced.has(n.id)?'SUPERSEDED':n.links.some(l=>l.relation==='DEPENDS_ON'&&map.get(l.targetId)!=='ACTIVE')?'DEPENDENCY_INACTIVE':'ACTIVE';
    map.set(n.id,status);
  }return map;
}
function apply(s,e){
  shape(e);check(e.at>=s.lastAt&&e.at<s.endsAt&&!s.ids.has(e.eventId)&&s.c.audience.includes(e.actor),'invalid graph event time or actor');
  const current=statuses(s);
  if(e.action==='RETRACT'){
    check(id(e.nodeId)&&['ERROR','STALE_REFERENCE','REVISED_POSITION','INSUFFICIENT_SUPPORT'].includes(e.reason)&&s.nodes.get(e.nodeId)?.author===e.actor&&current.get(e.nodeId)==='ACTIVE','retraction requires own active node');
    s.withdrawn.add(e.nodeId);
  }else{
    const n=e.node;
    check(exact(n,['id','kind','opinionId','referenceId','links'])&&id(n.id)&&kinds.includes(n.kind)&&id(n.opinionId)&&id(n.referenceId)&&!s.nodes.has(n.id)&&s.nodes.size<s.c.maxNodes,'invalid argument node');
    const a=s.binding.anchors.find(a=>a.id===n.opinionId);
    check(a&&!['ABSTAIN','NEED_DATA'].includes(a.position)&&(a.agentId===e.actor||e.actor==='cto'&&['OBJECTION','RESPONSE'].includes(n.kind)),'opinion anchor not available to author');
    if(n.kind==='EVIDENCE')check(a.evidenceIds.includes(n.referenceId),'evidence reference outside opinion');
    if(n.kind==='PREMISE')check(a.assumptionIds.includes(n.referenceId),'premise reference outside opinion');
    if(n.kind==='ALTERNATIVE')check(a.alternativeId===n.referenceId,'alternative reference outside opinion');
    const links=list(n.links,8,l=>{
      check(exact(l,['relation','targetId'])&&relations.includes(l.relation)&&id(l.targetId)&&current.get(l.targetId)==='ACTIVE','unknown, future or inactive target');
      return {...l};
    });
    check(new Set(links.map(l=>l.relation+':'+l.targetId)).size===links.length&&s.edges+links.length<=s.c.maxEdges,'duplicate or excessive edges');
    const replacements=links.filter(l=>l.relation==='SUPERSEDES');
    check(n.kind==='REVISION'?replacements.length===1:replacements.length===0,'invalid replacement relation');
    if(n.kind==='REVISION'){
      const old=s.nodes.get(replacements[0].targetId);
      check(old.author===e.actor&&old.opinionId===n.opinionId&&!links.some(l=>l.relation==='DEPENDS_ON'&&l.targetId===old.id),'revision must replace own node without depending on it');
      const seen=new Map();
      const dependsOnOld=target=>{if(seen.has(target))return seen.get(target);const result=target===old.id||s.nodes.get(target).links.some(l=>l.relation==='DEPENDS_ON'&&dependsOnOld(l.targetId));seen.set(target,result);return result;};
      check(!links.some(l=>l.relation==='DEPENDS_ON'&&dependsOnOld(l.targetId)),'revision cannot depend on replaced ancestry');
      s.replaced.add(old.id);
    }
    if(n.kind==='OBJECTION')check(links.some(l=>['CONTRADICTS','LIMITS'].includes(l.relation)),'objection needs a contested node');
    if(n.kind==='RESPONSE')check(links.some(l=>s.nodes.get(l.targetId).kind==='OBJECTION'&&['SUPPORTS','CONTRADICTS','LIMITS'].includes(l.relation)),'response needs an objection');
    // All links point to earlier nodes, making the entire directed graph acyclic.
    s.nodes.set(n.id,{...n,author:e.actor,links});s.edges+=links.length;
  }
  s.ids.add(e.eventId);s.lastAt=e.at;
}
function inspect(state,owner,council,context,at){
  const x=copy(state);
  check(exact(x,['schemaVersion','owner','config','councilSnapshot','binding','createdAt','revision','events'])&&x.schemaVersion===1&&x.owner===owner&&time(x.createdAt)&&time(at)&&at>=x.createdAt,'invalid graph state');
  const c=config(x.config);
  check(same(copy(council),x.councilSnapshot),'council snapshot changed; new graph required');
  check(x.createdAt>=(council.council.events.at(-1)?.at??council.council.createdAt),'graph predates council reveal');
  const binding=scope(owner,c,council,context,at);
  check(same(binding,x.binding),'graph binding changed');
  const s={c,binding,nodes:new Map(),withdrawn:new Set(),replaced:new Set(),edges:0,ids:new Set(),lastAt:x.createdAt,endsAt:council.council.createdAt+council.council.config.maxDurationMs};
  const events=list(x.events,256,shape);check(x.revision===events.length,'invalid graph revision');
  for(const e of events)apply(s,e);
  check(at>=s.lastAt,'observation before journal');return {x,s};
}
export function createArgumentGraph(owner,council,context,c,at){
  const normalized=config(c),binding=scope(owner,normalized,council,context,at);
  check(binding.anchors.some(a=>!['ABSTAIN','NEED_DATA'].includes(a.position)),'no shared substantive opinion');
  return {schemaVersion:1,owner,config:normalized,councilSnapshot:copy(council),binding,createdAt:at,revision:0,events:[]};
}
export function changeArgumentGraph(state,owner,council,context,command){
  check(exact(command,['expectedRevision','event']),'invalid graph command');const e=shape(copy(command.event)),{x,s}=inspect(state,owner,council,context,e.at);
  check(command.expectedRevision===x.revision&&x.events.length<256,'stale revision or journal limit');
  apply(s,e);return {...x,revision:x.revision+1,events:[...x.events,e]};
}
export function readArgumentGraph(state,owner,council,context,actor,at){
  const {x,s}=inspect(state,owner,council,context,at);check(s.c.audience.includes(actor),'outside graph audience');
  const status=statuses(s),nodes=[...s.nodes.values()].map(n=>({...n,links:n.links.map(l=>({...l})),status:status.get(n.id),referenceVerified:false}));
  const edges=nodes.flatMap(n=>n.links.map(l=>({sourceId:n.id,...l,active:status.get(n.id)==='ACTIVE'&&status.get(l.targetId)==='ACTIVE'})));
  return {schemaVersion:1,graphId:s.c.graphId,councilId:s.binding.councilId,agendaId:s.c.agendaId,round:s.binding.round,propositionId:s.binding.propositionId,actor,revision:x.revision,nodes,edges,activeNodeIds:nodes.filter(n=>n.status==='ACTIVE').map(n=>n.id),activeContradictions:edges.filter(e=>e.active&&e.relation==='CONTRADICTS').map(e=>({sourceId:e.sourceId,targetId:e.targetId})),fixtureOnly:true,identityVerified:false,referencesVerified:false,causalityEstablished:false,consensusEstablished:false,authorizationGranted:false,executed:false,persisted:false};
}


// AI-05.4C: adversarial review of a fixed, already revealed graph snapshot.
// Challenges are procedural records, not verified objections or voting.
// All audience members see the same declared review; raw state is host-only.
const challengeReasons=['MISSING_EVIDENCE','METHOD','ASSUMPTION','RISK','SCOPE','NUMERIC_CONFLICT','LIMITATION'];
const resolutionCriteria=['RECALCULATE','CHECK_SOURCE','CLARIFY_ASSUMPTION','COMPARE_METHOD','REVIEW_SCOPE','EXPLAIN_LIMITATION'];
function reviewEvent(e){
  const fields={CHALLENGE:['challengeId','targetKind','targetId','opinionId','reason','criterion','referenceId'],REPLY:['challengeId','responseKind','referenceId'],ACCEPT_REPLY:['challengeId'],DISPUTE_REPLY:['challengeId','reason'],WITHDRAW_CHALLENGE:['challengeId','reason'],ESCALATE:['challengeId']};
  check(plain(e)&&data(e,'action')&&typeof e.action==='string'&&own(fields,e.action)&&exact(e,['action','eventId','actor','at',...fields[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at)&&id(e.challengeId),'invalid review event');return e;
}
function replayReview(x,g){
  const s={rows:new Map(),ids:new Set(),lastAt:x.createdAt};
  // Every active graph objection edge enters review automatically. No chair
  // discretion to omit an objection. Historical inactive edges remain in graph.
  for(const n of g.nodes){
    if(n.status!=='ACTIVE')continue;
    for(const l of n.links){
      if(l.relation!=='CONTRADICTS'&&!(n.kind==='OBJECTION'&&l.relation==='LIMITS'))continue;
      const target=g.nodes.find(t=>t.id===l.targetId);
      if(target?.status!=='ACTIVE')continue;
      const challengeId='graph:'+n.id+':'+l.relation+':'+target.id;
      s.rows.set(challengeId,{challengeId,challenger:n.author,respondent:target.author,targetKind:'NODE',targetId:target.id,opinionId:n.opinionId,reason:l.relation==='CONTRADICTS'?'METHOD':'LIMITATION',criterion:'EXPLAIN_LIMITATION',referenceId:n.referenceId,origin:'GRAPH_OBJECTION',status:'OPEN',replies:[],disputes:[],escalated:false});
    }
  }
  const apply=e=>{
    // Internal derived challenge identifiers are allowed as references but
    // cannot be minted by CHALLENGE or collide with user-supplied IDs.
    const derived=typeof e.challengeId==='string'&&e.challengeId.startsWith('graph:');
    if(derived){
      check(e.action!=='CHALLENGE'&&s.rows.has(e.challengeId),'invalid derived challenge');
      reviewEvent({...e,challengeId:'derived'});
    }else reviewEvent(e);
    check(e.at>=s.lastAt&&e.at<x.endsAt&&!s.ids.has(e.eventId)&&x.audience.includes(e.actor),'invalid review time or actor');
    if(e.action==='CHALLENGE'){
      check(!s.rows.has(e.challengeId)&&s.rows.size<x.maxChallenges&&['NODE','PROPOSITION'].includes(e.targetKind)&&id(e.targetId)&&id(e.opinionId)&&id(e.referenceId)&&challengeReasons.includes(e.reason)&&resolutionCriteria.includes(e.criterion),'invalid challenge');
      const anchor=x.anchors.find(a=>a.id===e.opinionId);
      check(anchor&&anchor.agentId===e.actor&&!['ABSTAIN','NEED_DATA'].includes(anchor.position),'challenger requires own shared substantive opinion');
      let respondent;
      if(e.targetKind==='PROPOSITION'){
        check(e.targetId===g.propositionId&&x.audience.includes('cto'),'proposition review requires facilitator');respondent='cto';
      }else{
        const target=g.nodes.find(n=>n.id===e.targetId);
        check(target?.status==='ACTIVE','target not active');respondent=target.author;
      }
      check(respondent!==e.actor&&x.audience.includes(respondent),'self challenge or respondent unavailable');
      check(![...s.rows.values()].some(r=>r.challenger===e.actor&&r.targetKind===e.targetKind&&r.targetId===e.targetId&&r.reason===e.reason&&!['WITHDRAWN','REPLY_ACCEPTED_DECLARED'].includes(r.status)),'duplicate open challenge');
      s.rows.set(e.challengeId,{challengeId:e.challengeId,challenger:e.actor,respondent,targetKind:e.targetKind,targetId:e.targetId,opinionId:e.opinionId,reason:e.reason,criterion:e.criterion,referenceId:e.referenceId,origin:'DECLARED_CHALLENGE',status:'OPEN',replies:[],disputes:[],escalated:false});
    }else{
      const r=s.rows.get(e.challengeId);
      check(r&&!['WITHDRAWN','REPLY_ACCEPTED_DECLARED'].includes(r.status),'challenge unavailable');
      if(e.action==='REPLY'){
        check(e.actor===r.respondent&&['OPEN','DISPUTED'].includes(r.status)&&r.replies.length<3&&['EXPLANATION','COUNTER_REFERENCE','CONCESSION','NEED_DATA'].includes(e.responseKind)&&id(e.referenceId),'invalid response');
        r.replies.push({actor:e.actor,responseKind:e.responseKind,referenceId:e.referenceId,at:e.at});r.status='REPLY_RECORDED';
      }else if(e.action==='ACCEPT_REPLY'){
        check(e.actor===r.challenger&&r.challenger!==r.respondent&&r.status==='REPLY_RECORDED'&&r.replies.at(-1).responseKind!=='NEED_DATA','only challenger may accept a substantive reply');
        r.status='REPLY_ACCEPTED_DECLARED';
      }else if(e.action==='DISPUTE_REPLY'){
        check(e.actor===r.challenger&&r.status==='REPLY_RECORDED'&&challengeReasons.includes(e.reason),'only challenger may dispute reply');
        r.disputes.push({reason:e.reason,at:e.at});r.status='DISPUTED';
      }else if(e.action==='WITHDRAW_CHALLENGE'){
        check(e.actor===r.challenger&&['REVISED_POSITION','ERROR','NO_LONGER_RELEVANT'].includes(e.reason),'only challenger may withdraw');
        r.status='WITHDRAWN';r.withdrawalReason=e.reason;
      }else{
        check(e.action==='ESCALATE'&&e.actor===r.challenger&&!r.escalated,'only challenger may escalate once');
        r.escalated=true;
      }
    }
    s.ids.add(e.eventId);s.lastAt=e.at;
  };
  check(s.rows.size<=x.maxChallenges,'graph objections exceed review budget');
  const events=list(x.events,256,e=>e);check(x.revision===events.length,'invalid review revision');for(const e of events)apply(e);
  return {...s,apply,getLastAt:()=>s.lastAt};
}
function reviewScope(owner,graph,council,context,at){
  const {x,s}=inspect(graph,owner,council,context,at);
  const g=readArgumentGraph(graph,owner,council,context,s.c.audience[0],at);
  // This is a shared-view subset, never an assertion of whole-council unanimity.
  const assigned=council.council.config.agenda.find(a=>a.id===g.agendaId).agentIds;
  const visible=s.binding.anchors.map(a=>({id:a.id,agentId:a.agentId,position:a.position}));
  return {g,audience:[...s.c.audience],anchors:visible,endsAt:s.endsAt,assignedCount:assigned.length,graphLastAt:s.lastAt,graphSnapshot:x};
}
function inspectReview(state,owner,graph,council,context,at){
  const x=copy(state);
  check(exact(x,['schemaVersion','owner','reviewId','graphSnapshot','audience','anchors','assignedCount','endsAt','maxChallenges','createdAt','revision','events'])&&x.schemaVersion===1&&x.owner===owner&&id(x.reviewId)&&int(x.maxChallenges,1,128)&&time(x.createdAt)&&time(at)&&at>=x.createdAt,'invalid review state');
  const v=reviewScope(owner,graph,council,context,at);
  check(same(x.graphSnapshot,v.graphSnapshot)&&same(x.audience,v.audience)&&same(x.anchors,v.anchors)&&x.assignedCount===v.assignedCount&&x.endsAt===v.endsAt&&x.createdAt>=v.graphLastAt,'review source changed; new review required');
  const s=replayReview(x,v.g);check(at>=s.getLastAt(),'observation before review journal');return {x,s,g:v.g};
}
export function createAdversarialReview(owner,graph,council,context,c,at){
  check(exact(c,['reviewId','maxChallenges'])&&id(c.reviewId)&&int(c.maxChallenges,1,128),'invalid review config');
  const v=reviewScope(owner,graph,council,context,at);
  const x={schemaVersion:1,owner,reviewId:c.reviewId,graphSnapshot:v.graphSnapshot,audience:v.audience,anchors:v.anchors,assignedCount:v.assignedCount,endsAt:v.endsAt,maxChallenges:c.maxChallenges,createdAt:at,revision:0,events:[]};
  replayReview(x,v.g);return x;
}
export function changeAdversarialReview(state,owner,graph,council,context,command){
  check(exact(command,['expectedRevision','event']),'invalid review command');const e=copy(command.event);
  check(plain(e)&&data(e,'at'),'invalid event');
  const {x,s}=inspectReview(state,owner,graph,council,context,e.at);
  check(command.expectedRevision===x.revision&&x.events.length<256,'stale revision or event limit');s.apply(e);
  return {...x,revision:x.revision+1,events:[...x.events,e]};
}
export function readAdversarialReview(state,owner,graph,council,context,actor,at){
  const {x,s,g}=inspectReview(state,owner,graph,council,context,at);
  check(x.audience.includes(actor),'outside review audience');
  const rows=[...s.rows.values()];
  const unresolved=rows.filter(r=>!['WITHDRAWN','REPLY_ACCEPTED_DECLARED'].includes(r.status));
  const positions=x.anchors.map(a=>({...a}));
  const substantive=positions.filter(a=>!['ABSTAIN','NEED_DATA'].includes(a.position));
  const counts=['SUPPORT','OPPOSE','CONDITIONAL','ALTERNATIVE'].map(position=>({position,count:substantive.filter(a=>a.position===position).length}));
  const minority=counts.filter(c=>c.count>0&&c.count*2<substantive.length).map(c=>c.position);
  const sharedPositionSummary=positions.length<x.assignedCount?'PARTIAL_SHARED_VIEW':!substantive.length?'NO_SUBSTANTIVE_POSITION':counts.filter(c=>c.count>0).length>1?'DECLARED_DIVERGENCE':positions.length!==substantive.length?'NON_POSITION_PRESENT':'SINGLE_DECLARED_POSITION';
  return {schemaVersion:1,reviewId:x.reviewId,graphId:g.graphId,round:g.round,propositionId:g.propositionId,actor,revision:x.revision,positions,minorityPositions:positions.filter(a=>minority.includes(a.position)),minorityScope:'SHARED_SUBSTANTIVE_POSITIONS_ONLY',sharedPositionSummary,
    challenges:rows.map(r=>copy(r)),unresolvedChallengeIds:unresolved.map(r=>r.challengeId),reviewStatus:unresolved.length?'UNRESOLVED_OBJECTIONS':'NO_OPEN_RECORDED_CHALLENGES',
    fixtureOnly:true,identityVerified:false,referencesVerified:false,resolutionVerified:false,consensusEstablished:false,decisionAuthorized:false,authorizationGranted:false,executed:false,persisted:false};
}
