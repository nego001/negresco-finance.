import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileCards as reconcile} from '../packages/contracts/src/financial-cards-v1.mjs';

const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-02-15',
  accounts:[{id:'bank',openingCents:100000}],reservations:[],
  categories:[{id:'tech',name:'Tecnologia',kind:'EXPENSE',archived:false},
    {id:'invoice',name:'Pagamento de fatura',kind:'EXPENSE',archived:false}],
  entries:[{id:'paid',date:'2027-02-05',kind:'EXPENSE',accountId:'bank',categoryId:'invoice',amountCents:1000}],
  cards:[{id:'card',limitCents:50000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'purchase',cardId:'card',date:'2027-01-20',totalCents:10001,installments:3,categoryId:'tech'}],
  cardPayments:[{invoiceId:'card:2027-01',entryId:'paid'}]
});
test('installments reconcile to the exact contracted cost without duplicating cash expense',()=>{
  const r=reconcile(fixture());
  assert.deepEqual(r.statements.map(v=>v.totalCents),[3334,3334,3333]);
  assert.equal(r.outstandingCents,9001);
  assert.equal(r.cash.balanceCents,99000);
  assert.equal(r.cash.expenseCents,1000);
  assert.equal(r.cards[0].referenceAvailableCents,40999);
});
test('closing day is inclusive, the next day belongs to the next cycle',()=>{
  const f=fixture();f.cardPayments=[];f.entries=[];
  f.cardPurchases.push({...f.cardPurchases[0],id:'later',date:'2027-01-21',totalCents:500,installments:1});
  const r=reconcile(f);
  assert.deepEqual(r.statements.map(v=>v.totalCents),[3334,3834,3333]);
  assert.deepEqual(r.statements.map(v=>v.dueDate),['2027-02-10','2027-03-10','2027-04-10']);
});
test('calendar clamping restores original day after February',()=>{
  const f=fixture();f.cardPayments=[];f.entries=[];f.cards[0].closingDay=31;f.cards[0].dueDay=31;
  const r=reconcile(f);
  assert.deepEqual(r.statements.map(v=>v.closingDate),['2027-01-31','2027-02-28','2027-03-31']);
  assert.deepEqual(r.statements.map(v=>v.dueDate),['2027-02-28','2027-03-31','2027-04-30']);
});
test('overdue partial payments and settled invoices reflect posted cash only',()=>{
  const f=fixture(),r=reconcile(f);
  assert.equal(r.statements[0].status,'OVERDUE');
  assert.equal(r.statements[0].outstandingCents,2334);
  assert.equal(r.cards[0].overdueCents,2334);
  f.entries[0].amountCents=3334;
  const s=reconcile(f);
  assert.equal(s.statements[0].status,'SETTLED');
  assert.equal(s.cards[0].overdueCents,0);
});
test('multiple cards keep their own balances and allow a negative limit reference',()=>{
  const f=fixture();f.cards.push({...f.cards[0],id:'other',limitCents:100});
  f.cardPurchases.push({...f.cardPurchases[0],id:'otherpurchase',cardId:'other',totalCents:200,installments:1});
  const r=reconcile(f);
  assert.equal(r.cards[1].outstandingCents,200);
  assert.equal(r.cards[1].referenceAvailableCents,-100);
  assert.equal(r.outstandingCents,9201);
});
test('duplicate, incompatible and premature payment links fail closed',()=>{
  const f=fixture(),p=f.cardPayments[0];
  assert.throws(()=>reconcile({...f,cardPayments:[p,p]}),RangeError);
  assert.throws(()=>reconcile({...f,settlements:[{commitmentId:'bill',entryId:p.entryId}]}),RangeError);
  for(const patch of [{amountCents:3335},{date:'2027-01-19'},{date:'2027-02-16'},{categoryId:'tech'}])
    assert.throws(()=>reconcile({...f,entries:[{...f.entries[0],...patch}]}),RangeError);
  assert.throws(()=>reconcile({...f,cardPayments:[{...p,invoiceId:'missing'}]}),RangeError);
});
test('invalid purchase amount, date, card and category are rejected',()=>{
  const f=fixture(),p=f.cardPurchases[0];
  for(const patch of [{installments:0},{installments:121},{totalCents:2},{totalCents:1.5},{date:'2027-02-16'},{cardId:'unknown'},{categoryId:'unknown'}])
    assert.throws(()=>reconcile({...f,cardPurchases:[{...p,...patch}]}),RangeError);
  assert.throws(()=>reconcile({...f,cardPurchases:[p,p]}),RangeError);
});
test('deterministic reconciliation leaves source unchanged',()=>{
  const f=fixture();f.cardPurchases.push({...f.cardPurchases[0],id:'second'});
  const before=JSON.stringify(f),r=reconcile(f);
  assert.deepEqual(reconcile({...f,cardPurchases:[...f.cardPurchases].reverse()}),r);
  assert.equal(JSON.stringify(f),before);
});
