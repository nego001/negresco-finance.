import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAdvancedCashFlow as project} from '../packages/contracts/src/financial-advanced-cash-flow-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:60,
  accounts:[{id:'bank',openingCents:10000}],entries:[],reservations:[{id:'goal',accountId:'bank',amountCents:2000}],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:8000},
    {id:'salary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:5000}],
  settlements:[],subscriptions:[{id:'sub',firstChargeDate:'2027-01-20',intervalMonths:1,amountCents:1000}],
  subscriptionLinks:[],subscriptionCardAssignments:[{subscriptionId:'sub',cardId:'card'}],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[],cardPayments:[],
  profile:{consent:true,mode:'STUDENT',essentialsComplete:false,incomeSources:[
    {id:'income',kind:'FIXED',startDate:'2027-01-01',endDate:null,estimatedMonthlyCents:5000,payDay:25,
      confirmedPayments:[{date:'2027-01-25',amountCents:5000}]}],
    essentials:[{id:'expense',monthlyCents:8000,dueDay:25,startDate:'2027-01-01',endDate:null}]},
  goals:[{id:'study',targetCents:6000,priority:1,targetDate:'2027-06-01',monthlyContributionCents:1000}],
  goalReservationLinks:[{goalId:'study',reservationId:'goal'}],monthlyGoalBudgetCents:1000,goalPlanMonths:2,
  forecastDecisions:[],includeGoalPlan:false
});
const match=(forecastId,recordedId)=>({forecastId,action:'MATCH_RECORDED',recordedId});
const include=forecastId=>({forecastId,action:'INCLUDE_DISTINCT'});
const salary='profile:CONFIRMED_INCOME:income:2027-01-25',bill='profile:ESSENTIAL_EXPENSE:expense:2027-01-25',
  estimate='profile:ESTIMATED_INCOME:income:2027-02-25',febBill='profile:ESSENTIAL_EXPENSE:expense:2027-02-25',
  sub='subscription:sub:2027-01-20';
test('unreviewed forecasts never alter recorded balance',()=>{
  const r=project(fixture());
  assert.equal(r.closingCents,7000);
  assert.equal(r.recordedClosingCents,7000);
  assert.equal(r.unresolvedCount,r.forecastReview.length);
  assert.equal(r.executed,false);
});
test('exact matching does not duplicate recorded commitments',()=>{
  const f=fixture();f.forecastDecisions=[match(salary,'commitment:salary'),match(bill,'commitment:bill')];
  const r=project(f);
  assert.equal(r.closingCents,7000);
  assert.equal(r.extraConfirmedIncomeCents,0);
  assert.equal(r.extraOutflowCents,0);
  assert.equal(r.forecastReview.find(x=>x.id===salary).resolution,'MATCH_RECORDED');
});
test('estimated income stays separate from confirmed scenario',()=>{
  const f=fixture();f.forecastDecisions=[include(estimate),include(febBill)];
  const r=project(f);
  assert.equal(r.closingCents,-1000);
  assert.equal(r.withEstimatedIncomeClosingCents,4000);
  assert.equal(r.extraEstimatedIncomeCents,5000);
  assert.equal(r.extraOutflowCents,8000);
});
test('card subscription is projected on invoice due date, not renewal date',()=>{
  const f=fixture();f.forecastDecisions=[include(sub)];
  const r=project(f);
  assert.equal(r.forecastReview.find(x=>x.id===sub).effectiveDate,'2027-02-10');
  assert.equal(r.timeline.find(d=>d.date==='2027-02-10').additionalOutflowCents,1000);
  assert.equal(r.closingCents,6000);
});
test('goal plan reduces unreserved balance without changing total cash',()=>{
  const f=fixture();f.includeGoalPlan=true;
  const r=project(f);
  assert.equal(r.plannedGoalContributionsCents,2000);
  assert.equal(r.projectedReservedCents,4000);
  assert.equal(r.closingCents,7000);
  assert.equal(r.closingUnreservedCents,3000);
});
test('invalid, mismatched and duplicate review decisions fail closed',()=>{
  const f=fixture();
  for(const forecastDecisions of [[include('unknown')],[match(salary,'commitment:bill')],
    [match(estimate,'commitment:salary')],[match(sub,'commitment:bill')],[include(salary),include(salary)]])
    assert.throws(()=>project({...f,forecastDecisions}),RangeError);
});
test('card forecast outside horizon is reported but not counted',()=>{
  const f=fixture();f.cashFlowDays=10;f.forecastDecisions=[include(sub)];
  const r=project(f);
  assert.equal(r.outsideHorizonCount,1);
  assert.equal(r.extraOutflowCents,0);
  assert.equal(r.closingCents,7000);
});
test('distinct dated confirmed income is included only by explicit choice',()=>{
  const f=fixture();f.forecastDecisions=[include(salary)];
  const r=project(f);
  assert.equal(r.extraConfirmedIncomeCents,5000);
  assert.equal(r.closingCents,12000);
  assert.equal(r.completeness,'NOT_ESTABLISHED');
});
test('scenario is deterministic and does not mutate input',()=>{
  const f=fixture();f.forecastDecisions=[include(estimate),include(febBill)];
  const before=JSON.stringify(f);
  assert.deepEqual(project(f),project({...f,forecastDecisions:[...f.forecastDecisions].reverse()}));
  assert.equal(JSON.stringify(f),before);
});
