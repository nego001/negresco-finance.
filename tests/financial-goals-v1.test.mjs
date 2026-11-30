import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileGoals as reconcile} from '../packages/contracts/src/financial-goals-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-31',
  accounts:[{id:'bank',openingCents:100000},{id:'wallet',openingCents:10000}],entries:[],
  reservations:[{id:'r1',accountId:'bank',amountCents:20000},{id:'r2',accountId:'bank',amountCents:10000},{id:'r3',accountId:'wallet',amountCents:2000}],
  goals:[{id:'study',targetCents:50000,priority:1,targetDate:'2027-05-31',monthlyContributionCents:10000},
    {id:'travel',targetCents:20000,priority:2,targetDate:'2027-02-28',monthlyContributionCents:5000}],
  goalReservationLinks:[{goalId:'study',reservationId:'r1'},{goalId:'travel',reservationId:'r2'}],
  monthlyGoalBudgetCents:12000
});
test('goals reconcile reservations without deducting cash or allocating twice',()=>{
  const r=reconcile(fixture());
  assert.equal(r.cash.balanceCents,110000);
  assert.equal(r.cash.reservedCents,32000);
  assert.equal(r.allocatedCents,30000);
  assert.equal(r.unassignedReservedCents,2000);
  assert.equal(r.coveredCents,30000);
  assert.equal(r.goals[0].progressBasisPoints,4000);
  assert.equal(r.goals[0].remainingCents,30000);
});
test('priority, calendar clamp and completion scenario are deterministic',()=>{
  const r=reconcile(fixture());
  assert.equal(r.goals[0].id,'study');
  assert.equal(r.goals[0].monthsToComplete,3);
  assert.equal(r.goals[0].estimatedCompletionDate,'2027-04-30');
  assert.equal(r.goals[0].deadlineStatus,'ON_TRACK_SCENARIO');
  assert.equal(r.goals[1].estimatedCompletionDate,'2027-03-31');
  assert.equal(r.goals[1].deadlineStatus,'LATE_SCENARIO');
});
test('combined contribution conflict is explicit and budget absence stays unknown',()=>{
  const f=fixture(),r=reconcile(f);
  assert.equal(r.plannedMonthlyCents,15000);
  assert.equal(r.monthlyConflictCents,3000);
  assert.equal(r.scenarioStatus,'CONFLICT');
  delete f.monthlyGoalBudgetCents;
  assert.equal(reconcile(f).monthlyConflictCents,null);
  assert.equal(reconcile(f).scenarioStatus,'BUDGET_UNKNOWN');
  f.monthlyGoalBudgetCents=15000;
  assert.equal(reconcile(f).scenarioStatus,'WITHIN_DECLARED_BUDGET');
});
test('overallocated accounts cannot establish covered goal funds',()=>{
  const f=fixture();f.accounts[0].openingCents=25000;
  const r=reconcile(f);
  assert.equal(r.coveredCents,0);
  assert.equal(r.unverifiedCents,30000);
  assert.equal(r.goals[0].progressBasisPoints,0);
  assert.equal(r.goals[0].remainingCents,50000);
});
test('funded and zero-contribution goals are distinct',()=>{
  const f=fixture();f.goals[0].targetCents=20000;f.goals[1].monthlyContributionCents=0;
  const r=reconcile(f);
  assert.equal(r.goals[0].deadlineStatus,'FUNDED');
  assert.equal(r.goals[0].monthsToComplete,0);
  assert.equal(r.goals[1].monthsToComplete,null);
  assert.equal(r.goals[1].deadlineStatus,'UNKNOWN');
  assert.equal(r.plannedMonthlyCents,0);
});
test('duplicate reservation assignments, invalid goals and invalid budgets fail closed',()=>{
  const f=fixture(),g=f.goals[0],l=f.goalReservationLinks[0];
  for(const links of [[l,l],[l,{goalId:'travel',reservationId:'r1'}],[{...l,goalId:'missing'}],[{...l,reservationId:'missing'}]])
    assert.throws(()=>reconcile({...f,goalReservationLinks:links}),RangeError);
  for(const patch of [{priority:0},{targetCents:0},{targetDate:'2027-02-29'},{monthlyContributionCents:-1}])
    assert.throws(()=>reconcile({...f,goals:[{...g,...patch},f.goals[1]]}),RangeError);
  assert.throws(()=>reconcile({...f,monthlyGoalBudgetCents:1.5}),RangeError);
});
test('expired targets and long horizons are not reported as achievable dates',()=>{
  const f=fixture();f.goals[0].targetDate='2027-01-01';f.goals[1].monthlyContributionCents=1;
  const r=reconcile(f);
  assert.equal(r.goals[0].deadlineStatus,'DEADLINE_REACHED');
  assert.equal(r.goals[1].estimatedCompletionDate,null);
});
test('input is unchanged and sorting is independent of insertion order',()=>{
  const f=fixture(),before=JSON.stringify(f);
  assert.deepEqual(reconcile(f),reconcile({...f,goals:[...f.goals].reverse(),goalReservationLinks:[...f.goalReservationLinks].reverse()}));
  assert.equal(JSON.stringify(f),before);
});
