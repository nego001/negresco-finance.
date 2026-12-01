import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {reconcileCards} from './financial-cards-v1.mjs';
import {reconcileCommitments} from './financial-commitments-v1.mjs';
import {assessCreditPurchase} from './financial-credit-assessment-v1.mjs';

// INT-03.1: deterministic advisory rules, no bank blocking or automatic payments.
// Thresholds are supplied by the caller, not universal safe-credit standards.
export function evaluateDebtFirewall(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe firewall total');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const policy=input?.debtPolicy;
  check(policy&&Number.isInteger(policy.utilizationWarningBasisPoints)&&policy.utilizationWarningBasisPoints>=1&&
    policy.utilizationWarningBasisPoints<=10000&&Number.isSafeInteger(policy.minimumUnreservedCents)&&
    policy.minimumUnreservedCents>=0&&policy.minimumUnreservedCents<=100000000000,'invalid debt policy');
  const flow=projectAdvancedCashFlow(input),cards=reconcileCards(input),commitments=reconcileCommitments(input);
  const alerts=[];
  const warn=(code,severity,subject,evidence,action)=>alerts.push({code,severity,subject,evidence,action});
  if(flow.minimumCents<0)warn('CASH_DEFICIT','HIGH','cash',{minimumCents:flow.minimumCents},'REVIEW_DUE_DATES_AND_CASH');
  if(flow.minimumUnreservedCents<policy.minimumUnreservedCents)
    warn('BUFFER_BREACH','HIGH','cash',{minimumUnreservedCents:flow.minimumUnreservedCents,
      requiredCents:policy.minimumUnreservedCents,shortfallCents:policy.minimumUnreservedCents-flow.minimumUnreservedCents},'REVIEW_NONESSENTIAL_SPENDING');
  if(cards.cash.reservationShortfallCents>0)
    warn('RESERVATION_UNCOVERED','HIGH','cash',{shortfallCents:cards.cash.reservationShortfallCents},'RECONCILE_RESERVATIONS');
  for(const c of commitments.commitments)if(c.kind==='PAYABLE'&&c.status==='OVERDUE')
    warn('OVERDUE_PAYABLE','HIGH',c.id,{dueDate:c.dueDate,remainingCents:c.remainingCents},'REVIEW_PAYMENT_OR_NEGOTIATION');
  const days=new Map(flow.timeline.map(d=>[d.date,d]));
  const fixed=(input.profile?.incomeSources??[]).filter(s=>s.kind==='FIXED');
  const contractEnd=fixed.length&&fixed.every(s=>s.endDate!==null)?
    fixed.map(s=>s.endDate).sort().at(-1):null;
  for(const c of cards.cards){
    const ratio=BigInt(c.outstandingCents)*10000n/BigInt(c.limitCents);
    const utilizationBasisPoints=ratio>BigInt(Number.MAX_SAFE_INTEGER)?null:Number(ratio);
    if(c.referenceAvailableCents<0)
      warn('REFERENCE_LIMIT_EXCEEDED','HIGH',c.id,{referenceAvailableCents:c.referenceAvailableCents},'REVIEW_CARD_COMMITMENTS');
    else if(ratio>=BigInt(policy.utilizationWarningBasisPoints))
      warn('REFERENCE_UTILIZATION_HIGH','WATCH',c.id,{utilizationBasisPoints,thresholdBasisPoints:policy.utilizationWarningBasisPoints},'REVIEW_NEW_CREDIT');
    for(const v of cards.statements.filter(v=>v.cardId===c.id&&v.outstandingCents>0)){
      if(v.status==='OVERDUE')warn('OVERDUE_INVOICE','HIGH',v.id,{dueDate:v.dueDate,outstandingCents:v.outstandingCents},'VERIFY_FULL_PAYMENT_OR_NEGOTIATE');
      const d=days.get(v.dueDate);
      if(d&&d.unreservedLowCents<0)
        warn('INVOICE_DAY_LIQUIDITY_RISK','HIGH',v.id,{dueDate:v.dueDate,dayUnreservedLowCents:d.unreservedLowCents,
          outstandingCents:v.outstandingCents},'REVIEW_FULL_INVOICE_FUNDING');
      if(contractEnd!==null&&v.dueDate>contractEnd)
        warn('INVOICE_AFTER_FIXED_INCOME_END','WATCH',v.id,{dueDate:v.dueDate,declaredFixedIncomeEnd:contractEnd,
          outstandingCents:v.outstandingCents},'REVIEW_POST_CONTRACT_BUDGET');
    }
  }
  let purchase=null;
  if(input.purchaseProposal!==undefined){
    const p=assessCreditPurchase(input);
    purchase={limitStatus:p.limitStatus,cashStatus:p.cash.status,creditStatus:p.credit.status,
      creditOutsideHorizonCents:p.credit.outsideHorizonCents};
    if(p.limitStatus==='REFERENCE_LIMIT_EXCEEDED')warn('NEW_PURCHASE_LIMIT_RISK','HIGH','proposal',
      {referenceLimitAfterPurchaseCents:p.referenceLimitAfterPurchaseCents},'REVIEW_OR_DEFER_PURCHASE');
    for(const method of ['cash','credit']){
      const x=p[method];
      if(x.status==='BUFFER_BREACH_SCENARIO')warn('NEW_PURCHASE_BUFFER_RISK','HIGH',method,
        {firstBreachDate:x.firstBufferBreachDate,shortfallCents:x.bufferShortfallCents},'REVIEW_OR_DEFER_PURCHASE');
    }
    if(p.credit.outsideHorizonCents>0)warn('NEW_PURCHASE_HORIZON_GAP','UNKNOWN','proposal',
      {outsideHorizonCents:p.credit.outsideHorizonCents},'EXTEND_PROJECTION');
    if(contractEnd!==null){
      const after=p.installments.filter(i=>i.dueDate>contractEnd);
      if(after.length)warn('NEW_INSTALLMENTS_AFTER_FIXED_INCOME_END','WATCH','proposal',
        {declaredFixedIncomeEnd:contractEnd,count:after.length,amountCents:after.reduce((n,i)=>add(n,i.amountCents),0)},'REVIEW_POST_CONTRACT_BUDGET');
    }
  }
  if(flow.unresolvedCount>0)warn('UNREVIEWED_FORECASTS','UNKNOWN','projection',{count:flow.unresolvedCount},'RECONCILE_FORECASTS');
  if(input.profile?.essentialsComplete!==true)warn('ESSENTIALS_INCOMPLETE','UNKNOWN','profile',{},'REVIEW_ESSENTIAL_EXPENSES');
  const outside=cards.statements.filter(v=>v.outstandingCents>0&&v.dueDate>flow.endInclusive);
  if(outside.length)warn('EXISTING_INVOICE_HORIZON_GAP','UNKNOWN','projection',
    {count:outside.length,amountCents:outside.reduce((n,v)=>add(n,v.outstandingCents),0)},'EXTEND_PROJECTION');
  const severityOrder={HIGH:0,WATCH:1,UNKNOWN:2};
  alerts.sort((a,b)=>severityOrder[a.severity]-severityOrder[b.severity]||cmp(a.code,b.code)||cmp(a.subject,b.subject));
  const counts={HIGH:0,WATCH:0,UNKNOWN:0};
  for(const a of alerts)counts[a.severity]++;
  return {asOf:flow.asOf,endInclusive:flow.endInclusive,alerts,counts,purchase,
    status:counts.HIGH?'RISK_DETECTED':counts.WATCH?'REVIEW_SUGGESTED':'NO_HIGH_RISK_DETECTED_IN_SCENARIO',
    completeness:'NOT_ESTABLISHED',bankVerified:false,automaticBlocking:false,executed:false};
}
