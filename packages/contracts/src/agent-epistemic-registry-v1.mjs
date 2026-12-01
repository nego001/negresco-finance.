import {verifyFinancialEvidenceFixture,describeFinancialTools} from './agent-financial-tool-gateway-v1.mjs';
import {readOrchestration} from './agent-orchestrator-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';
import {buildCognitivePlan} from './agent-cognitive-planner-v1.mjs';

// AI-05.4D: atomic, typed claims about one declared synthetic task projection.
// Reproduction is not truth, independent validation, or source authenticity.
// Host must protect the journal, enforce real authorization and current inputs.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(x=>data(o,x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const taskId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const key=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.]{0,95}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const time=x=>rev(x)&&x<=4102444800000;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const units=['BRL_CENTS','COUNT','DATE','IDENTIFIER','BOOLEAN'];
const kinds=['ASSERTION','HYPOTHESIS','ASSUMPTION','UNKNOWN'];
function list(a,max,fn){check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid list');const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid list slot');out.push(fn(a[i]));}return out;}
function refs(a,max){const v=list(a,max,x=>{check(id(x),'invalid reference');return x;});check(new Set(v).size===v.length,'duplicate reference');return v;}
function same(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&Reflect.ownKeys(a).length===a.length+1&&b.every((v,i)=>data(a,String(i))&&same(a[i],v));return exact(a,Object.keys(b))&&Object.keys(b).every(k=>same(a[k],b[k]));}
function versions(v){check(exact(v,['context','longTerm','financial'])&&rev(v.context)&&rev(v.longTerm)&&rev(v.financial),'invalid source revisions');return {...v};}
function source(owner,b,at){
  check(exact(b,['owner','orchestration','contextState','currentVersions','observedAt','bindings','evidence'])&&id(owner)&&b.owner===owner&&time(at)&&b.observedAt===at,'invalid source bundle');
  const v=versions(b.currentVersions),o=readOrchestration(b.orchestration,owner,at);
  check(same(v,o.versions)&&!['EXPIRED','CANCELLED'].includes(o.status),'source unavailable');
  let q=b.orchestration.initialRequest;for(const e of b.orchestration.events)if(e.action==='REPLAN')q=e.request;
  const plan=buildCognitivePlan(q),ctx=readAgentContext(b.contextState,owner,plan.asOf),s=ctx.sessions.find(s=>s.id===o.sessionId);
  check(ctx.revision===v.context&&s?.mode==='TEAM'&&s.status==='ACTIVE'&&s.agentIds.includes('cto'),'registry session unavailable');
  for(const k of ['bindings','evidence'])list(b[k],32,x=>x);
  return {binding:{planId:o.planId,sessionId:o.sessionId,generation:o.generation,asOf:plan.asOf,versions:v},members:[...s.agentIds].sort(),tasks:plan.tasks};
}
function claim(c,x,actor,at){
  check(exact(c,['id','kind','taskId','toolId','factKey','unit','value','asOf','endInclusive','selector','validThrough','premiseIds','recipients'])&&id(c.id)&&kinds.includes(c.kind)&&taskId(c.taskId)&&id(c.toolId)&&key(c.factKey)&&units.includes(c.unit)&&day(c.asOf)&&c.asOf===x.binding.asOf&&(c.endInclusive===null||day(c.endInclusive)&&c.endInclusive>=c.asOf)&&(c.selector===null||id(c.selector))&&time(c.validThrough)&&c.validThrough>at&&c.validThrough<=x.endsAt,'invalid atomic claim');
  check(c.kind==='UNKNOWN'?c.value===null:c.unit==='BRL_CENTS'?Number.isSafeInteger(c.value):c.unit==='COUNT'?rev(c.value):c.unit==='DATE'?day(c.value):c.unit==='IDENTIFIER'?id(c.value):typeof c.value==='boolean','invalid typed claim value');
  const t=x.tasks.find(t=>t.id===c.taskId);
  check(t?.agentId===actor&&t.status==='PLANNED_LEGACY_SCOPE'&&describeFinancialTools().some(d=>d.toolId===c.toolId&&d.agentId===actor&&d.scope===t.scope&&d.intents.includes(t.intent)),'claim outside assigned tool');
  const premiseIds=refs(c.premiseIds,8),recipients=refs(c.recipients,16);
  check(recipients.every(a=>a!==actor&&x.members.includes(a)),'invalid claim audience');
  return {...c,premiseIds,recipients};
}
const visible=(r,a)=>r.author===a||r.claim.recipients.includes(a);
function event(e){
  const fields={DECLARE:['claim'],LINK:['claimId','evidenceId'],RETRACT:['claimId','reason']};
  check(plain(e)&&data(e,'action')&&typeof e.action==='string'&&own(fields,e.action)&&exact(e,['action','eventId','actor','at',...fields[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at),'invalid claim event');
  if(e.action!=='DECLARE')check(id(e.claimId),'invalid claim reference');
  return e;
}
function apply(s,e){
  event(e);check(e.at>=s.lastAt&&e.at<s.x.endsAt&&!s.ids.has(e.eventId)&&s.x.members.includes(e.actor),'invalid event time or actor');
  if(e.action==='DECLARE'){
    const c=claim(e.claim,s.x,e.actor,e.at);
    check(!s.rows.has(c.id)&&s.rows.size<64,'claim limit or reused ID');
    for(const p of c.premiseIds){const r=s.rows.get(p);check(r&&!r.retracted&&r.claim.validThrough>e.at&&[e.actor,...c.recipients].every(a=>visible(r,a)),'premise unavailable to claim audience');}
    s.rows.set(c.id,{claim:c,author:e.actor,evidenceId:null,retracted:false});
  }else{
    const r=s.rows.get(e.claimId);check(r&&r.author===e.actor&&!r.retracted&&e.at<r.claim.validThrough,'claim unavailable');
    if(e.action==='LINK'){check(r.claim.kind!=='UNKNOWN'&&r.evidenceId===null&&id(e.evidenceId),'invalid evidence link');r.evidenceId=e.evidenceId;}
    else{check(['ERROR','STALE_SOURCE','REVISED_POSITION','INSUFFICIENT_SUPPORT'].includes(e.reason),'invalid retraction');r.retracted=true;}
  }
  s.ids.add(e.eventId);s.lastAt=e.at;
}
function evaluate(r,b,at,memo){
  const c=r.claim,base={status:'DECLARED_'+c.kind,source:null,support:[],contradiction:[]};
  if(r.retracted)return {...base,status:'RETRACTED'};
  if(at>=c.validThrough)return {...base,status:'EXPIRED'};
  if(!r.evidenceId)return {...base,status:c.kind==='UNKNOWN'?'UNKNOWN':base.status};
  const k=c.taskId+':'+r.evidenceId;
  if(!memo.has(k))memo.set(k,verifyFinancialEvidenceFixture(b,{taskId:c.taskId,evidenceId:r.evidenceId}));
  const v=memo.get(k),p=v.evidence,f=p?.result?.facts.find(f=>f.key===c.factKey);
  if(v.status!=='RECALCULATION_MATCH'||p.binding.agentId!==r.author||p.result.toolId!==c.toolId||p.binding.asOf!==c.asOf||p.result.source.endInclusive!==c.endInclusive||p.result.source.selector!==c.selector||!f||f.unit!==c.unit)return {...base,status:'SOURCE_UNAVAILABLE'};
  const source={evidenceId:r.evidenceId,taskId:c.taskId,engine:p.result.source.engine,engineVersion:p.result.source.engineVersion,sourceField:f.sourceField,unit:f.unit,asOf:c.asOf,endInclusive:c.endInclusive,selector:c.selector,financialRevision:p.binding.versions.financial};
  // Null represents unavailable numeric/date/identifier/etc. output, never zero.
  if(f.value===null)return {...base,status:'SOURCE_VALUE_UNKNOWN',source};
  if(f.value===c.value)return {...base,status:'REPRODUCED_SUPPORT',source,support:[r.evidenceId]};
  return {...base,status:'REPRODUCED_CONTRADICTION',source,contradiction:[r.evidenceId]};
}
function inspect(state,owner,b,at){
  check(exact(state,['schemaVersion','owner','registryId','binding','members','createdAt','endsAt','revision','events'])&&state.schemaVersion===1&&state.owner===owner&&id(state.registryId)&&time(state.createdAt)&&time(state.endsAt)&&state.endsAt>state.createdAt&&state.endsAt-state.createdAt<=1800000&&at>=state.createdAt,'invalid registry');
  const x=source(owner,b,at);
  check(same(x.binding,state.binding)&&same(x.members,state.members),'registry source changed');
  const s={x:{...x,endsAt:state.endsAt},rows:new Map(),ids:new Set(),lastAt:state.createdAt};
  const events=list(state.events,256,event);check(state.revision===events.length,'invalid registry revision');for(const e of events)apply(s,e);
  check(at>=s.lastAt,'observation before journal');return s;
}
export function createEpistemicRegistry(owner,b,c,at){
  check(exact(c,['registryId','maxDurationMs'])&&id(c.registryId)&&rev(c.maxDurationMs)&&c.maxDurationMs>=1000&&c.maxDurationMs<=1800000&&time(at+c.maxDurationMs),'invalid registry config');
  const x=source(owner,b,at);
  return {schemaVersion:1,owner,registryId:c.registryId,binding:x.binding,members:x.members,createdAt:at,endsAt:at+c.maxDurationMs,revision:0,events:[]};
}
export function changeEpistemicRegistry(state,owner,b,command){
  check(exact(command,['expectedRevision','event']),'invalid registry command');
  const e=event(command.event),s=inspect(state,owner,b,e.at);
  check(command.expectedRevision===state.revision&&state.events.length<256,'stale revision or event limit');
  apply(s,e);
  if(e.action==='LINK'){
    const r=s.rows.get(e.claimId),v=evaluate(r,b,e.at,new Map());
    check(['REPRODUCED_SUPPORT','REPRODUCED_CONTRADICTION','SOURCE_VALUE_UNKNOWN'].includes(v.status),'evidence reference not reproduced or mismatched');
  }
  const normalized=e.action==='DECLARE'?{...e,claim:s.rows.get(e.claim.id).claim}:{...e};
  return {...state,binding:s.x.binding,members:[...s.x.members],revision:state.revision+1,events:[...state.events.map(e=>e.action==='DECLARE'?{...e,claim:{...e.claim,premiseIds:[...e.claim.premiseIds],recipients:[...e.claim.recipients]}}:{...e}),normalized]};
}
export function readEpistemicRegistry(state,owner,b,actor,at){
  const s=inspect(state,owner,b,at);check(s.x.members.includes(actor),'reader outside session');
  const memo=new Map(),evaluated=new Map();
  for(const r of s.rows.values()){
    const v=evaluate(r,b,at,memo);
    const unsupportedPremiseIds=r.claim.premiseIds.filter(p=>{const q=evaluated.get(p);return q.status!=='REPRODUCED_SUPPORT'||q.unsupportedPremiseIds.length>0;});
    evaluated.set(r.claim.id,{...v,unsupportedPremiseIds});
  }
  const rows=[...s.rows.values()].filter(r=>visible(r,actor)).map(r=>{
    const {recipients,...c}=r.claim;
    return {...c,premiseIds:[...c.premiseIds],author:r.author,...evaluated.get(c.id),usableAsReproducedClaim:evaluated.get(c.id).status==='REPRODUCED_SUPPORT'&&evaluated.get(c.id).unsupportedPremiseIds.length===0&&at<state.endsAt};
  });
  // Only compare declarations with the exact same task/metric/conditions.
  // Cross-task scenarios are handled by the quantitative reconciliation gate.
  const disagreements=[];
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const a=rows[i],b=rows[j];
    if(['RETRACTED','EXPIRED'].includes(a.status)||['RETRACTED','EXPIRED'].includes(b.status)||a.value===null||b.value===null)continue;
    if(['taskId','toolId','factKey','unit','asOf','endInclusive','selector'].every(k=>a[k]===b[k])&&a.value!==b.value&&same(a.premiseIds,b.premiseIds))disagreements.push({leftId:a.id,rightId:b.id,type:'DECLARED_VALUE_DISAGREEMENT'});
  }
  return {schemaVersion:1,registryId:state.registryId,actor,revision:state.revision,status:at>=state.endsAt?'EXPIRED':'OPEN',claims:rows,disagreements,
    fixtureOnly:true,identityVerified:false,authorizationGranted:false,independentAlgorithm:false,causalityEstablished:false,bankVerified:false,executed:false,persisted:false};
}


// AI-05.4E: read-only transition audit for one adjacent orchestration generation.
// No historical proof is promoted to a current proof; both are replayed.
// The caller must supply protected historical/current bundles; this is not a
// production authorization, trusted timestamp, or immutable snapshot store.
function activeRequest(b){
  let q=b.orchestration.initialRequest;
  for(const e of b.orchestration.events)if(e.action==='REPLAN')q=e.request;
  return q;
}
function continuedRun(a,b,at){
  const x=a.orchestration,y=b.orchestration;
  return ['schemaVersion','owner','initialRequest','initialVersions','policy','createdAt'].every(k=>same(x[k],y[k]))&&
    y.events.length>x.events.length&&x.events.every((e,i)=>same(y.events[i],e))&&
    y.events.slice(x.events.length).every(e=>e.at>=a.observedAt&&e.at<=at);
}
export function readEpistemicTransition(state,owner,previous,current,actor,at){
  const old=inspect(state,owner,previous,previous.observedAt),next=source(owner,current,at);
  const a=old.x.binding,b=next.binding;
  check(next.members.includes(actor)&&same(old.x.members,next.members),'transition audience changed');
  check(at>previous.observedAt&&at<state.endsAt&&a.planId===b.planId&&a.sessionId===b.sessionId&&
    b.generation===a.generation+1&&continuedRun(previous,current,at),'invalid generation transition');
  check(a.asOf===b.asOf&&a.versions.context===b.versions.context&&a.versions.longTerm===b.versions.longTerm&&
    b.versions.financial>=a.versions.financial&&same(previous.contextState,current.contextState),'nonfinancial source changed');
  const oldRequest=activeRequest(previous),newRequest=activeRequest(current);
  const oldView=readOrchestration(previous.orchestration,owner,previous.observedAt);
  const newView=readOrchestration(current.orchestration,owner,at);
  const oldMemo=new Map(),newMemo=new Map(),taskMemo=new Map(),evaluated=new Map();
  // Whole tool input and recursive execution dependencies, not just the
  // selected numeric fact: equal output can conceal changed assumptions.
  function projection(taskId){
    if(taskMemo.has(taskId))return taskMemo.get(taskId);
    const p=old.x.tasks.find(t=>t.id===taskId),q=next.tasks.find(t=>t.id===taskId);
    const l=oldView.tasks.find(t=>t.id===taskId),r=newView.tasks.find(t=>t.id===taskId);
    let reason='CURRENT_EVIDENCE_UNAVAILABLE';
    if(!p||!q||!same(p,q)||!same(oldRequest.objectives.find(o=>o.id===p.objectiveId),newRequest.objectives.find(o=>o.id===q.objectiveId)))reason='TASK_CHANGED';
    else if(l?.evidenceId&&r?.evidenceId){
      const v=verifyFinancialEvidenceFixture(previous,{taskId,evidenceId:l.evidenceId});
      const w=verifyFinancialEvidenceFixture(current,{taskId,evidenceId:r.evidenceId});
      if(v.status!=='RECALCULATION_MATCH')reason='PREVIOUS_EVIDENCE_UNAVAILABLE';
      else if(w.status==='RECALCULATION_MATCH'){
        const left=previous.bindings.find(t=>t.taskId===taskId),right=current.bindings.find(t=>t.taskId===taskId);
        if(v.evidence.result.toolId!==w.evidence.result.toolId||!same(left.snapshot.input,right.snapshot.input))reason='SOURCE_CHANGED';
        else if(!q.dependencies.every(d=>projection(d)==='UNCHANGED'))reason='TASK_DEPENDENCY_CHANGED';
        else reason='UNCHANGED';
      }
    }
    taskMemo.set(taskId,reason);return reason;
  }
  const rows=[];
  for(const r of old.rows.values()){
    const c=r.claim,prior=evaluate(r,previous,previous.observedAt,oldMemo);
    let status='REOPEN_REQUIRED',reason=prior.status,currentEvidenceId=null;
    const blockedPremiseIds=c.premiseIds.filter(p=>evaluated.get(p)?.status!=='PRESERVED');
    if(r.retracted){status='RETRACTED';reason='RETRACTED';}
    else if(at>=c.validThrough){status='EXPIRED';reason='EXPIRED';}
    else if(prior.status==='REPRODUCED_SUPPORT'){
      reason=projection(c.taskId);
      if(reason==='UNCHANGED'){
        const candidate=newView.tasks.find(t=>t.id===c.taskId)?.evidenceId;
        const verified=evaluate({...r,evidenceId:candidate},current,at,newMemo);
        if(verified.status!=='REPRODUCED_SUPPORT')reason='CURRENT_CLAIM_NOT_SUPPORTED';
        else if(blockedPremiseIds.length)reason='CLAIM_DEPENDENCY_CHANGED';
        else{status='PRESERVED';reason='CURRENT_PROOF_REPRODUCED';currentEvidenceId=candidate;}
      }
    }
    const row={claimId:c.id,status,reason,blockedPremiseIds,currentEvidenceId,usableAsReproducedClaim:status==='PRESERVED'};
    evaluated.set(c.id,row);
    if(visible(r,actor))rows.push(row);
  }
  return {schemaVersion:1,registryId:state.registryId,actor,fromGeneration:a.generation,toGeneration:b.generation,
    financialRevision:b.versions.financial,claims:rows,preservedCount:rows.filter(r=>r.status==='PRESERVED').length,
    reopenCount:rows.filter(r=>r.status==='REOPEN_REQUIRED').length,
    fixtureOnly:true,authorizationGranted:false,independentAlgorithm:false,bankVerified:false,persisted:false,executed:false};
}

// AI-05.4F: advisory reconstruction plan, derived from replayed knowledge.
// A wave is a dependency order, not an executable task or authorization.
// Terminal premises require a new declaration and explicit human/agent review.
export function planEpistemicReconstruction(state,owner,previous,current,actor,at){
  const transition=readEpistemicTransition(state,owner,previous,current,actor,at);
  const old=inspect(state,owner,previous,previous.observedAt);
  const next=source(owner,current,at);
  const planned=new Map(),preserved=[],terminal=[],blocked=[],waves=[];
  for(const row of transition.claims){
    const r=old.rows.get(row.claimId),c=r.claim;
    const common={claimId:c.id,agentId:r.author,taskId:c.taskId,reason:row.reason};
    if(row.status==='PRESERVED'){
      preserved.push({...common,currentEvidenceId:row.currentEvidenceId});
      planned.set(c.id,{kind:'PRESERVED',wave:0});
      continue;
    }
    if(row.status==='EXPIRED'||row.status==='RETRACTED'){
      terminal.push({...common,status:row.status});
      planned.set(c.id,{kind:'TERMINAL',wave:null});
      continue;
    }
    // Registry replay guarantees earlier premises and audience closure.
    const parents=c.premiseIds.map(p=>{const q=planned.get(p);check(q,'missing visible premise');return {id:p,...q};});
    const unavailable=parents.filter(p=>p.kind==='TERMINAL'||p.kind==='BLOCKED').map(p=>p.id);
    const task=next.tasks.find(t=>t.id===c.taskId);
    const assigned=task?.agentId===r.author&&task.status==='PLANNED_LEGACY_SCOPE'&&
      describeFinancialTools().some(d=>d.toolId===c.toolId&&d.agentId===r.author&&d.scope===task.scope&&d.intents.includes(task.intent));
    if(unavailable.length||!assigned){
      blocked.push({...common,status:'REVIEW_REQUIRED',blockReason:unavailable.length?'PREMISE_REPLACEMENT_REQUIRED':'TASK_ASSIGNMENT_REVIEW_REQUIRED',blockedPremiseIds:unavailable});
      planned.set(c.id,{kind:'BLOCKED',wave:null});
      continue;
    }
    const wave=1+Math.max(0,...parents.map(p=>p.wave));
    const item={...common,status:'REINVESTIGATION_PROPOSED',wave,
      prerequisiteClaimIds:parents.filter(p=>p.kind==='PROPOSED').map(p=>p.id),
      preservedPremiseIds:parents.filter(p=>p.kind==='PRESERVED').map(p=>p.id),
      freshEvidenceRequired:true,usableAsReproducedClaim:false};
    (waves[wave-1]??=[]).push(item);
    planned.set(c.id,{kind:'PROPOSED',wave});
  }
  return {schemaVersion:1,registryId:transition.registryId,actor,fromGeneration:transition.fromGeneration,toGeneration:transition.toGeneration,
    financialRevision:transition.financialRevision,observedAt:at,sourceRegistryRevision:state.revision,
    preserved,terminal,blocked,waves:waves.map((items,i)=>({wave:i+1,items})),
    proposedCount:planned.size-preserved.length-terminal.length-blocked.length,
    fixtureOnly:true,authorizationGranted:false,scheduled:false,executed:false,persisted:false,bankVerified:false};
}

// AI-05.4F.2: replay-derived lifecycle against a separate current registry.
// Explicit lineage is advisory, not proof of causation or production approval.
// Old declarations remain immutable; new claims must have independently linked
// current-generation fixture evidence and an exact, reconstructed premise graph.
export function readEpistemicReconstructionLifecycle(state,owner,previous,current,fresh,lineage,actor,at){
  const plan=planEpistemicReconstruction(state,owner,previous,current,actor,at);
  const old=inspect(state,owner,previous,previous.observedAt);
  const now=inspect(fresh,owner,current,at);
  check(fresh.registryId!==state.registryId&&fresh.createdAt>previous.observedAt&&at<fresh.endsAt,'fresh registry required');
  const view=readEpistemicRegistry(fresh,owner,current,actor,at);
  const eligible=new Map([...plan.preserved,...plan.waves.flatMap(w=>w.items)].map(r=>[r.claimId,r]));
  const links=new Map(),used=new Set();
  for(const l of list(lineage,64,x=>x)){
    check(exact(l,['priorClaimId','newClaimId'])&&id(l.priorClaimId)&&id(l.newClaimId)&&eligible.has(l.priorClaimId)&&!links.has(l.priorClaimId)&&!used.has(l.newClaimId),'invalid reconstruction lineage');
    const a=old.rows.get(l.priorClaimId),b=now.rows.get(l.newClaimId);
    check(b&&visible(b,actor)&&b.author===a.author&&same(b.claim.recipients,a.claim.recipients)&&!old.rows.has(l.newClaimId),'invalid replacement identity or audience');
    check(['taskId','toolId','factKey','unit','asOf','endInclusive','selector'].every(k=>a.claim[k]===b.claim[k]),'replacement coordinates changed');
    links.set(l.priorClaimId,l.newClaimId);used.add(l.newClaimId);
  }
  const preserved=new Set(plan.preserved.map(r=>r.claimId));
  const review=new Map([...plan.terminal,...plan.blocked].map(r=>[r.claimId,r]));
  const results=new Map(),verifiedLinks=new Set();
  for(const [claimId,a] of old.rows){
    if(!visible(a,actor))continue;
    if(review.has(claimId)){
      const r=review.get(claimId);
      results.set(claimId,{claimId,status:r.status,reason:r.blockReason??r.reason,replacementId:null,usableAsReproducedClaim:false});
      continue;
    }
    const replacementId=links.get(claimId)??null,isPreserved=preserved.has(claimId);
    let status=isPreserved?'PRESERVED':'AWAITING_DECLARATION',reason=isPreserved?'CURRENT_PROOF_REPRODUCED':'NEW_DECLARATION_REQUIRED',comparison=null;
    const blockedPremiseIds=a.claim.premiseIds.filter(p=>!verifiedLinks.has(p));
    if(replacementId){
      const b=now.rows.get(replacementId),v=view.claims.find(c=>c.id===replacementId);
      const expected=a.claim.premiseIds.map(p=>links.get(p));
      // A preserved premise must also be explicitly represented in the fresh
      // journal before a replacement can depend on it.
      const graphMatch=expected.every(p=>p!==undefined)&&same(b.claim.premiseIds,expected);
      if(isPreserved&&(!same(a.claim.value,b.claim.value)||a.claim.kind!==b.claim.kind)){
        if(isPreserved)reason='PRESERVED_REPLACEMENT_MISMATCH';
      }else if(blockedPremiseIds.length||!graphMatch){
        if(!isPreserved)status='AWAITING_PREMISES';
        reason='RECONSTRUCTED_PREMISES_REQUIRED';
      }else if(!v.usableAsReproducedClaim){
        if(!isPreserved)status='AWAITING_EVIDENCE';
        reason=v.status;
      }else{
        verifiedLinks.add(claimId);
        if(!isPreserved){
          status='RECONSTRUCTED_SUPPORT';reason='CURRENT_REPLACEMENT_REPRODUCED';
          comparison=a.claim.value===null?'PREVIOUS_VALUE_UNKNOWN':a.claim.value===b.claim.value?'VALUE_UNCHANGED':'VALUE_CHANGED';
        }
      }
    }
    results.set(claimId,{claimId,status,reason,replacementId,comparison,blockedPremiseIds:isPreserved?[]:blockedPremiseIds,
      replacementVerified:verifiedLinks.has(claimId),usableAsReproducedClaim:isPreserved||status==='RECONSTRUCTED_SUPPORT'});
  }
  const claims=[...results.values()],pending=claims.filter(c=>['AWAITING_DECLARATION','AWAITING_PREMISES','AWAITING_EVIDENCE'].includes(c.status)).length;
  const reviewRequired=claims.filter(c=>c.status==='REVIEW_REQUIRED').length;
  return {schemaVersion:1,registryId:state.registryId,currentRegistryId:fresh.registryId,actor,fromGeneration:plan.fromGeneration,toGeneration:plan.toGeneration,
    financialRevision:plan.financialRevision,observedAt:at,claims,pendingCount:pending,reviewRequiredCount:reviewRequired,
    reconstructedCount:claims.filter(c=>c.status==='RECONSTRUCTED_SUPPORT').length,
    status:reviewRequired?'REVIEW_REQUIRED':pending?'RECONSTRUCTION_OPEN':'ADVISORY_REVIEW_COMPLETE',
    fixtureOnly:true,authorizationGranted:false,financialRecommendationApproved:false,causalityEstablished:false,independentAlgorithm:false,bankVerified:false,persisted:false,executed:false};
}

// AI-05.4F.3: collective advisory revalidation of reconstructed claims.
// Requires one explicit response from every authorized nonauthor recipient.
// No vote proves source authenticity, independent calculation, or identity.
// Host must supply a complete, protected, audience-scoped review journal.
export function readCollectiveKnowledgeRevalidation(state,owner,previous,current,fresh,lineage,reviews,actor,at){
  const lifecycle=readEpistemicReconstructionLifecycle(state,owner,previous,current,fresh,lineage,actor,at);
  const old=inspect(state,owner,previous,previous.observedAt),now=inspect(fresh,owner,current,at);
  const rows=new Map(lifecycle.claims.map(c=>[c.claimId,c])),votes=new Map(),ids=new Set();
  for(const v of list(reviews,1024,x=>x)){
    check(exact(v,['eventId','claimId','replacementId','reviewer','decision','reason','at','registryId','registryRevision','generation','evidenceId','reviewedValue'])&&id(v.eventId)&&!ids.has(v.eventId)&&id(v.claimId)&&id(v.replacementId)&&id(v.reviewer)&&time(v.at)&&v.at>=now.lastAt&&v.at<=at&&v.registryId===fresh.registryId&&v.registryRevision===fresh.revision&&v.generation===lifecycle.toGeneration,'invalid or stale review');
    const l=rows.get(v.claimId),a=old.rows.get(v.claimId),b=now.rows.get(v.replacementId);
    check(l&&a&&b&&l.status!=='PRESERVED'&&l.replacementId===v.replacementId&&visible(a,actor)&&visible(b,actor)&&b.claim.recipients.includes(v.reviewer)&&v.reviewer!==b.author&&b.evidenceId!==null&&v.evidenceId===b.evidenceId&&same(v.reviewedValue,b.claim.value),'review outside assigned audience or evidence');
    check(v.decision==='ACCEPT'?v.reason==='RECALCULATION_REVIEWED':
      v.decision==='CONTEST'?['SOURCE_AUTHENTICITY','ASSUMPTION_DISPUTE','INSUFFICIENT_SUPPORT','SCOPE_MISMATCH'].includes(v.reason):
      v.decision==='ABSTAIN'&&v.reason==='REVIEW_INCOMPLETE','invalid review decision');
    if(!votes.has(v.claimId))votes.set(v.claimId,new Map());
    const group=votes.get(v.claimId);check(!group.has(v.reviewer),'duplicate reviewer response');
    group.set(v.reviewer,{reviewer:v.reviewer,decision:v.decision,reason:v.reason});ids.add(v.eventId);
  }
  const evaluated=new Map();
  for(const l of lifecycle.claims){
    const a=old.rows.get(l.claimId),group=votes.get(l.claimId)??new Map();
    const required=[...a.claim.recipients].sort(),missing=required.filter(r=>!group.has(r));
    let status=l.status,reason=l.reason;
    const contested=[...group.values()].filter(v=>v.decision==='CONTEST');
    const blockedPremiseIds=a.claim.premiseIds.filter(p=>!['PRESERVED','COLLECTIVELY_REVALIDATED'].includes(evaluated.get(p)?.status));
    if(l.status==='RECONSTRUCTED_SUPPORT'){
      if(contested.length){status='CONTESTED';reason='UNRESOLVED_PEER_OBJECTION';}
      else if(blockedPremiseIds.length){status='PEER_PREMISE_PENDING';reason='COLLECTIVE_PREMISE_REVIEW_REQUIRED';}
      else if(!required.length){status='REVIEW_REQUIRED';reason='NO_ELIGIBLE_PEER';}
      else if(missing.length||[...group.values()].some(v=>v.decision==='ABSTAIN')){status='AWAITING_PEER_REVIEW';reason='UNANIMOUS_EXPLICIT_REVIEW_REQUIRED';}
      else{status='COLLECTIVELY_REVALIDATED';reason='ALL_ELIGIBLE_PEERS_ACCEPTED_REPRODUCED_SUPPORT';}
    }
    evaluated.set(l.claimId,{claimId:l.claimId,replacementId:l.replacementId,status,reason,
      requiredReviewers:l.replacementId?required:[],missingReviewers:l.replacementId?missing:[],
      responses:[...group.values()],blockedPremiseIds:status==='PRESERVED'?[]:blockedPremiseIds,
      eligibleForAdvisoryUse:status==='PRESERVED'||status==='COLLECTIVELY_REVALIDATED'});
  }
  const claims=[...evaluated.values()],revalidatedCount=claims.filter(c=>c.status==='COLLECTIVELY_REVALIDATED').length;
  const contestedCount=claims.filter(c=>c.status==='CONTESTED').length;
  const pendingCount=claims.filter(c=>['AWAITING_PEER_REVIEW','PEER_PREMISE_PENDING','AWAITING_DECLARATION','AWAITING_PREMISES','AWAITING_EVIDENCE'].includes(c.status)).length;
  const reviewRequiredCount=claims.filter(c=>c.status==='REVIEW_REQUIRED').length;
  return {schemaVersion:1,registryId:state.registryId,currentRegistryId:fresh.registryId,registryRevision:fresh.revision,actor,
    generation:lifecycle.toGeneration,financialRevision:lifecycle.financialRevision,observedAt:at,claims,revalidatedCount,contestedCount,pendingCount,reviewRequiredCount,
    status:contestedCount?'REINVESTIGATION_REQUIRED':reviewRequiredCount?'REVIEW_REQUIRED':pendingCount?'COLLECTIVE_REVIEW_OPEN':revalidatedCount?'COLLECTIVE_ADVISORY_REVIEW_COMPLETE':'NO_RECONSTRUCTION_REVALIDATED',
    fixtureOnly:true,identityVerified:false,authorizationGranted:false,financialRecommendationApproved:false,independentAlgorithm:false,bankVerified:false,persisted:false,executed:false};
}

// AI-05.4F.4: advisory dispute triage and evidence request tracking.
// A reply is a proposal, never a withdrawal of the peer's objection.
// The host must protect the original review journal and authenticate actors.
export function readKnowledgeDisputeResolution(state,owner,previous,current,fresh,lineage,reviews,replies,actor,at){
  const collective=readCollectiveKnowledgeRevalidation(state,owner,previous,current,fresh,lineage,reviews,actor,at);
  const old=inspect(state,owner,previous,previous.observedAt);
  const requests={
    SOURCE_AUTHENTICITY:'REQUEST_EXTERNAL_SOURCE_PROVENANCE',
    ASSUMPTION_DISPUTE:'REEXAMINE_DECLARED_PREMISES',
    INSUFFICIENT_SUPPORT:'REQUEST_COMPLEMENTARY_EVIDENCE',
    SCOPE_MISMATCH:'REVIEW_TASK_AND_FACT_COORDINATES'
  };
  const objections=new Map(),responseIds=new Set(reviews.map(v=>v.eventId)),answers=new Map();
  for(const v of reviews){
    if(v.decision!=='CONTEST')continue;
    const row=old.rows.get(v.claimId);
    const affected=new Set([v.claimId]);
    for(const [claimId,r] of old.rows)if(visible(r,actor)&&r.claim.premiseIds.some(p=>affected.has(p)))affected.add(claimId);
    objections.set(v.eventId,{review:v,claimId:v.claimId,replacementId:v.replacementId,reviewer:v.reviewer,
      responsibleAgentId:row.author,reason:v.reason,request:requests[v.reason],affectedClaimIds:[...affected]});
  }
  for(const r of list(replies,1024,x=>x)){
    check(exact(r,['eventId','objectionId','actor','at','registryId','registryRevision','generation','proposal'])&&id(r.eventId)&&!responseIds.has(r.eventId)&&id(r.objectionId)&&id(r.actor)&&time(r.at)&&r.at<=at&&r.registryId===fresh.registryId&&r.registryRevision===fresh.revision&&r.generation===collective.generation,'invalid dispute reply');
    const o=objections.get(r.objectionId);
    check(o&&r.actor===o.responsibleAgentId&&r.at>=o.review.at&&!answers.has(r.objectionId),'reply not assigned or duplicate');
    check(['REQUEST_REINVESTIGATION','PROPOSE_CORRECTED_PREMISES','REQUEST_EXTERNAL_REVIEW','ACKNOWLEDGE_UNRESOLVED'].includes(r.proposal),'invalid dispute proposal');
    answers.set(r.objectionId,{eventId:r.eventId,actor:r.actor,at:r.at,proposal:r.proposal});responseIds.add(r.eventId);
  }
  const disputes=[...objections].map(([objectionId,o])=>{
    const {review,...summary}=o,reply=answers.get(objectionId)??null;
    return {objectionId,...summary,reply,status:reply?'PROPOSAL_RECORDED_UNRESOLVED':'AWAITING_SPECIALIST_RESPONSE',
      externalProvenanceRequired:o.reason==='SOURCE_AUTHENTICITY',resolved:false};
  });
  const impacted=new Set(disputes.flatMap(d=>d.affectedClaimIds));
  const claims=collective.claims.map(c=>({claimId:c.claimId,status:impacted.has(c.claimId)?'DISPUTE_REVIEW_REQUIRED':c.status,
    blockingObjectionIds:disputes.filter(d=>d.affectedClaimIds.includes(c.claimId)).map(d=>d.objectionId),
    eligibleForAdvisoryUse:!impacted.has(c.claimId)&&c.eligibleForAdvisoryUse}));
  return {schemaVersion:1,registryId:state.registryId,currentRegistryId:fresh.registryId,registryRevision:fresh.revision,
    actor,generation:collective.generation,financialRevision:collective.financialRevision,observedAt:at,
    status:disputes.length?'UNRESOLVED_DISPUTES':collective.status,disputes,claims,
    unresolvedCount:disputes.length,respondedCount:answers.size,resolvedCount:0,
    fixtureOnly:true,identityVerified:false,authorizationGranted:false,financialRecommendationApproved:false,
    bankVerified:false,externalEvidenceVerified:false,executed:false,persisted:false};
}

// AI-05.4F.5: explicit reviewer withdrawal, scoped to the current fixture.
// Complementary facts are not independent evidence of external authenticity.
// Preserve the original objection and reply; never replace the historical vote.
export function readKnowledgeDisputeSettlement(state,owner,previous,current,fresh,lineage,reviews,replies,settlements,actor,at){
  const prior=readKnowledgeDisputeResolution(state,owner,previous,current,fresh,lineage,reviews,replies,actor,at);
  const collective=readCollectiveKnowledgeRevalidation(state,owner,previous,current,fresh,lineage,reviews,actor,at);
  const now=inspect(fresh,owner,current,at),view=readEpistemicRegistry(fresh,owner,current,actor,at);
  const old=inspect(state,owner,previous,previous.observedAt);
  const byId=new Map(prior.disputes.map(d=>[d.objectionId,d])),decisions=new Map();
  const ids=new Set([...reviews,...replies].map(e=>e.eventId));
  for(const e of list(settlements,1024,x=>x)){
    check(exact(e,['eventId','objectionId','replyId','reviewer','at','registryId','registryRevision','generation','decision','supportClaimId','supportEvidenceId'])&&id(e.eventId)&&!ids.has(e.eventId)&&id(e.objectionId)&&id(e.replyId)&&id(e.reviewer)&&time(e.at)&&e.at<=at&&e.registryId===fresh.registryId&&e.registryRevision===fresh.revision&&e.generation===prior.generation&&!decisions.has(e.objectionId),'invalid settlement event');
    const d=byId.get(e.objectionId);
    check(d&&d.reply&&d.reply.eventId===e.replyId&&d.reviewer===e.reviewer&&e.at>=d.reply.at&&e.at>=now.lastAt,'settlement must be made by original reviewer after reply');
    const target=now.rows.get(d.replacementId);
    let effective=false,reason='IMPASSE_RECORDED';
    if(e.decision==='DECLARE_IMPASSE'){
      check(e.supportClaimId===null&&e.supportEvidenceId===null,'impasse cannot assert support');
    }else{
      check(e.decision==='WITHDRAW_AFTER_REVIEW'&&id(e.supportClaimId)&&id(e.supportEvidenceId)&&e.supportClaimId!==d.replacementId,'invalid withdrawal');
      check(['ASSUMPTION_DISPUTE','INSUFFICIENT_SUPPORT'].includes(d.reason)&&d.reply.proposal!=='ACKNOWLEDGE_UNRESOLVED','objection requires external or new-scope review');
      const support=now.rows.get(e.supportClaimId),s=view.claims.find(c=>c.id===e.supportClaimId),v=view.claims.find(c=>c.id===d.replacementId);
      check(support&&s&&v&&support.evidenceId===e.supportEvidenceId&&[target.author,...target.claim.recipients].every(x=>visible(support,x)),'invalid complementary support or audience');
      if(d.reason==='ASSUMPTION_DISPUTE'){
        const original=old.rows.get(d.claimId),mapping=lineage.find(l=>l.newClaimId===e.supportClaimId);
        check(target.claim.premiseIds.includes(e.supportClaimId)&&mapping&&original.claim.premiseIds.includes(mapping.priorClaimId),'explicit reconstructed premise required');
        const peer=collective.claims.find(c=>c.claimId===mapping.priorClaimId);
        effective=Boolean(peer?.eligibleForAdvisoryUse&&s.usableAsReproducedClaim&&v.usableAsReproducedClaim);
      }else{
        // A different atomic fact from the same task may clarify its result,
        // but may not masquerade as a second independent calculation.
        check(support.claim.taskId===target.claim.taskId&&support.claim.toolId===target.claim.toolId&&support.claim.factKey!==target.claim.factKey&&support.claim.asOf===target.claim.asOf&&support.claim.endInclusive===target.claim.endInclusive&&support.claim.selector===target.claim.selector&&support.claim.premiseIds.length===0&&!lineage.some(l=>l.newClaimId===e.supportClaimId),'complementary atomic fact required');
        effective=s.usableAsReproducedClaim&&v.usableAsReproducedClaim;
      }
      reason=effective?'REVIEWER_WITHDRAWAL_WITH_REPRODUCED_SUPPORT':'CURRENT_SUPPORT_UNAVAILABLE';
    }
    decisions.set(e.objectionId,{...e,effective,reason});ids.add(e.eventId);
  }
  const effectiveReviews=reviews.map(r=>decisions.get(r.eventId)?.effective?{...r,decision:'ACCEPT',reason:'RECALCULATION_REVIEWED'}:r);
  const updated=readCollectiveKnowledgeRevalidation(state,owner,previous,current,fresh,lineage,effectiveReviews,actor,at);
  const disputes=prior.disputes.map(d=>{
    const settlement=decisions.get(d.objectionId)??null;
    return {...d,settlement,resolved:settlement?.effective===true,
      status:settlement?.effective?'WITHDRAWN_WITH_REPRODUCED_SUPPORT':settlement?.decision==='DECLARE_IMPASSE'?'IMPASSE_RECORDED':settlement?'WITHDRAWAL_SUPPORT_UNAVAILABLE':d.status};
  });
  const unresolved=disputes.filter(d=>!d.resolved);
  const claims=updated.claims.map(c=>{
    const blockingObjectionIds=unresolved.filter(d=>d.affectedClaimIds.includes(c.claimId)).map(d=>d.objectionId);
    return {claimId:c.claimId,status:blockingObjectionIds.length?'DISPUTE_REVIEW_REQUIRED':c.status,blockingObjectionIds,
      eligibleForAdvisoryUse:!blockingObjectionIds.length&&c.eligibleForAdvisoryUse};
  });
  return {schemaVersion:1,registryId:state.registryId,currentRegistryId:fresh.registryId,registryRevision:fresh.revision,actor,generation:prior.generation,financialRevision:prior.financialRevision,observedAt:at,
    status:unresolved.length?'UNRESOLVED_DISPUTES':updated.status,disputes,claims,unresolvedCount:unresolved.length,
    resolvedCount:disputes.length-unresolved.length,impasseCount:unresolved.filter(d=>d.status==='IMPASSE_RECORDED').length,
    fixtureOnly:true,identityVerified:false,authorizationGranted:false,financialRecommendationApproved:false,bankVerified:false,externalEvidenceVerified:false,independentAlgorithm:false,executed:false,persisted:false};
}

// AI-05.4F.6: append-only evolution within a single orchestration generation.
// Historical and current journals must be supplied by a trusted host; this
// read-only contract does not provide durable storage or authenticate actors.
// Every historical objection requires an explicitly linked new review round,
// even if previously settled, before advisory eligibility can be restored.
export function readCrossRevisionDisputeEvolution(state,owner,previous,before,after,lineage,links,actor,at){
  const fields=['bundle','registry','reviews','replies','settlements'];
  check(exact(before,fields)&&exact(after,fields),'invalid review round');
  const priorAt=before.bundle.observedAt;
  const historical=readKnowledgeDisputeSettlement(state,owner,previous,before.bundle,before.registry,lineage,before.reviews,before.replies,before.settlements,actor,priorAt);
  const current=readKnowledgeDisputeSettlement(state,owner,previous,after.bundle,after.registry,lineage,after.reviews,after.replies,after.settlements,actor,at);
  const a=before.registry,b=after.registry,x=before.bundle,y=after.bundle;
  const prefix=(l,r)=>r.length>=l.length&&l.every((v,i)=>same(v,r[i]));
  check(at>priorAt&&b.revision>a.revision&&prefix(a.events,b.events)&&b.events.slice(a.events.length).every(e=>e.at>priorAt),'registry history not extended');
  check(['schemaVersion','owner','registryId','binding','members','createdAt','endsAt'].every(k=>same(a[k],b[k])),'registry identity changed');
  check(historical.generation===current.generation&&same(x.currentVersions,y.currentVersions)&&same(x.contextState,y.contextState)&&prefix(x.bindings,y.bindings)&&prefix(x.evidence,y.evidence),'source history changed');
  check(same(x.orchestration,y.orchestration)||continuedRun(x,y,at),'orchestration history changed');
  const priorIds=new Set([...before.reviews,...before.replies,...before.settlements].map(e=>e.eventId));
  check([...after.reviews,...after.replies,...after.settlements].every(e=>!priorIds.has(e.eventId)&&e.at>priorAt),'review round event reused');
  const old= new Map(historical.disputes.map(d=>[d.objectionId,d])),next=new Map(current.disputes.map(d=>[d.objectionId,d]));
  const mapped=new Map(),used=new Set();
  for(const l of list(links,1024,x=>x)){
    check(exact(l,['priorObjectionId','currentObjectionId'])&&id(l.priorObjectionId)&&id(l.currentObjectionId)&&!mapped.has(l.priorObjectionId)&&!used.has(l.currentObjectionId),'invalid objection lineage');
    const p=old.get(l.priorObjectionId),q=next.get(l.currentObjectionId);
    check(p&&q&&['claimId','replacementId','reviewer','reason'].every(k=>p[k]===q[k]),'objection identity changed');
    mapped.set(l.priorObjectionId,l.currentObjectionId);used.add(l.currentObjectionId);
  }
  const carried=historical.disputes.map(d=>{
    const currentObjectionId=mapped.get(d.objectionId)??null;
    const q=next.get(currentObjectionId);
    return {priorObjectionId:d.objectionId,currentObjectionId,claimId:d.claimId,reviewer:d.reviewer,reason:d.reason,
      priorStatus:d.status,priorResolved:d.resolved,affectedClaimIds:[...d.affectedClaimIds],
      status:q?.resolved?'REVALIDATED_WITH_SUPPORT':q?'CURRENT_OBJECTION_OPEN':'REVIEW_ROUND_LINK_REQUIRED',
      resolved:q?.resolved===true};
  });
  const outstanding=carried.filter(d=>!d.resolved);
  const claims=current.claims.map(c=>{
    const historicalBlockers=outstanding.filter(d=>d.affectedClaimIds.includes(c.claimId)).map(d=>d.priorObjectionId);
    return {...c,historicalBlockers,status:historicalBlockers.length?'HISTORICAL_DISPUTE_REVIEW_REQUIRED':c.status,
      eligibleForAdvisoryUse:historicalBlockers.length===0&&c.eligibleForAdvisoryUse};
  });
  return {schemaVersion:1,registryId:current.currentRegistryId,actor,generation:current.generation,financialRevision:current.financialRevision,
    priorRevision:a.revision,currentRevision:b.revision,observedAt:at,
    status:outstanding.length?'HISTORICAL_DISPUTES_PENDING':current.status,
    historicalDisputes:historical.disputes,currentDisputes:current.disputes,carried,claims,
    carriedCount:carried.length,pendingHistoricalCount:outstanding.length,
    fixtureOnly:true,identityVerified:false,authorizationGranted:false,financialRecommendationApproved:false,
    externalEvidenceVerified:false,bankVerified:false,executed:false,persisted:false};
}

// AI-05.4F.7: bounded longitudinal memory across multiple registry revisions.
// Every supplied historical round is independently replayed against the latest
// one. A missing objection in an intermediate round cannot erase an older one.
// Completeness of the supplied history and actor identity are host obligations.
export function readLongitudinalEpistemicMemory(state,owner,previous,rounds,linkGroups,lineage,actor,at){
  const history=list(rounds,8,x=>x);
  check(history.length>=2,'at least two review rounds required');
  const latest=history[history.length-1];
  const groups=list(linkGroups,7,x=>x),byRevision=new Map();
  for(const g of groups){
    check(exact(g,['priorRevision','links'])&&rev(g.priorRevision)&&!byRevision.has(g.priorRevision)&&history.slice(0,-1).some(r=>r.registry.revision===g.priorRevision),'invalid historical link group');
    byRevision.set(g.priorRevision,g.links);
  }
  const allIds=new Set(),audits=[],timeline=[],recurrences=new Map();
  let current=null;
  for(let i=0;i<history.length;i++){
    const r=history[i];
    check(exact(r,['bundle','registry','reviews','replies','settlements']),'invalid longitudinal round');
    const view=readKnowledgeDisputeSettlement(state,owner,previous,r.bundle,r.registry,lineage,r.reviews,r.replies,r.settlements,actor,r.bundle.observedAt);
    for(const e of [...r.reviews,...r.replies,...r.settlements]){
      check(!allIds.has(e.eventId),'historical event reused');allIds.add(e.eventId);
    }
    if(i>0)readCrossRevisionDisputeEvolution(state,owner,previous,history[i-1],r,lineage,[],actor,r.bundle.observedAt);
    timeline.push({revision:r.registry.revision,observedAt:r.bundle.observedAt,objectionCount:view.disputes.length,resolvedCount:view.resolvedCount,unresolvedCount:view.unresolvedCount});
    for(const d of view.disputes){
      const k=JSON.stringify([d.claimId,d.reviewer,d.reason]);
      if(!recurrences.has(k))recurrences.set(k,{claimId:d.claimId,reviewer:d.reviewer,reason:d.reason,occurrences:[]});
      recurrences.get(k).occurrences.push({revision:r.registry.revision,objectionId:d.objectionId,resolved:d.resolved});
    }
    if(i===history.length-1)current=view;
    else audits.push(readCrossRevisionDisputeEvolution(state,owner,previous,r,latest,lineage,byRevision.get(r.registry.revision)??[],actor,at));
  }
  check(latest.bundle.observedAt===at,'latest observation mismatch');
  const carried=audits.flatMap(v=>v.carried.map(d=>({...d,priorRevision:v.priorRevision})));
  const outstanding=carried.filter(d=>!d.resolved);
  const claims=current.claims.map(c=>{
    const historicalBlockers=outstanding.filter(d=>d.affectedClaimIds.includes(c.claimId)).map(d=>d.priorObjectionId);
    return {...c,historicalBlockers,status:historicalBlockers.length?'LONGITUDINAL_REVIEW_REQUIRED':c.status,
      eligibleForAdvisoryUse:historicalBlockers.length===0&&c.eligibleForAdvisoryUse};
  });
  return {schemaVersion:1,registryId:current.currentRegistryId,actor,generation:current.generation,financialRevision:current.financialRevision,
    observedAt:at,roundCount:history.length,timeline,carried,claims,
    recurringObjections:[...recurrences.values()].filter(r=>r.occurrences.length>1),
    pendingHistoricalCount:outstanding.length,currentUnresolvedCount:current.unresolvedCount,
    status:outstanding.length?'LONGITUDINAL_DISPUTES_PENDING':current.status,
    fixtureOnly:true,historyCompletenessVerified:false,identityVerified:false,learnedModelUpdated:false,
    authorizationGranted:false,financialRecommendationApproved:false,bankVerified:false,executed:false,persisted:false};
}

// AI-05.4F.8: advisory process adaptation from replayed historical observations.
// A repeated objection is not a proven defect or an independent sample.
// No learned parameters, agent permissions, or financial facts are mutated.
export function readAdaptiveEpistemicLearning(state,owner,previous,rounds,linkGroups,lineage,actor,at){
  const memory=readLongitudinalEpistemicMemory(state,owner,previous,rounds,linkGroups,lineage,actor,at);
  const old=inspect(state,owner,previous,previous.observedAt);
  const strategies={
    SOURCE_AUTHENTICITY:'REQUEST_EXTERNAL_PROVENANCE',
    ASSUMPTION_DISPUTE:'REVIEW_PREMISES_BEFORE_CONCLUSION',
    INSUFFICIENT_SUPPORT:'PREPARE_COMPLEMENTARY_ATOMIC_FACTS',
    SCOPE_MISMATCH:'CONFIRM_TASK_AND_FACT_COORDINATES'
  };
  const patterns=new Map(),observations=new Map();
  for(const round of rounds){
    const view=readKnowledgeDisputeSettlement(state,owner,previous,round.bundle,round.registry,lineage,round.reviews,round.replies,round.settlements,actor,round.bundle.observedAt);
    for(const d of view.disputes){
      const claim=old.rows.get(d.claimId);
      const k=JSON.stringify([claim.author,claim.claim.toolId,claim.claim.factKey,d.reason]);
      if(!patterns.has(k))patterns.set(k,{agentId:claim.author,toolId:claim.claim.toolId,factKey:claim.claim.factKey,reason:d.reason,observationIds:[],claimIds:new Set(),revisionIds:new Set(),reviewerIds:new Set(),reproducedWithdrawals:0});
      const p=patterns.get(k);
      p.observationIds.push(d.objectionId);p.claimIds.add(d.claimId);p.revisionIds.add(round.registry.revision);p.reviewerIds.add(d.reviewer);
      if(d.resolved)p.reproducedWithdrawals++;
      observations.set(d.objectionId,{objectionId:d.objectionId,revision:round.registry.revision,claimId:d.claimId,resolved:d.resolved});
    }
  }
  const historicalPending=new Set(memory.carried.filter(c=>!c.resolved).map(c=>c.priorObjectionId));
  const latest=rounds.at(-1);
  const currentPending=new Set(latest.reviews.filter(r=>r.decision==='CONTEST').map(r=>r.eventId).filter(e=>!observations.get(e)?.resolved));
  const recommendations=[...patterns.values()].map(p=>{
    const unresolved=p.observationIds.filter(e=>historicalPending.has(e)||currentPending.has(e));
    const recurring=p.revisionIds.size>=2;
    return {agentId:p.agentId,toolId:p.toolId,factKey:p.factKey,reason:p.reason,
      strategy:strategies[p.reason],priority:unresolved.length?'REVIEW_REQUIRED':recurring?'PREVENTIVE_REVIEW':'OBSERVATION_ONLY',
      observationCount:p.observationIds.length,distinctClaimCount:p.claimIds.size,distinctRevisionCount:p.revisionIds.size,
      distinctReviewerCount:p.reviewerIds.size,reproducedWithdrawalCount:p.reproducedWithdrawals,
      evidenceReferences:p.observationIds.map(e=>({...observations.get(e)})),unresolvedObjectionIds:unresolved,
      recurring,independentSampleCount:null,errorRate:null,reliabilityScore:null,
      automaticallyApplied:false,requiresReview:true};
  });
  return {schemaVersion:1,registryId:memory.registryId,actor,generation:memory.generation,financialRevision:memory.financialRevision,
    observedAt:at,roundCount:memory.roundCount,status:memory.status,recommendations,
    recurringPatternCount:recommendations.filter(r=>r.recurring).length,
    pendingHistoricalCount:memory.pendingHistoricalCount,currentUnresolvedCount:memory.currentUnresolvedCount,
    claims:memory.claims,fixtureOnly:true,historyCompletenessVerified:false,identityVerified:false,learnedModelUpdated:false,
    agentReliabilityEstablished:false,independentAlgorithm:false,authorizationGranted:false,financialRecommendationApproved:false,bankVerified:false,executed:false,persisted:false};
}

// AI-05.4F.9: deterministic self-audit of investigation readiness.
// No subjective confidence, consciousness, independent verification or authority
// is inferred from historical votes, recurrence or same-engine reproduction.
export function readMetacognitiveIntelligence(state,owner,previous,rounds,linkGroups,lineage,actor,at){
  const learning=readAdaptiveEpistemicLearning(state,owner,previous,rounds,linkGroups,lineage,actor,at);
  const latest=rounds.at(-1),old=inspect(state,owner,previous,previous.observedAt);
  const life=readEpistemicReconstructionLifecycle(state,owner,previous,latest.bundle,latest.registry,lineage,actor,at);
  const view=readEpistemicRegistry(latest.registry,owner,latest.bundle,actor,at);
  const lifecycleById=new Map(life.claims.map(c=>[c.claimId,c]));
  const freshById=new Map(view.claims.map(c=>[c.id,c]));
  const evaluated=new Map();
  for(const c of learning.claims){
    const historical=old.rows.get(c.claimId),l=lifecycleById.get(c.claimId);
    const replacementId=l.replacementId??null,fresh=freshById.get(replacementId);
    const disagreements=replacementId?view.disagreements.filter(d=>d.leftId===replacementId||d.rightId===replacementId).map(d=>d.leftId===replacementId?d.rightId:d.leftId):[];
    const blockedPremiseIds=historical.claim.premiseIds.filter(p=>!evaluated.get(p)?.eligibleForAdvisoryUse);
    const terminal=['RETRACTED','EXPIRED'].includes(l.status);
    const findings=[];
    if(terminal)findings.push('TERMINAL_KNOWLEDGE');
    else{
      if(!l.usableAsReproducedClaim)findings.push('REPRODUCED_SUPPORT_NOT_ESTABLISHED');
      if(c.historicalBlockers.length)findings.push('HISTORICAL_OBJECTION_UNRESOLVED');
      if(c.blockingObjectionIds.length)findings.push('CURRENT_OBJECTION_UNRESOLVED');
      if(!c.eligibleForAdvisoryUse&&!findings.length)findings.push('ADVISORY_REVIEW_INCOMPLETE');
      if(disagreements.length)findings.push('CURRENT_DECLARATION_DISAGREEMENT');
      if(blockedPremiseIds.length)findings.push('PREMISE_SELF_AUDIT_BLOCKED');
    }
    const eligible=!terminal&&c.eligibleForAdvisoryUse&&findings.length===0;
    const actions=[];
    if(findings.includes('REPRODUCED_SUPPORT_NOT_ESTABLISHED'))actions.push('REPRODUCE_OR_REINVESTIGATE');
    if(findings.includes('HISTORICAL_OBJECTION_UNRESOLVED')||findings.includes('CURRENT_OBJECTION_UNRESOLVED'))actions.push('RESOLVE_OBJECTIONS');
    if(disagreements.length&&!terminal)actions.push('RECONCILE_COMPETING_DECLARATIONS');
    if(blockedPremiseIds.length&&!terminal)actions.push('REVIEW_DEPENDENCIES_FIRST');
    if(!eligible&&!terminal)actions.push('REQUEST_SCOPED_PEER_REVIEW');
    const preventiveStrategies=learning.recommendations.filter(r=>r.agentId===historical.author&&r.toolId===historical.claim.toolId&&r.factKey===historical.claim.factKey).map(r=>({strategy:r.strategy,priority:r.priority}));
    evaluated.set(c.claimId,{claimId:c.claimId,agentId:historical.author,replacementId,
      status:terminal?'TERMINAL':eligible?'REPRODUCED_ADVISORY_ONLY':'SELF_AUDIT_BLOCKED',
      reproducedSupport:l.usableAsReproducedClaim,sourceStatus:fresh?.status??null,findings,actions,
      competingClaimIds:disagreements,blockedPremiseIds,preventiveStrategies,
      eligiblePeerIds:actions.includes('REQUEST_SCOPED_PEER_REVIEW')?[...historical.claim.recipients].sort():[],
      eligibleForAdvisoryUse:eligible,confidenceEstimate:null,peerRequestSent:false});
  }
  const claims=[...evaluated.values()],blockedCount=claims.filter(c=>c.status==='SELF_AUDIT_BLOCKED').length;
  const advisoryCount=claims.filter(c=>c.eligibleForAdvisoryUse).length;
  return {schemaVersion:1,registryId:learning.registryId,actor,generation:learning.generation,financialRevision:learning.financialRevision,observedAt:at,
    claims,blockedCount,advisoryCount,status:blockedCount?'SELF_AUDIT_REVIEW_REQUIRED':advisoryCount?'BOUNDED_ADVISORY_READY':'NO_ADVISORY_KNOWLEDGE',
    limitations:['SYNTHETIC_FIXTURES_ONLY','SAME_ENGINE_REPRODUCTION','HISTORY_COMPLETENESS_UNVERIFIED','ACTOR_IDENTITY_UNVERIFIED','EXTERNAL_SOURCE_UNVERIFIED'],
    fixtureOnly:true,historyCompletenessVerified:false,identityVerified:false,learnedModelUpdated:false,independentAlgorithm:false,
    authorizationGranted:false,financialRecommendationApproved:false,bankVerified:false,executed:false,persisted:false};
}

// AI-05.4F.10: deterministic, bounded strategy proposals for a fixed snapshot.
// Attempts are caller-reported observations, not verified execution receipts.
// A strategy change never grants advisory eligibility or agent authority.
export function readAdaptiveCognitiveStrategy(state,owner,previous,rounds,linkGroups,lineage,attempts,policy,actor,at){
  const audit=readMetacognitiveIntelligence(state,owner,previous,rounds,linkGroups,lineage,actor,at);
  const latest=rounds.at(-1),registry=latest.registry;
  check(exact(policy,['maxPerClaim','maxTotal'])&&Number.isSafeInteger(policy.maxPerClaim)&&policy.maxPerClaim>=1&&policy.maxPerClaim<=3&&Number.isSafeInteger(policy.maxTotal)&&policy.maxTotal>=1&&policy.maxTotal<=8,'invalid strategy budget');
  const priority=['RESOLVE_OBJECTIONS','RECONCILE_COMPETING_DECLARATIONS','REPRODUCE_OR_REINVESTIGATE','REQUEST_SCOPED_PEER_REVIEW'];
  const choices=c=>priority.filter(s=>c.actions.includes(s)&&(s!=='REQUEST_SCOPED_PEER_REVIEW'||c.eligiblePeerIds.length>0));
  const byId=new Map(audit.claims.map(c=>[c.claimId,c])),history=new Map(),ids=new Set();
  let count=0,lastAt=registry.events.at(-1)?.at??registry.createdAt;
  for(const e of list(attempts,8,x=>x)){
    check(exact(e,['attemptId','claimId','agentId','strategy','registryId','registryRevision','generation','at','outcome'])&&id(e.attemptId)&&!ids.has(e.attemptId)&&id(e.claimId)&&id(e.agentId)&&e.registryId===registry.registryId&&e.registryRevision===registry.revision&&e.generation===audit.generation&&time(e.at)&&e.at>=lastAt&&e.at<=at&&['NO_PROGRESS','AWAITING_INPUT'].includes(e.outcome),'invalid or stale reported attempt');
    const c=byId.get(e.claimId),h=history.get(e.claimId)??[];
    check(c?.status==='SELF_AUDIT_BLOCKED'&&c.agentId===e.agentId&&c.blockedPremiseIds.length===0&&choices(c).includes(e.strategy),'strategy outside current investigation scope');
    check(h.length<policy.maxPerClaim&&count<policy.maxTotal&&!h.some(v=>v.strategy===e.strategy||v.outcome==='AWAITING_INPUT'),'strategy repeated, awaiting input, or budget exhausted');
    h.push({attemptId:e.attemptId,strategy:e.strategy,outcome:e.outcome,at:e.at});history.set(e.claimId,h);
    ids.add(e.attemptId);count++;lastAt=e.at;
  }
  let remaining=policy.maxTotal-count;
  const claims=audit.claims.map(c=>{
    const tried=history.get(c.claimId)??[],candidates=choices(c);
    const available=candidates.filter(s=>!tried.some(t=>t.strategy===s));
    let status='STOP_NO_SAFE_ALTERNATIVE',selectedStrategy=null;
    if(c.status==='TERMINAL')status='STOP_TERMINAL';
    else if(c.eligibleForAdvisoryUse)status='NO_REINVESTIGATION_REQUIRED';
    else if(c.blockedPremiseIds.length)status='WAIT_FOR_PREMISES';
    else if(tried.some(t=>t.outcome==='AWAITING_INPUT'))status='WAIT_FOR_REPORTED_INPUT';
    else if(tried.length>=policy.maxPerClaim||remaining===0)status='STOP_BUDGET_EXHAUSTED';
    else if(available.length){status='STRATEGY_PROPOSED';selectedStrategy=available[0];remaining--;}
    return {claimId:c.claimId,agentId:c.agentId,status,selectedStrategy,availableStrategies:available,reportedAttempts:tried,
      blockedPremiseIds:[...c.blockedPremiseIds],eligiblePeerIds:selectedStrategy==='REQUEST_SCOPED_PEER_REVIEW'?[...c.eligiblePeerIds]:[],
      eligibleForAdvisoryUse:c.eligibleForAdvisoryUse,executionAuthorized:false,dispatched:false};
  });
  return {schemaVersion:1,registryId:registry.registryId,registryRevision:registry.revision,actor,generation:audit.generation,financialRevision:audit.financialRevision,observedAt:at,
    claims,reportedAttemptCount:count,proposedCount:claims.filter(c=>c.status==='STRATEGY_PROPOSED').length,
    unallocatedProposalBudget:remaining,budget:{maxPerClaim:policy.maxPerClaim,maxTotal:policy.maxTotal},
    fixtureOnly:true,attemptExecutionVerified:false,historyCompletenessVerified:false,identityVerified:false,learnedModelUpdated:false,
    authorizationGranted:false,financialRecommendationApproved:false,bankVerified:false,executed:false,persisted:false};
}

// AI-05.4F.11: replayable fixture coordination journal, serial reservations.
// Credits are logical units, not measured compute. Reported responses are not
// authenticated execution receipts. No dispatch, external action, or settlement.
export function readCognitiveExecutionGovernance(state,owner,previous,rounds,linkGroups,lineage,journal,policy,actor,at){
  check(exact(policy,['maxPerClaim','maxTotal','maxCredits'])&&Number.isSafeInteger(policy.maxCredits)&&policy.maxCredits>=1&&policy.maxCredits<=24,'invalid governance budget');
  const strategyPolicy={maxPerClaim:policy.maxPerClaim,maxTotal:policy.maxTotal};
  const plan=attempts=>readAdaptiveCognitiveStrategy(state,owner,previous,rounds,linkGroups,lineage,attempts,strategyPolicy,actor,at);
  const initial=plan([]),registry=rounds.at(-1).registry;
  const costs={RESOLVE_OBJECTIONS:3,RECONCILE_COMPETING_DECLARATIONS:2,REPRODUCE_OR_REINVESTIGATE:3,REQUEST_SCOPED_PEER_REVIEW:1};
  const attempts=[],records=[],ids=new Set();
  let active=null,credits=0,lastAt=registry.events.at(-1)?.at??registry.createdAt,opened=0;
  for(const e of list(journal,16,x=>x)){
    check(plain(e)&&data(e,'action')&&['RESERVE','REPORT'].includes(e.action),'invalid governance action');
    const common=['action','eventId','actor','at','registryId','registryRevision','generation'];
    check(exact(e,[...common,...(e.action==='RESERVE'?['claimId','strategy','peerId','deadline']:['reservationId','outcome'])])&&id(e.eventId)&&!ids.has(e.eventId)&&id(e.actor)&&time(e.at)&&e.at>=lastAt&&e.at<=at&&e.registryId===registry.registryId&&e.registryRevision===registry.revision&&e.generation===initial.generation,'invalid or stale governance event');
    if(e.action==='RESERVE'){
      check(active===null&&opened<policy.maxTotal&&id(e.claimId)&&time(e.deadline)&&e.deadline>e.at&&e.deadline<=registry.endsAt,'reservation unavailable');
      const c=plan(attempts).claims.find(c=>c.claimId===e.claimId);
      check(c?.status==='STRATEGY_PROPOSED'&&c.agentId===e.actor&&c.selectedStrategy===e.strategy&&own(costs,e.strategy),'reservation not selected or assigned');
      check(e.strategy==='REQUEST_SCOPED_PEER_REVIEW'?id(e.peerId)&&c.eligiblePeerIds.includes(e.peerId)&&e.peerId!==e.actor:e.peerId===null,'invalid peer destination');
      const cost=costs[e.strategy];check(credits+cost<=policy.maxCredits,'logical credit budget exhausted');
      active={reservationId:e.eventId,claimId:e.claimId,agentId:e.actor,strategy:e.strategy,peerId:e.peerId,openedAt:e.at,deadline:e.deadline,credits:cost,status:'RESERVED',reportedOutcome:null};
      credits+=cost;opened++;records.push(active);
    }else{
      check(active&&e.reservationId===active.reservationId&&e.at<active.deadline&&e.actor===(active.peerId??active.agentId)&&['NO_PROGRESS','AWAITING_INPUT'].includes(e.outcome),'invalid, expired or unassigned report');
      attempts.push({attemptId:active.reservationId,claimId:active.claimId,agentId:active.agentId,strategy:active.strategy,registryId:registry.registryId,registryRevision:registry.revision,generation:initial.generation,at:e.at,outcome:e.outcome});
      // Revalidate the complete reported-attempt sequence; never claim success.
      plan(attempts);
      active.status='REPORT_RECORDED';active.reportedOutcome=e.outcome;active.reportedBy=e.actor;active.reportedAt=e.at;active=null;
    }
    ids.add(e.eventId);lastAt=e.at;
  }
  if(active&&at>=active.deadline)active.status='EXPIRED_REVIEW_REQUIRED';
  const next=plan(attempts),remaining=policy.maxCredits-credits;
  const claims=next.claims.map(c=>{
    let status=c.status,proposal=c.selectedStrategy;
    if(c.status==='STRATEGY_PROPOSED'){
      if(active){status=active.claimId===c.claimId?active.status:'WAIT_FOR_ACTIVE_RESERVATION';proposal=null;}
      else if(remaining<costs[proposal]||opened>=policy.maxTotal){status='STOP_GOVERNANCE_BUDGET';proposal=null;}
    }
    return {claimId:c.claimId,agentId:c.agentId,status,selectedStrategy:proposal,
      proposedCredits:proposal?costs[proposal]:0,eligiblePeerIds:proposal==='REQUEST_SCOPED_PEER_REVIEW'?[...c.eligiblePeerIds]:[],
      eligibleForAdvisoryUse:c.eligibleForAdvisoryUse,executionAuthorized:false,dispatched:false};
  });
  return {schemaVersion:1,registryId:registry.registryId,registryRevision:registry.revision,actor,generation:initial.generation,financialRevision:initial.financialRevision,observedAt:at,
    status:active?active.status:'GOVERNANCE_REPLAY_COMPLETE',claims,records,
    openedCount:opened,reportedCount:attempts.length,logicalCreditsUsed:credits,logicalCreditsRemaining:remaining,
    activeReservationId:active?.reservationId??null,fixtureOnly:true,actualComputeMeasured:false,receiptAuthenticityVerified:false,
    identityVerified:false,historyCompletenessVerified:false,authorizationGranted:false,financialRecommendationApproved:false,bankVerified:false,executed:false,persisted:false};
}
