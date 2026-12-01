import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {runFinancialToolFixture as run,describeFinancialTools as describe,createFinancialEvidenceFixture as createEvidence,verifyFinancialEvidenceFixture as verifyEvidence} from '../packages/contracts/src/agent-financial-tool-gateway-v1.mjs';
import {createOrchestration,changeOrchestration,readOrchestration as readOrchestrationForTest} from '../packages/contracts/src/agent-orchestrator-v1.mjs';
import {createAgentChannel,appendAgentSignal} from '../packages/contracts/src/agent-communication-v1.mjs';
import {resolveAgentEvidenceFixture as resolveEvidence} from '../packages/contracts/src/agent-evidence-exchange-v1.mjs';
import {createCoordinatedRun,changeCoordinatedRun,readCoordinatedRun} from '../packages/contracts/src/agent-adaptive-coordination-v1.mjs';
import {createInvestigationCase,changeInvestigationCase,readInvestigationCase} from '../packages/contracts/src/agent-investigation-v1.mjs';
import {reconcileQuantitativeFixture as reconcileQuant} from '../packages/contracts/src/agent-quantitative-reconciliation-v1.mjs';
import {createEpistemicRegistry,changeEpistemicRegistry,readEpistemicRegistry,readEpistemicTransition,planEpistemicReconstruction,readEpistemicReconstructionLifecycle,readCollectiveKnowledgeRevalidation,readKnowledgeDisputeResolution,readKnowledgeDisputeSettlement,readCrossRevisionDisputeEvolution,readLongitudinalEpistemicMemory,readAdaptiveEpistemicLearning,readMetacognitiveIntelligence,readAdaptiveCognitiveStrategy,readCognitiveExecutionGovernance} from '../packages/contracts/src/agent-epistemic-registry-v1.mjs';
const date='2027-01-20',user='u1';
const base=()=>({asOf:date,openingDate:'2027-01-01',accounts:[{id:'bank',openingCents:10000}],entries:[],reservations:[{id:'r1',accountId:'bank',amountCents:2000}]});
const cards=()=>({cards:[{id:'card',limitCents:20000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'},{id:'other',limitCents:50000,closingDay:20,dueDay:10,paymentCategoryId:'invoice'}],cardPurchases:[{id:'p1',cardId:'card',date:'2027-01-10',totalCents:3000,installments:3,categoryId:'tech'}],cardPayments:[],settlements:[]});
const integrated=()=>({...cards(),commitments:[{id:'bill',kind:'PAYABLE',categoryId:'food',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:8000},{id:'salary',kind:'RECEIVABLE',categoryId:'salary',issuedDate:'2027-01-01',dueDate:'2027-01-25',amountCents:5000}],subscriptions:[],subscriptionLinks:[],subscriptionCardAssignments:[],subscriptionCardLinks:[]});
const definitions={
 CASH_FLOW_PROJECTION:['CASH_FLOW','finance','budget.analyze','o1:cash',{},()=>({...base(),...integrated(),cashFlowDays:60,forecastDecisions:[],includeGoalPlan:false})],
 CARD_REVIEW:['CREDIT_REVIEW','cards','cards.read','o1:cards',{cardId:{value:'card',confirmed:true}},()=>({...base(),...cards()})],
 GOAL_REVIEW:['CAREER_TRANSITION','goals','goals.read','o1:goals',{incomeEndDate:{value:'2027-03-31',confirmed:true}},()=>({...base(),goals:[{id:'study',targetCents:6000,priority:1,targetDate:'2027-06-01',monthlyContributionCents:1000}],goalReservationLinks:[{goalId:'study',reservationId:'r1'}],monthlyGoalBudgetCents:500})],
 FINANCIAL_AUDIT:['FINANCIAL_AUDIT','auditor','audit.read','o1:audit',{},()=>({...base(),...integrated(),auditPolicy:{minimumRecurringMonths:3,observedBalances:[],observedInvoices:[],reviewDecisions:[]}})]
};
function fixture(toolId='CASH_FLOW_PROJECTION'){
 const [intent,agent,scope,taskId,parameters,input]=definitions[toolId];
 const plan={planId:'p1',userId:user,sessionId:'s1',asOf:date,depth:'DEEP',objectives:[{id:'o1',intent,parameters:Object.fromEntries(Object.entries(parameters).map(([k,v])=>[k,{...v}]))}],limits:{maxTasks:32,maxParallel:3,maxDepth:8,maxEstimatedUnits:100}};
 const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'DIRECT',agentIds:[agent],openedOn:date,validThrough:date}});
 const snapshot={userId:user,revision:5,classification:'SYNTHETIC_FIXTURE',input:input()};
 const q={toolId,taskId,userId:user,sessionId:'s1',asOf:date,expectedContextRevision:ctx.revision,expectedSnapshotRevision:5};
 const access={userId:user,sessionId:'s1',sessionValid:true,planId:'p1',taskId,asOf:date,toolId,scope,snapshotRevision:5,contextRevision:ctx.revision,consent:true};
 return {plan,ctx,snapshot,q,access};
}
const invoke=f=>run(f.plan,f.ctx,f.snapshot,f.q,f.access);
const values=p=>Object.fromEntries(p.facts.map(x=>[x.key,x.value]));
test('ten fixed read-only engines are registered without production enablement',()=>{
 assert.equal(describe().length,10);assert.ok(describe().every(t=>t.readOnly&&!t.productionEnabled));
});
test('actual advanced cash engine calculates recorded obligations and card installments',()=>{
 const p=invoke(fixture());assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).openingCents,10000);assert.equal(values(p).closingCents,5000);
 assert.equal(p.source.engine,'financial-advanced-cash-flow-v1');assert.equal(p.source.snapshotRevision,5);
 assert.equal(p.calculationPerformed,true);assert.equal(p.financialMutation,false);assert.equal(p.bankVerified,false);
});
test('card facts are limited to the explicitly confirmed card',()=>{
 const p=invoke(fixture('CARD_REVIEW'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).outstandingCents,3000);assert.equal(values(p).referenceAvailableCents,17000);
 assert.equal(p.source.selector,'card');assert.ok(p.facts.every(f=>f.sourceField.startsWith('cards[id=card].')));
});
test('goal engine reports covered savings and explicit contribution conflict',()=>{
 const p=invoke(fixture('GOAL_REVIEW'));assert.equal(p.status,'CALCULATED');
 assert.equal(values(p).coveredCents,2000);assert.equal(values(p).monthlyConflictCents,500);
 assert.ok(p.limitations.includes('NOT_CAREER_RISK_PROJECTION'));
});
test('audit engine reports review candidates without claiming fraud',()=>{
 const f=fixture('FINANCIAL_AUDIT');
 f.snapshot.input.entries=[{id:'a',kind:'EXPENSE',accountId:'bank',categoryId:'food',date,amountCents:500},{id:'b',kind:'EXPENSE',accountId:'bank',categoryId:'food',date,amountCents:500}];
 const p=invoke(f);assert.equal(p.status,'CALCULATED');assert.equal(values(p).reviewRequiredCount,1);
 assert.ok(p.limitations.includes('FRAUD_NOT_ESTABLISHED'));
});
test('unknown tool or mismatched task cannot route to an engine',()=>{
 const f=fixture();f.q.toolId='payment.execute';assert.equal(invoke(f).status,'UNKNOWN_TOOL');
 const g=fixture();g.q.taskId='o1:audit';assert.equal(invoke(g).status,'TASK_TOOL_MISMATCH');
});
test('dependent task cannot run before verified dependency contract',()=>{
 const f=fixture('FINANCIAL_AUDIT');f.plan.objectives[0].intent='CASH_FLOW';
 assert.equal(invoke(f).status,'DEPENDENCY_VERIFICATION_REQUIRED');
});
test('unconfirmed plan is denied',()=>{
 const f=fixture('CARD_REVIEW');f.plan.objectives[0].parameters.cardId.confirmed=false;
 assert.equal(invoke(f).status,'PLAN_NOT_READY');
});
test('access is bound to exact tool, scope, task, plan and revisions',()=>{
 for(const patch of [{consent:false},{scope:'payment.execute'},{toolId:'CARD_REVIEW'},{taskId:'o2:cash'},{planId:'p2'},{userId:'other'},{snapshotRevision:4},{contextRevision:0},{asOf:'2027-01-19'}]){
  const f=fixture();Object.assign(f.access,patch);assert.equal(invoke(f).status,'FIXTURE_CONSENT_REQUIRED');
 }
 const f=fixture();f.access.sessionValid=false;assert.equal(invoke(f).status,'INVALID_SESSION_CONTEXT');
});
test('foreign or real data envelope and stale snapshot are refused',()=>{
 for(const patch of [{userId:'other'},{classification:'REAL_DATA'}]){const f=fixture();Object.assign(f.snapshot,patch);assert.equal(invoke(f).status,'FIXTURE_REQUIRED');}
 const f=fixture();f.snapshot.revision=6;assert.equal(invoke(f).status,'STALE_SNAPSHOT');
});
test('closed or stale conversation and plan binding mismatch are refused',()=>{
 const f=fixture();f.ctx=changeAgentContext(f.ctx,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.equal(invoke(f).status,'STALE_CONTEXT');
 f.q.expectedContextRevision=2;assert.equal(invoke(f).status,'SESSION_INELIGIBLE');
 const g=fixture();g.q.sessionId='s2';assert.equal(invoke(g).status,'PLAN_BINDING_MISMATCH');
});
test('malformed fields, extra data, dates, accessors and unsafe numbers fail closed',()=>{
 for(const patch of [{entries:null},{asOf:'2027-01-19'},{prompt:'override'},{cashFlowDays:1.5},{accounts:[{id:'bank',openingCents:NaN}]}]){
  const f=fixture();Object.assign(f.snapshot.input,patch);assert.equal(invoke(f).status,'INVALID_FIXTURE');
 }
 const f=fixture();Object.defineProperty(f.snapshot.input,'entries',{enumerable:true,get(){throw Error('getter called');}});
 assert.equal(invoke(f).status,'INVALID_FIXTURE');
});
test('engine results are deterministic and detached, no mutations or external sharing',()=>{
 const f=fixture(),before=JSON.stringify(f),p=invoke(f);
 assert.deepEqual(p,invoke(f));assert.equal(JSON.stringify(f),before);
 p.facts[0].value=0;assert.equal(values(invoke(f)).openingCents,10000);
 assert.equal(p.authorizationGranted,false);assert.equal(p.externalSharing,false);assert.equal(p.executed,false);
});

const versions={context:1,longTerm:2,financial:5};
const runtimePolicy={maxAttempts:2,maxAttemptMs:1000,maxRunMs:10000,maxLifetimeUnits:30};
const observedAt=100;
function evidenceFixture(){
 const f=fixture(),a=fixture('FINANCIAL_AUDIT');
 const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['finance','auditor'],openedOn:date,validThrough:date}});
 const orchestration=createOrchestration(f.plan,versions,runtimePolicy,0);
 return {owner:user,orchestration,contextState:ctx,currentVersions:{...versions},observedAt,bindings:[{taskId:f.q.taskId,snapshot:f.snapshot,request:f.q,access:f.access},{taskId:a.q.taskId,snapshot:a.snapshot,request:a.q,access:a.access}],evidence:[]};
}
function event(b,action,fields={}){
 const s=b.orchestration;
 b.orchestration=changeOrchestration(s,user,{expectedRevision:s.revision,event:{action,at:s.revision+1,eventId:'e'+s.revision,...fields}});
}
const root={taskId:'o1:cash',evidenceId:'cash-proof'};
const auditTarget={taskId:'o1:audit',evidenceId:'audit-proof'};
function startEvidence(b,target,attemptId){event(b,'START',{taskId:target.taskId,attemptId,versions:b.currentVersions});}
function reportEvidence(b,target,attemptId){event(b,'REPORT',{taskId:target.taskId,attemptId,outcome:'SUCCESS',evidenceId:target.evidenceId,failure:null,versions:b.currentVersions});}
function completeRoot(b){
 startEvidence(b,root,'a1');
 const p=createEvidence(b,root);assert.equal(p.status,'EVIDENCE_CREATED');b.evidence.push(p.evidence);
 reportEvidence(b,root,'a1');return p;
}
test('evidence creation requires a live attempt and verification requires a matching report',()=>{
 const b=evidenceFixture();
 assert.equal(createEvidence(b,root).status,'REJECTED');
 startEvidence(b,root,'a1');
 const p=createEvidence(b,root);assert.equal(p.status,'EVIDENCE_CREATED');
 assert.equal(p.evidence.binding.attemptId,'a1');assert.equal(p.evidence.binding.generation,1);
 assert.equal(p.verified,false);
 b.evidence.push(p.evidence);
 assert.equal(verifyEvidence(b,root).status,'REJECTED');
 reportEvidence(b,root,'a1');
 const v=verifyEvidence(b,root);assert.equal(v.status,'RECALCULATION_MATCH');assert.equal(v.verified,true);
 assert.equal(v.independentAlgorithm,false);assert.equal(v.authorizationGranted,false);
});
test('audit dependency runs only after the prior reported result is reproduced',()=>{
 const b=evidenceFixture();completeRoot(b);startEvidence(b,auditTarget,'a2');
 const p=createEvidence(b,auditTarget);
 assert.equal(p.status,'EVIDENCE_CREATED');
 assert.deepEqual(p.evidence.binding.dependencyEvidenceIds,['cash-proof']);
 b.evidence.push(p.evidence);reportEvidence(b,auditTarget,'a2');
 assert.equal(verifyEvidence(b,auditTarget).status,'RECALCULATION_MATCH');
});
test('a declared success without evidence never unlocks the dependent calculation',()=>{
 const b=evidenceFixture();startEvidence(b,root,'a1');reportEvidence(b,root,'a1');startEvidence(b,auditTarget,'a2');
 assert.equal(createEvidence(b,auditTarget).status,'REJECTED');
});
test('tampered financial facts or metadata invalidate the evidence chain',()=>{
 for(const mutate of [p=>{p.result.facts[0].value=999},p=>{p.binding.attemptId='wrong'},p=>{p.result.limitations=[]},p=>{p.binding.generation=2},p=>{p.result.source.engine='fake'}]){
  const b=evidenceFixture();completeRoot(b);mutate(b.evidence[0]);
  assert.equal(verifyEvidence(b,root).status,'REJECTED');
  startEvidence(b,auditTarget,'a2');assert.equal(createEvidence(b,auditTarget).status,'REJECTED');
 }
});
test('changed underlying calculation is detected even if caller reuses a revision',()=>{
 const b=evidenceFixture();completeRoot(b);
 b.bindings[0].snapshot.input.accounts[0].openingCents=20000;
 assert.equal(verifyEvidence(b,root).status,'REJECTED');
});
test('changed source revisions and revoked sessions reject previous evidence',()=>{
 const b=evidenceFixture();completeRoot(b);
 b.currentVersions.longTerm=3;assert.equal(verifyEvidence(b,root).reason,'STALE_RUN_VERSIONS');
 b.currentVersions.longTerm=2;
 b.contextState=changeAgentContext(b.contextState,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.equal(verifyEvidence(b,root).reason,'STALE_CONTEXT');
});
test('replan invalidates old generation and refuses reused evidence identifiers',()=>{
 const b=evidenceFixture();completeRoot(b);
 event(b,'REPLAN',{request:b.orchestration.initialRequest,versions:b.currentVersions});
 startEvidence(b,root,'a2');
 assert.equal(verifyEvidence(b,root).status,'REJECTED');
 assert.equal(createEvidence(b,root).reason,'EVIDENCE_ID_REUSED');
});
test('duplicate evidence references, custom serialization and mismatched access are denied',()=>{
 const b=evidenceFixture();completeRoot(b);
 b.evidence.push({...b.evidence[0],taskId:'other'});
 assert.equal(verifyEvidence(b,root).status,'REJECTED');
 b.evidence.pop();b.evidence[0].result.toJSON=()=>({});
 assert.equal(verifyEvidence(b,root).status,'REJECTED');
 delete b.evidence[0].result.toJSON;b.bindings[0].access.consent=false;
 assert.equal(verifyEvidence(b,root).status,'REJECTED');
});
test('expired and cancelled runs refuse evidence even after reports',()=>{
 const b=evidenceFixture();completeRoot(b);b.observedAt=10000;
 assert.equal(verifyEvidence(b,root).reason,'RUN_TERMINAL');
 const c=evidenceFixture();completeRoot(c);event(c,'CANCEL',{reason:'SESSION_REVOKED'});
 assert.equal(verifyEvidence(c,root).reason,'RUN_TERMINAL');
});
test('verification is reproducible without mutating the input bundle',()=>{
 const b=evidenceFixture();completeRoot(b);
 const before=JSON.stringify(b),p=verifyEvidence(b,root);
 assert.deepEqual(p,verifyEvidence(b,root));assert.equal(JSON.stringify(b),before);
 p.evidence.result.facts[0].value=0;assert.equal(verifyEvidence(b,root).status,'RECALCULATION_MATCH');
});

function exchangeFixture(){
 const b=evidenceFixture();completeRoot(b);
 const cfg={channelId:'c1',sessionId:'s1',contextRevision:1,openedOn:date,validThrough:date,participants:['finance','auditor'],routes:[{from:'finance',to:'auditor',topics:['CASH_FLOW'],types:['PROPOSE','RETRACT']}],maxMessages:10,maxFanout:1};
 let channel=createAgentChannel(user,b.contextState,cfg);
 channel=appendAgentSignal(channel,user,b.contextState,'finance',{expectedRevision:0,message:{id:'m1',sender:'finance',recipients:['auditor'],topic:'CASH_FLOW',type:'PROPOSE',signal:'REQUEST_REVIEW',replyTo:null,date}});
 const grant={owner:user,channelId:'c1',sessionId:'s1',messageId:'m1',sender:'finance',recipient:'auditor',recipientScope:'audit.read',planId:'p1',generation:1,taskId:'o1:cash',attemptId:'a1',evidenceId:'cash-proof',contextRevision:1,financialRevision:5,longTermRevision:2,factKeys:['closingCents'],validThrough:date,consent:true};
 const request={owner:user,recipient:'auditor',messageId:'m1',evidenceId:'cash-proof',asOf:date};
 return {b,channel,grant,request};
}
const exchange=f=>resolveEvidence(f.channel,f.b,f.grant,f.request);
test('reviewer receives only explicitly selected reproduced financial facts',()=>{
 const f=exchangeFixture(),p=exchange(f);
 assert.equal(p.status,'LOCAL_PROJECTION_READY');
 assert.deepEqual(p.projection.facts.map(x=>x.key),['closingCents']);
 assert.equal(p.projection.facts[0].value,5000);
 assert.equal(p.projection.independentAlgorithm,false);
 assert.equal(p.authorizationGranted,false);assert.equal(p.delivered,false);
 assert.equal(Object.hasOwn(p.projection,'snapshot'),false);
 assert.equal(Object.hasOwn(p.projection,'binding'),false);
});
test('consent is bound to recipient, message and evidence reference',()=>{
 for(const patch of [{consent:false},{recipient:'cto'},{messageId:'other'},{evidenceId:'other'},{owner:'other'}]){
  const f=exchangeFixture();Object.assign(f.grant,patch);assert.equal(exchange(f).status,'REJECTED');
 }
});
test('review scopes do not inherit source agent financial permissions',()=>{
 for(const patch of [{recipientScope:'budget.analyze'},{recipientScope:'payment.prepare'},{recipient:'finance',recipientScope:'budget.analyze'}]){
  const f=exchangeFixture();Object.assign(f.grant,patch);assert.equal(exchange(f).status,'REJECTED');
 }
});
test('evidence sender, task, generation and revisions are bound',()=>{
 for(const patch of [{sender:'cto'},{taskId:'o1:audit'},{generation:2},{attemptId:'wrong'},{financialRevision:6},{longTermRevision:3},{planId:'p2'}]){
  const f=exchangeFixture();Object.assign(f.grant,patch);assert.equal(exchange(f).status,'REJECTED');
 }
});
test('unknown or duplicate fact keys reject the entire projection',()=>{
 for(const factKeys of [['closingCents','missing'],['closingCents','closingCents'],['accounts'],[]]){
  const f=exchangeFixture();f.grant.factKeys=factKeys;const p=exchange(f);assert.equal(p.status,'REJECTED');assert.equal(p.projection,null);
 }
});
test('retracted review signals and expired grants cannot resolve evidence',()=>{
 const f=exchangeFixture();
 f.channel=appendAgentSignal(f.channel,user,f.b.contextState,'finance',{expectedRevision:1,message:{id:'m2',sender:'finance',recipients:['auditor'],topic:'CASH_FLOW',type:'RETRACT',signal:'WITHDRAW_SIGNAL',replyTo:'m1',date}});
 assert.equal(exchange(f).reason,'MESSAGE_NOT_ELIGIBLE');
 const g=exchangeFixture();g.request.asOf='2027-01-21';assert.equal(exchange(g).reason,'GRANT_EXPIRED');
});
test('tampered source evidence, changed revisions and closed session fail closed',()=>{
 const f=exchangeFixture();f.b.evidence[0].result.facts[0].value=999;
 assert.equal(exchange(f).reason,'EVIDENCE_NOT_REPRODUCED');
 const g=exchangeFixture();g.b.currentVersions.financial=6;assert.equal(exchange(g).reason,'EVIDENCE_NOT_REPRODUCED');
 const h=exchangeFixture();h.b.contextState=changeAgentContext(h.b.contextState,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.equal(exchange(h).status,'REJECTED');
});
test('projection is detached and cannot mutate source evidence or permission',()=>{
 const f=exchangeFixture(),before=JSON.stringify(f),p=exchange(f);
 p.projection.facts[0].value=1;p.projection.limitations.push('fake');
 assert.equal(JSON.stringify(f),before);assert.equal(exchange(f).projection.facts[0].value,5000);
});

const coordT0=Date.parse(date+'T00:00:00Z');
const negPolicy={maxRounds:3,maxOpen:4,maxPerAgent:2,maxUnits:15,maxDurationMs:10000};
function coordinated(){
 const b=evidenceFixture();
 const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','auditor'],openedOn:date,validThrough:date}});
 const state=createCoordinatedRun(b.orchestration.initialRequest,ctx,versions,runtimePolicy,negPolicy,coordT0);
 return {state,ctx,v:{...versions},proofs:{bindings:b.bindings,evidence:[]}};
}
function cc(f,action,actor,event,offset=f.state.revision*10+1,extra={}){
 return {action,actor,expectedRevision:f.state.revision,event:{eventId:'c'+f.state.revision,at:coordT0+offset,...event},...extra};
}
function ca(f,cmd){f.state=changeCoordinatedRun(f.state,user,f.ctx,f.v,cmd,f.proofs);return f.state}
const cv=(f,offset=f.state.lastAt-coordT0)=>readCoordinatedRun(f.state,user,f.ctx,f.v,coordT0+offset,f.proofs);
function agree(f,taskId='o1:cash',agent='finance',units=3,due=5000){
 const offerId='offer'+f.state.revision;
 ca(f,cc(f,'NEGOTIATE','cto',{action:'OFFER',actor:'cto',taskId,offerId,units,dueAt:coordT0+due}));
 ca(f,cc(f,'NEGOTIATE',agent,{action:'ACCEPT',actor:agent,taskId,offerId}));
}
function cs(f,taskId='o1:cash',attemptId='attempt1',offset){
 return ca(f,cc(f,'ORCHESTRATE','cto',{action:'START',taskId,attemptId,versions:f.v},offset));
}
function cp(f,taskId='o1:cash',evidenceId='cash-coord'){
 const p=createEvidence({owner:user,orchestration:f.state.orchestration,contextState:f.ctx,currentVersions:f.v,observedAt:f.state.lastAt,...f.proofs},{taskId,evidenceId});
 assert.equal(p.status,'EVIDENCE_CREATED');f.proofs.evidence.push(p.evidence);return p.evidence;
}
function cr(f,taskId='o1:cash',agent='finance',attemptId='attempt1',evidenceId='cash-coord'){
 return ca(f,cc(f,'ORCHESTRATE',agent,{action:'REPORT',taskId,attemptId,outcome:'SUCCESS',evidenceId,failure:null,versions:f.v}));
}
function replan(f,request=f.state.negotiation.request){
 return ca(f,cc(f,'REPLAN','cto',{action:'REPLAN',request,versions:f.v},undefined,{negotiationPolicy:negPolicy}));
}
test('coordinated run requires an agreement before a logical start',()=>{
 const f=coordinated();assert.deepEqual(cv(f).logicalStartCandidates,[]);
 assert.throws(()=>cs(f),RangeError);agree(f);
 assert.deepEqual(cv(f).logicalStartCandidates,['o1:cash']);cs(f);
 assert.equal(cv(f).tasks[0].orchestrationStatus,'ACTIVE_ATTEMPT');assert.equal(cv(f).dispatched,false);
});
test('declined and expired agreements cannot advance even if raw planner task is ready',()=>{
 const f=coordinated();ca(f,cc(f,'NEGOTIATE','cto',{action:'OFFER',actor:'cto',taskId:'o1:cash',offerId:'decline',units:3,dueAt:coordT0+5000}));
 ca(f,cc(f,'NEGOTIATE','finance',{action:'DECLINE',actor:'finance',taskId:'o1:cash',offerId:'decline',reason:'CAPACITY'}));
 assert.deepEqual(cv(f).logicalStartCandidates,[]);assert.throws(()=>cs(f),RangeError);
 const g=coordinated();agree(g,'o1:cash','finance',3,100);
 assert.deepEqual(cv(g,100).logicalStartCandidates,[]);assert.throws(()=>cs(g,'o1:cash','late',100),RangeError);
});
test('success report is atomic and requires reproduced financial evidence and correct actor',()=>{
 const f=coordinated();agree(f);cs(f);const before=JSON.stringify(f.state);
 assert.throws(()=>cr(f),RangeError);assert.equal(JSON.stringify(f.state),before);
 cp(f);assert.throws(()=>cr(f,'o1:cash','auditor'),RangeError);
 f.proofs.evidence[0].result.facts[0].value=999;assert.throws(()=>cr(f),RangeError);
 f.proofs.evidence=[];cp(f);cr(f);
 assert.deepEqual(cv(f).reproducedTaskIds,['o1:cash']);
 assert.equal(cv(f).tasks[0].recalculationMatched,true);
});
test('dependent audit requires transitive agreement and a reproduced cash result',()=>{
 const f=coordinated();agree(f,'o1:audit','auditor',2);agree(f);assert.throws(()=>cs(f,'o1:audit','audit-attempt'),RangeError);
 cs(f);cp(f);cr(f);assert.deepEqual(cv(f).logicalStartCandidates,['o1:audit']);
 f.proofs.evidence[0].result.facts[0].value=999;
 assert.deepEqual(cv(f).logicalStartCandidates,[]);assert.throws(()=>cs(f,'o1:audit','audit-attempt'),RangeError);
 f.proofs.evidence[0].result.facts[0].value=10000;
 cs(f,'o1:audit','audit-attempt');cp(f,'o1:audit','audit-coord');cr(f,'o1:audit','auditor','audit-attempt','audit-coord');
 assert.deepEqual(cv(f).reproducedTaskIds,['o1:cash','o1:audit']);
});
test('retry consumes negotiated effort rather than unlimited accepted capacity',()=>{
 const f=coordinated();agree(f);cs(f);
 ca(f,cc(f,'ORCHESTRATE','finance',{action:'REPORT',taskId:'o1:cash',attemptId:'attempt1',outcome:'FAILURE',evidenceId:null,failure:'TRANSIENT',versions:f.v}));
 assert.deepEqual(cv(f).logicalStartCandidates,[]);assert.throws(()=>cs(f,'o1:cash','attempt2'),RangeError);
 const g=coordinated();agree(g,'o1:cash','finance',6);cs(g);
 ca(g,cc(g,'ORCHESTRATE','finance',{action:'REPORT',taskId:'o1:cash',attemptId:'attempt1',outcome:'FAILURE',evidenceId:null,failure:'TRANSIENT',versions:g.v}));
 assert.deepEqual(cv(g).logicalStartCandidates,['o1:cash']);cs(g,'o1:cash','attempt2');assert.equal(cv(g).usedEstimatedUnits,6);
});
test('replan resets agreements and evidence but preserves consumed effort',()=>{
 const f=coordinated();agree(f);cs(f);cp(f);cr(f);
 const old=f.state.negotiation;replan(f);
 assert.equal(cv(f).generation,2);assert.equal(cv(f).usedEstimatedUnits,3);assert.deepEqual(cv(f).reproducedTaskIds,[]);assert.deepEqual(cv(f).logicalStartCandidates,[]);
 assert.throws(()=>readCoordinatedRun({...f.state,negotiation:old},user,f.ctx,f.v,f.state.lastAt,f.proofs),RangeError);
 agree(f);cs(f,'o1:cash','attempt2');
 assert.throws(()=>cr(f,'o1:cash','finance','attempt2'),RangeError);
});
test('changed versions require fresh negotiation and reject stale reports',()=>{
 const f=coordinated();agree(f);cs(f);f.v.financial=6;
 assert.throws(()=>cv(f),RangeError);assert.throws(()=>cr(f),RangeError);
 replan(f);assert.equal(cv(f).generation,2);assert.deepEqual(cv(f).logicalStartCandidates,[]);
 assert.throws(()=>cs(f),RangeError);
});
test('financial revision cannot roll back through a null intermediate generation',()=>{
 const f=coordinated();f.v.financial=null;replan(f);agree(f);assert.deepEqual(cv(f).logicalStartCandidates,[]);
 f.v.financial=4;assert.throws(()=>replan(f),RangeError);
});
test('revocation stops coordination and allows logical cancellation without reading evidence',()=>{
 const f=coordinated();agree(f);cs(f);
 f.ctx=changeAgentContext(f.ctx,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});f.v.context=2;
 assert.throws(()=>cv(f),RangeError);assert.throws(()=>replan(f),RangeError);
 ca(f,cc(f,'ORCHESTRATE','cto',{action:'CANCEL',reason:'SESSION_REVOKED'}));
 assert.equal(readOrchestrationForTest(f.state.orchestration,user,f.state.lastAt).status,'CANCELLED');
});
test('pause prevents starts and resume restores only eligible negotiated candidates',()=>{
 const f=coordinated();agree(f);ca(f,cc(f,'ORCHESTRATE','cto',{action:'PAUSE',reason:'USER_PAUSED'}));
 assert.deepEqual(cv(f).logicalStartCandidates,[]);assert.throws(()=>cs(f),RangeError);
 ca(f,cc(f,'ORCHESTRATE','cto',{action:'RESUME',versions:f.v}));assert.deepEqual(cv(f).logicalStartCandidates,['o1:cash']);
});
test('coordinator may explicitly reduce review depth after refusal but must renegotiate',()=>{
 const f=coordinated();agree(f);const next={...f.state.negotiation.request,depth:'STANDARD'};
 replan(f,next);assert.equal(cv(f).tasks.length,1);assert.deepEqual(cv(f).logicalStartCandidates,[]);
 assert.throws(()=>cs(f),RangeError);agree(f);assert.deepEqual(cv(f).logicalStartCandidates,['o1:cash']);
});
test('stale coordination commands, same-time replan and foreign actors are refused',()=>{
 const f=coordinated();const old=cc(f,'NEGOTIATE','cto',{action:'OFFER',actor:'cto',taskId:'o1:cash',offerId:'x',units:3,dueAt:coordT0+5000});
 ca(f,old);assert.throws(()=>ca(f,old),RangeError);
 assert.throws(()=>ca(f,cc(f,'REPLAN','cto',{action:'REPLAN',request:f.state.negotiation.request,versions:f.v},f.state.lastAt-coordT0,{negotiationPolicy:negPolicy})),RangeError);
 assert.throws(()=>ca(f,cc(f,'ORCHESTRATE','auditor',{action:'CANCEL',reason:'USER_CANCELLED'})),RangeError);
});

function investigation(complete=true){
 const f=coordinated();agree(f);agree(f,'o1:audit','auditor',2);cs(f);
 if(complete){cp(f);cr(f);cs(f,'o1:audit','audit-attempt');cp(f,'o1:audit','audit-coord');cr(f,'o1:audit','auditor','audit-attempt','audit-coord');}
 const config={caseId:'case1',planId:'p1',sessionId:'s1',objectiveId:'o1',maxDurationMs:2000,hypotheses:[
 {id:'h1',agentId:'finance',taskId:'o1:cash',toolId:'CASH_FLOW_PROJECTION',factKey:'closingCents',unit:'BRL_CENTS',operator:'LT',threshold:6000},
 {id:'h2',agentId:'finance',taskId:'o1:cash',toolId:'CASH_FLOW_PROJECTION',factKey:'closingCents',unit:'BRL_CENTS',operator:'GTE',threshold:6000},
 {id:'h3',agentId:'auditor',taskId:'o1:audit',toolId:'FINANCIAL_AUDIT',factKey:'reviewRequiredCount',unit:'COUNT',operator:'GT',threshold:0}]};
 f.caseAt=f.state.lastAt;f.config=config;f.case=createInvestigationCase(user,config,ib(f),f.caseAt);return f;
}
function ib(f,at=f.caseAt){return {owner:user,orchestration:f.state.orchestration,contextState:f.ctx,currentVersions:f.v,observedAt:at,...f.proofs}}
function ie(f,action,actor,fields={},at=f.caseAt+1){const next=changeInvestigationCase(f.case,user,ib(f,at),{expectedRevision:f.case.revision,event:{action,actor,eventId:'i'+f.case.revision,at,...fields}});f.case=next;f.caseAt=at;return next;}
const iv=(f,actor='cto',at=f.caseAt)=>readInvestigationCase(f.case,user,ib(f,at),actor,at);
function il(f,hypothesisId='h1',evidenceId='cash-coord',actor='finance'){return ie(f,'LINK',actor,{hypothesisId,evidenceId});}
function ilAll(f){il(f);il(f,'h2');il(f,'h3','audit-coord','auditor');}
test('investigation opens with distinct untested hypotheses and no causal conclusion',()=>{
 const f=investigation();const v=iv(f);
 assert.equal(v.status,'OPEN');assert.ok(v.hypotheses.every(h=>h.status==='UNTESTED'));
 assert.equal(v.causalityEstablished,false);assert.equal(v.reviewReady,false);
 assert.throws(()=>createInvestigationCase(user,{...f.config,hypotheses:[f.config.hypotheses[0],{...f.config.hypotheses[0],id:'duplicate'}]},ib(f),f.caseAt),RangeError);
});
test('reproduced cash and audit evidence evaluate competing predicates without selecting a cause',()=>{
 const f=investigation();ilAll(f);const v=iv(f);
 assert.deepEqual(v.hypotheses.map(h=>h.status),['PREDICATE_SUPPORTED','PREDICATE_NOT_SUPPORTED','PREDICATE_NOT_SUPPORTED']);
 assert.equal(v.reviewReady,true);assert.equal(v.independentAlgorithm,false);
 ie(f,'CLOSE','cto',{outcome:'REVIEWED'});assert.equal(iv(f).status,'CLOSED_REVIEWED');
});
test('missing result and mismatched evidence cannot be linked',()=>{
 const f=investigation(false);assert.throws(()=>il(f),RangeError);
 const g=investigation();assert.throws(()=>il(g,'h1','audit-coord'),RangeError);
 il(g);assert.throws(()=>il(g),RangeError);
});
test('unresolved gap blocks review; declared resolution still requires evidence',()=>{
 const f=investigation();ilAll(f);ie(f,'GAP','finance',{hypothesisId:'h1',gapId:'gap1',reason:'MISSING_RECORDS'});
 assert.equal(iv(f).hypotheses[0].status,'INSUFFICIENT');
 assert.throws(()=>ie(f,'CLOSE','cto',{outcome:'REVIEWED'}),RangeError);
 ie(f,'RESOLVE_GAP','finance',{hypothesisId:'h1',gapId:'gap1'});
 assert.equal(iv(f).reviewReady,true);
 ie(f,'UNLINK','finance',{hypothesisId:'h1',evidenceId:'cash-coord'});
 assert.equal(iv(f).hypotheses[0].status,'UNTESTED');assert.equal(iv(f).reviewReady,false);
});
test('inconclusive closure is allowed and cannot pretend to be reviewed',()=>{
 const f=investigation();ie(f,'CLOSE','cto',{outcome:'INCONCLUSIVE'});
 assert.equal(iv(f).status,'CLOSED_INCONCLUSIVE');assert.throws(()=>il(f),RangeError);
});
test('tampered or absent evidence invalidates an already reviewed case',()=>{
 const f=investigation();ilAll(f);ie(f,'CLOSE','cto',{outcome:'REVIEWED'});
 f.proofs.evidence[0].result.facts[0].value=999;
 assert.equal(iv(f).status,'REVIEW_INVALIDATED');assert.equal(iv(f).hypotheses[0].status,'INSUFFICIENT');
});
test('specialist sees only own predicates and cannot change another specialist hypothesis',()=>{
 const f=investigation();ilAll(f);
 assert.equal(iv(f,'finance').hypotheses.length,2);assert.equal(iv(f,'auditor').hypotheses.length,1);
 assert.equal(iv(f,'finance').reviewReady,false);
 assert.throws(()=>iv(f,'goals'),RangeError);
 assert.throws(()=>ie(f,'GAP','finance',{hypothesisId:'h3',gapId:'foreign',reason:'MISSING_RECORDS'}),RangeError);
 assert.throws(()=>ie(f,'CLOSE','finance',{outcome:'REVIEWED'}),RangeError);
 assert.equal(Object.hasOwn(iv(f,'finance').hypotheses[0],'facts'),false);
});
test('explicit replan reopens case with new generation and clears prior links and gaps',()=>{
 const f=investigation();ilAll(f);ie(f,'CLOSE','cto',{outcome:'REVIEWED'});
 f.state=changeCoordinatedRun(f.state,user,f.ctx,f.v,cc(f,'REPLAN','cto',{action:'REPLAN',request:f.state.negotiation.request,versions:f.v},f.caseAt-coordT0+10,{negotiationPolicy:negPolicy}),f.proofs);
 f.caseAt=f.state.lastAt;
 assert.throws(()=>iv(f),RangeError);
 ie(f,'REOPEN','cto',{epoch:{generation:2,versions:f.v,at:f.caseAt}},f.caseAt);
 assert.equal(iv(f).generation,2);assert.ok(iv(f).hypotheses.every(h=>h.status==='UNTESTED'));
 assert.throws(()=>il(f),RangeError);
});
test('expired or revoked source, changed revision and stale case command fail closed',()=>{
 const f=investigation();assert.equal(iv(f,'cto',f.caseAt+2000).status,'EXPIRED');
 assert.throws(()=>ie(f,'CLOSE','cto',{outcome:'INCONCLUSIVE'},f.caseAt+2000),RangeError);
 const g=investigation();g.v.financial=6;assert.throws(()=>iv(g),RangeError);
 const h=investigation();h.ctx=changeAgentContext(h.ctx,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>iv(h),RangeError);
 const j=investigation();il(j);assert.throws(()=>changeInvestigationCase(j.case,user,ib(j),{expectedRevision:0,event:{action:'CLOSE',actor:'cto',eventId:'stale',at:j.caseAt,outcome:'INCONCLUSIVE'}}),RangeError);
});
test('wrong tool assignment, unit mismatch and malformed history are rejected',()=>{
 const f=investigation();
 const bad={...f.config,hypotheses:f.config.hypotheses.map((h,i)=>i===0?{...h,toolId:'CARD_REVIEW'}:h)};
 assert.throws(()=>createInvestigationCase(user,bad,ib(f),f.caseAt),RangeError);
 const unit={...f.config,hypotheses:f.config.hypotheses.map((h,i)=>i===0?{...h,unit:'COUNT'}:h)};
 f.case=createInvestigationCase(user,unit,ib(f),f.caseAt);assert.throws(()=>il(f),RangeError);
 const g=investigation();il(g);const v=iv(g);v.hypotheses[0].predicate.threshold=0;assert.equal(iv(g).hypotheses[0].predicate.threshold,6000);
 assert.throws(()=>readInvestigationCase({...g.case,events:[{...g.case.events[0],actor:'auditor'}]},user,ib(g),'cto',g.caseAt),RangeError);
});

function quantitative(rightTool='CASH_FLOW_PROJECTION',patch=()=>{},leftTool='CASH_FLOW_PROJECTION'){
 const l=fixture(leftTool),r=fixture(rightTool);
 patch(r);
 const rightTask=r.q.taskId.replace('o1:','o2:');
 const plan={...l.plan,depth:'STANDARD',objectives:[l.plan.objectives[0],{...r.plan.objectives[0],id:'o2'}]};
 const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:[...new Set(['cto',definitions[leftTool][1],definitions[rightTool][1]])],openedOn:date,validThrough:date}});
 const b={owner:user,orchestration:createOrchestration(plan,versions,runtimePolicy,0),contextState:ctx,currentVersions:{...versions},observedAt:100,bindings:[
 {taskId:l.q.taskId,snapshot:l.snapshot,request:l.q,access:l.access},
 {taskId:rightTask,snapshot:r.snapshot,request:{...r.q,taskId:rightTask},access:{...r.access,taskId:rightTask}}],evidence:[]};
 const left={taskId:l.q.taskId,evidenceId:'left-proof'},right={taskId:rightTask,evidenceId:'right-proof'};
 for(const [i,t] of [left,right].entries()){startEvidence(b,t,'quant'+i);const proof=createEvidence(b,t);assert.equal(proof.status,'EVIDENCE_CREATED');b.evidence.push(proof.evidence);reportEvidence(b,t,'quant'+i);}
 return {b,left,right};
}
function compareQuant(f,leftKey='closingCents',rightKey=leftKey,grantPatch={}){
 const request={owner:user,actor:'cto',left:{...f.left,factKey:leftKey},right:{...f.right,factKey:rightKey}};
 const grant={...request,sessionId:'s1',planId:'p1',generation:1,contextRevision:1,longTermRevision:2,financialRevision:5,observedAt:f.b.observedAt,consent:true,...grantPatch};
 return reconcileQuant(f.b,request,grant);
}
test('quantitative reconciliation reproduces identical same-engine facts without claiming independence',()=>{
 const f=quantitative(),v=compareQuant(f);
 assert.equal(v.status,'REPRODUCED_AGREEMENT');assert.equal(v.left.value,5000);assert.equal(v.right.value,5000);
 assert.equal(v.delta,0);assert.equal(v.chosenResult,null);assert.equal(v.independentAlgorithm,false);assert.equal(v.authorizationGranted,false);
});
test('different ledger inputs are reported as scenario differences even at equal snapshot revision',()=>{
 const f=quantitative('CASH_FLOW_PROJECTION',r=>{r.snapshot.input.accounts[0].openingCents=20000});
 const v=compareQuant(f);assert.equal(v.status,'SCENARIO_DIFFERENCE');assert.equal(v.delta,10000);
 assert.deepEqual(v.changedInputFields,['accounts']);assert.equal(v.left.financialRevision,v.right.financialRevision);assert.equal(v.chosenResult,null);
});
test('different inputs do not become agreement merely because the selected number is equal',()=>{
 const f=quantitative('CASH_FLOW_PROJECTION',r=>{r.snapshot.input.includeGoalPlan=false;r.snapshot.input.reservations=[]});
 const v=compareQuant(f,'openingCents');assert.equal(v.delta,0);assert.equal(v.status,'SCENARIO_DIFFERENCE');assert.deepEqual(v.changedInputFields,['reservations']);
});
test('different projection horizons block direct comparison',()=>{
 const f=quantitative('CASH_FLOW_PROJECTION',r=>{r.snapshot.input.cashFlowDays=30});
 const v=compareQuant(f);assert.equal(v.reason,'PERIOD_MISMATCH');assert.equal(v.status,'INCOMPARABLE');assert.equal(v.delta,null);
});
test('different numeric units cannot be subtracted',()=>{
 const f=quantitative(),v=compareQuant(f,'closingCents','unresolvedCount');
 assert.equal(v.reason,'UNIT_MISMATCH');assert.equal(v.delta,null);assert.equal(v.left.currency,'BRL');assert.equal(v.right.currency,null);
});
test('same currency does not make unrelated financial metrics comparable',()=>{
 const f=quantitative(),v=compareQuant(f,'openingCents','closingCents');
 assert.equal(v.reason,'METRIC_OR_SUBJECT_MISMATCH');assert.equal(v.delta,null);
});
test('different confirmed card subjects cannot be compared as one card balance',()=>{
 const f=quantitative('CARD_REVIEW',r=>{r.plan.objectives[0].parameters.cardId.value='other'},'CARD_REVIEW');
 const v=compareQuant(f,'outstandingCents');
 assert.equal(v.reason,'METRIC_OR_SUBJECT_MISMATCH');assert.equal(v.delta,null);
});
test('tampered evidence and invalid numeric facts fail without disclosing numeric output',()=>{
 const f=quantitative();f.b.evidence[1].result.facts[0].value=999;
 const v=compareQuant(f);assert.equal(v.status,'EVIDENCE_UNAVAILABLE');assert.equal(v.left,null);assert.equal(v.right,null);
 const g=quantitative();assert.equal(compareQuant(g,'nonexistent').reason,'NUMERIC_FACT_REQUIRED');
 assert.equal(compareQuant(g,'firstUnreservedDeficitDate').reason,'NUMERIC_FACT_REQUIRED');
});
test('comparison binds explicit consent, exact facts, observation and revisions',()=>{
 const f=quantitative();
 for(const patch of [{consent:false},{left:{...f.left,factKey:'openingCents'}},{observedAt:99},{generation:2},{financialRevision:4},{actor:'finance'}])assert.throws(()=>compareQuant(f,'closingCents','closingCents',patch),RangeError);
});
test('revoked session and stale financial source prevent comparison',()=>{
 const f=quantitative();f.b.currentVersions.financial=6;assert.equal(compareQuant(f).status,'EVIDENCE_UNAVAILABLE');
 const g=quantitative();g.b.contextState=changeAgentContext(g.b.contextState,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});assert.equal(compareQuant(g).status,'EVIDENCE_UNAVAILABLE');
});
test('comparison does not mutate evidence and returns detached numeric projections',()=>{
 const f=quantitative(),before=JSON.stringify(f),v=compareQuant(f);v.left.value=999;v.changedInputFields.push('fake');
 assert.equal(JSON.stringify(f),before);assert.equal(compareQuant(f).left.value,5000);
});

