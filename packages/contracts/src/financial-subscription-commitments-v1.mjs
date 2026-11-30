import {reconcileCommitments} from './financial-commitments-v1.mjs';
import {projectSubscriptions} from './financial-subscriptions-v1.mjs';

// FIN-02.S bridge. Links are explicit, scoped to the current projection window
// and issued commitments. No guessing by description, no cash mutations.
export function reconcileSubscriptionCommitments(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe total');return n};
  const commitments=reconcileCommitments(input);
  const schedule=projectSubscriptions(input);
  check(Array.isArray(input.subscriptionLinks)&&input.subscriptionLinks.length<=2000,'invalid links');
  const occurrences=new Map(schedule.occurrences.map(o=>[o.id,o]));
  const issued=new Map(commitments.commitments.map(c=>[c.id,c]));
  const links=new Map(),used=new Set();
  for(const l of input.subscriptionLinks){
    check(l&&typeof l.occurrenceId==='string'&&typeof l.commitmentId==='string'&&
      !links.has(l.occurrenceId)&&!used.has(l.commitmentId),'duplicate or invalid subscription link');
    const o=occurrences.get(l.occurrenceId),c=issued.get(l.commitmentId);
    check(o&&c&&c.kind==='PAYABLE'&&o.dueDate===c.dueDate&&o.amountCents===c.amountCents,
      'subscription and commitment mismatch');
    links.set(o.id,c);used.add(c.id);
  }
  let linkedNominalCents=0,linkedOutstandingCents=0,unlinkedEstimatedCents=0;
  const renewals=schedule.occurrences.map(o=>{
    const c=links.get(o.id);
    if(c){
      linkedNominalCents=add(linkedNominalCents,o.amountCents);
      linkedOutstandingCents=add(linkedOutstandingCents,c.remainingCents);
      return {...o,commitmentId:c.id,status:c.status,remainingCents:c.remainingCents};
    }
    unlinkedEstimatedCents=add(unlinkedEstimatedCents,o.amountCents);
    return {...o,commitmentId:null,status:'ESTIMATED',remainingCents:null};
  });
  check(add(linkedNominalCents,unlinkedEstimatedCents)===schedule.totalEstimatedCents,'projection mismatch');
  return {asOf:input.asOf,endExclusive:schedule.endExclusive,
    cash:commitments.cash,commitments:commitments.commitments,
    payableCents:commitments.payableCents,receivableCents:commitments.receivableCents,
    renewals,scheduledNominalCents:schedule.totalEstimatedCents,
    linkedNominalCents,linkedOutstandingCents,unlinkedEstimatedCents,
    // Only a scenario: unlinked renewals may already be paid or represented elsewhere.
    // Explicitly linked outstanding amounts are already inside payableCents.
    payablePlusUnlinkedScenarioCents:add(commitments.payableCents,unlinkedEstimatedCents)};
}
