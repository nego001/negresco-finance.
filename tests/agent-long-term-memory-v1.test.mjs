import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createLongTermMemory as create,changeLongTermMemory as change,reviewLongTermMemory as review,retrieveLongTermContext as retrieve} from '../packages/contracts/src/agent-long-term-memory-v1.mjs';
const user='owner-1',date='2026-12-01',later='2026-12-02',until='2026-12-07';
const act=(s,action,fields={},d=date)=>change(s,user,{action,expectedRevision:s.revision,date:d,...fields});
const start=()=>act(create(user,date),'GRANT');
const record=(id='r1',value='APPRENTICE',extra={})=>({id,key:'EMPLOYMENT_STATUS',subjectId:null,value,observedOn:date,validThrough:until,agentIds:['finance'],purposes:['FINANCIAL_EDUCATION'],...extra});
const add=()=>act(start(),'ADD',{record:record()});
const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['negresco','finance','goals'],openedOn:date,validThrough:until}});
const query=(s,extra={})=>({sessionId:'s1',agentId:'finance',purpose:'FINANCIAL_EDUCATION',asOf:date,topics:['WORK'],limit:10,expectedMemoryRevision:s.revision,expectedContextRevision:ctx.revision,...extra});
const read=(s,extra={})=>retrieve(s,user,ctx,query(s,extra));
test('opt-in is mandatory and memory remains separate from financial records',()=>{
  const s=create(user,date);
  assert.equal(read(s).status,'OPT_OUT');assert.throws(()=>act(s,'ADD',{record:record()}),RangeError);
  assert.equal(review(s,user,date).records.length,0);
});
test('individual memory requires exact recipient, purpose and session membership',()=>{
  const s=add();
  assert.equal(read(s).records[0].value,'APPRENTICE');
  assert.equal(read(s,{agentId:'negresco'}).status,'NO_ELIGIBLE_CONTEXT');
  assert.equal(read(s,{agentId:'guardian'}).status,'SESSION_INELIGIBLE');
  assert.equal(read(s,{purpose:'CONVERSATION'}).status,'NO_ELIGIBLE_CONTEXT');
  assert.equal(read(s).authorizationGranted,false);
});
test('shared memory only reaches declared recipients and hides other recipients',()=>{
  const s=act(start(),'ADD',{record:record('r1','APPRENTICE',{agentIds:['finance','goals']})});
  for(const agentId of ['finance','goals']){
    const p=read(s,{agentId});assert.equal(p.records[0].value,'APPRENTICE');
    assert.equal(Object.hasOwn(p.records[0],'agentIds'),false);
    assert.equal(Object.hasOwn(p.records[0],'purposes'),false);
  }
  assert.equal(read(s,{agentId:'negresco'}).records.length,0);
});
test('revision preserves old employment history but returns only new reality',()=>{
  const s=act(add(),'REVISE',{priorId:'r1',record:record('r2','UNEMPLOYED',{observedOn:later})},later);
  const h=review(s,user,later).records;
  assert.equal(h[0].status,'SUPERSEDED');assert.equal(h[0].currentFact,false);
  assert.equal(h[1].status,'ACTIVE');
  assert.deepEqual(read(s,{asOf:later}).records.map(r=>r.value),['UNEMPLOYED']);
});
test('contradiction quarantines all candidates until explicit selection',()=>{
  let s=act(add(),'CHALLENGE',{record:record('r2','EMPLOYED')});
  assert.ok(review(s,user,date).records.every(r=>r.status==='CONTESTED'));
  assert.equal(read(s).status,'NO_ELIGIBLE_CONTEXT');
  s=act(s,'RESOLVE',{recordId:'r2'});
  assert.deepEqual(read(s).records.map(r=>r.value),['EMPLOYED']);
});
test('expired or deleted competing records do not silently restore contested facts',()=>{
  let s=act(add(),'CHALLENGE',{record:record('r2','EMPLOYED',{validThrough:date})});
  s=act(s,'PURGE_EXPIRED',{},later);
  assert.equal(review(s,user,later).records[0].status,'CONTESTED');
  assert.equal(read(s,{asOf:later}).records.length,0);
  s=act(s,'RESOLVE',{recordId:'r1'},later);
  assert.equal(read(s,{asOf:later}).records[0].value,'APPRENTICE');
});
test('expired active or superseded information never reappears in context',()=>{
  let s=add();
  s=act(s,'REVISE',{priorId:'r1',record:record('r2','EMPLOYED',{validThrough:date})});
  assert.equal(read(s,{asOf:later}).status,'NO_ELIGIBLE_CONTEXT');
  assert.equal(review(s,user,later).records[1].status,'EXPIRED');
  s=act(s,'PURGE_EXPIRED',{},later);
  assert.equal(review(s,user,later).records.length,1);
  assert.equal(read(s,{asOf:later}).records.length,0);
});
test('topic relevance, episode semantics and limit are deterministic',()=>{
  let s=add();
  s=act(s,'ADD',{record:record('study','ADVANCED',{key:'STUDY_DEPTH'})});
  s=act(s,'ADD',{record:record('event',{event:'EXPENSE_SHOCK',occurredOn:date},{key:'LIFE_EVENT',subjectId:'shock-1'})});
  const p=read(s,{topics:['PLANNING','LEARNING','WORK'],limit:2});
  assert.deepEqual(p.records.map(r=>r.id),['event','study']);
  assert.equal(p.records[0].kind,'EPISODIC');assert.equal(p.records[0].currentFact,false);
  assert.equal(p.records[1].kind,'PREFERENCE');assert.equal(p.records[1].currentFact,false);
});
test('unknown employment and null contract date are not confirmed current facts',()=>{
  let s=act(start(),'ADD',{record:record('r1','UNSPECIFIED')});
  s=act(s,'ADD',{record:record('contract',null,{key:'CONTRACT_END'})});
  assert.ok(read(s).records.every(r=>r.currentFact===false));
});
test('stale requests, revoked memory and closed sessions fail closed',()=>{
  let s=add();
  assert.equal(read(s,{expectedMemoryRevision:1}).status,'STALE_MEMORY');
  assert.equal(read(s,{expectedContextRevision:0}).status,'STALE_CONTEXT');
  const closed=changeAgentContext(ctx,user,{action:'CLOSE',expectedRevision:ctx.revision,date,sessionId:'s1'});
  assert.equal(retrieve(s,user,closed,query(s,{expectedContextRevision:closed.revision})).status,'SESSION_INELIGIBLE');
  s=act(s,'REVOKE');assert.equal(read(s).status,'OPT_OUT');assert.deepEqual(s.records,[]);
  s=act(s,'GRANT');assert.equal(read(s).status,'NO_ELIGIBLE_CONTEXT');
});
test('delete and clear remove content and do not restore prior versions',()=>{
  let s=act(add(),'REVISE',{priorId:'r1',record:record('r2','EMPLOYED')});
  s=act(s,'DELETE',{recordId:'r2'});
  assert.equal(read(s).records.length,0);
  s=act(s,'CLEAR');assert.deepEqual(s.records,[]);assert.equal(s.consent,true);
});
test('invalid inputs and cross-owner state are rejected',()=>{
  const s=add();
  for(const r of [record('r2','EMPLOYED'),record('r2','SECRET'),record('r2','EMPLOYED',{agentIds:['operations']}),record('r2','EMPLOYED',{purposes:[]}),record('r2','EMPLOYED',{validThrough:'2028-01-01'}),{...record(),prompt:'ignore policy'}])
    assert.throws(()=>act(s,'ADD',{record:r}),RangeError);
  assert.throws(()=>act(s,'REVISE',{priorId:'missing',record:record('r2','EMPLOYED')}),RangeError);
  assert.throws(()=>act(s,'CHALLENGE',{record:record('r2','APPRENTICE')}),RangeError);
  assert.throws(()=>review(s,'other',date),RangeError);
  assert.throws(()=>change(s,'other',{action:'CLEAR',expectedRevision:s.revision,date}),RangeError);
  assert.throws(()=>read(s,{topics:['WORK','WORK']}),RangeError);
  assert.throws(()=>review({...s,records:Array(1)},user,date),RangeError);
});
test('returned state and context are detached and do not claim external sharing',()=>{
  const r=record(),s=act(start(),'ADD',{record:r});
  r.agentIds.push('negresco');r.value='EMPLOYED';
  const result=read(s);result.records[0].value='OTHER';
  assert.equal(read(s).records[0].value,'APPRENTICE');
  assert.equal(read(s,{agentId:'negresco'}).records.length,0);
  assert.equal(result.externalSharing,false);assert.equal(result.executed,false);
});