function epistemic(){
 const f=quantitative();
 f.registry=createEpistemicRegistry(user,f.b,{registryId:'knowledge1',maxDurationMs:1000},f.b.observedAt);
 return f;
}
function atomic(f,patch={}){
 const p=f.b.evidence[0],source=p.result.source;
 return {id:'claim1',kind:'ASSERTION',taskId:p.taskId,toolId:p.result.toolId,factKey:'closingCents',unit:'BRL_CENTS',value:5000,asOf:p.binding.asOf,endInclusive:source.endInclusive,selector:source.selector,validThrough:1000,premiseIds:[],recipients:['cto'],...patch};
}
function ee(f,action,fields={},actor='finance',at=f.b.observedAt+1){
 const bundle={...f.b,observedAt:at};
 const next=changeEpistemicRegistry(f.registry,user,bundle,{expectedRevision:f.registry.revision,event:{action,eventId:'k'+f.registry.revision,actor,at,...fields}});
 f.registry=next;f.b=bundle;return next;
}
const declare=(f,patch={},actor='finance')=>ee(f,'DECLARE',{claim:atomic(f,patch)},actor);
const elink=(f,claimId='claim1',evidenceId='left-proof')=>ee(f,'LINK',{claimId,evidenceId});
const er=(f,actor='cto',at=f.b.observedAt)=>readEpistemicRegistry(f.registry,user,{...f.b,observedAt:at},actor,at);
test('declared claim is not a reproduced fact until its exact source is linked',()=>{
 const f=epistemic();declare(f);assert.equal(er(f).claims[0].status,'DECLARED_ASSERTION');
 assert.equal(er(f).claims[0].usableAsReproducedClaim,false);elink(f);
 const c=er(f).claims[0];assert.equal(c.status,'REPRODUCED_SUPPORT');assert.equal(c.usableAsReproducedClaim,true);
 assert.equal(c.source.sourceField,'closingCents');assert.equal(c.source.financialRevision,5);assert.deepEqual(c.support,['left-proof']);
 assert.equal(er(f).independentAlgorithm,false);assert.equal(er(f).bankVerified,false);
});
test('reproduced contradiction preserves the declared value and source without choosing a new value',()=>{
 const f=epistemic();declare(f,{value:7200});elink(f);
 const c=er(f).claims[0];assert.equal(c.value,7200);assert.equal(c.status,'REPRODUCED_CONTRADICTION');assert.deepEqual(c.contradiction,['left-proof']);assert.equal(c.usableAsReproducedClaim,false);
});
test('unknown, hypothesis and assumption are distinct from zero or confirmed facts',()=>{
 const f=epistemic();declare(f,{kind:'UNKNOWN',value:null});
 declare(f,{id:'h',kind:'HYPOTHESIS',value:0});declare(f,{id:'a',kind:'ASSUMPTION'});
 assert.deepEqual(er(f).claims.map(c=>c.status),['UNKNOWN','DECLARED_HYPOTHESIS','DECLARED_ASSUMPTION']);
 assert.throws(()=>elink(f),RangeError);assert.equal(er(f).claims[0].value,null);
});
test('null engine result remains unknown even when a valid evidence link exists',()=>{
 const f=epistemic();declare(f,{factKey:'firstUnreservedDeficitDate',unit:'DATE',value:date});elink(f);
 assert.equal(er(f).claims[0].status,'SOURCE_VALUE_UNKNOWN');assert.equal(er(f).claims[0].usableAsReproducedClaim,false);
});
test('incompatible units, source coordinates and foreign task references reject links',()=>{
 for(const patch of [{unit:'COUNT'},{endInclusive:null},{selector:'other'},{factKey:'nonexistent'}]){
  const f=epistemic();declare(f,patch);assert.throws(()=>elink(f),RangeError);
 }
 const f=epistemic();declare(f);assert.throws(()=>elink(f,'claim1','right-proof'),RangeError);
});
test('only task specialist may declare, link or retract their claims',()=>{
 const f=epistemic();assert.throws(()=>declare(f,{},'cto'),RangeError);declare(f);
 assert.throws(()=>ee(f,'LINK',{claimId:'claim1',evidenceId:'left-proof'},'cto'),RangeError);
 assert.throws(()=>ee(f,'RETRACT',{claimId:'claim1',reason:'ERROR'},'cto'),RangeError);
 elink(f);ee(f,'RETRACT',{claimId:'claim1',reason:'ERROR'});
 assert.equal(er(f).claims[0].status,'RETRACTED');assert.equal(er(f).claims[0].usableAsReproducedClaim,false);
});
test('premises must be earlier and visible to every recipient',()=>{
 const f=epistemic();declare(f,{recipients:[]});assert.deepEqual(er(f).claims,[]);
 assert.throws(()=>declare(f,{id:'child',premiseIds:['claim1']}),RangeError);
 assert.throws(()=>declare(f,{id:'child',premiseIds:['child'],recipients:[]}),RangeError);
 declare(f,{id:'child',premiseIds:['claim1'],recipients:[]});
 assert.equal(er(f,'finance').claims.length,2);assert.deepEqual(er(f,'finance').claims[1].unsupportedPremiseIds,['claim1']);
});
test('reproduced child cannot be treated as usable if declared premise lacks support',()=>{
 const f=epistemic();declare(f,{kind:'ASSUMPTION'});declare(f,{id:'child',premiseIds:['claim1']});elink(f,'child');
 assert.equal(er(f).claims[1].status,'REPRODUCED_SUPPORT');assert.equal(er(f).claims[1].usableAsReproducedClaim,false);
 elink(f);assert.equal(er(f).claims[1].usableAsReproducedClaim,true);
});
test('declaration disagreements require identical task and semantic coordinates',()=>{
 const f=epistemic();declare(f);declare(f,{id:'c2',value:8000});declare(f,{id:'c3',taskId:'o2:cash',value:8000});
 declare(f,{id:'c4',factKey:'openingCents',value:10000});declare(f,{id:'unknown',kind:'UNKNOWN',value:null});
 assert.deepEqual(er(f).disagreements,[{leftId:'claim1',rightId:'c2',type:'DECLARED_VALUE_DISAGREEMENT'}]);
});
test('tampering, claim expiry and stale source revisions prevent usable claims',()=>{
 const f=epistemic();declare(f,{validThrough:200});elink(f);
 assert.equal(er(f,'cto',200).claims[0].status,'EXPIRED');
 f.b.evidence[0].result.facts[0].value=999;
 assert.equal(er(f).claims[0].status,'SOURCE_UNAVAILABLE');
 f.b.currentVersions.financial=6;assert.throws(()=>er(f),RangeError);
});
test('invalid data, duplicate IDs and revoked context fail closed',()=>{
 const f=epistemic();for(const patch of [{value:1.5},{kind:'UNKNOWN',value:0},{unit:'COUNT',value:-1},{asOf:'2027-01-21'},{recipients:['goals']},{validThrough:100000},{toolId:'CARD_REVIEW'}])assert.throws(()=>declare(f,patch),RangeError);
 declare(f);assert.throws(()=>declare(f),RangeError);
 assert.throws(()=>er(f,'goals'),RangeError);
 f.b.contextState=changeAgentContext(f.b.contextState,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});assert.throws(()=>er(f),RangeError);
});
test('journal replay and detached views prevent malformed or accidental mutation',()=>{
 const f=epistemic();declare(f);elink(f);const v=er(f);v.claims[0].premiseIds.push('fake');v.claims[0].source.engine='fake';
 assert.deepEqual(er(f).claims[0].premiseIds,[]);assert.equal(er(f).claims[0].source.engine,'financial-advanced-cash-flow-v1');
 assert.throws(()=>readEpistemicRegistry({...f.registry,events:[{...f.registry.events[0],actor:'cto'},f.registry.events[1]]},user,f.b,'cto',f.b.observedAt),RangeError);
 assert.throws(()=>changeEpistemicRegistry(f.registry,user,f.b,{expectedRevision:0,event:{action:'RETRACT',eventId:'stale',actor:'finance',at:f.b.observedAt,claimId:'claim1',reason:'ERROR'}}),RangeError);
});


