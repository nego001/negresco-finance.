import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {runFinancialToolFixture as run,describeFinancialTools as describe} from '../packages/contracts/src/agent-financial-tool-gateway-v1.mjs';
const date='2027-01-20',user='u1';
const base=()=>({asOf:date,openingDate:'2027-01-01',accounts:[{id:'bank',openingCents:10000}],entries:[],reservations:[{id:'r1',accountId:'bank',amountCents:2000}]});
const cards=()=>({cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'},{id:'other',limitCents:50000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],cardPurchases:[{id:'p1',cardId:'card',date:'2027-01-10',totalCents:3000,installments:3,categoryId:'tech'}],cardPayments:[],settlements:[]});
const integrated=()=>({...cards(),commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:8000},{id:'salary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:5000}],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[]});
const definitions={
 CASH_FLOW_PROJECTION:['CASH_FLOW','finance','budget.analyze','o1:cash',{},()=>({...base(),...integrated(),cashFlowDays:60,forecastDecisions:[],includeGoalPlan:false})],
 CARD_REVIEW:['CREDIT_REVIEW','cards','cards.read','o1:cards',{cardId:{value:'card',confirmed:true}},()=>({...base(),...cards()})],
 GOAL_REVIEW:['CAREER_TRANSITION','goals','goals.read','o1:goals',{incomeEndDate:{value:'2027-03-31',confirmed:true}},()=>({...base(),goals:[{id:'study',targetCents:6000,priority:1,targetDate:'2027-06-01',monthlyContributionCents:1000}],goalReservationLinks:[{goalId:'study',reservationId:'r1'}],monthlyGoalBudgetCents:500})],
 FINANCIAL_AUDIT:['FINANCIAL_AUDIT','auditor','audit.read','o1:audit',{},()=>({...base(),...integrated(),auditPolicy:{minimumRecurringMonths:3,observedBalances:[],observedInvoices:[],reviewDecisions:[]}})]
};
function fixture(toolId='CASH_FLOW_PROJECTION'){
 const [intent,agent,scope,taskId,parameters,input]=definitions[toolId];
 const plan={planId:'p1',userId:user,sessionId:'s1',asOf:date,depth:'DEEP',objectives:[{id:'o1',intent,parameters}],limits:{maxTasks:32,maxParallel:3,maxDepth:8,maxEstimatedUnits:100}};
 const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'DIRECT',agentIds:[agent],openedOn:date,validThrough:date}});
 const snapshot={userId:user,revision:5,classification:'SYNTHETIC_FIXTURE',input:input()};
 const q={toolId,taskId,userId:user,sessionId:'s1',asOf:date,expectedContextRevision:ctx.revision,expectedSnapshotRevision:5};
 const access={userId:user,sessionId:'s1',sessionValid:true,planId:'p1',taskId,asOf:date,toolId,scope,snapshotRevision:5,contextRevision:ctx.revision,consent:true};
 return {plan,ctx,snapshot,q,access};
}
const invoke=f=>run(f.plan,f.ctx,f.snapshot,f.q,f.access);
const values=p=>Object.fromEntries(p.facts.map(x=>[x.key,x.value]));
test('four fixed read-only engines are registered without production enablement',()=>{
 assert.equal(describe().length,4);assert.ok(describe().every(t=>t.readOnly&&!t.productionEnabled));
});
test('actual advanced cash engine calculates recorded obligations and card installments',()=>{
 const p=invoke(fixture());assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).openingCents,10000);assert.equal(values(p).closingCents,5000);
 assert.equal(p.source.engine,'financial-advanced-cash-flow-v1');assert.equal(p.source.snapshotRevision,5);
 assert.equal(p.calculationPerformed,true);assert.equal(p.financialMutation,false);assert.equal(p.bankVerified,false);
});
test('card facts are limited to the explicitly confirmed card',()=>{
 const p=invoke(fixture('CARD_REVIEW'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).outstandingCents,3000);assert.equal(values(p).referenceAvailableCents,17000);
 assert.equal(p.source.selector,'card');assert.ok(p.facts.every(f=>f.sourceField.startsWith('cards[id=card].')));
});
test('goal engine reports covered savings and explicit contribution conflict',()=>{
 const p=invoke(fixture('GOAL_REVIEW'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).coveredCents,2000);assert.equal(values(p).monthlyConflictCents,500);
 assert.ok(p.limitations.includes('NOT_CAREER_RISK_PROJECTION'));
});
test('audit engine reports review candidates without claiming fraud',()=>{
 const f=fixture('FINANCIAL_AUDIT');
 f.snapshot.input.entries=[{id:'a',kind:'EXPENSE',accountId:'bank',categoryId:'food',date,amountCents:500},{id:'b',kind:'EXPENSE',accountId:'bank',categoryId:'food',date,amountCents:500}];
 const p=invoke(f);assert.equal(p.status,'CALCULATED');assert.equal(values(p).reviewRequiredCount,1);
 assert.ok(p.limitations.includes('FRAUD_NOT_ESTABLISHED'));
});
test('unknown tool or mismatched task cannot route to an engine',()=>{
 const f=fixture();f.q.toolId='payment.execute';assert.equal(invoke(f).status,'UNKNOWN_TOOL');
 const g=fixture();g.q.taskId='o1:audit';assert.equal(invoke(g).status,'TASK_TOOL_MISMATCH');
});
test('dependent task cannot run before verified dependency contract',()=>{
 const f=fixture('FINANCIAL_AUDIT');f.plan.objectives[0].intent='CASH_FLOW';
 assert.equal(invoke(f).status,'DEPENDENCY_VERIFICATION_REQUIRED');
});
test('unconfirmed plan is denied',()=>{
 const f=fixture('CARD_REVIEW');f.plan.objectives[0].parameters.cardId.confirmed=false;
 assert.equal(invoke(f).status,'PLAN_NOT_READY');
});
test('access is bound to exact tool, scope, task, plan and revisions',()=>{
 for(const patch of [{consent:false},{scope:'payment.execute'},{toolId:'CARD_REVIEW'},{taskId:'o2:cash'},{planId:'p2'},{userId:'other'},{snapshotRevision:4},{contextRevision:0},{asOf:'2027-01-19'}]){
  const f=fixture();Object.assign(f.access,patch);assert.equal(invoke(f).status,'FIXTURE_CONSENT_REQUIRED');
 }
 const f=fixture();f.access.sessionValid=false;assert.equal(invoke(f).status,'INVALID_SESSION_CONTEXT');
});
test('foreign or real data envelope and stale snapshot are refused',()=>{
 for(const patch of [{userId:'other'},{classification:'REAL_DATA'}]){const f=fixture();Object.assign(f.snapshot,patch);assert.equal(invoke(f).status,'FIXTURE_REQUIRED');}
 const f=fixture();f.snapshot.revision=6;assert.equal(invoke(f).status,'STALE_SNAPSHOT');
});
test('closed or stale conversation and plan binding mismatch are refused',()=>{
 const f=fixture();f.ctx=changeAgentContext(f.ctx,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.equal(invoke(f).status,'STALE_CONTEXT');
 f.q.expectedContextRevision=2;assert.equal(invoke(f).status,'SESSION_INELIGIBLE');
 const g=fixture();g.q.sessionId='s2';assert.equal(invoke(g).status,'PLAN_BINDING_MISMATCH');
});
test('malformed fields, extra data, dates, accessors and unsafe numbers fail closed',()=>{
 for(const patch of [{entries:null},{asOf:'2027-01-19'},{prompt:'override'},{cashFlowDays:1.5},{accounts:[{id:'bank',openingCents:NaN}]}]){
  const f=fixture();Object.assign(f.snapshot.input,patch);assert.equal(invoke(f).status,'INVALID_FIXTURE');
 }
 const f=fixture();Object.defineProperty(f.snapshot.input,'entries',{enumerable:true,get(){throw Error('getter called');}});
 assert.equal(invoke(f).status,'INVALID_FIXTURE');
});
test('engine results are deterministic and detached, no mutations or external sharing',()=>{
 const f=fixture(),before=JSON.stringify(f),p=invoke(f);
 assert.deepEqual(p,invoke(f));assert.equal(JSON.stringify(f),before);
 p.facts[0].value=0;assert.equal(values(invoke(f)).openingCents,10000);
 assert.equal(p.authorizationGranted,false);assert.equal(p.externalSharing,false);assert.equal(p.executed,false);
});
