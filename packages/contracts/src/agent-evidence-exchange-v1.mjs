import {readAgentSignals} from './agent-communication-v1.mjs';
import {inspectAgentScope} from './agent-catalog-v1.mjs';
import {verifyFinancialEvidenceFixture} from './agent-financial-tool-gateway-v1.mjs';

// AI-05.1B: local, synthetic-only, per-recipient evidence projection.
// Source bundles must stay in the trusted host; the recipient receives only
// selected facts. Caller declarations are not authentication or durable consent.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const taskId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const key=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.]{0,95}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const reviewScopes={cto:'result.review',auditor:'audit.read'};
const topicMap={CASH_FLOW:'CASH_FLOW',CAREER_TRANSITION:'CAREER',PURCHASE_DECISION:'SHOPPING',GOAL_PLAN:'GOALS',CREDIT_REVIEW:'CREDIT',FINANCIAL_AUDIT:'AUDIT',OPEN_FINANCE_REVIEW:'AUDIT'};
function keys(a){
  check(Array.isArray(a)&&a.length>=1&&a.length<=8&&Reflect.ownKeys(a).length===a.length+1,'invalid fact selection');
  const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i))&&key(a[i]),'invalid fact key');out.push(a[i]);}
  check(new Set(out).size===out.length,'duplicate fact selection');return out.sort();
}
function grant(g){
  check(exact(g,['owner','channelId','sessionId','messageId','sender','recipient','recipientScope','planId','generation','taskId','attemptId','evidenceId','contextRevision','financialRevision','longTermRevision','factKeys','validThrough','consent'])&&
    [g.owner,g.channelId,g.sessionId,g.messageId,g.sender,g.recipient,g.planId,g.attemptId,g.evidenceId].every(id)&&taskId(g.taskId)&&g.sender!==g.recipient&&rev(g.generation)&&g.generation>=1&&rev(g.contextRevision)&&rev(g.financialRevision)&&rev(g.longTermRevision)&&day(g.validThrough)&&typeof g.consent==='boolean','invalid evidence grant');
  check(own(reviewScopes,g.recipient)&&reviewScopes[g.recipient]===g.recipientScope&&inspectAgentScope(g.recipient,g.recipientScope).eligible,'recipient review scope unavailable');
  return {...g,factKeys:keys(g.factKeys)};
}
export function resolveAgentEvidenceFixture(channel,bundle,permission,request){
  const deny=reason=>({status:'REJECTED',reason,projection:null,authorizationGranted:false,delivered:false,executed:false,fixtureOnly:true});
  try{
    const g=grant(permission);
    check(exact(request,['owner','recipient','messageId','evidenceId','asOf'])&&id(request.owner)&&id(request.recipient)&&id(request.messageId)&&id(request.evidenceId)&&day(request.asOf),'invalid evidence request');
    if(!g.consent||g.owner!==request.owner||g.recipient!==request.recipient||g.messageId!==request.messageId||g.evidenceId!==request.evidenceId)return deny('CONSENT_BINDING_MISMATCH');
    if(request.asOf>g.validThrough)return deny('GRANT_EXPIRED');
    if(!exact(bundle,['owner','orchestration','contextState','currentVersions','observedAt','bindings','evidence'])||bundle.owner!==g.owner)return deny('OWNER_MISMATCH');
    const view=readAgentSignals(channel,g.owner,bundle.contextState,g.recipient,request.asOf);
    if(view.channelId!==g.channelId||channel.config.sessionId!==g.sessionId||channel.config.contextRevision!==g.contextRevision||g.validThrough>channel.config.validThrough)return deny('CHANNEL_BINDING_MISMATCH');
    const m=view.messages.find(m=>m.id===g.messageId);
    if(!m||m.withdrawn||m.sender!==g.sender||!m.recipients.includes(g.recipient)||m.type!=='PROPOSE'||m.signal!=='REQUEST_REVIEW')return deny('MESSAGE_NOT_ELIGIBLE');
    const v=verifyFinancialEvidenceFixture(bundle,{taskId:g.taskId,evidenceId:g.evidenceId});
    if(v.status!=='RECALCULATION_MATCH'||!v.verified)return deny('EVIDENCE_NOT_REPRODUCED');
    const e=v.evidence,b=e.binding;
    if(b.owner!==g.owner||b.planId!==g.planId||b.sessionId!==g.sessionId||b.generation!==g.generation||b.attemptId!==g.attemptId||b.agentId!==g.sender||b.asOf!==request.asOf||b.versions.context!==g.contextRevision||b.versions.financial!==g.financialRevision||b.versions.longTerm!==g.longTermRevision||topicMap[b.intent]!==m.topic)return deny('EVIDENCE_BINDING_MISMATCH');
    const facts=g.factKeys.map(k=>e.result.facts.find(f=>f.key===k));
    if(facts.some(f=>!f))return deny('FACT_NOT_AVAILABLE');
    return {status:'LOCAL_PROJECTION_READY',reason:null,projection:{evidenceId:g.evidenceId,taskId:g.taskId,sender:g.sender,recipient:g.recipient,asOf:request.asOf,
      facts:facts.map(f=>({...f})),engine:e.result.source.engine,engineVersion:e.result.source.engineVersion,limitations:[...e.result.limitations],verificationMethod:'SAME_ENGINE_RECALCULATION',independentAlgorithm:false,bankVerified:false},
      authorizationGranted:false,delivered:false,executed:false,fixtureOnly:true};
  }catch(e){if(e instanceof RangeError)return deny('INVALID_OR_REVOKED_CONTEXT');throw e;}
}
