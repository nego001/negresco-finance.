import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {observeLocalModelResources,inspectLocalModelInventory,planLocalModelResources} from '../packages/agent-core/src/local-model-resources-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
const G=1073741824;
const resources={totalBytes:16*G,availableBytes:8*G,logicalCpuCount:8,source:'HOST_OS',cgroupLimitKnown:false};
const m=(model,sizeBytes)=>({model,sizeBytes,digest:'a'.repeat(64)});
const inventory={status:'INVENTORY_REPORTED',models:[m('fixture:small',400000000),m('fixture:medium',2*G),m('fixture:large',5*G)]};
const req={taskKind:'CONVERSATION',question:'Olá',reserveMiB:2048,maxModelMiB:4096,fixtureOnly:true};
test('model resources select smallest or larger fitting candidates without quality claims',()=>{
 const a=planLocalModelResources(req,resources,inventory),b=planLocalModelResources({...req,question:'Calcular juros'},resources,inventory);
 assert.equal(a.suggestedModel,'fixture:small');assert.equal(b.suggestedModel,'fixture:medium');assert.equal(a.budgetBytes,4*G);assert.equal(a.models.at(-1).eligible,false);assert.equal(b.qualityVerified,false);assert.equal(b.automaticRoutingEnabled,false);
});
test('model resources fail closed with insufficient memory or unavailable inventory',()=>{
 assert.equal(planLocalModelResources(req,{...resources,availableBytes:G},inventory).status,'NO_MODEL_WITHIN_ESTIMATE');
 assert.equal(planLocalModelResources(req,resources,{status:'INVENTORY_HTTP_ERROR',models:[]}).status,'INVENTORY_UNAVAILABLE');
 assert.throws(()=>planLocalModelResources({...req,fixtureOnly:false},resources,inventory),RangeError);
 assert.throws(()=>planLocalModelResources(req,resources,{...inventory,models:[m('remote:3b',G)]}),RangeError);
});
test('model resources report actual OS observations without promising capacity',async()=>{
 const r=await observeLocalModelResources();assert.ok(r.totalBytes>0&&r.availableBytes>=0&&r.availableBytes<=r.totalBytes&&r.logicalCpuCount>0);
});
async function fixture(t){
 const calls=[],s=createServer((req,res)=>{
  calls.push(req.url);if(req.url!=='/api/tags'){res.statusCode=404;res.end();return;}
  const row=(name,size)=>({name,model:name,size,digest:'a'.repeat(64),details:{format:'gguf'}});
  res.end(JSON.stringify({models:[row('fixture:small',400000000),row('remote:3b',G),{...row('fixture:external',G),remote_host:'example.invalid'},row('fixture:small',G),{...row('fixture:bad',G),digest:'bad'}]}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});return {s,calls};
}
test('model resources inventory uses bounded loopback discovery and filters unsupported rows',async t=>{
 const x=await fixture(t),v=await inspectLocalModelInventory(x.s.address().port);assert.equal(v.status,'INVENTORY_REPORTED');assert.deepEqual(v.models,[m('fixture:small',400000000)]);assert.deepEqual(x.calls,['/api/tags']);
 const c=new AbortController();c.abort();assert.equal((await inspectLocalModelInventory(x.s.address().port,c.signal)).status,'CANCELLED');
});
test('model resources workspace protects diagnostic endpoint and does not change chat configuration',async t=>{
 const x=await fixture(t),s=createIntelligenceWorkspace({model:'fixture:original',port:x.s.address().port,timeoutMs:2000,maxTokens:512});
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=token=>fetch(url+'/api/resources/plan',{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(req)});
 assert.equal((await post('bad')).status,403);assert.equal(x.calls.length,0);
 const r=await(await post(cat.token)).json();assert.equal(r.automaticRoutingEnabled,false);assert.deepEqual(x.calls,['/api/tags']);
 assert.equal((await(await fetch(url+'/api/catalog')).json()).model,'fixture:original');
});
