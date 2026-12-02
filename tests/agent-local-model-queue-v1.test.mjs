import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createLocalInferenceQueue} from '../packages/agent-core/src/local-model-queue-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('inference queue serializes jobs and bounds interactive priority',async()=>{
 const q=createLocalInferenceQueue(),gate=deferred(),order=[];
 const a=q.submit('COLLECTIVE',async()=>{order.push('first');await gate.promise;});
 const add=(kind,id)=>q.submit(kind,()=>{order.push(id);});
 const b=add('COLLECTIVE','group'),c=add('INTERACTIVE','i1'),d=add('INTERACTIVE','i2'),e=add('INTERACTIVE','i3');
 assert.equal(q.read().pendingCount,4);gate.resolve();
 await Promise.all([a,b,c,d,e]);assert.deepEqual(order,['first','i1','i2','group','i3']);assert.equal(q.read().completed,5);
});
test('inference queue rejects full admission and removes cancelled waiting work',async()=>{
 const q=createLocalInferenceQueue({maxPending:1}),gate=deferred(),c=new AbortController();
 const a=q.submit('INTERACTIVE',()=>gate.promise),b=q.submit('COLLECTIVE',()=>assert.fail('cancelled task ran'),c.signal);
 assert.equal((await q.submit('INTERACTIVE',()=>assert.fail('full task ran'))).status,'QUEUE_FULL');
 c.abort();assert.equal((await b).status,'QUEUE_CANCELLED');assert.equal(q.read().pendingCount,0);gate.resolve();await a;
});
test('inference queue expires waiting tasks without executing them',async()=>{
 const q=createLocalInferenceQueue({maxWaitMs:20}),gate=deferred();
 const a=q.submit('INTERACTIVE',()=>gate.promise),b=q.submit('COLLECTIVE',()=>assert.fail('expired task ran'));
 const hold=setTimeout(()=>{},100);try{assert.equal((await b).status,'QUEUE_EXPIRED');}finally{clearTimeout(hold);gate.resolve();await a;}
 assert.equal(q.read().expired,1);
});
test('inference queue retains the running slot until cancelled work settles',async()=>{
 const q=createLocalInferenceQueue(),gate=deferred(),started=deferred(),c=new AbortController();let next=false;
 const a=q.submit('INTERACTIVE',async()=>{started.resolve();await gate.promise;},c.signal);await started.promise;
 const b=q.submit('INTERACTIVE',()=>{next=true;});c.abort();await Promise.resolve();assert.equal(next,false);
 gate.resolve();await Promise.all([a,b]);assert.equal(next,true);
});
test('inference queue recovers after task rejection',async()=>{
 const q=createLocalInferenceQueue();const a=q.submit('INTERACTIVE',()=>{throw Error('failure');}),b=q.submit('COLLECTIVE',()=>42);
 await assert.rejects(a,/failure/);assert.equal((await b).value,42);
});
test('inference queue workspace serializes simultaneous requests and rechecks stale history',async t=>{
 const G=1073741824,started=deferred(),release=deferred();let calls=0,concurrent=0,peak=0;
 const model='qwen2.5:0.5b',provider=createServer(async(req,res)=>{
  if(req.url==='/api/tags')return res.end(JSON.stringify({models:[{name:model,model,size:400000000,digest:'a'.repeat(64),details:{format:'gguf'}}]}));
  for await(const _ of req){}
  calls++;concurrent++;peak=Math.max(peak,concurrent);if(calls===1){started.resolve();await release.promise;}
  concurrent--;res.end(JSON.stringify({model,done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia'}}));
 });
 provider.listen(0,'127.0.0.1');await once(provider,'listening');
 const s=createIntelligenceWorkspace({model,port:provider.address().port,timeoutMs:5000,maxTokens:512},{automatic:true,resourceDependencies:{observe:async()=>({totalBytes:8*G,availableBytes:8*G,logicalCpuCount:4,source:'HOST_OS',cgroupLimitKnown:false})}});
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(async()=>{release.resolve();for(const x of [s,provider]){x.closeAllConnections();await new Promise(r=>x.close(r));}});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=(path,b,token=cat.token)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(b)});
 const request={agentId:'finance',message:'Teste',expectedRevision:0,fixtureOnly:true};
 const a=post('/api/chat/send',request);await started.promise;
 const b=post('/api/chat/send',request),c=post('/api/chat/send',{...request,agentId:'goals'});
 try{
  let observed=false;for(let i=0;i<100;i++){const v=await(await post('/api/queue/status',{})).json();if(v.pendingCount===2){observed=true;break;}await new Promise(r=>setTimeout(r,10));}
  assert.equal(observed,true);assert.equal((await post('/api/queue/status',{},'bad')).status,403);
 }finally{release.resolve();}
 const [x,y,z]=await Promise.all([a,b,c].map(async r=>(await r).json()));
 assert.equal(x.status,'UNVERIFIED_MODEL_REPLY');assert.equal(y.status,'STALE_CONVERSATION');assert.equal(z.status,'UNVERIFIED_MODEL_REPLY');
 assert.ok(z.queueWaitMs>=0);assert.equal(calls,2);assert.equal(peak,1);
});
