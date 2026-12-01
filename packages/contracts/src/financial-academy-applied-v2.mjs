import {readAcademyProgress} from './financial-academy-v1.mjs';

// INT-13.2: applied arithmetic cases with generated variants and spaced review.
// Difficulty adapts to demonstrated answers. No random rewards or financial actions.
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s>='1900-01-01'&&s<='2100-12-31'&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const plusDays=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const cases=[
  {id:'cash',lesson:'budget',title:'Caixa livre após despesas',build:(v,d)=>{const a=900+100*v,b=400+50*v,c=d*100;return {prompt:'Caixa de R$ '+a+', despesas de R$ '+b+' e reserva de R$ '+c+'. Qual o saldo livre restante?',answer:(a-b-c)*100,explanation:a+' − '+b+' − '+c+' = '+(a-b-c)};}},
  {id:'credit',lesson:'cards',title:'Custo total parcelado',build:(v,d)=>{const n=3+d,p=70+10*v,e=50*d;return {prompt:'Entrada de R$ '+e+' e '+n+' parcelas de R$ '+p+'. Qual o custo total?',answer:(e+n*p)*100,explanation:e+' + '+n+' × '+p+' = '+(e+n*p)};}},
  {id:'interest',lesson:'interest',title:'Juros compostos',build:(v,d)=>{const principal=100+100*v,n=d+1;const answer=Number(BigInt(principal*100)*11n**BigInt(n)/10n**BigInt(n));return {prompt:'R$ '+principal+' aplicados a 10% por período durante '+n+' períodos. Qual o montante? Despreze taxas e trunque apenas o resultado final ao centavo.',answer,explanation:'Montante = principal × 1,10 elevado a '+n+'.'};}},
  {id:'debt',lesson:'debt',title:'Saldo nominal da dívida',build:(v,d)=>{const a=600+100*v,b=100*d;return {prompt:'Uma dívida de R$ '+a+' recebe pagamento de R$ '+b+'. Sem novos encargos, qual saldo resta?',answer:(a-b)*100,explanation:a+' − '+b+' = '+(a-b)};}},
  {id:'goal',lesson:'goals',title:'Contribuição mensal',build:(v,d)=>{const n=3+d,m=100+20*v,a=n*m,b=50*d;return {prompt:'Meta de R$ '+(a+b)+' com R$ '+b+' já guardados. Quanto guardar por mês durante '+n+' meses, sem rendimentos?',answer:m*100,explanation:'('+ (a+b)+' − '+b+') ÷ '+n+' = '+m};}},
  {id:'reserve',lesson:'emergency',title:'Reserva personalizada',build:(v,d)=>{const monthly=350+50*v,months=2+d,saved=100*d;return {prompt:'Essenciais de R$ '+monthly+' por mês, meta de '+months+' meses e R$ '+saved+' guardados. Quanto falta?',answer:(monthly*months-saved)*100,explanation:monthly+' × '+months+' − '+saved+' = '+(monthly*months-saved)};}},
  {id:'wealth',lesson:'networth',title:'Patrimônio líquido',build:(v,d)=>{const a=3000+500*v,b=500*d;return {prompt:'Ativos de R$ '+a+' e passivos de R$ '+b+'. Qual patrimônio líquido?',answer:(a-b)*100,explanation:a+' − '+b+' = '+(a-b)};}},
  {id:'investment',lesson:'investments',title:'Retorno líquido hipotético',build:(v,d)=>{const a=1000+100*v,g=100+20*v,c=10*d;return {prompt:'Aporte de R$ '+a+', ganho hipotético de R$ '+g+' e custos totais de R$ '+c+'. Qual montante final? Não há outros encargos neste exemplo.',answer:(a+g-c)*100,explanation:a+' + '+g+' − '+c+' = '+(a+g-c)};}}
];
const catalog=new Map(cases.map(c=>[c.id,c]));
function replay(base,state){
  const completed=new Set(readAcademyProgress(base).lessons.filter(l=>l.status==='COMPLETED').map(l=>l.id));
  check(exact(state,['schemaVersion','revision','attempts'])&&state.schemaVersion===2&&Array.isArray(state.attempts)&&state.attempts.length<=1000&&state.revision===state.attempts.length,'invalid advanced academy state');
  const stats=new Map(cases.map(c=>[c.id,{level:1,attempts:0,masteredLevels:[],dueOn:null,lastCorrect:null}]));
  let lastDate=null;
  for(const a of state.attempts){
    const c=catalog.get(a?.caseId),s=stats.get(a?.caseId);
    check(exact(a,['caseId','date','answerCents'])&&c&&completed.has(c.lesson)&&date(a.date)&&
      (lastDate===null||a.date>=lastDate)&&Number.isSafeInteger(a.answerCents)&&Math.abs(a.answerCents)<=100000000000,'invalid applied attempt');
    const q=c.build(s.attempts%7,s.level);
    const correct=a.answerCents===q.answer;
    if(correct&&!s.masteredLevels.includes(s.level))s.masteredLevels.push(s.level);
    s.level=correct?Math.min(3,s.level+1):Math.max(1,s.level-1);
    s.attempts++;s.lastCorrect=correct;
    s.dueOn=plusDays(a.date,correct?(s.masteredLevels.length===3?14:3):1);
    lastDate=a.date;
  }
  return {completed,stats,lastDate};
}
export function createAppliedAcademy(){return {schemaVersion:2,revision:0,attempts:[]};}
export function readAppliedAcademy(base,state,asOf){
  const p=replay(base,state);check(date(asOf)&&(p.lastDate===null||asOf>=p.lastDate),'invalid review date');
  const items=cases.map(c=>{
    const s=p.stats.get(c.id),unlocked=p.completed.has(c.lesson);
    return {id:c.id,title:c.title,lesson:c.lesson,unlocked,difficulty:s.level,attempts:s.attempts,
      masteredLevels:s.masteredLevels.length,dueOn:s.dueOn,reviewDue:unlocked&&s.dueOn!==null&&s.dueOn<=asOf};
  });
  const next=items.filter(x=>x.unlocked&&(x.reviewDue||x.masteredLevels<3)).sort((a,b)=>Number(b.reviewDue)-Number(a.reviewDue)||
    a.masteredLevels-b.masteredLevels||a.attempts-b.attempts||a.id.localeCompare(b.id))[0]??null;
  return {asOf,revision:state.revision,items,nextCaseId:next?.id??null,appliedXp:items.reduce((n,i)=>n+i.masteredLevels*20,0),
    maximumAppliedXp:cases.length*60,persisted:false,financialActionExecuted:false};
}
export function readAppliedChallenge(base,state,caseId,asOf){
  const p=replay(base,state),c=catalog.get(caseId);
  check(c&&p.completed.has(c.lesson)&&date(asOf)&&(p.lastDate===null||asOf>=p.lastDate),'invalid or locked challenge');
  const s=p.stats.get(caseId),q=c.build(s.attempts%7,s.level);
  return {caseId,title:c.title,difficulty:s.level,prompt:q.prompt,unit:'BRL_CENTS',expectedRevision:state.revision};
}
export function submitAppliedChallenge(base,state,command){
  check(exact(command,['caseId','date','answerCents','expectedRevision'])&&command.expectedRevision===state.revision&&
    state.attempts.length<1000,'invalid or stale applied command');
  const challenge=readAppliedChallenge(base,state,command.caseId,command.date);
  check(Number.isSafeInteger(command.answerCents)&&Math.abs(command.answerCents)<=100000000000,'invalid numeric answer');
  const p=replay(base,state),s=p.stats.get(command.caseId),q=catalog.get(command.caseId).build(s.attempts%7,challenge.difficulty);
  const correct=command.answerCents===q.answer;
  const next={schemaVersion:2,revision:state.revision+1,attempts:[...state.attempts.map(a=>({...a})),{caseId:command.caseId,date:command.date,answerCents:command.answerCents}]};
  return {state:next,correct,correctAnswerCents:q.answer,explanation:q.explanation,
    earnedXp:correct&&!s.masteredLevels.includes(s.level)?20:0,progress:readAppliedAcademy(base,next,command.date)};
}
