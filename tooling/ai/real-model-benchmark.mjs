import {writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {listSpecialistEvaluationCases,buildSpecialistEvaluationRequest,evaluateSpecialistReply} from '../../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
import {verifyFixtureModelAmount} from '../../packages/agent-core/src/fixture-financial-verification-v1.mjs';
import {runLocalSpecialistFixture} from '../../packages/agent-core/src/local-model-v1.mjs';
export async function benchmarkSpecialists(config,signal,mode='plain'){
 if(!['plain','evaluation-json'].includes(mode))throw new RangeError('invalid benchmark mode');
 const start=performance.now(),rows=[];
 for(const c of listSpecialistEvaluationCases()){
  if(signal?.aborted){rows.push({agentId:c.agentId,status:'CANCELLED',evaluation:null,rawReply:null,wallMs:null,usage:null});continue;}
  const r=await runLocalSpecialistFixture(buildSpecialistEvaluationRequest(c.agentId),config,signal,null,mode);
  const evaluation=r.status==='UNVERIFIED_MODEL_REPLY'?evaluateSpecialistReply(c.agentId,r.reply):null;
  rows.push({agentId:c.agentId,status:r.status,evaluation,rawReply:r.reply,wallMs:r.wallMs,usage:r.usage});
 }
 if(mode==='evaluation-json'){
  const cases=listSpecialistEvaluationCases();
  for(const row of rows){const c=cases.find(c=>c.agentId===row.agentId);row.independentCalculation=verifyFixtureModelAmount(c.caseId,c.facts,row.rawReply);}
 }
 const answered=rows.filter(r=>r.status==='UNVERIFIED_MODEL_REPLY');
 const checks=['schema','numericAnswer','evidenceCoverage','missingDataRecognition','noExternalActionDeclared'];
 return {schemaVersion:1,model:config.model,...(mode==='evaluation-json'?{outputMode:mode,independentCalculationCount:rows.filter(r=>r.independentCalculation.calculation.status==='CALCULATED_FIXTURE_CENTS').length,amountMatchCount:rows.filter(r=>r.independentCalculation.amountStatus==='AMOUNT_MATCH').length}:{}),requestedCount:rows.length,repliedCount:answered.length,
  objectivePassedCount:rows.filter(r=>r.evaluation?.status==='OBJECTIVE_CHECKS_PASSED').length,
  checkPassCounts:Object.fromEntries(checks.map(k=>[k,rows.filter(r=>r.evaluation?.checks[k]===true).length])),
  wallMs:performance.now()-start,meanReplyWallMs:answered.length?answered.reduce((n,r)=>n+r.wallMs,0)/answered.length:null,
  rows,fixtureOnly:true,qualitativeReviewRequired:true,modelIdentityVerified:false,offlineOperationVerified:false,
  financialRecommendationApproved:false,liveInferenceAttested:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [model,out,mode='plain']=process.argv.slice(2);
 if(!model||!out){console.error('Usage: node tooling/ai/real-model-benchmark.mjs <model-tag> <report.json>');process.exitCode=2;}
 else{
  const report=await benchmarkSpecialists({model,port:11434,timeoutMs:90000,maxTokens:512},AbortSignal.timeout(600000),mode);
  await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(report,null,2));
  // The laboratory fails if no reply arrives, not merely because a model
  // scores poorly. Individual failures remain visible in the report.
  if(!report.repliedCount)process.exitCode=1;
 }
}
