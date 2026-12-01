import test from 'node:test';
import assert from 'node:assert/strict';
import {AgentIds,AgentCapabilities} from '../packages/contracts/src/agents.mjs';
import {listAgentCatalog as list,getAgentProfile as get,inspectAgentScope as scope,evaluateAgentCatalogDelegation as preflight} from '../packages/contracts/src/agent-catalog-v1.mjs';
const task={requestedBy:'cto',targetAgent:'finance',userId:'u1',scopes:['transactions.read']};
const context={userId:'u1',sessionValid:true,grantedScopes:['transactions.read']};
test('catalog contains exactly 17 visible named characters and one internal service',()=>{
  const r=list();assert.equal(r.schemaVersion,1);
  assert.deepEqual(r.visibleAgents.map(x=>x.name),['Nilo','Dante','Helena','Lívia','Raul','Caio','Valentina','Yasmin','Isabela','Beatriz','Enzo','Cecília','Arthur','Gabriel','Clara','Bianca','Otávio']);
  assert.equal(new Set(r.visibleAgents.map(x=>x.id)).size,17);
  assert.deepEqual(r.internalServices.map(x=>x.id),['operations']);
  assert.equal(r.productionIntegrated,false);
});
test('legacy identifiers and capability lists remain exact',()=>{
  for(const id of AgentIds){assert.equal(get(id).legacy,true);assert.deepEqual(get(id).effectiveScopes,AgentCapabilities[id]);}
  assert.equal(get('negresco').name,'Nilo');assert.equal(get('auditor').name,'Otávio');
});
test('new specialists have planned scopes only, never granted by roster',()=>{
  const newAgents=list().visibleAgents.filter(x=>!x.legacy);
  assert.equal(newAgents.length,7);
  for(const a of newAgents){
    assert.deepEqual(a.effectiveScopes,[]);
    for(const s of a.plannedScopes)assert.deepEqual(scope(a.id,s),{status:'PLANNED_ONLY',eligible:false,authorized:false});
  }
  assert.equal(scope('pix','payment.execute').eligible,false);
});
test('hierarchy is acyclic and all coordinators exist',()=>{
  for(const a of list().visibleAgents){
    const visited=new Set();let cur=a;
    while(cur){assert.equal(visited.has(cur.id),false);visited.add(cur.id);if(cur.coordinatorId===null)break;cur=get(cur.coordinatorId);assert.ok(cur);}
  }
  assert.equal(get('guardian').coordinatorId,'negresco');
});
test('catalog records and scopes are immutable, arrays detached',()=>{
  const a=get('finance');assert.throws(()=>{a.name='new';},TypeError);
  assert.throws(()=>a.effectiveScopes.push('payment.execute'),TypeError);
  const r=list();r.visibleAgents.pop();assert.equal(list().visibleAgents.length,17);
});
test('unknown identities and scopes fail closed including prototype names',()=>{
  for(const id of ['unknown','__proto__','constructor',null,42])assert.equal(get(id),null);
  assert.deepEqual(scope('unknown','transactions.read'),{status:'UNKNOWN',eligible:false,authorized:false});
  assert.equal(scope('finance','audit.disable').eligible,false);
});
test('delegation preflight requires target eligibility and caller consent but grants no authorization',()=>{
  assert.deepEqual(preflight(task,context),{eligible:true,reason:'CATALOG_PREFLIGHT_PASSED',scopes:['transactions.read'],authorized:false});
  assert.equal(preflight(task,{...context,grantedScopes:[]}).reason,'SCOPE_NOT_GRANTED');
  assert.equal(preflight({...task,targetAgent:'cards'},context).reason,'TARGET_SCOPE_NOT_DECLARED');
  assert.equal(preflight({...task,targetAgent:'debt',scopes:['debt.analyze']},{...context,grantedScopes:['debt.analyze']}).eligible,false);
});
test('unknown, internal and coordinating targets cannot receive specialist delegations',()=>{
  for(const targetAgent of ['missing','operations','cto','negresco','__proto__'])
    assert.equal(preflight({...task,targetAgent},context).reason,'INVALID_SPECIALIST');
});
test('invalid and cross-user sessions and unauthorized routing are refused',()=>{
  assert.equal(preflight(task,{...context,userId:'u2'}).eligible,false);
  assert.equal(preflight(task,{...context,sessionValid:1}).eligible,false);
  assert.equal(preflight({...task,requestedBy:'negresco'},context).reason,'CTO_ROUTING_REQUIRED');
  assert.equal(preflight(null,null).eligible,false);
});
test('invalid scopes and sensitive execution requests fail closed',()=>{
  for(const scopes of [[],null,['transactions.read','transactions.read'],[1],['']])
    assert.equal(preflight({...task,scopes},context).reason,'INVALID_SCOPES');
  for(const s of ['payment.execute','investment.execute','crypto.keys.read','audit.disable'])
    assert.equal(preflight({...task,targetAgent:'pix',scopes:[s]},{...context,grantedScopes:[s]}).eligible,false);
});
