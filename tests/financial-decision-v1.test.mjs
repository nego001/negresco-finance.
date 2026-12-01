import test from 'node:test';
import assert from 'node:assert/strict';
import {compareFinancialDecisions as compare} from '../packages/contracts/src/financial-decision-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:100000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:20000}],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-05',amountCents:30000},
    {id:'income',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-03-15',amountCents:60000}],
  settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:100000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'old',cardId:'card',date:'2027-01-01',totalCents:10000,installments:1,categoryId:'tech'}],cardPayments:[],
  forecastDecisions:[],includeGoalPlan:false,
  purchaseProposal:{cardId:'card',categoryId:'tech',cashPriceCents:50000,creditPrincipalCents:50000,
    creditTotalCents:54000,downPaymentCents:0,installments:3,minimumBufferCents:20000},
  careerScenario:{lastIncomeDate:'2027-02-20',replacementIncomeForecastIds:[],pauseFutureGoalContributions:true},
  decisionPolicy:{purpose:'STUDY',urgency:'FLEXIBLE',neededBy:null,protectCareerStress:false,
    cheaperAlternatives:[{id:'budget',cashPriceCents:15000,meetsNeed:true},{id:'unsuitable',cashPriceCents:5000,meetsNeed:false}]}
});
const find=(r,id)=>r.alternatives.find(a=>a.id===id);
test('ranking prioritizes liquidity over price or installment convenience',()=>{
  const r=compare(fixture());
  assert.equal(r.firstScenarioCandidateId,'budget');
  assert.equal(r.alternatives[0].id,'budget');
  assert.equal(find(r,'cash_now').minimumUnreservedCents,-10000);
  assert.equal(find(r,'credit_now').minimumUnreservedCents,4000);
  assert.equal(find(r,'credit_now').firstBreachDate,'2027-03-10');
  assert.equal(r.excludedUnsuitableCount,1);
  assert.equal(r.noPurchase.minimumUnreservedCents,40000);
});
test('delay checks the entire future suffix and does not spend a receipt before arrival',()=>{
  const r=compare(fixture()),d=find(r,'delay_cash');
  assert.equal(r.delayedPurchaseDate,'2027-03-16');
  assert.equal(d.minimumUnreservedCents,40000);
  assert.equal(d.priceAssumption,'UNCHANGED_PRICE_ASSUMPTION');
  assert.equal(d.reasons.includes('FUTURE_PRICE_NOT_VERIFIED'),true);
});
test('declared urgent deadline cannot override liquidity constraints',()=>{
  const f=fixture();f.decisionPolicy.urgency='URGENT';f.decisionPolicy.neededBy='2027-02-01';f.decisionPolicy.cheaperAlternatives=[];
  const r=compare(f);
  assert.equal(find(r,'delay_cash').deadlineStatus,'AFTER_DEADLINE');
  assert.equal(r.firstScenarioCandidateId,null);
  assert.equal(r.status,'NO_CANDIDATE_MEETS_SCENARIO_CONSTRAINTS');
});
test('career interruption removes the delayed option dependent on later receipts',()=>{
  const f=fixture();f.decisionPolicy.protectCareerStress=true;
  const r=compare(f);
  assert.equal(r.careerStressIncluded,true);
  assert.equal(r.delayedPurchaseDate,null);
  assert.equal(r.firstScenarioCandidateId,'budget');
  assert.equal(find(r,'credit_now').minimumUnreservedCents,-14000);
});
test('incomplete installment horizon cannot produce an eligible credit option',()=>{
  const f=fixture();f.cashFlowDays=25;f.accounts[0].openingCents=300000;
  const r=compare(f);
  assert.equal(find(r,'credit_now').outsideHorizonCents,36000);
  assert.equal(find(r,'credit_now').riskStatus,'HORIZON_INCOMPLETE');
});
test('reference limit remains separate from positive cash projections',()=>{
  const f=fixture();f.accounts[0].openingCents=300000;f.cards[0].limitCents=20000;
  const r=compare(f),c=find(r,'credit_now');
  assert.equal(c.limitStatus,'REFERENCE_LIMIT_EXCEEDED');
  assert.equal(c.riskStatus,'RISK_DETECTED');
  assert.equal(c.firstBreachDate,null);
});
test('invalid alternatives and missing urgent deadlines fail closed',()=>{
  const f=fixture(),p=f.decisionPolicy;
  for(const patch of [{urgency:'URGENT'},{neededBy:'2027-01-19'},{cheaperAlternatives:[{id:'cash_now',cashPriceCents:100,meetsNeed:true}]},
    {cheaperAlternatives:[{id:'large',cashPriceCents:50000,meetsNeed:true}]}])
    assert.throws(()=>compare({...f,decisionPolicy:{...p,...patch}}),RangeError);
});
test('ranking is deterministic and makes no purchase or affordability guarantee',()=>{
  const f=fixture(),before=JSON.stringify(f),r=compare(f);
  assert.deepEqual(compare(f),r);
  assert.equal(JSON.stringify(f),before);
  assert.equal(r.affordability,'NOT_ESTABLISHED');
  assert.equal(r.executed,false);
});
