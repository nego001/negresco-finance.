import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSubscriptionCommitments as reconcile} from '../packages/contracts/src/financial-subscription-commitments-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-15',
  accounts:[{id:'bank',openingCents:10000}],reservations:[],
  categories:[{id:'sub',name:'Assinaturas',kind:'EXPENSE',archived:false}],
  entries:[{id:'paid',date:'2027-01-10',kind:'EXPENSE',accountId:'bank',categoryId:'sub',amountCents:400}],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'sub',issuedDate:'2027-01-01',dueDate:'2027-01-31',amountCents:1000}],
  settlements:[{commitmentId:'bill',entryId:'paid'}],
  subscriptions:[{id:'demo',firstChargeDate:'2027-01-31',intervalMonths:1,amountCents:1000}],
  subscriptionLinks:[{occurrenceId:'demo:2027-01-31',commitmentId:'bill'}]
});
test('linked renewal partial payment is counted once, never posted again',()=>{
  const r=reconcile(fixture());
  assert.equal(r.cash.balanceCents,9600);
  assert.equal(r.payableCents,600);
  assert.equal(r.linkedNominalCents,1000);
  assert.equal(r.linkedOutstandingCents,600);
  assert.equal(r.unlinkedEstimatedCents,11000);
  assert.equal(r.payablePlusUnlinkedScenarioCents,11600);
  assert.equal(r.renewals[0].status,'PARTIAL');
});
test('fully paid renewal is not added to outstanding commitments',()=>{
  const f=fixture();f.entries[0].amountCents=1000;
  const r=reconcile(f);
  assert.equal(r.payableCents,0);
  assert.equal(r.linkedOutstandingCents,0);
  assert.equal(r.payablePlusUnlinkedScenarioCents,11000);
  assert.equal(r.renewals[0].status,'SETTLED');
});
test('unlinked forecasts remain estimated rather than confirmed debt',()=>{
  const f=fixture();f.subscriptionLinks=[];
  const r=reconcile(f);
  assert.equal(r.renewals[0].status,'ESTIMATED');
  assert.equal(r.renewals[0].remainingCents,null);
  assert.equal(r.payableCents,600);
  assert.equal(r.unlinkedEstimatedCents,12000);
});
test('inconsistent or duplicate links fail closed',()=>{
  const f=fixture(),l=f.subscriptionLinks[0];
  for(const links of [[l,l],[{...l,occurrenceId:'missing'}],[{...l,commitmentId:'missing'}],
    [l,{...l,occurrenceId:'demo:2027-02-28'}]])
    assert.throws(()=>reconcile({...f,subscriptionLinks:links}),RangeError);
  for(const patch of [{amountCents:1100},{dueDate:'2027-02-01'}])
    assert.throws(()=>reconcile({...f,commitments:[{...f.commitments[0],...patch}]}),RangeError);
});
test('cancelled occurrence with stale scoped link is rejected for review',()=>{
  const f=fixture();f.subscriptions[0].cancelEffectiveDate='2027-01-20';
  assert.throws(()=>reconcile(f),RangeError);
  f.subscriptionLinks=[];
  assert.equal(reconcile(f).payableCents,600);
  assert.equal(reconcile(f).scheduledNominalCents,0);
});
test('reconciliation is read-only and deterministic',()=>{
  const f=fixture(),before=JSON.stringify(f);
  assert.deepEqual(reconcile(f),reconcile(f));
  assert.equal(JSON.stringify(f),before);
});
