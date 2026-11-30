import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePurchaseQuotes,compareEarlyPayoff} from '../packages/contracts/src/financial-credit-quotes-v1.mjs';
import {reconcileCards} from '../packages/contracts/src/financial-cards-v1.mjs';
const quote=()=>({cashPriceCents:100000,creditPrincipalCents:110000,creditTotalCents:125001,downPaymentCents:20000,installments:3});
test('credit quote separates cash discount, financing cost and down payment exactly',()=>{
  const r=comparePurchaseQuotes(quote());
  assert.equal(r.financingCostCents,15001);
  assert.equal(r.cashPriceDifferenceCents,10000);
  assert.equal(r.differenceFromCashCents,25001);
  assert.equal(r.financedPrincipalCents,90000);
  assert.deepEqual(r.installments.map(p=>p.amountCents),[35001,35000,35000]);
  assert.equal(r.cheaperByNominalCost,'CASH');
  assert.equal(r.effectiveInterestRate,null);
});
test('nominal comparison supports equal cost and lower credit quotes without claiming affordability',()=>{
  for(const [cashPriceCents,expected] of [[125001,'EQUAL'],[130000,'CREDIT']]){
    const r=comparePurchaseQuotes({...quote(),cashPriceCents});
    assert.equal(r.cheaperByNominalCost,expected);
    assert.equal(r.affordability,'NOT_ASSESSED');
  }
});
test('invalid quote and sub-cent installment are rejected',()=>{
  for(const patch of [{cashPriceCents:0},{creditTotalCents:109999},{downPaymentCents:110000},
    {installments:0},{installments:121},{creditTotalCents:125001.5},{downPaymentCents:-1},
    {creditPrincipalCents:1,creditTotalCents:1,downPaymentCents:0,installments:2}])
    assert.throws(()=>comparePurchaseQuotes({...quote(),...patch}),RangeError);
});
test('maximum bound preserves cents and leaves original quote unchanged',()=>{
  const q={cashPriceCents:99999999999,creditPrincipalCents:99999999999,creditTotalCents:100000000000,downPaymentCents:0,installments:120};
  const before=JSON.stringify(q),r=comparePurchaseQuotes(q);
  assert.equal(r.installments.reduce((n,p)=>n+p.amountCents,0),100000000000);
  assert.equal(JSON.stringify(q),before);
});
const cards=()=>reconcileCards({openingDate:'2027-01-01',asOf:'2027-02-15',
  accounts:[{id:'bank',openingCents:100000}],reservations:[],entries:[],
  cards:[{id:'card',limitCents:100000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'p',cardId:'card',date:'2027-01-01',totalCents:30000,installments:3,categoryId:'tech'}],cardPayments:[]});
const payoff=()=>({cardId:'card',invoiceIds:['card:2027-02','card:2027-03'],quotedPayoffCents:19000});
test('early payoff uses explicit provider quote and never changes card debt',()=>{
  const c=cards(),before=JSON.stringify(c),r=compareEarlyPayoff(c,payoff());
  assert.equal(r.nominalCents,20000);
  assert.equal(r.savingsCents,1000);
  assert.equal(r.cheaperByNominalCost,'EARLY_PAYOFF');
  assert.equal(r.executed,false);
  assert.equal(JSON.stringify(c),before);
});
test('equal and more expensive payoff quotes remain distinct',()=>{
  const c=cards();
  assert.equal(compareEarlyPayoff(c,{...payoff(),quotedPayoffCents:20000}).cheaperByNominalCost,'EQUAL');
  assert.equal(compareEarlyPayoff(c,{...payoff(),quotedPayoffCents:21000}).cheaperByNominalCost,'KEEP_SCHEDULE');
});
test('closed, unknown, duplicate and cross-card invoices cannot enter early payoff',()=>{
  const c=cards();
  for(const patch of [{invoiceIds:['card:2027-01']},{invoiceIds:['missing']},{invoiceIds:['card:2027-02','card:2027-02']},
    {cardId:'other'},{quotedPayoffCents:0},{quotedPayoffCents:1.1}])
    assert.throws(()=>compareEarlyPayoff(c,{...payoff(),...patch}),RangeError);
});
