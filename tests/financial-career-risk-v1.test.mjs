import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCareerRisk as project} from '../packages/contracts/src/financial-career-risk-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:400,
  accounts:[{id:'bank',openingCents:100000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:20000}],
  commitments:[
    {id:'lastSalary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-02-10',amountCents:30000},
    {id:'laterSalary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-03-10',amountCents:40000},
    {id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-03-15',amountCents:50000}],
  settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:100000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'old',cardId:'card',date:'2027-01-20',totalCents:60000,installments:3,categoryId:'tech'}],cardPayments:[],
  profile:{consent:true,mode:'APPRENTICE',essentialsComplete:false,incomeSources:[
    {id:'new',kind:'FIXED',startDate:'2027-03-01',endDate:null,estimatedMonthlyCents:50000,payDay:25,
      confirmedPayments:[{date:'2027-03-25',amountCents:50000}]}],essentials:[]},
  forecastDecisions:[{forecastId:'profile:CONFIRMED_INCOME:new:2027-03-25',action:'INCLUDE_DISTINCT'}],
  includeGoalPlan:false,
  careerScenario:{lastIncomeDate:'2027-02-10',replacementIncomeForecastIds:[],pauseFutureGoalContributions:true}
});
const replacement='profile:CONFIRMED_INCOME:new:2027-03-25';
test('interruption excludes future receipts but retains all scheduled outflows',()=>{
  const r=project(fixture()),n=r.noReplacement;
  assert.equal(n.contractClosingCents,110000);
  assert.equal(n.contractUnreservedCents,90000);
  assert.equal(n.closingCents,20000);
  assert.equal(n.closingUnreservedCents,0);
  assert.equal(n.removedReceiptsCents,90000);
  assert.equal(r.recordedObligationsDueAfterCutoffCents,90000);
  assert.equal(r.recordedObligationsDueAfterCutoffCount,3);
  assert.equal(r.withConfirmedReplacement,null);
});
test('explicit confirmed replacement restores only the selected dated amount',()=>{
  const f=fixture();f.careerScenario.replacementIncomeForecastIds=[replacement];
  const r=project(f);
  assert.equal(r.withConfirmedReplacement.replacementIncomeCents,50000);
  assert.equal(r.withConfirmedReplacement.closingCents,70000);
  assert.equal(r.withConfirmedReplacement.removedReceiptsCents,40000);
  assert.equal(r.noReplacement.closingCents,20000);
});
test('estimated and unmatched replacement income is rejected',()=>{
  const f=fixture();
  for(const ids of [['missing'],[replacement,replacement],['profile:ESTIMATED_INCOME:new:2027-04-25']])
    assert.throws(()=>project({...f,careerScenario:{...f.careerScenario,replacementIncomeForecastIds:ids}}),RangeError);
  f.forecastDecisions=[];f.careerScenario.replacementIncomeForecastIds=[replacement];
  assert.throws(()=>project(f),RangeError);
});
test('first cash and unreserved deficits remain distinct',()=>{
  const f=fixture();f.accounts[0].openingCents=70000;
  const n=project(f).noReplacement;
  assert.equal(n.postContractUnreservedDeficitDate,'2027-03-15');
  assert.equal(n.postContractCashDeficitDate,'2027-04-10');
  assert.equal(n.daysUntilPostContractCashDeficit,59);
});
test('three six and twelve month checkpoints are anchored to last income date',()=>{
  const r=project(fixture());
  assert.deepEqual(r.noReplacement.checkpoints.map(x=>x.date),['2027-05-10','2027-08-10','2028-02-10']);
  assert.equal(r.noReplacement.checkpoints[2].closingCents,20000);
  const f=fixture();f.cashFlowDays=100;
  const short=project(f);
  assert.equal(short.noReplacement.checkpoints[0].status,'OUTSIDE_HORIZON');
  assert.equal(short.noReplacement.checkpoints[0].closingCents,null);
});
test('pausing planned goal contributions preserves free cash without releasing existing reserves',()=>{
  const f=fixture();f.includeGoalPlan=true;f.goals=[{id:'goal',targetCents:60000,priority:1,targetDate:'2027-12-01',monthlyContributionCents:10000}];
  f.goalReservationLinks=[{goalId:'goal',reservationId:'reserve'}];f.monthlyGoalBudgetCents=10000;f.goalPlanMonths=4;
  const paused=project(f).noReplacement;
  assert.equal(paused.pausedContributionsCents,40000);
  assert.equal(paused.closingUnreservedCents,0);
  f.careerScenario.pauseFutureGoalContributions=false;
  const continued=project(f).noReplacement;
  assert.equal(continued.closingCents,paused.closingCents);
  assert.equal(continued.closingUnreservedCents,-40000);
});
test('invalid cutoff fails closed and no employment prediction is claimed',()=>{
  const f=fixture();
  for(const lastIncomeDate of ['2027-01-19','2029-01-01','2027-02-29'])
    assert.throws(()=>project({...f,careerScenario:{...f.careerScenario,lastIncomeDate}}),RangeError);
  const before=JSON.stringify(f),r=project(f);
  assert.equal(r.employmentPredicted,false);
  assert.equal(r.completeness,'NOT_ESTABLISHED');
  assert.equal(r.executed,false);
  assert.equal(JSON.stringify(f),before);
  assert.deepEqual(project(f),r);
});
