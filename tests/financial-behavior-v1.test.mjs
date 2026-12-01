import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeFinancialBehavior as analyze} from '../packages/contracts/src/financial-behavior-v1.mjs';
const expense=(id,date,categoryId,amountCents)=>({id,date,categoryId,amountCents,kind:'EXPENSE',accountId:'bank'});
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-06-30',historyFrom:'2027-04-01',historyTo:'2027-06-30',
  comparison:{from:'2027-01-01',to:'2027-04-01'},
  accounts:[{id:'bank',openingCents:100000},{id:'wallet',openingCents:0}],reservations:[],
  entries:[
    expense('oldFood','2027-01-10','food',3000),expense('oldTravel','2027-02-10','travel',4000),
    expense('food1','2027-04-10','food',2000),expense('food2','2027-05-10','food',3000),expense('food3','2027-06-10','food',4000),
    expense('newStudy','2027-05-20','study',2000),expense('travel','2027-06-20','travel',1000),
    expense('payment','2027-06-10','invoice',6000),
    {id:'transfer',date:'2027-05-10',kind:'TRANSFER',accountId:'bank',toAccountId:'wallet',amountCents:3000}
  ],
  cards:[{id:'card',limitCents:50000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],
  cardPurchases:[{id:'oldCard','date':'2027-01-10',cardId:'card',totalCents:1000,installments:1,categoryId:'food'},
    {id:'newCard','date':'2027-05-10',cardId:'card',totalCents:6000,installments:1,categoryId:'food'}],
  cardPayments:[{invoiceId:'card:2027-05',entryId:'payment'}],
  behaviorPolicy:{consent:true,minimumRecurringMonths:3,minimumIncreaseCents:1000,minimumIncreaseBasisPoints:1000,reviewCategoryIds:['study']}
});
// 91 days in each disjoint interval: Jan 1-Apr 1 inclusive is 91 days in
// 2027; shift current one day later only if using a different calendar.
// Here the actual previous interval is Dec 31-Mar 31 (91 days).
const sample=()=>{const f=fixture();f.openingDate='2026-12-31';f.comparison.from='2026-12-31';f.comparison.to='2027-03-31';return f;};
test('opt-out does not inspect financial inputs',()=>{
  assert.deepEqual(analyze({behaviorPolicy:{consent:false}}),{status:'OPT_OUT',insights:[],patterns:[],executed:false});
});
test('cash and credit counts exclude transfers and linked invoice payments',()=>{
  const r=analyze(sample()),[cash,credit]=r.summaries;
  assert.equal(cash.previousCents,7000);
  assert.equal(cash.currentCents,12000);
  assert.equal(cash.currentCount,5);
  assert.equal(cash.currentActiveDays,5);
  assert.equal(cash.currentAverageCents,2400);
  assert.equal(credit.currentCents,6000);
  assert.equal(credit.currentCount,1);
});
test('gross category increases and decreases explain net change separately',()=>{
  const r=analyze(sample()),cash=r.summaries[0];
  assert.equal(cash.grossIncreaseCents,8000);
  assert.equal(cash.grossDecreaseCents,3000);
  assert.equal(cash.differenceCents,5000);
  const food=r.insights.find(x=>x.kind==='cashExpenseCents'&&x.categoryId==='food');
  assert.equal(food.grossIncreaseShareBasisPoints,7500);
  assert.equal(r.insights[0].categoryId,'study');
  assert.equal(r.insights[0].changeBasisPoints,null);
});
test('only consecutive full months establish repeated category activity',()=>{
  const r=analyze(sample());
  assert.equal(r.fullMonthsObserved,3);
  assert.equal(r.patterns.length,1);
  assert.equal(r.patterns[0].categoryId,'food');
  assert.equal(r.patterns[0].longestConsecutiveMonths,3);
  assert.equal(r.patterns[0].subscriptionEstablished,false);
  assert.equal(r.patterns[0].merchantIdentityEstablished,false);
});
test('partial months do not manufacture recurrence evidence',()=>{
  const f=sample();f.historyFrom='2027-04-02';f.comparison.from='2027-01-01';
  const r=analyze(f);
  assert.equal(r.fullMonthsObserved,2);
  assert.equal(r.recurrenceEvidence,'INSUFFICIENT_FULL_MONTHS');
  assert.equal(r.patterns.length,0);
});
test('thresholds gate alerts without altering measured summaries',()=>{
  const f=sample();f.behaviorPolicy.minimumIncreaseCents=7000;
  const r=analyze(f);
  assert.equal(r.insights.length,0);
  assert.equal(r.summaries[0].differenceCents,5000);
});
test('invalid consent, review categories and periods fail closed',()=>{
  const f=sample();
  for(const patch of [{consent:undefined},{minimumRecurringMonths:2},{minimumIncreaseCents:0},{reviewCategoryIds:['missing']},{reviewCategoryIds:['study','study']}])
    assert.throws(()=>analyze({...f,behaviorPolicy:{...f.behaviorPolicy,...patch}}),RangeError);
  assert.throws(()=>analyze({...f,comparison:{from:'2027-01-01',to:'2027-04-01'}}),RangeError);
});
test('analysis is deterministic, aggregate and nonmutating',()=>{
  const f=sample(),before=JSON.stringify(f),r=analyze(f);
  assert.deepEqual(analyze({...f,entries:[...f.entries].reverse()}),r);
  assert.equal(r.preferencesPersisted,false);
  assert.equal(r.psychologicalInference,false);
  assert.equal(r.executed,false);
  assert.equal(JSON.stringify(f),before);
  assert.equal(JSON.stringify(r).includes('oldFood'),false);
});
