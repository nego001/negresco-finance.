import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';
import {evaluateAgentCatalogDelegation} from './agent-catalog-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';
import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {reconcileCards} from './financial-cards-v1.mjs';
import {reconcileGoals} from './financial-goals-v1.mjs';
import {auditFinancialRecords} from './financial-audit-v1.mjs';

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
  CASH_FLOW_PROJECTION:{agent:'finance',scope:'budget.analyze',engine:'financial-advanced-cash-flow-v1',intents:['CASH_FLOW'],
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
  if(t.dependencies.length)return result('DEPENDENCY_VERIFICATION_REQUIRED');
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
    const r=d.run(input);
    let selected=r,selector=null;
    if(q.toolId==='CARD_REVIEW'){
      const cardId=p.request.objectives.find(o=>o.id===t.objectiveId).parameters.cardId.value;
      selected=r.cards.find(c=>c.id===cardId);check(selected,'card not found');selector=cardId;
    }
    const facts=d.fields.map(([key,unit])=>{
      const value=selected[key];
      check(value===null||unit==='DATE'&&day(value)||unit!=='DATE'&&Number.isSafeInteger(value),'invalid engine output');
      return {key,value,unit,sourceField:selector===null?key:'cards[id='+selector+'].'+key};
    });
    return result('CALCULATED',facts,{engine:d.engine,engineVersion:1,snapshotRevision:snapshot.revision,contextRevision:ctx.revision,selector,asOf:r.asOf,endInclusive:r.endInclusive??null},
      ['DECLARED_SYNTHETIC_DATA_ONLY','COMPLETENESS_NOT_ESTABLISHED',...d.limitations]);
  }catch(e){if(e instanceof RangeError)return result('INVALID_FIXTURE',[],null,['REVIEW_REQUIRED_INPUTS']);return result('ENGINE_ERROR',[],null,['ENGINE_REVIEW_REQUIRED']);}
}
