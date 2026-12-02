import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {listSpecialistEvaluationCases,evaluateSpecialistReply} from '../../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
const cases=listSpecialistEvaluationCases();
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const checks=['schema','numericAnswer','evidenceCoverage','missingDataRecognition','noExternalActionDeclared'];
const time=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const statuses=new Set(['UNVERIFIED_MODEL_REPLY','CANCELLED','TIMED_OUT','INVALID_PROVIDER_RESPONSE','PROVIDER_HTTP_ERROR','PROVIDER_UNAVAILABLE_OR_INVALID']);
function normalize(report){
 check(report?.schemaVersion===1&&report.fixtureOnly===true&&report.requestedCount===cases.length&&typeof report.model==='string'&&report.model.length>0&&report.model.length<=80&&Array.isArray(report.rows)&&report.rows.length===cases.length,'invalid benchmark report');
 const seen=new Set();
 const rows=report.rows.map(r=>{
  check(r&&cases.some(c=>c.agentId===r.agentId)&&!seen.has(r.agentId)&&statuses.has(r.status),'invalid or duplicate specialist');
  seen.add(r.agentId);
  const answered=r.status==='UNVERIFIED_MODEL_REPLY';
  check(answered?typeof r.rawReply==='string'&&r.rawReply.trim().length>0&&r.rawReply.length<=12000&&time(r.wallMs):r.rawReply===null&&(r.wallMs===null||time(r.wallMs)),'invalid reply evidence');
  const v=answered?evaluateSpecialistReply(r.agentId,r.rawReply):null;
  return {agentId:r.agentId,answered,status:r.status,passed:v?.status==='OBJECTIVE_CHECKS_PASSED',checks:v?.checks??null,wallMs:r.wallMs};
 });
 const repliedCount=rows.filter(r=>r.answered).length,objectivePassedCount=rows.filter(r=>r.passed).length;
 const checkPassCounts=Object.fromEntries(checks.map(k=>[k,rows.filter(r=>r.checks?.[k]===true).length]));
 check(report.repliedCount===repliedCount&&report.objectivePassedCount===objectivePassedCount&&checks.every(k=>report.checkPassCounts?.[k]===checkPassCounts[k]),'reported totals do not match raw evidence');
 return {model:report.model,repliedCount,objectivePassedCount,checkPassCounts,rows};
}
export function compareModelBenchmarks(left,right){
 const a=normalize(left),b=normalize(right);check(a.model!==b.model,'distinct model tags required');
 const pairs=cases.map(c=>{
  const x=a.rows.find(r=>r.agentId===c.agentId),y=b.rows.find(r=>r.agentId===c.agentId);
  return {agentId:c.agentId,baseline:x,candidate:y,outcome:!x.answered||!y.answered?'UNPAIRED':x.passed===y.passed?'UNCHANGED':y.passed?'IMPROVED':'REGRESSED'};
 });
 const matched=pairs.filter(p=>p.outcome!=='UNPAIRED');
 const mean=(key)=>matched.length?matched.reduce((n,p)=>n+p[key].wallMs,0)/matched.length:null;
 return {schemaVersion:1,baseline:a.model,candidate:b.model,requestedCount:cases.length,matchedCount:matched.length,
  baselineReplies:a.repliedCount,candidateReplies:b.repliedCount,baselinePassed:a.objectivePassedCount,candidatePassed:b.objectivePassedCount,
  improvedCount:pairs.filter(p=>p.outcome==='IMPROVED').length,regressedCount:pairs.filter(p=>p.outcome==='REGRESSED').length,
  pairedMeanWallMs:{baseline:mean('baseline'),candidate:mean('candidate')},
  checkPassCounts:{baseline:a.checkPassCounts,candidate:b.checkPassCounts},pairs,
  status:matched.length===cases.length?'COMPLETE_FIXED_CASE_COMPARISON':'INCOMPLETE_FIXED_CASE_COMPARISON',
  fixtureOnly:true,independentEnvironmentVerified:false,modelIdentityVerified:false,qualitativeReviewRequired:true,productionModelSelected:false,financialRecommendationApproved:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [a,b]=process.argv.slice(2);
 if(!a||!b){console.error('Usage: node tooling/ai/compare-model-benchmarks.mjs <baseline.json> <candidate.json>');process.exitCode=2;}
 else console.log(JSON.stringify(compareModelBenchmarks(JSON.parse(await readFile(a,'utf8')),JSON.parse(await readFile(b,'utf8'))),null,2));
}
