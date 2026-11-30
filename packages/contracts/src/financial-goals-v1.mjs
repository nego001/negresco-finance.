import {reconcileFinancialState} from './financial-state-v1.mjs';

// FIN-04.1: read-only simultaneous goal reconciliation and monthly contribution scenario.
// Reservations remain part of cash. An uncovered allocation is never claimed as funded.
// Monthly contribution budget is explicit, not inferred from historical income.
export function reconcileGoals(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number(s.slice(0,4))<1900||Number(s.slice(0,4))>2100)return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const cents=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=100000000000;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe goal total');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const cash=reconcileFinancialState(input);
  check(Array.isArray(input.goals)&&input.goals.length<=200&&
    Array.isArray(input.goalReservationLinks)&&input.goalReservationLinks.length<=1000,'invalid goal bounds');
  const budget=input.monthlyGoalBudgetCents;
  check(budget===undefined||cents(budget),'invalid hypothetical budget');
  const goals=new Map();
  for(const g of input.goals){
    check(g&&id(g.id)&&!goals.has(g.id)&&cents(g.targetCents,1)&&
      Number.isInteger(g.priority)&&g.priority>=1&&g.priority<=5&&
      date(g.targetDate)&&cents(g.monthlyContributionCents),'invalid goal');
    goals.set(g.id,{id:g.id,targetCents:g.targetCents,priority:g.priority,targetDate:g.targetDate,
      monthlyContributionCents:g.monthlyContributionCents,allocatedCents:0,coveredCents:0,unverifiedCents:0});
  }
  const reservations=new Map(input.reservations.map(v=>[v.id,v]));
  const accounts=new Map(cash.accounts.map(a=>[a.id,a]));
  const used=new Set();
  for(const l of input.goalReservationLinks){
    check(l&&id(l.goalId)&&id(l.reservationId)&&!used.has(l.reservationId),'duplicate or invalid reservation link');
    const g=goals.get(l.goalId),v=reservations.get(l.reservationId);
    check(g&&v,'unknown goal or reservation');
    used.add(v.id);
    g.allocatedCents=add(g.allocatedCents,v.amountCents);
    // If account has insufficient cash to cover all reservations, do not invent
    // which reservation has priority. The entire allocation is unverified.
    if(accounts.get(v.accountId).reservationShortfallCents===0)
      g.coveredCents=add(g.coveredCents,v.amountCents);
    else g.unverifiedCents=add(g.unverifiedCents,v.amountCents);
  }
  const monthlyDate=(offset)=>{
    const [y,m,d]=input.asOf.split('-').map(Number);
    const first=new Date(Date.UTC(y,m-1+offset,1));
    const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    first.setUTCDate(Math.min(d,last));
    const result=first.toISOString().slice(0,10);
    return date(result)?result:null;
  };
  const result=[...goals.values()].sort((a,b)=>a.priority-b.priority||cmp(a.targetDate,b.targetDate)||cmp(a.id,b.id)).map(g=>{
    const remainingCents=Math.max(0,g.targetCents-g.coveredCents);
    const months=remainingCents===0?0:g.monthlyContributionCents===0?null:Math.ceil(remainingCents/g.monthlyContributionCents);
    const estimatedCompletionDate=months===null||months>120?null:monthlyDate(months);
    const progressBasisPoints=Number(BigInt(Math.min(g.coveredCents,g.targetCents))*10000n/BigInt(g.targetCents));
    return {...g,remainingCents,progressBasisPoints,monthsToComplete:months,estimatedCompletionDate,
      deadlineStatus:remainingCents===0?'FUNDED':g.targetDate<=input.asOf?'DEADLINE_REACHED':
        estimatedCompletionDate===null?'UNKNOWN':estimatedCompletionDate<=g.targetDate?'ON_TRACK_SCENARIO':'LATE_SCENARIO'};
  });
  const plannedMonthlyCents=result.reduce((n,g)=>add(n,g.remainingCents>0?Math.min(g.remainingCents,g.monthlyContributionCents):0),0);
  const allocatedCents=result.reduce((n,g)=>add(n,g.allocatedCents),0);
  return {asOf:input.asOf,cash,goals:result,allocatedCents,
    unassignedReservedCents:cash.reservedCents-allocatedCents,
    coveredCents:result.reduce((n,g)=>add(n,g.coveredCents),0),
    unverifiedCents:result.reduce((n,g)=>add(n,g.unverifiedCents),0),
    plannedMonthlyCents,monthlyGoalBudgetCents:budget??null,
    monthlyConflictCents:budget===undefined?null:Math.max(0,plannedMonthlyCents-budget),
    scenarioStatus:budget===undefined?'BUDGET_UNKNOWN':plannedMonthlyCents>budget?'CONFLICT':'WITHIN_DECLARED_BUDGET'};
}
