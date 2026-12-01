import {AgentIds,AgentCapabilities} from './agents.mjs';

// AI-01.1 — immutable reference catalog. Presentation is not authorization.
// The 17 visible characters are independent of the internal operations service.
// New specialist scopes are planned, not effective, until separately reviewed.
const definitions=[
  ['negresco','Nilo','ASSISTANT','Assistente virtual principal','masculine','COORDINATION',null,['conversation','delegate.request'],[]],
  ['cto','Dante','CTO','Diretor de tecnologia','masculine','COORDINATION','negresco',['delegate.request','result.review'],[]],
  ['finance','Helena','FINANCE','Diretora financeira','feminine','FINANCE','cto',['transactions.read','budget.analyze'],[]],
  ['goals','Lívia','GOALS','Economia e metas','feminine','FINANCE','cto',['goals.read','goals.propose'],[]],
  ['guardian','Raul','GUARDIAN','Guardião de segurança','masculine','SECURITY','negresco',['security.assess'],[]],
  ['gaming','Caio','GAMING','Especialista Gamer','masculine','COMMERCE','cto',[],['gaming.research']],
  ['shopping','Valentina','SHOPPING','Compras inteligentes','feminine','COMMERCE','cto',[],['shopping.compare']],
  ['offers','Yasmin','OFFERS','Promoções e cupons','feminine','COMMERCE','cto',[],['offers.research']],
  ['open-finance','Isabela','OPEN_FINANCE','Open Finance','feminine','FINANCE','cto',['accounts.read','transactions.read'],[]],
  ['cards','Beatriz','CARDS','Cartões','feminine','FINANCE','cto',['cards.read'],[]],
  ['pix','Enzo','PAYMENTS','Pix e pagamentos','masculine','FINANCE','cto',['payment.prepare','payment.status.read'],[]],
  ['subscriptions','Cecília','SUBSCRIPTIONS','Assinaturas','feminine','FINANCE','cto',[],['subscriptions.read','subscriptions.analyze']],
  ['investments','Arthur','INVESTMENTS','Investimentos','masculine','FINANCE','cto',['investments.read','investments.explain'],[]],
  ['debt','Gabriel','DEBT','Crédito e dívidas','masculine','FINANCE','cto',[],['debt.analyze']],
  ['documents','Clara','DOCUMENTS','Documentos financeiros','feminine','FINANCE','cto',[],['documents.review']],
  ['bills','Bianca','BILLS','Contas e vencimentos','feminine','FINANCE','cto',[],['commitments.read']],
  ['auditor','Otávio','AUDIT','Auditoria financeira','masculine','ASSURANCE','cto',['audit.read'],[]]
];
const internal=['operations','Operations','OPERATIONS','Serviço interno de operações','neutral','INFRASTRUCTURE',null,['system.health.read'],[]];
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const registry=new Map([...definitions,internal].map(([id,name,role,title,identity,department,coordinatorId,scopes,plannedScopes])=>[id,
  Object.freeze({id,name,role,title,identity,department,coordinatorId,visible:id!=='operations',
    legacy:AgentIds.includes(id),effectiveScopes:Object.freeze([...scopes]),plannedScopes:Object.freeze([...plannedScopes])})]));
// Explicit compatibility assertion: an upstream permission change requires review.
for(const id of AgentIds){
  const item=registry.get(id);
  check(item&&JSON.stringify(item.effectiveScopes)===JSON.stringify(AgentCapabilities[id]),'legacy capability drift: '+id);
}
export function listAgentCatalog(){
  return {schemaVersion:1,visibleAgents:[...registry.values()].filter(a=>a.visible),
    internalServices:[...registry.values()].filter(a=>!a.visible),
    authorizationGranted:false,productionIntegrated:false};
}
export function getAgentProfile(id){
  return typeof id==='string'?registry.get(id)??null:null;
}
export function inspectAgentScope(agentId,scope){
  const a=getAgentProfile(agentId);
  if(!a||typeof scope!=='string'||!scope.length)return {status:'UNKNOWN',eligible:false,authorized:false};
  const status=a.effectiveScopes.includes(scope)?'LEGACY_DECLARED':a.plannedScopes.includes(scope)?'PLANNED_ONLY':'NOT_DECLARED';
  return {status,eligible:status==='LEGACY_DECLARED',authorized:false};
}
// A preflight for the future multi-agent orchestrator, not a security boundary.
// An independently verified caller must supply session and consent context.
export function evaluateAgentCatalogDelegation(task,context){
  const deny=reason=>({eligible:false,reason,scopes:[],authorized:false});
  if(!task||!context||typeof task.userId!=='string'||!task.userId.trim()||context.userId!==task.userId||context.sessionValid!==true)
    return deny('INVALID_SESSION_CONTEXT');
  if(task.requestedBy!=='cto')return deny('CTO_ROUTING_REQUIRED');
  const target=getAgentProfile(task.targetAgent);
  if(!target||!target.visible||['cto','negresco'].includes(target.id))return deny('INVALID_SPECIALIST');
  if(!Array.isArray(task.scopes)||!task.scopes.length||task.scopes.length>16||
    new Set(task.scopes).size!==task.scopes.length||task.scopes.some(s=>typeof s!=='string'||!s.length)||
    !Array.isArray(context.grantedScopes))return deny('INVALID_SCOPES');
  if(task.scopes.some(s=>!target.effectiveScopes.includes(s)))return deny('TARGET_SCOPE_NOT_DECLARED');
  if(task.scopes.some(s=>!context.grantedScopes.includes(s)))return deny('SCOPE_NOT_GRANTED');
  return {eligible:true,reason:'CATALOG_PREFLIGHT_PASSED',scopes:[...task.scopes],authorized:false};
}
