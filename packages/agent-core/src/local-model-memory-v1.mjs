import {assembleAgentContext,revalidateAgentContextPacket} from '../../contracts/src/agent-context-intelligence-v1.mjs';
import {runLocalSpecialistFixture,buildLocalSpecialistPrompt} from './local-model-v1.mjs';
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const txt=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
// Deliberately restricted to typed synthetic long-term memory. No financial
// ledger, personal user data, team-wide broadcast, or model-created memory.
export function prepareLocalModelMemory(states,owner,request){
 check(exact(request,['query','question','fixtureOnly','allowLocalInference','allowMemoryInference'])&&request.fixtureOnly===true&&request.allowLocalInference===true&&request.allowMemoryInference===true&&txt(request.question,700),'explicit memory inference opt-in required');
 const q=request.query;
 check(q&&Array.isArray(q.financialRecordIds)&&q.financialRecordIds.length===0&&q.expectedFinancialRevision===null&&int(q.maxRecords,1,8)&&int(q.maxBytes,256,4096),'only bounded typed memory permitted');
 const packet=assembleAgentContext(states,owner,q);
 const status=packet.status;
 if(!['READY_CONTEXT','PARTIAL_CONTEXT','NO_CONTEXT'].includes(status)||packet.sourceStatus.longTerm==='OPT_OUT')return {status:packet.sourceStatus.longTerm==='OPT_OUT'?'OPT_OUT':status,packet,modelRequest:null};
 const facts=[],references=[];
 for(const r of packet.payload.records){
  check(r.source==='AGENT_MEMORY'&&r.verified===false,'unexpected memory source');
  const factId='m'+(facts.length+1);
  const description=JSON.stringify({category:r.category,key:r.key,value:r.value,observedOn:r.observedOn,validThrough:r.validThrough,verified:false});
  check(description.length<=400,'memory projection too large');
  facts.push({factId,description});references.push({factId,recordId:r.id,version:r.version,category:r.category});
 }
 const gaps=packet.gaps.map(g=>g.key),hypotheses=packet.payload.hypotheses.map(h=>h.code);
 const question=request.question+' Contexto de memória declarado, não verificado: trate preferências como preferências, eventos históricos como históricos e declarações desconhecidas como incertezas. Não infira valores ausentes. Lacunas: '+JSON.stringify(gaps)+'. Hipóteses não confirmadas: '+JSON.stringify(hypotheses)+'. Não trate hipóteses ou memória como prova financeira.';
 const modelRequest={agentId:q.agentId,question,facts,fixtureOnly:true,allowLocalInference:true};
 buildLocalSpecialistPrompt(q.agentId,question,facts);
 return {status,packet,modelRequest,references};
}
export async function runMemoryAwareSpecialistFixture(states,owner,request,config,signal){
 check(signal===undefined||signal instanceof AbortSignal,'invalid signal');
 const prepared=prepareLocalModelMemory(states,owner,request);
 const result=(status,reply=null,references=[])=>({schemaVersion:1,status,agentId:request.query.agentId,reply,references,
  fixtureOnly:true,modelOutputVerified:false,ownerAuthenticationVerified:false,liveConsentVerified:false,providerIdentityVerified:false,
  offlineOperationVerified:false,automaticMemoryWrite:false,peerSharing:false,financialRecommendationApproved:false,persisted:false});
 if(!prepared.modelRequest)return result(prepared.status);
 if(signal?.aborted)return result('CANCELLED');
 // Revalidate the exact selection immediately before dispatch. This is not
 // a live consent service; the trusted host must supply current snapshots.
 const fresh=revalidateAgentContextPacket(states,owner,request.query,prepared.packet,request.query.asOf);
 if(!fresh.eligible)return result(fresh.reason);
 const r=await runLocalSpecialistFixture(prepared.modelRequest,config,signal);
 return {...result(r.status,r.reply,prepared.references),contextStatus:prepared.status,memoryRevision:prepared.packet.request.expectedLongTermRevision,
  contextRevision:prepared.packet.request.expectedContextRevision,usage:r.usage,wallMs:r.wallMs};
}
