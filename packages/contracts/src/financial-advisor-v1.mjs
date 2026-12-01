import {projectAdvancedCashFlow} from './financial-advanced-cash-flow-v1.mjs';
import {evaluateDebtFirewall} from './financial-debt-firewall-v1.mjs';
import {compareFinancialDecisions} from './financial-decision-v1.mjs';
import {assessEmergencyReserve} from './financial-emergency-v1.mjs';
import {readFinancialMemory} from './financial-memory-v1.mjs';

// INT-12.1: deterministic Portuguese intent routing and grounded answer packets.
// No LLM, prompt execution, tool invocation from text, network or financial action.
// Input data must be supplied by a separately authorized caller.
const aliases={
  CASH_FLOW:['como esta meu fluxo de caixa','qual meu saldo projetado','quanto vou ter de saldo','fluxo de caixa'],
  DEBT_RISK:['estou com risco de endividamento','quais sao meus riscos financeiros','tenho risco de divida','risco de endividamento'],
  PURCHASE:['posso fazer essa compra','posso comprar isso','devo comprar agora ou parcelar','vale a pena comprar agora','analisar compra'],
  EMERGENCY:['quanto preciso de reserva de emergencia','quanto tempo minha reserva dura','minha reserva de emergencia','reserva de emergencia']
};
const routes={
  CASH_FLOW:{engine:'financial-advanced-cash-flow-v1',capability:'budget.analyze',agent:'finance'},
  DEBT_RISK:{engine:'financial-debt-firewall-v1',capability:'budget.analyze',agent:'finance'},
  PURCHASE:{engine:'financial-decision-v1',capability:'budget.analyze',agent:'finance'},
  EMERGENCY:{engine:'financial-emergency-v1',capability:'budget.analyze',agent:'finance'}
};
const common=['DECLARED_DATA_NOT_BANK_VERIFIED','FINANCIAL_COMPLETENESS_NOT_ESTABLISHED','NO_AUTOMATIC_FINANCIAL_ACTION'];
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function resolveFinancialQuestion(question){
  if(typeof question!=='string'||question.length>300||/[\p{Cc}\p{Cf}]/u.test(question))return null;
  const normalized=question.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/[?!.]+$/,'').trim().replace(/\s+/g,' ');
  return Object.keys(aliases).find(k=>aliases[k].includes(normalized))??null;
}
export function explainFinancialQuestion(input,request){
  if(!exact(request,['question','useMemory'])||typeof request.useMemory!=='boolean')
    throw new RangeError('invalid advisor request');
  const intent=resolveFinancialQuestion(request.question);
  const empty=(status,limitations)=>({schemaVersion:1,intent,status,source:null,facts:[],alternatives:[],context:[],
    limitations,externalSharing:false,executed:false});
  if(intent===null)return empty('UNSUPPORTED_QUESTION',['SUPPORTED_INTENTS_ONLY']);
  let report, facts=[], alternatives=[], limitations=[...common], context=[];
  const fact=(key,value,unit)=>facts.push({key,value,unit,sourceField:key});
  try{
    if(intent==='CASH_FLOW'){
      report=projectAdvancedCashFlow(input);
      fact('openingCents',report.openingCents,'BRL_CENTS');
      fact('closingCents',report.closingCents,'BRL_CENTS');
      fact('minimumUnreservedCents',report.minimumUnreservedCents,'BRL_CENTS');
      fact('firstUnreservedDeficitDate',report.firstUnreservedDeficitDate,'DATE');
      fact('unresolvedCount',report.unresolvedCount,'COUNT');
      limitations.push('FUTURE_RECEIPTS_NOT_GUARANTEED','ESTIMATED_INCOME_EXCLUDED');
      if(report.unresolvedCount>0)limitations.push('UNREVIEWED_FORECASTS');
    }else if(intent==='DEBT_RISK'){
      report=evaluateDebtFirewall(input);
      for(const key of ['HIGH','WATCH','UNKNOWN'])facts.push({key:key.toLowerCase()+'Count',value:report.counts[key],unit:'COUNT',sourceField:'counts.'+key});
      fact('status',report.status,'STATUS');
      alternatives=report.alerts.slice(0,20).map(a=>({code:a.code,severity:a.severity,action:a.action}));
      if(report.alerts.length>20)limitations.push('ALERTS_TRUNCATED');
      limitations.push('ADVISORY_THRESHOLDS_NOT_UNIVERSAL');
    }else if(intent==='PURCHASE'){
      report=compareFinancialDecisions(input);
      fact('firstScenarioCandidateId',report.firstScenarioCandidateId,'IDENTIFIER');
      fact('minimumBufferCents',report.minimumBufferCents,'BRL_CENTS');
      fact('delayedPurchaseDate',report.delayedPurchaseDate,'DATE');
      alternatives=report.alternatives.map(a=>({id:a.id,method:a.method,rank:a.rank,totalCents:a.totalCents,
        purchaseDate:a.purchaseDate,riskStatus:a.riskStatus,deadlineStatus:a.deadlineStatus,reasons:[...a.reasons]}));
      limitations.push(...report.limitations,'SCENARIO_RANKING_NOT_PURCHASE_AUTHORIZATION');
    }else{
      report=assessEmergencyReserve(input);
      for(const key of ['coveredEmergencyCents','unverifiedEmergencyCents','targetCents','targetGapCents'])
        fact(key,report[key],'BRL_CENTS');
      facts.push({key:'combinedDaysCovered',value:report.noReceipts.combinedDaysCovered,unit:'DAYS',sourceField:'noReceipts.combinedDaysCovered'});
      facts.push({key:'coverageHorizonLimited',value:report.noReceipts.combinedCoverageHorizonLimited,unit:'BOOLEAN',sourceField:'noReceipts.combinedCoverageHorizonLimited'});
      if(report.targetCents===null)limitations.push('ESSENTIAL_BUDGET_UNKNOWN');
      if(report.noReceipts.combinedCoverageHorizonLimited)limitations.push('COVERAGE_LIMITED_TO_PROJECTION');
      if(report.unresolvedForecastCount>0)limitations.push('UNREVIEWED_FORECASTS');
    }
  }catch(e){
    if(e instanceof RangeError)return empty('DATA_MISSING_OR_INVALID',['REVIEW_REQUIRED_INPUTS']);
    throw e;
  }
  if(input.profile?.essentialsComplete!==true)limitations.push('ESSENTIAL_EXPENSES_INCOMPLETE');
  // Memory is display context only: never changes calculated values, thresholds,
  // ranking or authorization. Only relevant, active typed preferences are returned.
  if(request.useMemory){
    if(input.financialMemory===undefined)limitations.push('MEMORY_NOT_PROVIDED');
    else {
      try{
        const m=readFinancialMemory(input.financialMemory,report.asOf);
        const allowed=intent==='PURCHASE'?['PURCHASE_STYLE','RISK_TOLERANCE']:
          intent==='EMERGENCY'?['GOAL_FOCUS']:['RISK_TOLERANCE'];
        context=m.active.filter(r=>r.kind==='PREFERENCE'&&allowed.includes(r.value.key))
          .map(r=>({key:r.value.key,value:r.value.value,updatedOn:r.updatedOn,validThrough:r.validThrough,
            source:'financial-memory-v1'}));
        if(m.status==='OPT_OUT')limitations.push('MEMORY_OPT_OUT');
        if(m.staleRecordIds.length)limitations.push('STALE_MEMORY_EXCLUDED');
      }catch(e){if(!(e instanceof RangeError))throw e;limitations.push('MEMORY_INVALID_OR_STALE');}
    }
  }
  return {schemaVersion:1,intent,status:'GROUNDED_SCENARIO',source:{...routes[intent],asOf:report.asOf,endInclusive:report.endInclusive},
    facts,alternatives,context,limitations:[...new Set(limitations)],externalSharing:false,executed:false};
}
