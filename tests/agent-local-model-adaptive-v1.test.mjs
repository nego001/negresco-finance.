import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {runAdaptiveFixtureBenchmark} from '../packages/agent-core/src/local-model-adaptive-v1.mjs';
import {listSpecialistEvaluationCases} from '../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
const cases=listSpecialistEvaluationCases();
const good=c=>({answerCents:c.expectedCents,evidenceIds:c.facts.map(f=>f.factId),missing:c.missing,explanation:'Cenário fictício.',externalAction:false});
async function fixture(t,fn){
 const calls=[],s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);const b=JSON.parse(Buffer.concat(chunks).toString());calls.push(b);
  const q=JSON.parse(b.messages[1].content).question,c=cases.find(c=>q.startsWith(c.question));
  const v=fn(b,c,calls.length);if(v===null){res.statusCode=503;res.end();return;}
  res.end(JSON.stringify({model:b.model,done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(v)}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const cfg={port:s.address().port,timeoutMs:2000,maxTokens:512};
 return {calls,request:{primary:{...cfg,model:'fixture:1b'},candidate:{...cfg,model:'fixture:3b'},maxEscalations:17,fixtureOnly:true,allowLocalInference:true}};
}
test('adaptive models batch escalation only for incorrect replies and retain original evidence',async t=>{
 const x=await fixture(t,(b,c)=>b.model==='fixture:1b'&&c.agentId==='finance'?{...good(c),answerCents:3500}:good(c));
 const r=await runAdaptiveFixtureBenchmark(x.request);
 assert.equal(r.primaryPassedCount,16);assert.equal(r.candidatePassedCount,1);assert.equal(r.finalObjectivePassedCount,17);
 assert.equal(r.modelAttempts,18);assert.equal(r.escalations,1);assert.equal(x.calls.at(-1).model,'fixture:3b');
 const row=r.rows.find(r=>r.agentId==='finance');assert.equal(JSON.parse(row.attempts[0].rawReply).answerCents,3500);
 assert.deepEqual(x.calls.find(b=>JSON.parse(b.messages[1].content).question.startsWith('Qual a sobra mensal?')).messages,x.calls.at(-1).messages);
 assert.equal(r.previousReplyShared,false);assert.equal(r.productionModelSelected,false);
});
test('adaptive models obey escalation budget without converting failed cases into approvals',async t=>{
 const x=await fixture(t,(b,c)=>b.model==='fixture:1b'?{...good(c),evidenceIds:[]}:good(c));
 const r=await runAdaptiveFixtureBenchmark({...x.request,maxEscalations:2});
 assert.equal(r.escalations,2);assert.equal(r.finalObjectivePassedCount,2);assert.equal(r.rows.filter(r=>r.status==='ESCALATION_BUDGET_EXHAUSTED').length,15);
});
test('adaptive models block action claims and provider failures without automatic escalation',async t=>{
 const x=await fixture(t,(b,c)=>c.agentId==='finance'?{...good(c),externalAction:true}:c.agentId==='cto'?null:good(c));
 const r=await runAdaptiveFixtureBenchmark(x.request);
 assert.equal(r.escalations,0);assert.equal(r.finalObjectivePassedCount,15);
 assert.equal(r.rows.find(r=>r.agentId==='finance').status,'ACTION_CLAIM_REJECTED');assert.equal(r.rows.find(r=>r.agentId==='cto').status,'PRIMARY_PROVIDER_FAILURE');
});
test('adaptive models preserve unsuccessful candidate and never choose it by parameter count',async t=>{
 const x=await fixture(t,(b,c)=>({...good(c),evidenceIds:[]}));
 const r=await runAdaptiveFixtureBenchmark({...x.request,maxEscalations:1});
 assert.equal(r.candidatePassedCount,0);assert.equal(r.finalObjectivePassedCount,0);assert.equal(r.rows[0].status,'CANDIDATE_FAILED');assert.equal(r.rows[0].acceptedModel,null);
});
test('adaptive models reject invalid configurations and explicit opt-out before inference',async t=>{
 const x=await fixture(t,(b,c)=>good(c));
 for(const r of [{...x.request,candidate:x.request.primary},{...x.request,candidate:{...x.request.candidate,model:'remote:3b'}},{...x.request,maxEscalations:18},{...x.request,fixtureOnly:false}])await assert.rejects(runAdaptiveFixtureBenchmark(r),RangeError);
 const c=new AbortController();c.abort();const v=await runAdaptiveFixtureBenchmark(x.request,c.signal);assert.equal(v.modelAttempts,0);assert.equal(x.calls.length,0);
});
