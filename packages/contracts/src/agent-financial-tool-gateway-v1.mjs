import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';
import {evaluateAgentCatalogDelegation} from './agent-catalog-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';
import {readOrchestration} from './agent-orchestrator-v1.mjs';
import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {reconcileCards} from './financial-cards-v1.mjs';
import {reconcileGoals} from './financial-goals-v1.mjs';
import {auditFinancialRecords} from './financial-audit-v1.mjs';
import {advancedFinancialDefinitions} from './agent-financial-advanced-tools-v1.mjs';

// AI-04.1 — local calculation gateway for synthetic fixtures only.
// A declared grant/session is not authenticated authority. No data fetching,
// network, financial mutation, task dispatch or independent result verification.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const base=['asOf','openingDate','accounts','entries','reservations'];
const card=['cards','cardPurchases','cardPayments','settlements'];
const goal=['goals','goalReservationLinks'];
const integrated=[...card,'commitments','subscriptions','subscriptionLinks','subscriptionCardAssignments','subscriptionCardLinks'];
const defs={
  ...advancedFinancialDefinitions(),
  CASH_FLOW_PROJECTION:{agent:'finance',scope:'budget.analyze',engine:'financial-advanced-cash-flow-v1',intents:['CASH_FLOW','GOAL_PLAN'],
    required:[...base,...integrated,'cashFlowDays','forecastDecisions','includeGoalPlan'],optional:['categories','profile',...goal,'goalPlanMonths','monthlyGoalBudgetCents'],
    run:projectAdvancedCashFlow,fields:[['openingCents','BRL_CENTS'],['closingCents','BRL_CENTS'],['minimumUnreservedCents','BRL_CENTS'],['firstUnreservedDeficitDate','DATE'],['unresolvedCount','COUNT']],
    limitations:['SCENARIO_ONLY','FUTURE_RECEIPTS_NOT_GUARANTEED','AFFORDABILITY_NOT_ASSESSED']},
  CARD_REVIEW:{agent:'cards',scope:'cards.read',engine:'financial-cards-v1',intents:['CREDIT_REVIEW'],
    required:[...base,...card],optional:['categories'],run:reconcileCards,
    fields:[['limitCents','BRL_CENTS'],['outstandingCents','BRL_CENTS'],['referenceAvailableCents','BRL_CENTS'],['overdueCents','BRL_CENTS']],
    limitations:['REFERENCE_LIMIT_NOT_BANK_AUTHORIZATION','NO_INTEREST_INFERENCE']},
  GOAL_REVIEW:{agent:'goals',scope:'goals.read',engine:'financial-goals-v1',intents:['CAREER_TRANSITION'],
    required:[...base,...goal],optional:['categories','monthlyGoalBudgetCents'],run:reconcileGoals,
    fields:[['coveredCents','BRL_CENTS'],['unverifiedCents','BRL_CENTS'],['plannedMonthlyCents','BRL_CENTS'],['monthlyGoalBudgetCents','BRL_CENTS'],['monthlyConflictCents','BRL_CENTS']],
    limitations:['GOAL_SNAPSHOT_ONLY','NOT_CAREER_RISK_PROJECTION','CONTRIBUTIONS_NOT_EXECUTED']},
  FINANCIAL_AUDIT:{agent:'auditor',scope:'audit.read',engine:'financial-audit-v1',intents:['CASH_FLOW','CAREER_TRANSITION','PURCHASE_DECISION','GOAL_PLAN','OPEN_FINANCE_REVIEW','FINANCIAL_AUDIT'],
    required:[...base,...integrated,'auditPolicy'],optional:['categories'],run:auditFinancialRecords,
    fields:[['reviewRequiredCount','COUNT'],['comparedAccountCount','COUNT'],['comparedInvoiceCount','COUNT'],['futureLedgerCount','COUNT']],
    limitations:['SIMILARITY_NOT_DUPLICATION_PROOF','FRAUD_NOT_ESTABLISHED','NOT_REVIEW_OF_UPSTREAM_TASK_RESULT']}
};
// Copy bounded ordinary data without invoking getters, custom serializers or
// retaining mutable aliases. Engine-specific validation still runs afterwards.
function copy(x,depth=0,budget={left:100000}){
  check(depth<=16&&--budget.left>=0,'input complexity limit');
  if(x===null||typeof x==='boolean')return x;
  if(typeof x==='number'){check(Number.isSafeInteger(x),'noninteger numeric input');return x;}
  if(typeof x==='string'){check(x.length<=4096&&!/[\p{Cc}\p{Cf}]/u.test(x),'invalid input string');return x;}
  if(Array.isArray(x)){
    check(x.length<=20000&&Reflect.ownKeys(x).length===x.length+1,'invalid input array');
    const a=[];for(let i=0;i<x.length;i++){check(data(x,String(i)),'invalid array slot');a.push(copy(x[i],depth+1,budget));}return a;
  }
  check(plain(x),'invalid input object');const out={};
  for(const k of Reflect.ownKeys(x)){
    check(typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k)&&!['constructor','prototype','toJSON'].includes(k)&&data(x,k),'invalid input field');
    out[k]=copy(x[k],depth+1,budget);
  }return out;
}
export function describeFinancialTools(){
  return Object.entries(defs).map(([toolId,d])=>({toolId,agentId:d.agent,scope:d.scope,engine:d.engine,intents:[...d.intents],requiredFields:[...d.required],optionalFields:[...d.optional],readOnly:true,productionEnabled:false}));
}
export function runFinancialToolFixture(planRequest,contextState,snapshot,request,access){
  return calculateFixture(planRequest,contextState,snapshot,request,access,false);
}
function calculateFixture(planRequest,contextState,snapshot,request,access,dependenciesVerified){
  check(exact(request,['toolId','taskId','userId','sessionId','asOf','expectedContextRevision','expectedSnapshotRevision'])&&typeof request.toolId==='string'&&typeof request.taskId==='string'&&id(request.userId)&&id(request.sessionId)&&day(request.asOf)&&rev(request.expectedContextRevision)&&rev(request.expectedSnapshotRevision),'invalid tool request');
  const q=request;
  const result=(status,facts=[],source=null,limitations=[])=>({schemaVersion:1,status,toolId:q.toolId,taskId:q.taskId,userId:q.userId,sessionId:q.sessionId,asOf:q.asOf,source,facts,limitations,
    fixtureOnly:true,calculationPerformed:status==='CALCULATED',authorizationGranted:false,bankVerified:false,externalSharing:false,financialMutation:false,executed:false});
  if(!own(defs,q.toolId))return result('UNKNOWN_TOOL');
  const d=defs[q.toolId],p=buildCognitivePlan(planRequest);
  if(p.userId!==q.userId||p.sessionId!==q.sessionId||p.asOf!==q.asOf)return result('PLAN_BINDING_MISMATCH');
  if(!['PLAN_READY','PARTIAL_PLAN'].includes(p.status))return result('PLAN_NOT_READY');
  const t=p.tasks.find(t=>t.id===q.taskId);
  if(!t||t.agentId!==d.agent||t.scope!==d.scope||!d.intents.includes(t.intent)||t.status!=='PLANNED_LEGACY_SCOPE')return result('TASK_TOOL_MISMATCH');
  // No dependent task execution before AI-04.2 binds independently verified results.
  if(t.dependencies.length&&!dependenciesVerified)return result('DEPENDENCY_VERIFICATION_REQUIRED');
  const ctx=readAgentContext(contextState,q.userId,q.asOf);
  if(ctx.revision!==q.expectedContextRevision)return result('STALE_CONTEXT');
  if(!ctx.sessions.some(s=>s.id===q.sessionId&&s.status==='ACTIVE'&&s.agentIds.includes(d.agent)))return result('SESSION_INELIGIBLE');
  if(!exact(access,['userId','sessionId','sessionValid','planId','taskId','asOf','toolId','scope','snapshotRevision','contextRevision','consent'])||access.userId!==q.userId||access.sessionId!==q.sessionId||access.planId!==p.planId||access.taskId!==q.taskId||access.asOf!==q.asOf||access.toolId!==q.toolId||access.scope!==d.scope||access.snapshotRevision!==q.expectedSnapshotRevision||access.contextRevision!==q.expectedContextRevision||access.consent!==true)return result('FIXTURE_CONSENT_REQUIRED');
  const pre=evaluateAgentCatalogDelegation({userId:q.userId,requestedBy:'cto',targetAgent:d.agent,scopes:[d.scope]},{userId:access.userId,sessionValid:access.sessionValid,grantedScopes:[access.scope]});
  if(!pre.eligible)return result(pre.reason);
  if(!exact(snapshot,['userId','revision','classification','input'])||snapshot.userId!==q.userId||snapshot.classification!=='SYNTHETIC_FIXTURE')return result('FIXTURE_REQUIRED');
  if(snapshot.revision!==q.expectedSnapshotRevision)return result('STALE_SNAPSHOT');
  try{
    const input=copy(snapshot.input);
    check(plain(input)&&d.required.every(k=>own(input,k))&&Object.keys(input).every(k=>d.required.includes(k)||d.optional.includes(k))&&input.asOf===q.asOf,'invalid engine input');
    for(const key of [...base,...integrated,...goal,'forecastDecisions','categories'])if(own(input,key)&&!['asOf','openingDate'].includes(key))check(Array.isArray(input[key]),'invalid input collection');
    const parameters=p.request.objectives.find(o=>o.id===t.objectiveId).parameters;
    if(d.bind)d.bind(input,parameters);
    const r=d.run(input);
    let selected=r,selector=null;
    if(q.toolId==='CARD_REVIEW'){
      const cardId=p.request.objectives.find(o=>o.id===t.objectiveId).parameters.cardId.value;
      selected=r.cards.find(c=>c.id===cardId);check(selected,'card not found');selector=cardId;
    }
    const facts=d.fields.map(([key,unit])=>{
      const value=key.split('.').reduce((o,k)=>o?.[k],selected);
      return {key,value,unit,sourceField:selector===null?key:'cards[id='+selector+'].'+key};
    });
    if(d.extraFacts)facts.push(...d.extraFacts(r,parameters));
    check(facts.length<=32&&new Set(facts.map(f=>f.key)).size===facts.length,'invalid fact count');
    for(const {value,unit} of facts)check(value===null||unit==='DATE'&&day(value)||unit==='IDENTIFIER'&&id(value)||unit==='BOOLEAN'&&typeof value==='boolean'||unit==='BRL_CENTS'&&Number.isSafeInteger(value)||unit==='COUNT'&&rev(value),'invalid engine output');
    return result('CALCULATED',facts,{engine:d.engine,engineVersion:1,snapshotRevision:snapshot.revision,contextRevision:ctx.revision,selector,asOf:r.asOf,endInclusive:r.endInclusive??null},
      ['DECLARED_SYNTHETIC_DATA_ONLY','COMPLETENESS_NOT_ESTABLISHED',...d.limitations]);
  }catch(e){if(e instanceof RangeError)return result('INVALID_FIXTURE',[],null,['REVIEW_REQUIRED_INPUTS']);return result('ENGINE_ERROR',[],null,['ENGINE_REVIEW_REQUIRED']);}
}

