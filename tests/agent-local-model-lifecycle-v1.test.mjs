import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chooseModelRetention,readProviderRuntime,inspectResidentModels} from '../packages/agent-core/src/local-model-lifecycle-v1.mjs';
import {createAutomaticModelSelector} from '../packages/agent-core/src/local-model-auto-runtime-v1.mjs';
import {runLocalSpecialistFixture} from '../packages/agent-core/src/local-model-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
const G=1073741824,M=1048576;
test('model lifecycle computes bounded retention according to available headroom',()=>{
 assert.equal(chooseModelRetention('CONVERSATION',4*G,4*G).keepAliveSeconds,0);
 assert.equal(chooseModelRetention('CONVERSATION',4*G,4*G-700*M).keepAliveSeconds,30);
 assert.equal(chooseModelRetention('CONVERSATION',4*G,3*G).keepAliveSeconds,120);
 assert.equal(chooseModelRetention('MULTI_AGENT_REVIEW',4*G,3*G).keepAliveSeconds,60);
 assert.throws(()=>chooseModelRetention('CONVERSATION',G,2*G),RangeError);
});
test('model lifecycle keeps provider metrics separate from verified measurements',()=>{
 const m=readProviderRuntime({total_duration:4000000000,load_duration:1000000000,eval_duration:2000000000,eval_count:40},30);
 assert.equal(m.providerTotalMs,4000);assert.equal(m.providerLoadMs,1000);assert.equal(m.generatedTokensPerSecond,20);assert.equal(m.releaseVerified,false);
 assert.equal(readProviderRuntime({eval_duration:0,eval_count:40},0).generatedTokensPerSecond,null);
 assert.throws(()=>readProviderRuntime({},-1),RangeError);
});
async function fixture(t){
 const calls=[],row={name:'qwen2.5:0.5b',model:'qwen2.5:0.5b',size:400000000,digest:'a'.repeat(64),details:{format:'gguf'}};
 const s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);const b=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):null;calls.push({path:req.url,body:b});
  if(req.url==='/api/tags')return res.end(JSON.stringify({models:[row]}));
  if(req.url==='/api/ps')return res.end(JSON.stringify({models:[{...row,size:1600000000,size_vram:0,expires_at:'2027-01-01T00:00:00Z'},{...row,name:'remote:3b',model:'remote:3b',size_vram:0}]}));
  res.end(JSON.stringify({model:b.model,done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia'},eval_count:20,eval_duration:2000000000,load_duration:1000000000}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 return {s,calls,config:{model:row.name,port:s.address().port,timeoutMs:2000,maxTokens:512}};
}
const req={agentId:'finance',question:'Teste fictício',facts:[],fixtureOnly:true,allowLocalInference:true};
test('model lifecycle sends keep_alive only for managed inference and validates retention',async t=>{
 const x=await fixture(t);
 const a=await runLocalSpecialistFixture(req,{...x.config,keepAliveSeconds:0});
 assert.equal(x.calls[0].body.keep_alive,0);assert.equal(a.runtime.providerLoadMs,1000);assert.equal(a.runtime.generatedTokensPerSecond,10);
 const b=await runLocalSpecialistFixture(req,x.config);assert.equal(Object.hasOwn(x.calls[1].body,'keep_alive'),false);assert.equal(Object.hasOwn(b,'runtime'),false);
 await assert.rejects(runLocalSpecialistFixture(req,{...x.config,keepAliveSeconds:-1}),RangeError);
});
test('model lifecycle automatic selection carries conservative policy into actual request',async t=>{
 const x=await fixture(t);
 const select=createAutomaticModelSelector(x.config,{}, {observe:async()=>({totalBytes:8*G,availableBytes:4*G,logicalCpuCount:4,source:'HOST_OS',cgroupLimitKnown:false})});
 const r=await select('CONVERSATION','Olá');assert.equal(r.config.keepAliveSeconds,0);assert.equal(r.routing.lifecycle.releaseVerified,false);
 await runLocalSpecialistFixture(req,r.config);assert.equal(x.calls.at(-1).body.keep_alive,0);
});
test('model lifecycle residency uses read-only loopback reports without declaring release',async t=>{
 const x=await fixture(t),r=await inspectResidentModels(x.config.port);
 assert.equal(r.status,'RESIDENCY_REPORTED');assert.equal(r.models.length,1);assert.equal(r.models[0].reportedBytes,1600000000);assert.equal(r.models[0].reportedVramBytes,0);assert.equal(r.releaseVerified,false);
 assert.deepEqual(x.calls.map(c=>c.path),['/api/ps']);
 const c=new AbortController();c.abort();assert.equal((await inspectResidentModels(x.config.port,c.signal)).status,'CANCELLED');
});
test('model lifecycle workspace protects status endpoint and reports automatic chat metrics',async t=>{
 const x=await fixture(t),s=createIntelligenceWorkspace(x.config,{automatic:true,resourceDependencies:{observe:async()=>({totalBytes:8*G,availableBytes:8*G,logicalCpuCount:4,source:'HOST_OS',cgroupLimitKnown:false})}});
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=(path,b,token=cat.token)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(b)});
 assert.equal((await post('/api/runtime/status',{},'bad')).status,403);assert.equal(x.calls.length,0);
 const a=await(await post('/api/chat/send',{agentId:'finance',message:'Olá',expectedRevision:0,fixtureOnly:true})).json();
 assert.equal(a.routing.lifecycle.keepAliveSeconds,120);assert.equal(a.runtime.providerLoadMs,1000);assert.equal(x.calls.at(-1).body.keep_alive,120);
 const v=await(await post('/api/runtime/status',{})).json();assert.equal(v.residency.models.length,1);assert.equal(v.processMemoryMeasured,false);
});
