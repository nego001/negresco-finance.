import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSubscriptions as project} from '../packages/contracts/src/financial-subscriptions-v1.mjs';
const base={id:'demo',firstChargeDate:'2027-01-31',intervalMonths:1,amountCents:1000};
const run=(s=base,asOf='2027-01-01')=>project({asOf,subscriptions:[s]});
test('calendar month clamp restores original day instead of drifting',()=>{
  const r=run();
  assert.equal(r.occurrences.length,12);
  assert.deepEqual(r.occurrences.slice(0,3).map(o=>o.dueDate),['2027-01-31','2027-02-28','2027-03-31']);
  assert.equal(r.totalEstimatedCents,12000);
});
test('quarterly, semiannual and annual schedules use first paid date',()=>{
  for(const [intervalMonths,count] of [[3,4],[6,2],[12,1]])
    assert.equal(run({...base,intervalMonths}).occurrences.length,count);
  assert.equal(run({...base,firstChargeDate:'2027-02-15'}).occurrences[0].dueDate,'2027-02-15');
});
test('price changes apply on their effective date without rewriting earlier occurrences',()=>{
  const r=run({...base,priceChanges:[{effectiveDate:'2027-03-31',amountCents:1500}]});
  assert.deepEqual(r.occurrences.slice(0,3).map(o=>o.amountCents),[1000,1000,1500]);
  assert.equal(r.totalEstimatedCents,17000);
});
test('pause and cancellation skip charges on effective dates',()=>{
  const r=run({...base,pauses:[{from:'2027-02-01',until:'2027-04-01'}],cancelEffectiveDate:'2027-05-31'});
  assert.deepEqual(r.occurrences.map(o=>o.dueDate),['2027-01-31','2027-04-30']);
  assert.equal(r.totalEstimatedCents,2000);
});
test('as-of inclusion, leap day, and stable occurrence ids',()=>{
  const s={...base,firstChargeDate:'2024-02-29',intervalMonths:12};
  const a=run(s,'2027-02-28'),b=run(s,'2027-02-01');
  assert.equal(a.occurrences[0].id,'demo:2027-02-28');
  assert.equal(b.occurrences[0].id,a.occurrences[0].id);
  assert.equal(run(s,'2028-02-28').occurrences[0].dueDate,'2028-02-29');
});
test('malformed schedules and duplicate ids are rejected',()=>{
  for(const patch of [{intervalMonths:2},{firstChargeDate:'2027-02-29'},{amountCents:0},{amountCents:1.5},
    {cancelEffectiveDate:'2027-02-30'},{priceChanges:[{effectiveDate:'2027-03-01',amountCents:0}]},
    {pauses:[{from:'2027-03-01',until:'2027-04-01'},{from:'2027-03-15',until:'2027-05-01'}]}])
    assert.throws(()=>run({...base,...patch}),RangeError);
  assert.throws(()=>project({asOf:'2027-01-01',subscriptions:[base,base]}),RangeError);
});
test('projection is deterministic and never mutates or creates cash entries',()=>{
  const input={asOf:'2027-01-01',subscriptions:[base,{...base,id:'other'}]};
  const before=JSON.stringify(input),r=project(input);
  assert.deepEqual(project({...input,subscriptions:[...input.subscriptions].reverse()}),r);
  assert.equal(JSON.stringify(input),before);
  assert.equal(r.entries,undefined);
});

test('cancellation before first paid renewal avoids all projected charges',()=>{
  assert.equal(run({...base,cancelEffectiveDate:'2027-01-15'}).totalEstimatedCents,0);
  assert.equal(run({...base,cancelEffectiveDate:'2027-01-31'}).occurrences.length,0);
});
