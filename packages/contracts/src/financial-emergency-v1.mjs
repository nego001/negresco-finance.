import {reconcileGoals} from './financial-goals-v1.mjs';
import {projectDailyCashFlow} from './financial-cash-flow-v1.mjs';
import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';

// INT-08.1: explicitly designated emergency reservations, coverage and recovery.
// Monthly essential budget is declared, not inferred from a partial ledger.
// No-receipts stress preserves other reservations and pauses new goal allocations.
// Recovery uses the normal modeled cash flow, including existing goal plans.
export function assessEmergencyReserve(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe emergency total');return n};
  const cents=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=100000000000;
  const p=input?.emergencyPolicy;
  check(p&&Array.isArray(p.reservationIds)&&p.reservationIds.length<=1000&&
    Number.isInteger(p.targetMonths)&&p.targetMonths>=1&&p.targetMonths<=24&&
    (p.monthlyEssentialCents===null||cents(p.monthlyEssentialCents,1))&&
    (p.recoveryMonthlyCapCents===null||cents(p.recoveryMonthlyCapCents))&&
    cents(p.minimumFreeBufferCents),'invalid emergency policy');
  const goals=reconcileGoals(input),cash=goals.cash;
  const reservations=new Map(input.reservations.map(v=>[v.id,v]));
  const accounts=new Map(cash.accounts.map(a=>[a.id,a]));
  const goalIds=new Set(input.goalReservationLinks.map(l=>l.reservationId));
  const selected=new Set(p.reservationIds);
  check(selected.size===p.reservationIds.length,'duplicate emergency reservation');
  let allocated=0,covered=0;
  for(const id of selected){
    const v=reservations.get(id);
    check(v&&!goalIds.has(id),'unknown or goal-linked emergency reservation');
    allocated=add(allocated,v.amountCents);
    if(accounts.get(v.accountId).reservationShortfallCents===0)covered=add(covered,v.amountCents);
  }
  const unverified=allocated-covered,otherReserved=cash.reservedCents-allocated;
  const target=p.monthlyEssentialCents===null?null:p.monthlyEssentialCents*p.targetMonths;
  check(target===null||Number.isSafeInteger(target),'unsafe reserve target');
  const gap=target===null?null:Math.max(0,target-covered);
  const coverageBasisPoints=p.monthlyEssentialCents===null?null:
    Number(BigInt(covered)*10000n/BigInt(p.monthlyEssentialCents));
  check(coverageBasisPoints===null||Number.isSafeInteger(coverageBasisPoints),'unsafe coverage');
  const base=projectDailyCashFlow(input),flow=projectAdvancedCashFlow(input);
  let free=cash.unreservedCents;
  let freeDeficit=free<0?base.asOf:null;
  let combinedDeficit=add(free,covered)<0?base.asOf:null;
  let totalOut=0;
  const stressTimeline=base.timeline.map((d,i)=>{
    const spent=add(d.outflowCents,flow.timeline[i].additionalOutflowCents);
    totalOut=add(totalOut,spent);free=add(free,-spent);
    const combined=add(free,covered);
    if(freeDeficit===null&&free<0)freeDeficit=d.date;
    if(combinedDeficit===null&&combined<0)combinedDeficit=d.date;
    const used=Math.min(covered,Math.max(0,-free));
    return {date:d.date,outflowCents:spent,freeWithoutEmergencyCents:free,
      freeWithCoveredEmergencyCents:combined,emergencyUseScenarioCents:used};
  });
  const daysCovered=d=>d===null?base.timeline.length:Math.max(0,(Date.parse(d)-Date.parse(base.asOf))/86400000-1);
  const recovery=[];
  let added=0,remaining=gap,completionDate=gap===0?base.asOf:null;
  const recoveryStatus=gap===null?'TARGET_UNKNOWN':gap===0?'TARGET_MET':
    cash.reservationShortfallCents>0?'EXISTING_RESERVATIONS_UNCOVERED':
    p.recoveryMonthlyCapCents===null?'CAP_UNKNOWN':'SCENARIO_ONLY';
  if(recoveryStatus==='SCENARIO_ONLY'){
    const suffix=new Array(flow.timeline.length);
    for(let i=suffix.length-1;i>=0;i--)suffix[i]=Math.min(flow.timeline[i].unreservedLowCents,i+1<suffix.length?suffix[i+1]:Infinity);
    const indexes=new Map(flow.timeline.map((d,i)=>[d.date,i]));
    const [y,m,day]=base.asOf.split('-').map(Number);
    for(let i=1;i<=120&&remaining>0;i++){
      const d=new Date(Date.UTC(y,m-1+i,1));
      d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
      const date=d.toISOString().slice(0,10),index=indexes.get(date);
      if(index===undefined)break;
      const headroom=Math.max(0,add(add(suffix[index],-p.minimumFreeBufferCents),-added));
      const n=Math.min(remaining,p.recoveryMonthlyCapCents,headroom);
      added=add(added,n);remaining-=n;
      recovery.push({date,contributionCents:n,remainingGapCents:remaining});
      if(remaining===0)completionDate=date;
    }
  }
  return {asOf:base.asOf,endInclusive:base.endInclusive,status:'SCENARIO_ONLY',
    allocatedEmergencyCents:allocated,coveredEmergencyCents:covered,unverifiedEmergencyCents:unverified,
    otherReservedCents:otherReserved,openingFreeCents:cash.unreservedCents,
    monthlyEssentialCents:p.monthlyEssentialCents,targetMonths:p.targetMonths,targetCents:target,
    targetGapCents:gap,coverageMonthsBasisPoints:coverageBasisPoints,
    noReceipts:{totalOutflowCents:totalOut,firstFreeDeficitDate:freeDeficit,firstCombinedDeficitDate:combinedDeficit,
      freeDaysCovered:daysCovered(freeDeficit),combinedDaysCovered:daysCovered(combinedDeficit),
      combinedCoverageHorizonLimited:combinedDeficit===null,closingFreeCents:free,
      closingWithEmergencyCents:add(free,covered),timeline:stressTimeline},
    recovery:{status:recoveryStatus,contributions:recovery,plannedCents:recoveryStatus==='SCENARIO_ONLY'||recoveryStatus==='TARGET_MET'?added:null,
      remainingGapCents:remaining,completionDate},
    unresolvedForecastCount:flow.unresolvedCount,essentialsComplete:input.profile?.essentialsComplete===true,
    completeness:'NOT_ESTABLISHED',bankLiquidityVerified:false,executed:false};
}