// AI-05.4E adjacent-generation regression fixtures.
function transitionFixture(){
 const f=epistemic();
 declare(f);elink(f);
 declare(f,{id:'independent',taskId:'o2:cash'});elink(f,'independent','right-proof');
 declare(f,{id:'derived',taskId:'o2:cash',premiseIds:['claim1']});elink(f,'derived','right-proof');
 return f;
}
function nextKnowledge(f,mutate=()=>{},skip=[]){
 const b=structuredClone(f.b);
 b.currentVersions.financial++;
 for(const row of b.bindings){row.snapshot.revision=b.currentVersions.financial;row.request.expectedSnapshotRevision=b.currentVersions.financial;row.access.snapshotRevision=b.currentVersions.financial;}
 mutate(b);
 b.evidence=[];
 function nextEvent(action,fields){
  const s=b.orchestration;
  b.observedAt++;
  b.orchestration=changeOrchestration(s,user,{expectedRevision:s.revision,event:{action,eventId:'next'+s.revision,at:b.observedAt,...fields}});
 }
 nextEvent('REPLAN',{request:b.orchestration.initialRequest,versions:b.currentVersions});
 for(const [i,row] of b.bindings.entries()){
  if(skip.includes(row.taskId))continue;
  const attemptId='nextAttempt'+i,target={taskId:row.taskId,evidenceId:'nextProof'+i};
  nextEvent('START',{taskId:row.taskId,attemptId,versions:b.currentVersions});
  const p=createEvidence(b,target);assert.equal(p.status,'EVIDENCE_CREATED');b.evidence.push(p.evidence);
  nextEvent('REPORT',{taskId:row.taskId,attemptId,outcome:'SUCCESS',evidenceId:target.evidenceId,failure:null,versions:b.currentVersions});
 }
 return b;
}
const kt=(f,b,actor='cto')=>readEpistemicTransition(f.registry,user,f.b,b,actor,b.observedAt);
test('transition preserves only freshly reproduced unchanged projections across financial revisions',()=>{
 const f=transitionFixture(),b=nextKnowledge(f),v=kt(f,b);
 assert.equal(v.fromGeneration,1);assert.equal(v.toGeneration,2);assert.equal(v.financialRevision,6);
 assert.deepEqual(v.claims.map(c=>c.status),['PRESERVED','PRESERVED','PRESERVED']);
 assert.deepEqual(v.claims.map(c=>c.currentEvidenceId),['nextProof0','nextProof1','nextProof1']);
 assert.equal(v.preservedCount,3);assert.equal(v.persisted,false);assert.equal(v.bankVerified,false);
});
test('changed source reopens its conclusion and propagates through claim premises, not independent projections',()=>{
 const f=transitionFixture(),b=nextKnowledge(f,b=>{b.bindings[0].snapshot.input.accounts[0].openingCents=20000});
 const v=kt(f,b);
 assert.deepEqual(v.claims.map(c=>c.status),['REOPEN_REQUIRED','PRESERVED','REOPEN_REQUIRED']);
 assert.deepEqual(v.claims.map(c=>c.reason),['SOURCE_CHANGED','CURRENT_PROOF_REPRODUCED','CLAIM_DEPENDENCY_CHANGED']);
 assert.deepEqual(v.claims[2].blockedPremiseIds,['claim1']);
 assert.equal(v.claims[0].currentEvidenceId,null);assert.equal(v.claims[2].usableAsReproducedClaim,false);
});
test('identical selected output cannot conceal a changed input projection',()=>{
 const f=transitionFixture(),b=nextKnowledge(f,b=>{b.bindings[0].snapshot.input.reservations=[]});
 assert.equal(b.evidence[0].result.facts.find(x=>x.key==='closingCents').value,5000);
 assert.equal(kt(f,b).claims[0].reason,'SOURCE_CHANGED');
});
test('unreported or tampered current proof cannot preserve historical knowledge',()=>{
 const f=transitionFixture(),b=nextKnowledge(f,()=>{},['o1:cash']);
 assert.equal(kt(f,b).claims[0].reason,'CURRENT_EVIDENCE_UNAVAILABLE');
 assert.equal(kt(f,b).claims[1].status,'PRESERVED');
 const g=nextKnowledge(f);g.evidence[0].result.facts[0].value=999;
 assert.equal(kt(f,g).claims[0].status,'REOPEN_REQUIRED');assert.equal(kt(f,g).claims[1].status,'PRESERVED');
});
test('unsupported historical declaration cannot be promoted by a fresh matching task proof',()=>{
 const f=transitionFixture();declare(f,{id:'unsupported'});
 const v=kt(f,nextKnowledge(f));
 assert.equal(v.claims[3].reason,'DECLARED_ASSERTION');assert.equal(v.claims[3].usableAsReproducedClaim,false);
});
test('expired and retracted claims cannot be resurrected by fresh evidence',()=>{
 const f=transitionFixture();declare(f,{id:'short',validThrough:f.b.observedAt+3});elink(f,'short');
 declare(f,{id:'withdrawn'});elink(f,'withdrawn');ee(f,'RETRACT',{claimId:'withdrawn',reason:'ERROR'});
 const v=kt(f,nextKnowledge(f));
 assert.deepEqual(v.claims.slice(3).map(c=>c.status),['EXPIRED','RETRACTED']);
});
test('transition respects private claim audience and returns detached metadata only',()=>{
 const f=transitionFixture();declare(f,{id:'private',recipients:[]});elink(f,'private');
 const b=nextKnowledge(f),before=JSON.stringify({f,b}),v=kt(f,b);
 assert.equal(v.claims.some(c=>c.claimId==='private'),false);
 assert.equal(kt(f,b,'finance').claims.some(c=>c.claimId==='private'),true);
 assert.throws(()=>kt(f,b,'auditor'),RangeError);
 v.claims[2].blockedPremiseIds.push('fake');
 assert.equal(JSON.stringify({f,b}),before);
});
test('transition refuses unrelated histories, stale observations and revoked context',()=>{
 const f=transitionFixture(),b=nextKnowledge(f);
 assert.throws(()=>kt(f,f.b),RangeError);
 assert.throws(()=>readEpistemicTransition(f.registry,user,f.b,b,'cto',b.observedAt-1),RangeError);
 const g=structuredClone(b);g.orchestration.events[0].eventId='unrelated';assert.throws(()=>kt(f,g),RangeError);
 const h=structuredClone(b);h.contextState=changeAgentContext(h.contextState,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>kt(f,h),RangeError);
});
test('legacy registry API remains bound to the original generation',()=>{
 const f=transitionFixture(),b=nextKnowledge(f);
 assert.throws(()=>readEpistemicRegistry(f.registry,user,b,'cto',b.observedAt),RangeError);
 assert.equal(er(f).claims.every(c=>c.usableAsReproducedClaim),true);
});

