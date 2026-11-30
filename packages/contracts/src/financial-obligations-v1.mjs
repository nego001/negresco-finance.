import {reconcileFinancialState} from './financial-state-v1.mjs';

// FIN-02 read-only reference: obligations are not ledger movements.
// Settlements reference existing posted entries exactly once, never generate entries.
export function reconcileObligations(state,obligations,settlements){
  const cash=reconcileFinancialState(state);
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number(s.slice(0,4))<1900||Number(s.slice(0,4))>2100)return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;};
  const cents=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000000;
  const sum=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe obligation total');return n;};
  check(Array.isArray(obligations)&&obligations.length<=1000&&Array.isArray(settlements)&&settlements.length<=10000,'invalid obligation bounds');
  const registry=new Map();
  const entries=new Map(state.entries.map(e=>[e.id,e]));
  for(const o of obligations){
    check(o&&id(o.id)&&!registry.has(o.id)&&['PAYABLE','RECEIVABLE'].includes(o.kind)&&date(o.dueDate)&&cents(o.amountCents)&&id(o.categoryId),'invalid obligation');
    if(state.categories!==undefined){
      const c=state.categories.find(c=>c.id===o.categoryId);
      check(c&&c.kind===(o.kind==='PAYABLE'?'EXPENSE':'INCOME'),'invalid obligation category');
    }
    registry.set(o.id,{id:o.id,kind:o.kind,dueDate:o.dueDate,amountCents:o.amountCents,categoryId:o.categoryId,paidCents:0,settlementCount:0});
  }
  const used=new Set();
  for(const s of settlements){
    check(s&&id(s.obligationId)&&id(s.entryId)&&!used.has(s.entryId),'invalid or duplicate settlement');
    const o=registry.get(s.obligationId),e=entries.get(s.entryId);
    check(o&&e&&e.date<=state.asOf&&e.categoryId===o.categoryId&&e.kind===(o.kind==='PAYABLE'?'EXPENSE':'INCOME'),'invalid settlement entry');
    used.add(s.entryId);
    o.paidCents=sum(o.paidCents,e.amountCents);
    check(o.paidCents<=o.amountCents,'overpayment requires separate explicit adjustment');
    o.settlementCount++;
  }
  const result=[...registry.values()].map(o=>{
    const remainingCents=o.amountCents-o.paidCents;
    const overdue=remainingCents>0&&o.dueDate<state.asOf;
    const status=remainingCents===0?'SETTLED':overdue?(o.paidCents?'PARTIAL_OVERDUE':'OVERDUE'):
      o.paidCents?'PARTIAL':o.dueDate===state.asOf?'DUE_TODAY':'OPEN';
    return {...o,remainingCents,overdue,status};
  }).sort((a,b)=>a.dueDate<b.dueDate?-1:a.dueDate>b.dueDate?1:a.id<b.id?-1:a.id>b.id?1:0);
  const totals=kind=>result.filter(o=>o.kind===kind).reduce((a,o)=>({openCents:sum(a.openCents,o.remainingCents),
    overdueCents:sum(a.overdueCents,o.overdue?o.remainingCents:0),settledCents:sum(a.settledCents,o.paidCents)}),{openCents:0,overdueCents:0,settledCents:0});
  return {asOf:state.asOf,cash,obligations:result,payable:totals('PAYABLE'),receivable:totals('RECEIVABLE')};
}
