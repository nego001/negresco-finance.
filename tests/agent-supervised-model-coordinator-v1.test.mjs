import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {prepareSupervisedModelCouncil} from '../packages/agent-core/src/supervised-model-coordinator-v1.mjs';
const req={question:'planejamento de metas',proposition:'A reserva fictícia cobre a meta?',facts:[{factId:'target',description:'Meta de 60000 centavos.'},{factId:'reserve',description:'Reserva de 30000 centavos.'}],fixtureOnly:true,allowLocalInference:true,maxCouncilMs:10000,approvalWindowMs:300000};
async function server(t){
 const calls=[];
 const s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const b=JSON.parse(Buffer.concat(chunks).toString());calls.push(b);
  const q=JSON.parse(b.messages[1].content).question;
  const target=q.match(/"agentId":"([^"]+)"/)?.[1];
  const common={evidenceIds:['target','reserve'],reason:'Cenário fictício.',externalAction:false};
  const content=target?{targetAgentId:target,verdict:'AGREE',...common}:{position:'OPPOSE',...common};
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(content)}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 return {calls,config:{model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512}};
}
test('supervised coordinator selects specialists and previews bounded plan before any inference',async t=>{
 const x=await server(t),r=prepareSupervisedModelCouncil(req,x.config);
 assert.equal(r.plan.status,'AWAITING_APPROVAL');assert.deepEqual(r.plan.participants,['finance','goals','auditor','guardian']);
 assert.equal(r.plan.maximumModelCalls,8);assert.equal(x.calls.length,0);assert.deepEqual(r.plan.toolScopes,[]);
 const v=await r.execute({planDigest:r.plan.planDigest,approved:true});
 assert.equal(x.calls.length,8);assert.equal(v.status,'UNVERIFIED_ALIGNMENT');assert.equal(v.summary.reviewRequired,true);assert.equal(v.coordinatorModelExecuted,false);assert.equal(v.financialRecommendationApproved,false);
});
test('supervised coordinator requires explicit matching approval and refuses duplicate dispatch',async t=>{
 const x=await server(t),r=prepareSupervisedModelCouncil(req,x.config);
 await assert.rejects(r.execute({planDigest:'incorrect',approved:true}),RangeError);
 assert.equal(x.calls.length,0);
 const a={planDigest:r.plan.planDigest,approved:true};
 const [v,w]=await Promise.all([r.execute(a),r.execute(a)]);
 assert.equal(v.status,'UNVERIFIED_ALIGNMENT');assert.equal(w.status,'APPROVAL_ALREADY_CONSUMED');assert.equal(x.calls.length,8);
});
test('supervised coordinator declines or cancels without contacting provider',async t=>{
 const x=await server(t),r=prepareSupervisedModelCouncil(req,x.config);
 assert.equal((await r.execute({planDigest:r.plan.planDigest,approved:false})).status,'DECLINED');
 assert.equal((await r.execute({planDigest:r.plan.planDigest,approved:true})).status,'APPROVAL_ALREADY_CONSUMED');
 const q=prepareSupervisedModelCouncil(req,x.config),c=new AbortController();c.abort();
 assert.equal((await q.execute({planDigest:q.plan.planDigest,approved:true},c.signal)).status,'CANCELLED');assert.equal(x.calls.length,0);
});
test('supervised coordinator asks for missing fixture inputs and rejects ambiguous or multi intent requests',async t=>{
 const x=await server(t);
 const r=prepareSupervisedModelCouncil({...req,facts:[req.facts[0]]},x.config);
 assert.equal(r.plan.status,'CLARIFICATION_REQUIRED');assert.deepEqual(r.plan.missing,['reserve']);assert.equal(r.execute,null);
 for(const question of ['e agora','metas e fluxo de caixa','posso comprar por R$ 100,00']){
  const v=prepareSupervisedModelCouncil({...req,question},x.config);assert.equal(v.plan.status,'CLARIFICATION_REQUIRED');assert.equal(v.execute,null);
 }
 assert.equal(x.calls.length,0);
});
test('supervised coordinator binds immutable internal facts and model to approval',async t=>{
 const x=await server(t),input=structuredClone(req),cfg={...x.config},r=prepareSupervisedModelCouncil(input,cfg);
 input.facts[0].description='Changed';cfg.model='other';r.plan.facts[0].description='Changed again';r.plan.participants.push('pix');
 const v=await r.execute({planDigest:r.plan.planDigest,approved:true});
 assert.equal(v.status,'UNVERIFIED_ALIGNMENT');assert.equal(x.calls.length,8);
 assert.ok(x.calls.every(b=>b.model==='fixture:1b'&&JSON.parse(b.messages[1].content).facts[0].description===req.facts[0].description));
});
test('supervised coordinator expires approval without dispatch',async t=>{
 const x=await server(t),r=prepareSupervisedModelCouncil({...req,approvalWindowMs:100},x.config);
 await new Promise(r=>setTimeout(r,150));
 assert.equal((await r.execute({planDigest:r.plan.planDigest,approved:true})).status,'APPROVAL_EXPIRED');assert.equal(x.calls.length,0);
});
test('supervised coordinator refuses nonfixture data and unsupported configurations',async t=>{
 const x=await server(t);
 assert.throws(()=>prepareSupervisedModelCouncil({...req,fixtureOnly:false},x.config),RangeError);
 assert.throws(()=>prepareSupervisedModelCouncil(req,{...x.config,model:'test:cloud'}),RangeError);
 assert.throws(()=>prepareSupervisedModelCouncil({...req,facts:[...req.facts,req.facts[0]]},x.config),RangeError);
 assert.equal(x.calls.length,0);
});
