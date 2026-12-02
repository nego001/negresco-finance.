import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
async function start(t){
 let calls=0;const provider=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls++;
  const q=JSON.parse(JSON.parse(Buffer.concat(chunks)).messages[1].content).question;
  const target=q.match(/"agentId":"([^"]+)"/)?.[1];
  const common={evidenceIds:['target','reserve'],reason:'Opinião fictícia.',externalAction:false};
  const answer=q.includes('answerCents')?{answerCents:35000,evidenceIds:['f1','f2'],missing:[],explanation:'Resposta fictícia.',externalAction:false}:target?{targetAgentId:target,verdict:'AGREE',...common}:{position:'OPPOSE',...common};
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(answer)}}));
 });provider.listen(0,'127.0.0.1');await once(provider,'listening');
 const s=createIntelligenceWorkspace({model:'fixture:1b',port:provider.address().port,timeoutMs:2000,maxTokens:512});
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(async()=>{for(const x of [s,provider]){x.closeAllConnections();await new Promise(r=>x.close(r));}});
 const url='http://127.0.0.1:'+s.address().port;
 const catalog=await (await fetch(url+'/api/catalog')).json();
 const post=(path,data,headers={})=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json',origin:url,'x-workspace-token':catalog.token,...headers},body:JSON.stringify(data)});
 return {url,catalog,post,calls:()=>calls};
}
test('workspace serves real HTML and lists 17 specialists with no provider calls',async t=>{
 const x=await start(t),r=await fetch(x.url),html=await r.text();
 assert.equal(r.status,200);assert.match(html,/Intelligence Workspace/);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.equal(x.catalog.agents.length,17);assert.equal(x.catalog.cases.length,17);assert.equal(x.calls(),0);
 assert.equal((await fetch(x.url+'/workspace-client.mjs')).status,200);
});
test('workspace runs individual evaluation via HTTP without approving advice',async t=>{
 const x=await start(t),r=await x.post('/api/individual',{agentId:'finance'}),v=await r.json();
 assert.equal(r.status,200);assert.equal(v.objectivePassedCount,1);assert.equal(v.financialRecommendationApproved,false);assert.equal(x.calls(),1);
});
test('workspace previews then approves a council once with real HTTP dispatch',async t=>{
 const x=await start(t),p=await (await x.post('/api/plan',{scenarioId:'goals'})).json();
 assert.equal(p.status,'AWAITING_APPROVAL');assert.equal(x.calls(),0);
 const r=await x.post('/api/approve',{planDigest:p.planDigest,approved:true}),v=await r.json();
 assert.equal(r.status,200);assert.equal(v.status,'UNVERIFIED_ALIGNMENT');assert.equal(x.calls(),8);
 assert.equal((await x.post('/api/approve',{planDigest:p.planDigest,approved:true})).status,409);
});
test('workspace rejects cross-origin, missing token and arbitrary user payload before dispatch',async t=>{
 const x=await start(t);
 assert.equal((await x.post('/api/individual',{agentId:'finance'},{origin:'https://example.invalid'})).status,403);
 assert.equal((await x.post('/api/individual',{agentId:'finance'},{'x-workspace-token':'wrong'})).status,403);
 assert.equal((await x.post('/api/individual',{agentId:'finance',question:'custom'})).status,400);
 assert.equal((await x.post('/api/plan',{scenarioId:'unknown'})).status,400);assert.equal(x.calls(),0);
});
test('workspace discards superseded and declined plans without model dispatch',async t=>{
 const x=await start(t),a=await (await x.post('/api/plan',{scenarioId:'goals'})).json(),b=await (await x.post('/api/plan',{scenarioId:'cash'})).json();
 assert.equal((await x.post('/api/approve',{planDigest:a.planDigest,approved:true})).status,409);
 const v=await (await x.post('/api/approve',{planDigest:b.planDigest,approved:false})).json();assert.equal(v.status,'DECLINED');assert.equal(x.calls(),0);
});
