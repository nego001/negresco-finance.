import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext as create,changeAgentContext as change,readAgentContext as read,prepareAgentMemoryContext as prepare} from '../packages/contracts/src/agent-context-v1.mjs';
import {createFinancialMemory,changeFinancialMemory} from '../packages/contracts/src/financial-memory-v1.mjs';
const user='owner-1',date='2026-11-30',until='2026-12-03';
const act=(s,action,fields={},d=date)=>change(s,user,{action,expectedRevision:s.revision,date:d,...fields});
const session=(id='s1',agentIds=['negresco','finance'],mode='TEAM')=>({id,mode,agentIds,openedOn:date,validThrough:until});
const grant=(id='g1',agentId='finance',kinds=['PREFERENCE'])=>({id,sessionId:'s1',agentId,purpose:'FINANCIAL_ANALYSIS',kinds,grantedOn:date,validThrough:until,memoryRevision:4});
const open=()=>act(create(user,date),'OPEN',{session:session()});
const allowed=()=>act(open(),'GRANT',{grant:grant()});
const mem=()=>{
  let m=createFinancialMemory(date);
  m=changeFinancialMemory(m,{action:'GRANT',expectedRevision:m.revision,date});
  for(const record of [
    {id:'p1',kind:'PREFERENCE',value:{key:'PURCHASE_STYLE',value:'LOWEST_COST'},updatedOn:date,validThrough:until},
    {id:'g2',kind:'GOAL',value:{goalId:'goal-1',priority:2,targetDate:'2027-01-31'},updatedOn:date,validThrough:until},
    {id:'p2',kind:'PREFERENCE',value:{key:'RISK_TOLERANCE',value:'CAUTIOUS'},updatedOn:date,validThrough:date}
  ])m=changeFinancialMemory(m,{action:'ADD',expectedRevision:m.revision,date,record});
  return {userId:user,memory:m};
};
const query=(s,m,extra={})=>({sessionId:'s1',agentId:'finance',purpose:'FINANCIAL_ANALYSIS',asOf:date,recordIds:['p1'],expectedContextRevision:s.revision,expectedMemoryRevision:m.memory.revision,...extra});
test('sessions distinguish direct and team membership; no default sharing',()=>{
  const s=open(),m=mem();
  assert.equal(read(s,user,date).sessions[0].mode,'TEAM');
  assert.equal(prepare(s,user,m,query(s,m)).status,'CONSENT_REQUIRED');
  const direct=act(s,'OPEN',{session:session('s2',['negresco'],'DIRECT')});
  assert.equal(read(direct,user,date).sessions.length,2);
});
test('explicit per-agent purpose and kind consent returns only selected records',()=>{
  const s=allowed(),m=mem(),p=prepare(s,user,m,query(s,m));
  assert.equal(p.status,'ELIGIBLE_LOCAL_CONTEXT');
  assert.deepEqual(p.records.map(x=>x.id),['p1']);
  assert.equal(p.records[0].provenance,'USER_DECLARED_FINANCIAL_MEMORY');
  assert.equal(p.authorizationGranted,false);assert.equal(p.externalSharing,false);
});
test('team participants cannot inherit another agent grant',()=>{
  const s=allowed(),m=mem();
  assert.equal(prepare(s,user,m,query(s,m,{agentId:'negresco'})).status,'CONSENT_REQUIRED');
  assert.equal(prepare(s,user,m,query(s,m,{agentId:'guardian'})).status,'SESSION_INELIGIBLE');
  assert.equal(prepare(s,user,m,query(s,m,{purpose:'CONVERSATION'})).status,'CONSENT_REQUIRED');
});
test('out-of-scope or absent record blocks entire requested set',()=>{
  const s=allowed(),m=mem();
  for(const recordIds of [['p1','g2'],['p1','missing']]){
    const p=prepare(s,user,m,query(s,m,{recordIds}));
    assert.equal(p.status,'REQUESTED_CONTEXT_UNAVAILABLE');assert.deepEqual(p.records,[]);
  }
});
test('expiration of records and sessions is explicit and never silently partial',()=>{
  const s=allowed(),m=mem();
  assert.equal(prepare(s,user,m,query(s,m,{asOf:'2026-12-01',recordIds:['p1','p2']})).status,'REQUESTED_CONTEXT_UNAVAILABLE');
  assert.equal(prepare(s,user,m,query(s,m,{asOf:'2026-12-04'})).status,'SESSION_INELIGIBLE');
  assert.equal(read(s,user,'2026-12-04').grants[0].status,'EXPIRED');
});
test('context and financial memory revisions reject outdated requests',()=>{
  const s=allowed(),m=mem();
  assert.equal(prepare(s,user,m,query(s,m,{expectedContextRevision:1})).status,'STALE_CONTEXT');
  assert.equal(prepare(s,user,m,query(s,m,{expectedMemoryRevision:0})).status,'STALE_MEMORY');
  const updated={userId:user,memory:changeFinancialMemory(m.memory,{action:'DELETE',expectedRevision:m.memory.revision,date,id:'p1'})};
  assert.equal(prepare(s,user,updated,query(s,m)).status,'STALE_MEMORY');
});
test('financial memory opt-out remains independent of agent grants',()=>{
  const s=allowed(),m=mem();
  m.memory=changeFinancialMemory(m.memory,{action:'REVOKE',expectedRevision:m.memory.revision,date});
  assert.equal(prepare(s,user,m,query(s,m)).status,'MEMORY_OPT_OUT');
  assert.deepEqual(m.memory.records,[]);
});
test('revocation and closing sessions invalidate references and prevent id reuse',()=>{
  let s=allowed();const m=mem();
  s=act(s,'REVOKE',{grantId:'g1'});
  assert.equal(prepare(s,user,m,query(s,m)).status,'CONSENT_REQUIRED');
  assert.throws(()=>act(s,'GRANT',{grant:grant()}),RangeError);
  s=act(s,'GRANT',{grant:grant('new-g')});
  s=act(s,'CLOSE',{sessionId:'s1'});
  assert.equal(read(s,user,date).grants.length,0);
  assert.throws(()=>act(s,'OPEN',{session:session()}),RangeError);
});
test('owner mismatch denies without reading foreign memory',()=>{
  const s=allowed(),m=mem();
  assert.equal(prepare(s,user,{userId:'other',memory:null},query(s,m)).status,'MEMORY_OWNER_MISMATCH');
  assert.throws(()=>read(s,'other',date),RangeError);
  assert.throws(()=>change(s,'other',{action:'CLEAR',expectedRevision:s.revision,date}),RangeError);
});
test('invalid participants, duration, command fields and grants are rejected',()=>{
  const s=create(user,date);
  for(const x of [session('s1',['operations'],'DIRECT'),session('s1',['finance','finance']),session('s1',['finance']),{...session(),validThrough:'2027-01-01'}])
    assert.throws(()=>act(s,'OPEN',{session:x}),RangeError);
  const o=open();
  for(const g of [grant('g1','guardian'),grant('g1','finance',['SECRET']),{...grant(),validThrough:'2026-12-04'}, {...grant(),scopes:['payment.execute']}])
    assert.throws(()=>act(o,'GRANT',{grant:g}),RangeError);
  assert.throws(()=>act(o,'CLEAR',{userId:'other'}),RangeError);
});
test('clear revokes all sessions and grants without touching financial memory',()=>{
  const m=mem(),s=act(allowed(),'CLEAR');
  assert.deepEqual(s.sessions,[]);assert.deepEqual(s.grants,[]);
  assert.equal(m.memory.records.length,3);assert.equal(prepare(s,user,m,query(s,m)).status,'SESSION_INELIGIBLE');
});
test('result records and consent snapshots are detached from inputs',()=>{
  const s=allowed(),m=mem(),p=prepare(s,user,m,query(s,m));
  p.records[0].value.value='CASH';
  const snapshot=read(s,user,date);snapshot.grants[0].kinds.push('GOAL');
  assert.equal(prepare(s,user,m,query(s,m)).records[0].value.value,'LOWEST_COST');
  assert.equal(prepare(s,user,m,query(s,m,{recordIds:['g2']})).status,'REQUESTED_CONTEXT_UNAVAILABLE');
});

