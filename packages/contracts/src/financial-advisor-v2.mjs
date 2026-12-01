import {explainFinancialQuestion} from './financial-advisor-v1.mjs';
import {projectCareerRisk} from './financial-career-risk-v1.mjs';
import {optimizeGoalLiquidity} from './financial-goal-liquidity-v1.mjs';

// INT-12.2: bounded Portuguese grammar, compositional questions and explicit
// follow-up context. No arbitrary instructions, extraction of amounts or writes.
const definitions=[
  ['CASH_FLOW','fluxo de caixa',/^(?:(?:como (?:esta|fica|ficara)|qual (?:e|sera)|quanto (?:vou ter|vai sobrar)) (?:o |meu |o meu )?)?(?:fluxo de caixa|saldo projetado|saldo futuro|saldo no fim do periodo|saldo)$/],
  ['DEBT_RISK','risco de endividamento',/^(?:(?:quais (?:sao|seriam)|como (?:estao|ficam)|tenho|estou com) (?:os |meus |as |minhas )?)?(?:riscos financeiros|risco de endividamento|risco de divida|risco de atraso|dividas|faturas atrasadas)$/],
  ['PURCHASE','analisar compra',/^(?:(?:posso|devo|vale a pena) (?:fazer (?:essa|esta) compra|comprar(?: (?:isso|agora|a vista|parcelado|agora ou parcelar))?)|(?:analisar|analise|compare|comparar) (?:a |essa )?compra|comprar agora ou parcelar)$/],
  ['EMERGENCY','reserva de emergencia',/^(?:(?:quanto (?:preciso (?:de|guardar para)|devo guardar para)|quanto tempo (?:dura|minha reserva dura)|como (?:esta|fica)|qual (?:e|sera)) (?:a |minha |a minha )?)?(?:reserva de emergencia|reserva|minha reserva de emergencia|minha reserva dura)$/],
  ['CAREER',null,/^(?:(?:e )?se (?:eu )?(?:perder o emprego|ficar sem renda|ficar desempregado)|(?:como (?:fica|ficara) )?(?:fim do contrato|encerramento do contrato|risco profissional|interrupcao de renda)|quando (?:meu|o) contrato acabar)$/],
  ['GOALS',null,/^(?:(?:como (?:estao|ficam|planejar)|quais (?:sao|seriam)|quanto (?:posso|devo) guardar para) (?:as |minhas |as minhas )?)?(?:metas|metas financeiras|objetivos financeiros|planejamento de metas)$/]
];
const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const known=new Set(definitions.map(x=>x[0]));
const followups=new Set(['e os detalhes','explique melhor','e nesse caso','e agora','mostre os detalhes']);
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
export function interpretAdvisorQuery(question,priorIntents=[]){
  check(Array.isArray(priorIntents)&&priorIntents.length<=4&&new Set(priorIntents).size===priorIntents.length&&priorIntents.every(i=>known.has(i)),'invalid prior intent context');
  if(typeof question!=='string'||question.length>500||/[\p{Cc}\p{Cf}]/u.test(question))return {status:'UNSUPPORTED',intents:[]};
  const text=normalize(question).replace(/[?!.]+$/,'').trim();
  if(followups.has(text))return priorIntents.length===1?{status:'FOLLOWUP',intents:[...priorIntents]}:
    {status:'CLARIFY',intents:[]};
  // Split only when both resulting clauses match the finite grammar; first
  // preserve single clauses such as "comprar agora ou parcelar".
  const match=s=>definitions.find(d=>d[2].test(s))?.[0]??null;
  const single=match(text);
  if(single)return {status:'RESOLVED',intents:[single]};
  const parts=text.split(/\s+(?:e tambem|e|alem disso)\s+|\s*[;?]\s*/).map(s=>s.trim()).filter(Boolean);
  const intents=parts.map(match);
  if(parts.length>=2&&parts.length<=4&&intents.every(Boolean))
    return {status:'RESOLVED',intents:[...new Set(intents)]};
  return {status:/\d|r\$/.test(text)?'STRUCTURED_DATA_REQUIRED':'UNSUPPORTED',intents:[]};
}
export function consultFinancialAdvisor(input,request){
  check(request&&Object.keys(request).length===3&&Object.hasOwn(request,'question')&&
    Object.hasOwn(request,'priorIntents')&&typeof request.useMemory==='boolean','invalid conversation request');
  const plan=interpretAdvisorQuery(request.question,request.priorIntents);
  const packets=[];
  for(const intent of plan.intents){
    const definition=definitions.find(d=>d[0]===intent);
    if(definition[1]!==null){
      packets.push(explainFinancialQuestion(input,{question:definition[1],useMemory:request.useMemory}));
      continue;
    }
    try{
      const report=intent==='CAREER'?projectCareerRisk(input):optimizeGoalLiquidity(input);
      const spec=intent==='CAREER'?
        [['contractClosingCents',report.noReplacement.contractClosingCents,'BRL_CENTS','noReplacement.contractClosingCents'],
         ['closingCents',report.noReplacement.closingCents,'BRL_CENTS','noReplacement.closingCents'],
         ['firstCashDeficitDate',report.noReplacement.postContractCashDeficitDate,'DATE','noReplacement.postContractCashDeficitDate'],
         ['recordedObligationsDueAfterCutoffCents',report.recordedObligationsDueAfterCutoffCents,'BRL_CENTS','recordedObligationsDueAfterCutoffCents']]:
        [['plannedTotalCents',report.plannedTotalCents,'BRL_CENTS','plannedTotalCents'],
         ['minimumBufferCents',report.minimumBufferCents,'BRL_CENTS','minimumBufferCents'],
         ['projectedMinimumUnreservedCents',report.projectedMinimumUnreservedCents,'BRL_CENTS','projectedMinimumUnreservedCents']];
      const limitations=['DECLARED_DATA_NOT_BANK_VERIFIED','FINANCIAL_COMPLETENESS_NOT_ESTABLISHED','NO_AUTOMATIC_FINANCIAL_ACTION'];
      if(report.unresolvedForecastCount>0)limitations.push('UNREVIEWED_FORECASTS');
      if(input.profile?.essentialsComplete!==true)limitations.push('ESSENTIAL_EXPENSES_INCOMPLETE');
      if(intent==='CAREER')limitations.push('NO_REPLACEMENT_INCOME_SCENARIO','FUTURE_RECEIPTS_NOT_GUARANTEED');
      else if(report.status==='BUDGET_UNKNOWN')limitations.push('GOAL_BUDGET_UNKNOWN');
      packets.push({schemaVersion:1,intent,status:'GROUNDED_SCENARIO',source:{engine:intent==='CAREER'?'financial-career-risk-v1':'financial-goal-liquidity-v1',
        agent:'finance',capability:'budget.analyze',asOf:report.asOf,endInclusive:report.endInclusive},
        facts:spec.map(([key,value,unit,sourceField])=>({key,value,unit,sourceField})),alternatives:[],context:[],limitations,externalSharing:false,executed:false});
    }catch(e){
      if(!(e instanceof RangeError))throw e;
      packets.push({schemaVersion:1,intent,status:'DATA_MISSING_OR_INVALID',source:null,facts:[],alternatives:[],context:[],
        limitations:['REVIEW_REQUIRED_INPUTS'],externalSharing:false,executed:false});
    }
  }
  const grounded=packets.filter(p=>p.status==='GROUNDED_SCENARIO').length;
  return {schemaVersion:2,status:packets.length===0?plan.status:grounded===packets.length?'GROUNDED':grounded?'PARTIAL':'DATA_MISSING_OR_INVALID',
    intents:plan.intents,packets,followup:plan.status==='FOLLOWUP',nextContext:{priorIntents:[...plan.intents]},
    externalSharing:false,executed:false};
}
