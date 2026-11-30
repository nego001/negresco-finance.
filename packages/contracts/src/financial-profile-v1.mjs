// FIN-06.1 voluntary profile and dated income/essential-expense scenario.
// No personal identifiers, inferred employability, auto-posting or persistence.
// Only explicitly confirmed dated income is in confirmedIncomeCents.
// An omitted estimate is unknown, never a guarantee.
export function projectFinancialProfile(input){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
  const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number(s.slice(0,4))<1900||Number(s.slice(0,4))>2100)return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const cents=n=>Number.isSafeInteger(n)&&n>=1&&n<=100000000000;
  const day=n=>Number.isInteger(n)&&n>=1&&n<=31;
  const add=(a,b)=>{const n=a+b;check(Number.isSafeInteger(n),'unsafe profile total');return n};
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  check(input&&date(input.asOf)&&Number.isInteger(input.months)&&input.months>=1&&input.months<=120,'invalid profile horizon');
  const p=input.profile;
  if(p===null||p===undefined)return {asOf:input.asOf,status:'PROFILE_NOT_PROVIDED',months:[],confirmedIncomeCents:null,estimatedIncomeCents:null,essentialCents:null};
  check(p&&p.consent===true&&['STUDENT','APPRENTICE','INTERN','EMPLOYEE','SELF_EMPLOYED','UNEMPLOYED','OTHER','UNSPECIFIED'].includes(p.mode)&&
    Array.isArray(p.incomeSources)&&p.incomeSources.length<=100&&Array.isArray(p.essentials)&&p.essentials.length<=200&&
    typeof p.essentialsComplete==='boolean','invalid voluntary profile');
  const seen=new Set();
  for(const s of p.incomeSources){
    check(s&&id(s.id)&&!seen.has(s.id)&&['FIXED','VARIABLE','EXTRAORDINARY'].includes(s.kind)&&
      date(s.startDate)&&(s.endDate===null||date(s.endDate)&&s.endDate>=s.startDate)&&
      (s.estimatedMonthlyCents===null||cents(s.estimatedMonthlyCents))&&
      (s.payDay===null||day(s.payDay))&&Array.isArray(s.confirmedPayments)&&s.confirmedPayments.length<=120,'invalid income source');
    seen.add(s.id);
    check(s.kind!=='EXTRAORDINARY'||s.estimatedMonthlyCents===null,'extraordinary income cannot recur');
    const dates=new Set();
    for(const v of s.confirmedPayments){
      check(v&&date(v.date)&&v.date>=s.startDate&&(s.endDate===null||v.date<=s.endDate)&&
        cents(v.amountCents)&&!dates.has(v.date),'invalid or duplicate confirmed income');
      dates.add(v.date);
    }
  }
  const essentialIds=new Set();
  for(const e of p.essentials){
    check(e&&id(e.id)&&!essentialIds.has(e.id)&&cents(e.monthlyCents)&&day(e.dueDay)&&date(e.startDate)&&
      (e.endDate===null||date(e.endDate)&&e.endDate>=e.startDate),'invalid essential expense');
    essentialIds.add(e.id);
  }
  const monthDate=(offset,d)=>{
    const [y,m]=input.asOf.split('-').map(Number);
    const first=new Date(Date.UTC(y,m-1+offset,1));
    check(first.getUTCFullYear()<=2100,'unsupported profile calendar');
    first.setUTCDate(Math.min(d,new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()));
    return first.toISOString().slice(0,10);
  };
  const active=(s,d)=>d>=input.asOf&&d>=s.startDate&&(s.endDate===null||d<=s.endDate);
  const months=[];
  let confirmedIncomeCents=0,estimatedIncomeCents=0,essentialCents=0;
  for(let i=0;i<input.months;i++){
    const month=monthDate(i,1).slice(0,7),events=[],unknownSourceIds=[];
    let confirmed=0,estimated=0,essential=0;
    for(const s of p.incomeSources){
      const actual=s.confirmedPayments.filter(v=>v.date.startsWith(month)&&v.date>=input.asOf);
      for(const v of actual){confirmed=add(confirmed,v.amountCents);events.push({sourceId:s.id,date:v.date,kind:'CONFIRMED_INCOME',amountCents:v.amountCents});}
      // An explicit dated payment in a month supersedes that month's recurring estimate.
      if(actual.length||s.confirmedPayments.some(v=>v.date.startsWith(month)))continue;
      if(s.kind==='EXTRAORDINARY')continue;
      const first=monthDate(i,1),last=monthDate(i,31);
      if(s.startDate>last||s.endDate!==null&&s.endDate<first)continue;
      if(s.payDay===null||s.estimatedMonthlyCents===null){unknownSourceIds.push(s.id);continue;}
      const d=monthDate(i,s.payDay);
      if(active(s,d)){estimated=add(estimated,s.estimatedMonthlyCents);events.push({sourceId:s.id,date:d,kind:'ESTIMATED_INCOME',amountCents:s.estimatedMonthlyCents});}
    }
    for(const e of p.essentials){
      const d=monthDate(i,e.dueDay);
      if(active(e,d)){essential=add(essential,e.monthlyCents);events.push({sourceId:e.id,date:d,kind:'ESSENTIAL_EXPENSE',amountCents:e.monthlyCents});}
    }
    confirmedIncomeCents=add(confirmedIncomeCents,confirmed);estimatedIncomeCents=add(estimatedIncomeCents,estimated);essentialCents=add(essentialCents,essential);
    months.push({month,confirmedIncomeCents:confirmed,estimatedIncomeCents:estimated,essentialCents:essential,
      confirmedMinusKnownEssentialsCents:confirmed-essential,unknownSourceIds:unknownSourceIds.sort(),
      events:events.sort((a,b)=>cmp(a.date,b.date)||cmp(a.kind,b.kind)||cmp(a.sourceId,b.sourceId))});
  }
  return {asOf:input.asOf,status:'SCENARIO_ONLY',mode:p.mode,essentialsComplete:p.essentialsComplete,
    confirmedIncomeCents,estimatedIncomeCents,essentialCents,months,
    affordability:'NOT_ASSESSED',executed:false};
}
