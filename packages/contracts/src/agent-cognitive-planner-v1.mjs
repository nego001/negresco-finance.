import {getAgentProfile,inspectAgentScope,listAgentCatalog} from './agent-catalog-v1.mjs';

// AI-03.1: deterministic task graph planner. No actual model, tool, payment,
// background worker or authority is invoked. All inputs are caller assertions.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const cents=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function dense(a,max,fn){
  check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid array');
  const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid item');out.push(fn(a[i]));}return out;
}
const inputs={
  amountCents:cents, targetDate:day, incomeEndDate:day, goalId:id, cardId:id,
  documentId:id, subscriptionId:id, productId:id, gameId:id
};
// Each definition has explicit input fields and optional deeper review.
// Dependencies are generated from stable logical step IDs, not model text.
const templates={
  CASH_FLOW:{fields:[],steps:[['cash','finance','budget.analyze',[],0],['audit','auditor','audit.read',['cash'],1]]},
  CAREER_TRANSITION:{fields:['incomeEndDate'],steps:[['cash','finance','budget.analyze',[],0],['goals','goals','goals.read',[],0],['audit','auditor','audit.read',['cash','goals'],1]]},
  PURCHASE_DECISION:{fields:['amountCents','targetDate'],steps:[['cash','finance','budget.analyze',[],0],['compare','shopping','shopping.compare',[],0],['offers','offers','offers.research',['compare'],1],['audit','auditor','audit.read',['cash'],1]]},
  GOAL_PLAN:{fields:['goalId','targetDate'],steps:[['cash','finance','budget.analyze',[],0],['goals','goals','goals.propose',['cash'],0],['audit','auditor','audit.read',['goals'],1]]},
  STUDY_PLAN:{fields:[],steps:[['lesson','negresco','conversation',[],0]]},
  CREDIT_REVIEW:{fields:['cardId'],steps:[['cards','cards','cards.read',[],0],['cash','finance','budget.analyze',[],0],['debt','debt','debt.analyze',['cards','cash'],1]]},
  SUBSCRIPTION_REVIEW:{fields:['subscriptionId'],steps:[['subscriptions','subscriptions','subscriptions.analyze',[],0],['cash','finance','budget.analyze',[],0]]},
  GAME_PURCHASE:{fields:['gameId','amountCents'],steps:[['gaming','gaming','gaming.research',[],0],['cash','finance','budget.analyze',[],0],['offers','offers','offers.research',['gaming'],1]]},
  INVESTMENT_EDUCATION:{fields:[],steps:[['education','investments','investments.explain',[],0]]},
  DOCUMENT_REVIEW:{fields:['documentId'],steps:[['documents','documents','documents.review',[],0],['security','guardian','security.assess',[],1]]},
  BILL_REVIEW:{fields:[],steps:[['bills','bills','commitments.read',[],0],['cash','finance','budget.analyze',[],0]]},
  OPEN_FINANCE_REVIEW:{fields:[],steps:[['accounts','open-finance','accounts.read',[],0],['audit','auditor','audit.read',['accounts'],1]]},
  PAYMENT_STATUS:{fields:[],steps:[['status','pix','payment.status.read',[],0]]},
  SECURITY_REVIEW:{fields:[],steps:[['security','guardian','security.assess',[],0]]},
  FINANCIAL_AUDIT:{fields:[],steps:[['audit','auditor','audit.read',[],0]]}
};
function objective(x){
  check(exact(x,['id','intent','parameters'])&&id(x.id)&&typeof x.intent==='string'&&own(templates,x.intent)&&plain(x.parameters),'invalid objective');
  const t=templates[x.intent],parameters={};
  for(const k of Reflect.ownKeys(x.parameters)){
    check(typeof k==='string'&&data(x.parameters,k)&&t.fields.includes(k),'unknown parameter');
    const v=x.parameters[k];
    check(exact(v,['value','confirmed'])&&inputs[k](v.value)&&typeof v.confirmed==='boolean','invalid parameter value');
    parameters[k]={value:v.value,confirmed:v.confirmed};
  }
  return {id:x.id,intent:x.intent,parameters};
}
function normalize(q){
  check(exact(q,['planId','userId','sessionId','asOf','depth','objectives','limits'])&&id(q.planId)&&id(q.userId)&&id(q.sessionId)&&day(q.asOf)&&['STANDARD','DEEP'].includes(q.depth),'invalid plan request');
  const objectives=dense(q.objectives,4,objective);
  check(objectives.length>0&&new Set(objectives.map(x=>x.id)).size===objectives.length,'invalid objectives');
  const l=q.limits;
  check(exact(l,['maxTasks','maxParallel','maxDepth','maxEstimatedUnits'])&&Number.isInteger(l.maxTasks)&&l.maxTasks>=1&&l.maxTasks<=32&&Number.isInteger(l.maxParallel)&&l.maxParallel>=1&&l.maxParallel<=8&&Number.isInteger(l.maxDepth)&&l.maxDepth>=1&&l.maxDepth<=8&&Number.isInteger(l.maxEstimatedUnits)&&l.maxEstimatedUnits>=1&&l.maxEstimatedUnits<=100,'invalid limits');
  return {...q,objectives,limits:{...l}};
}
export function describePlannerObjectives(){
  return Object.entries(templates).map(([intent,t])=>({intent,requiredFields:[...t.fields],agents:[...new Set(t.steps.map(s=>s[1]))]}));
}
export function buildCognitivePlan(request){
  const q=normalize(request),tasks=[],clarifications=[];
  for(const o of q.objectives){
    const t=templates[o.intent],missing=t.fields.filter(k=>o.parameters[k]?.confirmed!==true);
    for(const field of missing)clarifications.push({objectiveId:o.id,field,reason:own(o.parameters,field)?'CONFIRM_VALUE':'MISSING_VALUE'});
    const active=t.steps.filter(s=>s[4]===0||q.depth==='DEEP');
    for(const [step,agentId,scope,deps,review] of active){
      const profile=getAgentProfile(agentId),cap=inspectAgentScope(agentId,scope);
      check(profile?.visible===true&&cap.status!=='NOT_DECLARED'&&cap.status!=='UNKNOWN','template capability drift');
      const dependencies=deps.map(d=>o.id+':'+d);
      const taskId=o.id+':'+step;
      check(dependencies.every(d=>tasks.some(x=>x.id===d)),'template dependency drift');
      const depth=1+Math.max(0,...dependencies.map(d=>tasks.find(x=>x.id===d).depth));
      tasks.push({id:taskId,objectiveId:o.id,intent:o.intent,agentId,scope,capabilityStatus:cap.status,dependencies,depth,
        estimatedUnits:review?2:3,priority:review?'REVIEW':'PRIMARY',
        status:missing.length?'NEEDS_CONFIRMATION':cap.eligible?'PLANNED_LEGACY_SCOPE':'PLANNED_CAPABILITY_PENDING',authorized:false,executed:false});
    }
  }
  const estimatedUnits=tasks.reduce((n,t)=>n+t.estimatedUnits,0);
  const violations=[];
  if(tasks.length>q.limits.maxTasks)violations.push('TASK_LIMIT');
  if(tasks.some(t=>t.depth>q.limits.maxDepth))violations.push('DEPTH_LIMIT');
  if(estimatedUnits>q.limits.maxEstimatedUnits)violations.push('ESTIMATED_UNIT_LIMIT');
  // Logical topological batches, not running jobs. Exclude blocked tasks and
  // propagate unavailable prerequisites; never mark a dependency completed.
  const blocked=new Set();
  for(const t of tasks){
    if(t.status!=='PLANNED_LEGACY_SCOPE'||t.dependencies.some(d=>blocked.has(d))){
      if(t.status==='PLANNED_LEGACY_SCOPE')t.status='DEPENDENCY_PENDING';
      blocked.add(t.id);
    }
  }
  const waves=[];
  if(!violations.length){
    const pending=tasks.filter(t=>!blocked.has(t.id));
    const scheduled=new Set();
    while(scheduled.size<pending.length){
      const ready=pending.filter(t=>!scheduled.has(t.id)&&t.dependencies.every(d=>scheduled.has(d))).slice(0,q.limits.maxParallel);
      check(ready.length>0,'dependency cycle');
      waves.push({index:waves.length+1,taskIds:ready.map(t=>t.id),requiresCompletionOfPriorWave:waves.length>0});
      ready.forEach(t=>scheduled.add(t.id));
    }
  }
  return {schemaVersion:1,catalogVersion:listAgentCatalog().schemaVersion,planId:q.planId,userId:q.userId,sessionId:q.sessionId,asOf:q.asOf,
    coordinatorId:'cto',request:q,status:violations.length?'LIMIT_EXCEEDED':clarifications.length?'NEEDS_CONFIRMATION':blocked.size?'PARTIAL_PLAN':'PLAN_READY',
    tasks,waves,clarifications,violations,estimatedUnits,estimatedCost:null,estimatedDurationMs:null,
    authorizationGranted:false,executed:false,productionIntegrated:false};
}
