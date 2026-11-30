import {reconcileFinancialState} from './financial-state-v1.mjs';

// FIN-02.1: read-only reconciliation of obligations against actual cash entries.
// Settlement references allocate one complete cash entry to one obligation.
// No automatic posting, recurrence generation, cancellation or persistence.
export function reconcileCommitments(input){
  const check=(condition,message)=>{if(!condition)throw new RangeError(message)};
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const y=Number(s.slice(0,4));
    const d=new Date(s+'T00:00:00Z');
    return y>=1900&&y<=2100&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
  };
  const amount=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000000;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe total');return n};
  const cash=reconcileFinancialState(input);
  check(Array.isArray(input.commitments)&&input.commitments.length<=2000&&
    Array.isArray(input.settlements)&&input.settlements.length<=10000,'invalid commitment bounds');
  const registry=input.categories===undefined?null:new Map(input.categories.map(c=>[c.id,c]));
  const byId=new Map(),entries=new Map(input.entries.map(e=>[e.id,e]));
  for(const c of input.commitments){
    check(c&&id(c.id)&&!byId.has(c.id)&&['PAYABLE','RECEIVABLE'].includes(c.kind)&&
      id(c.categoryId)&&date(c.issuedDate)&&date(c.dueDate)&&c.issuedDate<=c.dueDate&&
      amount(c.amountCents),'invalid commitment');
    const expected=c.kind==='PAYABLE'?'EXPENSE':'INCOME';
    if(registry!==null)check(registry.get(c.categoryId)?.kind===expected,'invalid commitment category');
    byId.set(c.id,{id:c.id,kind:c.kind,categoryId:c.categoryId,issuedDate:c.issuedDate,
      dueDate:c.dueDate,amountCents:c.amountCents,allPaid:0,paidCents:0,settlementCount:0});
  }
  const used=new Set();
  for(const s of input.settlements){
    check(s&&id(s.commitmentId)&&id(s.entryId)&&!used.has(s.entryId),'duplicate or invalid settlement');
    const c=byId.get(s.commitmentId),e=entries.get(s.entryId);
    check(c&&e&&e.date>=c.issuedDate&&e.categoryId===c.categoryId&&
      e.kind===(c.kind==='PAYABLE'?'EXPENSE':'INCOME'),'settlement does not match commitment');
    used.add(s.entryId);
    c.allPaid=add(c.allPaid,e.amountCents);
    check(c.allPaid<=c.amountCents,'overpayment');
    if(e.date<=input.asOf){
      c.paidCents=add(c.paidCents,e.amountCents);
      c.settlementCount++;
    }
  }
  const commitments=[...byId.values()].filter(c=>c.issuedDate<=input.asOf).map(({allPaid,...c})=>{
    const remainingCents=c.amountCents-c.paidCents;
    const status=remainingCents===0?'SETTLED':c.dueDate<input.asOf?'OVERDUE':
      c.dueDate===input.asOf?'DUE_TODAY':c.paidCents>0?'PARTIAL':'OPEN';
    return {...c,remainingCents,status};
  }).sort((a,b)=>a.dueDate<b.dueDate?-1:a.dueDate>b.dueDate?1:a.id<b.id?-1:a.id>b.id?1:0);
  const total=(kind,predicate)=>commitments.filter(c=>c.kind===kind&&predicate(c))
    .reduce((n,c)=>add(n,c.remainingCents),0);
  return {asOf:input.asOf,cash,commitments,
    payableCents:total('PAYABLE',()=>true),receivableCents:total('RECEIVABLE',()=>true),
    overduePayableCents:total('PAYABLE',c=>c.status==='OVERDUE'),
    overdueReceivableCents:total('RECEIVABLE',c=>c.status==='OVERDUE'),
    futureIssuedCount:byId.size-commitments.length};
}
