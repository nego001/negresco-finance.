import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createLocalModelGroup} from '../packages/agent-core/src/local-model-group-v1.mjs';
import {createLocalModelConversations} from '../packages/agent-core/src/local-model-conversation-v1.mjs';
import {createPersonalityState,changePersonality} from '../packages/contracts/src/agent-personality-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
async function fixture(t){
 const calls=[];let fail=new Set();
 const s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  if(fail.has(calls.length)){res.statusCode=503;res.end();return;}
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia '+calls.length}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const config={model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512};
 return {calls,config,fail,group:createLocalModelGroup(config)};
}
const req=(message,expectedRevision=1,targetAgentId=null)=>({message,expectedRevision,targetAgentId,fixtureOnly:true,allowLocalInference:true});
const setup=g=>g.configure({participants:['finance','goals','gaming'],expectedRevision:0});
const question=b=>JSON.parse(b.messages[1].content).question;
test('group chat sends independent current turn prompts and attributes replies to participants',async t=>{
 const x=await fixture(t);setup(x.group);
 const v=await x.group.send(req('Cenário fictício'));
 assert.equal(v.status,'GROUP_REPLIES_AVAILABLE');assert.equal(v.revision,2);
 assert.deepEqual(v.turns[0].replies.map(r=>r.agentId),['finance','goals','gaming']);
 assert.equal(x.calls.length,3);assert.ok(x.calls.every(b=>question(b)===question(x.calls[0])));
 assert.equal(v.privateHistoryShared,false);assert.equal(v.responseTruthVerified,false);assert.equal(v.busy,false);
});
test('group chat supports directed followups and retains only group context',async t=>{
 const x=await fixture(t);setup(x.group);
 const privateChat=createLocalModelConversations(x.config);
 await privateChat.send({agentId:'finance',message:'PRIVATE_MARKER',expectedRevision:0,fixtureOnly:true,allowLocalInference:true});
 await x.group.send(req('Pergunta coletiva'));
 const v=await x.group.send(req('E depois?',2,'goals'));
 assert.equal(x.calls.length,5);assert.deepEqual(v.turns[1].replies.map(r=>r.agentId),['goals']);
 assert.match(question(x.calls[4]),/Pergunta coletiva/);assert.doesNotMatch(question(x.calls[4]),/PRIVATE_MARKER/);assert.match(question(x.calls[4]),/não verificado/);
});
test('group chat applies per-agent presentation without granting tools',async t=>{
 const x=await fixture(t),p=changePersonality(createPersonalityState('fixture'),'fixture',{action:'APPLY_PRESET',expectedRevision:0,target:{kind:'AGENT',agentId:'gaming'},preset:'CARIOCA'});
 const g=createLocalModelGroup(x.config,()=>p);setup(g);const v=await g.send(req('Teste'));
 assert.equal(v.personalityRevision,1);assert.match(x.calls[2].messages[0].content,/estilo regional=CARIOCA/);assert.match(x.calls[0].messages[0].content,/estilo regional=STANDARD/);assert.ok(x.calls.every(b=>!Object.hasOwn(b,'tools')));
});
test('group chat records partial replies without inventing failed messages',async t=>{
 const x=await fixture(t);setup(x.group);x.fail.add(2);
 const v=await x.group.send(req('Teste'));assert.equal(v.status,'PARTIAL_GROUP_REPLIES');assert.equal(v.turns[0].replies[1].reply,null);assert.equal(v.turns[0].replies[1].status,'PROVIDER_HTTP_ERROR');
 x.fail.add(4);const w=await x.group.send(req('Teste',2,'finance'));assert.equal(w.status,'NO_GROUP_REPLIES');assert.equal(w.revision,2);assert.equal(w.turns.length,1);
});
test('group chat rejects invalid membership, stale revision, unauthorized target and cancellation',async t=>{
 const x=await fixture(t);
 for(const participants of [['finance','finance'],['finance','operations'],['finance']])assert.throws(()=>x.group.configure({participants,expectedRevision:0}),RangeError);
 setup(x.group);
 assert.equal((await x.group.send(req('Teste',0))).status,'STALE_GROUP');
 await assert.rejects(x.group.send(req('Teste',1,'pix')),RangeError);
 const c=new AbortController();c.abort();assert.equal((await x.group.send(req('Teste'),c.signal)).status,'CANCELLED');assert.equal(x.calls.length,0);
});
test('group chat limits retained rounds and prevents membership changes until clear',async t=>{
 const x=await fixture(t);setup(x.group);
 for(let i=0;i<6;i++)await x.group.send(req('x'.repeat(390)+i,i+1,'finance'));
 const v=x.group.read();assert.equal(v.turns.length,4);assert.equal(v.turns[0].turnId,4);assert.ok(x.calls.every(b=>question(b).length<=1600));
 assert.throws(()=>x.group.configure({participants:['finance','pix'],expectedRevision:7}),RangeError);
 x.group.clear(7);assert.deepEqual(x.group.configure({participants:['finance','pix'],expectedRevision:8}).participants,['finance','pix']);
});
test('group chat workspace endpoints protect access and dispatch only explicit selected participants',async t=>{
 const x=await fixture(t),s=createIntelligenceWorkspace(x.config);
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=(path,b,token=cat.token)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(b)});
 assert.equal((await post('/api/group/read',{},'bad')).status,403);
 const a=await(await post('/api/group/configure',{participants:['finance','goals'],expectedRevision:0})).json();assert.equal(a.revision,1);
 const b=await(await post('/api/group/send',{message:'Fictício',targetAgentId:'goals',expectedRevision:1,fixtureOnly:true})).json();
 assert.equal(b.status,'GROUP_REPLIES_AVAILABLE');assert.equal(x.calls.length,1);
 const p=await(await post('/api/chat/read',{agentId:'goals'})).json();assert.equal(p.turns.length,0);
});
