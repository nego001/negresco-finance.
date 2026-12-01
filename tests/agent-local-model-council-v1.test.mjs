import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {runLocalModelCouncil} from '../packages/agent-core/src/local-model-council-v1.mjs';
const request={participants:['finance','goals','guardian'],proposition:'É prudente gastar toda a reserva fictícia?',facts:[{factId:'reserve',description:'Reserva fictícia de 60000 centavos.'}],fixtureOnly:true,allowLocalInference:true,maxCouncilMs:10000};
const assessment=(position='OPPOSE')=>({position,evidenceIds:['reserve'],reason:'Cenário fictício.',externalAction:false});
const review=(targetAgentId,verdict='AGREE')=>({targetAgentId,verdict,evidenceIds:['reserve'],reason:'Revisão fictícia.',externalAction:false});
async function server(t,outputs){
 const calls=[];const s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const body=JSON.parse(Buffer.concat(chunks).toString());calls.push(body);
  const out=outputs[calls.length-1];
  if(out===undefined){res.statusCode=503;res.end();return;}
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(out)}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 return {calls,config:{model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512}};
}
test('model council makes independent first round then directed peer reviews without tools',async t=>{
 const x=await server(t,[assessment(),assessment(),assessment(),review('goals'),review('guardian'),review('finance')]);
 const v=await runLocalModelCouncil(request,x.config);
 assert.equal(x.calls.length,6);assert.equal(v.status,'UNVERIFIED_ALIGNMENT');
 assert.ok(x.calls.slice(0,3).every(c=>!JSON.parse(c.messages[1].content).question.includes('Opinião não verificada')));
 assert.ok(x.calls.slice(3).every(c=>JSON.parse(c.messages[1].content).question.includes('Opinião não verificada')));
 assert.ok(x.calls.every(c=>!Object.hasOwn(c,'tools')));
 assert.equal(v.independentModelsVerified,false);assert.equal(v.consensusIsProof,false);assert.equal(v.financialRecommendationApproved,false);
});
test('model council retains conflicting opinions and explicit objections',async t=>{
 const x=await server(t,[assessment('SUPPORT'),assessment(),assessment(),review('goals','DISAGREE'),review('guardian'),review('finance','DISAGREE')]);
 const v=await runLocalModelCouncil(request,x.config);
 assert.equal(v.status,'DISAGREEMENT_RETAINED');assert.equal(v.positionCounts.SUPPORT,1);assert.equal(v.positionCounts.OPPOSE,2);
 assert.equal(v.disagreements.length,2);assert.equal(v.assessments[0].opinion.position,'SUPPORT');
});
test('model council preserves insufficiency rather than declaring consensus',async t=>{
 const x=await server(t,[assessment(),assessment('INSUFFICIENT'),assessment(),review('goals','INSUFFICIENT'),review('guardian'),review('finance')]);
 const v=await runLocalModelCouncil(request,x.config);assert.equal(v.status,'INSUFFICIENT_EVIDENCE');assert.equal(v.uncertain,true);
});
test('model council rejects fabricated evidence and skips reviews with missing assessment',async t=>{
 const x=await server(t,[assessment(),{...assessment(),evidenceIds:['invented']},assessment(),review('finance')]);
 const v=await runLocalModelCouncil(request,x.config);
 assert.equal(v.assessments[1].status,'INVALID_OPINION');assert.equal(v.reviews[0].status,'ASSESSMENT_UNAVAILABLE');assert.equal(v.reviews[1].status,'ASSESSMENT_UNAVAILABLE');
 assert.equal(x.calls.length,4);assert.equal(v.status,'INCOMPLETE_COUNCIL');
});
test('model council rejects misattributed review and external action declaration',async t=>{
 const x=await server(t,[assessment(),assessment(),assessment(),review('finance'),{...review('guardian'),externalAction:true},review('finance')]);
 const v=await runLocalModelCouncil(request,x.config);
 assert.equal(v.reviews[0].status,'INVALID_OPINION');assert.equal(v.reviews[1].status,'INVALID_OPINION');assert.equal(v.incomplete,true);
});
test('model council does not manufacture votes after provider failure',async t=>{
 const x=await server(t,[]),v=await runLocalModelCouncil(request,x.config);
 assert.equal(x.calls.length,3);assert.equal(v.status,'INCOMPLETE_COUNCIL');assert.equal(v.positionCounts.OPPOSE,0);
 assert.ok(v.assessments.every(a=>a.opinion===null));assert.ok(v.reviews.every(a=>a.opinion===null));
});
test('model council validates entire request before HTTP and respects pre-abort',async t=>{
 const x=await server(t,[]);
 for(const r of [{...request,participants:['finance','finance','guardian']},{...request,participants:['finance','goals','operations']},{...request,fixtureOnly:false},{...request,facts:[{factId:'x',description:''}]}])await assert.rejects(runLocalModelCouncil(r,x.config),RangeError);
 const c=new AbortController();c.abort();const v=await runLocalModelCouncil(request,x.config,c.signal);
 assert.equal(v.status,'CANCELLED');assert.equal(x.calls.length,0);
});
