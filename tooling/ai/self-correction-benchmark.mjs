import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {listSpecialistEvaluationCases} from '../../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
import {reviewSpecialistFixture} from '../../packages/agent-core/src/local-model-revision-v1.mjs';
export async function benchmarkSelfCorrection(config,signal){
 const start=performance.now(),rows=[];
 for(const c of listSpecialistEvaluationCases()){
  if(signal?.aborted){rows.push({agentId:c.agentId,status:'CANCELLED',attempts:[],acceptedAttempt:null});continue;}
  rows.push(await reviewSpecialistFixture(c.agentId,config,signal));
 }
 return {schemaVersion:1,model:config.model,requestedCount:rows.length,firstAttemptPassedCount:rows.filter(r=>r.acceptedAttempt===1).length,
 revisionAttemptedCount:rows.filter(r=>r.attempts.length===2).length,revisionPassedCount:rows.filter(r=>r.acceptedAttempt===2).length,
 finalObjectivePassedCount:rows.filter(r=>r.acceptedAttempt!==null).length,
 providerReplies:rows.flatMap(r=>r.attempts).filter(a=>a.status==='UNVERIFIED_MODEL_REPLY').length,
 modelAttempts:rows.reduce((n,r)=>n+r.attempts.length,0),wallMs:performance.now()-start,rows,
 fixtureOnly:true,expectedAnswerInjected:false,semanticTruthVerified:false,financialRecommendationApproved:false,qualitativeReviewRequired:true,liveInferenceAttested:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [model,out]=process.argv.slice(2);
 if(!model||!out){console.error('Usage: node tooling/ai/self-correction-benchmark.mjs <model-tag> <report.json>');process.exitCode=2;}
 else{
  const r=await benchmarkSelfCorrection({model,port:11434,timeoutMs:90000,maxTokens:512},AbortSignal.timeout(1080000));
  await writeFile(out,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(r,null,2));if(!r.providerReplies)process.exitCode=1;
 }
}
