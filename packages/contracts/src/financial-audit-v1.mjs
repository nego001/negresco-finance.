import {reconcileSubscriptionCards} from './financial-subscription-cards-v1.mjs';
import {reconcileCommitments} from './financial-commitments-v1.mjs';

// INT-10.1: read-only audit of structurally valid records. Similarity is not
// duplication proof, recurring amounts are not proof of a subscription or fraud.
// External observations are caller-supplied snapshots, not bank verification.
export function auditFinancialRecords(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe audit total');return n};
  const p=input?.auditPolicy;
  check(p&&Number.isInteger(p.minimumRecurringMonths)&&p.minimumRecurringMonths>=3&&p.minimumRecurringMonths<=12&&
    Array.isArray(p.observedBalances)&&p.observedBalances.length<=100&&
    Array.isArray(p.observedInvoices)&&p.observedInvoices.length<=12000&&
    Array.isArray(p.reviewDecisions)&&p.reviewDecisions.length<=20000,'invalid audit policy');
  const report=reconcileSubscriptionCards(input);
  const commitments=reconcileCommitments(input);
  const findings=[];
  const emit=(code,subject,evidence)=>findings.push({code,subject,evidence,status:'REVIEW_REQUIRED'});
  const groups=(rows,key)=>{
    const m=new Map();
    for(const row of rows){const k=JSON.stringify(key(row));if(!m.has(k))m.set(k,[]);m.get(k).push(row);}
    return m;
  };
  const posted=input.entries.filter(e=>e.date<=input.asOf);
  const paymentIds=new Set(input.cardPayments.map(p=>p.entryId));
  const settlementIds=new Set(input.settlements.map(s=>s.entryId));
  const linkedPurchases=new Set(input.subscriptionCardLinks.map(l=>l.purchaseId));
  for(const rows of groups(posted,e=>[e.date,e.kind,e.accountId,e.toAccountId??null,e.categoryId??null,e.amountCents]).values()){
    if(rows.length<2)continue;
    const ids=rows.map(e=>e.id).sort();
    emit('SIMILAR_LEDGER_ENTRIES',ids[0],{entryIds:ids,date:rows[0].date,amountCents:rows[0].amountCents,
      linkedEntryIds:ids.filter(id=>paymentIds.has(id)||settlementIds.has(id))});
  }
  for(const rows of groups(input.cardPurchases,e=>[e.date,e.cardId,e.categoryId,e.totalCents,e.installments]).values()){
    if(rows.length<2)continue;
    const ids=rows.map(e=>e.id).sort();
    emit('SIMILAR_CARD_PURCHASES',ids[0],{purchaseIds:ids,date:rows[0].date,amountCents:rows[0].totalCents,
      installments:rows[0].installments,linkedPurchaseIds:ids.filter(id=>linkedPurchases.has(id))});
  }
  // Exclude explicit settlement/payment links and linked card renewals from
  // the recurrence heuristic. At most one evidence row per calendar month.
  const recurrence=(rows,kind,key)=>{
    for(const list of groups(rows,key).values()){
      const months=new Map();
      for(const row of list){
        const m=row.date.slice(0,7);
        if(!months.has(m))months.set(m,[]);
        months.get(m).push(row);
      }
      const ordered=[...months].sort((a,b)=>cmp(a[0],b[0]));
      let streak=[],best=[];
      for(const [month,items] of ordered){
        const [y,m]=month.split('-').map(Number),index=y*12+m;
        // Multiple same-month rows are ambiguous, not one recurring payment.
        if(items.length!==1){streak=[];continue;}
        const row=items[0];
        if(streak.length&&index!==streak.at(-1).index+1)streak=[];
        streak.push({index,row});
        if(streak.length>best.length)best=[...streak];
      }
      if(best.length<p.minimumRecurringMonths)continue;
      const evidence=best.map(v=>v.row);
      const ids=evidence.map(e=>e.id);
      emit('REPEATED_UNLINKED_AMOUNT',kind+':'+ids[0],{kind,recordIds:ids,categoryId:evidence[0].categoryId,
        amountCents:evidence[0].amountCents??evidence[0].totalCents,consecutiveMonths:ids.length,
        from:evidence[0].date,to:evidence.at(-1).date,subscriptionEstablished:false});
    }
  };
  recurrence(posted.filter(e=>e.kind==='EXPENSE'&&!paymentIds.has(e.id)&&!settlementIds.has(e.id)),
    'CASH',e=>[e.accountId,e.categoryId,e.amountCents]);
  recurrence(input.cardPurchases.filter(e=>e.installments===1&&!linkedPurchases.has(e.id)),
    'CREDIT',e=>[e.cardId,e.categoryId,e.totalCents]);
  const accounts=new Map(report.cash.accounts.map(a=>[a.id,a]));
  const statements=new Map(report.statements.map(v=>[v.id,v]));
  const comparedAccounts=new Set(),comparedInvoices=new Set();
  for(const o of p.observedBalances){
    const a=accounts.get(o?.accountId);
    check(a&&!comparedAccounts.has(o.accountId)&&o.asOf===input.asOf&&Number.isSafeInteger(o.balanceCents)&&
      Math.abs(o.balanceCents)<=1000000000000000,'invalid balance observation');
    comparedAccounts.add(o.accountId);
    if(a.balanceCents!==o.balanceCents)emit('BALANCE_SNAPSHOT_MISMATCH',a.id,
      {asOf:input.asOf,recordedCents:a.balanceCents,observedCents:o.balanceCents,differenceCents:add(o.balanceCents,-a.balanceCents)});
  }
  for(const o of p.observedInvoices){
    const v=statements.get(o?.invoiceId);
    check(v&&!comparedInvoices.has(o.invoiceId)&&o.asOf===input.asOf&&Number.isSafeInteger(o.outstandingCents)&&
      o.outstandingCents>=0&&o.outstandingCents<=1000000000000000,'invalid invoice observation');
    comparedInvoices.add(o.invoiceId);
    if(v.outstandingCents!==o.outstandingCents)emit('INVOICE_SNAPSHOT_MISMATCH',v.id,
      {asOf:input.asOf,recordedCents:v.outstandingCents,observedCents:o.outstandingCents,differenceCents:add(o.outstandingCents,-v.outstandingCents)});
  }
  for(const a of report.cash.accounts)if(a.reservationShortfallCents>0)
    emit('RESERVATION_COVERAGE_GAP',a.id,{shortfallCents:a.reservationShortfallCents});
  // Payment-category entries without an invoice link may be legitimate other
  // expenses. Never allocate them to invoices by amount or category alone.
  const paymentCategories=new Set(input.cards.map(c=>c.paymentCategoryId));
  for(const e of posted)if(e.kind==='EXPENSE'&&paymentCategories.has(e.categoryId)&&!paymentIds.has(e.id))
    emit('UNLINKED_PAYMENT_CATEGORY_ENTRY',e.id,{date:e.date,amountCents:e.amountCents,linkedToCommitment:settlementIds.has(e.id)});
  findings.sort((a,b)=>cmp(a.code,b.code)||cmp(a.subject,b.subject));
  const byKey=new Map(findings.map(f=>[JSON.stringify([f.code,f.subject]),f]));
  const reviewed=new Set();
  for(const d of p.reviewDecisions){
    const key=JSON.stringify([d?.code,d?.subject]),f=byKey.get(key);
    check(f&&!reviewed.has(key)&&['ACKNOWLEDGED','LEGITIMATE_DECLARED','NEEDS_FOLLOWUP'].includes(d.decision)&&
      d.evidenceJson===JSON.stringify(f.evidence),'review requires exact current evidence');
    reviewed.add(key);f.status=d.decision;
  }
  return {asOf:input.asOf,findings,reviewRequiredCount:findings.filter(f=>f.status==='REVIEW_REQUIRED').length,
    comparedAccountCount:comparedAccounts.size,comparedInvoiceCount:comparedInvoices.size,
    futureLedgerCount:report.cash.futureCount,futureIssuedCommitmentCount:commitments.futureIssuedCount,
    status:'READ_ONLY_REVIEW',structuralValidation:'PASSED',bankVerified:false,
    fraudEstablished:false,correctionsApplied:false,reviewPersisted:false,executed:false};
}
