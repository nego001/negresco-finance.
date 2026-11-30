// FIN-02.S: hypothetical subscription renewals, never cash entries or card charges.
// firstChargeDate is the explicitly supplied first paid date after any free trial.
// Forecast window [asOf, endExclusive); cancellation and pause dates are effective inclusively.
export function projectSubscriptions(input){
  const check=(ok,message)=>{if(!ok)throw new RangeError(message)};
  const id=s=>typeof s==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T00:00:00Z");return Number(s.slice(0,4))>=1900&&Number(s.slice(0,4))<=2100&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const amount=n=>Number.isSafeInteger(n)&&n>=1&&n<=100000000000;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),"unsafe total");return n};
  function atMonth(anchor,offset){
    const [y,m,d]=anchor.split("-").map(Number);
    const first=new Date(Date.UTC(y,m-1+offset,1));
    const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    first.setUTCDate(Math.min(d,last));
    return first.toISOString().slice(0,10);
  }
  check(input&&date(input.asOf)&&Array.isArray(input.subscriptions)&&input.subscriptions.length<=500,"invalid subscription input");
  const end=atMonth(input.asOf,12);
  check(date(end),"unsupported projection horizon");
  const seen=new Set(),occurrences=[];
  for(const s of input.subscriptions){
    check(s&&id(s.id)&&!seen.has(s.id)&&[1,3,6,12].includes(s.intervalMonths)&&date(s.firstChargeDate)&&amount(s.amountCents),"invalid subscription");
    seen.add(s.id);
    check(s.cancelEffectiveDate===undefined||(date(s.cancelEffectiveDate)&&s.cancelEffectiveDate>=s.firstChargeDate),"invalid cancellation");
    const changes=s.priceChanges??[],pauses=s.pauses??[];
    check(Array.isArray(changes)&&changes.length<=100&&Array.isArray(pauses)&&pauses.length<=100,"invalid changes");
    let previous="";
    for(const c of changes){
      check(c&&date(c.effectiveDate)&&c.effectiveDate>=s.firstChargeDate&&c.effectiveDate>previous&&amount(c.amountCents),"invalid price history");
      previous=c.effectiveDate;
    }
    previous="";
    for(const p of pauses){
      check(p&&date(p.from)&&date(p.until)&&p.from<p.until&&p.from>=s.firstChargeDate&&p.from>=previous,"invalid pause interval");
      previous=p.until;
    }
    // Schedule remains anchored to original calendar day; paused occurrences are skipped, not shifted.
    const months=(Number(input.asOf.slice(0,4))-Number(s.firstChargeDate.slice(0,4)))*12+
      Number(input.asOf.slice(5,7))-Number(s.firstChargeDate.slice(5,7));
    const start=Math.max(0,Math.floor(months/s.intervalMonths));
    for(let k=start;k<=start+13;k++){
      const dueDate=atMonth(s.firstChargeDate,k*s.intervalMonths);
      if(dueDate>=end||(s.cancelEffectiveDate!==undefined&&dueDate>=s.cancelEffectiveDate))break;
      if(dueDate<input.asOf||pauses.some(p=>p.from<=dueDate&&dueDate<p.until))continue;
      let price=s.amountCents;
      for(const c of changes){if(c.effectiveDate>dueDate)break;price=c.amountCents}
      occurrences.push({id:s.id+":"+dueDate,subscriptionId:s.id,dueDate,amountCents:price});
    }
  }
  occurrences.sort((a,b)=>a.dueDate<b.dueDate?-1:a.dueDate>b.dueDate?1:a.id<b.id?-1:a.id>b.id?1:0);
  return {asOf:input.asOf,endExclusive:end,occurrences,totalEstimatedCents:occurrences.reduce((n,o)=>add(n,o.amountCents),0)};
}
