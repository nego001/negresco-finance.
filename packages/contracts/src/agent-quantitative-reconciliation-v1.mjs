import {verifyFinancialEvidenceFixture} from './agent-financial-tool-gateway-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';
import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';

// AI-05.4B: host-local comparison of two reported numeric facts in one
// current synthetic run. No cross-run/date/FX normalization or real authority.
// Never average conflicting values or elevate a preferred author.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const taskId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const key=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.]{0,95}$/.test(x);
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&Reflect.ownKeys(a).length===a.length+1&&b.every((v,i)=>data(a,String(i))&&same(a[i],v));
  return exact(a,Object.keys(b))&&Object.keys(b).every(k=>same(a[k],b[k]));
}
function ref(r){
  check(exact(r,['taskId','evidenceId','factKey'])&&taskId(r.taskId)&&id(r.evidenceId)&&key(r.factKey),'invalid numeric reference');return {...r};
}
const assumptions=new Set(['cashFlowDays','forecastDecisions','includeGoalPlan','goalPlanMonths','monthlyGoalBudgetCents','auditPolicy','scenarios','scenarioDefinitions','policy']);
function diff(a,b){
  const fields=[...new Set([...Object.keys(a),...Object.keys(b)])].sort();
  return fields.filter(k=>own(a,k)!==own(b,k)||!same(a[k],b[k]));
}
export function reconcileQuantitativeFixture(bundle,request,grant){
  check(exact(request,['owner','actor','left','right'])&&id(request.owner)&&request.actor==='cto','invalid comparison request');
  const l=ref(request.left),r=ref(request.right);
  check(l.taskId!==r.taskId&&l.evidenceId!==r.evidenceId,'distinct results required');
  check(exact(bundle,['owner','orchestration','contextState','currentVersions','observedAt','bindings','evidence'])&&bundle.owner===request.owner,'invalid comparison bundle');
  const result=(status,reason,extra={})=>({schemaVersion:1,status,reason,left:null,right:null,delta:null,changedInputFields:[],changedAssumptionFields:[],parameterMismatch:false,chosenResult:null,...extra,
    fixtureOnly:true,identityVerified:false,authorizationGranted:false,independentAlgorithm:false,causalityEstablished:false,bankVerified:false,executed:false,persisted:false});
  check(exact(grant,['owner','actor','sessionId','planId','generation','contextRevision','longTermRevision','financialRevision','observedAt','left','right','consent'])&&grant.owner===request.owner&&grant.actor==='cto'&&grant.consent===true&&same(grant.left,l)&&same(grant.right,r)&&grant.observedAt===bundle.observedAt,'comparison consent binding required');
  const left=verifyFinancialEvidenceFixture(bundle,{taskId:l.taskId,evidenceId:l.evidenceId});
  const right=verifyFinancialEvidenceFixture(bundle,{taskId:r.taskId,evidenceId:r.evidenceId});
  if(left.status!=='RECALCULATION_MATCH'||right.status!=='RECALCULATION_MATCH')return result('EVIDENCE_UNAVAILABLE','RECALCULATION_REQUIRED');
  const a=left.evidence,b=right.evidence,ab=a.binding,bb=b.binding;
  check(grant.sessionId===ab.sessionId&&grant.planId===ab.planId&&grant.generation===ab.generation&&grant.contextRevision===ab.versions.context&&grant.longTermRevision===ab.versions.longTerm&&grant.financialRevision===ab.versions.financial&&ab.sessionId===bb.sessionId&&ab.planId===bb.planId&&ab.generation===bb.generation&&same(ab.versions,bb.versions),'comparison scope mismatch');
  const ctx=readAgentContext(bundle.contextState,request.owner,ab.asOf);
  check(ctx.revision===grant.contextRevision&&ctx.sessions.some(s=>s.id===grant.sessionId&&s.mode==='TEAM'&&s.status==='ACTIVE'&&['cto',ab.agentId,bb.agentId].every(x=>s.agentIds.includes(x))),'comparison session unavailable');
  const af=a.result.facts.find(f=>f.key===l.factKey),bf=b.result.facts.find(f=>f.key===r.factKey);
  if(!af||!bf||!['BRL_CENTS','COUNT'].includes(af.unit)||!['BRL_CENTS','COUNT'].includes(bf.unit)||!Number.isSafeInteger(af.value)||!Number.isSafeInteger(bf.value))return result('EVIDENCE_UNAVAILABLE','NUMERIC_FACT_REQUIRED');
  const as=a.result.source,bs=b.result.source;
  const project=(p,f)=>({taskId:p.taskId,evidenceId:p.binding.evidenceId,agentId:p.binding.agentId,toolId:p.result.toolId,factKey:f.key,value:f.value,unit:f.unit,currency:f.unit==='BRL_CENTS'?'BRL':null,asOf:p.binding.asOf,endInclusive:p.result.source.endInclusive,selector:p.result.source.selector,engine:p.result.source.engine,engineVersion:p.result.source.engineVersion,financialRevision:p.binding.versions.financial});
  const extra={left:project(a,af),right:project(b,bf)};
  if(af.unit!==bf.unit)return result('INCOMPARABLE','UNIT_MISMATCH',extra);
  if(a.result.toolId!==b.result.toolId||af.key!==bf.key||af.sourceField!==bf.sourceField||as.selector!==bs.selector)return result('INCOMPARABLE','METRIC_OR_SUBJECT_MISMATCH',extra);
  if(ab.asOf!==bb.asOf||as.asOf!==bs.asOf||as.endInclusive!==bs.endInclusive)return result('INCOMPARABLE','PERIOD_MISMATCH',extra);
  if(as.engine!==bs.engine||as.engineVersion!==bs.engineVersion)return result('INCOMPARABLE','METHOD_MISMATCH',extra);
  // Use exact input equality, not revision labels or arithmetic similarity.
  // Gateway replay has validated the ordinary bounded synthetic inputs.
  const ai=bundle.bindings.find(x=>x.taskId===l.taskId).snapshot.input;
  const bi=bundle.bindings.find(x=>x.taskId===r.taskId).snapshot.input;
  const changed=diff(ai,bi);
  let q=bundle.orchestration.initialRequest;
  for(const e of bundle.orchestration.events)if(e.action==='REPLAN')q=e.request;
  const plan=buildCognitivePlan(q);
  const params=t=>plan.request.objectives.find(o=>o.id===plan.tasks.find(x=>x.id===t).objectiveId).parameters;
  const parameterMismatch=!same(params(l.taskId),params(r.taskId))||ab.intent!==bb.intent;
  const delta=bf.value-af.value;
  const out={...extra,delta:Number.isSafeInteger(delta)?delta:null,changedInputFields:changed.filter(k=>!assumptions.has(k)),changedAssumptionFields:changed.filter(k=>assumptions.has(k)),parameterMismatch};
  if(changed.length||parameterMismatch)return result('SCENARIO_DIFFERENCE','INPUTS_OR_PREMISES_DIFFER',out);
  if(af.value===bf.value)return result('REPRODUCED_AGREEMENT','SAME_INPUT_SAME_ENGINE',out);
  return result('UNRESOLVED_CONFLICT','SAME_CONDITIONS_DIFFERENT_RESULT',out);
}
