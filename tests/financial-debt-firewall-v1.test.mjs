import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateDebtFirewall as evaluate} from '../packages/contracts/src/financial-debt-firewall-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-02-15',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:30000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:10000}],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-01',amountCents:20000}],
  settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:30000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'old',cardId:'card',date:'2027-01-01',totalCents:27000,installments:3,categoryId:'tech'}],cardPayments:[],
  forecastDecisions:[],includeGoalPlan:false,
  debtPolicy:{utilizationWarningBasisPoints:8000,minimumUnreservedCents:5000}
});
const has=(r,code)=>r.alerts.some(a=>a.code===code);
test('detects overdue liabilities, reference utilization and daily liquidity deficits',()=>{
  const r=evaluate(fixture());
  for(const code of ['OVERDUE_PAYABLE','OVERDUE_INVOICE','REFERENCE_UTILIZATION_HIGH','CASH_DEFICIT','BUFFER_BREACH','INVOICE_DAY_LIQUIDITY_RISK'])
    assert.equal(has(r,code),true);
  assert.equal(r.status,'RISK_DETECTED');
  assert.equal(r.automaticBlocking,false);
  assert.equal(r.executed,false);
});
test('reference limit excess and uncovered reservations are independent alerts',()=>{
  const f=fixture();f.cards[0].limitCents=20000;f.accounts[0].openingCents=5000;
  const r=evaluate(f);
  assert.equal(has(r,'REFERENCE_LIMIT_EXCEEDED'),true);
  assert.equal(has(r,'RESERVATION_UNCOVERED'),true);
});
test('new purchase alerts distinguish available limit, liquidity and horizon',()=>{
  const f=fixture();f.cashFlowDays=10;
  f.purchaseProposal={cardId:'card',categoryId:'tech',cashPriceCents:10000,creditPrincipalCents:10000,
    creditTotalCents:10000,downPaymentCents:0,installments:4,minimumBufferCents:5000};
  const r=evaluate(f);
  for(const code of ['NEW_PURCHASE_LIMIT_RISK','NEW_PURCHASE_BUFFER_RISK','NEW_PURCHASE_HORIZON_GAP','EXISTING_INVOICE_HORIZON_GAP'])
    assert.equal(has(r,code),true);
  assert.equal(r.purchase.creditOutsideHorizonCents,10000);
});
test('fixed income ending before installments triggers dated review without predicting unemployment',()=>{
  const f=fixture();
  f.profile={consent:true,mode:'APPRENTICE',essentialsComplete:true,essentials:[],incomeSources:[
    {id:'salary',kind:'FIXED',startDate:'2027-01-01',endDate:'2027-03-01',estimatedMonthlyCents:10000,payDay:25,confirmedPayments:[]}]};
  const r=evaluate(f);
  assert.equal(r.alerts.filter(a=>a.code==='INVOICE_AFTER_FIXED_INCOME_END').length,2);
  assert.equal(has(r,'UNREVIEWED_FORECASTS'),true);
  f.profile.incomeSources[0].endDate=null;
  assert.equal(has(evaluate(f),'INVOICE_AFTER_FIXED_INCOME_END'),false);
});
test('a fully paid invoice is not marked overdue',()=>{
  const f=fixture();
  f.entries=[{id:'payment',date:'2027-02-10',kind:'EXPENSE',accountId:'bank',categoryId:'invoice',amountCents:9000}];
  f.cardPayments=[{invoiceId:'card:2027-01',entryId:'payment'}];
  assert.equal(has(evaluate(f),'OVERDUE_INVOICE'),false);
});
test('no high risk is not a claim of safety and unknown profile remains visible',()=>{
  const f=fixture();f.accounts[0].openingCents=100000;f.commitments=[];f.cardPurchases=[];
  const r=evaluate(f);
  assert.equal(r.status,'NO_HIGH_RISK_DETECTED_IN_SCENARIO');
  assert.equal(r.completeness,'NOT_ESTABLISHED');
  assert.equal(has(r,'ESSENTIALS_INCOMPLETE'),true);
  assert.equal(r.bankVerified,false);
});
test('explicit threshold and policy bounds are enforced',()=>{
  const f=fixture();
  for(const patch of [{utilizationWarningBasisPoints:0},{utilizationWarningBasisPoints:10001},{minimumUnreservedCents:-1},{minimumUnreservedCents:1.5}])
    assert.throws(()=>evaluate({...f,debtPolicy:{...f.debtPolicy,...patch}}),RangeError);
  f.debtPolicy.utilizationWarningBasisPoints=9500;
  assert.equal(has(evaluate(f),'REFERENCE_UTILIZATION_HIGH'),false);
});
test('alerts are deterministic, counted and nonmutating',()=>{
  const f=fixture(),before=JSON.stringify(f),r=evaluate(f);
  assert.deepEqual(evaluate(f),r);
  assert.equal(Object.values(r.counts).reduce((a,b)=>a+b,0),r.alerts.length);
  assert.equal(JSON.stringify(f),before);
});
