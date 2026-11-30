import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileFinancialState as reconcile} from '../packages/contracts/src/financial-state-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-31',
  accounts:[{id:'cash',openingCents:10000},{id:'bank',openingCents:0}],
  categories:[{id:'salary',name:'Salário',kind:'INCOME',archived:false},
    {id:'food',name:'Alimentação',kind:'EXPENSE',archived:true},
    {id:'transport',name:'Transporte',kind:'EXPENSE',archived:false}],
  entries:[{id:'a',date:'2027-01-02',kind:'INCOME',accountId:'cash',categoryId:'salary',amountCents:5000},
    {id:'b',date:'2027-01-03',kind:'EXPENSE',accountId:'cash',categoryId:'food',amountCents:1200},
    {id:'c',date:'2027-01-04',kind:'TRANSFER',accountId:'cash',toAccountId:'bank',amountCents:4000},
    {id:'d',date:'2027-02-01',kind:'EXPENSE',accountId:'bank',categoryId:'transport',amountCents:900}],
  reservations:[]
});
test('custom categories reconcile all recorded movements and exclude transfers and future entries',()=>{
  const r=reconcile(fixture());
  assert.equal(r.balanceCents,13800);
  assert.equal(r.incomeCents,5000);
  assert.equal(r.expenseCents,1200);
  assert.deepEqual(r.categoryTotals.map(({id,amountCents,count})=>[id,amountCents,count]),
    [['food',1200,1],['salary',5000,1],['transport',0,0]]);
});
test('archived categories retain historical totals and stable identity on rename',()=>{
  const f=fixture(),before=reconcile(f);f.categories[1].name='Mercado e refeições';
  const after=reconcile(f);
  assert.equal(after.categoryTotals[0].archived,true);
  assert.equal(after.categoryTotals[0].amountCents,before.categoryTotals[0].amountCents);
  assert.equal(after.balanceCents,before.balanceCents);
});
test('unknown or incompatible categories are rejected even for future entries',()=>{
  const f=fixture();
  for(const categoryId of ['missing','salary']){
    const entries=f.entries.map(e=>e.id==='d'?{...e,categoryId}:e);
    assert.throws(()=>reconcile({...f,entries}),RangeError);
  }
});
test('duplicate ids and normalized names are rejected within a category kind',()=>{
  const f=fixture();
  assert.throws(()=>reconcile({...f,categories:[...f.categories,f.categories[0]]}),RangeError);
  assert.throws(()=>reconcile({...f,categories:[...f.categories,{id:'food2',name:'ALIMENTAÇÃO',kind:'EXPENSE',archived:false}]}),RangeError);
  assert.throws(()=>reconcile({...f,categories:[...f.categories,{id:'food2',name:'Ａlimentação',kind:'EXPENSE',archived:false}]}),RangeError);
});
test('invalid category names and flags fail closed',()=>{
  const f=fixture();
  for(const patch of [{name:''},{name:' x'},{name:'x\n y'},{name:'x\u202ey'},{name:'x'.repeat(81)},{kind:'TRANSFER'},{archived:'false'}]){
    assert.throws(()=>reconcile({...f,categories:[{...f.categories[0],...patch},...f.categories.slice(1)]}),RangeError);
  }
});
test('registry aggregation is deterministic and does not mutate inputs',()=>{
  const f=fixture(),before=JSON.stringify(f),r=reconcile(f);
  assert.deepEqual(reconcile({...f,categories:[...f.categories].reverse(),entries:[...f.entries].reverse()}),r);
  assert.equal(JSON.stringify(f),before);
});
