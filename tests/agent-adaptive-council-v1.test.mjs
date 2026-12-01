import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {proposeAdaptiveCouncil as propose,createAdaptiveCouncil as create} from '../packages/contracts/src/agent-adaptive-council-v1.mjs';
import {readIndependentCouncil,changeIndependentCouncil} from '../packages/contracts/src/agent-council-v1.mjs';
const owner='u1',date='2026-12-01',at=Date.parse(date+'T00:00:00Z');
const ctx=changeAgentContext(createAgentContext(owner,date),owner,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','goals','auditor','open-finance','shopping','guardian','negresco'],openedOn:date,validThrough:'2026-12-02'}});
const objective=(patch={})=>({id:'quality',propositionId:'p1',kind:'REDUCE_ERRORS',topic:'AUDIT',priority:'HIGH',requiredScopes:['budget.analyze','audit.read'],minReviewers:2,metric:'ERROR_COUNT',baseline:12,target:5,direction:'DECREASE',baselineRef:'baseline1',evaluationSetId:'set1',deliverableId:'report1',...patch});
const availability=[{agentId:'finance',status:'AVAILABLE',unitsPerRound:3},{agentId:'auditor',status:'AVAILABLE',unitsPerRound:2},{agentId:'goals',status:'AVAILABLE',unitsPerRound:2},{agentId:'open-finance',status:'AVAILABLE',unitsPerRound:1},{agentId:'shopping',status:'AVAILABLE',unitsPerRound:1},{agentId:'guardian',status:'AVAILABLE',unitsPerRound:2}];
const req={councilId:'c1',sessionId:'s1',contextRevision:1,mode:'TECHNICAL',missionId:'improve',primaryObjectiveId:'quality',objectives:[objective()],availability,limits:{maxParticipants:5,maxRounds:2,maxEffortUnits:20,facilitatorUnitsPerRound:1,maxDurationMs:10000}};
const p=(patch={})=>propose(owner,ctx,{...req,...patch},at);
test('selects complementary declared scopes and smallest complete council',()=>{
 const v=p();assert.equal(v.status,'FORMATION_PROPOSED');assert.deepEqual(v.selected,['auditor','finance']);
 assert.equal(v.estimatedEffortUnits,12);assert.deepEqual(v.blockingReasons,[]);
 assert.equal(v.councilConfig.agenda[0].quorum,2);assert.equal(v.scopeIsRuntimeCapability,false);
});
test('ties prefer lower effort then stable ordering independent of availability order',()=>{
 const objectives=[objective({requiredScopes:['transactions.read','audit.read']})];
 const v=p({objectives});assert.deepEqual(v.selected,['auditor','open-finance']);
 assert.deepEqual(v,p({objectives,availability:[...availability].reverse()}));
});
test('multiple objectives share specialists without counting the same person twice per round',()=>{
 const v=p({objectives:[objective(),objective({id:'reserve',propositionId:'p2',requiredScopes:['goals.read','budget.analyze'],topic:'GOALS',kind:'DEVELOP_SKILL',priority:'NORMAL'})]});
 assert.deepEqual(v.selected,['auditor','finance','goals']);assert.equal(v.estimatedEffortUnits,16);
 assert.deepEqual(v.assignments[1].agentIds,['finance','goals']);
});
test('budget includes facilitator and all permitted rounds',()=>{
 const v=p({limits:{...req.limits,maxEffortUnits:11}});
 assert.equal(v.status,'BLOCKED');assert.equal(v.councilConfig,null);assert.ok(v.blockingReasons.includes('SCOPE_COVERAGE_GAP'));
 assert.throws(()=>create(owner,ctx,{...req,limits:{...req.limits,maxEffortUnits:11}},at),RangeError);
 const z=p({limits:{...req.limits,maxEffortUnits:1}});assert.equal(z.estimatedEffortUnits,null);assert.ok(z.blockingReasons.includes('FACILITATOR_BUDGET_EXCEEDED'));
});
test('planned scope is not treated as available even if agent declares availability',()=>{
 const v=p({objectives:[objective({requiredScopes:['shopping.compare','budget.analyze']})]});
 assert.equal(v.status,'BLOCKED');assert.equal(v.assignments[0].coverage.find(x=>x.scope==='shopping.compare').reason,'PLANNED_CAPABILITY_ONLY');
 assert.equal(v.selected.includes('shopping'),false);
});
test('declined and unavailable specialists cannot be silently invited',()=>{
 const v=p({availability:availability.map(a=>a.agentId==='auditor'?{...a,status:'DECLINED'}:a)});
 assert.equal(v.status,'BLOCKED');assert.equal(v.selected.includes('auditor'),false);
 assert.equal(v.assignments[0].coverage.find(x=>x.scope==='audit.read').reason,'NO_AVAILABLE_DECLARED_SPECIALIST');
});
test('scope coverage and quorum are distinct requirements',()=>{
 const v=p({objectives:[objective({requiredScopes:['budget.analyze'],minReviewers:1})]});
 assert.equal(v.status,'BLOCKED');assert.equal(v.assignments[0].coverage[0].reason,null);assert.equal(v.globalReviewerGap,1);
 assert.ok(v.blockingReasons.includes('GLOBAL_REVIEWER_QUORUM'));
});
test('global team bound prevents expanding a complete per-objective team',()=>{
 const v=p({objectives:[objective(),objective({id:'security',propositionId:'p2',requiredScopes:['security.assess'],minReviewers:1,topic:'SECURITY'})],limits:{...req.limits,maxParticipants:3}});
 assert.equal(v.status,'BLOCKED');assert.deepEqual(v.selected,['auditor','finance']);assert.ok(v.blockingReasons.includes('OBJECTIVE_REVIEWER_QUORUM'));
});
test('primary objective receives priority when complete coverage is impossible',()=>{
 const v=p({objectives:[objective({priority:'LOW'}),objective({id:'security',propositionId:'p2',requiredScopes:['security.assess','goals.read'],priority:'HIGH',topic:'SECURITY'})],limits:{...req.limits,maxParticipants:3}});
 assert.deepEqual(v.selected,['auditor','finance']);assert.equal(v.status,'BLOCKED');
});
test('institutional objective metadata is preserved without declaring improvement',()=>{
 const v=p({objectives:[objective({kind:'DEVELOP_SKILL',metric:'TEST_PASS_BPS',baseline:7000,target:9000,direction:'INCREASE'})]});
 assert.equal(v.objectives[0].status,'PROPOSED');assert.equal(v.objectives[0].baselineVerified,false);assert.equal(v.objectives[0].targetAchieved,false);
 assert.equal(v.objectives[0].evaluationSetId,'set1');assert.deepEqual(v.objectives[0].assignedAgentIds,['auditor','finance']);
});
test('invalid metric, target, scope and reference declarations fail closed',()=>{
 for(const patch of [{target:12},{target:13},{metric:'TEST_PASS_BPS',baseline:10001},{requiredScopes:['payment.prepare']},{requiredScopes:['audit.read','audit.read']},{baselineRef:''},{priority:'UNKNOWN'}])
  assert.throws(()=>p({objectives:[objective(patch)]}),RangeError);
 assert.throws(()=>p({primaryObjectiveId:'other'}),RangeError);
});
test('out-of-session candidates are excluded and invalid sessions fail closed',()=>{
 const v=p({availability:[...availability,{agentId:'cards',status:'AVAILABLE',unitsPerRound:1}],objectives:[objective({requiredScopes:['cards.read','budget.analyze']})]});
 assert.equal(v.status,'BLOCKED');assert.equal(v.selected.includes('cards'),false);
 assert.throws(()=>p({contextRevision:0}),RangeError);assert.throws(()=>p({sessionId:'missing'}),RangeError);
 assert.throws(()=>propose('other',ctx,req,at),RangeError);
});
test('formed council uses the existing independent opinion contract with fixed objectives',()=>{
 const v=create(owner,ctx,req,at);let c=v.council;
 assert.equal(readIndependentCouncil(c,owner,ctx,'cto',at).agenda[0].propositionId,'p1');
 const event=(action,actor,fields={})=>{c=changeIndependentCouncil(c,owner,ctx,{expectedRevision:c.council.revision,event:{action,actor,eventId:'e'+c.council.revision,at:at+c.council.revision+1,...fields}})};
 event('JOIN','finance');event('JOIN','auditor');event('ADVANCE','cto',{phase:'EVIDENCE_COLLECTION'});event('ADVANCE','cto',{phase:'INDEPENDENT_REVIEW'});
 event('SUBMIT','finance',{opinion:{id:'op1',agendaId:'quality',propositionId:'p1',position:'SUPPORT',reason:'METHOD',assumptionIds:[],evidenceIds:[],alternativeId:null,recipients:['cto']}});
 assert.deepEqual(readIndependentCouncil(c,owner,ctx,'cto',at+10).opinions,[]);
 assert.equal(v.objectives[0].targetAchieved,false);
});
test('outputs are detached and context revocation blocks formation',()=>{
 const v=p();v.objectives[0].requiredScopes.push('fake');v.councilConfig.agenda[0].agentIds.push('fake');
 assert.equal(p().objectives[0].requiredScopes.length,2);
 const closed=changeAgentContext(ctx,owner,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>create(owner,closed,req,at),RangeError);
});