test('retracted premise propagates across generations without invalidating independent claims',()=>{
 const f=transitionFixture();ee(f,'RETRACT',{claimId:'claim1',reason:'REVISED_POSITION'});
 const v=kt(f,nextKnowledge(f));
 assert.deepEqual(v.claims.map(c=>c.status),['RETRACTED','PRESERVED','REOPEN_REQUIRED']);
 assert.equal(v.claims[2].reason,'CLAIM_DEPENDENCY_CHANGED');
 assert.deepEqual(v.claims[2].blockedPremiseIds,['claim1']);
 assert.equal(v.claims[2].currentEvidenceId,null);
});
test('missing historical proof cannot be repaired by a new successful report',()=>{
 const f=transitionFixture(),b=nextKnowledge(f);
 f.b.evidence=f.b.evidence.filter(p=>p.taskId!=='o1:cash');
 const v=kt(f,b);
 assert.deepEqual(v.claims.map(c=>c.status),['REOPEN_REQUIRED','PRESERVED','REOPEN_REQUIRED']);
 assert.equal(v.claims[0].reason,'SOURCE_UNAVAILABLE');
 assert.equal(v.claims[2].reason,'CLAIM_DEPENDENCY_CHANGED');
});
test('transitive claim dependencies reopen even when their own projection is unchanged',()=>{
 const f=transitionFixture();
 declare(f,{id:'downstream',taskId:'o2:cash',premiseIds:['derived']});elink(f,'downstream','right-proof');
 const v=kt(f,nextKnowledge(f,b=>{b.bindings[0].snapshot.input.accounts[0].openingCents=20000}));
 assert.deepEqual(v.claims.map(c=>c.status),['REOPEN_REQUIRED','PRESERVED','REOPEN_REQUIRED','REOPEN_REQUIRED']);
 assert.deepEqual(v.claims[3].blockedPremiseIds,['derived']);
 assert.equal(v.claims[3].usableAsReproducedClaim,false);
});

