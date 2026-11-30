// FIN-01 reference contract. Offline synthetic fixtures only; no persistence or production wiring.
// Opening balances precede all supplied entries. Reservations are the snapshot as of asOf.
// Internal transfers never create income or expense. Unreserved cash is not affordability.
export function reconcileFinancialState(input) {
  const fail=(message)=>{throw new RangeError(message)};
  const check=(condition,message)=>{if(!condition)fail(message)};
  const id=(s)=>typeof s==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=(s)=>{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const y=Number(s.slice(0,4));if(y<1900||y>2100)return false;
    const d=new Date(s+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;};
  const cents=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=100000000000;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),"unsafe total");return n;};
  check(input&&date(input.asOf)&&date(input.openingDate)&&input.openingDate<=input.asOf,"invalid dates");
  check(Array.isArray(input.accounts)&&input.accounts.length>0&&input.accounts.length<=100&&Array.isArray(input.entries)&&input.entries.length<=10000&&Array.isArray(input.reservations)&&input.reservations.length<=1000,"invalid collection bounds");
  const accounts=new Map();
  let opening=0, income=0, expense=0, futureCount=0;
  for(const a of input.accounts){
    check(a&&id(a.id)&&!accounts.has(a.id)&&cents(a.openingCents,-100000000000),"invalid account");
    accounts.set(a.id,{id:a.id,balanceCents:a.openingCents,reservedCents:0});
    opening=add(opening,a.openingCents);
  }
  // Optional registry for legacy reference fixtures; callers enabling it must resolve every category.
  const registry=input.categories;
  const categories=new Map();
  const names=new Set();
  const totals=new Map();
  if(registry!==undefined){
    check(Array.isArray(registry)&&registry.length<=200,"invalid category registry");
    for(const c of registry){
      check(c&&id(c.id)&&!categories.has(c.id)&&["INCOME","EXPENSE"].includes(c.kind)&&
        typeof c.name==="string"&&c.name.length>=1&&c.name.length<=80&&c.name===c.name.trim()&&
        !/[\p{Cc}\p{Cf}]/u.test(c.name)&&typeof c.archived==="boolean","invalid category");
      const key=c.kind+":"+c.name.normalize("NFKC").toLowerCase();
      check(!names.has(key),"duplicate category name");
      names.add(key);
      categories.set(c.id,{id:c.id,name:c.name,kind:c.kind,archived:c.archived});
      totals.set(c.id,{amountCents:0,count:0});
    }
  }
  const seen=new Set();
  for(const e of input.entries){
    check(e&&id(e.id)&&!seen.has(e.id)&&date(e.date)&&e.date>=input.openingDate&&cents(e.amountCents,1),"invalid entry");
    seen.add(e.id);
    check(["INCOME","EXPENSE","TRANSFER"].includes(e.kind)&&accounts.has(e.accountId),"invalid entry kind/account");
    if(e.kind==="TRANSFER")check(accounts.has(e.toAccountId)&&e.toAccountId!==e.accountId&&e.categoryId===undefined,"invalid transfer");
    else check(id(e.categoryId)&&e.toAccountId===undefined,"invalid category");
    if(e.kind!=="TRANSFER"&&registry!==undefined){
      const c=categories.get(e.categoryId);
      check(c&&c.kind===e.kind,"unknown or incompatible category");
    }
    if(e.date>input.asOf){futureCount++;continue;}
    if(e.kind!=="TRANSFER"&&registry!==undefined){
      const t=totals.get(e.categoryId);
      t.amountCents=add(t.amountCents,e.amountCents);
      t.count++;
    }
    const a=accounts.get(e.accountId);
    if(e.kind==="INCOME"){a.balanceCents=add(a.balanceCents,e.amountCents);income=add(income,e.amountCents);}
    if(e.kind==="EXPENSE"){a.balanceCents=add(a.balanceCents,-e.amountCents);expense=add(expense,e.amountCents);}
    if(e.kind==="TRANSFER"){a.balanceCents=add(a.balanceCents,-e.amountCents);const b=accounts.get(e.toAccountId);b.balanceCents=add(b.balanceCents,e.amountCents);}
  }
  const reservedIds=new Set();
  let reserved=0;
  for(const v of input.reservations){
    check(v&&id(v.id)&&!reservedIds.has(v.id)&&accounts.has(v.accountId)&&cents(v.amountCents,1),"invalid reservation");
    reservedIds.add(v.id);
    const a=accounts.get(v.accountId);a.reservedCents=add(a.reservedCents,v.amountCents);reserved=add(reserved,v.amountCents);
  }
  const resultAccounts=[...accounts.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(a=>({...a,unreservedCents:add(a.balanceCents,-a.reservedCents),reservationShortfallCents:Math.max(0,a.reservedCents-Math.max(0,a.balanceCents))}));
  const balance=resultAccounts.reduce((n,a)=>add(n,a.balanceCents),0);
  check(balance===add(add(opening,income),-expense),"reconciliation failed");
  const categoryTotals=[...categories.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
    .map(c=>({...c,...totals.get(c.id)}));
  if(registry!==undefined){
    check(categoryTotals.filter(c=>c.kind==="INCOME").reduce((n,c)=>add(n,c.amountCents),0)===income,"income categories mismatch");
    check(categoryTotals.filter(c=>c.kind==="EXPENSE").reduce((n,c)=>add(n,c.amountCents),0)===expense,"expense categories mismatch");
  }
  return {asOf:input.asOf,openingCents:opening,incomeCents:income,expenseCents:expense,balanceCents:balance,reservedCents:reserved,unreservedCents:add(balance,-reserved),reservationShortfallCents:resultAccounts.reduce((n,a)=>add(n,a.reservationShortfallCents),0),futureCount,accounts:resultAccounts,...(registry===undefined?{}:{categoryTotals})};
}
