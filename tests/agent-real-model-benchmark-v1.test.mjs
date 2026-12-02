import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {benchmarkSpecialists} from '../tooling/ai/real-model-benchmark.mjs';
test('real model benchmark aggregates unverified replies including failures without attestation',async t=>{
 let count=0;const s=createServer(async(req,res)=>{
  for await(const _ of req){}
  count++;
  if(count===2){res.statusCode=503;res.end();return;}
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:'not JSON'},eval_count:5}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const r=await benchmarkSpecialists({model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512});
 assert.equal(r.requestedCount,17);assert.equal(r.repliedCount,16);assert.equal(r.objectivePassedCount,0);
 assert.equal(r.rows[1].status,'PROVIDER_HTTP_ERROR');assert.equal(r.rows[0].rawReply,'not JSON');
 assert.equal(r.checkPassCounts.schema,0);assert.equal(r.liveInferenceAttested,false);assert.equal(r.financialRecommendationApproved,false);
});
test('real model benchmark preserves cancellation without fabricated responses',async()=>{
 const c=new AbortController();c.abort();const r=await benchmarkSpecialists({model:'fixture:1b',port:11434,timeoutMs:100,maxTokens:512},c.signal);
 assert.equal(r.requestedCount,17);assert.equal(r.repliedCount,0);assert.equal(r.meanReplyWallMs,null);assert.ok(r.rows.every(x=>x.status==='CANCELLED'));
});
