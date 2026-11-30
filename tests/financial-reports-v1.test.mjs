import test from 'node:test';
import assert from 'node:assert/strict';
import {compareFinancialPeriods as compare} from '../packages/contracts/src/financial-reports-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-03-15',
  historyFrom:'2027-03-01',historyTo:'2027-03-15',comparison:{from:'2027-02-01',to:'2027-02-15'},
  accounts:[{id:'bank',openingCents:50000}],reservations:[],
  entries:[
    {id:'i1',date:'2027-02-03',kind:'INCOME',accountId:'bank',categoryId:'salary',amountCents:20000},
    {id:'e1',date:'2027-02-04',kind:'EXPENSE',accountId:'bank',categoryId:'food',amountCents:4000},
    {id:'e2',date:'2027-02-05',kind:'EXPENSE',accountId:'bank',categoryId:'travel',amountCents:1000},
    {id:'i2',date:'2027-03-03',kind:'INCOME',accountId:'bank',categoryId:'salary',amountCents:25000},
    {id:'e3',date:'2027-03-04',kind:'EXPENSE',accountId:'bank',categoryId:'food',amountCents:6000},
    {id:'e4',date:'2027-03-05',kind:'EXPENSE',accountId:'bank',categoryId:'study',amountCents:2000},
    {id:'pay',date:'2027-03-10',kind:'EXPENSE',accountId:'bank',categoryId:'invoice',amountCents:1000}
  ],
  cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'p',cardId:'card',date:'2027-02-10',totalCents:2000,installments:2,categoryId:'tech'},
    {id:'p2',cardId:'card',date:'2027-03-11',totalCents:3000,installments:1,categoryId:'tech'}],
  cardPayments:[{invoiceId:'card:2027-02',entryId:'pay'}]
});
test('equal-length periods compare expenses and credit activity separately',()=>{
  const r=compare(fixture());
  assert.equal(r.previous.days,15);
  assert.equal(r.current.days,15);
  assert.equal(r.metrics.incomeCents.changeBasisPoints,2500);
  assert.equal(r.metrics.cashExpenseCents.differenceCents,3000);
  assert.equal(r.metrics.cashExpenseCents.changeBasisPoints,6000);
  assert.equal(r.metrics.creditPurchaseCents.changeBasisPoints,5000);
  assert.equal(r.metrics.invoicePaymentCents.differenceCents,1000);
  assert.equal(r.current.balanceDeltaCents,16000);
});
test('zero baseline does not generate infinite or fictional growth',()=>{
  const r=compare(fixture());
  assert.equal(r.metrics.invoicePaymentCents.changeBasisPoints,null);
  assert.equal(r.metrics.invoicePaymentCents.relativeStatus,'NO_BASELINE');
  assert.equal(r.metrics.internalTransferCents.trend,'UNCHANGED');
  assert.equal(r.metrics.internalTransferCents.changeBasisPoints,null);
});
test('category changes retain new and disappeared categories and separate rankings',()=>{
  const r=compare(fixture()),c=id=>r.categories.find(x=>x.categoryId===id);
  assert.equal(c('travel').changeBasisPoints,-10000);
  assert.equal(c('study').relativeStatus,'NO_BASELINE');
  assert.equal(c('food').differenceCents,2000);
  assert.deepEqual(r.topCashExpenseCategories,[{categoryId:'food',amountCents:6000},{categoryId:'study',amountCents:2000}]);
  assert.deepEqual(r.topCreditPurchaseCategories,[{categoryId:'tech',amountCents:3000}]);
});
test('overlapping, unequal and reverse chronological ranges fail closed',()=>{
  const f=fixture();
  for(const comparison of [{from:'2027-02-02',to:'2027-02-15'},{from:'2027-03-01',to:'2027-03-15'},{from:'2027-02-29',to:'2027-03-14'}])
    assert.throws(()=>compare({...f,comparison}),RangeError);
  assert.throws(()=>compare({...f,historyFrom:'2027-02-01',historyTo:'2027-02-15',comparison:{from:'2027-03-01',to:'2027-03-15'}}),RangeError);
});
test('shared filters affect activity, not selected account balances',()=>{
  const f=fixture();f.historyFilters={categoryIds:['food']};
  const r=compare(f);
  assert.equal(r.metrics.incomeCents.currentCents,0);
  assert.equal(r.metrics.cashExpenseCents.currentCents,6000);
  assert.equal(r.current.balanceDeltaCents,16000);
  assert.deepEqual(r.scope.categoryIds,['food']);
});
test('aggregate reports expose no transaction rows, payment references or export authorization',()=>{
  const r=compare(fixture());
  assert.equal(r.aggregateOnly,true);
  assert.equal(r.exportAuthorized,false);
  assert.equal(r.current.cashRows,undefined);
  assert.equal(r.current.creditRows,undefined);
  assert.equal(r.cashAndCreditAreSeparate,true);
});
test('comparison is deterministic and does not modify input',()=>{
  const f=fixture(),before=JSON.stringify(f);
  assert.deepEqual(compare(f),compare({...f,entries:[...f.entries].reverse(),cardPurchases:[...f.cardPurchases].reverse()}));
  assert.equal(JSON.stringify(f),before);
});
