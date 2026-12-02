import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createLongTermMemory,changeLongTermMemory} from '../packages/contracts/src/agent-long-term-memory-v1.mjs';
import {prepareLocalModelMemory,runMemoryAwareSpecialistFixture} from '../packages/agent-core/src/local-model-memory-v1.mjs';
const owner='fixture-owner',date='2026-12-01',until='2026-12-07';
const ctx=changeAgentContext(createAgentContext(owner,date),owner,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['negresco','finance','goals'],openedOn:date,validThrough:until}});
const change=(s,action,fields={},d=date)=>changeLongTermMemory(s,owner,{action,expectedRevision:s.revision,date:d,...fields});
const rec=(id,key,value,extra={})=>({id,key,subjectId:null,value,observedOn:date,validThrough:until,agentIds:['finance'],purposes:['FINANCIAL_ANALYSIS'],...extra});
function fixture(){
 let s=change(createLongTermMemory(owner,date),'GRANT');
 s=change(s,'ADD',{record:rec('income-private','INCOME_PATTERN','FIXED')});
 s=change(s,'ADD',{record:rec('priority-shared','PLANNING_PRIORITY','RESERVE',{agentIds:['finance','goals']})});
 s=change(s,'ADD',{record:rec('employment-other','EMPLOYMENT_STATUS','STUDENT',{agentIds:['goals']})});
 s=change(s,'ADD',{record:rec('education-only','STUDY_DEPTH','ADVANCED',{purposes:['FINANCIAL_EDUCATION']})});
 const states={context:ctx,longTerm:s,financial:null};
 const query={sessionId:'s1',agentId:'finance',intent:'GOAL_PLAN',asOf:date,expectedContextRevision:ctx.revision,expectedLongTermRevision:s.revision,expectedFinancialRevision:null,financialRecordIds:[],hypotheses:[],maxRecords:8,maxBytes:4096};
 return {states,request:{query,question:'Avalie uma meta fictícia.',fixtureOnly:true,allowLocalInference:true,allowMemoryInference:true}};
}
async function server(t){
 const calls=[],s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:'Análise fictícia sem alteração de memória.'}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 return {calls,config:{model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512}};
}
test('memory model projects only selected recipient purpose and relevant keys with local aliases',()=>{
 const x=fixture(),a=prepareLocalModelMemory(x.states,owner,x.request);
 assert.equal(a.status,'READY_CONTEXT');assert.deepEqual(a.references.map(r=>r.recordId),['income-private','priority-shared']);
 const raw=JSON.stringify(a.modelRequest);assert.ok(raw.includes('DECLARED_FACT'));assert.ok(raw.includes('PREFERENCE'));
 for(const secret of ['income-private','priority-shared','employment-other','education-only',owner,'agentIds','purposes'])assert.ok(!raw.includes(secret));
 const b=prepareLocalModelMemory(x.states,owner,{...x.request,query:{...x.request.query,agentId:'goals'}});
 assert.equal(b.status,'PARTIAL_CONTEXT');assert.ok(!JSON.stringify(b.modelRequest).includes('FIXED'));assert.ok(b.modelRequest.question.includes('INCOME_PATTERN'));
});
test('memory model sends typed scoped context to real HTTP fixture without modifying memory',async t=>{
 const x=fixture(),s=await server(t),before=structuredClone(x.states);
 const v=await runMemoryAwareSpecialistFixture(x.states,owner,x.request,s.config);
 assert.equal(v.status,'UNVERIFIED_MODEL_REPLY');assert.equal(s.calls.length,1);
 const body=JSON.parse(s.calls[0].messages[1].content);
 assert.equal(body.facts.length,2);assert.ok(body.facts.every(f=>JSON.parse(f.description).verified===false));
 assert.deepEqual(x.states,before);assert.equal(v.automaticMemoryWrite,false);assert.equal(v.peerSharing,false);assert.equal(v.liveConsentVerified,false);
});
test('memory model blocks stale revisions closed sessions and opt out before HTTP',async t=>{
 const x=fixture(),s=await server(t);
 const run=(states,query)=>runMemoryAwareSpecialistFixture(states,owner,{...x.request,query},s.config);
 assert.equal((await run(x.states,{...x.request.query,expectedLongTermRevision:0})).status,'STALE_MEMORY');
 assert.equal((await run(x.states,{...x.request.query,expectedContextRevision:0})).status,'STALE_CONTEXT');
 const closed=changeAgentContext(ctx,owner,{action:'CLOSE',expectedRevision:ctx.revision,date,sessionId:'s1'});
 assert.equal((await run({...x.states,context:closed},{...x.request.query,expectedContextRevision:closed.revision})).status,'SESSION_INELIGIBLE');
 const revoked=change(x.states.longTerm,'REVOKE');
 assert.equal((await run({...x.states,longTerm:revoked},{...x.request.query,expectedLongTermRevision:revoked.revision})).status,'OPT_OUT');
 assert.equal(s.calls.length,0);
});
test('memory model omits contested expired and superseded data without restoring previous declarations',()=>{
 const x=fixture(),s=change(x.states.longTerm,'CHALLENGE',{record:rec('income-conflict','INCOME_PATTERN','VARIABLE')});
 const r=prepareLocalModelMemory({...x.states,longTerm:s},owner,{...x.request,query:{...x.request.query,expectedLongTermRevision:s.revision}});
 assert.equal(r.status,'PARTIAL_CONTEXT');assert.ok(!JSON.stringify(r.modelRequest).includes('FIXED'));assert.ok(!JSON.stringify(r.modelRequest).includes('VARIABLE'));
 const expired=change(x.states.longTerm,'REVISE',{priorId:'income-private',record:rec('income-new','INCOME_PATTERN','NONE',{validThrough:date})});
 const e=prepareLocalModelMemory({...x.states,longTerm:expired},owner,{...x.request,query:{...x.request.query,expectedLongTermRevision:expired.revision,asOf:'2026-12-02'}});
 assert.equal(e.status,'PARTIAL_CONTEXT');assert.ok(!JSON.stringify(e.modelRequest).includes('FIXED'));assert.ok(!JSON.stringify(e.modelRequest).includes('"NONE"'));
});
test('memory model separates hypotheses from facts and preserves context budget gaps',()=>{
 const x=fixture(),r=prepareLocalModelMemory(x.states,owner,{...x.request,query:{...x.request.query,maxRecords:1,hypotheses:['INCOME_REDUCTION']}});
 assert.equal(r.modelRequest.facts.length,1);assert.equal(r.status,'PARTIAL_CONTEXT');assert.ok(r.modelRequest.question.includes('INCOME_REDUCTION'));
 assert.ok(!JSON.stringify(r.modelRequest.facts).includes('INCOME_REDUCTION'));
});
test('memory model refuses unapproved sharing financial records and cross-owner state',async t=>{
 const x=fixture(),s=await server(t);
 for(const req of [{...x.request,allowMemoryInference:false},{...x.request,fixtureOnly:false},{...x.request,query:{...x.request.query,financialRecordIds:['ledger'],expectedFinancialRevision:1}},{...x.request,query:{...x.request.query,maxRecords:9}}])await assert.rejects(runMemoryAwareSpecialistFixture(x.states,owner,req,s.config),RangeError);
 await assert.rejects(runMemoryAwareSpecialistFixture(x.states,'wrong-owner',x.request,s.config),RangeError);
 assert.equal(s.calls.length,0);
});
test('memory model does not send a request after cancellation',async t=>{
 const x=fixture(),s=await server(t),c=new AbortController();c.abort();
 const v=await runMemoryAwareSpecialistFixture(x.states,owner,x.request,s.config,c.signal);assert.equal(v.status,'CANCELLED');assert.equal(s.calls.length,0);
});
