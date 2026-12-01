import {listAgentCatalog,inspectAgentScope} from './agent-catalog-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';
import {createIndependentCouncil} from './agent-council-v1.mjs';

// AI-05.3C: bounded, deterministic formation proposal from declared catalog
// scopes and caller-declared availability/cost. Not runtime capability proof,
// consent verification, actual expenditure or autonomous self-improvement.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const time=x=>int(x,0,4102444800000);
const day=x=>new Date(x).toISOString().slice(0,10);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const kinds=['RESOLVE_CASE','IMPROVE_METHOD','REDUCE_ERRORS','REVIEW_PROCESS','PROPOSE_RULE','DEVELOP_SKILL','EVALUATE_TOOL','INVESTIGATE_FAILURE','REVIEW_RESULT','SHARE_KNOWLEDGE','PRODUCT_EVOLUTION'];
const topics=['CASH_FLOW','CAREER','CREDIT','GOALS','SHOPPING','EDUCATION','SECURITY','AUDIT','INVESTMENTS','COORDINATION'];
const modes=['EXECUTIVE','EMERGENCY','INVESTMENT','PURCHASE','AUDIT','TECHNICAL','SECOND_OPINION','ACADEMIC','CUSTOM'];
const metrics=['TEST_PASS_BPS','ERROR_COUNT','FALSE_POSITIVE_COUNT','FALSE_NEGATIVE_COUNT','COVERAGE_BPS','EFFORT_UNITS','ACTION_COUNT'];
const scopes=['conversation','result.review','transactions.read','budget.analyze','goals.read','goals.propose','security.assess','gaming.research','shopping.compare','offers.research','accounts.read','cards.read','payment.status.read','subscriptions.read','subscriptions.analyze','investments.read','investments.explain','debt.analyze','documents.review','commitments.read','audit.read'];
const weights={HIGH:4,NORMAL:2,LOW:1};
function list(a,max,fn){check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid list');const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid slot');out.push(fn(a[i]));}return out;}
function unique(a,key){check(new Set(a.map(key)).size===a.length,'duplicate identifier');return a;}
function objective(o){
  check(exact(o,['id','propositionId','kind','topic','priority','requiredScopes','minReviewers','metric','baseline','target','direction','baselineRef','evaluationSetId','deliverableId'])&&[o.id,o.propositionId,o.baselineRef,o.evaluationSetId,o.deliverableId].every(id)&&kinds.includes(o.kind)&&topics.includes(o.topic)&&typeof o.priority==='string'&&own(weights,o.priority)&&int(o.minReviewers,1,16)&&metrics.includes(o.metric)&&['INCREASE','DECREASE'].includes(o.direction),'invalid objective');
  const max=o.metric.endsWith('_BPS')?10000:1000000;
  check(int(o.baseline,0,max)&&int(o.target,0,max)&&(o.direction==='INCREASE'?o.target>o.baseline:o.target<o.baseline),'invalid baseline or target');
  const requiredScopes=unique(list(o.requiredScopes,8,x=>{check(scopes.includes(x),'scope outside review allowlist');return x;}),x=>x).sort(cmp);
  check(requiredScopes.length,'empty requirements');return {...o,requiredScopes};
}
function normalize(q){
  check(exact(q,['councilId','sessionId','contextRevision','mode','missionId','primaryObjectiveId','objectives','availability','limits'])&&[q.councilId,q.sessionId,q.missionId,q.primaryObjectiveId].every(id)&&int(q.contextRevision,0,Number.MAX_SAFE_INTEGER)&&modes.includes(q.mode),'invalid formation request');
  const objectives=unique(list(q.objectives,8,objective),o=>o.id);
  check(objectives.length&&objectives.some(o=>o.id===q.primaryObjectiveId)&&new Set(objectives.map(o=>o.propositionId)).size===objectives.length,'invalid objective set');
  const visible=listAgentCatalog().visibleAgents.map(x=>x.id);
  const availability=unique(list(q.availability,16,a=>{
    check(exact(a,['agentId','status','unitsPerRound'])&&visible.includes(a.agentId)&&a.agentId!=='cto'&&['AVAILABLE','UNAVAILABLE','DECLINED'].includes(a.status)&&int(a.unitsPerRound,1,100),'invalid availability');return {...a};
  }),a=>a.agentId).sort((a,b)=>cmp(a.agentId,b.agentId));
  const l=q.limits;
  check(exact(l,['maxParticipants','maxRounds','maxEffortUnits','facilitatorUnitsPerRound','maxDurationMs'])&&int(l.maxParticipants,3,17)&&int(l.maxRounds,1,5)&&int(l.maxEffortUnits,1,10000)&&int(l.facilitatorUnitsPerRound,1,100)&&int(l.maxDurationMs,1000,3600000),'invalid formation limits');
  return {...q,objectives,availability,limits:{...l}};
}
function session(owner,context,q,at){
  check(id(owner)&&time(at),'invalid owner or time');const v=readAgentContext(context,owner,day(at)),s=v.sessions.find(s=>s.id===q.sessionId);
  check(v.revision===q.contextRevision&&s?.mode==='TEAM'&&s.status==='ACTIVE'&&s.agentIds.includes('cto')&&day(at+q.limits.maxDurationMs)<=s.validThrough,'formation session unavailable');return s;
}
function eligibleScopes(agent,o){return o.requiredScopes.filter(scope=>inspectAgentScope(agent,scope).eligible);}
export function proposeAdaptiveCouncil(owner,context,request,at){
  const q=normalize(request),s=session(owner,context,q,at),l=q.limits;
  const candidates=q.availability.filter(a=>a.status==='AVAILABLE'&&s.agentIds.includes(a.agentId)&&q.objectives.some(o=>eligibleScopes(a.agentId,o).length));
  // Precompute scope coverage as bit masks; at most 2^16 subsets, no heuristic
  // claim of optimality beyond this finite declared candidate set.
  const masks=q.objectives.map(o=>candidates.map(a=>o.requiredScopes.reduce((m,k,i)=>m|(inspectAgentScope(a.agentId,k).eligible?1<<i:0),0)));
  let best=null,examined=0;
  for(let bits=0;bits<2**candidates.length;bits++){
    let count=0,units=l.facilitatorUnitsPerRound;
    const indexes=[];
    for(let i=0;i<candidates.length;i++)if(bits&(1<<i)){indexes.push(i);count++;units+=candidates[i].unitsPerRound;}
    if(count+1>l.maxParticipants||units*l.maxRounds>l.maxEffortUnits)continue;
    examined++;
    const rows=q.objectives.map((o,j)=>{
      let mask=0,reviewers=0;for(const i of indexes)if(masks[j][i]){mask|=masks[j][i];reviewers++;}
      const covered=o.requiredScopes.filter((_,i)=>mask&(1<<i)).length;
      return {covered,reviewers,complete:covered===o.requiredScopes.length&&reviewers>=o.minReviewers};
    });
    const complete=rows.every(r=>r.complete)&&count>=2;
    const score=rows.reduce((n,r,i)=>n+(r.complete?100:0)*weights[q.objectives[i].priority]+(r.covered+Math.min(r.reviewers,q.objectives[i].minReviewers))*weights[q.objectives[i].priority],0);
    const primary=rows[q.objectives.findIndex(o=>o.id===q.primaryObjectiveId)].complete;
    const candidate={indexes,count,units,complete,primary,score};
    if(!best||Number(complete)>Number(best.complete)||complete===best.complete&&(
      Number(primary)>Number(best.primary)||primary===best.primary&&(score>best.score||score===best.score&&(count<best.count||count===best.count&&units<best.units))))best=candidate;
  }
  const selected=(best?.indexes??[]).map(i=>candidates[i].agentId);
  const assignments=q.objectives.map(o=>{
    const agents=selected.filter(a=>eligibleScopes(a,o).length);
    const coverage=o.requiredScopes.map(scope=>{
      const coveredBy=agents.filter(a=>inspectAgentScope(a,scope).eligible);
      const declared=listAgentCatalog().visibleAgents.filter(a=>a.id!=='cto'&&inspectAgentScope(a.id,scope).eligible);
      const planned=listAgentCatalog().visibleAgents.some(a=>a.id!=='cto'&&inspectAgentScope(a.id,scope).status==='PLANNED_ONLY');
      const reason=coveredBy.length?null:declared.length?candidates.some(a=>inspectAgentScope(a.agentId,scope).eligible)?'BUDGET_OR_TEAM_LIMIT':'NO_AVAILABLE_DECLARED_SPECIALIST':planned?'PLANNED_CAPABILITY_ONLY':'UNDECLARED_CAPABILITY';
      return {scope,coveredBy,reason};
    });
    return {objectiveId:o.id,agentIds:agents,coverage,reviewerGap:Math.max(0,o.minReviewers-agents.length)};
  });
  const ready=best?.complete===true;
  const blockingReasons=[];
  if(!best)blockingReasons.push('FACILITATOR_BUDGET_EXCEEDED');
  if(selected.length<2)blockingReasons.push('GLOBAL_REVIEWER_QUORUM');
  if(assignments.some(a=>a.reviewerGap>0))blockingReasons.push('OBJECTIVE_REVIEWER_QUORUM');
  if(assignments.some(a=>a.coverage.some(c=>c.reason!==null)))blockingReasons.push('SCOPE_COVERAGE_GAP');
  const config=ready?{councilId:q.councilId,sessionId:q.sessionId,contextRevision:q.contextRevision,mode:q.mode,participants:['cto',...selected],agenda:q.objectives.map((o,i)=>({id:o.id,topic:o.topic,priority:o.priority,agentIds:assignments[i].agentIds,quorum:o.minReviewers})),quorum:2,maxRounds:l.maxRounds,maxDurationMs:l.maxDurationMs}:null;
  return {schemaVersion:1,status:ready?'FORMATION_PROPOSED':'BLOCKED',missionId:q.missionId,primaryObjectiveId:q.primaryObjectiveId,selected,assignments,blockingReasons,estimatedEffortUnits:best?best.units*l.maxRounds:null,examinedSubsets:examined,globalReviewerGap:Math.max(0,2-selected.length),councilConfig:config,
    objectives:q.objectives.map(o=>({...o,requiredScopes:[...o.requiredScopes],status:'PROPOSED',baselineVerified:false,targetAchieved:false,assignedAgentIds:[...assignments.find(a=>a.objectiveId===o.id).agentIds]})),
    fixtureOnly:true,identityVerified:false,availabilityVerified:false,scopeIsRuntimeCapability:false,authorizationGranted:false,executed:false,persisted:false};
}
export function createAdaptiveCouncil(owner,context,request,at){
  // Recompute formation from current inputs; never accept a forged proposal.
  const p=proposeAdaptiveCouncil(owner,context,request,at);
  check(p.status==='FORMATION_PROPOSED','formation blocked');
  const council=createIndependentCouncil(owner,context,p.councilConfig,at,p.objectives.map(o=>({agendaId:o.id,propositionId:o.propositionId})));
  return {schemaVersion:1,council,objectives:p.objectives,missionId:p.missionId,primaryObjectiveId:p.primaryObjectiveId,estimatedEffortUnits:p.estimatedEffortUnits,fixtureOnly:true,authorizationGranted:false,executed:false};
}
