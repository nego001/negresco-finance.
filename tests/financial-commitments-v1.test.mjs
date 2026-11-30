import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileCommitments as reconcile} from '../packages/contracts/src/financial-commitments-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-31',
  accounts:[{id:'bank',openingCents:100000}],
  categories:[{id:'food',name:'Alimentação',kind:'EXPENSE',archived:false},
    {id:'salary',name:'Salário',kind:'INCOME',archived:false}],
  entries:[{id:'pay1',date:'2027-01-10',kind:'EXPENSE',categoryId:'food',accountId:'bank',amountCents:3000},
    {id:'pay2',date:'2027-02-10',kind:'EXPENSE',categoryId:'food',accountId:'bank',amountCents:7000},
    {id:'rec1',date:'2027-01-20',kind:'INCOME',categoryId:'salary',accountId:'bank',amountCents:5000}],
  reservations:[],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-01-15',amountCents:10000},
    {id:'salary1',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-01-31',amountCents:20000}],
  settlements:[{commitmentId:'bill',entryId:'pay1'},{commitmentId:'bill',entryId:'pay2'},{commitmentId:'salary1',entryId:'rec1'}]
});
test('actual cash is not reduced twice by pending commitments',()=>{
  const r=reconcile(fixture());
  assert.equal(r.cash.balanceCents,102000);
  assert.equal(r.cash.expenseCents,3000);
  assert.equal(r.cash.incomeCents,5000);
  assert.equal(r.payableCents,7000);
  assert.equal(r.receivableCents,15000);
  assert.equal(r.overduePayableCents,7000);
  assert.equal(r.overdueReceivableCents,0);
});
test('partial overdue and due today statuses preserve remaining balance',()=>{
  const r=reconcile(fixture());
  assert.equal(r.commitments[0].status,'OVERDUE');
  assert.equal(r.commitments[0].paidCents,3000);
  assert.equal(r.commitments[0].settlementCount,1);
  assert.equal(r.commitments[1].status,'DUE_TODAY');
  assert.equal(r.commitments[1].remainingCents,15000);
});
test('future settlements are excluded from as-of balances',()=>{
  const f=fixture();f.asOf='2027-02-10';
  const r=reconcile(f);
  assert.equal(r.payableCents,0);
  assert.equal(r.commitments[0].status,'SETTLED');
  assert.equal(r.cash.balanceCents,95000);
  assert.equal(r.overdueReceivableCents,15000);
});
test('future-issued commitments are not yet visible',()=>{
  const f=fixture();f.commitments.push({id:'future',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-02-01',dueDate:'2027-02-15',amountCents:1000});
  const r=reconcile(f);
  assert.equal(r.futureIssuedCount,1);
  assert.equal(r.payableCents,7000);
});
test('open and partial before maturity are distinct',()=>{
  const f=fixture();f.asOf='2027-01-11';
  const r=reconcile(f);
  assert.equal(r.commitments[0].status,'PARTIAL');
  assert.equal(r.commitments[1].status,'OPEN');
});
test('duplicate settlement and overpayment are rejected including future entries',()=>{
  const f=fixture();
  assert.throws(()=>reconcile({...f,settlements:[...f.settlements,f.settlements[0]]}),RangeError);
  f.commitments[0].amountCents=9999;
  assert.throws(()=>reconcile(f),RangeError);
});
test('unknown or incompatible ledger links fail closed',()=>{
  const f=fixture();
  for(const s of [{commitmentId:'missing',entryId:'pay1'},{commitmentId:'bill',entryId:'rec1'},
    {commitmentId:'bill',entryId:'missing'}]){
    assert.throws(()=>reconcile({...f,settlements:[s]}),RangeError);
  }
  f.commitments[0].issuedDate='2027-01-11';
  assert.throws(()=>reconcile(f),RangeError);
});
test('invalid commitment identity, date, category and amount are rejected',()=>{
  const f=fixture(),c=f.commitments[0];
  for(const patch of [{dueDate:'2027-02-29'},{dueDate:'2026-12-31'},{categoryId:'salary'},{amountCents:0},{amountCents:1.5},{kind:'TRANSFER'}]){
    assert.throws(()=>reconcile({...f,commitments:[{...c,...patch},f.commitments[1]]}),RangeError);
  }
  assert.throws(()=>reconcile({...f,commitments:[...f.commitments,c]}),RangeError);
});
test('settlement reconciliation is deterministic and does not mutate inputs',()=>{
  const f=fixture(),before=JSON.stringify(f),r=reconcile(f);
  assert.deepEqual(reconcile({...f,entries:[...f.entries].reverse(),commitments:[...f.commitments].reverse(),settlements:[...f.settlements].reverse()}),r);
  assert.equal(JSON.stringify(f),before);
});
