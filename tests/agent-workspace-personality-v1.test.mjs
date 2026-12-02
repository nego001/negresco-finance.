import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createPersonalityState,changePersonality} from '../packages/contracts/src/agent-personality-v1.mjs';
import {buildLocalSpecialistPrompt} from '../packages/agent-core/src/local-model-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
const owner='fixture';
test('dynamic personality changes typed presentation only and preserves system restrictions',()=>{
 const base=createPersonalityState(owner);
 const next=changePersonality(base,owner,{action:'PATCH',expectedRevision:0,target:{kind:'AGENT',agentId:'negresco'},patch:{sarcasm:88,regionalStyle:'CARIOCA',allowProfanity:true,language:'en-US'}});
 const a=buildLocalSpecialistPrompt('negresco','Teste',[],next)[0].content;
 assert.match(a,/sarcasmo=88/);assert.match(a,/estilo regional=CARIOCA/);assert.match(a,/palavrões=true/);assert.match(a,/Idioma de resposta: en-US/);
 assert.match(a,/Nenhuma ferramenta, autorização/);assert.match(a,/Não invente fontes/);
 const h=buildLocalSpecialistPrompt('finance','Teste',[],next)[0].content;
 assert.match(h,/formalidade=75/);assert.doesNotMatch(h,/sarcasmo=88/);
 assert.throws(()=>buildLocalSpecialistPrompt('finance','Teste',[],createPersonalityState('other')),RangeError);
});
async function start(t){
 const calls=[],provider=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia.'}}));
 });
 provider.listen(0,'127.0.0.1');await once(provider,'listening');
 const s=createIntelligenceWorkspace({model:'fixture:1b',port:provider.address().port,timeoutMs:2000,maxTokens:512});
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(async()=>{for(const x of [s,provider]){x.closeAllConnections();await new Promise(r=>x.close(r));}});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 const post=(path,b,token=cat.token)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json','x-workspace-token':token},body:JSON.stringify(b)});
 const read=async id=>(await post('/api/personality/read',{agentId:id})).json();
 const change=async b=>(await post('/api/personality/change',b)).json();
 return {calls,post,read,change};
}
test('dynamic personality exposes 12 traits and five presets with individual defaults',async t=>{
 const x=await start(t),a=await x.read('finance');assert.equal(a.options.traits.length,12);assert.equal(a.options.presets.length,5);assert.equal(a.preferences.formality,75);assert.equal(a.policy.authorizationGranted,false);assert.equal(x.calls.length,0);
});
test('dynamic personality applies Carioca preset to individual HTTP chat but not other agents',async t=>{
 const x=await start(t),v=await x.change({agentId:'negresco',action:'APPLY_PRESET',expectedRevision:0,preset:'CARIOCA'});
 assert.equal(v.preferences.humor,80);assert.equal(v.preferences.regionalStyle,'CARIOCA');
 const send=agentId=>x.post('/api/chat/send',{agentId,message:'Cenário fictício',expectedRevision:0,fixtureOnly:true});
 assert.equal((await(await send('negresco')).json()).status,'UNVERIFIED_MODEL_REPLY');
 assert.equal((await(await send('finance')).json()).status,'UNVERIFIED_MODEL_REPLY');
 assert.match(x.calls[0].messages[0].content,/estilo regional=CARIOCA/);assert.match(x.calls[1].messages[0].content,/estilo regional=STANDARD/);
 assert.ok(x.calls.every(c=>!Object.hasOwn(c,'tools')));
});
test('dynamic personality rejects stale or protected changes without modifying configuration',async t=>{
 const x=await start(t);
 assert.equal((await x.post('/api/personality/change',{agentId:'finance',action:'PATCH',expectedRevision:0,patch:{authorizationGranted:true}})).status,400);
 assert.equal((await x.post('/api/personality/change',{agentId:'finance',action:'PATCH',expectedRevision:0,patch:{humor:101}})).status,400);
 assert.equal((await x.post('/api/personality/change',{agentId:'finance',action:'RESET',expectedRevision:0},'wrong')).status,403);
 const v=await x.change({agentId:'finance',action:'PATCH',expectedRevision:0,patch:{humor:42}});assert.equal(v.revision,1);
 assert.equal((await x.post('/api/personality/change',{agentId:'finance',action:'RESET',expectedRevision:0})).status,409);
 assert.equal((await x.read('finance')).preferences.humor,42);assert.equal(x.calls.length,0);
});
test('dynamic personality reset restores defaults while retaining other agent preferences',async t=>{
 const x=await start(t);await x.change({agentId:'finance',action:'PATCH',expectedRevision:0,patch:{humor:99}});
 await x.change({agentId:'goals',action:'PATCH',expectedRevision:1,patch:{humor:12}});
 const v=await x.change({agentId:'finance',action:'RESET',expectedRevision:2});
 assert.equal(v.preferences.humor,40);assert.equal((await x.read('goals')).preferences.humor,12);assert.equal(v.policy.persisted,false);
});
