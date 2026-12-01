import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {runFinancialToolFixture as run,describeFinancialTools as describe,createFinancialEvidenceFixture as createEvidence,verifyFinancialEvidenceFixture as verifyEvidence} from '../packages/contracts/src/agent-financial-tool-gateway-v1.mjs';
import {createOrchestration,changeOrchestration} from '../packages/contracts/src/agent-orchestrator-v1.mjs';
import {createAgentChannel,appendAgentSignal} from '../packages/contracts/src/agent-communication-v1.mjs';
import {resolveAgentEvidenceFixture as resolveEvidence} from '../packages/contracts/src/agent-evidence-exchange-v1.mjs';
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
 const plan={planId:'p1',userId:user,sessionId:'s1',asOf:date,depth:'DEEP',objectives:[{id:'o1',intent,parameters}],limits:{maxTasks:32,maxParallel:3,maxDepth:8,maxEstimatedUnits:100}};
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
