import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileObligations as reconcile} from '../packages/contracts/src/financial-obligations-v1.mjs';
const fixture=()=>({
  state:{openingDate:'2027-01-01',asOf:'2027-01-15',accounts:[{id:'cash',openingCents:30000}],
    categories:[{id:'rent',name:'Aluguel',kind:'EXPENSE',archived:false},{id:'salary',name:'Salário',kind:'INCOME',archived:false}],
    entries:[{id:'p1',date:'2027-01-05',kind:'EXPENSE',accountId:'cash',categoryId:'rent',amountCents:4000},
      {id:'p2',date:'2027-01-10',kind:'EXPENSE',accountId:'cash',categoryId:'rent',amountCents:6000},
      {id:'r1',date:'2027-01-10',kind:'INCOME',accountId:'cash',categoryId:'salary',amountCents:5000},
      {id:'future',date:'2027-01-20',kind:'EXPENSE',accountId:'cash',categoryId:'rent',amountCents:2000}],reservations:[]},
  obligations:[{id:'rent1',kind:'PAYABLE',dueDate:'2027-01-08',amountCents:12000,categoryId:'rent'},
    {id:'rent2',kind:'PAYABLE',dueDate:'2027-01-15',amountCents:8000,categoryId:'rent'},
    {id:'salary1',kind:'RECEIVABLE',dueDate:'2027-01-20',amountCents:5000,categoryId:'salary'}],
  settlements:[{obligationId:'rent1',entryId:'p1'},{obligationId:'rent1',entryId:'p2'},{obligationId:'salary1',entryId:'r1'}]
});
const run=f=>reconcile(f.state,f.obligations,f.settlements);
test('partial overdue, due today and settled receivable reconcile independently',()=>{
  const r=run(fixture());
  assert.equal(r.cash.balanceCents,25000);
  assert.deepEqual(r.obligations.map(o=>[o.id,o.status,o.remainingCents]),[['rent1','PARTIAL_OVERDUE',2000],['rent2','DUE_TODAY',8000],['salary1','SETTLED',0]]);
  assert.deepEqual(r.payable,{openCents:10000,overdueCents:2000,settledCents:10000});
  assert.deepEqual(r.receivable,{openCents:0,overdueCents:0,settledCents:5000});
});
test('commitments and settlement links never duplicate cash movements',()=>{
  const f=fixture(),before=run(f).cash;
  assert.deepEqual(reconcile(f.state,[],[]).cash,before);
  assert.deepEqual(reconcile(f.state,f.obligations,[]).cash,before);
});
test('duplicate settlement and payment linked to multiple obligations are rejected',()=>{
  const f=fixture();
  for(const extra of [f.settlements[0],{obligationId:'rent2',entryId:'p1'}])
    assert.throws(()=>reconcile(f.state,f.obligations,[...f.settlements,extra]),RangeError);
});
test('wrong direction, unknown entries and future postings cannot settle',()=>{
  const f=fixture();
  for(const s of [{obligationId:'rent1',entryId:'r1'},{obligationId:'rent1',entryId:'missing'},{obligationId:'rent1',entryId:'future'},{obligationId:'missing',entryId:'p1'}])
    assert.throws(()=>reconcile(f.state,f.obligations,[s]),RangeError);
});
test('overpayment, duplicate obligations and invalid calendar dates fail closed',()=>{
  const f=fixture();
  for(const obligations of [[...f.obligations,f.obligations[0]],f.obligations.map(o=>o.id==='rent1'?{...o,amountCents:9000}:o),f.obligations.map(o=>({...o,dueDate:'2027-02-29'}))])
    assert.throws(()=>reconcile(f.state,obligations,f.settlements),RangeError);
});
test('partial before due, overdue without payments and future open states are distinct',()=>{
  const f=fixture();f.obligations[0].dueDate='2027-02-01';f.obligations[1].dueDate='2027-01-01';f.settlements=f.settlements.slice(0,1);
  const r=run(f);
  assert.deepEqual(r.obligations.map(o=>o.status),['OVERDUE','OPEN','PARTIAL']);
});
test('read-only output is deterministic across permutations',()=>{
  const f=fixture(),before=JSON.stringify(f),r=run(f);
  assert.deepEqual(reconcile(f.state,[...f.obligations].reverse(),[...f.settlements].reverse()),r);
  assert.equal(JSON.stringify(f),before);
});
