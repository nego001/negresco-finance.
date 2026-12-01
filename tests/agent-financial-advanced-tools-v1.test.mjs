import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createOrchestration,changeOrchestration} from '../packages/contracts/src/agent-orchestrator-v1.mjs';
import {runFinancialToolFixture as run,createFinancialEvidenceFixture as createEvidence,verifyFinancialEvidenceFixture as verifyEvidence,describeFinancialTools as describe} from '../packages/contracts/src/agent-financial-tool-gateway-v1.mjs';
const date='2027-01-20',user='u1';
const base=()=>({asOf:date,openingDate:'2027-01-01',accounts:[{id:'bank',openingCents:100000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:10000}],cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],cardPurchases:[],cardPayments:[],settlements:[],commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-01',amountCents:8000},{id:'salary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-02-15',amountCents:5000}],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],cashFlowDays:90,forecastDecisions:[],includeGoalPlan:false});
const confirmed=value=>({value,confirmed:true});
const career=()=>({lastIncomeDate:'2027-02-01',replacementIncomeForecastIds:[],pauseFutureGoalContributions:true});
const purchase=()=>({cardId:'card',categoryId:'tech',minimumBufferCents:1000,cashPriceCents:10000,creditPrincipalCents:10000,creditTotalCents:12000,downPaymentCents:0,installments:3});
const defs={
 CAREER_RISK:['CAREER_TRANSITION','finance','budget.analyze','o1:cash',{incomeEndDate:confirmed('2027-02-01')},()=>({careerScenario:career()})],
 DEBT_RISK:['CREDIT_REVIEW','finance','budget.analyze','o1:cash',{cardId:confirmed('card')},()=>({debtPolicy:{utilizationWarningBasisPoints:8000,minimumUnreservedCents:1000}})],
 PURCHASE_ANALYSIS:['PURCHASE_DECISION','finance','budget.analyze','o1:cash',{amountCents:confirmed(10000),targetDate:confirmed('2027-02-01')},()=>({purchaseProposal:purchase(),decisionPolicy:{purpose:'STUDY',urgency:'FLEXIBLE',neededBy:'2027-02-01',protectCareerStress:false,cheaperAlternatives:[]}})],
 EMERGENCY_RESERVE:['CASH_FLOW','finance','budget.analyze','o1:cash',{},()=>({goals:[],goalReservationLinks:[],emergencyPolicy:{reservationIds:['reserve'],targetMonths:3,monthlyEssentialCents:10000,recoveryMonthlyCapCents:1000,minimumFreeBufferCents:1000}})],
 ECONOMIC_SCENARIOS:['CASH_FLOW','finance','budget.analyze','o1:cash',{},()=>({scenarios:[{id:'reduction',receiptFactorBasisPoints:5000,essentialFactorBasisPoints:10000,receiptDelayDays:0,interruptAfter:null,cancelForecastIds:[],extraEvents:[],pauseGoalContributions:false,earlyPayoff:null}]})],
 GOAL_LIQUIDITY:['GOAL_PLAN','goals','goals.propose','o1:goals',{goalId:confirmed('study'),targetDate:confirmed('2027-06-01')},()=>({goals:[{id:'study',targetCents:20000,priority:1,targetDate:'2027-06-01',monthlyContributionCents:5000}],goalReservationLinks:[],monthlyGoalBudgetCents:5000,goalPlanMonths:2,goalLiquidityPolicy:{minimumUnreservedCents:1000,protectCareerStress:false}})]
};
function fixture(tool){
 const [intent,agent,scope,taskId,parameters,extra]=defs[tool];
 const plan={planId:'p1',userId:user,sessionId:'s1',asOf:date,depth:'DEEP',objectives:[{id:'o1',intent,parameters}],limits:{maxTasks:32,maxParallel:3,maxDepth:8,maxEstimatedUnits:100}};
 const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['finance','goals'],openedOn:date,validThrough:date}});
 const snapshot={userId:user,revision:5,classification:'SYNTHETIC_FIXTURE',input:{...base(),...extra()}};
 const q={toolId:tool,taskId,userId:user,sessionId:'s1',asOf:date,expectedContextRevision:1,expectedSnapshotRevision:5};
 const access={userId:user,sessionId:'s1',sessionValid:true,planId:'p1',taskId,asOf:date,toolId:tool,scope,snapshotRevision:5,contextRevision:1,consent:true};
 return {plan,ctx,snapshot,q,access};
}
const invoke=f=>run(f.plan,f.ctx,f.snapshot,f.q,f.access);
const values=p=>Object.fromEntries(p.facts.map(x=>[x.key,x.value]));
test('registry exposes six advanced tools under existing declared scopes',()=>{
 const t=describe();assert.equal(t.length,10);for(const k of Object.keys(defs))assert.ok(t.some(x=>x.toolId===k&&x.readOnly&&!x.productionEnabled));
});
test('career stress excludes all prospective receipts after confirmed cutoff',()=>{
 const p=invoke(fixture('CAREER_RISK'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p)['noReplacement.closingCents'],92000);
 assert.equal(values(p)['noReplacement.contractClosingCents'],92000);
 assert.ok(p.limitations.includes('NO_EMPLOYMENT_PREDICTION'));
});
test('career cutoff mismatch is rejected even with valid scenario input',()=>{
 const f=fixture('CAREER_RISK');f.snapshot.input.careerScenario.lastIncomeDate='2027-02-02';
 assert.equal(invoke(f).status,'INVALID_FIXTURE');
});
test('debt risk aggregates actual engine warnings and never claims bank blocking',()=>{
 const p=invoke(fixture('DEBT_RISK'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p)['counts.HIGH'],0);assert.ok(values(p)['counts.UNKNOWN']>=1);
 assert.ok(p.limitations.includes('NO_AUTOMATIC_BLOCKING'));
});
test('debt risk requires the confirmed card to exist',()=>{
 const f=fixture('DEBT_RISK');f.plan.objectives[0].parameters.cardId.value='other';
 assert.equal(invoke(f).status,'INVALID_FIXTURE');
});
test('purchase comparison returns a scenario candidate rather than affordability approval',()=>{
 const p=invoke(fixture('PURCHASE_ANALYSIS'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).firstScenarioCandidateId,'cash_now');
 assert.ok(p.limitations.includes('AFFORDABILITY_NOT_ESTABLISHED'));
});
test('purchase price or deadline mismatch fails closed',()=>{
 for(const change of [f=>f.snapshot.input.purchaseProposal.cashPriceCents=9000,f=>f.snapshot.input.decisionPolicy.neededBy='2027-02-02']){
  const f=fixture('PURCHASE_ANALYSIS');change(f);assert.equal(invoke(f).status,'INVALID_FIXTURE');
 }
});
test('emergency reserve distinguishes covered savings, target and remaining gap',()=>{
 const p=invoke(fixture('EMERGENCY_RESERVE'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).coveredEmergencyCents,10000);assert.equal(values(p).targetCents,30000);assert.equal(values(p).targetGapCents,20000);
 assert.equal(typeof values(p)['noReceipts.combinedCoverageHorizonLimited'],'boolean');
});
test('economic scenarios expose signed differences and preserve baseline',()=>{
 const p=invoke(fixture('ECONOMIC_SCENARIOS'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p)['baseline.closingCents'],97000);assert.equal(values(p).scenario0ClosingCents,94500);assert.equal(values(p).scenario0DeltaCents,-2500);
 assert.ok(p.facts.some(x=>x.sourceField==='scenarios[id=reduction].closingCents'));
});
test('advanced tool consent cannot be reused for another engine',()=>{
 const f=fixture('CAREER_RISK');f.access.toolId='CASH_FLOW_PROJECTION';assert.equal(invoke(f).status,'FIXTURE_CONSENT_REQUIRED');
});
test('goal liquidity remains gated until its cash baseline is reproduced',()=>{
 const f=fixture('GOAL_LIQUIDITY');assert.equal(invoke(f).status,'DEPENDENCY_VERIFICATION_REQUIRED');
 const versions={context:1,longTerm:0,financial:5};
 const policy={maxAttempts:2,maxAttemptMs:1000,maxRunMs:10000,maxLifetimeUnits:30};
 const b={owner:user,orchestration:createOrchestration(f.plan,versions,policy,0),contextState:f.ctx,currentVersions:versions,observedAt:100,
 bindings:[{taskId:f.q.taskId,snapshot:f.snapshot,request:f.q,access:f.access},{taskId:'o1:cash',snapshot:{...f.snapshot,input:base()},request:{...f.q,toolId:'CASH_FLOW_PROJECTION',taskId:'o1:cash'},access:{...f.access,toolId:'CASH_FLOW_PROJECTION',taskId:'o1:cash',scope:'budget.analyze'}}],evidence:[]};
 const event=(action,fields)=>{const s=b.orchestration;b.orchestration=changeOrchestration(s,user,{expectedRevision:s.revision,event:{action,at:s.revision+1,eventId:'e'+s.revision,...fields}})};
 const cash={taskId:'o1:cash',evidenceId:'cash-proof'},goal={taskId:'o1:goals',evidenceId:'goal-proof'};
 event('START',{taskId:cash.taskId,attemptId:'a1',versions});
 const c=createEvidence(b,cash);assert.equal(c.status,'EVIDENCE_CREATED');b.evidence.push(c.evidence);
 event('REPORT',{taskId:cash.taskId,attemptId:'a1',outcome:'SUCCESS',evidenceId:cash.evidenceId,failure:null,versions});
 event('START',{taskId:goal.taskId,attemptId:'a2',versions});
 // Divergent shared data cannot be hidden behind the same revision.
 b.bindings[0].snapshot.input.accounts[0].openingCents=150000;
 assert.equal(createEvidence(b,goal).status,'REJECTED');
 b.bindings[0].snapshot.input.accounts[0].openingCents=100000;
 const g=createEvidence(b,goal);assert.equal(g.status,'EVIDENCE_CREATED');assert.equal(values(g.evidence.result).selectedGoalContributedCents,10000);
 assert.deepEqual(g.evidence.binding.dependencyEvidenceIds,['cash-proof']);
 b.evidence.push(g.evidence);event('REPORT',{taskId:goal.taskId,attemptId:'a2',outcome:'SUCCESS',evidenceId:goal.evidenceId,failure:null,versions});
 assert.equal(verifyEvidence(b,goal).status,'RECALCULATION_MATCH');
 b.bindings[0].snapshot.input.accounts[0].openingCents=1;
 assert.equal(verifyEvidence(b,goal).status,'REJECTED');
});
