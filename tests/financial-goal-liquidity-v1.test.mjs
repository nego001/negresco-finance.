import test from 'node:test';
import assert from 'node:assert/strict';
import {optimizeGoalLiquidity as optimize} from '../packages/contracts/src/financial-goal-liquidity-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:100000}],entries:[],
  reservations:[{id:'reserve',accountId:'bank',amountCents:20000}],
  commitments:[
    {id:'income',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-03-15',amountCents:20000},
    {id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-04-10',amountCents:30000}
  ],settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[],cardPurchases:[],cardPayments:[],forecastDecisions:[],includeGoalPlan:true,
  goals:[{id:'study',targetCents:100000,priority:1,targetDate:'2027-04-20',monthlyContributionCents:20000},
    {id:'travel',targetCents:100000,priority:2,targetDate:'2027-03-20',monthlyContributionCents:10000}],
  goalReservationLinks:[{goalId:'study',reservationId:'reserve'}],monthlyGoalBudgetCents:30000,goalPlanMonths:3,
  goalLiquidityPolicy:{minimumUnreservedCents:20000,protectCareerStress:false},
  careerScenario:{lastIncomeDate:'2027-02-10',replacementIncomeForecastIds:[],pauseFutureGoalContributions:true}
});
test('future liabilities constrain current allocations even when current cash is sufficient',()=>{
  const r=optimize(fixture());
  assert.equal(r.baselineMinimumUnreservedCents,70000);
  assert.deepEqual(r.months.map(m=>m.allocatedCents),[30000,20000,0]);
  assert.equal(r.originalPlanWithinHorizonCents,90000);
  assert.equal(r.plannedTotalCents,50000);
  assert.equal(r.differenceFromOriginalCents,-40000);
  assert.equal(r.projectedMinimumUnreservedCents,20000);
});
test('career stress excludes later receipts and reduces allocations',()=>{
  const f=fixture();f.goalLiquidityPolicy.protectCareerStress=true;
  const r=optimize(f);
  assert.equal(r.careerStressIncluded,true);
  assert.equal(r.baselineMinimumUnreservedCents,50000);
  assert.deepEqual(r.months.map(m=>m.allocatedCents),[30000,0,0]);
  assert.equal(r.projectedMinimumUnreservedCents,20000);
});
test('priority and cap determine allocations with existing reservations counted once',()=>{
  const r=optimize(fixture());
  assert.deepEqual(r.months[0].allocations,[{goalId:'study',amountCents:20000},{goalId:'travel',amountCents:10000}]);
  assert.equal(r.goals[0].remainingCents,40000);
  assert.equal(r.goals[1].remainingCents,90000);
  assert.equal(r.goals[1].deadlineRemainingCents,90000);
  assert.equal(r.goals[1].deadlineStatus,'SHORTFALL_SCENARIO');
});
test('preexisting buffer breach is not worsened by new allocations',()=>{
  const f=fixture();f.accounts[0].openingCents=35000;
  const r=optimize(f);
  assert.equal(r.baselineBufferAlreadyBreached,true);
  assert.equal(r.plannedTotalCents,0);
  assert.equal(r.projectedMinimumUnreservedCents,r.baselineMinimumUnreservedCents);
});
test('months outside cash horizon are not allocated and deadlines remain unknown',()=>{
  const f=fixture();f.cashFlowDays=20;
  const r=optimize(f);
  assert.equal(r.months.length,0);
  assert.equal(r.outsideCashHorizonMonths,3);
  assert.equal(r.goals[0].deadlineStatus,'BEYOND_PLAN');
});
test('missing budget is distinct from an explicitly zero budget',()=>{
  const f=fixture();delete f.monthlyGoalBudgetCents;
  assert.equal(optimize(f).plannedTotalCents,null);
  assert.equal(optimize(f).status,'BUDGET_UNKNOWN');
  f.monthlyGoalBudgetCents=0;
  assert.equal(optimize(f).plannedTotalCents,0);
  assert.equal(optimize(f).status,'SCENARIO_ONLY');
});
test('input goal plan toggle cannot cause double counting and inputs are not changed',()=>{
  const f=fixture(),before=JSON.stringify(f),r=optimize(f);
  assert.deepEqual(optimize({...f,includeGoalPlan:false}),r);
  assert.equal(JSON.stringify(f),before);
  assert.equal(r.executed,false);
  assert.equal(r.completeness,'NOT_ESTABLISHED');
});
test('invalid policy and missing required career scenario fail closed',()=>{
  const f=fixture();
  for(const minimumUnreservedCents of [-1,1.5,100000000001])
    assert.throws(()=>optimize({...f,goalLiquidityPolicy:{...f.goalLiquidityPolicy,minimumUnreservedCents}}),RangeError);
  assert.throws(()=>optimize({...f,careerScenario:undefined,goalLiquidityPolicy:{...f.goalLiquidityPolicy,protectCareerStress:true}}),RangeError);
});
