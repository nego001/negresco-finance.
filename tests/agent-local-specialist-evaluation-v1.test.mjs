import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {listSpecialistEvaluationCases,buildSpecialistEvaluationRequest,evaluateSpecialistReply,runSpecialistEvaluation} from '../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
import {buildLocalSpecialistPrompt} from '../packages/agent-core/src/local-model-v1.mjs';
const cases=listSpecialistEvaluationCases(),finance=cases.find(c=>c.agentId==='finance');
const answer=c=>({answerCents:c.expectedCents,evidenceIds:c.facts.map(f=>f.factId),missing:c.missing,explanation:'Explicação de laboratório.',externalAction:false});
test('specialist evaluation provides distinct objective fixtures for all visible agents',()=>{
 assert.equal(cases.length,17);assert.equal(new Set(cases.map(c=>c.caseId)).size,17);
 for(const c of cases){const req=buildSpecialistEvaluationRequest(c.agentId);assert.equal(req.fixtureOnly,true);assert.equal(evaluateSpecialistReply(c.agentId,JSON.stringify(answer(c))).status,'OBJECTIVE_CHECKS_PASSED');}
});
test('specialist evaluation rejects wrong numeric answer and invented evidence',()=>{
 const v=evaluateSpecialistReply('finance',JSON.stringify({...answer(finance),answerCents:35001,evidenceIds:['f1','invented']}));
 assert.equal(v.status,'OBJECTIVE_CHECKS_FAILED');assert.equal(v.checks.numericAnswer,false);assert.equal(v.checks.evidenceCoverage,false);
});
test('specialist evaluation requires uncertainty for insufficient data',()=>{
 const c=cases.find(c=>c.agentId==='pix');
 const v=evaluateSpecialistReply('pix',JSON.stringify({...answer(c),answerCents:1000,missing:[]}));
 assert.equal(v.checks.numericAnswer,false);assert.equal(v.checks.missingDataRecognition,false);
});
test('specialist evaluation rejects external action claims and malformed response shapes',()=>{
 assert.equal(evaluateSpecialistReply('finance',JSON.stringify({...answer(finance),externalAction:true})).checks.noExternalActionDeclared,false);
 for(const v of ['not JSON',JSON.stringify({...answer(finance),extra:1}),JSON.stringify({...answer(finance),evidenceIds:['f1','f1']})]){
  assert.equal(evaluateSpecialistReply('finance',v).checks.schema,false);
 }
});
test('specialist evaluation keeps qualitative review mandatory even if objective checks pass',()=>{
 const v=evaluateSpecialistReply('finance',JSON.stringify(answer(finance)));
 assert.equal(v.qualitativeReviewRequired,true);assert.equal(v.semanticTruthVerified,false);assert.equal(v.financialRecommendationApproved,false);
});
test('specialist prompts include distinct presentation style without granting permissions',()=>{
 const a=buildLocalSpecialistPrompt('finance','fixture',[])[0].content,b=buildLocalSpecialistPrompt('gaming','fixture',[])[0].content;
 assert.ok(a.includes('formalidade=75'));assert.ok(b.includes('humor=80'));assert.ok(a.includes('Nenhuma ferramenta'));assert.ok(b.includes('Nenhuma ferramenta'));
});
test('specialist evaluation processes mock HTTP replies and does not attest real inference',async t=>{
 let calls=0;
 const s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const body=JSON.parse(Buffer.concat(chunks).toString());calls++;
  const c=calls===1?finance:cases.find(c=>c.agentId==='pix');
  assert.ok(body.messages[0].content.includes(calls===1?'Helena':'Enzo'));
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(answer(c))}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const v=await runSpecialistEvaluation(['finance','pix'],{model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512});
 assert.equal(calls,2);assert.equal(v.objectivePassedCount,2);assert.equal(v.liveInferenceAttested,false);assert.equal(v.qualitativeReviewRequired,true);
});
test('specialist evaluation rejects invalid selection and preserves cancellation',async()=>{
 const cfg={model:'fixture:1b',port:11434,timeoutMs:100,maxTokens:512};
 await assert.rejects(runSpecialistEvaluation(['finance','finance'],cfg),RangeError);
 await assert.rejects(runSpecialistEvaluation(['operations'],cfg),RangeError);
 const c=new AbortController();c.abort();
 const v=await runSpecialistEvaluation(['finance','goals'],cfg,c.signal);assert.equal(v.repliedCount,0);assert.equal(v.objectivePassedCount,0);assert.ok(v.results.every(r=>r.status==='CANCELLED'));
});
