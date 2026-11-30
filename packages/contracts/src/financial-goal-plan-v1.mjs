import {reconcileGoals} from './financial-goals-v1.mjs';

// FIN-04.2: deterministic priority-first scenario, not an optimizer claiming
// global optimality. Each goal's declared monthly contribution is a hard cap.
// Unused budget stays unallocated. No new cash, reservations or automatic transfers.
export function planGoalContributions(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const report=reconcileGoals(input);
  const horizon=input.goalPlanMonths;
  check(Number.isInteger(horizon)&&horizon>=1&&horizon<=120,'invalid planning horizon');
  const budget=report.monthlyGoalBudgetCents;
  const monthlyDate=offset=>{
    const [y,m,d]=report.asOf.split('-').map(Number);
    const first=new Date(Date.UTC(y,m-1+offset,1));
    check(first.getUTCFullYear()<=2100,'unsupported planning calendar');
    first.setUTCDate(Math.min(d,new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()));
    return first.toISOString().slice(0,10);
  };
  const goals=report.goals.map(g=>({id:g.id,priority:g.priority,targetDate:g.targetDate,
    remainingCents:g.remainingCents,monthlyCapCents:g.monthlyContributionCents,
    contributedCents:0,estimatedCompletionDate:g.remainingCents===0?report.asOf:null,
    deadlineRemainingCents:g.targetDate<=report.asOf?g.remainingCents:null}));
  if(budget===null)return {asOf:report.asOf,status:'BUDGET_UNKNOWN',monthlyBudgetCents:null,
    months:[],goals,plannedTotalCents:null,unallocatedTotalCents:null,executed:false};
  const months=[];
  for(let i=1;i<=horizon;i++){
    const date=monthlyDate(i);
    let available=budget;
    const allocations=[];
    for(const g of goals){
      // A deadline between contributions must be assessed before the next deposit.
      if(g.deadlineRemainingCents===null&&g.targetDate<date)g.deadlineRemainingCents=g.remainingCents;
      const n=Math.min(available,g.remainingCents,g.monthlyCapCents);
      if(n>0){
        g.remainingCents-=n;g.contributedCents+=n;available-=n;
        allocations.push({goalId:g.id,amountCents:n});
        if(g.remainingCents===0)g.estimatedCompletionDate=date;
      }
      if(g.deadlineRemainingCents===null&&g.targetDate===date)g.deadlineRemainingCents=g.remainingCents;
    }
    months.push({date,allocations,allocatedCents:budget-available,unallocatedCents:available});
  }
  const plannedTotalCents=months.reduce((n,m)=>n+m.allocatedCents,0);
  const unallocatedTotalCents=months.reduce((n,m)=>n+m.unallocatedCents,0);
  check(Number.isSafeInteger(plannedTotalCents+unallocatedTotalCents)&&
    plannedTotalCents+unallocatedTotalCents===budget*horizon,'budget reconciliation mismatch');
  check(goals.reduce((n,g)=>n+g.contributedCents,0)===plannedTotalCents,'goal reconciliation mismatch');
  return {asOf:report.asOf,status:'SCENARIO_ONLY',monthlyBudgetCents:budget,months,
    goals:goals.map(g=>({...g,deadlineStatus:g.deadlineRemainingCents===0?'MET_SCENARIO':
      g.deadlineRemainingCents!==null?'SHORTFALL_SCENARIO':
      g.estimatedCompletionDate!==null&&g.estimatedCompletionDate<=g.targetDate?'MET_SCENARIO':'BEYOND_HORIZON'})),
    plannedTotalCents,unallocatedTotalCents,executed:false};
}