// AI-04.2 — evidence replay against the same deterministic engines. A match
// establishes reproducibility, not independent algorithm validation, a signed
// receipt, trusted authorization, or authenticity of the caller's snapshots.
function sameData(a,b){
  if(a===b)return true;
  if(b===null||typeof b!=='object'||a===null||typeof a!=='object')return false;
  if(Array.isArray(b)){
    return Array.isArray(a)&&a.length===b.length&&Reflect.ownKeys(a).length===b.length+1&&b.every((v,i)=>data(a,String(i))&&sameData(a[i],v));
  }
  return exact(a,Object.keys(b))&&Object.keys(b).every(k=>sameData(a[k],b[k]));
}
function indexed(rows,key,fields){
  check(Array.isArray(rows)&&rows.length<=32&&Reflect.ownKeys(rows).length===rows.length+1,'invalid evidence list');
  const map=new Map();
  for(let i=0;i<rows.length;i++){
    check(data(rows,String(i))&&exact(rows[i],fields),'invalid evidence row');
    const row=rows[i],k=row[key];
    check(typeof k==='string'&&k.length<=130&&!map.has(k),'duplicate or invalid task reference');
    map.set(k,row);
  }
  return map;
}
function evidenceOperation(bundle,target,mode){
  check(exact(bundle,['owner','orchestration','contextState','currentVersions','observedAt','bindings','evidence'])&&id(bundle.owner)&&rev(bundle.observedAt)&&exact(bundle.currentVersions,['context','longTerm','financial'])&&rev(bundle.currentVersions.context)&&rev(bundle.currentVersions.longTerm)&&rev(bundle.currentVersions.financial),'invalid verification bundle');
  check(exact(target,['taskId','evidenceId'])&&typeof target.taskId==='string'&&id(target.evidenceId),'invalid evidence target');
  const deny=reason=>({status:'REJECTED',reason,evidence:null,verified:false,calculationPerformed:false,authorizationGranted:false,executed:false});
  try{
    const view=readOrchestration(bundle.orchestration,bundle.owner,bundle.observedAt);
    if(['CANCELLED','EXPIRED'].includes(view.status))return deny('RUN_TERMINAL');
    if(!sameData(bundle.currentVersions,view.versions))return deny('STALE_RUN_VERSIONS');
    let q=bundle.orchestration.initialRequest;
    for(const e of bundle.orchestration.events)if(e.action==='REPLAN')q=e.request;
    const plan=buildCognitivePlan(q);
    const ctx=readAgentContext(bundle.contextState,bundle.owner,plan.asOf);
    if(ctx.revision!==view.versions.context)return deny('STALE_CONTEXT');
    const inputs=indexed(bundle.bindings,'taskId',['taskId','snapshot','request','access']);
    const proofs=indexed(bundle.evidence,'taskId',['taskId','binding','result']);
    const evidenceIds=new Set();
    for(const proof of proofs.values()){
      check(plain(proof.binding)&&data(proof.binding,'evidenceId')&&id(proof.binding.evidenceId)&&!evidenceIds.has(proof.binding.evidenceId),'duplicate evidence id');
      evidenceIds.add(proof.binding.evidenceId);
    }
    if(mode==='CREATE'&&evidenceIds.has(target.evidenceId))return deny('EVIDENCE_ID_REUSED');
    if(mode==='CREATE'&&bundle.orchestration.events.some(e=>e.action==='REPORT'&&e.evidenceId===target.evidenceId))return deny('EVIDENCE_ID_REUSED');
    const memo=new Map();
    function recalculate(taskId,evidenceId,creating=false){
      if(!creating&&memo.has(taskId))return memo.get(taskId);
      const task=plan.tasks.find(t=>t.id===taskId),state=view.tasks.find(t=>t.id===taskId),input=inputs.get(taskId);
      if(!task||!state||!input)return null;
      if(creating?state.status!=='ACTIVE_ATTEMPT':state.status!=='REPORTED_SUCCESS'||state.evidenceId!==evidenceId)return null;
      if(!id(state.attemptId)||!id(evidenceId))return null;
      const dependencyIds=[];
      // Equal version labels alone do not prove identical source data.
      // Compare the common required fields of each pair of tool projections,
      // plus categories where both tools accept them. This deliberately rejects
      // differently ordered arrays rather than guessing semantic equivalence.
      const ownTool=plain(input.request)&&data(input.request,'toolId')&&own(defs,input.request.toolId)?defs[input.request.toolId]:null;
      if(!ownTool)return null;
      const ownInput=exact(input.snapshot,['userId','revision','classification','input'])?copy(input.snapshot.input):null;
      if(!plain(ownInput))return null;
      for(const dep of task.dependencies){
        const d=view.tasks.find(t=>t.id===dep);
        if(!d||!recalculate(dep,d.evidenceId))return null;
        const upstream=inputs.get(dep),upTool=defs[upstream.request.toolId],upInput=copy(upstream.snapshot.input);
        const shared=ownTool.required.filter(k=>upTool.required.includes(k));
        if(ownTool.optional.includes('categories')&&upTool.optional.includes('categories'))shared.push('categories');
        for(const k of shared)if(own(ownInput,k)!==own(upInput,k)||own(ownInput,k)&&!sameData(ownInput[k],upInput[k]))return null;
        dependencyIds.push(d.evidenceId);
      }
      const req=input.request;
      if(!plain(req)||!data(req,'taskId')||req.taskId!==taskId||!data(req,'expectedSnapshotRevision')||req.expectedSnapshotRevision!==view.versions.financial||!data(req,'expectedContextRevision')||req.expectedContextRevision!==view.versions.context)return null;
      const calculated=calculateFixture(q,bundle.contextState,input.snapshot,req,input.access,task.dependencies.length>0);
      if(calculated.status!=='CALCULATED')return null;
      const proof={taskId,binding:{evidenceId,owner:bundle.owner,planId:plan.planId,sessionId:plan.sessionId,generation:view.generation,attemptId:state.attemptId,agentId:task.agentId,scope:task.scope,intent:task.intent,asOf:plan.asOf,versions:{...view.versions},dependencyEvidenceIds:dependencyIds},result:calculated};
      if(!creating){
        if(!sameData(proofs.get(taskId),proof))return null;
        memo.set(taskId,proof);
      }
      return proof;
    }
    const proof=recalculate(target.taskId,target.evidenceId,mode==='CREATE');
    if(!proof)return deny('EVIDENCE_OR_DEPENDENCY_REJECTED');
    return {status:mode==='CREATE'?'EVIDENCE_CREATED':'RECALCULATION_MATCH',reason:null,evidence:proof,verified:mode==='VERIFY',calculationPerformed:true,authorizationGranted:false,executed:false,verificationMethod:'SAME_ENGINE_RECALCULATION',independentAlgorithm:false,bankVerified:false,persisted:false};
  }catch(e){if(e instanceof RangeError)return deny('INVALID_VERIFICATION_INPUT');throw e;}
}
export function createFinancialEvidenceFixture(bundle,target){
  return evidenceOperation(bundle,target,'CREATE');
}
export function verifyFinancialEvidenceFixture(bundle,target){
  return evidenceOperation(bundle,target,'VERIFY');
}
