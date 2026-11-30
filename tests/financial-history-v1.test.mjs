import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFinancialHistory as history} from '../packages/contracts/src/financial-history-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-03-15',historyFrom:'2027-02-01',historyTo:'2027-03-15',
  accounts:[{id:'bank',openingCents:10000},{id:'wallet',openingCents:2000}],reservations:[],
  entries:[
    {id:'old',date:'2027-01-10',kind:'INCOME',accountId:'bank',categoryId:'salary',amountCents:5000},
    {id:'income',date:'2027-02-05',kind:'INCOME',accountId:'bank',categoryId:'salary',amountCents:4000},
    {id:'food',date:'2027-02-06',kind:'EXPENSE',accountId:'wallet',categoryId:'food',amountCents:300},
    {id:'move',date:'2027-02-07',kind:'TRANSFER',accountId:'bank',toAccountId:'wallet',amountCents:1000},
    {id:'payment',date:'2027-03-10',kind:'EXPENSE',accountId:'bank',categoryId:'invoice',amountCents:1000},
    {id:'future',date:'2027-03-16',kind:'EXPENSE',accountId:'bank',categoryId:'food',amountCents:600}
  ],
  cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'purchase',cardId:'card',date:'2027-02-10',totalCents:2000,installments:2,categoryId:'tech'}],
  cardPayments:[{invoiceId:'card:2027-02',entryId:'payment'}]
});
test('period balances reconcile actual cash; credit purchases are a distinct basis',()=>{
  const r=history(fixture());
  assert.equal(r.openingCents,17000);
  assert.equal(r.closingCents,19700);
  assert.equal(r.balanceDeltaCents,2700);
  assert.equal(r.activity.incomeCents,4000);
  assert.equal(r.activity.cashExpenseCents,300);
  assert.equal(r.activity.invoicePaymentCents,1000);
  assert.equal(r.activity.creditPurchaseCents,2000);
  assert.equal(r.activity.internalTransferCents,1000);
  assert.equal(r.cashAndCreditAreSeparate,true);
});
test('monthly report marks incomplete periods and separates payment dates from purchase dates',()=>{
  const r=history(fixture());
  assert.deepEqual(r.months.map(m=>[m.month,m.partial,m.creditPurchaseCents,m.invoicePaymentCents]),
    [['2027-02',false,2000,0],['2027-03',true,0,1000]]);
});
test('account filters preserve boundary transfers without treating them as income or expense',()=>{
  const f=fixture();f.historyFilters={accountIds:['wallet']};
  const r=history(f);
  assert.equal(r.openingCents,2000);
  assert.equal(r.closingCents,2700);
  assert.equal(r.activity.transferInCents,1000);
  assert.equal(r.activity.incomeCents,0);
  assert.equal(r.activity.cashExpenseCents,300);
  assert.equal(r.activity.creditPurchaseCents,2000);
  f.historyFilters={accountIds:['bank']};
  assert.equal(history(f).activity.transferOutCents,1000);
});
test('category filters affect activity but not account balance; card filter is independent',()=>{
  const f=fixture();f.historyFilters={categoryIds:['tech']};
  const r=history(f);
  assert.equal(r.closingCents,19700);
  assert.equal(r.activity.incomeCents,0);
  assert.equal(r.activity.creditPurchaseCents,2000);
  assert.deepEqual(r.categoryTotals,[{categoryId:'tech',kind:'creditPurchaseCents',amountCents:2000,count:1}]);
  f.historyFilters={cardIds:[]};
  assert.equal(history(f).activity.creditPurchaseCents,0);
  assert.equal(history(f).activity.invoicePaymentCents,1000);
});
test('empty months remain visible, with historical period boundaries',()=>{
  const f=fixture();f.historyFrom='2027-01-15';f.historyTo='2027-01-31';
  const r=history(f);
  assert.equal(r.openingCents,17000);
  assert.equal(r.closingCents,17000);
  assert.equal(r.months[0].partial,true);
  assert.equal(r.activity.incomeCents,0);
});
test('invalid filters, unsupported dates and excessive horizons are rejected',()=>{
  const f=fixture();
  for(const historyFilters of [{accountIds:['bad']},{cardIds:['card','card']},{categoryIds:['missing']},{unknown:[]}])
    assert.throws(()=>history({...f,historyFilters}),RangeError);
  for(const patch of [{historyFrom:'2027-02-29'},{historyFrom:'2026-12-31'},{historyTo:'2027-03-16'},{historyTo:'2027-01-01'}])
    assert.throws(()=>history({...f,...patch}),RangeError);
  assert.throws(()=>history({...f,openingDate:'2000-01-01',historyFrom:'2000-01-01'}),RangeError);
});
test('history is deterministic and read-only',()=>{
  const f=fixture(),before=JSON.stringify(f);
  assert.deepEqual(history(f),history({...f,entries:[...f.entries].reverse(),accounts:[...f.accounts].reverse()}));
  assert.equal(JSON.stringify(f),before);
});
