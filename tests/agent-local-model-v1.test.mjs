import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {listAgentCatalog} from '../packages/contracts/src/agent-catalog-v1.mjs';
import {buildLocalSpecialistPrompt,runLocalSpecialistFixture} from '../packages/agent-core/src/local-model-v1.mjs';
const request={agentId:'finance',question:'Avalie o orçamento fictício.',facts:[{factId:'f1',description:'Renda fictícia: 1000 reais.'}],fixtureOnly:true,allowLocalInference:true};
const response={model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:'Análise fictícia, f1.'},prompt_eval_count:42,eval_count:8};
async function server(t,handler){
 const calls=[],s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const body=JSON.parse(Buffer.concat(chunks).toString());calls.push({url:req.url,body});
  handler(req,res,body);
 });s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(()=>{s.closeAllConnections();return new Promise(resolve=>s.close(resolve));});
 return {calls,config:{model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:128}};
}
test('local model builds distinct prompts for all 17 visible catalog specialists',()=>{
 const agents=listAgentCatalog().visibleAgents;assert.equal(agents.length,17);
 const prompts=agents.map(a=>buildLocalSpecialistPrompt(a.id,request.question,request.facts));
 assert.equal(new Set(prompts.map(p=>p[0].content)).size,17);
 assert.ok(prompts[2][0].content.includes('Helena'));assert.throws(()=>buildLocalSpecialistPrompt('operations',request.question,[]),RangeError);
});
test('local model sends real HTTP to loopback adapter with no tools and returns unverified response',async t=>{
 const x=await server(t,(_,res)=>res.end(JSON.stringify(response)));
 const v=await runLocalSpecialistFixture(request,x.config);
 assert.equal(v.status,'UNVERIFIED_MODEL_REPLY');assert.equal(v.reply,response.message.content);
 assert.equal(v.responseTruthVerified,false);assert.equal(v.financialRecommendationApproved,false);
 assert.equal(x.calls[0].url,'/api/chat');assert.equal(x.calls[0].body.stream,false);assert.equal(Object.hasOwn(x.calls[0].body,'tools'),false);
 assert.equal(x.calls[0].body.options.num_predict,128);assert.equal(v.usage.generatedTokens,8);
});
test('local model refuses missing opt-in, cloud tags, unknown specialists and invalid facts',async t=>{
 const x=await server(t,(_,res)=>res.end(JSON.stringify(response)));
 for(const req of [{...request,allowLocalInference:false},{...request,fixtureOnly:false},{...request,agentId:'operations'},{...request,facts:[...request.facts,...request.facts]}]){
  await assert.rejects(runLocalSpecialistFixture(req,x.config),RangeError);
 }
 await assert.rejects(runLocalSpecialistFixture(request,{...x.config,model:'model:cloud'}),RangeError);
 assert.equal(x.calls.length,0);
});
test('local model blocks tool calls, truncated completion and wrong model identity',async t=>{
 const x=await server(t,(_,res)=>res.end(JSON.stringify({...response,message:{...response.message,tool_calls:[{function:{name:'payment.execute'}}]}})));
 assert.equal((await runLocalSpecialistFixture(request,x.config)).status,'INVALID_PROVIDER_RESPONSE');
 const y=await server(t,(_,res)=>res.end(JSON.stringify({...response,done_reason:'length'})));
 assert.equal((await runLocalSpecialistFixture(request,y.config)).status,'INVALID_PROVIDER_RESPONSE');
 const z=await server(t,(_,res)=>res.end(JSON.stringify({...response,model:'other'})));
 assert.equal((await runLocalSpecialistFixture(request,z.config)).status,'INVALID_PROVIDER_RESPONSE');
});
test('local model handles HTTP error, oversized body and redirects without following them',async t=>{
 const x=await server(t,(_,res)=>{res.statusCode=503;res.end('unavailable');});
 assert.equal((await runLocalSpecialistFixture(request,x.config)).status,'PROVIDER_HTTP_ERROR');
 const y=await server(t,(_,res)=>res.end('x'.repeat(70000)));
 assert.equal((await runLocalSpecialistFixture(request,y.config)).status,'PROVIDER_UNAVAILABLE_OR_INVALID');
 const z=await server(t,(_,res)=>{res.statusCode=302;res.setHeader('location','/elsewhere');res.end();});
 assert.equal((await runLocalSpecialistFixture(request,z.config)).status,'PROVIDER_UNAVAILABLE_OR_INVALID');assert.equal(z.calls.length,1);
});
test('local model enforces timeout and cancellation without fabricated answer',async t=>{
 const x=await server(t,()=>{});
 const v=await runLocalSpecialistFixture(request,{...x.config,timeoutMs:100});
 assert.equal(v.status,'TIMED_OUT');assert.equal(v.reply,null);
 const c=new AbortController();c.abort();const n=await runLocalSpecialistFixture(request,x.config,c.signal);
 assert.equal(n.status,'CANCELLED');assert.equal(n.reply,null);
});
