import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {projectDailyCashFlow} from './financial-cash-flow-v1.mjs';

// INT-04.1: explicit income-interruption stress scenario, not an employment prediction.
// After the declared last income day, exclude ALL prospective receipts except
// individually selected confirmed-profile events already reconciled as distinct.
// Recorded receivables are not independently verified and are not reinstated here.
// No benefit, severance, new salary, credit or reserve withdrawal is inferred.
export function projectCareerRisk(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe career projection');return n};
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const policy=input?.careerScenario;
  check(policy&&date(policy.lastIncomeDate)&&Array.isArray(policy.replacementIncomeForecastIds)&&
    policy.replacementIncomeForecastIds.length<=1000&&typeof policy.pauseFutureGoalContributions==='boolean','invalid career scenario');
  const base=projectDailyCashFlow(input),flow=projectAdvancedCashFlow(input);
  const cutoff=policy.lastIncomeDate;
  check(cutoff>=base.asOf&&cutoff<=base.endInclusive,'income interruption outside horizon');
  const selected=new Set(policy.replacementIncomeForecastIds);
  check(selected.size===policy.replacementIncomeForecastIds.length,'duplicate replacement income');
  const candidates=new Map(flow.forecastReview.map(c=>[c.id,c]));
  for(const id of selected){
    const c=candidates.get(id);
    check(c&&c.kind==='CONFIRMED_INCOME'&&c.resolution==='INCLUDE_DISTINCT'&&
      c.effectiveDate>cutoff&&c.effectiveDate<=base.endInclusive,'replacement income must be explicitly confirmed and distinct');
  }
  const run=withReplacement=>{
    let balance=base.openingCents,reserved=base.reservedCents;
    let firstCashDeficitDate=balance<0?base.asOf:null;
    let firstUnreservedDeficitDate=balance-reserved<0?base.asOf:null;
    let postContractCashDeficitDate=null,postContractUnreservedDeficitDate=null;
    let removedReceiptsCents=0,replacementIncomeCents=0,pausedContributionsCents=0;
    let contractClosingCents=cutoff===base.asOf?balance:null;
    let contractUnreservedCents=cutoff===base.asOf?balance-reserved:null;
    const timeline=flow.timeline.map((d,i)=>{
      const b=base.timeline[i],after=d.date>cutoff;
      const originalIn=add(b.receivableCents,d.additionalConfirmedIncomeCents);
      const replacement=after&&withReplacement?d.forecastEvents.filter(e=>selected.has(e.id)).reduce((n,e)=>add(n,e.amountCents),0):0;
      const incoming=after?replacement:originalIn;
      const outgoing=add(b.outflowCents,d.additionalOutflowCents);
      const low=add(balance,-outgoing),freeLow=add(low,-reserved);
      balance=add(low,incoming);
      const allocation=after&&policy.pauseFutureGoalContributions?0:d.plannedGoalCents;
      pausedContributionsCents=add(pausedContributionsCents,d.plannedGoalCents-allocation);
      reserved=add(reserved,allocation);
      const free=add(balance,-reserved),minimumFree=Math.min(freeLow,free);
      if(firstCashDeficitDate===null&&low<0)firstCashDeficitDate=d.date;
      if(firstUnreservedDeficitDate===null&&minimumFree<0)firstUnreservedDeficitDate=d.date;
      if(after&&postContractCashDeficitDate===null&&low<0)postContractCashDeficitDate=d.date;
      if(after&&postContractUnreservedDeficitDate===null&&minimumFree<0)postContractUnreservedDeficitDate=d.date;
      if(after){removedReceiptsCents=add(removedReceiptsCents,originalIn-incoming);replacementIncomeCents=add(replacementIncomeCents,replacement);}
      if(d.date===cutoff){contractClosingCents=balance;contractUnreservedCents=free;}
      return {date:d.date,closingCents:balance,unreservedCents:free,intradayLowCents:low,
        unreservedLowCents:minimumFree,incomingCents:incoming,outgoingCents:outgoing,plannedGoalCents:allocation};
    });
    const byDate=new Map(timeline.map(d=>[d.date,d]));
    const checkpoints=[3,6,12].map(months=>{
      const [y,m,d]=cutoff.split('-').map(Number),target=new Date(Date.UTC(y,m-1+months,1));
      target.setUTCDate(Math.min(d,new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate()));
      const date=target.toISOString().slice(0,10),row=byDate.get(date);
      return {months,date,closingCents:row?.closingCents??null,unreservedCents:row?.unreservedCents??null,
        status:row?'SCENARIO_AVAILABLE':'OUTSIDE_HORIZON'};
    });
    const daysUntil=d=>d===null?null:Math.max(0,(Date.parse(d)-Date.parse(cutoff))/86400000);
    return {contractClosingCents,contractUnreservedCents,closingCents:balance,closingUnreservedCents:balance-reserved,
      firstCashDeficitDate,firstUnreservedDeficitDate,postContractCashDeficitDate,postContractUnreservedDeficitDate,
      daysUntilPostContractCashDeficit:daysUntil(postContractCashDeficitDate),
      daysUntilPostContractUnreservedDeficit:daysUntil(postContractUnreservedDeficitDate),
      removedReceiptsCents,replacementIncomeCents,pausedContributionsCents,checkpoints,timeline};
  };
  const later=[...base.timeline.flatMap(d=>d.events),...base.outsideHorizon].filter(e=>e.kind!=='RECEIVABLE'&&e.dueDate>cutoff);
  return {asOf:base.asOf,endInclusive:base.endInclusive,lastIncomeDate:cutoff,
    noReplacement:run(false),withConfirmedReplacement:selected.size?run(true):null,
    recordedObligationsDueAfterCutoffCents:later.reduce((n,e)=>add(n,e.amountCents),0),
    recordedObligationsDueAfterCutoffCount:later.length,
    unresolvedForecastCount:flow.unresolvedCount,essentialsComplete:input.profile?.essentialsComplete===true,
    status:'STRESS_SCENARIO_ONLY',completeness:'NOT_ESTABLISHED',employmentPredicted:false,executed:false};
}
