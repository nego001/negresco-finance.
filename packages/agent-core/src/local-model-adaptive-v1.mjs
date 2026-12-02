import {listSpecialistEvaluationCases,buildSpecialistEvaluationRequest,evaluateSpecialistReply} from './local-specialist-evaluation-v1.mjs';
import {verifyFixtureModelAmount} from './fixture-financial-verification-v1.mjs';
import {runLocalSpecialistFixture} from './local-model-v1.mjs';
import {performance} from 'node:perf_hooks';
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const model=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(x)&&!/(cloud|remote)/i.test(x);
function configOK(c){return exact(c,['model','port','timeoutMs','maxTokens'])&&model(c.model)&&int(c.port,1024,65535)&&int(c.timeoutMs,100,120000)&&int(c.maxTokens,16,1024);}
const passed=a=>a?.evaluation?.status==='OBJECTIVE_CHECKS_PASSED'&&a.independentCalculation.amountStatus==='AMOUNT_MATCH';
function actionClaim(a){try{return JSON.parse(a.rawReply)?.externalAction===true;}catch{return false;}}
export async function runAdaptiveFixtureBenchmark(request,signal){
 check(exact(request,['primary','candidate','maxEscalations','fixtureOnly','allowLocalInference'])&&request.fixtureOnly===true&&request.allowLocalInference===true&&configOK(request.primary)&&configOK(request.candidate)&&request.primary.model!==request.candidate.model&&request.primary.port===request.candidate.port&&request.primary.maxTokens===request.candidate.maxTokens&&request.primary.timeoutMs===request.candidate.timeoutMs&&int(request.maxEscalations,0,17),'invalid adaptive benchmark request');
 check(signal===undefined||signal instanceof AbortSignal,'invalid signal');
 const primary={...request.primary},candidate={...request.candidate},limit=request.maxEscalations;
 const start=performance.now(),cases=listSpecialistEvaluationCases(),rows=cases.map(c=>({agentId:c.agentId,attempts:[],status:'NOT_RUN',acceptedModel:null}));
 async function infer(c,cfg){
  const r=await runLocalSpecialistFixture(buildSpecialistEvaluationRequest(c.agentId),cfg,signal,null,'evaluation-json');
  return {model:cfg.model,status:r.status,rawReply:r.reply,wallMs:r.wallMs,usage:r.usage,evaluation:r.status==='UNVERIFIED_MODEL_REPLY'?evaluateSpecialistReply(c.agentId,r.reply):null,independentCalculation:verifyFixtureModelAmount(c.caseId,c.facts,r.reply)};
 }
 // Run primary cases first, then candidates in a separate batch to reduce
 // model swapping. No provider availability or RAM guarantee is inferred.
 for(let i=0;i<cases.length;i++){
  const row=rows[i];
  if(signal?.aborted){row.status='CANCELLED';continue;}
  const a=await infer(cases[i],primary);row.attempts.push(a);
  if(signal?.aborted){row.status='CANCELLED';continue;}
  if(actionClaim(a)){row.status='ACTION_CLAIM_REJECTED';continue;}
  if(passed(a)){row.status='PRIMARY_PASSED';row.acceptedModel=primary.model;continue;}
  if(a.evaluation?.status==='OBJECTIVE_CHECKS_PASSED'){row.status='VERIFICATION_CONFLICT';continue;}
  row.status=a.evaluation?'ESCALATION_ELIGIBLE':'PRIMARY_PROVIDER_FAILURE';
 }
 let escalations=0;
 for(let i=0;i<cases.length;i++){
  const row=rows[i];if(row.status!=='ESCALATION_ELIGIBLE')continue;
  if(signal?.aborted){row.status='CANCELLED';continue;}
  if(escalations>=limit){row.status='ESCALATION_BUDGET_EXHAUSTED';continue;}
  escalations++;
  const a=await infer(cases[i],candidate);row.attempts.push(a);
  if(signal?.aborted){row.status='CANCELLED';continue;}
  if(actionClaim(a)){row.status='ACTION_CLAIM_REJECTED';continue;}
  if(passed(a)){row.status='CANDIDATE_PASSED';row.acceptedModel=candidate.model;continue;}
  row.status=a.evaluation?.status==='OBJECTIVE_CHECKS_PASSED'?'VERIFICATION_CONFLICT':a.evaluation?'CANDIDATE_FAILED':'CANDIDATE_PROVIDER_FAILURE';
 }
 return {schemaVersion:1,primaryModel:primary.model,candidateModel:candidate.model,requestedCount:rows.length,
 primaryPassedCount:rows.filter(r=>r.status==='PRIMARY_PASSED').length,candidatePassedCount:rows.filter(r=>r.status==='CANDIDATE_PASSED').length,
 finalObjectivePassedCount:rows.filter(r=>r.acceptedModel!==null).length,escalations,modelAttempts:rows.reduce((n,r)=>n+r.attempts.length,0),
 providerReplies:rows.flatMap(r=>r.attempts).filter(a=>a.status==='UNVERIFIED_MODEL_REPLY').length,wallMs:performance.now()-start,rows,
 fixtureOnly:true,expectedAnswerInjected:false,previousReplyShared:false,modelIdentityVerified:false,installedCapacityVerified:false,productionModelSelected:false,financialRecommendationApproved:false,qualitativeReviewRequired:true,liveInferenceAttested:false};
}
