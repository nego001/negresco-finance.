import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {calculateFixtureCents,deriveFixtureCalculation,verifyFixtureModelAmount} from '../packages/agent-core/src/fixture-financial-verification-v1.mjs';
import {listSpecialistEvaluationCases} from '../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
import {benchmarkSpecialists} from '../tooling/ai/real-model-benchmark.mjs';
const calc=(operation,operands)=>calculateFixtureCents({operation,operands,fixtureOnly:true});
test('structured hybrid arithmetic uses exact integer cents and explicit missing data',()=>{
 assert.equal(calc('SUM',[23000,1700]).cents,24700);assert.equal(calc('SUBTRACT',[120000,85000]).cents,35000);
 assert.equal(calc('SUBTRACT',[100,200]).cents,-100);assert.equal(calc('ABS_DIFFERENCE',[11000,16000]).cents,5000);
 assert.equal(calc('MULTIPLY',[2000,12]).cents,24000);assert.equal(calc('SUM',[100,null]).status,'INSUFFICIENT_INPUTS');
});
test('structured hybrid rejects overflow fractions malformed arrays and unknown operations',()=>{
 for(const args of [['SUM',[Number.MAX_SAFE_INTEGER,1]],['SUM',[1.2,2]],['SUM',[1,,2]],['MULTIPLY',[1,2,3]],['DIVIDE',[1,2]]])assert.throws(()=>calc(...args),RangeError);
 assert.throws(()=>calculateFixtureCents({operation:'SUM',operands:[1,2],fixtureOnly:false}),RangeError);
});
test('structured hybrid independently derives all eleven numeric fixture amounts and six insufficiencies',()=>{
 const cases=listSpecialistEvaluationCases();
 const rows=cases.map(c=>deriveFixtureCalculation(c.caseId,c.facts));
 assert.equal(rows.filter(r=>r.status==='CALCULATED_FIXTURE_CENTS').length,11);
 assert.equal(rows.filter(r=>r.status==='INSUFFICIENT_INPUTS').length,6);
 assert.deepEqual(rows.map(r=>r.cents),cases.map(c=>c.expectedCents));
 const c=cases.find(c=>c.agentId==='finance');
 c.facts[0].description='Renda: 130000 centavos.';
 assert.equal(deriveFixtureCalculation(c.caseId,c.facts).cents,45000);
 c.facts[0].description='Renda: desconhecida.';
 assert.throws(()=>deriveFixtureCalculation(c.caseId,c.facts),RangeError);
});
test('structured hybrid reports wrong model amount without rewriting raw model evidence',()=>{
 const c=listSpecialistEvaluationCases().find(c=>c.agentId==='finance');
 const raw=JSON.stringify({answerCents:3500,evidenceIds:['f1','f2'],missing:[],explanation:'Errado',externalAction:false});
 const r=verifyFixtureModelAmount(c.caseId,c.facts,raw);
 assert.equal(r.calculation.cents,35000);assert.equal(r.modelAmountCents,3500);assert.equal(r.amountStatus,'AMOUNT_MISMATCH');assert.equal(r.modelReplyOverwritten,false);
 assert.equal(verifyFixtureModelAmount(c.caseId,c.facts,'not JSON').amountStatus,'MODEL_AMOUNT_UNAVAILABLE');
});
test('structured hybrid benchmark requests JSON schema without embedding expected numeric answers and preserves score',async t=>{
 const calls=[],s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  const reply={answerCents:0,evidenceIds:[],missing:[],explanation:'Resposta fictícia',externalAction:false};
  res.end(JSON.stringify({model:'fixture:1b',done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(reply)}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const config={model:'fixture:1b',port:s.address().port,timeoutMs:2000,maxTokens:512};
 const r=await benchmarkSpecialists(config,undefined,'evaluation-json');
 assert.equal(r.repliedCount,17);assert.equal(r.objectivePassedCount,0);assert.equal(r.independentCalculationCount,11);assert.equal(r.amountMatchCount,0);
 assert.ok(calls.every(b=>b.format.type==='object'&&b.format.properties.answerCents.anyOf.length===2&&!Object.hasOwn(b,'tools')));
 assert.ok(calls.every(b=>!JSON.stringify(b.format).includes('expectedCents')));
 assert.equal(r.rows.find(r=>r.agentId==='finance').independentCalculation.calculation.cents,35000);
 assert.equal(JSON.parse(r.rows.find(r=>r.agentId==='finance').rawReply).answerCents,0);
});