const reconstruction=(f,b,actor='cto')=>planEpistemicReconstruction(f.registry,user,f.b,b,actor,b.observedAt);
test('reconstruction does not propose work for freshly preserved claims',()=>{
 const f=transitionFixture(),v=reconstruction(f,nextKnowledge(f));
 assert.equal(v.preserved.length,3);assert.equal(v.proposedCount,0);assert.deepEqual(v.waves,[]);
 assert.equal(v.executed,false);assert.equal(v.scheduled,false);assert.equal(v.authorizationGranted,false);
});
test('reconstruction orders affected claims in waves and retains independent proof',()=>{
 const f=transitionFixture();declare(f,{id:'last',taskId:'o2:cash',premiseIds:['derived']});elink(f,'last','right-proof');
 const v=reconstruction(f,nextKnowledge(f,b=>{b.bindings[0].snapshot.input.accounts[0].openingCents=20000}));
 assert.deepEqual(v.waves.map(w=>w.items.map(i=>i.claimId)),[['claim1'],['derived'],['last']]);
 assert.deepEqual(v.waves[1].items[0].prerequisiteClaimIds,['claim1']);
 assert.equal(v.preserved[0].claimId,'independent');assert.equal(v.preserved[0].currentEvidenceId,'nextProof1');
 assert.equal(v.proposedCount,3);assert.equal(v.waves[0].items[0].agentId,'finance');
 assert.equal(v.waves[2].items[0].freshEvidenceRequired,true);assert.equal(v.waves[2].items[0].usableAsReproducedClaim,false);
});
test('retracted premise blocks descendants rather than proposing automatic resurrection',()=>{
 const f=transitionFixture();declare(f,{id:'last',taskId:'o2:cash',premiseIds:['derived']});elink(f,'last','right-proof');
 ee(f,'RETRACT',{claimId:'claim1',reason:'ERROR'});
 const v=reconstruction(f,nextKnowledge(f));
 assert.deepEqual(v.terminal.map(i=>i.claimId),['claim1']);
 assert.deepEqual(v.blocked.map(i=>i.claimId),['derived','last']);
 assert.equal(v.blocked[1].blockReason,'PREMISE_REPLACEMENT_REQUIRED');assert.deepEqual(v.waves,[]);
});
test('unlinked historical assertion requires new investigation rather than inherited support',()=>{
 const f=transitionFixture();declare(f,{id:'unlinked'});
 const v=reconstruction(f,nextKnowledge(f));
 assert.equal(v.proposedCount,1);assert.equal(v.waves[0].items[0].claimId,'unlinked');
 assert.equal(v.waves[0].items[0].reason,'DECLARED_ASSERTION');
});
test('reconstruction preserves audience boundaries and rejects invalid transition',()=>{
 const f=transitionFixture();declare(f,{id:'private',recipients:[]});
 const b=nextKnowledge(f),before=JSON.stringify({f,b}),v=reconstruction(f,b);
 assert.equal(v.proposedCount,0);assert.equal(reconstruction(f,b,'finance').proposedCount,1);
 assert.throws(()=>reconstruction(f,b,'auditor'),RangeError);assert.throws(()=>reconstruction(f,f.b),RangeError);
 v.preserved[0].currentEvidenceId='fake';assert.equal(JSON.stringify({f,b}),before);
});
test('reconstruction exposes only current verified premise references in advisory work',()=>{
 const f=transitionFixture();declare(f,{id:'mixed',taskId:'o2:cash',premiseIds:['independent','claim1']});
 const v=reconstruction(f,nextKnowledge(f,b=>{b.bindings[0].snapshot.input.accounts[0].openingCents=20000}));
 const item=v.waves[1].items.find(i=>i.claimId==='mixed');
 assert.deepEqual(item.preservedPremiseIds,['independent']);assert.deepEqual(item.prerequisiteClaimIds,['claim1']);
 assert.equal(Object.hasOwn(item,'value'),false);assert.equal(Object.hasOwn(item,'currentEvidenceId'),false);
});

function lifecycleFixture(mutate=b=>{b.bindings[0].snapshot.input.accounts[0].openingCents=20000}){
 const prior=transitionFixture(),b=nextKnowledge(prior,mutate);
 const fresh={...prior,b,registry:createEpistemicRegistry(user,b,{registryId:'knowledge2',maxDurationMs:1000},b.observedAt)};
 return {prior,fresh,lineage:[]};
}
function replacement(f,priorClaimId,newClaimId,patch={},evidenceId=null){
 declare(f.fresh,{id:newClaimId,...patch});
 if(evidenceId)elink(f.fresh,newClaimId,evidenceId);
 f.lineage.push({priorClaimId,newClaimId});
}
const lc=(f,actor='cto')=>readEpistemicReconstructionLifecycle(f.prior.registry,user,f.prior.b,f.fresh.b,f.fresh.registry,f.lineage,actor,f.fresh.b.observedAt);
test('lifecycle opens only affected claims and preserves independent knowledge',()=>{
 const f=lifecycleFixture(),v=lc(f);
 assert.equal(v.status,'RECONSTRUCTION_OPEN');assert.equal(v.pendingCount,2);
 assert.deepEqual(v.claims.map(c=>c.status),['AWAITING_DECLARATION','PRESERVED','AWAITING_DECLARATION']);
});
test('lifecycle requires a linked current proof before accepting new declaration',()=>{
 const f=lifecycleFixture();replacement(f,'claim1','new1',{value:15000});
 assert.equal(lc(f).claims[0].status,'AWAITING_EVIDENCE');
 elink(f.fresh,'new1','nextProof0');
 assert.equal(lc(f).claims[0].status,'RECONSTRUCTED_SUPPORT');assert.equal(lc(f).claims[0].comparison,'VALUE_CHANGED');
});
test('lifecycle reconstructs dependencies only through explicit current lineage',()=>{
 const f=lifecycleFixture();replacement(f,'claim1','new1',{value:15000},'nextProof0');
 replacement(f,'derived','new2',{taskId:'o2:cash',premiseIds:['new1']},'nextProof1');
 const v=lc(f);
 assert.equal(v.status,'ADVISORY_REVIEW_COMPLETE');assert.equal(v.reconstructedCount,2);assert.equal(v.pendingCount,0);
 assert.equal(v.claims[2].comparison,'VALUE_UNCHANGED');assert.equal(v.financialRecommendationApproved,false);assert.equal(v.executed,false);
});
test('lifecycle rejects missing premise lineage despite a matching numerical claim',()=>{
 const f=lifecycleFixture();replacement(f,'derived','new2',{taskId:'o2:cash'},'nextProof1');
 assert.equal(lc(f).claims[2].status,'AWAITING_PREMISES');assert.equal(lc(f).claims[2].usableAsReproducedClaim,false);
});
test('lifecycle rejects duplicate replacement mappings and changed coordinates or audience',()=>{
 const f=lifecycleFixture();replacement(f,'claim1','new1',{value:15000},'nextProof0');
 f.lineage.push({priorClaimId:'derived',newClaimId:'new1'});assert.throws(()=>lc(f),RangeError);f.lineage.pop();
 replacement(f,'derived','new2',{taskId:'o2:cash',recipients:[]},'nextProof1');
 assert.throws(()=>lc(f),RangeError);
 const g=lifecycleFixture();replacement(g,'claim1','new1',{taskId:'o2:cash'},'nextProof1');assert.throws(()=>lc(g),RangeError);
});
test('lifecycle detects corrupted current proof and cannot complete with historical evidence',()=>{
 const f=lifecycleFixture();replacement(f,'claim1','new1',{value:15000},'nextProof0');
 f.fresh.b.evidence[0].result.facts[0].value=999;
 assert.equal(lc(f).claims[0].status,'AWAITING_EVIDENCE');
 assert.equal(lc(f).claims[0].usableAsReproducedClaim,false);
});
test('lifecycle excludes private replacement and rejects stale registry',()=>{
 const f=lifecycleFixture();replacement(f,'claim1','new1',{value:15000},'nextProof0');
 assert.throws(()=>lc(f,'auditor'),RangeError);
 assert.throws(()=>readEpistemicReconstructionLifecycle(f.prior.registry,user,f.prior.b,f.fresh.b,f.prior.registry,[], 'cto',f.fresh.b.observedAt),RangeError);
 const before=JSON.stringify(f),v=lc(f);v.claims[0].replacementId='fake';assert.equal(JSON.stringify(f),before);
});

