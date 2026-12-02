import {createHash,randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {interpretAgentRequest} from '../../contracts/src/agent-language-router-v1.mjs';
import {describePlannerObjectives} from '../../contracts/src/agent-cognitive-planner-v1.mjs';
import {buildLocalSpecialistPrompt} from './local-model-v1.mjs';
import {runLocalModelCouncil} from './local-model-council-v1.mjs';
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const txt=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const templates=new Map(describePlannerObjectives().map(x=>[x.intent,x]));
// Advisory-only selection. These are synthetic case input labels, not account
// scopes or attestations that the supplied descriptions are true.
const needed={
 CASH_FLOW:['income','expenses'],CAREER_TRANSITION:['income','contract'],PURCHASE_DECISION:['price','budget'],
 GOAL_PLAN:['target','reserve'],STUDY_PLAN:['topic'],CREDIT_REVIEW:['balance','charges'],
 SUBSCRIPTION_REVIEW:['subscription','cost'],GAME_PURCHASE:['price','budget'],
 INVESTMENT_EDUCATION:['topic'],DOCUMENT_REVIEW:['document'],BILL_REVIEW:['bills'],
 OPEN_FINANCE_REVIEW:['statement'],PAYMENT_STATUS:['status'],SECURITY_REVIEW:['incident'],FINANCIAL_AUDIT:['records']
};
const meta={fixtureOnly:true,coordinatorId:'negresco',coordinatorModelExecuted:false,ownerAuthenticationVerified:false,
 approvalIdentityVerified:false,financialRecommendationApproved:false,externalExecutionAuthorized:false,persisted:false};
export function prepareSupervisedModelCouncil(request,config){
 check(exact(request,['question','proposition','facts','fixtureOnly','allowLocalInference','maxCouncilMs','approvalWindowMs'])&&request.fixtureOnly===true&&request.allowLocalInference===true&&txt(request.question,600)&&txt(request.proposition,400)&&int(request.maxCouncilMs,100,600000)&&int(request.approvalWindowMs,100,300000),'invalid supervised request');
 check(exact(config,['model','port','timeoutMs','maxTokens'])&&typeof config.model==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(config.model)&&!/(cloud|remote)/i.test(config.model)&&int(config.port,1024,65535)&&int(config.timeoutMs,100,120000)&&int(config.maxTokens,16,1024),'invalid model configuration');
 const prompt=buildLocalSpecialistPrompt('negresco',request.proposition,request.facts);
 const facts=JSON.parse(prompt[1].content).facts,cfg={...config};
 const interpreted=interpretAgentRequest(request.question);
 const denied=(status,reason,missing=[])=>({plan:{...meta,status,reason,missing},execute:null});
 if(interpreted.status!=='RESOLVED'||interpreted.objectives.length!==1)return denied('CLARIFICATION_REQUIRED',interpreted.reason??'ONE_OBJECTIVE_REQUIRED');
 const o=interpreted.objectives[0],template=templates.get(o.intent);
 check(template&&Object.hasOwn(needed,o.intent),'intent not supported');
 // Router-extracted monetary/date parameters have not been confirmed. Do
 // not silently replace them with fixture facts or infer authorization.
 if(Object.values(o.parameters).some(x=>x.confirmed!==true))return denied('CLARIFICATION_REQUIRED','CONFIRM_EXTRACTED_PARAMETERS',Object.keys(o.parameters));
 const missing=needed[o.intent].filter(id=>!facts.some(f=>f.factId===id));
 if(missing.length)return denied('CLARIFICATION_REQUIRED','MISSING_FIXTURE_INPUTS',missing);
 const participants=[...new Set([...template.agents,'auditor','guardian','finance'])].slice(0,5);
 check(participants.length>=3&&participants.length<=5,'invalid advisory team');
 const planBody={schemaVersion:1,planId:randomUUID(),intent:o.intent,question:request.question,proposition:request.proposition,
  participants,facts,model:cfg.model,port:cfg.port,timeoutMs:cfg.timeoutMs,maxTokens:cfg.maxTokens,maxCouncilMs:request.maxCouncilMs,
  approvalWindowMs:request.approvalWindowMs,maximumModelCalls:participants.length*2,toolScopes:[],...meta};
 const planDigest=digest(planBody),created=performance.now();
 let consumed=false;
 const plan={...planBody,planDigest,status:'AWAITING_APPROVAL'};
 async function execute(approval,signal){
  check(exact(approval,['planDigest','approved'])&&approval.planDigest===planDigest&&typeof approval.approved==='boolean','approval does not match plan');
  check(signal===undefined||signal instanceof AbortSignal,'invalid cancellation signal');
  const result=(status,council=null)=>({schemaVersion:1,planId:planBody.planId,planDigest,status,council,...meta,
   summary:council?{positionCounts:council.positionCounts,unresolvedDisagreement:council.contested,missingInformation:council.uncertain,
    incomplete:council.incomplete,reviewRequired:true,method:'DETERMINISTIC_COUNCIL_SUMMARY'}:null});
  if(consumed)return result('APPROVAL_ALREADY_CONSUMED');
  if(performance.now()-created>=planBody.approvalWindowMs){consumed=true;return result('APPROVAL_EXPIRED');}
  consumed=true;
  if(!approval.approved)return result('DECLINED');
  if(signal?.aborted)return result('CANCELLED');
  const council=await runLocalModelCouncil({participants:[...participants],proposition:planBody.proposition,facts:structuredClone(facts),fixtureOnly:true,allowLocalInference:true,maxCouncilMs:planBody.maxCouncilMs},cfg,signal);
  return result(council.status,council);
 }
 return {plan:structuredClone(plan),execute};
}
