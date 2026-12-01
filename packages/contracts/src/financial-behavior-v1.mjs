import {buildFinancialHistory} from './financial-history-v1.mjs';
import {compareFinancialPeriods} from './financial-reports-v1.mjs';

// INT-09.1: opt-in descriptive behavior analytics, never psychological inference.
// Recurrence means category activity, not a detected merchant or subscription.
// Preferences are explicitly declared, not inferred or persisted.
export function analyzeFinancialBehavior(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe behavior total');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const p=input?.behaviorPolicy;
  check(p&&typeof p.consent==='boolean','missing behavior consent');
  if(!p.consent)return {status:'OPT_OUT',insights:[],patterns:[],executed:false};
  check(Number.isInteger(p.minimumRecurringMonths)&&p.minimumRecurringMonths>=3&&p.minimumRecurringMonths<=12&&
    Number.isSafeInteger(p.minimumIncreaseCents)&&p.minimumIncreaseCents>=1&&p.minimumIncreaseCents<=100000000000&&
    Number.isInteger(p.minimumIncreaseBasisPoints)&&p.minimumIncreaseBasisPoints>=0&&p.minimumIncreaseBasisPoints<=1000000&&
    Array.isArray(p.reviewCategoryIds)&&p.reviewCategoryIds.length<=200&&
    new Set(p.reviewCategoryIds).size===p.reviewCategoryIds.length,'invalid behavior policy');
  const r=compareFinancialPeriods(input),current=buildFinancialHistory(input),
    previous=buildFinancialHistory({...input,historyFrom:input.comparison.from,historyTo:input.comparison.to});
  const selected=new Set(current.categoryIds);
  check(p.reviewCategoryIds.every(id=>selected.has(id)),'unknown review category');
  const reviewIds=new Set(p.reviewCategoryIds);
  const kinds=['cashExpenseCents','creditPurchaseCents'];
  const insights=[],patterns=[],summaries=[];
  const fullMonths=current.months.filter(m=>!m.partial).map(m=>m.month);
  const fullSet=new Set(fullMonths);
  const rows=(h,k)=>k==='cashExpenseCents'?h.cashRows.filter(e=>e.kind===k):h.creditRows;
  for(const kind of kinds){
    const a=rows(previous,kind),b=rows(current,kind);
    const prior=r.metrics[kind].previousCents,now=r.metrics[kind].currentCents;
    const activeDays=new Set(b.map(e=>e.date)).size;
    const average=(n,count)=>count?Number(BigInt(n)/BigInt(count)):null;
    const categories=r.categories.filter(c=>c.kind===kind);
    const increases=categories.filter(c=>c.differenceCents>0);
    const grossIncreaseCents=increases.reduce((n,c)=>add(n,c.differenceCents),0);
    const grossDecreaseCents=categories.filter(c=>c.differenceCents<0).reduce((n,c)=>add(n,-c.differenceCents),0);
    check(grossIncreaseCents-grossDecreaseCents===now-prior,'category change mismatch');
    summaries.push({kind,previousCents:prior,currentCents:now,differenceCents:now-prior,
      previousCount:a.length,currentCount:b.length,currentActiveDays:activeDays,
      previousAverageCents:average(prior,a.length),currentAverageCents:average(now,b.length),
      grossIncreaseCents,grossDecreaseCents});
    for(const c of increases){
      const share=Number(BigInt(c.differenceCents)*10000n/BigInt(grossIncreaseCents));
      if(c.differenceCents>=p.minimumIncreaseCents&&
        (c.previousCents===0||BigInt(c.differenceCents)*10000n>=BigInt(c.previousCents)*BigInt(p.minimumIncreaseBasisPoints))){
        insights.push({code:c.previousCents===0?'NEW_CATEGORY_ACTIVITY':'CATEGORY_SPENDING_INCREASE',
          kind,categoryId:c.categoryId,previousCents:c.previousCents,currentCents:c.currentCents,
          differenceCents:c.differenceCents,changeBasisPoints:c.changeBasisPoints,
          grossIncreaseShareBasisPoints:share,previousCount:c.previousCount,currentCount:c.currentCount,
          reviewPriority:reviewIds.has(c.categoryId)?'DECLARED_FOCUS':'STANDARD',
          action:'REVIEW_RECORDED_ACTIVITY'});
      }
    }
    const groups=new Map();
    for(const e of b){
      const month=e.date.slice(0,7);
      if(!fullSet.has(month))continue;
      if(!groups.has(e.categoryId))groups.set(e.categoryId,new Map());
      const months=groups.get(e.categoryId);
      const m=months.get(month)??{count:0,amountCents:0};
      m.count++;m.amountCents=add(m.amountCents,e.amountCents);months.set(month,m);
    }
    for(const [categoryId,months] of groups){
      let streak=0,longest=0;
      for(const m of fullMonths){streak=months.has(m)?streak+1:0;longest=Math.max(longest,streak);}
      if(longest<p.minimumRecurringMonths)continue;
      patterns.push({code:'REPEATED_CATEGORY_ACTIVITY',kind,categoryId,
        observedFullMonths:fullMonths.length,activeMonths:months.size,longestConsecutiveMonths:longest,
        count:[...months.values()].reduce((n,m)=>n+m.count,0),
        amountCents:[...months.values()].reduce((n,m)=>add(n,m.amountCents),0),
        merchantIdentityEstablished:false,subscriptionEstablished:false,action:'REVIEW_CATEGORY_PATTERN'});
    }
  }
  insights.sort((a,b)=>cmp(a.reviewPriority,b.reviewPriority)||b.differenceCents-a.differenceCents||cmp(a.kind,b.kind)||cmp(a.categoryId,b.categoryId));
  patterns.sort((a,b)=>cmp(a.kind,b.kind)||b.longestConsecutiveMonths-a.longestConsecutiveMonths||cmp(a.categoryId,b.categoryId));
  return {asOf:input.asOf,status:'DESCRIPTIVE_ONLY',comparisonBasis:r.comparisonBasis,
    periods:{previous:{from:previous.from,to:previous.to},current:{from:current.from,to:current.to}},
    scope:r.scope,fullMonthsObserved:fullMonths.length,
    recurrenceEvidence:fullMonths.length<p.minimumRecurringMonths?'INSUFFICIENT_FULL_MONTHS':'CATEGORY_LEVEL_ONLY',
    summaries,insights,patterns,preferencesPersisted:false,psychologicalInference:false,
    cashAndCreditAreSeparate:true,completeness:'NOT_ESTABLISHED',executed:false};
}