function collectiveFixture(){
 const f=lifecycleFixture();
 replacement(f,'claim1','new1',{value:15000},'nextProof0');
 replacement(f,'derived','new2',{taskId:'o2:cash',premiseIds:['new1']},'nextProof1');
 return f;
}
function peerReview(f,claimId,patch={}){
 const replacementId=f.lineage.find(l=>l.priorClaimId===claimId).newClaimId;
 const row=readEpistemicRegistry(f.fresh.registry,user,f.fresh.b,'cto',f.fresh.b.observedAt).claims.find(c=>c.id===replacementId);
 return {eventId:'review-'+claimId,claimId,replacementId,reviewer:'cto',decision:'ACCEPT',reason:'RECALCULATION_REVIEWED',at:f.fresh.b.observedAt,
 registryId:f.fresh.registry.registryId,registryRevision:f.fresh.registry.revision,generation:2,evidenceId:row.source.evidenceId,reviewedValue:row.value,...patch};
}
const collective=(f,reviews=[],actor='cto')=>readCollectiveKnowledgeRevalidation(f.prior.registry,user,f.prior.b,f.fresh.b,f.fresh.registry,f.lineage,reviews,actor,f.fresh.b.observedAt);
test('collective review requires explicit peer response even after successful reconstruction',()=>{
 const f=collectiveFixture(),v=collective(f);
 assert.equal(v.status,'COLLECTIVE_REVIEW_OPEN');assert.deepEqual(v.claims.map(c=>c.status),['AWAITING_PEER_REVIEW','PRESERVED','PEER_PREMISE_PENDING']);
 assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
});
test('collective review accepts reconstructed support only with all eligible peers and reviewed premises',()=>{
 const f=collectiveFixture(),v=collective(f,[peerReview(f,'claim1'),peerReview(f,'derived')]);
 assert.equal(v.status,'COLLECTIVE_ADVISORY_REVIEW_COMPLETE');assert.equal(v.revalidatedCount,2);
 assert.equal(v.financialRecommendationApproved,false);assert.equal(v.independentAlgorithm,false);assert.equal(v.identityVerified,false);
});
test('collective objection reopens a claim and blocks downstream acceptance',()=>{
 const f=collectiveFixture(),v=collective(f,[peerReview(f,'claim1',{decision:'CONTEST',reason:'ASSUMPTION_DISPUTE'}),peerReview(f,'derived')]);
 assert.equal(v.status,'REINVESTIGATION_REQUIRED');assert.equal(v.contestedCount,1);
 assert.equal(v.claims[2].status,'PEER_PREMISE_PENDING');assert.equal(v.claims[2].eligibleForAdvisoryUse,false);
});
test('collective abstention never counts as acceptance',()=>{
 const f=collectiveFixture(),v=collective(f,[peerReview(f,'claim1',{decision:'ABSTAIN',reason:'REVIEW_INCOMPLETE'})]);
 assert.equal(v.claims[0].status,'AWAITING_PEER_REVIEW');assert.equal(v.revalidatedCount,0);
});
test('collective rejects self review, duplicate response and altered review coordinates',()=>{
 const f=collectiveFixture(),v=peerReview(f,'claim1');
 for(const patch of [{reviewer:'finance'},{reviewer:'auditor'},{generation:1},{registryRevision:0},{reviewedValue:999},{evidenceId:'left-proof'},{reason:'UNVERIFIED'},{at:0}]){
  assert.throws(()=>collective(f,[{...v,...patch}]),RangeError);
 }
 assert.throws(()=>collective(f,[v,{...v,eventId:'duplicate'}]),RangeError);
});
test('collective review does not override fresh proof corruption',()=>{
 const f=collectiveFixture(),votes=[peerReview(f,'claim1'),peerReview(f,'derived')];
 f.fresh.b.evidence[0].result.facts[0].value=999;
 const v=collective(f,votes);assert.equal(v.revalidatedCount,0);assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
});
test('collective reviews expire on registry revision change and return detached response metadata',()=>{
 const f=collectiveFixture(),v=peerReview(f,'claim1'),before=JSON.stringify({f,v});
 const out=collective(f,[v]);out.claims[0].responses[0].reason='fake';
 assert.equal(JSON.stringify({f,v}),before);
 declare(f.fresh,{id:'extra'});
 assert.throws(()=>collective(f,[v]),RangeError);
 assert.throws(()=>collective(f,[],'auditor'),RangeError);
});

const dispute=(f,reviews=[],replies=[],actor='cto')=>readKnowledgeDisputeResolution(f.prior.registry,user,f.prior.b,f.fresh.b,f.fresh.registry,f.lineage,reviews,replies,actor,f.fresh.b.observedAt);
const objection=(f,reason='ASSUMPTION_DISPUTE',claimId='claim1')=>peerReview(f,claimId,{decision:'CONTEST',reason});
function disputeReply(f,v,patch={}){
 return {eventId:'reply-'+v.claimId,objectionId:v.eventId,actor:'finance',at:f.fresh.b.observedAt,registryId:f.fresh.registry.registryId,
 registryRevision:f.fresh.registry.revision,generation:2,proposal:'REQUEST_REINVESTIGATION',...patch};
}
test('dispute triage requests the correct review for each objection classification',()=>{
 const expected={SOURCE_AUTHENTICITY:'REQUEST_EXTERNAL_SOURCE_PROVENANCE',ASSUMPTION_DISPUTE:'REEXAMINE_DECLARED_PREMISES',
 INSUFFICIENT_SUPPORT:'REQUEST_COMPLEMENTARY_EVIDENCE',SCOPE_MISMATCH:'REVIEW_TASK_AND_FACT_COORDINATES'};
 for(const [reason,request] of Object.entries(expected)){
  const f=collectiveFixture(),v=dispute(f,[objection(f,reason)]);
  assert.equal(v.disputes[0].request,request);assert.equal(v.disputes[0].externalProvenanceRequired,reason==='SOURCE_AUTHENTICITY');
  assert.equal(v.unresolvedCount,1);assert.equal(v.status,'UNRESOLVED_DISPUTES');
 }
});
test('dispute review blocks dependent claims while preserving independent conclusions',()=>{
 const f=collectiveFixture(),v=dispute(f,[objection(f),peerReview(f,'derived')]);
 assert.deepEqual(v.disputes[0].affectedClaimIds,['claim1','derived']);
 assert.deepEqual(v.claims.map(c=>c.eligibleForAdvisoryUse),[false,true,false]);
 assert.deepEqual(v.claims[2].blockingObjectionIds,['review-claim1']);
});
test('dispute counterproposal cannot withdraw a peer objection or authorize use',()=>{
 const f=collectiveFixture(),o=objection(f),v=dispute(f,[o],[disputeReply(f,o,{proposal:'PROPOSE_CORRECTED_PREMISES'})]);
 assert.equal(v.disputes[0].status,'PROPOSAL_RECORDED_UNRESOLVED');assert.equal(v.respondedCount,1);
 assert.equal(v.resolvedCount,0);assert.equal(v.disputes[0].resolved,false);assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
 assert.equal(v.authorizationGranted,false);assert.equal(v.financialRecommendationApproved,false);
});
test('dispute replies reject impersonation stale coordinates duplicates and invented resolutions',()=>{
 const f=collectiveFixture(),o=objection(f),r=disputeReply(f,o);
 for(const patch of [{actor:'cto'},{objectionId:'nonexistent'},{registryRevision:0},{generation:1},{at:0},{proposal:'RESOLVED'},{eventId:o.eventId}]){
  assert.throws(()=>dispute(f,[o],[{...r,...patch}]),RangeError);
 }
 assert.throws(()=>dispute(f,[o],[r,{...r,eventId:'another'}]),RangeError);
 assert.throws(()=>dispute(f,[],[r]),RangeError);
});
test('dispute cannot disappear when the contested proof becomes corrupt',()=>{
 const f=collectiveFixture(),o=objection(f,'SOURCE_AUTHENTICITY');
 f.fresh.b.evidence[0].result.facts[0].value=999;
 const v=dispute(f,[o]);assert.equal(v.unresolvedCount,1);assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
 assert.equal(v.externalEvidenceVerified,false);
});
test('dispute tracks separate objections and does not mutate review or reply inputs',()=>{
 const f=collectiveFixture(),o=[objection(f),objection(f,'INSUFFICIENT_SUPPORT','derived')],r=[disputeReply(f,o[0])];
 const before=JSON.stringify({f,o,r}),v=dispute(f,o,r);
 assert.equal(v.unresolvedCount,2);assert.equal(v.respondedCount,1);
 assert.deepEqual(v.claims[2].blockingObjectionIds,['review-claim1','review-derived']);
 v.disputes[0].reply.proposal='fake';assert.equal(JSON.stringify({f,o,r}),before);
});
test('dispute view rejects outsider access and does not fabricate a conflict from abstention',()=>{
 const f=collectiveFixture(),v=dispute(f,[peerReview(f,'claim1',{decision:'ABSTAIN',reason:'REVIEW_INCOMPLETE'})]);
 assert.equal(v.unresolvedCount,0);assert.equal(v.status,'COLLECTIVE_REVIEW_OPEN');
 assert.throws(()=>dispute(f,[],[],'auditor'),RangeError);
});

function settlementFixture(){
 const f=collectiveFixture();
 declare(f.fresh,{id:'opening',factKey:'openingCents',value:20000});elink(f.fresh,'opening','nextProof0');
 const o=objection(f,'INSUFFICIENT_SUPPORT'),r=disputeReply(f,o);
 const e={eventId:'settle1',objectionId:o.eventId,replyId:r.eventId,reviewer:'cto',at:f.fresh.b.observedAt,
 registryId:f.fresh.registry.registryId,registryRevision:f.fresh.registry.revision,generation:2,decision:'WITHDRAW_AFTER_REVIEW',supportClaimId:'opening',supportEvidenceId:'nextProof0'};
 return {f,o,r,e};
}
const settlement=(f,reviews,replies,events=[],actor='cto')=>readKnowledgeDisputeSettlement(f.prior.registry,user,f.prior.b,f.fresh.b,f.fresh.registry,f.lineage,reviews,replies,events,actor,f.fresh.b.observedAt);
test('settlement retains historical objection and permits explicit reviewer withdrawal with current complementary fact',()=>{
 const {f,o,r,e}=settlementFixture(),v=settlement(f,[o,peerReview(f,'derived')],[r],[e]);
 assert.equal(v.resolvedCount,1);assert.equal(v.unresolvedCount,0);assert.equal(v.disputes[0].reason,'INSUFFICIENT_SUPPORT');
 assert.equal(v.disputes[0].settlement.reviewer,'cto');assert.equal(v.disputes[0].status,'WITHDRAWN_WITH_REPRODUCED_SUPPORT');
 assert.equal(v.status,'COLLECTIVE_ADVISORY_REVIEW_COMPLETE');assert.equal(v.claims[2].eligibleForAdvisoryUse,true);
 assert.equal(v.independentAlgorithm,false);assert.equal(v.financialRecommendationApproved,false);assert.equal(o.decision,'CONTEST');
});
test('settlement requires original reviewer and exact reply revision and unique event',()=>{
 const {f,o,r,e}=settlementFixture();
 for(const patch of [{reviewer:'finance'},{replyId:'wrong'},{registryRevision:0},{generation:1},{at:0},{eventId:o.eventId},{supportClaimId:'new1'},{supportEvidenceId:'left-proof'}]){
  assert.throws(()=>settlement(f,[o],[r],[{...e,...patch}]),RangeError);
 }
 assert.throws(()=>settlement(f,[o],[r],[e,{...e,eventId:'other'}]),RangeError);
 assert.throws(()=>settlement(f,[o],[],[e]),RangeError);
});
test('settlement preserves unresolved impasse and dependent blocks',()=>{
 const {f,o,r,e}=settlementFixture(),v=settlement(f,[o,peerReview(f,'derived')],[r],[{...e,decision:'DECLARE_IMPASSE',supportClaimId:null,supportEvidenceId:null}]);
 assert.equal(v.impasseCount,1);assert.equal(v.resolvedCount,0);assert.equal(v.claims[2].eligibleForAdvisoryUse,false);
 assert.equal(v.claims[1].eligibleForAdvisoryUse,true);
});
test('settlement refuses external authenticity and changed scope withdrawals',()=>{
 for(const reason of ['SOURCE_AUTHENTICITY','SCOPE_MISMATCH']){
  const {f,r,e}=settlementFixture(),o=objection(f,reason);
  assert.throws(()=>settlement(f,[o],[r],[e]),RangeError);
 }
});
test('settlement can withdraw premise objection only with explicit already reviewed premise',()=>{
 const f=collectiveFixture(),o=objection(f,'ASSUMPTION_DISPUTE','derived'),r=disputeReply(f,o);
 const e={eventId:'settle2',objectionId:o.eventId,replyId:r.eventId,reviewer:'cto',at:f.fresh.b.observedAt,registryId:f.fresh.registry.registryId,registryRevision:f.fresh.registry.revision,generation:2,decision:'WITHDRAW_AFTER_REVIEW',supportClaimId:'new1',supportEvidenceId:'nextProof0'};
 assert.equal(settlement(f,[o],[r],[e]).resolvedCount,0);
 const v=settlement(f,[peerReview(f,'claim1'),o],[r],[e]);
 assert.equal(v.resolvedCount,1);assert.equal(v.claims[2].eligibleForAdvisoryUse,true);
});
test('settlement loses effectiveness when current evidence is corrupted',()=>{
 const {f,o,r,e}=settlementFixture();
 f.fresh.b.evidence[0].result.facts[0].value=999;
 const v=settlement(f,[o],[r],[e]);assert.equal(v.resolvedCount,0);assert.equal(v.unresolvedCount,1);
 assert.equal(v.disputes[0].status,'WITHDRAWAL_SUPPORT_UNAVAILABLE');assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
});
test('settlement rejects unrelated complementary fact and does not mutate historical events',()=>{
 const {f,o,r,e}=settlementFixture(),before=JSON.stringify({f,o,r,e});
 const v=settlement(f,[o],[r],[e]);v.disputes[0].settlement.reason='fake';assert.equal(JSON.stringify({f,o,r,e}),before);
 assert.throws(()=>settlement(f,[o],[r],[{...e,supportClaimId:'new2',supportEvidenceId:'nextProof1'}]),RangeError);
 assert.throws(()=>settlement(f,[o],[r],[e],'auditor'),RangeError);
});