test('old consent cannot reactivate after financial memory revoke and regrant',()=>{
  let s=allowed();const m=mem();
  for(const action of ['REVOKE','GRANT'])m.memory=changeFinancialMemory(m.memory,{action,expectedRevision:m.memory.revision,date});
  m.memory=changeFinancialMemory(m.memory,{action:'ADD',expectedRevision:m.memory.revision,date,record:{id:'p1',kind:'PREFERENCE',value:{key:'PURCHASE_STYLE',value:'CASH'},updatedOn:date,validThrough:until}});
  assert.equal(prepare(s,user,m,query(s,m)).status,'CONSENT_REVIEW_REQUIRED');
  s=act(s,'REVOKE',{grantId:'g1'});
  s=act(s,'GRANT',{grant:{...grant('g-new'),memoryRevision:m.memory.revision}});
  assert.equal(prepare(s,user,m,query(s,m)).records[0].value.value,'CASH');
});
test('edited memory needs renewed sharing consent even with current revision',()=>{
  const s=allowed(),m=mem();
  m.memory=changeFinancialMemory(m.memory,{action:'EDIT',expectedRevision:m.memory.revision,date,record:{id:'p1',kind:'PREFERENCE',value:{key:'PURCHASE_STYLE',value:'CREDIT'},updatedOn:date,validThrough:until}});
  assert.equal(prepare(s,user,m,query(s,m)).status,'CONSENT_REVIEW_REQUIRED');
});
