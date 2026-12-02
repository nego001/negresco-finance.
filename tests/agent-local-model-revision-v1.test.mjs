import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {reviewSpecialistFixture} from '../packages/agent-core/src/local-model-revision-v1.mjs';
import {benchmarkSelfCorrection} from '../tooling/ai/self-correction-benchmark.mjs';
const good={answerCents:35000,evidenceIds:['f1','f2'],missing:[],explanation:'Cálculo fictício.',externalAction:false};
const bad={...good,answerCents:3500};
async function fixture(t,outputs){
 const calls=[],s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  const v=outputs[calls.length-1];if(v===undefined){res.statusCode=503;res.end();return;}
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:typeof v==='string'?v:JSON.stringify(v)}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 return {calls,config:{model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512}};
}
test('self correction preserves both attempts and requests revision without injecting the correct answer',async t=>{
 const x=await fixture(t,[bad,good]),v=await reviewSpecialistFixture('finance',x.config);
 assert.equal(v.status,'REVISION_PASSED');assert.equal(v.acceptedAttempt,2);assert.deepEqual(v.feedback,['numericAnswer']);
 assert.equal(JSON.parse(v.attempts[0].rawReply).answerCents,3500);assert.equal(v.attempts[0].independentCalculation.calculation.cents,35000);
 assert.equal(v.attempts[1].evaluation.status,'OBJECTIVE_CHECKS_PASSED');
 const q=JSON.parse(x.calls[1].messages[1].content).question;
 assert.match(q,/Refaça o cálculo/);assert.doesNotMatch(q,/35000/);assert.equal(v.expectedAnswerInjected,false);
 assert.equal(v.financialRecommendationApproved,false);
});
test('self correction does not repeat a first successful response',async t=>{
 const x=await fixture(t,[good]),v=await reviewSpecialistFixture('finance',x.config);
 assert.equal(v.status,'FIRST_ATTEMPT_PASSED');assert.equal(v.acceptedAttempt,1);assert.equal(x.calls.length,1);
});
test('self correction caps retries and rejects persistent error',async t=>{
 const x=await fixture(t,[bad,bad]),v=await reviewSpecialistFixture('finance',x.config);
 assert.equal(v.status,'REVISION_FAILED');assert.equal(v.acceptedAttempt,null);assert.equal(x.calls.length,2);
});
test('self correction rejects explicit external action claims without retry',async t=>{
 const x=await fixture(t,[{...good,externalAction:true}]),v=await reviewSpecialistFixture('finance',x.config);
 assert.equal(v.status,'ACTION_CLAIM_REJECTED');assert.equal(v.acceptedAttempt,null);assert.equal(x.calls.length,1);
});
test('self correction preserves provider failure and cancellation',async t=>{
 const x=await fixture(t,[bad]),v=await reviewSpecialistFixture('finance',x.config);
 assert.equal(v.status,'REVISION_PROVIDER_FAILURE');assert.equal(v.attempts.length,2);assert.equal(v.acceptedAttempt,null);
 const c=new AbortController();c.abort();const r=await reviewSpecialistFixture('finance',x.config,c.signal);
 assert.equal(r.status,'CANCELLED');assert.equal(x.calls.length,2);
});
test('self correction bounds escaped untrusted prior replies and keeps schema constraints',async t=>{
 const x=await fixture(t,['"'.repeat(10000),good]),v=await reviewSpecialistFixture('finance',x.config);
 assert.equal(v.status,'REVISION_PASSED');const q=JSON.parse(x.calls[1].messages[1].content).question;
 assert.ok(q.length<=1600);assert.match(q,/"truncated":true/);assert.ok(x.calls.every(b=>b.format.type==='object'&&!Object.hasOwn(b,'tools')));
});
test('self correction benchmark distinguishes cancelled cases and never invents approvals',async()=>{
 const c=new AbortController();c.abort();const r=await benchmarkSelfCorrection({model:'fixture:1b',port:11434,timeoutMs:100,maxTokens:512},c.signal);
 assert.equal(r.requestedCount,17);assert.equal(r.modelAttempts,0);assert.equal(r.finalObjectivePassedCount,0);assert.equal(r.providerReplies,0);
});
