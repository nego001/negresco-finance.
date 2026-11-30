// FIN-03.2 reference quote: values supplied by the user/merchant, not inferred bank terms.
// Cash and credit are alternatives, never simultaneous ledger entries.
export function comparePurchaseQuotes(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const cents=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=100000000000;
  check(input&&cents(input.cashPriceCents,1)&&cents(input.creditPrincipalCents,1)&&
    cents(input.creditTotalCents,1)&&input.creditTotalCents>=input.creditPrincipalCents&&
    cents(input.downPaymentCents)&&input.downPaymentCents<input.creditPrincipalCents&&
    Number.isInteger(input.installments)&&input.installments>=1&&input.installments<=120,'invalid quote');
  const financedPrincipalCents=input.creditPrincipalCents-input.downPaymentCents;
  const installmentTotalCents=input.creditTotalCents-input.downPaymentCents;
  check(installmentTotalCents>=input.installments,'installments below one cent');
  const q=Math.floor(installmentTotalCents/input.installments),r=installmentTotalCents%input.installments;
  const installments=Array.from({length:input.installments},(_,i)=>({number:i+1,amountCents:q+(i<r?1:0)}));
  const financingCostCents=input.creditTotalCents-input.creditPrincipalCents;
  const differenceFromCashCents=input.creditTotalCents-input.cashPriceCents;
  check(installments.reduce((n,p)=>n+p.amountCents,0)+input.downPaymentCents===input.creditTotalCents,'quote mismatch');
  return {cashPriceCents:input.cashPriceCents,creditPrincipalCents:input.creditPrincipalCents,
    creditTotalCents:input.creditTotalCents,downPaymentCents:input.downPaymentCents,
    financedPrincipalCents,installmentTotalCents,financingCostCents,differenceFromCashCents,
    cashPriceDifferenceCents:input.creditPrincipalCents-input.cashPriceCents,
    cheaperByNominalCost:differenceFromCashCents>0?'CASH':differenceFromCashCents<0?'CREDIT':'EQUAL',
    installments,affordability:'NOT_ASSESSED',effectiveInterestRate:null};
}

// A hypothetical full early payoff of selected future invoices. A provider quote
// is mandatory; no discount is invented. It does not change the ledger.
export function compareEarlyPayoff(cardReport,input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const cents=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000000;
  check(cardReport&&Array.isArray(cardReport.statements)&&input&&
    typeof input.cardId==='string'&&Array.isArray(input.invoiceIds)&&input.invoiceIds.length>=1&&
    input.invoiceIds.length<=120&&cents(input.quotedPayoffCents),'invalid payoff quote');
  const selected=new Set(input.invoiceIds);
  check(selected.size===input.invoiceIds.length,'duplicate invoice');
  const matches=cardReport.statements.filter(v=>selected.has(v.id));
  check(matches.length===selected.size,'unknown invoice');
  let nominalCents=0;
  for(const v of matches){
    check(v.cardId===input.cardId&&v.closingDate>cardReport.asOf&&v.status==='OPEN'&&
      v.paidCents===0&&cents(v.outstandingCents)&&v.outstandingCents===v.totalCents,'invoice not eligible for hypothetical payoff');
    nominalCents+=v.outstandingCents;
    check(Number.isSafeInteger(nominalCents),'unsafe payoff total');
  }
  const savingsCents=nominalCents-input.quotedPayoffCents;
  return {cardId:input.cardId,asOf:cardReport.asOf,invoiceIds:[...selected].sort(),nominalCents,
    quotedPayoffCents:input.quotedPayoffCents,savingsCents,
    cheaperByNominalCost:savingsCents>0?'EARLY_PAYOFF':savingsCents<0?'KEEP_SCHEDULE':'EQUAL',
    affordability:'NOT_ASSESSED',executed:false};
}
