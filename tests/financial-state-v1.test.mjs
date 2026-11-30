import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileFinancialState as reconcile} from '../packages/contracts/src/financial-state-v1.mjs';

const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-31',
  accounts:[{id:'cash',openingCents:10000},{id:'bank',openingCents:20000}],
  entries:[
    {id:'a',date:'2027-01-02',kind:'INCOME',accountId:'bank',categoryId:'salary',amountCents:5000},
    {id:'b',date:'2027-01-03',kind:'TRANSFER',accountId:'bank',toAccountId:'cash',amountCents:8000},
    {id:'c',date:'2027-01-04',kind:'EXPENSE',accountId:'cash',categoryId:'food',amountCents:2000}],
  reservations:[{id:'goal',accountId:'cash',amountCents:4000}]
});
test('FIN-01 reconciles opening, income, expense and internal transfers',()=>{
  const r=reconcile(fixture());
  assert.equal(r.balanceCents,33000);
  assert.equal(r.incomeCents,5000);
  assert.equal(r.expenseCents,2000);
  assert.deepEqual(r.accounts.map(a=>a.balanceCents),[17000,16000]);
});
test('reservations do not subtract from the actual balance or create expenses',()=>{
  const f=fixture(),r=reconcile(f);
  assert.equal(r.reservedCents,4000);
  assert.equal(r.unreservedCents,29000);
  assert.equal(reconcile({...f,reservations:[]}).balanceCents,r.balanceCents);
});
test('account-level reservation shortfalls are not hidden by other accounts',()=>{
  const f=fixture();f.reservations[0].amountCents=20000;
  const r=reconcile(f);
  assert.equal(r.balanceCents,33000);
  assert.equal(r.reservationShortfallCents,4000);
  assert.equal(r.accounts.find(a=>a.id==='cash').unreservedCents,-4000);
});
test('future entries are excluded but counted; inputs remain unchanged',()=>{
  const f=fixture();f.entries.push({...f.entries[0],id:'future',date:'2027-02-01'});
  const before=JSON.stringify(f),r=reconcile(f);
  assert.equal(r.futureCount,1);
  assert.equal(r.balanceCents,33000);
  assert.equal(JSON.stringify(f),before);
  assert.deepEqual(reconcile({...f,accounts:[...f.accounts].reverse(),entries:[...f.entries].reverse()}),r);
});
test('duplicate identities, malformed dates and fractional or negative amounts are rejected',()=>{
  const f=fixture();
  assert.throws(()=>reconcile({...f,entries:[...f.entries,f.entries[0]]}),RangeError);
  assert.throws(()=>reconcile({...f,accounts:[...f.accounts,f.accounts[0]]}),RangeError);
  assert.throws(()=>reconcile({...f,reservations:[...f.reservations,f.reservations[0]]}),RangeError);
  for(const patch of [{date:'2027-02-29'},{date:'2026-12-31'},{amountCents:1.5},{amountCents:-1},{amountCents:Infinity},{accountId:'missing'}])
    assert.throws(()=>reconcile({...f,entries:[{...f.entries[0],...patch}]}),RangeError);
});
test('ambiguous transfers and invalid reservation accounts fail closed',()=>{
  const f=fixture();
  for(const patch of [{toAccountId:'bank'},{toAccountId:'missing'},{categoryId:'food'}])
    assert.throws(()=>reconcile({...f,entries:[{...f.entries[1],...patch}]}),RangeError);
  assert.throws(()=>reconcile({...f,reservations:[{...f.reservations[0],accountId:'missing'}]}),RangeError);
});
test('signed cash balance and precise one-cent movements are preserved',()=>{
  const f=fixture();f.accounts=[{id:'cash',openingCents:-1}];f.entries=[{...f.entries[2],amountCents:1}];f.reservations=[];
  const r=reconcile(f);
  assert.equal(r.balanceCents,-2);
  assert.equal(r.unreservedCents,-2);
  assert.equal(r.reservationShortfallCents,0);
});
