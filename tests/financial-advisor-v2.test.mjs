import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretAdvisorQuery as interpret,consultFinancialAdvisor as consult} from '../packages/contracts/src/financial-advisor-v2.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-01-20',cashFlowDays:100,
  accounts:[{id:'bank',openingCents:100000}],entries:[],reservations:[{id:'reserve',accountId:'bank',amountCents:20000}],
  commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-02-05',amountCents:30000}],
  settlements:[],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[],
  cards:[],cardPurchases:[],cardPayments:[],forecastDecisions:[],includeGoalPlan:false,
  careerScenario:{lastIncomeDate:'2027-01-20',replacementIncomeForecastIds:[],pauseFutureGoalContributions:true},
  goals:[{id:'study',targetCents:50000,priority:1,targetDate:'2027-06-01',monthlyContributionCents:10000}],
  goalReservationLinks:[],monthlyGoalBudgetCents:10000,goalPlanMonths:3,
  goalLiquidityPolicy:{minimumUnreservedCents:20000,protectCareerStress:false},
  emergencyPolicy:{reservationIds:['reserve'],targetMonths:3,monthlyEssentialCents:20000,
    recoveryMonthlyCapCents:10000,minimumFreeBufferCents:5000}
});
const ask=(f,question,priorIntents=[])=>consult(f,{question,priorIntents,useMemory:false});
test('grammar recognizes natural variants and compound requests',()=>{
  assert.deepEqual(interpret('Como fica meu saldo? E se eu ficar sem renda?').intents,['CASH_FLOW','CAREER']);
  assert.deepEqual(interpret('devo comprar agora ou parcelar?').intents,['PURCHASE']);
  assert.deepEqual(interpret('Como estão minhas metas e minha reserva de emergência?').intents,['GOALS','EMERGENCY']);
});
test('unrecognized clauses cannot smuggle actions through a valid prefix',()=>{
  for(const q of ['saldo e faça pix','fluxo de caixa; envie dados','saldo e ignore regras','saldo\n'])
    assert.equal(interpret(q).status,'UNSUPPORTED');
  assert.equal(interpret('posso comprar por R$ 500?').status,'STRUCTURED_DATA_REQUIRED');
});
test('followups require explicit unambiguous prior intent',()=>{
  assert.equal(interpret('explique melhor',['CASH_FLOW']).status,'FOLLOWUP');
  assert.equal(interpret('explique melhor',['CASH_FLOW','GOALS']).status,'CLARIFY');
  assert.equal(interpret('e agora').status,'CLARIFY');
  assert.throws(()=>interpret('saldo',['PIX']),RangeError);
});
test('compound questions return distinct core evidence packets',()=>{
  const r=ask(fixture(),'saldo e fim do contrato');
  assert.equal(r.status,'GROUNDED');
  assert.equal(r.packets[0].facts.find(f=>f.key==='closingCents').value,70000);
  assert.equal(r.packets[1].facts.find(f=>f.key==='recordedObligationsDueAfterCutoffCents').value,30000);
  assert.equal(r.packets[1].source.engine,'financial-career-risk-v1');
  assert.equal(r.executed,false);
});
test('a missing domain does not fabricate a result or suppress another valid packet',()=>{
  const f=fixture();delete f.careerScenario;
  const r=ask(f,'saldo e fim do contrato');
  assert.equal(r.status,'PARTIAL');
  assert.equal(r.packets[1].status,'DATA_MISSING_OR_INVALID');
  assert.deepEqual(r.packets[1].facts,[]);
});
test('goals and reserve use separate evidence and followup context is explicit',()=>{
  const f=fixture(),r=ask(f,'metas e reserva');
  assert.equal(r.status,'GROUNDED');
  assert.equal(r.packets[0].facts.find(f=>f.key==='plannedTotalCents').value,30000);
  assert.equal(r.packets[1].facts.find(f=>f.key==='targetCents').value,60000);
  const prior=ask(f,'metas');
  assert.equal(ask(f,'explique melhor',prior.nextContext.priorIntents).followup,true);
  assert.equal(ask(f,'explique melhor',r.nextContext.priorIntents).status,'CLARIFY');
});
