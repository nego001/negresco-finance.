import {reconcileGoals} from './financial-goals-v1.mjs';
import {planGoalContributions} from './financial-goal-plan-v1.mjs';
import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {projectCareerRisk} from './financial-career-risk-v1.mjs';

// INT-05.1: deterministic, liquidity-constrained goal allocation.
// Protect the declared buffer throughout the remaining modeled horizon, not just
// on contribution day. No global optimality, execution or affordability claim.
export function optimizeGoalLiquidity(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe goal scenario');return n};
  const policy=input?.goalLiquidityPolicy;
  check(policy&&Number.isSafeInteger(policy.minimumUnreservedCents)&&policy.minimumUnreservedCents>=0&&
    policy.minimumUnreservedCents<=100000000000&&typeof policy.protectCareerStress==='boolean','invalid liquidity policy');
  const report=reconcileGoals(input),original=planGoalContributions(input);
  // Remove all prospective goal contributions from the baseline to avoid double allocation.
  const baselineInput={...input,includeGoalPlan:false};
  const flow=projectAdvancedCashFlow(baselineInput);
  const stress=policy.protectCareerStress?projectCareerRisk(baselineInput).noReplacement:null;
  const buffer=policy.minimumUnreservedCents;
  const goals=report.goals.map(g=>({id:g.id,priority:g.priority,targetDate:g.targetDate,
    monthlyCapCents:g.monthlyContributionCents,remainingCents:g.remainingCents,contributedCents:0,
    completionDate:g.remainingCents===0?report.asOf:null,
    deadlineRemainingCents:g.targetDate<=report.asOf?g.remainingCents:null}));
  const openingFree=report.cash.unreservedCents;
  const normalLow=flow.timeline.map(d=>d.unreservedLowCents);
  const protectedLow=normalLow.map((n,i)=>stress?Math.min(n,stress.timeline[i].unreservedLowCents):n);
  const suffix=new Array(protectedLow.length);
  for(let i=protectedLow.length-1;i>=0;i--)suffix[i]=Math.min(protectedLow[i],i+1<suffix.length?suffix[i+1]:Infinity);
  const baselineMinimum=Math.min(openingFree,suffix[0]);
  const indexes=new Map(flow.timeline.map((d,i)=>[d.date,i]));
  let cumulative=0,originalWithin=0;
  const months=[];
  for(const m of original.months){
    const i=indexes.get(m.date);
    if(i===undefined)continue;
    originalWithin=add(originalWithin,m.allocatedCents);
    // Include today's intraday low conservatively even though reservation is at day end.
    const headroom=Math.max(0,add(add(suffix[i],-buffer),-cumulative));
    let available=Math.min(original.monthlyBudgetCents,headroom);
    const allowed=available,allocations=[];
    for(const g of goals){
      if(g.deadlineRemainingCents===null&&g.targetDate<m.date)g.deadlineRemainingCents=g.remainingCents;
      const n=Math.min(available,g.monthlyCapCents,g.remainingCents);
      if(n>0){g.remainingCents-=n;g.contributedCents=add(g.contributedCents,n);available-=n;
        allocations.push({goalId:g.id,amountCents:n});if(g.remainingCents===0)g.completionDate=m.date;}
      if(g.deadlineRemainingCents===null&&g.targetDate===m.date)g.deadlineRemainingCents=g.remainingCents;
    }
    const allocated=allowed-available;
    cumulative=add(cumulative,allocated);
    months.push({date:m.date,liquidityHeadroomCents:headroom,allocatedCents:allocated,
      unallocatedBudgetCents:original.monthlyBudgetCents-allocated,allocations,
      status:allocated===0?'NO_ALLOCATION':allocated<m.allocatedCents?'REDUCED_VS_ORIGINAL':'ALLOCATED'});
  }
  const plannedThrough=months.at(-1)?.date??null;
  for(const g of goals)if(g.deadlineRemainingCents===null&&plannedThrough!==null&&g.targetDate<=plannedThrough)g.deadlineRemainingCents=g.remainingCents;
  const allocationsByDate=new Map(months.map(m=>[m.date,m.allocatedCents]));
  let used=0,minimum=openingFree;
  for(let i=0;i<protectedLow.length;i++){
    used=add(used,allocationsByDate.get(flow.timeline[i].date)??0);
    minimum=Math.min(minimum,add(protectedLow[i],-used));
  }
  check(used===cumulative&&goals.reduce((n,g)=>add(n,g.contributedCents),0)===cumulative,'allocation mismatch');
  check(minimum>=Math.min(buffer,baselineMinimum),'allocation worsened pre-existing buffer breach');
  return {asOf:flow.asOf,endInclusive:flow.endInclusive,status:original.status==='BUDGET_UNKNOWN'?'BUDGET_UNKNOWN':'SCENARIO_ONLY',
    careerStressIncluded:stress!==null,minimumBufferCents:buffer,baselineMinimumUnreservedCents:baselineMinimum,
    projectedMinimumUnreservedCents:minimum,baselineBufferAlreadyBreached:baselineMinimum<buffer,
    plannedTotalCents:original.status==='BUDGET_UNKNOWN'?null:cumulative,
    originalPlanWithinHorizonCents:original.status==='BUDGET_UNKNOWN'?null:originalWithin,
    differenceFromOriginalCents:original.status==='BUDGET_UNKNOWN'?null:cumulative-originalWithin,
    outsideCashHorizonMonths:original.months.length-months.length,
    unresolvedForecastCount:flow.unresolvedCount,months,
    goals:goals.map(g=>({...g,deadlineStatus:g.deadlineRemainingCents===0?'MET_SCENARIO':
      g.deadlineRemainingCents!==null?'SHORTFALL_SCENARIO':
      g.completionDate!==null&&g.completionDate<=g.targetDate?'MET_SCENARIO':'BEYOND_PLAN'})),
    completeness:'NOT_ESTABLISHED',executed:false};
}
