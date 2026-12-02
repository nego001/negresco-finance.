import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {deriveHardwarePolicy,createResourcePressureMonitor} from '../packages/agent-core/src/local-model-pressure-v1.mjs';
import {createAutomaticModelSelector} from '../packages/agent-core/src/local-model-auto-runtime-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
const G=1073741824,M=1048576;
const resource=(total=8*G,available=6*G,cpus=4)=>({totalBytes:total,availableBytes:available,logicalCpuCount:cpus,source:'HOST_OS',cgroupLimitKnown:false});
const untilAbort=signal=>new Promise(resolve=>{if(signal.aborted)resolve({status:'CANCELLED'});else signal.addEventListener('abort',()=>resolve({status:'CANCELLED'}),{once:true});});
test('real time optimization derives device-scaled memory and generation limits',()=>{
 const a=deriveHardwarePolicy(resource(4*G,2*G,2)),b=deriveHardwarePolicy(resource(16*G,8*G,12));
 assert.equal(a.reserveMiB,1024);assert.equal(a.maxModelMiB,2457);assert.equal(a.maxTokens,256);assert.equal(a.criticalAvailableBytes,512*M);
 assert.equal(b.reserveMiB,2048);assert.equal(b.maxModelMiB,8192);assert.equal(b.maxTokens,768);
});
test('real time optimization requests abort after sustained memory pressure',async()=>{
 const hold=setTimeout(()=>{},2000);let n=0;
 try{
 const guard=createResourcePressureMonitor({intervalMs:10,observe:async()=>resource(8*G,++n===1?6*G:128*M)}),c=new AbortController();
 const r=await guard.run(c,untilAbort);
 assert.equal(r.status,'CANCELLED');assert.equal(r.resourceGuard.stopReason,'SUSTAINED_MEMORY_PRESSURE');assert.equal(r.resourceGuard.samples,3);assert.equal(guard.read().active,false);assert.equal(r.resourceGuard.providerStoppedVerified,false);
 }finally{clearTimeout(hold);}
});
test('real time optimization tolerates a transient sample and stops observing after completion',async()=>{
 let n=0;const guard=createResourcePressureMonitor({intervalMs:10,observe:async()=>resource(8*G,++n===1?128*M:6*G)}),c=new AbortController();
 const r=await guard.run(c,async()=>{await new Promise(r=>setTimeout(r,60));return {status:'OK'};});
 assert.equal(r.status,'OK');assert.equal(c.signal.aborted,false);const before=n;await new Promise(r=>setTimeout(r,40));assert.equal(n,before);
});
test('real time optimization stops on repeated observation failure without inventing memory values',async()=>{
 const hold=setTimeout(()=>{},2000);
 try{const guard=createResourcePressureMonitor({intervalMs:10,observe:async()=>{throw Error('unavailable');}}),c=new AbortController(),r=await guard.run(c,untilAbort);
 assert.equal(r.resourceGuard.stopReason,'RESOURCE_OBSERVATION_LOST');assert.equal(r.resourceGuard.lastSample,null);}finally{clearTimeout(hold);}
});
test('real time optimization adapts selected token budget to observed CPUs',async()=>{
 let cpus=2;
 const select=createAutomaticModelSelector({model:'qwen2.5:0.5b',port:11434,timeoutMs:2000,maxTokens:768},{adaptiveHardware:true},{observe:async()=>resource(8*G,6*G,cpus),inspect:async()=>({status:'INVENTORY_REPORTED',models:[{model:'qwen2.5:0.5b',sizeBytes:400000000,digest:'a'.repeat(64)}]})});
 const a=await select('CONVERSATION','Olá');assert.equal(a.config.maxTokens,256);cpus=8;const b=await select('CONVERSATION','Olá');assert.equal(b.config.maxTokens,768);
});
test('real time optimization protects workspace inference during sustained pressure',async t=>{
 let low=false,started=false;const model='qwen2.5:0.5b';
 const provider=createServer(async(req,res)=>{
 if(req.url==='/api/tags')return res.end(JSON.stringify({models:[{name:model,model,size:400000000,digest:'a'.repeat(64),details:{format:'gguf'}}]}));
 for await(const _ of req){}started=true;low=true;
 // A deliberately slow provider: the client must request cancellation.
 const timer=setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify({model,done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia'}}));},2000);
 res.once('close',()=>clearTimeout(timer));
 });
 provider.listen(0,'127.0.0.1');await once(provider,'listening');
 const s=createIntelligenceWorkspace({model,port:provider.address().port,timeoutMs:5000,maxTokens:512},{automatic:true,pressureIntervalMs:20,resourceDependencies:{observe:async()=>resource(8*G,low?128*M:6*G)}});
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(async()=>{for(const x of [s,provider]){x.closeAllConnections();await new Promise(r=>x.close(r));}});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=async(path,b)=>(await fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':cat.token},body:JSON.stringify(b)})).json();
 const v=await post('/api/chat/send',{agentId:'finance',message:'Teste',expectedRevision:0,fixtureOnly:true});
 assert.equal(started,true);assert.equal(v.status,'CANCELLED');assert.equal(v.resourceGuard.stopReason,'SUSTAINED_MEMORY_PRESSURE');assert.equal(v.turns.length,0);
 const q=await post('/api/queue/status',{});assert.equal(q.resourceGuard.active,false);assert.equal(q.resourceGuard.stopReason,'SUSTAINED_MEMORY_PRESSURE');
});
