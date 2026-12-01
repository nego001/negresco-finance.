import {readAgentContext} from './agent-context-v1.mjs';
import {readOrchestration} from './agent-orchestrator-v1.mjs';
import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';
import {verifyFinancialEvidenceFixture,describeFinancialTools} from './agent-financial-tool-gateway-v1.mjs';

// AI-05.2C: local investigation of explicitly testable numeric predicates.
// Reproduced calculations support predicates, not real-world causal inference.
// Host-only journal; no identity authentication, dispatch or persistent storage.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const taskId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const key=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.]{0,95}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const time=x=>rev(x)&&x<=4102444800000;
const day=x=>new Date(x).toISOString().slice(0,10);
const eqv=(a,b)=>a.context===b.context&&a.longTerm===b.longTerm&&a.financial===b.financial;
function versions(v){check(exact(v,['context','longTerm','financial'])&&rev(v.context)&&rev(v.longTerm)&&rev(v.financial),'invalid versions');return {...v};}
function list(a,max,fn){check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid array');const o=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid array slot');o.push(fn(a[i]));}return o;}
function unique(a,fn){check(new Set(a.map(fn)).size===a.length,'duplicate item');return a;}
const gaps=['MISSING_RECORDS','MISSING_ASSUMPTION','INCONSISTENT_DATA','UNAVAILABLE_TOOL','INSUFFICIENT_HORIZON'];
function config(c){
  check(exact(c,['caseId','planId','sessionId','objectiveId','hypotheses','maxDurationMs'])&&[c.caseId,c.planId,c.sessionId,c.objectiveId].every(id)&&rev(c.maxDurationMs)&&c.maxDurationMs>=1000&&c.maxDurationMs<=1800000,'invalid case config');
  const hypotheses=unique(list(c.hypotheses,8,h=>{
    check(exact(h,['id','agentId','taskId','toolId','factKey','unit','operator','threshold'])&&id(h.id)&&id(h.agentId)&&taskId(h.taskId)&&h.taskId.split(':')[0]===c.objectiveId&&id(h.toolId)&&key(h.factKey)&&['BRL_CENTS','COUNT'].includes(h.unit)&&['LT','LTE','EQ','GTE','GT'].includes(h.operator)&&Number.isSafeInteger(h.threshold)&&(h.unit!=='COUNT'||h.threshold>=0),'invalid hypothesis');
    return {...h};
  }),h=>h.id);
  check(hypotheses.length>=2&&new Set(hypotheses.map(h=>JSON.stringify([h.taskId,h.toolId,h.factKey,h.unit,h.operator,h.threshold]))).size===hypotheses.length,'need distinct hypotheses');
  return {...c,hypotheses};
}
function epoch(e){check(exact(e,['generation','versions','at'])&&rev(e.generation)&&e.generation>=1&&e.generation<=8&&time(e.at),'invalid case epoch');return {...e,versions:versions(e.versions)};}
function source(c,owner,b,at){
  check(exact(b,['owner','orchestration','contextState','currentVersions','observedAt','bindings','evidence'])&&b.owner===owner&&b.observedAt===at&&time(at),'invalid source bundle');
  for(const k of ['bindings','evidence'])list(b[k],32,x=>x);
  const v=versions(b.currentVersions),o=readOrchestration(b.orchestration,owner,at);
  check(o.planId===c.planId&&o.sessionId===c.sessionId&&eqv(o.versions,v)&&!['EXPIRED','CANCELLED'].includes(o.status),'source unavailable');
  let q=b.orchestration.initialRequest;
  for(const e of b.orchestration.events)if(e.action==='REPLAN')q=e.request;
  const p=buildCognitivePlan(q),ctx=readAgentContext(b.contextState,owner,day(at));
  const s=ctx.sessions.find(s=>s.id===c.sessionId);
  check(day(at)===p.asOf&&ctx.revision===v.context&&s?.mode==='TEAM'&&s.status==='ACTIVE'&&s.agentIds.includes('cto')&&p.request.objectives.some(o=>o.id===c.objectiveId),'case context unavailable');
  for(const h of c.hypotheses){
    const t=p.tasks.find(t=>t.id===h.taskId);
    check(s.agentIds.includes(h.agentId)&&t?.agentId===h.agentId&&describeFinancialTools().some(d=>d.toolId===h.toolId&&d.agentId===h.agentId&&d.scope===t.scope&&d.intents.includes(t.intent)),'hypothesis task/tool mismatch');
  }
  return {generation:o.generation,versions:v,at};
}
function event(e){
  const f={LINK:['hypothesisId','evidenceId'],UNLINK:['hypothesisId','evidenceId'],GAP:['hypothesisId','gapId','reason'],RESOLVE_GAP:['hypothesisId','gapId'],CLOSE:['outcome'],REOPEN:['epoch']};
  check(plain(e)&&data(e,'action')&&typeof e.action==='string'&&own(f,e.action)&&exact(e,['action','eventId','actor','at',...f[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at),'invalid case event');
  if(own(e,'hypothesisId'))check(id(e.hypothesisId),'invalid hypothesis reference');
  if(own(e,'evidenceId'))check(id(e.evidenceId),'invalid evidence reference');
  if(own(e,'gapId'))check(id(e.gapId),'invalid gap reference');
  return e;
}
function apply(s,e){
  event(e);check(e.at>=s.lastAt&&!s.ids.has(e.eventId),'duplicate or nonmonotonic event');
  if(e.action==='REOPEN'){
    const n=epoch(e.epoch),v=s.epoch.versions;
    check(e.actor==='cto'&&e.at===n.at&&n.generation>s.epoch.generation&&n.versions.context>=v.context&&n.versions.longTerm>=v.longTerm&&n.versions.financial>=v.financial,'reopen needs newer generation');
    s.epoch=n;s.closed=null;s.rows.forEach(r=>{r.links=[];r.gaps=[];});
  }else{
    check(!s.closed&&e.at<s.epoch.at+s.c.maxDurationMs,'case closed or expired');
    if(e.action==='CLOSE'){
      check(e.actor==='cto'&&['REVIEWED','INCONCLUSIVE'].includes(e.outcome),'invalid closure');s.closed=e.outcome;
    }else{
      const r=s.rows.find(r=>r.h.id===e.hypothesisId);
      check(r&&e.actor===r.h.agentId,'hypothesis author required');
      if(e.action==='LINK'){check(r.links.length===0,'one current result per hypothesis; unlink before replacing');r.links.push(e.evidenceId);}
      else if(e.action==='UNLINK'){check(r.links.includes(e.evidenceId),'unknown link');r.links=r.links.filter(x=>x!==e.evidenceId);}
      else if(e.action==='GAP'){check(gaps.includes(e.reason)&&r.gaps.length<8&&!s.gapIds.has(e.gapId),'invalid or reused gap');s.gapIds.add(e.gapId);r.gaps.push({id:e.gapId,reason:e.reason,resolved:false});}
      else {const g=r.gaps.find(g=>g.id===e.gapId);check(g&&!g.resolved,'unknown or resolved gap');g.resolved=true;}
    }
  }
  s.ids.add(e.eventId);s.lastAt=e.at;
}
function replay(state,owner){
  check(exact(state,['schemaVersion','owner','config','initialEpoch','revision','events'])&&state.schemaVersion===1&&id(owner)&&state.owner===owner,'invalid case state');
  const c=config(state.config),e=epoch(state.initialEpoch),s={c,epoch:e,rows:c.hypotheses.map(h=>({h,links:[],gaps:[]})),lastAt:e.at,closed:null,ids:new Set(),gapIds:new Set()};
  const events=list(state.events,256,event);check(state.revision===events.length,'invalid case revision');for(const e of events)apply(s,e);return s;
}
function compare(op,x,y){return op==='LT'?x<y:op==='LTE'?x<=y:op==='EQ'?x===y:op==='GTE'?x>=y:x>y;}
function evaluate(r,s,b){
  let support=0,against=0,unavailable=0;
  for(const evidenceId of r.links){
    const v=verifyFinancialEvidenceFixture(b,{taskId:r.h.taskId,evidenceId});
    const e=v.evidence,f=e?.result?.facts.find(f=>f.key===r.h.factKey&&f.unit===r.h.unit);
    if(v.status!=='RECALCULATION_MATCH'||e.binding.generation!==s.epoch.generation||e.binding.agentId!==r.h.agentId||e.result.toolId!==r.h.toolId||!Number.isSafeInteger(f?.value)){unavailable++;continue;}
    if(compare(r.h.operator,f.value,r.h.threshold))support++;else against++;
  }
  const unresolved=r.gaps.filter(g=>!g.resolved).length;
  return {hypothesisId:r.h.id,agentId:r.h.agentId,predicate:{taskId:r.h.taskId,toolId:r.h.toolId,factKey:r.h.factKey,unit:r.h.unit,operator:r.h.operator,threshold:r.h.threshold},status:unavailable||unresolved?'INSUFFICIENT':support&&against?'CONFLICTING':support?'PREDICATE_SUPPORTED':against?'PREDICATE_NOT_SUPPORTED':'UNTESTED',support,against,unavailable,unresolvedGaps:unresolved};
}
function current(s,owner,b,at){
  check(time(at)&&at>=s.lastAt,'invalid observation time');
  const e=source(s.c,owner,b,at);
  check(e.generation===s.epoch.generation&&eqv(e.versions,s.epoch.versions),'case needs reopening');return e;
}
const determinate=x=>['PREDICATE_SUPPORTED','PREDICATE_NOT_SUPPORTED'].includes(x.status);
export function createInvestigationCase(owner,c,b,at){
  check(id(owner),'invalid owner');const normalized=config(c),e=source(normalized,owner,b,at);
  return {schemaVersion:1,owner,config:normalized,initialEpoch:e,revision:0,events:[]};
}
export function changeInvestigationCase(state,owner,b,command){
  const s=replay(state,owner);
  check(exact(command,['expectedRevision','event'])&&command.expectedRevision===state.revision&&state.events.length<256,'stale case revision');
  const e=event(command.event);
  if(e.action==='REOPEN'){
    const n=source(s.c,owner,b,e.at);
    check(exact(e.epoch,['generation','versions','at'])&&e.epoch.generation===n.generation&&eqv(versions(e.epoch.versions),n.versions)&&e.epoch.at===n.at,'reopen source mismatch');
  }else current(s,owner,b,e.at);
  if(e.action==='CLOSE'&&e.outcome==='REVIEWED')check(s.rows.map(r=>evaluate(r,s,b)).every(determinate),'unresolved hypotheses');
  apply(s,e);
  if(e.action==='LINK'){
    const r=s.rows.find(r=>r.h.id===e.hypothesisId),result=evaluate({...r,links:[e.evidenceId]},s,b);
    check(result.unavailable===0,'unreproduced or mismatched evidence');
  }
  return {schemaVersion:1,owner,config:s.c,initialEpoch:epoch(state.initialEpoch),revision:state.revision+1,events:[...state.events.map(e=>e.action==='REOPEN'?{...e,epoch:epoch(e.epoch)}:{...e}),e.action==='REOPEN'?{...e,epoch:epoch(e.epoch)}:{...e}]};
}
export function readInvestigationCase(state,owner,b,actor,at){
  const s=replay(state,owner);current(s,owner,b,at);
  check(actor==='cto'||s.rows.some(r=>r.h.agentId===actor),'case reader unavailable');
  const rows=s.rows.filter(r=>actor==='cto'||r.h.agentId===actor);
  const results=rows.map(r=>({...evaluate(r,s,b),gaps:r.gaps.map(g=>({...g}))}));
  const all=actor==='cto'&&results.every(determinate);
  const status=actor!=='cto'?'PARTICIPANT_VIEW':s.closed==='REVIEWED'&&!all?'REVIEW_INVALIDATED':s.closed?'CLOSED_'+s.closed:at>=s.epoch.at+s.c.maxDurationMs?'EXPIRED':'OPEN';
  return {schemaVersion:1,caseId:s.c.caseId,generation:s.epoch.generation,actor,status,asOf:at,hypotheses:results,reviewReady:all&&!s.closed&&at<s.epoch.at+s.c.maxDurationMs,causalityEstablished:false,independentAlgorithm:false,fixtureOnly:true,identityVerified:false,authorizationGranted:false,executed:false,persisted:false};
}
