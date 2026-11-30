import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSubscriptionCards as reconcile} from '../packages/contracts/src/financial-subscription-cards-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',
  accounts:[{id:'bank',openingCents:10000}],entries:[],reservations:[],
  commitments:[],settlements:[],subscriptionLinks:[],
  subscriptions:[{id:'demo',firstChargeDate:'2027-01-20',intervalMonths:1,amountCents:1000}],
  cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'charge',cardId:'card',date:'2027-01-20',totalCents:1000,installments:1,categoryId:'sub'}],
  cardPayments:[],
  subscriptionCardAssignments:[{subscriptionId:'demo',cardId:'card'}],
  subscriptionCardLinks:[{occurrenceId:'demo:2027-01-20',purchaseId:'charge'}]
});
test('posted subscription charge appears once in card debt, not cash or direct payable',()=>{
  const r=reconcile(fixture());
  assert.equal(r.cash.balanceCents,10000);
  assert.equal(r.cash.expenseCents,0);
  assert.equal(r.cardOutstandingCents,1000);
  assert.equal(r.directPayableCents,0);
  assert.equal(r.recordedObligationsCents,1000);
  assert.equal(r.linkedCardNominalCents,1000);
  assert.equal(r.unlinkedCardEstimatedCents,11000);
  assert.equal(r.renewals[0].status,'CHARGED_TO_CARD');
  assert.equal(r.renewals[0].invoiceId,'card:2027-01');
  assert.equal(r.renewals[0].invoiceDueDate,'2027-02-10');
});
test('invoice payment affects cash and debt, not individual purchase allocation',()=>{
  const f=fixture();
  f.entries=[{id:'paid',date:'2027-01-20',kind:'EXPENSE',accountId:'bank',categoryId:'invoice',amountCents:400}];
  f.cardPayments=[{invoiceId:'card:2027-01',entryId:'paid'}];
  const r=reconcile(f);
  assert.equal(r.cash.balanceCents,9600);
  assert.equal(r.cardOutstandingCents,600);
  assert.equal(r.renewals[0].remainingCents,null);
  assert.equal(r.renewals[0].invoiceStatus,'CLOSED');
});
test('unlinked renewals remain estimates even with a similar recorded purchase',()=>{
  const f=fixture();f.subscriptionCardLinks=[];
  const r=reconcile(f);
  assert.equal(r.linkedCardNominalCents,0);
  assert.equal(r.unlinkedEstimatedCents,12000);
  assert.equal(r.renewals[0].status,'ESTIMATED');
  assert.equal(r.recordedObligationsCents,1000);
});
test('direct commitment and card route cannot represent the same renewal',()=>{
  const f=fixture();f.commitments=[{id:'bill',kind:'PAYABLE',categoryId:'sub',issuedDate:'2027-01-01',dueDate:'2027-01-20',amountCents:1000}];
  f.subscriptionLinks=[{occurrenceId:'demo:2027-01-20',commitmentId:'bill'}];
  assert.throws(()=>reconcile(f),RangeError);
  f.subscriptionCardLinks=[];
  assert.throws(()=>reconcile(f),RangeError);
  f.subscriptionCardAssignments=[];f.cardPurchases=[];
  assert.equal(reconcile(f).linkedDirectNominalCents,1000);
});
test('invalid assignments and mismatched or duplicate charge links fail closed',()=>{
  const f=fixture(),l=f.subscriptionCardLinks[0],a=f.subscriptionCardAssignments[0],p=f.cardPurchases[0];
  for(const assignments of [[a,a],[{...a,cardId:'unknown'}],[{...a,subscriptionId:'unknown'}],[]])
    assert.throws(()=>reconcile({...f,subscriptionCardAssignments:assignments}),RangeError);
  for(const links of [[l,l],[{...l,purchaseId:'missing'}],[{...l,occurrenceId:'demo:2027-02-20'}]])
    assert.throws(()=>reconcile({...f,subscriptionCardLinks:links}),RangeError);
  for(const patch of [{totalCents:1001},{installments:2},{date:'2027-01-19'}])
    assert.throws(()=>reconcile({...f,cardPurchases:[{...p,...patch}]}),RangeError);
});
test('no automatic posting and deterministic results',()=>{
  const f=fixture(),before=JSON.stringify(f);
  assert.deepEqual(reconcile(f),reconcile(f));
  assert.equal(JSON.stringify(f),before);
});
