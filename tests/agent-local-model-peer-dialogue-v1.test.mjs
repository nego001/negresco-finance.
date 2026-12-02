import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createLocalModelGroup} from '../packages/agent-core/src/local-model-group-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
async function fixture(t,outputs=[]){
 const calls=[],s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const b=JSON.parse(Buffer.concat(chunks).toString());calls.push(b);
  const i=calls.length-1,out=i<2?'Opinião fictícia '+i:outputs[i-2];
  if(out===undefined){res.statusCode=503;res.end();return;}
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:typeof out==='string'?out:JSON.stringify(out)}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const config={model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512};
 return {calls,config,group:createLocalModelGroup(config)};
}
const reply=(kind,targetAgentId,text='Análise fictícia')=>({kind,targetAgentId,text,externalAction:false});
const question=reply('QUESTION','goals'),answer=reply('ANSWER','finance');
const req={turnId:2,sourceAgentId:'finance',targetAgentId:'goals',maxRounds:2,expectedRevision:2,fixtureOnly:true,allowLocalInference:true};
async function setup(x){
 x.group.configure({participants:['finance','goals'],expectedRevision:0});
 await x.group.send({message:'Cenário fictício',targetAgentId:null,expectedRevision:1,fixtureOnly:true,allowLocalInference:true});
}
test('peer dialogue alternates bounded model calls with explicit recipient and original opinions',async t=>{
 const x=await fixture(t,[question,answer,reply('COUNTERPROPOSAL','goals'),answer]);await setup(x);
 const v=await x.group.debate(req);
 assert.equal(v.status,'ROUND_LIMIT');assert.equal(v.revision,3);assert.equal(v.dialogue.modelCalls,4);
 assert.deepEqual(v.dialogue.messages.map(m=>m.agentId),['finance','goals','finance','goals']);
 assert.equal(v.turns[0].dialogue.messages.length,4);assert.equal(v.dialogue.consensusVerified,false);
 assert.ok(x.calls.every(b=>!Object.hasOwn(b,'tools')));
 const prompt=JSON.parse(x.calls[3].messages[1].content).question;
 assert.match(prompt,/Opinião fictícia/);assert.match(prompt,/não são verificadas/);assert.match(prompt,/QUESTION/);
});
test('peer dialogue stops immediately when additional data is requested',async t=>{
 const x=await fixture(t,[question,reply('NEEDS_DATA','finance','Falta o orçamento.')]);await setup(x);
 const v=await x.group.debate({...req,maxRounds:3});assert.equal(v.status,'ADDITIONAL_DATA_REQUIRED');assert.equal(v.dialogue.modelCalls,2);assert.equal(x.calls.length,4);
});
test('peer dialogue honors a specialist stop without another call',async t=>{
 const x=await fixture(t,[reply('STOP','goals')]);await setup(x);
 const v=await x.group.debate(req);assert.equal(v.status,'SPECIALIST_STOP_REQUESTED');assert.equal(v.dialogue.modelCalls,1);
});
test('peer dialogue rejects wrong recipient and action claims without forwarding invalid content',async t=>{
 const x=await fixture(t,[{...question,targetAgentId:'pix'}]);await setup(x);
 const v=await x.group.debate(req);assert.equal(v.status,'INCOMPLETE_DIALOGUE');assert.equal(v.dialogue.messages[0].opinion,null);assert.equal(v.dialogue.modelCalls,1);
 assert.equal(x.calls.length,3);assert.equal(v.dialogue.externalExecutionAuthorized,false);
});
test('peer dialogue forbids replay, stale requests, nonmembers and excessive rounds',async t=>{
 const x=await fixture(t,[question,answer]);await setup(x);
 for(const r of [{...req,targetAgentId:'pix'},{...req,targetAgentId:'finance'},{...req,maxRounds:4},{...req,fixtureOnly:false}])await assert.rejects(x.group.debate(r),RangeError);
 assert.equal((await x.group.debate({...req,expectedRevision:1})).status,'STALE_GROUP');
 const c=new AbortController();c.abort();assert.equal((await x.group.debate(req,c.signal)).status,'CANCELLED');assert.equal(x.calls.length,2);
 await x.group.debate({...req,maxRounds:1});await assert.rejects(x.group.debate({...req,expectedRevision:3}),RangeError);
 assert.equal(x.calls.length,4);
});
test('peer dialogue preserves a valid question on provider failure and does not invent an answer',async t=>{
 const x=await fixture(t,[question]);await setup(x);
 const v=await x.group.debate(req);assert.equal(v.status,'INCOMPLETE_DIALOGUE');assert.equal(v.dialogue.messages[0].opinion.kind,'QUESTION');assert.equal(v.dialogue.messages[1].opinion,null);assert.equal(v.dialogue.modelCalls,2);
});
test('peer dialogue workspace endpoint requires explicit consent and uses group revision',async t=>{
 const x=await fixture(t,[question,answer]),s=createIntelligenceWorkspace(x.config);
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=(path,b,token=cat.token)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(b)});
 await post('/api/group/configure',{participants:['finance','goals'],expectedRevision:0});
 await post('/api/group/send',{message:'Fictício',targetAgentId:null,expectedRevision:1,fixtureOnly:true});
 const {allowLocalInference,...r}=req;
 assert.equal((await post('/api/group/debate',r,'bad')).status,403);
 assert.equal((await post('/api/group/debate',{...r,fixtureOnly:false})).status,400);
 const v=await(await post('/api/group/debate',{...r,maxRounds:1})).json();assert.equal(v.status,'ROUND_LIMIT');assert.equal(v.revision,3);assert.equal(x.calls.length,4);
});
