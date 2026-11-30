import test from 'node:test';
import assert from 'node:assert/strict';
import {assessCreditPurchase as assess} from '../packages/contracts/src/financial-credit-assessment-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:100000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:20000}],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-05',amountCents:30000}],
  settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:100000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'old',cardId:'card',date:'2027-01-01',totalCents:10000,installments:1,categoryId:'tech'}],cardPayments:[],
  forecastDecisions:[],includeGoalPlan:false,
  purchaseProposal:{cardId:'card',categoryId:'tech',cashPriceCents:40000,creditPrincipalCents:40000,
    creditTotalCents:44001,downPaymentCents:10000,installments:3,minimumBufferCents:10000}
});
test('cash and credit are independent scenarios with exact invoice dates and cents',()=>{
  const r=assess(fixture());
  assert.deepEqual(r.installments,[{number:1,dueDate:'2027-02-10',amountCents:11334},
    {number:2,dueDate:'2027-03-10',amountCents:11334},{number:3,dueDate:'2027-04-10',amountCents:11333}]);
  assert.equal(r.baselineMinimumUnreservedCents,40000);
  assert.equal(r.cash.closingUnreservedCents,0);
  assert.equal(r.credit.closingUnreservedCents,-4001);
  assert.equal(r.cash.firstBufferBreachDate,'2027-02-10');
  assert.equal(r.credit.firstBufferBreachDate,'2027-03-10');
  assert.equal(r.credit.bufferShortfallCents,14001);
});
test('available limit is not evidence of payment capacity',()=>{
  const r=assess(fixture());
  assert.equal(r.referenceAvailableLimitCents,90000);
  assert.equal(r.referenceLimitAfterPurchaseCents,55999);
  assert.equal(r.limitStatus,'WITHIN_REFERENCE_LIMIT');
  assert.equal(r.credit.status,'BUFFER_BREACH_SCENARIO');
  assert.equal(r.affordability,'NOT_ESTABLISHED');
});
test('reference limit exceeded is independent of cash buffer outcome',()=>{
  const f=fixture();f.cards[0].limitCents=30000;f.accounts[0].openingCents=300000;
  const r=assess(f);
  assert.equal(r.limitStatus,'REFERENCE_LIMIT_EXCEEDED');
  assert.equal(r.credit.status,'NO_BUFFER_BREACH_IN_SCENARIO');
});
test('short horizon cannot hide later installments',()=>{
  const f=fixture();f.cashFlowDays=25;f.accounts[0].openingCents=300000;
  const r=assess(f);
  assert.equal(r.credit.outsideHorizonCents,22667);
  assert.equal(r.credit.status,'HORIZON_INCOMPLETE');
  assert.equal(r.limitations.includes('INSTALLMENTS_OUTSIDE_HORIZON'),true);
});
test('purchase after closing moves installments to next billing cycle',()=>{
  const f=fixture();f.asOf='2027-01-21';
  const r=assess(f);
  assert.equal(r.installments[0].dueDate,'2027-03-10');
});
test('unconfirmed estimated income cannot improve assessed liquidity',()=>{
  const f=fixture();f.profile={consent:true,mode:'APPRENTICE',essentialsComplete:false,incomeSources:[
    {id:'salary',kind:'FIXED',startDate:'2027-01-01',endDate:'2027-03-31',estimatedMonthlyCents:100000,payDay:25,confirmedPayments:[]}],essentials:[]};
  f.forecastDecisions=[{forecastId:'profile:ESTIMATED_INCOME:salary:2027-01-25',action:'INCLUDE_DISTINCT'}];
  const r=assess(f);
  assert.equal(r.credit.closingUnreservedCents,-4001);
  assert.equal(r.limitations.includes('ESSENTIAL_EXPENSES_INCOMPLETE'),true);
  assert.equal(r.limitations.includes('UNREVIEWED_FORECASTS'),true);
});
test('invalid proposals and unknown cards fail closed',()=>{
  const f=fixture(),p=f.purchaseProposal;
  for(const patch of [{cardId:'missing'},{minimumBufferCents:-1},{minimumBufferCents:1.5},{installments:0},{creditTotalCents:1}])
    assert.throws(()=>assess({...f,purchaseProposal:{...p,...patch}}),RangeError);
});
test('existing hypothetical-like identity cannot overwrite a real purchase; input is unchanged',()=>{
  const f=fixture();f.cardPurchases[0].id='scenario_purchase';
  const before=JSON.stringify(f),r=assess(f);
  assert.equal(r.installments.length,3);
  assert.equal(r.executed,false);
  assert.equal(JSON.stringify(f),before);
  assert.deepEqual(assess(f),r);
});
