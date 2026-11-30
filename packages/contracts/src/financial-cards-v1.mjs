import {reconcileFinancialState} from './financial-state-v1.mjs';

// FIN-03.1 reference: closed-day-inclusive billing, due in following calendar month.
// Purchases are commitments, not cash entries. Only explicit invoice payment links reduce debt.
// No interest inference, automatic posting, credit authorization, or production wiring.
export function reconcileCards(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number(s.slice(0,4))<1900||Number(s.slice(0,4))>2100)return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const amount=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000000;
  const day=n=>Number.isInteger(n)&&n>=1&&n<=31;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe total');return n};
  const monthDate=(month,offset,d)=>{
    const [y,m]=month.split('-').map(Number);
    const first=new Date(Date.UTC(y,m-1+offset,1));
    const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    first.setUTCDate(Math.min(d,last));
    const result=first.toISOString().slice(0,10);
    check(date(result),'billing horizon outside supported calendar');
    return result;
  };
  const cash=reconcileFinancialState(input);
  check(Array.isArray(input.cards)&&input.cards.length<=100&&
    Array.isArray(input.cardPurchases)&&input.cardPurchases.length<=2000&&
    Array.isArray(input.cardPayments)&&input.cardPayments.length<=10000,'invalid card bounds');
  const registry=input.categories===undefined?null:new Map(input.categories.map(c=>[c.id,c]));
  const cards=new Map(),invoices=new Map(),seen=new Set();
  for(const c of input.cards){
    check(c&&id(c.id)&&!cards.has(c.id)&&amount(c.limitCents)&&day(c.closingDay)&&day(c.dueDay)&&id(c.paymentCategoryId),'invalid card');
    if(registry)check(registry.get(c.paymentCategoryId)?.kind==='EXPENSE','invalid payment category');
    cards.set(c.id,{id:c.id,limitCents:c.limitCents,closingDay:c.closingDay,dueDay:c.dueDay,paymentCategoryId:c.paymentCategoryId});
  }
  for(const p of input.cardPurchases){
    check(p&&id(p.id)&&!seen.has(p.id)&&cards.has(p.cardId)&&date(p.date)&&p.date>=input.openingDate&&p.date<=input.asOf&&
      amount(p.totalCents)&&Number.isInteger(p.installments)&&p.installments>=1&&p.installments<=120&&p.totalCents>=p.installments&&id(p.categoryId),'invalid posted purchase');
    seen.add(p.id);
    if(registry)check(registry.get(p.categoryId)?.kind==='EXPENSE','invalid purchase category');
    const c=cards.get(p.cardId),month=p.date.slice(0,7);
    const offset=p.date>monthDate(month,0,c.closingDay)?1:0;
    const quotient=Math.floor(p.totalCents/p.installments),remainder=p.totalCents%p.installments;
    for(let i=0;i<p.installments;i++){
      const closingDate=monthDate(month,offset+i,c.closingDay);
      const dueDate=monthDate(month,offset+i+1,c.dueDay);
      const invoiceId=c.id+':'+closingDate.slice(0,7);
      if(!invoices.has(invoiceId))invoices.set(invoiceId,{id:invoiceId,cardId:c.id,closingDate,dueDate,totalCents:0,paidCents:0,installments:[]});
      const v=invoices.get(invoiceId),cents=quotient+(i<remainder?1:0);
      v.totalCents=add(v.totalCents,cents);
      v.installments.push({purchaseId:p.id,number:i+1,count:p.installments,categoryId:p.categoryId,amountCents:cents});
    }
  }
  const entries=new Map(input.entries.map(e=>[e.id,e]));
  const used=new Set((input.settlements??[]).map(s=>s.entryId));
  for(const p of input.cardPayments){
    check(p&&typeof p.invoiceId==='string'&&id(p.entryId)&&!used.has(p.entryId),'duplicate or invalid payment link');
    const v=invoices.get(p.invoiceId),e=entries.get(p.entryId);
    check(v&&e&&e.kind==='EXPENSE'&&e.categoryId===cards.get(v.cardId).paymentCategoryId&&e.date>=v.closingDate&&e.date<=input.asOf,'invalid posted invoice payment');
    used.add(p.entryId);
    v.paidCents=add(v.paidCents,e.amountCents);
    check(v.paidCents<=v.totalCents,'invoice overpayment');
  }
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const statements=[...invoices.values()].map(v=>{
    const outstandingCents=v.totalCents-v.paidCents;
    const status=outstandingCents===0?'SETTLED':input.asOf<v.closingDate?'OPEN':
      input.asOf>v.dueDate?'OVERDUE':input.asOf===v.dueDate?'DUE_TODAY':'CLOSED';
    return {...v,outstandingCents,status,installments:v.installments.sort((a,b)=>cmp(a.purchaseId,b.purchaseId)||a.number-b.number)};
  }).sort((a,b)=>cmp(a.dueDate,b.dueDate)||cmp(a.id,b.id));
  const cardSummaries=[...cards.values()].sort((a,b)=>cmp(a.id,b.id)).map(c=>{
    const own=statements.filter(v=>v.cardId===c.id);
    const outstandingCents=own.reduce((n,v)=>add(n,v.outstandingCents),0);
    return {id:c.id,limitCents:c.limitCents,outstandingCents,referenceAvailableCents:c.limitCents-outstandingCents,
      overdueCents:own.filter(v=>v.status==='OVERDUE').reduce((n,v)=>add(n,v.outstandingCents),0)};
  });
  return {asOf:input.asOf,cash,statements,cards:cardSummaries,
    outstandingCents:cardSummaries.reduce((n,c)=>add(n,c.outstandingCents),0)};
}
