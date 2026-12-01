import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';
import {createTaskNegotiation,changeTaskNegotiation,readTaskNegotiation} from './agent-task-negotiation-v1.mjs';
import {createOrchestration,changeOrchestration,readOrchestration} from './agent-orchestrator-v1.mjs';
import {describeFinancialTools,verifyFinancialEvidenceFixture} from './agent-financial-tool-gateway-v1.mjs';

// AI-05.2B: guarded local coordination adapter, not production authority.
// Legacy contracts remain callable separately; a trusted host must enforce
// this boundary, current snapshots, atomic revisions and actor authentication.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const time=x=>rev(x)&&x<=4102444800000;
const day=x=>new Date(x).toISOString().slice(0,10);
function copy(x,depth=0,budget={left:40000}){
  check(depth<=20&&--budget.left>=0,'state complexity limit');
  if(x===null||typeof x==='boolean'||typeof x==='string'||Number.isSafeInteger(x))return x;
  if(Array.isArray(x)){
    check(x.length<=4096&&Reflect.ownKeys(x).length===x.length+1,'invalid array');
    const a=[];for(let i=0;i<x.length;i++){check(data(x,String(i)),'invalid slot');a.push(copy(x[i],depth+1,budget));}return a;
  }
  check(plain(x),'invalid data object');const o={};
  for(const k of Reflect.ownKeys(x)){check(typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_]*$/.test(k)&&!['constructor','prototype','toJSON'].includes(k)&&data(x,k),'invalid data field');o[k]=copy(x[k],depth+1,budget);}
  return o;
}
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&Reflect.ownKeys(a).length===a.length+1&&b.every((v,i)=>data(a,String(i))&&same(a[i],v));
  return exact(a,Object.keys(b))&&Object.keys(b).every(k=>same(a[k],b[k]));
}
function versions(v){
  check(exact(v,['context','longTerm','financial'])&&rev(v.context)&&rev(v.longTerm)&&(v.financial===null||rev(v.financial)),'invalid source versions');return {...v};
}
function inspect(state,owner,at){
  const s=copy(state);
  check(exact(s,['schemaVersion','owner','revision','orchestration','negotiation','generation','epochBaseRevision','lastAt','financialFloor'])&&s.schemaVersion===1&&s.owner===owner&&rev(s.revision)&&rev(s.epochBaseRevision)&&time(s.lastAt)&&time(at)&&at>=s.lastAt&&(s.financialFloor===null||rev(s.financialFloor)),'invalid coordinated state');
  const o=readOrchestration(s.orchestration,owner,at);
  let request=s.orchestration.initialRequest,anchor=s.orchestration.createdAt,floor=s.orchestration.initialVersions.financial;
  for(const e of s.orchestration.events)if(e.action==='REPLAN'){request=e.request;anchor=e.at;if(e.versions.financial!==null){check(floor===null||e.versions.financial>=floor,'financial rollback');floor=e.versions.financial;}}
  const plan=buildCognitivePlan(request);
  const n=s.negotiation;
  check(s.generation===o.generation&&n.owner===owner&&n.createdAt===anchor&&n.contextRevision===o.versions.context&&same(n.request,plan.request)&&s.financialFloor===floor&&s.revision===s.epochBaseRevision+s.orchestration.revision+n.revision,'generation binding mismatch');
  check(s.lastAt===Math.max(s.orchestration.createdAt,s.orchestration.events.at(-1)?.at??0,n.createdAt,n.events.at(-1)?.at??0),'invalid observation anchor');
  return {s,o,plan};
}
function negotiationView(x,context,at){
  check(day(at)===x.plan.asOf,'plan date changed; replan required');
  return readTaskNegotiation(x.s.negotiation,x.s.owner,context,'cto',at);
}
function toolAvailable(task){
  return describeFinancialTools().some(t=>t.agentId===task.agentId&&t.scope===task.scope&&t.intents.includes(task.intent));
}
function proofBundle(proofs,owner,orchestration,context,v,at){
  check(exact(proofs,['bindings','evidence'])&&['bindings','evidence'].every(k=>Array.isArray(proofs[k])&&proofs[k].length<=32&&Reflect.ownKeys(proofs[k]).length===proofs[k].length+1&&Array.from({length:proofs[k].length},(_,i)=>data(proofs[k],String(i))).every(Boolean)),'invalid evidence input');
  return {owner,orchestration,contextState:context,currentVersions:v,observedAt:at,bindings:proofs.bindings,evidence:proofs.evidence};
}
function reproduced(bundle,task){
  return bundle.currentVersions.financial!==null&&task?.status==='REPORTED_SUCCESS'&&verifyFinancialEvidenceFixture(bundle,{taskId:task.id,evidenceId:task.evidenceId}).status==='RECALCULATION_MATCH';
}
function agreement(n,t){
  return n.negotiatedCandidateIds.includes(t.id)?n.tasks.find(r=>r.taskId===t.id):null;
}
function eligibleStart(x,n,t,bundle){
  const spec=x.plan.tasks.find(r=>r.id===t.id),a=agreement(n,t);
  return bundle.currentVersions.financial!==null&&!!a&&toolAvailable(spec)&&['READY','RETRY_PENDING'].includes(t.status)&&
    (t.attempts+1)*spec.estimatedUnits<=a.units&&x.o.usedEstimatedUnits+spec.estimatedUnits<=x.o.maxLifetimeUnits&&
    spec.dependencies.every(d=>reproduced(bundle,x.o.tasks.find(r=>r.id===d)));
}
export function createCoordinatedRun(request,context,v,orchestrationPolicy,negotiationPolicy,at){
  check(time(at),'invalid creation time');const plan=buildCognitivePlan(request),vers=versions(v);
  check(day(at)===plan.asOf,'plan date mismatch');
  const orchestration=createOrchestration(plan.request,vers,orchestrationPolicy,at);
  const negotiation=createTaskNegotiation(plan.request,context,vers.context,negotiationPolicy,at);
  return {schemaVersion:1,owner:plan.userId,revision:0,orchestration,negotiation,generation:1,epochBaseRevision:0,lastAt:at,financialFloor:vers.financial};
}
export function changeCoordinatedRun(state,owner,context,currentVersions,command,proofs={bindings:[],evidence:[]}){
  check(plain(command)&&data(command,'action')&&data(command,'event')&&plain(command.event)&&data(command.event,'at'),'invalid coordination command');
  const kind=command.action,e=copy(command.event),v=versions(currentVersions),x=inspect(state,owner,e.at),{s,o,plan}=x;
  check(exact(command,kind==='REPLAN'?['action','expectedRevision','actor','event','negotiationPolicy']:['action','expectedRevision','actor','event'])&&command.expectedRevision===s.revision&&rev(s.revision+1),'stale coordination revision');
  let orchestration=s.orchestration,negotiation=s.negotiation,base=s.epochBaseRevision,generation=s.generation,floor=s.financialFloor;
  const applyOrch=()=>changeOrchestration(orchestration,owner,{expectedRevision:orchestration.revision,event:e});
  if(kind==='REPLAN'){
    check(command.actor==='cto'&&e.action==='REPLAN'&&e.at>s.lastAt&&same(e.versions,v)&&day(e.at)===e.request?.asOf,'invalid replan binding');
    check(v.context>=o.versions.context&&v.longTerm>=o.versions.longTerm&&(v.financial===null||floor===null||v.financial>=floor),'source rollback');
    // Replanning is explicit. No silent rewriting of user parameters or new DAG.
    orchestration=applyOrch();
    negotiation=createTaskNegotiation(e.request,context,v.context,command.negotiationPolicy,e.at);
    base+=s.negotiation.revision;generation++;if(v.financial!==null)floor=v.financial;
  }else if(kind==='ORCHESTRATE'&&e.action==='CANCEL'){
    check(command.actor==='cto','coordinator required');
    // Cancellation remains possible after context revocation; no data read.
    orchestration=applyOrch();
  }else{
    check(same(v,o.versions)&&!['EXPIRED','CANCELLED'].includes(o.status),'stale or terminal coordinated run');
    const n=negotiationView(x,context,e.at);
    if(kind==='NEGOTIATE'){
      check(command.actor===e.actor&&o.status!=='ALL_RESULTS_REPORTED','invalid negotiation actor or completed run');
      negotiation=changeTaskNegotiation(negotiation,owner,context,{expectedRevision:negotiation.revision,event:e});
    }else{
      check(kind==='ORCHESTRATE'&&['START','REPORT','TICK','PAUSE','RESUME'].includes(e.action),'unsupported coordination action');
      const t=o.tasks.find(t=>t.id===e.taskId);
      if(e.action==='START'){
        check(command.actor==='cto'&&t&&same(e.versions,v),'invalid start binding');
        check(o.status!=='PAUSED'&&eligibleStart(x,n,t,proofBundle(proofs,owner,orchestration,context,v,e.at)),'agreement, budget, tool or evidence gate');
        const active=o.tasks.filter(r=>r.status==='ACTIVE_ATTEMPT').length;
        check(active<plan.request.limits.maxParallel,'parallel limit');
      }else if(e.action==='REPORT'){
        check(t&&command.actor===t.agentId&&same(e.versions,v)&&t.status==='ACTIVE_ATTEMPT'&&agreement(n,t),'report without current agreement');
      }else check(command.actor==='cto','coordinator required');
      orchestration=applyOrch();
      if(e.action==='REPORT'&&e.outcome==='SUCCESS'){
        const next=readOrchestration(orchestration,owner,e.at);
        check(reproduced(proofBundle(proofs,owner,orchestration,context,v,e.at),next.tasks.find(r=>r.id===t.id)),'success evidence not reproduced');
      }
    }
  }
  const next={schemaVersion:1,owner,revision:s.revision+1,orchestration,negotiation,generation,epochBaseRevision:base,lastAt:e.at,financialFloor:floor};
  inspect(next,owner,e.at);return next;
}
export function readCoordinatedRun(state,owner,context,currentVersions,at,proofs={bindings:[],evidence:[]}){
  const x=inspect(state,owner,at),v=versions(currentVersions),{s,o,plan}=x;
  check(same(v,o.versions),'source versions changed; replan required');
  const n=negotiationView(x,context,at),bundle=proofBundle(proofs,owner,s.orchestration,context,v,at);
  const terminal=['CANCELLED','EXPIRED'].includes(o.status);
  const verified=terminal?[]:o.tasks.filter(t=>reproduced(bundle,t)).map(t=>t.id);
  const capacity=Math.max(0,plan.request.limits.maxParallel-o.tasks.filter(t=>t.status==='ACTIVE_ATTEMPT').length);
  const candidates=terminal||o.status==='PAUSED'?[]:o.tasks.filter(t=>eligibleStart(x,n,t,bundle)).slice(0,capacity).map(t=>t.id);
  return {schemaVersion:1,revision:s.revision,generation:s.generation,planId:o.planId,status:o.status,asOf:at,
    tasks:o.tasks.map(t=>({taskId:t.id,agentId:t.agentId,orchestrationStatus:t.status,agreementStatus:n.tasks.find(r=>r.taskId===t.id)?.status??'BLOCKED',recalculationMatched:verified.includes(t.id)})),
    logicalStartCandidates:candidates,reproducedTaskIds:verified,usedEstimatedUnits:o.usedEstimatedUnits,maxLifetimeUnits:o.maxLifetimeUnits,
    fixtureOnly:true,identityVerified:false,independentAlgorithm:false,authorizationGranted:false,executed:false,dispatched:false,persisted:false};
}
