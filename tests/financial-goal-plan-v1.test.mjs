import test from 'node:test';
import assert from 'node:assert/strict';
import {planGoalContributions as plan} from '../packages/contracts/src/financial-goal-plan-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-31',accounts:[{id:'bank',openingCents:10000}],entries:[],reservations:[],
  goals:[{id:'study',targetCents:25000,priority:1,targetDate:'2027-04-30',monthlyContributionCents:10000},
    {id:'travel',targetCents:10000,priority:2,targetDate:'2027-03-15',monthlyContributionCents:8000}],
  goalReservationLinks:[],monthlyGoalBudgetCents:12000,goalPlanMonths:4
});
test('priority-first allocations never exceed declared budget or goal caps',()=>{
  const r=plan(fixture());
  assert.deepEqual(r.months.map(m=>m.allocations.map(a=>a.amountCents)),[[10000,2000],[10000,2000],[5000,6000],[]]);
  assert.equal(r.plannedTotalCents,35000);
  assert.equal(r.unallocatedTotalCents,13000);
  assert.equal(r.goals[0].estimatedCompletionDate,'2027-04-30');
  assert.equal(r.goals[1].estimatedCompletionDate,'2027-04-30');
});
test('deadline between contribution dates captures shortfall before next deposit',()=>{
  const r=plan(fixture());
  assert.equal(r.goals[1].deadlineRemainingCents,8000);
  assert.equal(r.goals[1].deadlineStatus,'SHORTFALL_SCENARIO');
  assert.equal(r.goals[0].deadlineStatus,'MET_SCENARIO');
});
test('unknown and zero budget have distinct outcomes',()=>{
  const f=fixture();delete f.monthlyGoalBudgetCents;
  assert.equal(plan(f).status,'BUDGET_UNKNOWN');
  assert.equal(plan(f).plannedTotalCents,null);
  f.monthlyGoalBudgetCents=0;
  const r=plan(f);
  assert.equal(r.status,'SCENARIO_ONLY');
  assert.equal(r.plannedTotalCents,0);
  assert.equal(r.goals[0].deadlineRemainingCents,25000);
});
test('covered reserves reduce needed contributions without moving cash',()=>{
  const f=fixture();f.reservations=[{id:'reserve',accountId:'bank',amountCents:10000}];
  f.goalReservationLinks=[{goalId:'study',reservationId:'reserve'}];
  const r=plan(f);
  assert.equal(r.goals[0].contributedCents,15000);
  assert.equal(r.plannedTotalCents,25000);
  assert.equal(r.executed,false);
});
test('already funded goals and contributions capped at zero are respected',()=>{
  const f=fixture();f.goals[0].targetCents=10000;f.reservations=[{id:'reserve',accountId:'bank',amountCents:10000}];
  f.goalReservationLinks=[{goalId:'study',reservationId:'reserve'}];
  f.goals[1].monthlyContributionCents=0;
  const r=plan(f);
  assert.equal(r.plannedTotalCents,0);
  assert.equal(r.goals[0].estimatedCompletionDate,'2027-01-31');
  assert.equal(r.goals[1].remainingCents,10000);
});
test('priority ties use deadlines, then stable identities; no source mutation',()=>{
  const f=fixture();f.goals[0].priority=2;
  const before=JSON.stringify(f),r=plan(f);
  assert.equal(r.months[0].allocations[0].goalId,'travel');
  assert.deepEqual(plan({...f,goals:[...f.goals].reverse()}),r);
  assert.equal(JSON.stringify(f),before);
});
test('bounded horizon and unsupported calendar are rejected',()=>{
  const f=fixture();
  for(const goalPlanMonths of [0,121,1.5,undefined])assert.throws(()=>plan({...f,goalPlanMonths}),RangeError);
  assert.throws(()=>plan({...f,asOf:'2100-12-31'}),RangeError);
});
test('unreached deadlines beyond horizon are explicitly unknown',()=>{
  const f=fixture();f.goalPlanMonths=1;
  const r=plan(f);
  assert.equal(r.goals[0].deadlineStatus,'BEYOND_HORIZON');
  assert.equal(r.goals[0].deadlineRemainingCents,null);
});
