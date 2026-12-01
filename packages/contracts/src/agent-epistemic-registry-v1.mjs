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
