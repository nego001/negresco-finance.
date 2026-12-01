import {getAgentProfile} from './agent-catalog-v1.mjs';
import {resolvePersonality} from './agent-personality-v1.mjs';

// AI-01.P.1: typed presentation contract, not a voice provider, identity verifier or authorization service.
const own=(x,k)=>Object.hasOwn(x,k);
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const plain=x=>x!==null&&typeof x==='object'&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const data=(x,k)=>{const d=Object.getOwnPropertyDescriptor(x,k);return d?.enumerable===true&&own(d,'value')};
const exact=(x,keys)=>plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>data(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(x);
const styles=Object.freeze(['masculine','feminine','neutral']);
const visible=x=>getAgentProfile(x)?.visible===true;
const lexical=Object.freeze({
  masculine:Object.freeze({pronoun:'ele',subject:'eu',ready:'Estou preparado.',expression:'MASCULINE'}),
  feminine:Object.freeze({pronoun:'ela',subject:'eu',ready:'Estou preparada.',expression:'FEMININE'}),
  neutral:Object.freeze({pronoun:null,subject:'eu',ready:'Estou à disposição.',expression:'NEUTRAL'})
});
function cleanIdentity(x){
  if(exact(x,['kind'])&&styles.includes(x.kind))return {kind:x.kind};
  check(exact(x,['kind','grammar','voiceStyle'])&&x.kind==='custom'&&styles.includes(x.grammar)&&styles.includes(x.voiceStyle),'invalid presentation identity');
  return {kind:'custom',grammar:x.grammar,voiceStyle:x.voiceStyle};
}
function name(x){
  check(typeof x==='string','invalid display name');
  const n=x.normalize('NFC').trim();
  check(n.length>=1&&n.length<=40&&/^[\p{L}\p{M}][\p{L}\p{M} '\-’]*$/u.test(n),'invalid display name');
  return n.replace(/ +/g,' ');
}
function cleanPatch(x,global){
  check(plain(x),'invalid identity patch');
  const out={};
  for(const k of Reflect.ownKeys(x)){
    check(typeof k==='string'&&data(x,k),'invalid identity field');
    const v=x[k];
    if(k==='identity')out[k]=cleanIdentity(v);
    else if(k==='voiceId'){check(v===null||id(v),'invalid voice reference');out[k]=v;}
    else if(['voicePace','voiceEnergy','voiceExpressiveness','expressionIntensity'].includes(k)){
      check(Number.isInteger(v)&&v>=0&&v<=100,'invalid expressive intensity');out[k]=v;
    }else if(!global&&(k==='displayName'||k==='nickname'))out[k]=v===null?null:name(v);
    else if(!global&&k==='avatar'){
      if(v===null){out[k]=null;continue;}
      check(exact(v,['assetId','presentation'])&&id(v.assetId)&&styles.includes(v.presentation),'invalid avatar reference');
      out[k]={assetId:v.assetId,presentation:v.presentation};
    }else throw new RangeError('unknown or protected identity field');
  }
  return out;
}
function validate(state,userId){
  check(id(userId)&&exact(state,['schemaVersion','userId','revision','enabled','global','agents'])&&state.schemaVersion===1&&state.userId===userId,'invalid identity state or owner');
  check(Number.isSafeInteger(state.revision)&&state.revision>=0&&typeof state.enabled==='boolean','invalid revision or flag');
  check(Array.isArray(state.agents)&&state.agents.length<=17&&Reflect.ownKeys(state.agents).length===state.agents.length+1,'invalid agent list');
  const seen=new Set(),agents=[];
  for(let i=0;i<state.agents.length;i++){
    check(data(state.agents,String(i)),'invalid agent slot');
    const a=state.agents[i];
    check(exact(a,['agentId','patch'])&&visible(a.agentId)&&!seen.has(a.agentId),'invalid or duplicate agent');
    seen.add(a.agentId);const patch=cleanPatch(a.patch,false);
    check(Object.keys(patch).length>0,'empty agent patch');agents.push({agentId:a.agentId,patch});
  }
  return {schemaVersion:1,userId,revision:state.revision,enabled:state.enabled,global:cleanPatch(state.global,true),agents};
}
export function createIdentityState(userId){
  check(id(userId),'invalid owner');return {schemaVersion:1,userId,revision:0,enabled:true,global:{},agents:[]};
}
export function changeAgentIdentity(state,userId,command){
  const next=validate(state,userId);
  check(plain(command)&&data(command,'action')&&data(command,'expectedRevision')&&command.expectedRevision===next.revision&&next.revision<Number.MAX_SAFE_INTEGER,'invalid or stale identity command');
  const action=command.action;
  if(action==='SET_ENABLED'){
    check(exact(command,['action','expectedRevision','enabled'])&&typeof command.enabled==='boolean','invalid flag');next.enabled=command.enabled;
  }else if(action==='RESET_ALL'){
    check(exact(command,['action','expectedRevision']),'invalid reset');next.global={};next.agents=[];next.enabled=true;
  }else{
    check(action==='PATCH'||action==='RESET','invalid action');
    check(exact(command,action==='PATCH'?['action','expectedRevision','target','patch']:['action','expectedRevision','target']),'invalid command fields');
    const t=command.target,global=exact(t,['kind'])&&t.kind==='GLOBAL';
    check(global||(exact(t,['kind','agentId'])&&t.kind==='AGENT'&&visible(t.agentId)),'invalid target');
    const patch=action==='PATCH'?cleanPatch(command.patch,global):{};
    check(action==='RESET'||Object.keys(patch).length>0,'empty identity patch');
    if(global)next.global=action==='RESET'?{}:{...next.global,...patch};
    else{
      const previous=next.agents.find(a=>a.agentId===t.agentId);
      next.agents=next.agents.filter(a=>a.agentId!==t.agentId);
      if(action!=='RESET')next.agents.push({agentId:t.agentId,patch:{...previous?.patch,...patch}});
      next.agents.sort((a,b)=>a.agentId<b.agentId?-1:a.agentId>b.agentId?1:0);
    }
  }
  next.revision++;return next;
}
// Inventory is a caller-supplied snapshot, not independently verified provider metadata.
function inventory(rows){
  check(Array.isArray(rows)&&rows.length<=256&&Reflect.ownKeys(rows).length===rows.length+1,'invalid voice inventory');
  const seen=new Set(),out=[];
  for(let i=0;i<rows.length;i++){
    check(data(rows,String(i)),'invalid voice slot');
    const v=rows[i];
    check(exact(v,['id','presentation','language','available','licensed'])&&id(v.id)&&!seen.has(v.id)&&styles.includes(v.presentation)&&['pt-BR','en-US','es-ES'].includes(v.language)&&typeof v.available==='boolean'&&typeof v.licensed==='boolean','invalid or duplicate voice');
    seen.add(v.id);out.push({...v});
  }
  return out;
}
function selectVoice(rows,style,language,requestedId){
  const compatible=rows.filter(v=>v.presentation===style&&v.language===language&&v.available&&v.licensed).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const selected=compatible.find(v=>v.id===requestedId)??compatible[0]??null;
  return {desiredPresentation:style,language,requestedId,selectedId:selected?.id??null,
    status:!selected?'TEXT_ONLY':requestedId&&requestedId!==selected.id?'COMPATIBLE_FALLBACK':'CANDIDATE_SELECTED',
    reason:!selected?'NO_COMPATIBLE_DECLARED_VOICE':requestedId&&requestedId!==selected.id?'REQUESTED_VOICE_UNAVAILABLE_OR_INCOMPATIBLE':'COMPATIBLE_DECLARED_VOICE',
    audioGenerated:false,providerVerified:false};
}
export function resolveAgentIdentity(state,personalityState,userId,agentId,voices=[],conversation=null){
  const s=validate(state,userId),a=getAgentProfile(agentId);
  check(a?.visible===true,'unknown or internal agent');
  const personality=resolvePersonality(personalityState,userId,agentId,conversation);
  const p={identity:{kind:a.identity},voiceId:null,displayName:null,nickname:null,avatar:null,
    voicePace:50,voiceEnergy:50,voiceExpressiveness:50,expressionIntensity:50};
  const sources=Object.fromEntries(Object.keys(p).map(k=>[k,'DEFAULT']));
  if(s.enabled)for(const [layer,patch] of [['GLOBAL',s.global],['AGENT',s.agents.find(x=>x.agentId===agentId)?.patch??{}]])
    for(const [k,v] of Object.entries(patch)){p[k]=v;sources[k]=layer;}
  const grammar=p.identity.kind==='custom'?p.identity.grammar:p.identity.kind;
  const voiceStyle=p.identity.kind==='custom'?p.identity.voiceStyle:p.identity.kind;
  const displayName=p.displayName??a.name;
  const avatarCompatible=p.avatar?.presentation===grammar;
  const voice=selectVoice(inventory(voices),voiceStyle,personality.preferences.language,p.voiceId);
  const titles={
    CTO:{masculine:'Diretor de tecnologia',feminine:'Diretora de tecnologia',neutral:'Direção de tecnologia'},
    FINANCE:{masculine:'Diretor financeiro',feminine:'Diretora financeira',neutral:'Direção financeira'},
    GUARDIAN:{masculine:'Guardião de segurança',feminine:'Guardiã de segurança',neutral:'Proteção e segurança'}
  };
  const title=titles[a.role]?.[grammar]??a.title;
  // Names stay stable unless explicitly edited; no fabricated alternate portraits.
  return {schemaVersion:1,catalogVersion:personality.catalogVersion,identityRevision:s.revision,personalityRevision:personality.revision,agentId,role:a.role,
    displayName,nickname:p.nickname,title,identity:{...p.identity},grammar:{...lexical[grammar],language:'pt-BR'},
    avatar:{requestedAssetId:p.avatar?.assetId??null,assetId:avatarCompatible?p.avatar.assetId:null,defaultSet:grammar,status:avatarCompatible?'REFERENCE_ONLY':p.avatar?'INCOMPATIBLE_REFERENCE_FALLBACK':'DEFAULT_PLACEHOLDER',verified:false},
    voice:{...voice,pace:p.voicePace,energy:p.voiceEnergy,expressiveness:p.voiceExpressiveness},
    expressionIntensity:p.expressionIntensity,preferences:personality.preferences,preferenceSources:personality.sources,identitySources:sources,
    policy:{presentationOnly:true,authorizationGranted:false,financialRulesChanged:false,externalSharing:false,persisted:false,audioGenerated:false}};
}
