import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {projectCareerRisk} from './financial-career-risk-v1.mjs';
import {assessCreditPurchase} from './financial-credit-assessment-v1.mjs';

// INT-06.1: transparent ranking of declared purchase alternatives.
// A delay assumes today's quoted price remains unchanged, not a future offer.
// Urgency is user-declared; neither utility nor urgency overrides a buffer breach.
export function compareFinancialDecisions(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe decision total');return n};
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const p=input?.decisionPolicy;
  check(p&&['WORK','STUDY','ESSENTIAL','DISCRETIONARY','OTHER'].includes(p.purpose)&&
    ['URGENT','FLEXIBLE'].includes(p.urgency)&&(p.neededBy===null||date(p.neededBy))&&
    typeof p.protectCareerStress==='boolean'&&Array.isArray(p.cheaperAlternatives)&&p.cheaperAlternatives.length<=30,
    'invalid decision policy');
  const assessed=assessCreditPurchase(input),flow=projectAdvancedCashFlow(input);
  check(p.neededBy===null||p.neededBy>=flow.asOf,'deadline precedes reference date');
  check(p.urgency!=='URGENT'||p.neededBy!==null,'urgent purchase requires deadline');
  const stress=p.protectCareerStress?projectCareerRisk(input).noReplacement:null;
  const buffer=assessed.minimumBufferCents,openingFree=add(flow.openingCents,-input.reservations.reduce((n,v)=>add(n,v.amountCents),0));
  // Keep both normal and stress scenarios, even if stress pauses goal allocations.
  const lows=flow.timeline.map((d,i)=>Math.min(d.unreservedLowCents,stress?.timeline[i].unreservedLowCents??Infinity));
  const closes=flow.timeline.map((d,i)=>Math.min(d.unreservedCents,stress?.timeline[i].unreservedCents??Infinity));
  const baselineMinimum=Math.min(openingFree,...lows);
  const evaluate=(id,method,purchaseDate,totalCents,payments,limitStatus=null,priceAssumption='DECLARED_QUOTE')=>{
    const scheduled=new Map();
    for(const q of payments)scheduled.set(q.date,add(scheduled.get(q.date)??0,q.amountCents));
    let cumulative=scheduled.get(flow.asOf)??0,minimum=add(openingFree,-cumulative);
    let firstBreachDate=minimum<buffer?flow.asOf:null;
    for(let i=0;i<flow.timeline.length;i++){
      const d=flow.timeline[i].date;
      cumulative=add(cumulative,scheduled.get(d)??0);
      const low=add(lows[i],-cumulative);
      minimum=Math.min(minimum,low);
      if(firstBreachDate===null&&low<buffer)firstBreachDate=d;
    }
    const outside=payments.filter(q=>q.date>flow.endInclusive).reduce((n,q)=>add(n,q.amountCents),0);
    check(add(cumulative,outside)===totalCents,'decision schedule mismatch');
    const deadlineStatus=p.neededBy===null?'NO_DEADLINE':purchaseDate<=p.neededBy?'ON_TIME':'AFTER_DEADLINE';
    const reasons=[];
    if(firstBreachDate!==null)reasons.push('BUFFER_BREACH');
    if(limitStatus==='REFERENCE_LIMIT_EXCEEDED')reasons.push('REFERENCE_LIMIT_EXCEEDED');
    if(outside>0)reasons.push('PAYMENTS_OUTSIDE_HORIZON');
    if(deadlineStatus==='AFTER_DEADLINE')reasons.push('MISSES_DECLARED_DEADLINE');
    if(priceAssumption==='UNCHANGED_PRICE_ASSUMPTION')reasons.push('FUTURE_PRICE_NOT_VERIFIED');
    return {id,method,purchaseDate,totalCents,payments,minimumUnreservedCents:minimum,
      closingUnreservedCents:add(closes.at(-1),-cumulative),firstBreachDate,
      bufferShortfallCents:Math.max(0,buffer-minimum),outsideHorizonCents:outside,
      limitStatus,deadlineStatus,priceAssumption,reasons,
      riskStatus:firstBreachDate!==null||limitStatus==='REFERENCE_LIMIT_EXCEEDED'?'RISK_DETECTED':
        outside>0?'HORIZON_INCOMPLETE':'NO_BUFFER_BREACH_IN_SCENARIO'};
  };
  const cash=assessed.quote.cashPriceCents;
  const alternatives=[
    evaluate('cash_now','CASH',flow.asOf,cash,[{date:flow.asOf,amountCents:cash}]),
    evaluate('credit_now','CREDIT',flow.asOf,assessed.quote.creditTotalCents,[
      {date:flow.asOf,amountCents:assessed.quote.downPaymentCents},...assessed.installments.map(q=>({date:q.dueDate,amountCents:q.amountCents}))],assessed.limitStatus)
  ];
  const seen=new Set(['cash_now','credit_now','delay_cash']);
  for(const a of p.cheaperAlternatives){
    check(a&&typeof a.id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(a.id)&&!seen.has(a.id)&&
      Number.isSafeInteger(a.cashPriceCents)&&a.cashPriceCents>0&&a.cashPriceCents<cash&&
      typeof a.meetsNeed==='boolean','invalid cheaper alternative');
    seen.add(a.id);
    if(a.meetsNeed)alternatives.push(evaluate(a.id,'CHEAPER_CASH',flow.asOf,a.cashPriceCents,[{date:flow.asOf,amountCents:a.cashPriceCents}]));
  }
  // Earliest later date whose entire suffix can absorb the cash price while
  // preserving the buffer. A prior baseline breach is never hidden.
  let suffix=Infinity,earliest=null;
  for(let i=lows.length-1;i>=0;i--){
    suffix=Math.min(suffix,lows[i]);
    if(suffix>=add(cash,buffer))earliest=flow.timeline[i].date;
  }
  if(earliest!==null)alternatives.push(evaluate('delay_cash','DELAY_CASH',earliest,cash,[{date:earliest,amountCents:cash}],null,'UNCHANGED_PRICE_ASSUMPTION'));
  const riskOrder={NO_BUFFER_BREACH_IN_SCENARIO:0,HORIZON_INCOMPLETE:1,RISK_DETECTED:2};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  alternatives.sort((a,b)=>riskOrder[a.riskStatus]-riskOrder[b.riskStatus]||
    Number(a.deadlineStatus==='AFTER_DEADLINE')-Number(b.deadlineStatus==='AFTER_DEADLINE')||
    a.totalCents-b.totalCents||cmp(a.purchaseDate,b.purchaseDate)||cmp(a.id,b.id));
  const eligible=alternatives.filter(a=>a.riskStatus==='NO_BUFFER_BREACH_IN_SCENARIO'&&a.deadlineStatus!=='AFTER_DEADLINE');
  return {asOf:flow.asOf,endInclusive:flow.endInclusive,purpose:p.purpose,urgency:p.urgency,neededBy:p.neededBy,
    minimumBufferCents:buffer,careerStressIncluded:stress!==null,baselineMinimumUnreservedCents:baselineMinimum,
    noPurchase:{minimumUnreservedCents:baselineMinimum,closingUnreservedCents:closes.at(-1),purchaseCostCents:0},
    alternatives:alternatives.map((a,i)=>({...a,rank:i+1})),firstScenarioCandidateId:eligible[0]?.id??null,
    delayedPurchaseDate:earliest,excludedUnsuitableCount:p.cheaperAlternatives.filter(a=>!a.meetsNeed).length,
    rankingPolicy:'RISK_THEN_DEADLINE_THEN_NOMINAL_COST_THEN_DATE',
    limitations:[...assessed.limitations,'DECLARED_PURPOSE_NOT_VERIFIED','NO_FUTURE_PRICE_GUARANTEE'],
    status:eligible.length?'CANDIDATE_FOR_REVIEW':'NO_CANDIDATE_MEETS_SCENARIO_CONSTRAINTS',
    affordability:'NOT_ESTABLISHED',executed:false};
}
