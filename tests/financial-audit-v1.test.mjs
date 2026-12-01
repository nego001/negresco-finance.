import test from 'node:test';
import assert from 'node:assert/strict';
import {auditFinancialRecords as audit} from '../packages/contracts/src/financial-audit-v1.mjs';
const expense=(id,date,categoryId,amountCents)=>({id,date,kind:'EXPENSE',accountId:'bank',categoryId,amountCents});
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-04-30',
  accounts:[{id:'bank',openingCents:100000},{id:'wallet',openingCents:0}],
  entries:[expense('a','2027-04-05','food',1000),expense('b','2027-04-05','food',1000),
    expense('r1','2027-01-10','service',2000),expense('r2','2027-02-12','service',2000),expense('r3','2027-03-15','service',2000),
    expense('payment','2027-03-10','invoice',1000),expense('unlinked','2027-04-10','invoice',2000),
    expense('future','2027-05-01','food',1000)],
  reservations:[],commitments:[],settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[{id:'card',limitCents:100000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[
    {id:'p1',cardId:'card',date:'2027-02-01',categoryId:'tech',totalCents:1000,installments:1},
    {id:'p2',cardId:'card',date:'2027-04-01',categoryId:'tech',totalCents:3000,installments:2},
    {id:'p3',cardId:'card',date:'2027-04-01',categoryId:'tech',totalCents:3000,installments:2}],
  cardPayments:[{invoiceId:'card:2027-02',entryId:'payment'}],
  auditPolicy:{minimumRecurringMonths:3,observedBalances:[],observedInvoices:[],reviewDecisions:[]}
});
const find=(r,code)=>r.findings.find(f=>f.code===code);
test('same-day identical values are review candidates, not confirmed duplicates',()=>{
  const r=audit(fixture());
  assert.deepEqual(find(r,'SIMILAR_LEDGER_ENTRIES').evidence.entryIds,['a','b']);
  assert.deepEqual(find(r,'SIMILAR_CARD_PURCHASES').evidence.purchaseIds,['p2','p3']);
  assert.equal(r.fraudEstablished,false);
  assert.equal(r.correctionsApplied,false);
  assert.equal(r.futureLedgerCount,1);
});
test('repeated unlinked amounts require consecutive unique calendar months',()=>{
  const f=fixture(),r=audit(f);
  const x=find(r,'REPEATED_UNLINKED_AMOUNT');
  assert.deepEqual(x.evidence.recordIds,['r1','r2','r3']);
  assert.equal(x.evidence.subscriptionEstablished,false);
  f.entries.push(expense('ambiguous','2027-02-22','service',2000));
  assert.equal(find(audit(f),'REPEATED_UNLINKED_AMOUNT'),undefined);
});
test('linked invoice payment is excluded from unlinked payment alerts',()=>{
  const r=audit(fixture());
  assert.equal(r.findings.filter(f=>f.code==='UNLINKED_PAYMENT_CATEGORY_ENTRY').length,1);
  assert.equal(find(r,'UNLINKED_PAYMENT_CATEGORY_ENTRY').subject,'unlinked');
});
test('same-date observed snapshots expose signed differences without changing the ledger',()=>{
  const f=fixture();
  f.auditPolicy.observedBalances=[{accountId:'bank',asOf:f.asOf,balanceCents:90000},{accountId:'wallet',asOf:f.asOf,balanceCents:0}];
  f.auditPolicy.observedInvoices=[{invoiceId:'card:2027-04',asOf:f.asOf,outstandingCents:2500}];
  const r=audit(f);
  assert.equal(r.comparedAccountCount,2);
  assert.equal(r.comparedInvoiceCount,1);
  assert.equal(find(r,'BALANCE_SNAPSHOT_MISMATCH').evidence.differenceCents,1000);
  assert.equal(find(r,'INVOICE_SNAPSHOT_MISMATCH').evidence.differenceCents,-500);
  assert.equal(r.bankVerified,false);
});
test('review must bind current evidence and never mutates records',()=>{
  const f=fixture(),x=find(audit(f),'SIMILAR_LEDGER_ENTRIES');
  f.auditPolicy.reviewDecisions=[{code:x.code,subject:x.subject,evidenceJson:JSON.stringify(x.evidence),decision:'LEGITIMATE_DECLARED'}];
  const before=JSON.stringify(f),r=audit(f);
  assert.equal(find(r,x.code).status,'LEGITIMATE_DECLARED');
  assert.equal(r.reviewRequiredCount,r.findings.length-1);
  assert.equal(r.reviewPersisted,false);
  assert.equal(JSON.stringify(f),before);
  f.entries.push(expense('c','2027-04-05','food',1000));
  assert.throws(()=>audit(f),RangeError);
});
test('stale observations and unknown or repeated references are rejected',()=>{
  const f=fixture(),o={accountId:'bank',asOf:f.asOf,balanceCents:89000};
  for(const observedBalances of [[{...o,asOf:'2027-04-29'}],[o,o],[{...o,accountId:'missing'}]])
    assert.throws(()=>audit({...f,auditPolicy:{...f.auditPolicy,observedBalances}}),RangeError);
  assert.throws(()=>audit({...f,auditPolicy:{...f.auditPolicy,minimumRecurringMonths:2}}),RangeError);
});
test('structural validation rejects invalid data rather than proposing an automatic repair',()=>{
  const f=fixture();f.entries.push({...f.entries[0]});
  assert.throws(()=>audit(f),RangeError);
});
test('uncovered reservation is a separate finding and ordering is deterministic',()=>{
  const f=fixture();f.reservations=[{id:'reserve',accountId:'wallet',amountCents:1000}];
  const r=audit(f);
  assert.equal(find(r,'RESERVATION_COVERAGE_GAP').evidence.shortfallCents,1000);
  assert.deepEqual(audit({...f,entries:[...f.entries].reverse(),cardPurchases:[...f.cardPurchases].reverse()}),r);
  assert.equal(r.executed,false);
});
