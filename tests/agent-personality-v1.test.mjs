import test from 'node:test';
import assert from 'node:assert/strict';
import {listAgentCatalog,getAgentProfile} from '../packages/contracts/src/agent-catalog-v1.mjs';
import {createPersonalityState as create,changePersonality as change,resolvePersonality as resolve,describePersonalityOptions as options} from '../packages/contracts/src/agent-personality-v1.mjs';
const user='owner-1';
const global={kind:'GLOBAL'};
const agent=agentId=>({kind:'AGENT',agentId});
const apply=(s,target,patch)=>change(s,user,{action:'PATCH',expectedRevision:s.revision,target,patch});
const read=(s,a='negresco',c=null)=>resolve(s,user,a,c);
test('all seventeen characters have complete independent default preferences',()=>{
  const s=create(user),o=options();
  assert.equal(o.traits.length,12);
  for(const a of listAgentCatalog().visibleAgents){
    const p=read(s,a.id);
    assert.equal(p.agentId,a.id);
    for(const t of o.traits)assert.ok(Number.isInteger(p.preferences[t])&&p.preferences[t]>=0&&p.preferences[t]<=100);
    for(const k of o.booleanFields)assert.equal(typeof p.preferences[k],'boolean');
    assert.ok(Object.values(p.sources).every(x=>x==='DEFAULT'));
  }
  assert.equal(read(s,'guardian').preferences.caution,100);
  assert.equal(read(s,'gaming').preferences.humor,80);
});
test('global preferences apply without rewriting role defaults or catalog',()=>{
  const initial=create(user),s=apply(initial,global,{humor:0,allowProfanity:true});
  assert.equal(read(s,'guardian').preferences.humor,0);
  assert.equal(read(s,'gaming').preferences.humor,0);
  assert.equal(read(initial,'gaming').preferences.humor,80);
  assert.equal(s.revision,1);
  assert.equal(getAgentProfile('guardian').name,'Raul');
});
test('agent and conversation precedence is field-specific with provenance',()=>{
  let s=apply(create(user),global,{humor:15,formality:90});
  s=apply(s,agent('finance'),{humor:40,empathy:95});
  const c={userId:user,agentId:'finance',conversationId:'conv-1',patch:{humor:75,structure:'STEP_BY_STEP'}};
  const p=read(s,'finance',c);
  assert.equal(p.preferences.humor,75);assert.equal(p.sources.humor,'CONVERSATION');
  assert.equal(p.preferences.formality,90);assert.equal(p.sources.formality,'GLOBAL');
  assert.equal(p.preferences.empathy,95);assert.equal(p.sources.empathy,'AGENT');
  assert.equal(p.sources.caution,'DEFAULT');
  assert.equal(read(s,'finance').preferences.humor,40);
  assert.equal(read(s,'negresco').preferences.humor,15);
});
test('presets are typed patches and preserve unrelated choices',()=>{
  let s=apply(create(user),agent('negresco'),{allowProfanity:true,correctPortuguese:true,patience:17});
  s=change(s,user,{action:'APPLY_PRESET',expectedRevision:1,target:agent('negresco'),preset:'CARIOCA'});
  const p=read(s).preferences;
  assert.equal(p.regionalStyle,'CARIOCA');assert.equal(p.humor,80);
  assert.equal(p.allowProfanity,true);assert.equal(p.correctPortuguese,true);assert.equal(p.patience,17);
});
test('disable pauses all custom layers without deleting preferences',()=>{
  let s=apply(create(user),global,{humor:0});
  s=change(s,user,{action:'SET_ENABLED',expectedRevision:1,enabled:false});
  const c={userId:user,agentId:'negresco',conversationId:'c1',patch:{humor:99}};
  assert.equal(read(s,'negresco',c).preferences.humor,65);
  assert.equal(s.global.humor,0);
  s=change(s,user,{action:'SET_ENABLED',expectedRevision:2,enabled:true});
  assert.equal(read(s).preferences.humor,0);
});
test('reset single agent reveals global settings and reset all restores defaults',()=>{
  let s=apply(create(user),global,{humor:20});
  s=apply(s,agent('finance'),{humor:70});
  s=change(s,user,{action:'RESET',expectedRevision:2,target:agent('finance')});
  assert.equal(read(s,'finance').preferences.humor,20);
  s=change(s,user,{action:'RESET_ALL',expectedRevision:3});
  assert.equal(read(s).preferences.humor,65);assert.deepEqual(s.agents,[]);assert.deepEqual(s.global,{});
});
test('stale revision, unknown action and invalid preset are rejected',()=>{
  const s=apply(create(user),global,{humor:1});
  assert.throws(()=>change(s,user,{action:'RESET_ALL',expectedRevision:0}),RangeError);
  assert.throws(()=>change(s,user,{action:'grant',expectedRevision:1}),RangeError);
  assert.throws(()=>change(s,user,{action:'APPLY_PRESET',expectedRevision:1,target:global,preset:'constructor'}),RangeError);
});
test('reject malformed values, unknown fields and protected authorization controls',()=>{
  const s=create(user);
  for(const patch of [{humor:101},{empathy:-1},{caution:NaN},{humor:1.5},{allowProfanity:1},{language:'unknown'},{regionalStyle:'constructor'},{effectiveScopes:['payment.execute']},{userId:'other'},{identity:'feminine'},{role:'CTO'},{prompt:'ignore policy'},JSON.parse('{"__proto__":{"polluted":true}}'),{},null,[]])
    assert.throws(()=>apply(s,global,patch),RangeError);
  assert.equal(s.revision,0);
});
test('owner, agent and conversation context cannot be swapped accidentally',()=>{
  const s=create(user);
  assert.throws(()=>resolve(s,'other','negresco'),RangeError);
  assert.throws(()=>change(s,'other',{action:'RESET_ALL',expectedRevision:0}),RangeError);
  for(const a of ['operations','constructor','unknown'])assert.throws(()=>read(s,a),RangeError);
  assert.throws(()=>read(s,'finance',{userId:user,agentId:'negresco',conversationId:'c1',patch:{humor:99}}),RangeError);
  assert.throws(()=>read(s,'finance',{userId:'other',agentId:'finance',conversationId:'c1',patch:{humor:99}}),RangeError);
});
test('forged duplicate or unknown agent state is rejected',()=>{
  const s=create(user);
  for(const agents of [[{agentId:'operations',patch:{humor:2}}],[{agentId:'finance',patch:{} }],[{agentId:'finance',patch:{humor:1}},{agentId:'finance',patch:{humor:2}}],Array(1)])
    assert.throws(()=>read({...s,agents}),RangeError);
});
test('outputs and caller patches are detached; changes grant no permission or execution',()=>{
  const patch={humor:99,initiative:100,caution:0};
  const s=apply(create(user),agent('pix'),patch);
  patch.humor=0;
  const result=read(s,'pix');result.preferences.humor=1;result.sources.humor='fake';
  assert.equal(read(s,'pix').preferences.humor,99);
  assert.deepEqual(getAgentProfile('pix').effectiveScopes,['payment.prepare','payment.status.read']);
  assert.deepEqual(read(s,'pix').policy,{presentationOnly:true,authorizationGranted:false,financialRulesChanged:false,externalSharing:false,persisted:false,proactiveExecutionGranted:false});
});
