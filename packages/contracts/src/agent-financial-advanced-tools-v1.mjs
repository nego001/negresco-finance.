import {projectCareerRisk} from './financial-career-risk-v1.mjs';
import {evaluateDebtFirewall} from './financial-debt-firewall-v1.mjs';
import {compareFinancialDecisions} from './financial-decision-v1.mjs';
import {assessEmergencyReserve} from './financial-emergency-v1.mjs';
import {optimizeGoalLiquidity} from './financial-goal-liquidity-v1.mjs';
import {compareFinancialScenarios} from './financial-scenarios-v1.mjs';

// AI-04.3: explicit read-only fixture tools using the existing INT engines.
// Scope is inherited from the catalog, not granted by these definitions.
const base=['asOf','openingDate','accounts','entries','reservations','cards','cardPurchases','cardPayments','settlements','commitments','subscriptions','subscriptionLinks','subscriptionCardAssignments','subscriptionCardLinks','cashFlowDays','forecastDecisions','includeGoalPlan'];
const goal=['goals','goalReservationLinks','goalPlanMonths'];
const optional=['categories','profile',...goal,'monthlyGoalBudgetCents'];
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const field=(key,unit='BRL_CENTS')=>[key,unit];
function definition(engine,intents,run,required,fields,limitations,extra={}){
  return {agent:'finance',scope:'budget.analyze',engine,intents,run,required:[...base,...required],optional:[...optional.filter(k=>!required.includes(k))],fields,limitations,...extra};
}
export function advancedFinancialDefinitions(){
  return {
    CAREER_RISK:definition('financial-career-risk-v1',['CAREER_TRANSITION'],projectCareerRisk,['careerScenario'],
      [field('noReplacement.contractClosingCents'),field('noReplacement.closingCents'),field('noReplacement.postContractUnreservedDeficitDate','DATE'),field('recordedObligationsDueAfterCutoffCents'),field('unresolvedForecastCount','COUNT')],
      ['STRESS_SCENARIO_ONLY','NO_EMPLOYMENT_PREDICTION','NO_REPLACEMENT_INCOME_ASSUMED'],
      {bind:(input,p)=>check(input.careerScenario?.lastIncomeDate===p.incomeEndDate.value,'confirmed income cutoff mismatch')}),
    DEBT_RISK:definition('financial-debt-firewall-v1',['CREDIT_REVIEW'],evaluateDebtFirewall,['debtPolicy'],
      [field('counts.HIGH','COUNT'),field('counts.WATCH','COUNT'),field('counts.UNKNOWN','COUNT')],
      ['ALL_CARDS_AND_OBLIGATIONS_SCENARIO','ADVISORY_THRESHOLDS_NOT_UNIVERSAL','NO_AUTOMATIC_BLOCKING'],
      {bind:(input,p)=>check(input.cards.some(c=>c?.id===p.cardId.value),'confirmed card absent')}),
    PURCHASE_ANALYSIS:definition('financial-decision-v1',['PURCHASE_DECISION'],compareFinancialDecisions,['purchaseProposal','decisionPolicy'],
      [field('minimumBufferCents'),field('baselineMinimumUnreservedCents'),field('delayedPurchaseDate','DATE'),field('firstScenarioCandidateId','IDENTIFIER'),field('excludedUnsuitableCount','COUNT')],
      ['AFFORDABILITY_NOT_ESTABLISHED','NO_FUTURE_PRICE_GUARANTEE','RANKING_NOT_PURCHASE_AUTHORIZATION'],
      {optional:[...optional,'careerScenario'],bind:(input,p)=>{
        check(input.purchaseProposal?.cashPriceCents===p.amountCents.value&&input.decisionPolicy?.neededBy===p.targetDate.value,'confirmed price or deadline mismatch');
      }}),
    EMERGENCY_RESERVE:definition('financial-emergency-v1',['CASH_FLOW'],assessEmergencyReserve,['emergencyPolicy','goals','goalReservationLinks'],
      [field('coveredEmergencyCents'),field('unverifiedEmergencyCents'),field('targetCents'),field('targetGapCents'),field('noReceipts.combinedDaysCovered','COUNT'),field('noReceipts.combinedCoverageHorizonLimited','BOOLEAN')],
      ['DECLARED_ESSENTIAL_BUDGET','COVERAGE_LIMITED_TO_MODELED_HORIZON','NO_RESERVE_WITHDRAWAL']),
    GOAL_LIQUIDITY:definition('financial-goal-liquidity-v1',['GOAL_PLAN'],optimizeGoalLiquidity,[...goal,'goalLiquidityPolicy'],
      [field('plannedTotalCents'),field('minimumBufferCents'),field('projectedMinimumUnreservedCents'),field('unresolvedForecastCount','COUNT')],
      ['ALL_GOALS_LIQUIDITY_SCENARIO','NO_GLOBAL_OPTIMALITY_CLAIM','NO_CONTRIBUTION_EXECUTED'],
      {agent:'goals',scope:'goals.propose',optional:[...optional.filter(k=>!goal.includes(k)),'careerScenario'],
        bind:(input,p)=>check(input.goals.some(g=>g?.id===p.goalId.value&&g.targetDate===p.targetDate.value),'confirmed goal or deadline mismatch'),
        extraFacts:(r,p)=>{const g=r.goals.find(g=>g.id===p.goalId.value);check(g,'goal not found');return [
          {key:'selectedGoalContributedCents',value:g.contributedCents,unit:'BRL_CENTS',sourceField:'goals[id='+g.id+'].contributedCents'},
          {key:'selectedGoalRemainingCents',value:g.remainingCents,unit:'BRL_CENTS',sourceField:'goals[id='+g.id+'].remainingCents'},
          {key:'selectedGoalCompletionDate',value:g.completionDate,unit:'DATE',sourceField:'goals[id='+g.id+'].completionDate'}];}}),
    ECONOMIC_SCENARIOS:definition('financial-scenarios-v1',['CASH_FLOW'],compareFinancialScenarios,['scenarios'],
      [field('baseline.closingCents'),field('baseline.minimumUnreservedCents'),field('unresolvedForecastCount','COUNT')],
      ['HYPOTHETICAL_SCENARIOS_ONLY','NO_PROBABILITIES','NO_AUTOMATIC_CANCELLATION'],
      {extraFacts:r=>r.scenarios.flatMap((s,i)=>[
        {key:'scenario'+i+'ClosingCents',value:s.closingCents,unit:'BRL_CENTS',sourceField:'scenarios[id='+s.id+'].closingCents'},
        {key:'scenario'+i+'DeltaCents',value:s.deltaFromBaselineCents,unit:'BRL_CENTS',sourceField:'scenarios[id='+s.id+'].deltaFromBaselineCents'},
        {key:'scenario'+i+'MinimumUnreservedCents',value:s.minimumUnreservedCents,unit:'BRL_CENTS',sourceField:'scenarios[id='+s.id+'].minimumUnreservedCents'}])})
  };
}
