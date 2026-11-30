import {projectDailyCashFlow} from './financial-cash-flow-v1.mjs';
import {planGoalContributions} from './financial-goal-plan-v1.mjs';

// INT-01.2: explicit scenario reconciliation. Unreviewed forecasts stay outside
// the cash calculation. MATCH_RECORDED validates one exact outstanding event;
// INCLUDE_DISTINCT is a caller assertion, not proof of uniqueness or consent.
// Goal allocations reduce projected unreserved cash, never total cash.
export function projectAdvancedCashFlow(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe scenario total');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const base=projectDailyCashFlow(input);
  check(Array.isArray(input.forecastDecisions)&&input.forecastDecisions.length<=20000&&
    typeof input.includeGoalPlan==='boolean','invalid scenario choices');
  const candidates=new Map(),recorded=new Map(),used=new Set(),decisions=new Map();
  for(const d of base.timeline)for(const e of d.events)recorded.set(e.id,e);
  const first=base.timeline[0].date;
  const dateAt=(month,offset,day)=>{
    const [y,m]=month.split('-').map(Number),d=new Date(Date.UTC(y,m-1+offset,1));
    d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
    check(d.getUTCFullYear()<=2100,'unsupported forecast billing calendar');
    return d.toISOString().slice(0,10);
  };
  const cardById=new Map(input.cards.map(c=>[c.id,c]));
  const register=c=>{check(!candidates.has(c.id),'duplicate forecast identity');candidates.set(c.id,c)};
  for(const e of base.unreconciledProfileEvents){
    register({id:'profile:'+e.kind+':'+e.sourceId+':'+e.date,kind:e.kind,
      sourceDate:e.date,effectiveDate:e.date,amountCents:e.amountCents,
      direction:e.kind==='ESSENTIAL_EXPENSE'?'OUT':'IN'});
  }
  for(const o of base.unlinkedRenewals){
    let effectiveDate=o.dueDate;
    if(o.cardId!==null){
      const c=cardById.get(o.cardId);
      check(c,'missing assigned card');
      const month=o.dueDate.slice(0,7);
      const offset=o.dueDate>dateAt(month,0,c.closingDay)?1:0;
      effectiveDate=dateAt(month,offset+1,c.dueDay);
    }
    register({id:'subscription:'+o.id,kind:'ESTIMATED_SUBSCRIPTION',sourceDate:o.dueDate,
      effectiveDate:effectiveDate<=input.asOf?first:effectiveDate,amountCents:o.amountCents,
      cardId:o.cardId,direction:'OUT'});
  }
  for(const d of input.forecastDecisions){
    check(d&&typeof d.forecastId==='string'&&candidates.has(d.forecastId)&&!decisions.has(d.forecastId)&&
      ['MATCH_RECORDED','INCLUDE_DISTINCT'].includes(d.action),'invalid or duplicate forecast decision');
    const c=candidates.get(d.forecastId);
    if(d.action==='MATCH_RECORDED'){
      const e=recorded.get(d.recordedId);
      // Only profile events can match an existing commitment here. Subscription
      // matching uses the dedicated subscription bridge, including posted cards.
      check(c.kind!=='ESTIMATED_SUBSCRIPTION'&&e&&!used.has(e.id)&&
        e.kind===(c.direction==='IN'?'RECEIVABLE':'PAYABLE')&&
        e.dueDate===c.sourceDate&&e.amountCents===c.amountCents,'forecast match requires exact outstanding commitment');
      used.add(e.id);
    }else check(d.recordedId===undefined,'unexpected recorded reference');
    decisions.set(d.forecastId,d.action);
  }
  const review=[...candidates.values()].sort((a,b)=>cmp(a.effectiveDate,b.effectiveDate)||cmp(a.id,b.id)).map(c=>
    ({...c,resolution:decisions.get(c.id)??'UNREVIEWED'}));
  const selected=review.filter(c=>c.resolution==='INCLUDE_DISTINCT');
  const additional=new Map();
  for(const c of selected){
    if(c.effectiveDate>base.endInclusive)continue;
    if(!additional.has(c.effectiveDate))additional.set(c.effectiveDate,[]);
    additional.get(c.effectiveDate).push(c);
  }
  const goalPlan=input.includeGoalPlan?planGoalContributions(input):null;
  const goalsByDate=new Map((goalPlan?.months??[]).map(m=>[m.date,m.allocatedCents]));
  let balance=base.openingCents,withEstimates=balance,reserved=base.reservedCents;
  let minimum=balance,minimumUnreserved=add(balance,-reserved),estimatedMinimum=balance;
  let allocated=0,firstUnreservedDeficit=minimumUnreserved<0?base.asOf:null;
  let extraConfirmedIn=0,extraEstimatedIn=0,extraOut=0;
  const timeline=base.timeline.map(d=>{
    const additions=additional.get(d.date)??[];
    let confirmed=0,estimated=0,out=0;
    for(const c of additions){
      if(c.direction==='OUT')out=add(out,c.amountCents);
      else if(c.kind==='CONFIRMED_INCOME')confirmed=add(confirmed,c.amountCents);
      else estimated=add(estimated,c.amountCents);
    }
    const dailyOut=add(d.outflowCents,out),dailyIn=add(d.receivableCents,confirmed);
    const intradayLowCents=add(balance,-dailyOut);
    const estimateLow=add(withEstimates,-dailyOut);
    balance=add(intradayLowCents,dailyIn);
    withEstimates=add(add(estimateLow,dailyIn),estimated);
    const plannedGoalCents=goalsByDate.get(d.date)??0;
    const beforeReservationLow=add(intradayLowCents,-reserved);
    reserved=add(reserved,plannedGoalCents);allocated=add(allocated,plannedGoalCents);
    const unreservedCents=add(balance,-reserved);
    const unreservedLowCents=Math.min(beforeReservationLow,unreservedCents);
    minimum=Math.min(minimum,intradayLowCents,balance);
    estimatedMinimum=Math.min(estimatedMinimum,estimateLow,withEstimates);
    minimumUnreserved=Math.min(minimumUnreserved,unreservedLowCents);
    if(firstUnreservedDeficit===null&&unreservedLowCents<0)firstUnreservedDeficit=d.date;
    extraConfirmedIn=add(extraConfirmedIn,confirmed);extraEstimatedIn=add(extraEstimatedIn,estimated);extraOut=add(extraOut,out);
    return {date:d.date,recordedClosingCents:d.closingCents,closingCents:balance,
      withEstimatedIncomeClosingCents:withEstimates,additionalConfirmedIncomeCents:confirmed,
      additionalEstimatedIncomeCents:estimated,additionalOutflowCents:out,plannedGoalCents,
      projectedReservedCents:reserved,unreservedCents,unreservedLowCents,forecastEvents:additions};
  });
  check(balance===add(add(base.closingCents,extraConfirmedIn),-extraOut)&&
    withEstimates===add(balance,extraEstimatedIn)&&reserved===add(base.reservedCents,allocated),
    'advanced cash reconciliation mismatch');
  return {asOf:base.asOf,endInclusive:base.endInclusive,status:'EXPLICIT_SCENARIO_ONLY',
    openingCents:base.openingCents,closingCents:balance,minimumCents:minimum,
    withEstimatedIncomeClosingCents:withEstimates,withEstimatedIncomeMinimumCents:estimatedMinimum,
    projectedReservedCents:reserved,plannedGoalContributionsCents:allocated,
    closingUnreservedCents:add(balance,-reserved),minimumUnreservedCents:minimumUnreserved,
    firstUnreservedDeficitDate:firstUnreservedDeficit,extraConfirmedIncomeCents:extraConfirmedIn,
    extraEstimatedIncomeCents:extraEstimatedIn,extraOutflowCents:extraOut,
    recordedClosingCents:base.closingCents,forecastReview:review,
    unresolvedCount:review.filter(c=>c.resolution==='UNREVIEWED').length,
    outsideHorizonCount:selected.filter(c=>c.effectiveDate>base.endInclusive).length,
    goalPlanStatus:goalPlan?.status??'NOT_INCLUDED',timeline,
    completeness:'NOT_ESTABLISHED',affordability:'NOT_ASSESSED',executed:false};
}