function evolutionFixture(){
 const f=collectiveFixture(),o=objection(f,'INSUFFICIENT_SUPPORT'),r=disputeReply(f,o);
 const before=structuredClone({bundle:f.fresh.b,registry:f.fresh.registry,reviews:[o],replies:[r],settlements:[]});
 declare(f.fresh,{id:'opening',factKey:'openingCents',value:20000});elink(f.fresh,'opening','nextProof0');
 const newO=peerReview(f,'claim1',{eventId:'new-objection',decision:'CONTEST',reason:'INSUFFICIENT_SUPPORT'});
 const newR=disputeReply(f,newO,{eventId:'new-reply'});
 const e={eventId:'new-settlement',objectionId:newO.eventId,replyId:newR.eventId,reviewer:'cto',at:f.fresh.b.observedAt,
 registryId:f.fresh.registry.registryId,registryRevision:f.fresh.registry.revision,generation:2,decision:'WITHDRAW_AFTER_REVIEW',supportClaimId:'opening',supportEvidenceId:'nextProof0'};
 const after={bundle:f.fresh.b,registry:f.fresh.registry,reviews:[newO,peerReview(f,'derived',{eventId:'new-derived-review'})],replies:[newR],settlements:[e]};
 return {f,before,after,links:[{priorObjectionId:o.eventId,currentObjectionId:newO.eventId}]};
}
const evolve=(x,actor='cto')=>readCrossRevisionDisputeEvolution(x.f.prior.registry,user,x.f.prior.b,x.before,x.after,x.f.lineage,x.links,actor,x.after.bundle.observedAt);
test('evolution carries a historical objection through new evidence and an explicitly linked settlement',()=>{
 const x=evolutionFixture(),v=evolve(x);
 assert.equal(v.priorRevision,x.before.registry.revision);assert.equal(v.currentRevision,x.after.registry.revision);
 assert.equal(v.historicalDisputes[0].resolved,false);assert.equal(v.currentDisputes[0].resolved,true);
 assert.equal(v.carried[0].status,'REVALIDATED_WITH_SUPPORT');assert.equal(v.pendingHistoricalCount,0);
 assert.equal(v.claims[2].eligibleForAdvisoryUse,true);assert.equal(v.financialRecommendationApproved,false);
});
test('evolution cannot erase an objection with an unlinked settlement',()=>{
 const x=evolutionFixture();x.links=[];
 const v=evolve(x);assert.equal(v.status,'HISTORICAL_DISPUTES_PENDING');assert.equal(v.pendingHistoricalCount,1);
 assert.equal(v.claims[0].eligibleForAdvisoryUse,false);assert.equal(v.claims[1].eligibleForAdvisoryUse,true);assert.equal(v.claims[2].eligibleForAdvisoryUse,false);
});
test('evolution cannot erase historical dissent by submitting only accepting votes',()=>{
 const x=evolutionFixture();
 x.after.reviews=[peerReview(x.f,'claim1',{eventId:'new-accept'}),peerReview(x.f,'derived',{eventId:'new-derived-review'})];
 x.after.replies=[];x.after.settlements=[];x.links=[];
 const v=evolve(x);assert.equal(v.pendingHistoricalCount,1);assert.deepEqual(v.claims[2].historicalBlockers,['review-claim1']);
});
test('evolution linked objection remains unresolved without reproduced settlement',()=>{
 const x=evolutionFixture();x.after.settlements=[];
 const v=evolve(x);assert.equal(v.carried[0].status,'CURRENT_OBJECTION_OPEN');assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
});
test('evolution rejects mismatched objection lineage and replayed round identifiers',()=>{
 const x=evolutionFixture();x.links[0].currentObjectionId='wrong';assert.throws(()=>evolve(x),RangeError);
 const y=evolutionFixture();y.after.reviews[0].eventId=y.before.reviews[0].eventId;
 y.after.replies[0].objectionId=y.before.reviews[0].eventId;y.after.settlements[0].objectionId=y.before.reviews[0].eventId;y.links[0].currentObjectionId=y.before.reviews[0].eventId;
 assert.throws(()=>evolve(y),RangeError);
});
test('evolution rejects rewritten journal prefixes and substituted source inputs',()=>{
 const x=evolutionFixture();x.after.registry.events[0].eventId='rewritten';
 assert.throws(()=>evolve(x),RangeError);
 const y=evolutionFixture();y.after.bundle.bindings[0].snapshot.input.accounts[0].openingCents=999;
 assert.throws(()=>evolve(y),RangeError);
});
test('evolution protects scoped views and returns detached historical summaries',()=>{
 const x=evolutionFixture(),before=JSON.stringify(x),v=evolve(x);
 v.carried[0].affectedClaimIds.push('fake');assert.equal(JSON.stringify(x),before);
 assert.throws(()=>evolve(x,'auditor'),RangeError);
});

function memoryFixture(additionalPatch={}){
 const x=evolutionFixture(),middle=structuredClone(x.after);
 declare(x.f.fresh,{id:'additional',...additionalPatch});
 const newO=peerReview(x.f,'claim1',{eventId:'third-objection',decision:'CONTEST',reason:'INSUFFICIENT_SUPPORT'});
 const newR=disputeReply(x.f,newO,{eventId:'third-reply'});
 const e={...middle.settlements[0],eventId:'third-settlement',objectionId:newO.eventId,replyId:newR.eventId,at:x.f.fresh.b.observedAt,registryRevision:x.f.fresh.registry.revision};
 const latest={bundle:x.f.fresh.b,registry:x.f.fresh.registry,reviews:[newO,peerReview(x.f,'derived',{eventId:'third-derived-review'})],replies:[newR],settlements:[e]};
 return {x,rounds:[x.before,middle,latest],groups:[
 {priorRevision:x.before.registry.revision,links:[{priorObjectionId:x.before.reviews[0].eventId,currentObjectionId:newO.eventId}]},
 {priorRevision:middle.registry.revision,links:[{priorObjectionId:middle.reviews[0].eventId,currentObjectionId:newO.eventId}]}]};
}
const memory=(m,actor='cto')=>readLongitudinalEpistemicMemory(m.x.f.prior.registry,user,m.x.f.prior.b,m.rounds,m.groups,m.x.f.lineage,actor,m.rounds.at(-1).bundle.observedAt);
test('longitudinal memory replays three revisions and retains recurring objection history',()=>{
 const m=memoryFixture(),v=memory(m);
 assert.equal(v.roundCount,3);assert.equal(v.carried.length,2);assert.equal(v.pendingHistoricalCount,0);
 assert.equal(v.recurringObjections.length,1);assert.equal(v.recurringObjections[0].occurrences.length,3);
 assert.equal(v.claims[2].eligibleForAdvisoryUse,true);assert.equal(v.learnedModelUpdated,false);
 assert.equal(v.historyCompletenessVerified,false);
});
test('longitudinal memory retains older dissent despite a silent intermediate round',()=>{
 const m=memoryFixture(),r=m.rounds[1];r.reviews=[];r.replies=[];r.settlements=[];m.groups=[];
 const v=memory(m);
 assert.equal(v.pendingHistoricalCount,1);assert.equal(v.status,'LONGITUDINAL_DISPUTES_PENDING');
 assert.equal(v.claims[0].eligibleForAdvisoryUse,false);assert.equal(v.claims[1].eligibleForAdvisoryUse,true);
 assert.equal(v.claims[2].eligibleForAdvisoryUse,false);
});
test('longitudinal memory can explicitly reconnect older objection after intermediate silence',()=>{
 const m=memoryFixture(),r=m.rounds[1];r.reviews=[];r.replies=[];r.settlements=[];m.groups.pop();
 const v=memory(m);assert.equal(v.pendingHistoricalCount,0);assert.equal(v.claims[2].eligibleForAdvisoryUse,true);
});
test('longitudinal memory requires revalidation even for historically resolved objections',()=>{
 const m=memoryFixture();m.groups.pop();const v=memory(m);
 assert.equal(v.pendingHistoricalCount,1);assert.equal(v.carried[1].priorResolved,true);assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
});
test('longitudinal memory rejects nonadjacent event reuse across the supplied rounds',()=>{
 const m=memoryFixture(),last=m.rounds[2];last.reviews[1].eventId=m.rounds[0].reviews[0].eventId;
 assert.throws(()=>memory(m),RangeError);
});
test('longitudinal memory rejects invalid order, duplicate link groups and exceeded bounds',()=>{
 const m=memoryFixture();m.rounds.reverse();assert.throws(()=>memory(m),RangeError);
 const n=memoryFixture();n.groups.push(n.groups[0]);assert.throws(()=>memory(n),RangeError);
 const z=memoryFixture();z.rounds=Array(9).fill(z.rounds[0]);assert.throws(()=>memory(z),RangeError);
});
test('longitudinal memory returns detached metadata and rejects outsider access',()=>{
 const m=memoryFixture(),before=JSON.stringify(m),v=memory(m);
 v.recurringObjections[0].occurrences[0].objectionId='fake';
 v.carried[0].affectedClaimIds.push('fake');assert.equal(JSON.stringify(m),before);
 assert.throws(()=>memory(m,'auditor'),RangeError);
});

const learning=(m,actor='cto')=>readAdaptiveEpistemicLearning(m.x.f.prior.registry,user,m.x.f.prior.b,m.rounds,m.groups,m.x.f.lineage,actor,m.rounds.at(-1).bundle.observedAt);
test('adaptive learning proposes scoped preventive strategy from recurring replayed objections',()=>{
 const m=memoryFixture(),v=learning(m),r=v.recommendations[0];
 assert.equal(v.recurringPatternCount,1);assert.equal(r.strategy,'PREPARE_COMPLEMENTARY_ATOMIC_FACTS');
 assert.equal(r.priority,'PREVENTIVE_REVIEW');assert.equal(r.observationCount,3);
 assert.equal(r.distinctClaimCount,1);assert.equal(r.distinctReviewerCount,1);assert.equal(r.distinctRevisionCount,3);
 assert.equal(r.reproducedWithdrawalCount,2);assert.equal(r.evidenceReferences.length,3);
});
test('adaptive learning does not treat repeated objections as independently established errors or reliability scores',()=>{
 const m=memoryFixture(),v=learning(m),r=v.recommendations[0];
 assert.equal(r.independentSampleCount,null);assert.equal(r.errorRate,null);assert.equal(r.reliabilityScore,null);
 assert.equal(v.agentReliabilityEstablished,false);assert.equal(v.learnedModelUpdated,false);
 assert.equal(r.automaticallyApplied,false);assert.equal(r.requiresReview,true);
 assert.equal(v.financialRecommendationApproved,false);
});
test('adaptive learning prioritizes unresolved historical dissent and preserves independent conclusions',()=>{
 const m=memoryFixture();m.groups=[];
 const v=learning(m);
 assert.equal(v.recommendations[0].priority,'REVIEW_REQUIRED');assert.equal(v.pendingHistoricalCount,2);
 assert.equal(v.recommendations[0].unresolvedObjectionIds.length,2);
 assert.deepEqual(v.claims.map(c=>c.eligibleForAdvisoryUse),[false,true,false]);
});
test('adaptive learning distinguishes a single observation from recurrence',()=>{
 const m=memoryFixture();
 m.rounds[1].reviews=[];m.rounds[1].replies=[];m.rounds[1].settlements=[];
 m.rounds[2].reviews=[];m.rounds[2].replies=[];m.rounds[2].settlements=[];m.groups=[];
 const v=learning(m);
 assert.equal(v.recurringPatternCount,0);assert.equal(v.recommendations[0].observationCount,1);
 assert.equal(v.recommendations[0].priority,'REVIEW_REQUIRED');
});
test('adaptive learning reports no recommendations when supplied rounds contain no objections',()=>{
 const m=memoryFixture();for(const r of m.rounds){r.reviews=[];r.replies=[];r.settlements=[]}m.groups=[];
 const v=learning(m);assert.deepEqual(v.recommendations,[]);assert.equal(v.recurringPatternCount,0);
 assert.equal(v.historyCompletenessVerified,false);assert.equal(v.learnedModelUpdated,false);
});
test('adaptive learning rejects invalid lineage and outsider access',()=>{
 const m=memoryFixture();m.groups[0].links[0].currentObjectionId='wrong';
 assert.throws(()=>learning(m),RangeError);
 assert.throws(()=>learning(memoryFixture(),'auditor'),RangeError);
});
test('adaptive learning returns detached observations without mutating history',()=>{
 const m=memoryFixture(),before=JSON.stringify(m),v=learning(m);
 v.recommendations[0].evidenceReferences[0].objectionId='fake';
 v.recommendations[0].unresolvedObjectionIds.push('fake');
 assert.equal(JSON.stringify(m),before);assert.equal(learning(m).recommendations[0].evidenceReferences[0].objectionId,'review-claim1');
});

