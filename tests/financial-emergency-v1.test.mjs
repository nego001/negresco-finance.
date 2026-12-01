import test from 'node:test';
import assert from 'node:assert/strict';
import {assessEmergencyReserve as assess} from '../packages/contracts/src/financial-emergency-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:100000}],entries:[],
  reservations:[{id:'emergency',accountId:'bank',amountCents:20000},{id:'study',accountId:'bank',amountCents:10000}],
  commitments:[
    {id:'bill1',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-05',amountCents:40000},
    {id:'bill2',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-03-10',amountCents:40000},
    {id:'income',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-03-15',amountCents:30000}
  ],settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[],cardPurchases:[],cardPayments:[],forecastDecisions:[],includeGoalPlan:false,
  goals:[{id:'course',targetCents:50000,priority:1,targetDate:'2027-12-01',monthlyContributionCents:5000}],
  goalReservationLinks:[{goalId:'course',reservationId:'study'}],monthlyGoalBudgetCents:5000,goalPlanMonths:3,
  emergencyPolicy:{reservationIds:['emergency'],targetMonths:3,monthlyEssentialCents:20000,
    recoveryMonthlyCapCents:10000,minimumFreeBufferCents:5000}
});
test('designated emergency cash is counted once and target uses declared essentials',()=>{
  const r=assess(fixture());
  assert.equal(r.allocatedEmergencyCents,20000);
  assert.equal(r.coveredEmergencyCents,20000);
  assert.equal(r.otherReservedCents,10000);
  assert.equal(r.openingFreeCents,70000);
  assert.equal(r.targetCents,60000);
  assert.equal(r.targetGapCents,40000);
  assert.equal(r.coverageMonthsBasisPoints,10000);
});
test('no-receipts runway uses modeled expenses while protecting other reserves',()=>{
  const r=assess(fixture()).noReceipts;
  assert.equal(r.totalOutflowCents,80000);
  assert.equal(r.closingFreeCents,-10000);
  assert.equal(r.closingWithEmergencyCents,10000);
  assert.equal(r.firstFreeDeficitDate,'2027-03-10');
  assert.equal(r.freeDaysCovered,48);
  assert.equal(r.firstCombinedDeficitDate,null);
  assert.equal(r.combinedCoverageHorizonLimited,true);
  assert.equal(r.timeline.at(-1).emergencyUseScenarioCents,10000);
});
test('reserve exhaustion is separate from free cash deficit and use is capped',()=>{
  const f=fixture();f.commitments[1].amountCents=60000;
  const r=assess(f).noReceipts;
  assert.equal(r.firstCombinedDeficitDate,'2027-03-10');
  assert.equal(r.combinedDaysCovered,48);
  assert.equal(r.closingWithEmergencyCents,-10000);
  assert.equal(r.timeline.at(-1).emergencyUseScenarioCents,20000);
});
test('recovery preserves future cash buffer and respects monthly cap',()=>{
  const r=assess(fixture());
  assert.deepEqual(r.recovery.contributions.map(x=>x.contributionCents),[0,10000,5000]);
  assert.equal(r.recovery.plannedCents,15000);
  assert.equal(r.recovery.remainingGapCents,25000);
  assert.equal(r.recovery.completionDate,null);
});
test('existing planned goal contributions reduce recovery headroom',()=>{
  const f=fixture();f.includeGoalPlan=true;
  const r=assess(f);
  assert.equal(r.recovery.plannedCents,0);
  assert.equal(r.noReceipts.closingWithEmergencyCents,10000);
});
test('underfunded account does not claim emergency reservation is covered',()=>{
  const f=fixture();f.accounts[0].openingCents=25000;
  const r=assess(f);
  assert.equal(r.coveredEmergencyCents,0);
  assert.equal(r.unverifiedEmergencyCents,20000);
  assert.equal(r.recovery.status,'EXISTING_RESERVATIONS_UNCOVERED');
  assert.equal(r.recovery.plannedCents,null);
  assert.equal(r.noReceipts.firstCombinedDeficitDate,f.asOf);
});
test('unknown budget or recovery cap stays unknown, not zero',()=>{
  const f=fixture();f.emergencyPolicy.monthlyEssentialCents=null;
  let r=assess(f);
  assert.equal(r.targetCents,null);
  assert.equal(r.coverageMonthsBasisPoints,null);
  assert.equal(r.recovery.status,'TARGET_UNKNOWN');
  f.emergencyPolicy.monthlyEssentialCents=20000;f.emergencyPolicy.recoveryMonthlyCapCents=null;
  r=assess(f);
  assert.equal(r.recovery.status,'CAP_UNKNOWN');
  assert.equal(r.recovery.plannedCents,null);
});
test('duplicate, unknown or goal-linked emergency reservation and invalid policy fail closed',()=>{
  const f=fixture();
  for(const patch of [{reservationIds:['emergency','emergency']},{reservationIds:['missing']},{reservationIds:['study']},
    {targetMonths:0},{monthlyEssentialCents:0},{minimumFreeBufferCents:-1}])
    assert.throws(()=>assess({...f,emergencyPolicy:{...f.emergencyPolicy,...patch}}),RangeError);
});
test('scenario is deterministic, does not release funds and does not modify inputs',()=>{
  const f=fixture(),before=JSON.stringify(f),r=assess(f);
  assert.deepEqual(assess(f),r);
  assert.equal(r.executed,false);
  assert.equal(r.bankLiquidityVerified,false);
  assert.equal(r.completeness,'NOT_ESTABLISHED');
  assert.equal(JSON.stringify(f),before);
});
