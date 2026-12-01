import {getAgentProfile,listAgentCatalog} from './agent-catalog-v1.mjs';

// AI-01.P — presentation preferences only. No authentication, storage or LLM calls.
const check=(ok,message)=>{if(!ok)throw new RangeError(message)};
const plain=x=>x!==null&&typeof x==='object'&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const own=(x,k)=>Object.hasOwn(x,k);
const exact=(x,keys)=>plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>own(x,k)&&Object.getOwnPropertyDescriptor(x,k)?.enumerable===true&&own(Object.getOwnPropertyDescriptor(x,k),'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(x);
const visible=x=>getAgentProfile(x)?.visible===true;
const traits=Object.freeze(['formality','humor','sarcasm','assertiveness','empathy','creativity','curiosity','energy','patience','initiative','caution']);
const booleans=Object.freeze(['allowProfanity','correctPortuguese','useSlang','offerClarifyingQuestions','offerTeaching']);
const enums=Object.freeze({
  language:Object.freeze(['pt-BR','en-US','es-ES']),
  regionalStyle:Object.freeze(['STANDARD','CARIOCA','INFORMAL']),
  responseLength:Object.freeze(['SHORT','BALANCED','DETAILED']),
  explanationDepth:Object.freeze(['SIMPLE','BALANCED','TECHNICAL']),
  disagreementStyle:Object.freeze(['GENTLE','DIRECT','SOCRATIC']),
  structure:Object.freeze(['NATURAL','STRUCTURED','STEP_BY_STEP'])
});
const base=Object.freeze({
  formality:50,humor:40,sarcasm:15,assertiveness:65,empathy:70,creativity:55,curiosity:65,energy:55,patience:75,initiative:50,caution:80,emojiIntensity:30,
  allowProfanity:false,correctPortuguese:false,useSlang:false,offerClarifyingQuestions:true,offerTeaching:true,
  language:'pt-BR',regionalStyle:'STANDARD',responseLength:'BALANCED',explanationDepth:'BALANCED',disagreementStyle:'DIRECT',structure:'NATURAL'
});
// Design defaults per role, deliberately independent of gender and scope.
const roleDefaults=Object.freeze({
  negresco:{humor:65,curiosity:75,empathy:80,initiative:65},
  cto:{formality:75,assertiveness:85,caution:95,explanationDepth:'TECHNICAL'},
  finance:{formality:75,caution:90,structure:'STRUCTURED'},
  goals:{empathy:85,patience:85,initiative:70},
  guardian:{formality:80,caution:100,humor:10,sarcasm:0},
  gaming:{humor:80,energy:85,useSlang:true},
  shopping:{curiosity:80,caution:85,structure:'STRUCTURED'},
  offers:{curiosity:85,initiative:75,caution:85},
  'open-finance':{formality:80,caution:95,explanationDepth:'TECHNICAL'},
  cards:{formality:65,caution:95,structure:'STEP_BY_STEP'},
  pix:{formality:70,caution:100,structure:'STEP_BY_STEP'},
  subscriptions:{initiative:80,caution:85,structure:'STRUCTURED'},
  investments:{caution:95,patience:85,explanationDepth:'TECHNICAL'},
  debt:{assertiveness:85,empathy:85,caution:95},
  documents:{formality:80,patience:90,caution:95},
  bills:{initiative:80,structure:'STRUCTURED',caution:85},
  auditor:{formality:85,assertiveness:85,caution:100,humor:10}
});
const presets=Object.freeze({
  PROFESSIONAL:{formality:90,humor:10,sarcasm:0,allowProfanity:false,useSlang:false,regionalStyle:'STANDARD',structure:'STRUCTURED'},
  RELAXED:{formality:25,humor:65,sarcasm:25,regionalStyle:'INFORMAL',useSlang:true},
  CARIOCA:{formality:20,humor:80,sarcasm:60,assertiveness:85,regionalStyle:'CARIOCA',useSlang:true},
  TEACHER:{patience:95,empathy:85,offerTeaching:true,explanationDepth:'SIMPLE',structure:'STEP_BY_STEP',disagreementStyle:'SOCRATIC'},
  DIRECT:{assertiveness:90,responseLength:'SHORT',disagreementStyle:'DIRECT',sarcasm:10}
});
function cleanPatch(value){
  check(plain(value),'invalid preference patch');
  const out={};
  for(const k of Reflect.ownKeys(value)){
    const d=Object.getOwnPropertyDescriptor(value,k);
    check(typeof k==='string'&&d.enumerable&&own(d,'value'),'invalid preference field');
    const v=d.value;
    if(traits.includes(k)||k==='emojiIntensity')check(Number.isInteger(v)&&v>=0&&v<=100,'invalid intensity: '+k);
    else if(booleans.includes(k))check(typeof v==='boolean','invalid boolean: '+k);
    else if(own(enums,k))check(enums[k].includes(v),'invalid preference option: '+k);
    else throw new RangeError('unknown or protected preference field');
    out[k]=v;
  }
  return out;
}
function validateState(state,userId){
  check(id(userId)&&exact(state,['schemaVersion','userId','revision','enabled','global','agents'])&&state.schemaVersion===1&&state.userId===userId,'invalid state or owner');
  check(Number.isSafeInteger(state.revision)&&state.revision>=0&&typeof state.enabled==='boolean','invalid state revision');
  const global=cleanPatch(state.global);
  check(Array.isArray(state.agents)&&state.agents.length<=17,'invalid agent preferences');
  const seen=new Set();
  const agents=state.agents.map(a=>{
    check(exact(a,['agentId','patch'])&&visible(a.agentId)&&!seen.has(a.agentId),'invalid or duplicate agent');
    seen.add(a.agentId);const patch=cleanPatch(a.patch);
    check(Object.keys(patch).length>0,'empty agent patch');
    return {agentId:a.agentId,patch};
  });
  check(agents.length===seen.size&&Object.keys(state.agents).length===agents.length,'invalid agent array');
  return {schemaVersion:1,userId,revision:state.revision,enabled:state.enabled,global,agents};
}
export function createPersonalityState(userId){
  check(id(userId),'invalid owner');
  return {schemaVersion:1,userId,revision:0,enabled:true,global:{},agents:[]};
}
export function describePersonalityOptions(){
  return {schemaVersion:1,traits:[...traits,'emojiIntensity'],booleanFields:[...booleans],
    options:Object.fromEntries(Object.entries(enums).map(([k,v])=>[k,[...v]])),presets:Object.keys(presets),
    precedence:['CONVERSATION','AGENT','GLOBAL','DEFAULT']};
}
export function changePersonality(state,userId,command){
  const next=validateState(state,userId);
  check(plain(command)&&own(command,'action')&&own(command,'expectedRevision')&&command.expectedRevision===next.revision&&next.revision<Number.MAX_SAFE_INTEGER,'invalid or stale command');
  const action=command.action;
  if(action==='SET_ENABLED'){
    check(exact(command,['action','expectedRevision','enabled'])&&typeof command.enabled==='boolean','invalid enable command');
    next.enabled=command.enabled;
  }else if(action==='RESET_ALL'){
    check(exact(command,['action','expectedRevision']),'invalid reset command');
    next.global={};next.agents=[];next.enabled=true;
  }else{
    const extra=action==='PATCH'?['patch']:action==='APPLY_PRESET'?['preset']:action==='RESET'?[]:null;
    check(extra!==null,'unknown action');
    check(exact(command,['action','expectedRevision','target',...extra]),'invalid command fields');
    const t=command.target;
    const global=exact(t,['kind'])&&t.kind==='GLOBAL';
    check(global||(exact(t,['kind','agentId'])&&t.kind==='AGENT'&&visible(t.agentId)),'invalid target');
    let patch={};
    if(action==='PATCH'){patch=cleanPatch(command.patch);check(Object.keys(patch).length>0,'empty patch');}
    if(action==='APPLY_PRESET'){check(typeof command.preset==='string'&&own(presets,command.preset),'unknown preset');patch=cleanPatch(presets[command.preset]);}
    if(global)next.global=action==='RESET'?{}:{...next.global,...patch};
    else{
      const existing=next.agents.find(a=>a.agentId===t.agentId);
      next.agents=next.agents.filter(a=>a.agentId!==t.agentId);
      if(action!=='RESET')next.agents.push({agentId:t.agentId,patch:{...existing?.patch,...patch}});
      next.agents.sort((a,b)=>a.agentId<b.agentId?-1:a.agentId>b.agentId?1:0);
    }
  }
  next.revision++;
  return next;
}
export function resolvePersonality(state,userId,agentId,conversation=null){
  const s=validateState(state,userId);
  check(visible(agentId),'unknown or internal agent');
  let ephemeral={};
  if(conversation!==null){
    check(exact(conversation,['userId','agentId','conversationId','patch'])&&conversation.userId===userId&&conversation.agentId===agentId&&id(conversation.conversationId),'invalid conversation context');
    ephemeral=cleanPatch(conversation.patch);
  }
  const original={...base,...roleDefaults[agentId]};
  const layers=s.enabled?[['GLOBAL',s.global],['AGENT',s.agents.find(a=>a.agentId===agentId)?.patch??{}],['CONVERSATION',ephemeral]]:[];
  const preferences={...original},sources=Object.fromEntries(Object.keys(original).map(k=>[k,'DEFAULT']));
  for(const [layer,patch] of layers)for(const [k,v] of Object.entries(patch)){preferences[k]=v;sources[k]=layer;}
  return {schemaVersion:1,catalogVersion:listAgentCatalog().schemaVersion,revision:s.revision,agentId,
    enabled:s.enabled,preferences,sources,
    policy:{presentationOnly:true,authorizationGranted:false,financialRulesChanged:false,externalSharing:false,persisted:false,proactiveExecutionGranted:false}};
}