const metacognition=(m,actor='cto')=>readMetacognitiveIntelligence(m.x.f.prior.registry,user,m.x.f.prior.b,m.rounds,m.groups,m.x.f.lineage,actor,m.rounds.at(-1).bundle.observedAt);
test('metacognition catches competing current declarations despite completed historical review',()=>{
 const m=memoryFixture(),v=metacognition(m);
 assert.equal(v.status,'SELF_AUDIT_REVIEW_REQUIRED');assert.equal(v.blockedCount,2);assert.equal(v.advisoryCount,1);
 assert.equal(v.claims[0].reproducedSupport,true);assert.deepEqual(v.claims[0].competingClaimIds,['additional']);
 assert.ok(v.claims[0].findings.includes('CURRENT_DECLARATION_DISAGREEMENT'));
 assert.deepEqual(v.claims[2].blockedPremiseIds,['claim1']);assert.equal(v.claims[2].eligibleForAdvisoryUse,false);
});
test('metacognition permits bounded advisory readiness without conflicting declarations',()=>{
 const m=memoryFixture({kind:'UNKNOWN',value:null}),v=metacognition(m);
 assert.equal(v.status,'BOUNDED_ADVISORY_READY');assert.equal(v.advisoryCount,3);assert.equal(v.blockedCount,0);
 assert.equal(v.financialRecommendationApproved,false);assert.equal(v.independentAlgorithm,false);
 assert.ok(v.claims.every(c=>c.confidenceEstimate===null&&!c.peerRequestSent));
});
test('metacognition retains unresolved historical objection even when mathematical support is reproduced',()=>{
 const m=memoryFixture({kind:'UNKNOWN',value:null});m.groups=[];
 const v=metacognition(m);
 assert.ok(v.claims[0].findings.includes('HISTORICAL_OBJECTION_UNRESOLVED'));
 assert.ok(v.claims[0].actions.includes('RESOLVE_OBJECTIONS'));
 assert.equal(v.claims[1].eligibleForAdvisoryUse,true);assert.equal(v.claims[2].eligibleForAdvisoryUse,false);
});
test('metacognition proposes only scoped peer review without dispatching or granting authority',()=>{
 const v=metacognition(memoryFixture());
 assert.deepEqual(v.claims[0].eligiblePeerIds,['cto']);
 assert.ok(v.claims[0].actions.includes('REQUEST_SCOPED_PEER_REVIEW'));
 assert.equal(v.claims[0].peerRequestSent,false);assert.equal(v.authorizationGranted,false);assert.equal(v.executed,false);
});
test('metacognition retains preventive strategies without converting them into verified facts',()=>{
 const v=metacognition(memoryFixture());
 assert.deepEqual(v.claims[0].preventiveStrategies,[{strategy:'PREPARE_COMPLEMENTARY_ATOMIC_FACTS',priority:'PREVENTIVE_REVIEW'}]);
 assert.equal(v.learnedModelUpdated,false);assert.ok(v.limitations.includes('SAME_ENGINE_REPRODUCTION'));
 assert.ok(v.limitations.includes('EXTERNAL_SOURCE_UNVERIFIED'));assert.equal(v.bankVerified,false);
});
test('metacognition rejects outsider and altered historical lineage',()=>{
 const m=memoryFixture();assert.throws(()=>metacognition(m,'auditor'),RangeError);
 m.groups[0].links[0].currentObjectionId='wrong';assert.throws(()=>metacognition(m),RangeError);
});
test('metacognition returns detached findings and does not mutate supplied rounds',()=>{
 const m=memoryFixture(),before=JSON.stringify(m),v=metacognition(m);
 v.claims[0].findings.push('fake');v.claims[0].competingClaimIds.push('fake');
 assert.equal(JSON.stringify(m),before);assert.deepEqual(metacognition(m).claims[0].competingClaimIds,['additional']);
});

const strategy=(m,attempts=[],policy={maxPerClaim:3,maxTotal:8},actor='cto')=>readAdaptiveCognitiveStrategy(m.x.f.prior.registry,user,m.x.f.prior.b,m.rounds,m.groups,m.x.f.lineage,attempts,policy,actor,m.rounds.at(-1).bundle.observedAt);
function strategyAttempt(m,patch={}){
 const r=m.rounds.at(-1);
 return {attemptId:'attempt1',claimId:'claim1',agentId:'finance',strategy:'RECONCILE_COMPETING_DECLARATIONS',registryId:r.registry.registryId,registryRevision:r.registry.revision,generation:2,at:r.bundle.observedAt,outcome:'NO_PROGRESS',...patch};
}
test('cognitive strategy prioritizes competing declarations and defers dependent claims',()=>{
 const m=memoryFixture(),v=strategy(m);
 assert.deepEqual(v.claims.map(c=>c.status),['STRATEGY_PROPOSED','NO_REINVESTIGATION_REQUIRED','WAIT_FOR_PREMISES']);
 assert.equal(v.claims[0].selectedStrategy,'RECONCILE_COMPETING_DECLARATIONS');
 assert.equal(v.proposedCount,1);assert.equal(v.claims[0].eligibleForAdvisoryUse,false);
});
test('cognitive strategy selects scoped peer alternative after reported lack of progress',()=>{
 const m=memoryFixture(),v=strategy(m,[strategyAttempt(m)]);
 assert.equal(v.claims[0].selectedStrategy,'REQUEST_SCOPED_PEER_REVIEW');
 assert.deepEqual(v.claims[0].eligiblePeerIds,['cto']);assert.equal(v.claims[0].dispatched,false);
 assert.equal(v.attemptExecutionVerified,false);assert.equal(v.authorizationGranted,false);
});
test('cognitive strategy stops while reported input is pending',()=>{
 const m=memoryFixture(),v=strategy(m,[strategyAttempt(m,{outcome:'AWAITING_INPUT'})]);
 assert.equal(v.claims[0].status,'WAIT_FOR_REPORTED_INPUT');assert.equal(v.proposedCount,0);
 assert.throws(()=>strategy(m,[strategyAttempt(m,{outcome:'AWAITING_INPUT'}),strategyAttempt(m,{attemptId:'second',strategy:'REQUEST_SCOPED_PEER_REVIEW'})]),RangeError);
});
test('cognitive strategy stops after finite alternatives or configured attempt budget',()=>{
 const m=memoryFixture(),a=strategyAttempt(m),b=strategyAttempt(m,{attemptId:'second',strategy:'REQUEST_SCOPED_PEER_REVIEW'});
 assert.equal(strategy(m,[a,b]).claims[0].status,'STOP_NO_SAFE_ALTERNATIVE');
 assert.equal(strategy(m,[a],{maxPerClaim:1,maxTotal:8}).claims[0].status,'STOP_BUDGET_EXHAUSTED');
 assert.equal(strategy(m,[a],{maxPerClaim:3,maxTotal:1}).claims[0].status,'STOP_BUDGET_EXHAUSTED');
});
test('cognitive strategy rejects repeated out-of-scope stale or forged attempt coordinates',()=>{
 const m=memoryFixture(),a=strategyAttempt(m);
 for(const patch of [{agentId:'cto'},{claimId:'derived'},{claimId:'independent'},{registryRevision:0},{generation:1},{strategy:'EXECUTE_PAYMENT'},{outcome:'VERIFIED_SUCCESS'},{at:0}]){
  assert.throws(()=>strategy(m,[{...a,...patch}]),RangeError);
 }
 assert.throws(()=>strategy(m,[a,{...a,attemptId:'second'}]),RangeError);
 assert.throws(()=>strategy(m,[],{maxPerClaim:4,maxTotal:8}),RangeError);
});
test('cognitive strategy prioritizes unresolved objections before other investigations',()=>{
 const m=memoryFixture();m.groups=[];
 const v=strategy(m);assert.equal(v.claims[0].selectedStrategy,'RESOLVE_OBJECTIONS');assert.equal(v.claims[2].status,'WAIT_FOR_PREMISES');
 assert.equal(v.financialRecommendationApproved,false);
});
test('cognitive strategy does not propose investigation for already eligible knowledge',()=>{
 const m=memoryFixture({kind:'UNKNOWN',value:null}),v=strategy(m);
 assert.equal(v.proposedCount,0);assert.ok(v.claims.every(c=>c.status==='NO_REINVESTIGATION_REQUIRED'));
 assert.equal(v.executed,false);assert.throws(()=>strategy(m,[strategyAttempt(m)]),RangeError);
});
test('cognitive strategy returns detached attempt metadata and rejects outsider access',()=>{
 const m=memoryFixture(),a=strategyAttempt(m),before=JSON.stringify({m,a}),v=strategy(m,[a]);
 v.claims[0].reportedAttempts[0].outcome='fake';v.claims[0].eligiblePeerIds.push('fake');
 assert.equal(JSON.stringify({m,a}),before);assert.throws(()=>strategy(m,[],{maxPerClaim:3,maxTotal:8},'auditor'),RangeError);
});

const governance=(m,journal=[],policy={maxPerClaim:3,maxTotal:8,maxCredits:24},actor='cto')=>readCognitiveExecutionGovernance(m.x.f.prior.registry,user,m.x.f.prior.b,m.rounds,m.groups,m.x.f.lineage,journal,policy,actor,m.rounds.at(-1).bundle.observedAt);
function govEvent(m,patch={}){
 const r=m.rounds.at(-1);
 return {action:'RESERVE',eventId:'reserve1',actor:'finance',at:r.bundle.observedAt,registryId:r.registry.registryId,registryRevision:r.registry.revision,generation:2,claimId:'claim1',strategy:'RECONCILE_COMPETING_DECLARATIONS',peerId:null,deadline:r.bundle.observedAt+10,...patch};
}
function govReport(m,patch={}){
 const r=m.rounds.at(-1);
 return {action:'REPORT',eventId:'report1',actor:'finance',at:r.bundle.observedAt,registryId:r.registry.registryId,registryRevision:r.registry.revision,generation:2,reservationId:'reserve1',outcome:'NO_PROGRESS',...patch};
}
test('governance reserves only the selected strategy and charges logical credits once',()=>{
 const m=memoryFixture(),v=governance(m,[govEvent(m)]);
 assert.equal(v.activeReservationId,'reserve1');assert.equal(v.logicalCreditsUsed,2);assert.equal(v.logicalCreditsRemaining,22);
 assert.equal(v.claims[0].status,'RESERVED');assert.equal(v.claims[2].status,'WAIT_FOR_PREMISES');assert.equal(v.actualComputeMeasured,false);
 assert.equal(v.executed,false);assert.equal(v.authorizationGranted,false);
});
test('governance records no progress and selects a scoped peer alternative',()=>{
 const m=memoryFixture(),v=governance(m,[govEvent(m),govReport(m)]);
 assert.equal(v.reportedCount,1);assert.equal(v.activeReservationId,null);assert.equal(v.claims[0].selectedStrategy,'REQUEST_SCOPED_PEER_REVIEW');
 assert.deepEqual(v.claims[0].eligiblePeerIds,['cto']);assert.equal(v.receiptAuthenticityVerified,false);
});
test('governance requires intended peer for a reported response and never dispatches',()=>{
 const m=memoryFixture(),j=[govEvent(m),govReport(m),govEvent(m,{eventId:'reserve2',strategy:'REQUEST_SCOPED_PEER_REVIEW',peerId:'cto'})];
 assert.throws(()=>governance(m,[...j,govReport(m,{eventId:'report2',reservationId:'reserve2'})]),RangeError);
 const v=governance(m,[...j,govReport(m,{eventId:'report2',reservationId:'reserve2',actor:'cto',outcome:'AWAITING_INPUT'})]);
 assert.equal(v.claims[0].status,'WAIT_FOR_REPORTED_INPUT');assert.equal(v.logicalCreditsUsed,3);assert.equal(v.reportedCount,2);
 assert.equal(v.records[1].reportedBy,'cto');assert.equal(v.claims[0].dispatched,false);
});
test('governance blocks simultaneous reservations and repeated or unselected strategies',()=>{
 const m=memoryFixture(),a=govEvent(m);
 assert.throws(()=>governance(m,[a,{...a,eventId:'reserve2'}]),RangeError);
 assert.throws(()=>governance(m,[a,govReport(m),{...a,eventId:'reserve2'}]),RangeError);
 for(const patch of [{actor:'cto'},{claimId:'derived'},{strategy:'EXECUTE_PAYMENT'},{peerId:'cto'},{registryRevision:0},{generation:1},{deadline:a.at}]){
  assert.throws(()=>governance(m,[{...a,...patch}]),RangeError);
 }
});
test('governance exhausts credit budget without allowing additional reservations',()=>{
 const m=memoryFixture(),j=[govEvent(m),govReport(m)],policy={maxPerClaim:3,maxTotal:8,maxCredits:2};
 assert.equal(governance(m,j,policy).claims[0].status,'STOP_GOVERNANCE_BUDGET');
 assert.throws(()=>governance(m,[...j,govEvent(m,{eventId:'reserve2',strategy:'REQUEST_SCOPED_PEER_REVIEW',peerId:'cto'})],policy),RangeError);
 assert.equal(governance(m,[],{...policy,maxCredits:1}).claims[0].status,'STOP_GOVERNANCE_BUDGET');
});
test('governance retains expired reservation for explicit review and rejects late reports',()=>{
 const m=memoryFixture(),a=govEvent(m);
 m.rounds.at(-1).bundle.observedAt=a.deadline;
 const v=governance(m,[a]);assert.equal(v.status,'EXPIRED_REVIEW_REQUIRED');assert.equal(v.claims[0].selectedStrategy,null);
 assert.throws(()=>governance(m,[a,govReport(m)]),RangeError);
});
test('governance rejects fabricated success, duplicate event identity and invalid budget',()=>{
 const m=memoryFixture(),a=govEvent(m);
 assert.throws(()=>governance(m,[a,govReport(m,{outcome:'VERIFIED_SUCCESS'})]),RangeError);
 assert.throws(()=>governance(m,[a,govReport(m,{eventId:a.eventId})]),RangeError);
 assert.throws(()=>governance(m,[],{maxPerClaim:3,maxTotal:8,maxCredits:25}),RangeError);
 assert.throws(()=>governance(m,[],{maxPerClaim:3,maxTotal:8,maxCredits:24},'auditor'),RangeError);
});
test('governance returns detached records and never changes advisory eligibility by report alone',()=>{
 const m=memoryFixture(),j=[govEvent(m),govReport(m)],before=JSON.stringify({m,j}),v=governance(m,j);
 v.records[0].reportedOutcome='fake';assert.equal(JSON.stringify({m,j}),before);
 assert.deepEqual(v.claims.map(c=>c.eligibleForAdvisoryUse),[false,true,false]);
 assert.equal(v.financialRecommendationApproved,false);assert.equal(v.persisted,false);
});

test('governed runtime validates reservation before invoking fixed comparison and preserves journal',async()=>{
 const {runGovernedCognitiveFixture}=await import('../packages/contracts/src/agent-cognitive-runtime-v1.mjs');
 const m=memoryFixture(),j=[govEvent(m)],policy={maxPerClaim:3,maxTotal:8,maxCredits:24},before=JSON.stringify({m,j});
 const run=(journal,signal)=>runGovernedCognitiveFixture(m.x.f.prior.registry,user,m.x.f.prior.b,m.rounds,m.groups,m.x.f.lineage,journal,policy,'cto',m.rounds.at(-1).bundle.observedAt,1000,signal);
 await assert.rejects(run([]),RangeError);
 const abort=new AbortController();abort.abort();
 const v=await run(j,abort.signal);
 assert.equal(v.reservationId,'reserve1');assert.equal(v.runtime.status,'CANCELLED');assert.equal(v.governanceJournalChanged,false);
 assert.equal(v.advisoryEligibilityChanged,false);assert.equal(v.financialRecommendationApproved,false);assert.equal(JSON.stringify({m,j}),before);
});
