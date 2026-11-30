import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDailyCashFlow as project} from '../packages/contracts/src/financial-cash-flow-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:30,
  accounts:[{id:'bank',openingCents:10000}],entries:[],reservations:[{id:'goal',accountId:'bank',amountCents:2000}],
  commitments:[
    {id:'late',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-01-15',amountCents:3000},
    {id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:8000},
    {id:'salary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:5000}],
  settlements:[],subscriptions:[{id:'sub',firstChargeDate:'2027-01-20',intervalMonths:1,amountCents:1000}],
  subscriptionLinks:[],subscriptionCardAssignments:[{subscriptionId:'sub',cardId:'card'}],
  subscriptionCardLinks:[{occurrenceId:'sub:2027-01-20',purchaseId:'charge'}],
  cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'charge',cardId:'card',date:'2027-01-20',totalCents:1000,installments:1,categoryId:'sub'}],
  cardPayments:[]
});
test('recorded obligations reconcile without adding linked subscription twice',()=>{
  const r=project(fixture());
  assert.equal(r.openingCents,10000);
  assert.equal(r.openingUnreservedCents,8000);
  assert.equal(r.totalOutflowCents,12000);
  assert.equal(r.totalReceivableCents,5000);
  assert.equal(r.closingCents,3000);
  assert.equal(r.timeline.length,30);
  assert.equal(r.executed,false);
});
test('same-day expenses before receipts reveal transient deficit',()=>{
  const r=project(fixture());
  assert.equal(r.minimumCents,-1000);
  assert.equal(r.firstDeficitDate,'2027-01-25');
  assert.equal(r.timeline.find(d=>d.date==='2027-01-25').closingCents,4000);
});
test('receipts are not guaranteed and no-receipts scenario stays separate',()=>{
  const r=project(fixture());
  assert.equal(r.noReceiptsClosingCents,-2000);
  assert.equal(r.noReceiptsMinimumCents,-2000);
  assert.equal(r.affordability,'NOT_ASSESSED');
  assert.equal(r.completeness,'NOT_ESTABLISHED');
});
test('overdue obligations move to first scenario day and retain original due date',()=>{
  const r=project(fixture()),e=r.timeline[0].events[0];
  assert.equal(e.dueDate,'2027-01-15');
  assert.equal(e.effectiveDate,'2027-01-21');
  assert.equal(e.overdue,true);
});
test('horizon truncation preserves later obligations without counting them',()=>{
  const r=project({...fixture(),cashFlowDays:3});
  assert.equal(r.totalOutflowCents,3000);
  assert.equal(r.closingCents,7000);
  assert.equal(r.outsideHorizon.length,3);
});
test('unlinked subscription estimates and profile events are not added to recorded cash flow',()=>{
  const f=fixture();f.cashFlowDays=60;
  f.profile={consent:true,mode:'STUDENT',essentialsComplete:false,incomeSources:[
    {id:'income',kind:'FIXED',startDate:'2027-01-01',endDate:null,estimatedMonthlyCents:5000,payDay:25,confirmedPayments:[]}],
    essentials:[{id:'expense',monthlyCents:8000,dueDay:25,startDate:'2027-01-01',endDate:null}]};
  const r=project(f);
  assert.equal(r.totalOutflowCents,12000);
  assert.equal(r.totalReceivableCents,5000);
  assert.equal(r.unlinkedRenewals.length,2);
  assert.equal(r.unreconciledProfileEvents.length,4);
});
test('future ledger entries and future-issued commitments do not affect opening cash or recorded projection',()=>{
  const f=fixture();
  f.entries.push({id:'future',date:'2027-02-01',kind:'INCOME',accountId:'bank',categoryId:'salary',amountCents:9000});
  f.commitments.push({id:'future',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-02-01',dueDate:'2027-02-10',amountCents:9000});
  const r=project(f);
  assert.equal(r.unpostedLedgerEntryCount,1);
  assert.equal(r.futureIssuedCount,1);
  assert.equal(r.closingCents,3000);
});
test('invalid horizon fails closed and source is unchanged',()=>{
  const f=fixture(),before=JSON.stringify(f);
  for(const cashFlowDays of [0,3661,1.5])assert.throws(()=>project({...f,cashFlowDays}),RangeError);
  assert.deepEqual(project(f),project({...f,commitments:[...f.commitments].reverse()}));
  assert.equal(JSON.stringify(f),before);
});
