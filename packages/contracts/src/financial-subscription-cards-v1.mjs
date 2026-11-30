import {reconcileCards} from './financial-cards-v1.mjs';
import {reconcileSubscriptionCommitments} from './financial-subscription-commitments-v1.mjs';

// FIN-03.3: read-only bridge for subscription payment routes and explicit posted charges.
// Links are scoped to the current 12-month projection. No inferred matching or posting.
// A linked charge is already included in its card invoice; partial invoice payments
// are not attributed to individual purchases without an allocation contract.
export function reconcileSubscriptionCards(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe total');return n};
  const subscriptions=reconcileSubscriptionCommitments(input);
  const cards=reconcileCards(input);
  check(Array.isArray(input.subscriptionCardAssignments)&&input.subscriptionCardAssignments.length<=500&&
    Array.isArray(input.subscriptionCardLinks)&&input.subscriptionCardLinks.length<=2000,'invalid card subscription bounds');
  const subscriptionIds=new Set(input.subscriptions.map(s=>s.id));
  const cardIds=new Set(input.cards.map(c=>c.id));
  const assignments=new Map();
  for(const a of input.subscriptionCardAssignments){
    check(a&&subscriptionIds.has(a.subscriptionId)&&cardIds.has(a.cardId)&&
      !assignments.has(a.subscriptionId),'unknown or duplicate card assignment');
    assignments.set(a.subscriptionId,a.cardId);
  }
  const renewalsById=new Map(subscriptions.renewals.map(o=>[o.id,o]));
  const purchases=new Map(input.cardPurchases.map(p=>[p.id,p]));
  const invoiceByPurchase=new Map();
  for(const v of cards.statements)for(const line of v.installments)
    if(line.count===1)invoiceByPurchase.set(line.purchaseId,v);
  const linked=new Map(),used=new Set();
  for(const l of input.subscriptionCardLinks){
    check(l&&typeof l.occurrenceId==='string'&&typeof l.purchaseId==='string'&&
      !linked.has(l.occurrenceId)&&!used.has(l.purchaseId),'duplicate or invalid card subscription link');
    const o=renewalsById.get(l.occurrenceId),p=purchases.get(l.purchaseId);
    const invoice=invoiceByPurchase.get(l.purchaseId);
    check(o&&p&&invoice&&o.commitmentId===null&&assignments.get(o.subscriptionId)===p.cardId&&
      p.installments===1&&p.totalCents===o.amountCents&&p.date===o.dueDate,
      'card subscription mismatch');
    linked.set(o.id,{purchaseId:p.id,invoice});used.add(p.id);
  }
  let linkedCardNominalCents=0,unlinkedEstimatedCents=0,unlinkedCardEstimatedCents=0;
  const renewals=subscriptions.renewals.map(o=>{
    const cardId=assignments.get(o.subscriptionId)??null;
    const link=linked.get(o.id);
    // A card-funded renewal cannot simultaneously be a direct cash commitment.
    check(cardId===null||o.commitmentId===null,'conflicting subscription funding routes');
    if(link){
      linkedCardNominalCents=add(linkedCardNominalCents,o.amountCents);
      return {...o,cardId,purchaseId:link.purchaseId,invoiceId:link.invoice.id,
        invoiceDueDate:link.invoice.dueDate,invoiceStatus:link.invoice.status,status:'CHARGED_TO_CARD',
        remainingCents:null};
    }
    if(o.commitmentId===null){
      unlinkedEstimatedCents=add(unlinkedEstimatedCents,o.amountCents);
      if(cardId!==null)unlinkedCardEstimatedCents=add(unlinkedCardEstimatedCents,o.amountCents);
    }
    return {...o,cardId,purchaseId:null,invoiceId:null,invoiceDueDate:null,invoiceStatus:null};
  });
  check(add(add(subscriptions.linkedNominalCents,linkedCardNominalCents),unlinkedEstimatedCents)===
    subscriptions.scheduledNominalCents,'renewal reconciliation mismatch');
  return {asOf:input.asOf,endExclusive:subscriptions.endExclusive,cash:cards.cash,renewals,
    cards:cards.cards,statements:cards.statements,
    directPayableCents:subscriptions.payableCents,receivableCents:subscriptions.receivableCents,
    cardOutstandingCents:cards.outstandingCents,
    linkedDirectNominalCents:subscriptions.linkedNominalCents,linkedCardNominalCents,
    unlinkedEstimatedCents,unlinkedCardEstimatedCents,
    scheduledNominalCents:subscriptions.scheduledNominalCents,
    // Not a verified total debt: unlinked forecasts may overlap existing records.
    recordedObligationsCents:add(subscriptions.payableCents,cards.outstandingCents)};
}
