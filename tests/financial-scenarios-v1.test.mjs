import test from 'node:test';
import assert from 'node:assert/strict';
import {compareFinancialScenarios as compare} from '../packages/contracts/src/financial-scenarios-v1.mjs';
const scenario=(patch={})=>({id:'adverse',receiptFactorBasisPoints:10000,essentialFactorBasisPoints:10000,
  receiptDelayDays:0,interruptAfter:null,cancelForecastIds:[],extraEvents:[],pauseGoalContributions:false,earlyPayoff:null,...patch});
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:100000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:20000}],
  commitments:[{id:'income',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-02-10',amountCents:40000},
    {id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-05',amountCents:30000}],
  settlements:[],subscriptions:[{id:'sub',firstChargeDate:'2027-02-01',intervalMonths:1,amountCents:1000}],
  subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:100000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'old',cardId:'card',date:'2027-01-20',totalCents:20000,installments:2,categoryId:'tech'}],cardPayments:[],
  profile:{consent:true,mode:'EMPLOYEE',essentialsComplete:false,incomeSources:[],
    essentials:[{id:'food',monthlyCents:10000,dueDay:25,startDate:'2027-01-01',endDate:null}]},
  forecastDecisions:[{forecastId:'subscription:sub:2027-02-01',action:'INCLUDE_DISTINCT'},
    {forecastId:'profile:ESSENTIAL_EXPENSE:food:2027-02-25',action:'INCLUDE_DISTINCT'}],
  includeGoalPlan:false,scenarios:[scenario()]
});
const run=(f,p)=>compare({...f,scenarios:[scenario(p)]}).scenarios[0];
test('neutral scenario reconciles to baseline without estimated income',()=>{
  const r=compare(fixture());
  assert.equal(r.baseline.closingCents,79000);
  assert.equal(r.scenarios[0].deltaFromBaselineCents,0);
  assert.equal(r.scenarios[0].minimumUnreservedCents,r.baseline.minimumUnreservedCents);
  assert.equal(r.probabilities,null);
});
test('receipt reduction and interruption affect future receipts only',()=>{
  const f=fixture();
  assert.equal(run(f,{receiptFactorBasisPoints:5000}).closingCents,59000);
  assert.equal(run(f,{interruptAfter:'2027-02-09'}).closingCents,39000);
  assert.equal(run(f,{receiptFactorBasisPoints:12500}).closingCents,89000);
});
test('delayed receipts affect dates and preserve amounts beyond horizon separately',()=>{
  const f=fixture(),r=run(f,{receiptDelayDays:10});
  assert.equal(r.timeline.find(d=>d.date==='2027-02-10').receivedCents,0);
  assert.equal(r.timeline.find(d=>d.date==='2027-02-20').receivedCents,40000);
  assert.equal(r.closingCents,79000);
  const late=run(f,{receiptDelayDays:100});
  assert.equal(late.deferredReceiptsCents,40000);
  assert.equal(late.closingCents,39000);
});
test('inflation affects included essential forecasts and not recorded debt',()=>{
  const r=run(fixture(),{essentialFactorBasisPoints:11000});
  assert.equal(r.deltaFromBaselineCents,-1000);
  assert.equal(r.timeline.find(d=>d.date==='2027-02-05').spentCents,30000);
  assert.equal(r.timeline.find(d=>d.date==='2027-02-25').spentCents,11000);
});
test('only included unposted renewals can be canceled; recorded invoices remain',()=>{
  const f=fixture(),r=run(f,{cancelForecastIds:['subscription:sub:2027-02-01']});
  assert.equal(r.canceledForecastCents,1000);
  assert.equal(r.deltaFromBaselineCents,1000);
  assert.equal(r.timeline.find(d=>d.date==='2027-02-10').spentCents,10000);
  assert.throws(()=>run(f,{cancelForecastIds:['subscription:sub:2027-03-01']}),RangeError);
});
test('emergency outflow and explicit extraordinary income are independent of receipt factors',()=>{
  const r=run(fixture(),{receiptFactorBasisPoints:0,extraEvents:[
    {id:'emergency',kind:'EMERGENCY_EXPENSE',date:'2027-02-01',amountCents:25000,distinct:true},
    {id:'extra',kind:'CONFIRMED_EXTRA_INCOME',date:'2027-02-15',amountCents:15000,distinct:true}]});
  assert.equal(r.closingCents,29000);
  assert.equal(r.timeline.find(d=>d.date==='2027-02-15').receivedCents,15000);
});
test('quoted payoff replaces only selected future open invoice and is immediately deducted',()=>{
  const f=fixture(),r=run(f,{earlyPayoff:{cardId:'card',invoiceIds:['card:2027-02'],quotedPayoffCents:9000}});
  assert.equal(r.removedInvoiceCents,10000);
  assert.equal(r.earlyPayoff.savingsCents,1000);
  assert.equal(r.deltaFromBaselineCents,1000);
  assert.equal(r.timeline.find(d=>d.date==='2027-03-10').spentCents,0);
  assert.throws(()=>run(f,{earlyPayoff:{cardId:'card',invoiceIds:['card:2027-01'],quotedPayoffCents:9000}}),RangeError);
});
test('invalid options and duplicate scenario ids fail closed',()=>{
  const f=fixture();
  for(const p of [{receiptFactorBasisPoints:-1},{receiptDelayDays:367},{interruptAfter:'2027-01-19'},
    {extraEvents:[{id:'x',kind:'EMERGENCY_EXPENSE',date:'2027-02-01',amountCents:100,distinct:false}]}])
    assert.throws(()=>run(f,p),RangeError);
  assert.throws(()=>compare({...f,scenarios:[scenario(),scenario()]}),RangeError);
});
test('scenarios remain independent and original input is not mutated',()=>{
  const f=fixture();f.scenarios=[scenario({id:'optimistic',receiptFactorBasisPoints:12000}),scenario({id:'adverse',receiptFactorBasisPoints:0})];
  const before=JSON.stringify(f),r=compare(f);
  assert.equal(r.scenarios[0].closingCents,39000);
  assert.equal(r.scenarios[1].closingCents,87000);
  assert.equal(r.executed,false);
  assert.equal(JSON.stringify(f),before);
  assert.deepEqual(compare({...f,scenarios:[...f.scenarios].reverse()}),r);
});
