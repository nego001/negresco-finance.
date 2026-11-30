import {reconcileSubscriptionCards} from './financial-subscription-cards-v1.mjs';
import {reconcileCommitments} from './financial-commitments-v1.mjs';
import {projectFinancialProfile} from './financial-profile-v1.mjs';

// INT-01.1: bounded daily cash projection of recorded obligations.
// All events are scenarios, not payment instructions. Profile events remain
// separate until explicit reconciliation with receivables and payables exists.
// Opening cash includes reservations; unreserved cash is a separate reference.
export function projectDailyCashFlow(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe cash projection');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const integrated=reconcileSubscriptionCards(input);
  const commitments=reconcileCommitments(input);
  const days=input.cashFlowDays;
  check(Number.isInteger(days)&&days>=1&&days<=3660,'invalid cash flow horizon');
  const anchor=Date.parse(input.asOf+'T00:00:00Z');
  const dateAt=i=>{const d=new Date(anchor+i*86400000);check(d.getUTCFullYear()<=2100,'unsupported projection calendar');return d.toISOString().slice(0,10)};
  const end=dateAt(days),events=[],outside=[];
  const record=(id,kind,dueDate,amountCents)=>{
    if(amountCents===0)return;
    const effectiveDate=dueDate<=input.asOf?dateAt(1):dueDate;
    const event={id,kind,dueDate,effectiveDate,amountCents,overdue:dueDate<input.asOf};
    (effectiveDate<=end?events:outside).push(event);
  };
  for(const c of commitments.commitments)record('commitment:'+c.id,c.kind,c.dueDate,c.remainingCents);
  for(const v of integrated.statements)record('invoice:'+v.id,'CARD_PAYMENT',v.dueDate,v.outstandingCents);
  const sort=(a,b)=>cmp(a.effectiveDate,b.effectiveDate)||cmp(a.kind,b.kind)||cmp(a.id,b.id);
  events.sort(sort);outside.sort(sort);
  const buckets=new Map();
  for(const e of events){if(!buckets.has(e.effectiveDate))buckets.set(e.effectiveDate,[]);buckets.get(e.effectiveDate).push(e);}
  let balance=integrated.cash.balanceCents,minimum=balance,firstDeficitDate=balance<0?input.asOf:null;
  let outflow=0,inflow=0,conservativeBalance=balance,conservativeMinimum=balance;
  const timeline=[];
  for(let i=1;i<=days;i++){
    const date=dateAt(i),openingCents=balance;
    let dailyIn=0,dailyOut=0;
    const dayEvents=buckets.get(date)??[];
    for(const e of dayEvents){
      if(e.kind==='RECEIVABLE')dailyIn=add(dailyIn,e.amountCents);
      else dailyOut=add(dailyOut,e.amountCents);
    }
    // Conservative intraday order: outflows before possible receipts.
    const intradayLowCents=add(openingCents,-dailyOut);
    balance=add(intradayLowCents,dailyIn);
    conservativeBalance=add(conservativeBalance,-dailyOut);
    minimum=Math.min(minimum,intradayLowCents,balance);
    conservativeMinimum=Math.min(conservativeMinimum,conservativeBalance);
    if(firstDeficitDate===null&&intradayLowCents<0)firstDeficitDate=date;
    outflow=add(outflow,dailyOut);inflow=add(inflow,dailyIn);
    timeline.push({date,openingCents,receivableCents:dailyIn,outflowCents:dailyOut,
      closingCents:balance,intradayLowCents,noReceiptsClosingCents:conservativeBalance,events:dayEvents});
  }
  check(balance===add(add(integrated.cash.balanceCents,inflow),-outflow),'projection reconciliation mismatch');
  // Profile and subscription estimates are intentionally not added: absent
  // cross-source identity cannot establish whether an event is already recorded.
  const profileMonths=(Number(end.slice(0,4))-Number(input.asOf.slice(0,4)))*12+
    Number(end.slice(5,7))-Number(input.asOf.slice(5,7))+1;
  const profile=profileMonths<=120?projectFinancialProfile({asOf:input.asOf,months:profileMonths,profile:input.profile}):null;
  const unlinkedRenewals=integrated.renewals.filter(o=>o.status==='ESTIMATED'&&o.dueDate<=end);
  const profileEvents=(profile?.months??[]).flatMap(m=>m.events).filter(e=>e.date>input.asOf&&e.date<=end);
  return {asOf:input.asOf,endInclusive:end,status:'RECORDED_OBLIGATIONS_SCENARIO',
    openingCents:integrated.cash.balanceCents,reservedCents:integrated.cash.reservedCents,
    openingUnreservedCents:integrated.cash.unreservedCents,
    reservationShortfallCents:integrated.cash.reservationShortfallCents,
    closingCents:balance,minimumCents:minimum,firstDeficitDate,
    noReceiptsClosingCents:conservativeBalance,noReceiptsMinimumCents:conservativeMinimum,
    totalReceivableCents:inflow,totalOutflowCents:outflow,timeline,outsideHorizon:outside,
    unlinkedRenewals,unreconciledProfileEvents:profileEvents,
    profileStatus:profile?.status??'HORIZON_UNSUPPORTED',
    futureIssuedCount:commitments.futureIssuedCount,unpostedLedgerEntryCount:integrated.cash.futureCount,
    completeness:'NOT_ESTABLISHED',affordability:'NOT_ASSESSED',executed:false};
}
