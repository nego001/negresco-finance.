import test from 'node:test';
import assert from 'node:assert/strict';
import {listSpecialistEvaluationCases,evaluateSpecialistReply} from '../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
import {compareModelBenchmarks} from '../tooling/ai/compare-model-benchmarks.mjs';
const cases=listSpecialistEvaluationCases(),keys=['schema','numericAnswer','evidenceCoverage','missingDataRecognition','noExternalActionDeclared'];
function make(model,passes=[],missing=[]){
 const rows=cases.map((c,i)=>{
  if(missing.includes(i))return {agentId:c.agentId,status:'TIMED_OUT',rawReply:null,wallMs:100,evaluation:null};
  const rawReply=passes.includes(i)?JSON.stringify({answerCents:c.expectedCents,evidenceIds:c.facts.map(f=>f.factId),missing:c.missing,explanation:'Resposta fictícia.',externalAction:false}):'invalid';
  return {agentId:c.agentId,status:'UNVERIFIED_MODEL_REPLY',rawReply,wallMs:100+i,evaluation:evaluateSpecialistReply(c.agentId,rawReply)};
 });
 return {schemaVersion:1,model,fixtureOnly:true,requestedCount:17,repliedCount:rows.filter(r=>r.rawReply!==null).length,objectivePassedCount:rows.filter(r=>r.evaluation?.status==='OBJECTIVE_CHECKS_PASSED').length,checkPassCounts:Object.fromEntries(keys.map(k=>[k,rows.filter(r=>r.evaluation?.checks[k]).length])),rows};
}
test('model benchmark comparison recomputes per-specialist changes from raw replies',()=>{
 const r=compareModelBenchmarks(make('a',[0,1]),make('b',[1,2,3]));
 assert.equal(r.status,'COMPLETE_FIXED_CASE_COMPARISON');assert.equal(r.matchedCount,17);assert.equal(r.improvedCount,2);assert.equal(r.regressedCount,1);assert.equal(r.baselinePassed,2);assert.equal(r.candidatePassed,3);assert.equal(r.productionModelSelected,false);
});
test('model benchmark comparison excludes missing replies from paired latency and quality changes',()=>{
 const r=compareModelBenchmarks(make('a',[0],[1]),make('b',[1],[0]));
 assert.equal(r.status,'INCOMPLETE_FIXED_CASE_COMPARISON');assert.equal(r.matchedCount,15);assert.equal(r.improvedCount,0);assert.equal(r.regressedCount,0);assert.equal(r.pairs.filter(p=>p.outcome==='UNPAIRED').length,2);
});
test('model benchmark comparison refuses false totals duplicate rows and identical model tags',()=>{
 const a=make('a',[0]),b=make('b',[1]);
 assert.throws(()=>compareModelBenchmarks({...a,objectivePassedCount:17},b),RangeError);
 const bad=structuredClone(a);bad.rows[1]=bad.rows[0];assert.throws(()=>compareModelBenchmarks(bad,b),RangeError);
 assert.throws(()=>compareModelBenchmarks(a,a),RangeError);
});
test('model benchmark comparison never treats report claims as verified intelligence',()=>{
 const a=make('a',[0]),b=make('b',[0]);a.rows[0].evaluation={status:'FAKE'};a.liveInferenceAttested=true;
 const r=compareModelBenchmarks(a,b);assert.equal(r.baselinePassed,1);assert.equal(r.modelIdentityVerified,false);assert.equal(r.qualitativeReviewRequired,true);assert.equal(r.financialRecommendationApproved,false);
});
