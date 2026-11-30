import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {comparePurchaseQuotes} from './financial-credit-quotes-v1.mjs';
import {reconcileCards} from './financial-cards-v1.mjs';

// INT-02.1: compare hypothetical immediate cash purchase and financed purchase.
// No mutation, bank authorization, credit score, or promise of affordability.
// Uses the existing card billing convention and excludes unconfirmed additional income.
export function assessCreditPurchase(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe purchase scenario');return n};
  const proposal=input?.purchaseProposal;
  check(proposal&&typeof proposal.cardId==='string'&&typeof proposal.categoryId==='string'&&
    Number.isSafeInteger(proposal.minimumBufferCents)&&proposal.minimumBufferCents>=0&&proposal.minimumBufferCents<=100000000000,'invalid purchase proposal');
  const quote=comparePurchaseQuotes(proposal);
  const base=projectAdvancedCashFlow(input);
  const cards=reconcileCards(input);
  const card=cards.cards.find(c=>c.id===proposal.cardId);
  check(card,'unknown proposed card');
  const ids=new Set(input.cardPurchases.map(p=>p.id));
  let hypotheticalId='scenario_purchase';
  for(let i=0;ids.has(hypotheticalId);i++)hypotheticalId='scenario_purchase_'+i;
  const hypothetical=reconcileCards({...input,cardPurchases:[...input.cardPurchases,{
    id:hypotheticalId,cardId:proposal.cardId,date:input.asOf,totalCents:quote.installmentTotalCents,
    installments:proposal.installments,categoryId:proposal.categoryId
  }]});
  const installments=hypothetical.statements.flatMap(v=>v.installments.filter(l=>l.purchaseId===hypotheticalId)
    .map(l=>({number:l.number,dueDate:v.dueDate,amountCents:l.amountCents}))).sort((a,b)=>a.number-b.number);
  check(installments.length===proposal.installments&&installments.reduce((n,p)=>add(n,p.amountCents),0)===quote.installmentTotalCents,'schedule mismatch');
  const openingReserved=input.reservations.reduce((n,v)=>add(n,v.amountCents),0);
  const openingFree=add(base.openingCents,-openingReserved);
  const buffer=proposal.minimumBufferCents;
  const evaluate=(immediateCents,schedule)=>{
    const dates=new Map();
    for(const p of schedule)dates.set(p.dueDate,add(dates.get(p.dueDate)??0,p.amountCents));
    let cumulative=immediateCents,minimum=add(openingFree,-immediateCents);
    let firstBreachDate=minimum<buffer?input.asOf:null;
    const timeline=base.timeline.map(d=>{
      cumulative=add(cumulative,dates.get(d.date)??0);
      const low=add(d.unreservedLowCents,-cumulative),closing=add(d.unreservedCents,-cumulative);
      minimum=Math.min(minimum,low,closing);
      if(firstBreachDate===null&&Math.min(low,closing)<buffer)firstBreachDate=d.date;
      return {date:d.date,unreservedClosingCents:closing,unreservedLowCents:low,cumulativePurchaseCents:cumulative};
    });
    const outside=schedule.filter(p=>p.dueDate>base.endInclusive);
    const closing=timeline.at(-1).unreservedClosingCents;
    return {immediateCents,minimumUnreservedCents:minimum,closingUnreservedCents:closing,
      firstBufferBreachDate:firstBreachDate,bufferShortfallCents:Math.max(0,buffer-minimum),
      outsideHorizonCents:outside.reduce((n,p)=>add(n,p.amountCents),0),timeline,
      status:firstBreachDate!==null?'BUFFER_BREACH_SCENARIO':outside.length?'HORIZON_INCOMPLETE':'NO_BUFFER_BREACH_IN_SCENARIO'};
  };
  const cash=evaluate(quote.cashPriceCents,[]);
  const credit=evaluate(quote.downPaymentCents,installments);
  const remainingLimitCents=add(card.referenceAvailableCents,-quote.installmentTotalCents);
  const limitations=['NO_BANK_VERIFICATION','FUTURE_RECEIPTS_NOT_GUARANTEED','FINANCIAL_COMPLETENESS_NOT_ESTABLISHED',
    'CONSOLIDATED_CASH_NOT_ACCOUNT_SPECIFIC','REFERENCE_CARD_BILLING_RULE'];
  if(base.unresolvedCount>0)limitations.push('UNREVIEWED_FORECASTS');
  if(input.profile?.essentialsComplete!==true)limitations.push('ESSENTIAL_EXPENSES_INCOMPLETE');
  if(credit.outsideHorizonCents>0)limitations.push('INSTALLMENTS_OUTSIDE_HORIZON');
  if(base.goalPlanStatus==='BUDGET_UNKNOWN')limitations.push('GOAL_BUDGET_UNKNOWN');
  return {asOf:input.asOf,endInclusive:base.endInclusive,quote,minimumBufferCents:buffer,
    referenceAvailableLimitCents:card.referenceAvailableCents,referenceLimitAfterPurchaseCents:remainingLimitCents,
    limitStatus:remainingLimitCents<0?'REFERENCE_LIMIT_EXCEEDED':'WITHIN_REFERENCE_LIMIT',
    existingOverdueCardCents:card.overdueCents,baselineMinimumUnreservedCents:base.minimumUnreservedCents,
    installments,cash,credit,limitations,affordability:'NOT_ESTABLISHED',executed:false};
}
