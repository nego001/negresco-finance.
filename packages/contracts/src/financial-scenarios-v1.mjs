import {projectDailyCashFlow} from './financial-cash-flow-v1.mjs';
import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {reconcileCards} from './financial-cards-v1.mjs';
import {compareEarlyPayoff} from './financial-credit-quotes-v1.mjs';

// INT-07.1: independent, explicit stress overlays. No probabilities or mutation.
// Income factor applies to prospective recorded receipts and selected confirmed
// profile income, not already posted cash. Estimated income is never included.
// Cancellation applies only to reviewed unposted subscription forecasts.
export function compareFinancialScenarios(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe scenario total');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const cents=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000000;
  const bps=n=>Number.isInteger(n)&&n>=0&&n<=30000;
  const scale=(n,b)=>{const result=Number((BigInt(n)*BigInt(b)+5000n)/10000n);check(Number.isSafeInteger(result),'unsafe scaled amount');return result};
  const base=projectDailyCashFlow(input),flow=projectAdvancedCashFlow(input),cards=reconcileCards(input);
  check(Array.isArray(input.scenarios)&&input.scenarios.length>=1&&input.scenarios.length<=8,'invalid scenario collection');
  const first=base.timeline[0].date,end=base.endInclusive;
  const review=new Map(flow.forecastReview.map(c=>[c.id,c]));
  const seen=new Set();
  const run=s=>{
    check(s&&id(s.id)&&s.id!=='baseline'&&!seen.has(s.id)&&bps(s.receiptFactorBasisPoints)&&
      bps(s.essentialFactorBasisPoints)&&Number.isInteger(s.receiptDelayDays)&&s.receiptDelayDays>=0&&s.receiptDelayDays<=366&&
      (s.interruptAfter===null||date(s.interruptAfter)&&s.interruptAfter>=base.asOf&&s.interruptAfter<=end)&&
      Array.isArray(s.cancelForecastIds)&&s.cancelForecastIds.length<=2000&&Array.isArray(s.extraEvents)&&s.extraEvents.length<=200&&
      typeof s.pauseGoalContributions==='boolean','invalid scenario');
    seen.add(s.id);
    const canceled=new Set(s.cancelForecastIds);
    check(canceled.size===s.cancelForecastIds.length,'duplicate cancellation');
    for(const id of canceled){
      const c=review.get(id);
      check(c&&c.kind==='ESTIMATED_SUBSCRIPTION'&&c.resolution==='INCLUDE_DISTINCT'&&c.effectiveDate<=end,'only included unposted renewal can be canceled');
    }
    const payoff=s.earlyPayoff===null?null:compareEarlyPayoff(cards,s.earlyPayoff);
    const payoffIds=new Set(payoff?.invoiceIds.map(id=>'invoice:'+id)??[]);
    const incoming=new Map(),outgoing=new Map(),extraIds=new Set();
    const put=(map,d,n)=>map.set(d,add(map.get(d)??0,n));
    let deferredReceiptsCents=0,canceledForecastCents=0,removedInvoiceCents=0;
    const receipt=(d,n)=>{
      if(s.interruptAfter!==null&&d>s.interruptAfter)return;
      const amount=scale(n,s.receiptFactorBasisPoints);
      const delayed=new Date(Date.parse(d+'T00:00:00Z')+s.receiptDelayDays*86400000).toISOString().slice(0,10);
      if(delayed>end)deferredReceiptsCents=add(deferredReceiptsCents,amount);else put(incoming,delayed,amount);
    };
    for(let i=0;i<base.timeline.length;i++){
      const d=base.timeline[i],f=flow.timeline[i];
      for(const e of d.events){
        if(e.kind==='RECEIVABLE')receipt(d.date,e.amountCents);
        else if(payoffIds.has(e.id))removedInvoiceCents=add(removedInvoiceCents,e.amountCents);
        else put(outgoing,d.date,e.amountCents);
      }
      for(const e of f.forecastEvents){
        if(e.kind==='CONFIRMED_INCOME')receipt(d.date,e.amountCents);
        else if(e.direction==='OUT'){
          if(canceled.has(e.id))canceledForecastCents=add(canceledForecastCents,e.amountCents);
          else put(outgoing,d.date,e.kind==='ESSENTIAL_EXPENSE'?scale(e.amountCents,s.essentialFactorBasisPoints):e.amountCents);
        }
      }
    }
    for(const e of s.extraEvents){
      check(e&&id(e.id)&&!extraIds.has(e.id)&&date(e.date)&&e.date>=first&&e.date<=end&&cents(e.amountCents)&&
        ['EMERGENCY_EXPENSE','CONFIRMED_EXTRA_INCOME'].includes(e.kind)&&e.distinct===true,'invalid or unreviewed extra event');
      extraIds.add(e.id);
      put(e.kind==='EMERGENCY_EXPENSE'?outgoing:incoming,e.date,e.amountCents);
    }
    const initialPayoff=payoff?.quotedPayoffCents??0;
    let balance=add(base.openingCents,-initialPayoff),reserved=base.reservedCents;
    let min=balance,minFree=add(balance,-reserved),firstDeficitDate=minFree<0?base.asOf:null;
    let totalIn=0,totalOut=initialPayoff;
    const timeline=flow.timeline.map(d=>{
      const received=incoming.get(d.date)??0,spent=outgoing.get(d.date)??0;
      const low=add(balance,-spent),freeLow=add(low,-reserved);
      balance=add(low,received);
      reserved=add(reserved,s.pauseGoalContributions?0:d.plannedGoalCents);
      const free=add(balance,-reserved);
      min=Math.min(min,low);minFree=Math.min(minFree,freeLow,free);
      if(firstDeficitDate===null&&Math.min(freeLow,free)<0)firstDeficitDate=d.date;
      totalIn=add(totalIn,received);totalOut=add(totalOut,spent);
      return {date:d.date,receivedCents:received,spentCents:spent,closingCents:balance,unreservedCents:free,
        unreservedLowCents:Math.min(freeLow,free)};
    });
    check(balance===add(add(base.openingCents,totalIn),-totalOut),'scenario reconciliation mismatch');
    return {id:s.id,closingCents:balance,closingUnreservedCents:add(balance,-reserved),
      minimumCents:min,minimumUnreservedCents:minFree,firstUnreservedDeficitDate:firstDeficitDate,
      deltaFromBaselineCents:add(balance,-flow.closingCents),totalInCents:totalIn,totalOutCents:totalOut,
      deferredReceiptsCents,canceledForecastCents,removedInvoiceCents,earlyPayoff:payoff,timeline};
  };
  const baseline=run({id:'reference',receiptFactorBasisPoints:10000,essentialFactorBasisPoints:10000,receiptDelayDays:0,
    interruptAfter:null,cancelForecastIds:[],extraEvents:[],pauseGoalContributions:false,earlyPayoff:null});
  seen.delete('reference');
  check(baseline.closingCents===flow.closingCents&&baseline.minimumUnreservedCents===flow.minimumUnreservedCents,'baseline mismatch');
  const scenarios=input.scenarios.map(run).sort((a,b)=>cmp(a.id,b.id));
  return {asOf:base.asOf,endInclusive:end,baseline:{...baseline,id:'baseline'},scenarios,
    unresolvedForecastCount:flow.unresolvedCount,status:'SCENARIO_ONLY',probabilities:null,
    limitations:['RECEIPT_CHANGES_APPLY_TO_ALL_MODELED_RECEIPTS','INFLATION_ONLY_ON_INCLUDED_ESSENTIAL_FORECASTS',
      'CANCELLATION_ONLY_UNPOSTED_RENEWALS','EXTRA_EVENTS_REQUIRE_CALLER_DISTINCT_ASSERTION',
      'DEFERRED_RECEIPTS_NOT_ASSUMED_COLLECTED','NO_BANK_VERIFICATION','FINANCIAL_COMPLETENESS_NOT_ESTABLISHED'],
    executed:false};
}
