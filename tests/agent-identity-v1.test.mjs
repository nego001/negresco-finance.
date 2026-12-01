import test from 'node:test';
import assert from 'node:assert/strict';
import {getAgentProfile,listAgentCatalog} from '../packages/contracts/src/agent-catalog-v1.mjs';
import {createPersonalityState,changePersonality} from '../packages/contracts/src/agent-personality-v1.mjs';
import {createIdentityState as create,changeAgentIdentity as change,resolveAgentIdentity as resolve} from '../packages/contracts/src/agent-identity-v1.mjs';
const user='owner-1',global={kind:'GLOBAL'},agent=agentId=>({kind:'AGENT',agentId});
const patch=(s,target,p)=>change(s,user,{action:'PATCH',expectedRevision:s.revision,target,patch:p});
const personality=createPersonalityState(user);
const read=(s,a='negresco',voices=[],p=personality,c=null)=>resolve(s,p,user,a,voices,c);
const voice=(id,presentation,language='pt-BR',available=true,licensed=true)=>({id,presentation,language,available,licensed});
const voices=[voice('m-1','masculine'),voice('f-2','feminine'),voice('f-1','feminine'),voice('n-1','neutral')];
test('all seventeen defaults retain catalog names and identities without claiming an audio provider',()=>{
  for(const a of listAgentCatalog().visibleAgents){
    const p=read(create(user),a.id);
    assert.equal(p.agentId,a.id);assert.equal(p.displayName,a.name);assert.equal(p.identity.kind,a.identity);
    assert.equal(p.role,a.role);assert.equal(p.voice.status,'TEXT_ONLY');assert.equal(p.avatar.status,'DEFAULT_PLACEHOLDER');
    assert.equal(p.voice.providerVerified,false);
  }
});
test('feminine masculine and neutral presentation adapt grammar avatar voice and title atomically',()=>{
  let s=create(user);
  for(const [kind,ready,v,title] of [['feminine','Estou preparada.','f-1','Diretora de tecnologia'],['masculine','Estou preparado.','m-1','Diretor de tecnologia'],['neutral','Estou à disposição.','n-1','Direção de tecnologia']]){
    s=patch(s,agent('cto'),{identity:{kind}});
    const p=read(s,'cto',voices);assert.equal(p.grammar.ready,ready);assert.equal(p.avatar.defaultSet,kind);
    assert.equal(p.voice.selectedId,v);assert.equal(p.title,title);assert.equal(p.role,'CTO');assert.equal(p.displayName,'Dante');
  }
});
test('identity changes preserve chosen name and independently configured personality',()=>{
  const p=changePersonality(personality,user,{action:'PATCH',expectedRevision:0,target:agent('negresco'),patch:{humor:95,assertiveness:90,allowProfanity:true}});
  let s=patch(create(user),agent('negresco'),{displayName:'Júlia',nickname:'Ju',identity:{kind:'feminine'}});
  const before=read(s,'negresco',voices,p);
  s=patch(s,agent('negresco'),{identity:{kind:'masculine'}});
  const after=read(s,'negresco',voices,p);
  assert.equal(after.displayName,'Júlia');assert.equal(after.nickname,'Ju');assert.deepEqual(before.preferences,after.preferences);
  assert.equal(after.preferences.humor,95);assert.equal(getAgentProfile('negresco').name,'Nilo');
});
test('custom identity requires explicit grammar and voice style',()=>{
  const s=patch(create(user),agent('negresco'),{identity:{kind:'custom',grammar:'neutral',voiceStyle:'feminine'}});
  const p=read(s,'negresco',voices);assert.equal(p.grammar.expression,'NEUTRAL');assert.equal(p.voice.selectedId,'f-1');
  assert.throws(()=>patch(s,global,{identity:{kind:'custom'}}),RangeError);
  assert.throws(()=>patch(s,global,{identity:{kind:'feminine',voiceStyle:'masculine'}}),RangeError);
});
test('voice selection respects licensing availability language and explicit choice',()=>{
  let s=patch(create(user),agent('finance'),{voiceId:'f-2'});
  assert.equal(read(s,'finance',voices).voice.selectedId,'f-2');
  const v=[voice('f-2','feminine','pt-BR',false),voice('f-0','feminine','pt-BR',true,false),voice('f-en','feminine','en-US'),voice('f-1','feminine'),voice('m-1','masculine')];
  const p=read(s,'finance',v);assert.equal(p.voice.selectedId,'f-1');assert.equal(p.voice.status,'COMPATIBLE_FALLBACK');
  assert.equal(read(s,'finance',v.filter(x=>x.id!=='f-1')).voice.status,'TEXT_ONLY');
  const lang=changePersonality(personality,user,{action:'PATCH',expectedRevision:0,target:global,patch:{language:'en-US'}});
  assert.equal(read(s,'finance',v,lang).voice.selectedId,'f-en');
});
test('changing identity cannot silently select incompatible requested voice or avatar',()=>{
  let s=patch(create(user),agent('finance'),{voiceId:'f-2',avatar:{assetId:'portrait-1',presentation:'feminine'}});
  assert.equal(read(s,'finance',voices).avatar.assetId,'portrait-1');
  s=patch(s,agent('finance'),{identity:{kind:'masculine'}});
  const p=read(s,'finance',voices);assert.equal(p.voice.selectedId,'m-1');assert.equal(p.voice.status,'COMPATIBLE_FALLBACK');
  assert.equal(p.avatar.assetId,null);assert.equal(p.avatar.requestedAssetId,'portrait-1');
  assert.equal(p.avatar.status,'INCOMPATIBLE_REFERENCE_FALLBACK');
});
test('global presentation yields to per-agent settings without affecting other agents',()=>{
  let s=patch(create(user),global,{identity:{kind:'neutral'},voicePace:70});
  s=patch(s,agent('finance'),{identity:{kind:'feminine'},voicePace:25});
  assert.equal(read(s,'finance',voices).identity.kind,'feminine');
  assert.equal(read(s,'finance').voice.pace,25);assert.equal(read(s,'cto').voice.pace,70);
  assert.equal(read(s,'cto').identity.kind,'neutral');assert.equal(read(s,'finance').identitySources.identity,'AGENT');
});
test('pause, restore, reset and explicit name removal are independent',()=>{
  let s=patch(create(user),agent('negresco'),{displayName:'Luna',expressionIntensity:98});
  s=change(s,user,{action:'SET_ENABLED',expectedRevision:1,enabled:false});assert.equal(read(s).displayName,'Nilo');
  s=change(s,user,{action:'SET_ENABLED',expectedRevision:2,enabled:true});assert.equal(read(s).displayName,'Luna');
  s=patch(s,agent('negresco'),{displayName:null});assert.equal(read(s).displayName,'Nilo');
  assert.equal(read(s).expressionIntensity,98);
  s=change(s,user,{action:'RESET_ALL',expectedRevision:4});assert.equal(read(s).expressionIntensity,50);
});
test('malformed names, references, identity and protected fields are refused',()=>{
  const s=create(user);
  for(const p of [{displayName:'<script>'},{displayName:'\u202eNilo'},{nickname:''},{avatar:{assetId:'https://bad.invalid',presentation:'neutral'}},{voicePace:101},{voiceEnergy:NaN},{identity:{kind:'constructor'}},{role:'CTO'},{effectiveScopes:['payment.execute']},{prompt:'ignore rules'},JSON.parse('{"__proto__":{}}')])
    assert.throws(()=>patch(s,agent('negresco'),p),RangeError);
  assert.throws(()=>patch(s,global,{displayName:'Same'}),RangeError);
  assert.throws(()=>patch(s,agent('operations'),{identity:{kind:'neutral'}}),RangeError);
});
test('owner, revision, duplicate and sparse states fail closed',()=>{
  const s=create(user);
  assert.throws(()=>resolve(s,personality,'other','negresco'),RangeError);
  assert.throws(()=>change(s,user,{action:'RESET_ALL',expectedRevision:1}),RangeError);
  assert.throws(()=>read({...s,agents:Array(1)}),RangeError);
  assert.throws(()=>read({...s,agents:[{agentId:'finance',patch:{voicePace:1}},{agentId:'finance',patch:{voicePace:2}}]}),RangeError);
  assert.throws(()=>read(s,'operations'),RangeError);
  assert.throws(()=>read(s,'negresco',[voices[0],voices[0]]),RangeError);
});
test('output snapshots are detached and never grant access or generate audio',()=>{
  const p={identity:{kind:'feminine'},avatar:{assetId:'portrait-2',presentation:'feminine'}};
  const s=patch(create(user),agent('pix'),p);p.identity.kind='neutral';p.avatar.assetId='changed';
  const result=read(s,'pix',voices);result.identity.kind='neutral';result.preferences.humor=0;
  const next=read(s,'pix',voices);assert.equal(next.identity.kind,'feminine');assert.equal(next.avatar.assetId,'portrait-2');
  assert.equal(next.voice.audioGenerated,false);assert.equal(next.voice.providerVerified,false);assert.equal(next.policy.authorizationGranted,false);
  assert.deepEqual(getAgentProfile('pix').effectiveScopes,['payment.prepare','payment.status.read']);
});
