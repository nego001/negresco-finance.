import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createLocalModelConversations} from '../packages/agent-core/src/local-model-conversation-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
async function fixture(t){
 const calls=[];let mode='ok';
 const provider=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  if(mode==='fail'){res.statusCode=503;res.end();return;}
  if(mode==='hang')return;
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia '+calls.length}}));
 });
 provider.listen(0,'127.0.0.1');await once(provider,'listening');
 t.after(()=>{provider.closeAllConnections();return new Promise(r=>provider.close(r));});
 const config={model:'fixture:1b',port:provider.address().port,timeoutMs:2000,maxTokens:512};
 return {calls,config,chat:createLocalModelConversations(config),mode:v=>mode=v};
}
const req=(agentId,message,expectedRevision=0)=>({agentId,message,expectedRevision,fixtureOnly:true,allowLocalInference:true});
const question=b=>JSON.parse(b.messages[1].content).question;
test('conversation carries completed previous turns in explicitly unverified context',async t=>{
 const x=await fixture(t),a=await x.chat.send(req('finance','Cenário A'));
 assert.equal(a.revision,1);assert.equal(a.status,'UNVERIFIED_MODEL_REPLY');
 const b=await x.chat.send(req('finance','E depois?',1));
 assert.equal(b.revision,2);assert.equal(b.historyTurnsUsed,1);assert.match(question(x.calls[1]),/Cenário A/);assert.match(question(x.calls[1]),/NÃO verificadas/);
 assert.equal(b.persisted,false);assert.equal(b.responseTruthVerified,false);
});
test('conversation isolates specialist history and explicit peer question does not copy source',async t=>{
 const x=await fixture(t);await x.chat.send(req('finance','MARCADOR_PRIVADO_FICTICIO'));
 const r=await x.chat.consultPeer({sourceAgentId:'finance',targetAgentId:'goals',message:'Outra pergunta fictícia',expectedRevision:0,fixtureOnly:true,allowLocalInference:true});
 assert.equal(r.sourceHistoryShared,false);assert.equal(r.automaticDelegation,false);
 assert.ok(!question(x.calls[1]).includes('MARCADOR_PRIVADO_FICTICIO'));assert.equal(x.chat.read('finance').turns.length,1);assert.equal(x.chat.read('goals').turns.length,1);
});
test('conversation rejects stale revisions and invalid messages without provider calls',async t=>{
 const x=await fixture(t);await x.chat.send(req('finance','Primeira'));
 assert.equal((await x.chat.send(req('finance','Repetida'))).status,'STALE_CONVERSATION');
 await assert.rejects(x.chat.send(req('operations','Teste')),RangeError);
 await assert.rejects(x.chat.send({...req('finance','Teste',1),fixtureOnly:false}),RangeError);
 assert.equal(x.calls.length,1);
});
test('conversation does not commit failed or cancelled provider turns',async t=>{
 const x=await fixture(t);x.mode('fail');
 assert.equal((await x.chat.send(req('finance','Teste'))).status,'PROVIDER_HTTP_ERROR');
 const c=new AbortController();c.abort();
 assert.equal((await x.chat.send(req('finance','Teste'),c.signal)).status,'CANCELLED');
 assert.deepEqual(x.chat.read('finance').turns,[]);assert.equal(x.chat.read('finance').revision,0);
});
test('conversation bounds retained turns and prompt budget, and clear invalidates stale requests',async t=>{
 const x=await fixture(t);
 for(let i=0;i<8;i++)await x.chat.send(req('finance','a'.repeat(390)+i,i));
 const v=x.chat.read('finance');assert.equal(v.turns.length,6);assert.equal(v.turns[0].turnId,3);
 assert.ok(x.calls.every(b=>question(b).length<=1600));assert.match(question(x.calls.at(-1)),/"historyOmitted":true/);
 const c=x.chat.clear('finance',8);assert.equal(c.revision,9);assert.equal(c.turns.length,0);
 assert.equal((await x.chat.send(req('finance','stale',8))).status,'STALE_CONVERSATION');
});
test('conversation serializes overlapping sends and prevents clear while busy',async t=>{
 const x=await fixture(t),a=x.chat.send(req('finance','Primeira'));
 const b=await x.chat.send(req('finance','Segunda'));
 assert.equal(b.status,'CONVERSATION_BUSY');
 assert.throws(()=>x.chat.clear('finance',0),RangeError);
 await a;assert.equal(x.calls.length,1);
});
test('conversation workspace endpoints require token and expose only explicitly requested chat',async t=>{
 const x=await fixture(t),s=createIntelligenceWorkspace(x.config);
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=(path,b,token=cat.token)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(b)});
 assert.equal((await post('/api/chat/read',{agentId:'finance'},'wrong')).status,403);
 const v=await(await post('/api/chat/send',{agentId:'finance',message:'Cenário fictício',expectedRevision:0,fixtureOnly:true})).json();
 assert.equal(v.status,'UNVERIFIED_MODEL_REPLY');
 assert.equal((await(await post('/api/chat/read',{agentId:'goals'})).json()).turns.length,0);
 const c=await(await post('/api/chat/clear',{agentId:'finance',expectedRevision:1})).json();
 assert.equal(c.turns.length,0);assert.equal(x.calls.length,1);
});
