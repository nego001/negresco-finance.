import {buildFinancialHistory} from './financial-history-v1.mjs';

// FIN-05.2: aggregate-only report, equal-length disjoint periods, identical filters.
// Separate cash spending, invoice payments and contracted credit purchases.
// A percentage is not defined when its previous amount is zero. No export or sharing.
export function compareFinancialPeriods(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  check(input&&input.comparison&&typeof input.comparison==='object','missing comparison');
  const current=buildFinancialHistory(input);
  const previous=buildFinancialHistory({...input,historyFrom:input.comparison.from,historyTo:input.comparison.to});
  const days=r=>(Date.parse(r.to+'T00:00:00Z')-Date.parse(r.from+'T00:00:00Z'))/86400000+1;
  check(previous.to<current.from&&days(previous)===days(current),'comparison requires equal-length disjoint chronological periods');
  const change=(before,after)=>{
    const differenceCents=after-before;
    check(Number.isSafeInteger(differenceCents),'unsafe difference');
    const ratio=before===0?null:BigInt(differenceCents)*10000n/BigInt(before);
    const changeBasisPoints=ratio===null||ratio>BigInt(Number.MAX_SAFE_INTEGER)||ratio<BigInt(Number.MIN_SAFE_INTEGER)?null:Number(ratio);
    return {previousCents:before,currentCents:after,differenceCents,changeBasisPoints,
      trend:differenceCents>0?'INCREASE':differenceCents<0?'DECREASE':'UNCHANGED',
      relativeStatus:before===0?'NO_BASELINE':changeBasisPoints===null?'OUT_OF_RANGE':'AVAILABLE'};
  };
  const keys=['incomeCents','cashExpenseCents','invoicePaymentCents','creditPurchaseCents',
    'transferInCents','transferOutCents','internalTransferCents'];
  const metrics=Object.fromEntries(keys.map(k=>[k,change(previous.activity[k],current.activity[k])]));
  const categoryKey=c=>c.kind+':'+c.categoryId;
  const old=new Map(previous.categoryTotals.map(c=>[categoryKey(c),c]));
  const now=new Map(current.categoryTotals.map(c=>[categoryKey(c),c]));
  const categories=[...new Set([...old.keys(),...now.keys()])].map(key=>{
    const a=old.get(key),b=now.get(key),c=b??a;
    return {categoryId:c.categoryId,kind:c.kind,...change(a?.amountCents??0,b?.amountCents??0),
      previousCount:a?.count??0,currentCount:b?.count??0};
  }).sort((a,b)=>cmp(a.kind,b.kind)||Math.abs(b.differenceCents)-Math.abs(a.differenceCents)||cmp(a.categoryId,b.categoryId));
  const ranking=kind=>categories.filter(c=>c.kind===kind&&c.currentCents>0)
    .sort((a,b)=>b.currentCents-a.currentCents||cmp(a.categoryId,b.categoryId))
    .map(({categoryId,currentCents})=>({categoryId,amountCents:currentCents}));
  const period=r=>({from:r.from,to:r.to,days:days(r),openingCents:r.openingCents,closingCents:r.closingCents,
    balanceDeltaCents:r.balanceDeltaCents,activity:r.activity,months:r.months});
  return {schemaVersion:1,asOf:input.asOf,comparisonBasis:'EQUAL_CALENDAR_DAYS',
    scope:{accountIds:current.accountIds,cardIds:current.cardIds,categoryIds:current.categoryIds,balanceScope:current.balanceScope},
    previous:period(previous),current:period(current),metrics,categories,
    topCashExpenseCategories:ranking('cashExpenseCents'),topCreditPurchaseCategories:ranking('creditPurchaseCents'),
    cashAndCreditAreSeparate:true,aggregateOnly:true,exportAuthorized:false};
}
