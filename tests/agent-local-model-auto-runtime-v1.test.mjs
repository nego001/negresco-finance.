import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createAutomaticModelSelector} from '../packages/agent-core/src/local-model-auto-runtime-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
const G=1073741824;
const config={model:'qwen2.5:1.5b',port:11434,timeoutMs:2000,maxTokens:512};
const models=[{model:'qwen2.5:0.5b',sizeBytes:400000000,digest:'a'.repeat(64)},{model:'qwen2.5:3b',sizeBytes:2*G,digest:'b'.repeat(64)},{model:'embedding:latest',sizeBytes:300000000,digest:'c'.repeat(64)}];
const resources=(availableBytes=8*G)=>({totalBytes:16*G,availableBytes,logicalCpuCount:8,source:'HOST_OS',cgroupLimitKnown:false});
test('automatic runtime selects a fitting reviewed model and reobserves resources',async()=>{
 let available=8*G,reads=0;
 const select=createAutomaticModelSelector(config,{}, {observe:async()=>{reads++;return resources(available);},inspect:async()=>({status:'INVENTORY_REPORTED',models})});
 assert.equal((await select('CONVERSATION','Olá')).config.model,'qwen2.5:0.5b');
 assert.equal((await select('CONVERSATION','Calcular juros')).config.model,'qwen2.5:3b');
 available=3*G;const r=await select('MULTI_AGENT_REVIEW','Teste');assert.equal(r.config,null);assert.equal(r.routing.status,'NO_MODEL_WITHIN_ESTIMATE');assert.equal(reads,3);
});
test('automatic runtime never falls back to unobserved models or routes cancelled requests',async()=>{
 let reads=0;const select=createAutomaticModelSelector(config,{}, {observe:async()=>{reads++;return resources();},inspect:async()=>({status:'INVENTORY_HTTP_ERROR',models:[]})});
 assert.equal((await select('CONVERSATION','Olá')).routing.status,'INVENTORY_UNAVAILABLE');
 const c=new AbortController();c.abort();assert.equal((await select('CONVERSATION','Olá',c.signal)).routing.status,'CANCELLED');assert.equal(reads,1);
});
async function fixture(t){
 const calls=[];let available=8*G,inventory=true;
 const provider=createServer(async(req,res)=>{
  calls.push({path:req.url});
  if(req.url==='/api/tags'){
   if(!inventory){res.statusCode=503;res.end();return;}
   res.end(JSON.stringify({models:models.map(m=>({name:m.model,model:m.model,size:m.sizeBytes,digest:m.digest,details:{format:'gguf'}}))}));return;
  }
  const chunks=[];for await(const c of req)chunks.push(c);const b=JSON.parse(Buffer.concat(chunks).toString());calls.at(-1).model=b.model;
  res.end(JSON.stringify({model:b.model,done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia'}}));
 });
 provider.listen(0,'127.0.0.1');await once(provider,'listening');
 const s=createIntelligenceWorkspace({...config,port:provider.address().port},{automatic:true,resourceDependencies:{observe:async()=>resources(available)}});
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(async()=>{for(const x of [s,provider]){x.closeAllConnections();await new Promise(r=>x.close(r));}});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=async(path,b)=>(await fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':cat.token},body:JSON.stringify(b)})).json();
 return {post,calls,cat,setAvailable:n=>available=n,setInventory:v=>inventory=v};
}
test('automatic runtime routes individual and peer chats with preserved history and model labels',async t=>{
 const x=await fixture(t);assert.equal(x.cat.automaticRoutingEnabled,true);
 const a=await x.post('/api/chat/send',{agentId:'finance',message:'Olá',expectedRevision:0,fixtureOnly:true});
 assert.equal(a.turns[0].model,'qwen2.5:0.5b');assert.equal(a.routing.model,'qwen2.5:0.5b');
 const b=await x.post('/api/chat/peer',{sourceAgentId:'finance',targetAgentId:'goals',message:'Calcular juros',expectedRevision:0,fixtureOnly:true});
 assert.equal(b.turns[0].model,'qwen2.5:3b');assert.equal(b.sourceHistoryShared,false);
 assert.deepEqual(x.calls.map(c=>c.path),['/api/tags','/api/chat','/api/tags','/api/chat']);
});
test('automatic runtime uses one selected model per group operation and refuses memory shortage',async t=>{
 const x=await fixture(t);await x.post('/api/group/configure',{participants:['finance','goals'],expectedRevision:0});
 const a=await x.post('/api/group/send',{message:'Teste',targetAgentId:null,expectedRevision:1,fixtureOnly:true});
 assert.equal(a.turns[0].model,'qwen2.5:3b');assert.equal(a.routing.model,'qwen2.5:3b');assert.equal(x.calls.filter(c=>c.path==='/api/tags').length,1);
 x.setAvailable(3*G);
 const b=await x.post('/api/group/send',{message:'Outra pergunta',targetAgentId:null,expectedRevision:2,fixtureOnly:true});
 assert.equal(b.status,'AUTO_ROUTING_BLOCKED');assert.equal(b.revision,2);assert.equal(b.busy,false);assert.equal(x.calls.filter(c=>c.path==='/api/chat').length,2);
});
test('automatic runtime blocks unavailable inventory without mutating individual history',async t=>{
 const x=await fixture(t);x.setInventory(false);
 const b=await x.post('/api/chat/send',{agentId:'finance',message:'Teste',expectedRevision:0,fixtureOnly:true});
 assert.equal(b.status,'AUTO_ROUTING_BLOCKED');assert.equal(b.routing.status,'INVENTORY_UNAVAILABLE');assert.equal(b.revision,0);assert.equal(b.turns.length,0);assert.equal(x.calls.length,1);
});
