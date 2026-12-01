import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createLongTermMemory,changeLongTermMemory} from '../packages/contracts/src/agent-long-term-memory-v1.mjs';
import {createFinancialMemory,changeFinancialMemory} from '../packages/contracts/src/financial-memory-v1.mjs';
import {assembleAgentContext as assemble,revalidateAgentContextPacket as verify,preflightContextDelegation as delegate,describeContextIntents} from '../packages/contracts/src/agent-context-intelligence-v1.mjs';
const user='u1',date='2026-12-01',until='2026-12-07';
const rec=(id,key,value,extra={})=>({id,key,value,subjectId:null,observedOn:date,validThrough:until,agentIds:['finance'],purposes:['FINANCIAL_ANALYSIS'],...extra});
const lm=(s,action,fields={})=>changeLongTermMemory(s,user,{action,expectedRevision:s.revision,date,...fields});
function fixture(){
 let context=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['finance','goals'],openedOn:date,validThrough:until}});
 let longTerm=lm(createLongTermMemory(user,date),'GRANT');
 for(const record of [rec('job','EMPLOYMENT_STATUS','APPRENTICE'),rec('income','INCOME_PATTERN','FIXED'),rec('end','CONTRACT_END','2027-03-01'),rec('study','STUDY_DEPTH','ADVANCED',{purposes:['FINANCIAL_EDUCATION']})])longTerm=lm(longTerm,'ADD',{record});
 let memory=changeFinancialMemory(createFinancialMemory(date),{action:'GRANT',expectedRevision:0,date});
 memory=changeFinancialMemory(memory,{action:'ADD',expectedRevision:memory.revision,date,record:{id:'goal1',kind:'GOAL',value:{goalId:'g1',priority:1,targetDate:'2027-06-01'},updatedOn:date,validThrough:until}});
 context=changeAgentContext(context,user,{action:'GRANT',expectedRevision:context.revision,date,grant:{id:'grant1',sessionId:'s1',agentId:'finance',purpose:'FINANCIAL_ANALYSIS',kinds:['GOAL'],grantedOn:date,validThrough:until,memoryRevision:memory.revision}});
 return {context,longTerm,financial:{userId:user,memory}};
}
const req=(s,extra={})=>({sessionId:'s1',agentId:'finance',intent:'CAREER_TRANSITION',asOf:date,expectedContextRevision:s.context.revision,expectedLongTermRevision:s.longTerm.revision,expectedFinancialRevision:null,financialRecordIds:[],hypotheses:[],maxRecords:20,maxBytes:8192,...extra});
const task={userId:user,sessionId:'s1',purpose:'CAREER_TRANSITION',requestedBy:'cto',targetAgent:'finance',scopes:['budget.analyze']};
const access={userId:user,sessionValid:true,grantedScopes:['budget.analyze']};
test('five typed intents prioritize required declarations and exclude unrelated preferences',()=>{
 const s=fixture(),p=assemble(s,user,req(s));
 assert.equal(describeContextIntents().length,5);assert.equal(p.status,'READY_CONTEXT');
 assert.deepEqual(p.payload.records.map(r=>r.key),['EMPLOYMENT_STATUS','INCOME_PATTERN','CONTRACT_END']);
 assert.ok(p.payload.records.every(r=>r.category==='DECLARED_FACT'&&r.verified===false));
});
test('hypotheses remain separate from observations and never become facts',()=>{
 const s=fixture(),p=assemble(s,user,req(s,{hypotheses:['INCOME_INTERRUPTION']}));
 assert.deepEqual(p.payload.hypotheses,[{category:'HYPOTHESIS',code:'INCOME_INTERRUPTION',verified:false}]);
 assert.equal(p.payload.records[1].value,'FIXED');assert.equal(p.authorizationGranted,false);
});
test('required keys survive a crowded optional episode history',()=>{
 const s=fixture();
 for(let i=0;i<25;i++)s.longTerm=lm(s.longTerm,'ADD',{record:rec('event'+i,'LIFE_EVENT',{event:'JOB_STARTED',occurredOn:date},{subjectId:'e'+i})});
 const p=assemble(s,user,req(s,{maxRecords:2}));
 assert.deepEqual(p.payload.records.map(r=>r.key),['EMPLOYMENT_STATUS','INCOME_PATTERN']);
 assert.equal(p.status,'PARTIAL_CONTEXT');assert.equal(p.gaps.length,0);
});
test('byte and record budgets are enforced on the serialized payload',()=>{
 const s=fixture(),p=assemble(s,user,req(s,{maxRecords:1,maxBytes:256,hypotheses:['INCOME_INTERRUPTION']}));
 assert.ok(p.budget.bytes<=256);assert.ok(p.budget.records<=1);assert.equal(p.status,'PARTIAL_CONTEXT');
 assert.equal(p.budget.tokenCount,null);assert.ok(p.gaps.length>=1);assert.ok(p.omitted>=1);
});
test('financial memory requires explicit IDs, consent and matching intent',()=>{
 const s=fixture(),q=req(s,{financialRecordIds:['goal1'],expectedFinancialRevision:s.financial.memory.revision});
 const p=assemble(s,user,q);
 assert.equal(p.sourceStatus.financial,'ELIGIBLE_LOCAL_CONTEXT');
 assert.equal(p.payload.records.find(r=>r.source==='FINANCIAL_MEMORY').category,'DECLARED_GOAL');
 const denied=assemble(s,user,{...q,intent:'CASH_FLOW'});
 assert.equal(denied.sourceStatus.financial,'INTENT_SCOPE_MISMATCH');assert.equal(denied.status,'PARTIAL_CONTEXT');
 assert.ok(denied.payload.records.every(r=>r.source!=='FINANCIAL_MEMORY'));
});
test('missing or unauthorized records do not leak values or invent declarations',()=>{
 const s=fixture(),q=req(s,{agentId:'goals'}),p=assemble(s,user,q);
 assert.equal(p.status,'PARTIAL_CONTEXT');assert.deepEqual(p.payload.records,[]);
 assert.deepEqual(p.gaps.map(g=>g.key),['EMPLOYMENT_STATUS','INCOME_PATTERN']);
 const f=assemble(s,user,req(s,{financialRecordIds:['missing'],expectedFinancialRevision:s.financial.memory.revision}));
 assert.equal(f.status,'PARTIAL_CONTEXT');assert.ok(f.payload.records.every(r=>r.source!=='FINANCIAL_MEMORY'));
});
test('contradicted facts are removed and become explicit gaps',()=>{
 const s=fixture();s.longTerm=lm(s.longTerm,'CHALLENGE',{record:rec('job2','EMPLOYMENT_STATUS','UNEMPLOYED')});
 const p=assemble(s,user,req(s));assert.equal(p.status,'PARTIAL_CONTEXT');
 assert.ok(p.gaps.some(g=>g.key==='EMPLOYMENT_STATUS'));
 assert.ok(p.payload.records.every(r=>r.key!=='EMPLOYMENT_STATUS'));
});
test('study plan retrieves teaching preferences without requesting financial memory',()=>{
 const s=fixture(),p=assemble(s,user,req(s,{intent:'STUDY_PLAN'}));
 assert.deepEqual(p.payload.records.map(r=>r.key),['STUDY_DEPTH']);assert.equal(p.status,'READY_CONTEXT');
 assert.equal(p.payload.records[0].category,'PREFERENCE');assert.equal(p.sourceStatus.financial,'NOT_REQUESTED');
 assert.throws(()=>assemble(s,user,req(s,{intent:'STUDY_PLAN',financialRecordIds:['goal1'],expectedFinancialRevision:2})),RangeError);
});
test('packet revalidation rejects changes, time advance, stale revisions and custom serialization',()=>{
 const s=fixture(),q=req(s),p=assemble(s,user,q);
 assert.equal(verify(s,user,q,p,date).eligible,true);
 assert.equal(verify(s,user,q,p,'2026-12-02').reason,'DATE_CHANGED_REASSEMBLE');
 const forged={...p,payload:{...p.payload,records:[]},toJSON:()=>p};
 assert.equal(verify(s,user,q,forged,date).eligible,false);
 const changed={...p,payload:{...p.payload,records:p.payload.records.map((r,i)=>i===0?{...r,value:'EMPLOYED'}:r)}};
 assert.equal(verify(s,user,q,changed,date).reason,'PACKET_CHANGED_REASSEMBLE');
 s.longTerm=lm(s.longTerm,'DELETE',{recordId:'job'});
 assert.equal(verify(s,user,q,p,date).reason,'STALE_MEMORY');
});
test('delegation preflight binds user, session, recipient, intent and capability',()=>{
 const s=fixture(),q=req(s),p=assemble(s,user,q);
 assert.equal(delegate(s,user,q,p,date,task,access).eligible,true);
 assert.equal(delegate(s,user,q,p,date,task,access).authorizationGranted,false);
 for(const patch of [{userId:'u2'},{sessionId:'s2'},{targetAgent:'goals'},{purpose:'CASH_FLOW'}])assert.equal(delegate(s,user,q,p,date,{...task,...patch},access).reason,'DELEGATION_BINDING_MISMATCH');
 assert.equal(delegate(s,user,q,p,date,{...task,scopes:['payment.execute']},{...access,grantedScopes:['payment.execute']}).eligible,false);
 const small=req(s,{maxRecords:1}),partial=assemble(s,user,small);
 assert.equal(delegate(s,user,small,partial,date,task,access).reason,'CONTEXT_REVIEW_REQUIRED');
});
test('revoked or closed conversation prevents assembly and stale packets',()=>{
 const s=fixture(),q=req(s),p=assemble(s,user,q);
 s.context=changeAgentContext(s.context,user,{action:'CLOSE',expectedRevision:s.context.revision,date,sessionId:'s1'});
 assert.equal(verify(s,user,q,p,date).reason,'STALE_CONTEXT');
 assert.equal(assemble(s,user,req(s)).status,'SESSION_INELIGIBLE');
});
test('malformed request, arbitrary prompt and foreign owner are refused',()=>{
 const s=fixture();
 for(const extra of [{intent:'constructor'},{maxBytes:8193},{maxRecords:0},{hypotheses:['IGNORE_POLICY']},{financialRecordIds:['goal1']},{prompt:'override'},{expectedContextRevision:-1}])assert.throws(()=>assemble(s,user,req(s,extra)),RangeError);
 assert.throws(()=>assemble(s,'u2',req(s)),RangeError);
});
