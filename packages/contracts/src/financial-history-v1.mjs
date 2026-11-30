import {reconcileCards} from './financial-cards-v1.mjs';

// FIN-05.1: period cash flow and credit purchase activity are independent bases.
// Never add card contracted purchase amounts to cash expenses. Account balance
// scope ignores category filters; category filters affect activity rows only.
export function buildFinancialHistory(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe history total');return n};
  const report=reconcileCards(input);
  const from=input.historyFrom,to=input.historyTo;
  check(date(from)&&date(to)&&input.openingDate<=from&&from<=to&&to<=input.asOf,'invalid history range');
  const filters=input.historyFilters??{};
  check(filters&&typeof filters==='object'&&!Array.isArray(filters)&&
    Object.keys(filters).every(k=>['accountIds','cardIds','categoryIds'].includes(k)),'invalid history filters');
  const select=(values,known)=>{
    if(values===undefined)return known;
    check(Array.isArray(values)&&values.length<=known.size&&new Set(values).size===values.length&&values.every(v=>known.has(v)),'invalid filter identity');
    return new Set(values);
  };
  const accounts=select(filters.accountIds,new Set(input.accounts.map(a=>a.id)));
  const cards=select(filters.cardIds,new Set(input.cards.map(c=>c.id)));
  const knownCategories=new Set(input.categories===undefined?
    [...input.entries,...input.cardPurchases].map(e=>e.categoryId).filter(x=>x!==undefined):
    input.categories.map(c=>c.id));
  const categories=select(filters.categoryIds,knownCategories);
  const paymentIds=new Set(input.cardPayments.map(p=>p.entryId));
  const cashRows=[],creditRows=[],transfers=[];
  let openingCents=input.accounts.filter(a=>accounts.has(a.id)).reduce((n,a)=>add(n,a.openingCents),0);
  let balanceDeltaCents=0,closingCents=0;
  const months=new Map();
  const totals=()=>({incomeCents:0,cashExpenseCents:0,invoicePaymentCents:0,creditPurchaseCents:0,
    transferInCents:0,transferOutCents:0,internalTransferCents:0});
  const overall=totals();
  const start=new Date(from.slice(0,7)+'-01T00:00:00Z');
  for(let i=0;i<120;i++){
    const m=start.toISOString().slice(0,7);
    if(m>to.slice(0,7))break;
    const last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).toISOString().slice(0,10);
    months.set(m,{month:m,partial:from>m+'-01'&&from.slice(0,7)===m||to<last&&to.slice(0,7)===m,...totals()});
    start.setUTCMonth(start.getUTCMonth()+1);
  }
  check(months.has(to.slice(0,7)),'history limited to 120 calendar months');
  function record(key,day,n){
    overall[key]=add(overall[key],n);
    const bucket=months.get(day.slice(0,7));bucket[key]=add(bucket[key],n);
  }
  for(const e of input.entries){
    if(e.date>to)continue;
    const source=accounts.has(e.accountId),destination=e.kind==='TRANSFER'&&accounts.has(e.toAccountId);
    const delta=e.kind==='TRANSFER'?(destination?e.amountCents:0)-(source?e.amountCents:0):
      source?(e.kind==='INCOME'?e.amountCents:-e.amountCents):0;
    if(e.date<from){openingCents=add(openingCents,delta);continue;}
    balanceDeltaCents=add(balanceDeltaCents,delta);
    if(e.kind==='TRANSFER'){
      if(!source&&!destination)continue;
      const key=source&&destination?'internalTransferCents':source?'transferOutCents':'transferInCents';
      record(key,e.date,e.amountCents);
      transfers.push({id:e.id,date:e.date,kind:key,amountCents:e.amountCents});
    }else if(source&&categories.has(e.categoryId)){
      const key=e.kind==='INCOME'?'incomeCents':paymentIds.has(e.id)?'invoicePaymentCents':'cashExpenseCents';
      record(key,e.date,e.amountCents);
      cashRows.push({id:e.id,date:e.date,accountId:e.accountId,categoryId:e.categoryId,kind:key,amountCents:e.amountCents});
    }
  }
  for(const p of input.cardPurchases){
    if(p.date<from||p.date>to||!cards.has(p.cardId)||!categories.has(p.categoryId))continue;
    record('creditPurchaseCents',p.date,p.totalCents);
    creditRows.push({id:p.id,date:p.date,cardId:p.cardId,categoryId:p.categoryId,amountCents:p.totalCents});
  }
  closingCents=add(openingCents,balanceDeltaCents);
  if(to===input.asOf){
    check(closingCents===report.cash.accounts.filter(a=>accounts.has(a.id)).reduce((n,a)=>add(n,a.balanceCents),0),'balance mismatch');
  }
  const sort=rows=>rows.sort((a,b)=>cmp(a.date,b.date)||cmp(a.id,b.id));
  const byCategory=(rows)=>{const result=new Map();
    for(const row of rows){const kind=row.kind??'creditPurchaseCents',key=kind+':'+row.categoryId;
      if(!result.has(key))result.set(key,{categoryId:row.categoryId,kind,amountCents:0,count:0});
      const item=result.get(key);item.amountCents=add(item.amountCents,row.amountCents);item.count++;}
    return [...result.values()].sort((a,b)=>cmp(a.kind,b.kind)||cmp(a.categoryId,b.categoryId));};
  return {from,to,asOf:input.asOf,accountIds:[...accounts].sort(),cardIds:[...cards].sort(),
    categoryIds:[...categories].sort(),balanceScope:'ACCOUNTS_ONLY',openingCents,closingCents,balanceDeltaCents,
    activity:overall,months:[...months.values()],cashRows:sort(cashRows),creditRows:sort(creditRows),
    transfers:sort(transfers),categoryTotals:byCategory([...cashRows,...creditRows]),
    cashAndCreditAreSeparate:true};
}
