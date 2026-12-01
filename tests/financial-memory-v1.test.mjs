import test from 'node:test';
import assert from 'node:assert/strict';
import {createFinancialMemory as create,changeFinancialMemory as change,readFinancialMemory as read} from '../packages/contracts/src/financial-memory-v1.mjs';
const day='2027-01-20';
const command=(s,action,fields={},date=day)=>change(s,{action,expectedRevision:s.revision,date,...fields});
const grant=()=>command(create(day),'GRANT');
const pref=(patch={})=>({id:'style',kind:'PREFERENCE',value:{key:'PURCHASE_STYLE',value:'CASH'},updatedOn:day,validThrough:'2027-03-20',...patch});
const goal={id:'study',kind:'GOAL',value:{goalId:'course',priority:1,targetDate:'2027-02-28'},updatedOn:day,validThrough:'2027-03-20'};
const decision={id:'purchase',kind:'DECISION',value:{decision:'DEFER',purpose:'STUDY',amountCents:50000},updatedOn:day,validThrough:'2027-03-20'};
test('defaults to opt out and requires explicit grant before adding context',()=>{
  const s=create(day);
  assert.equal(read(s,day).status,'OPT_OUT');
  assert.throws(()=>command(s,'ADD',{record:pref()}),RangeError);
  assert.equal(grant().consent,true);
});
test('typed preferences, goals and declared decisions are available while valid',()=>{
  let s=grant();
  for(const record of [pref(),goal,decision])s=command(s,'ADD',{record});
  const r=read(s,day);
  assert.deepEqual(r.active.map(x=>x.id),['purchase','study','style']);
  assert.equal(r.persisted,false);
  assert.equal(r.externalSharing,false);
});
test('expiration and past goal deadlines exclude stale context without destroying records',()=>{
  let s=command(grant(),'ADD',{record:goal});s=command(s,'ADD',{record:pref()});
  assert.deepEqual(read(s,'2027-03-01').staleRecordIds,['study']);
  assert.deepEqual(read(s,'2027-03-21').staleRecordIds,['study','style']);
  assert.equal(s.records.length,2);
  assert.equal(read(s,'2027-03-20').active.length,1);
});
test('edits require current revision and fresh declaration',()=>{
  const s=command(grant(),'ADD',{record:pref()});
  const edit=pref({value:{key:'PURCHASE_STYLE',value:'LOWEST_COST'},updatedOn:'2027-01-21'});
  const n=command(s,'EDIT',{record:edit},'2027-01-21');
  assert.equal(read(n,'2027-01-21').active[0].value.value,'LOWEST_COST');
  assert.equal(s.records[0].value.value,'CASH');
  assert.throws(()=>change(n,{action:'DELETE',expectedRevision:s.revision,date:'2027-01-21',id:'style'}),RangeError);
  assert.throws(()=>command(n,'EDIT',{record:pref()},'2027-01-22'),RangeError);
});
test('deletion leaves only content-free audit metadata in returned state',()=>{
  const s=command(grant(),'ADD',{record:decision}),n=command(s,'DELETE',{id:decision.id});
  assert.equal(n.records.length,0);
  assert.equal(n.audit.at(-1).action,'DELETE');
  assert.equal(JSON.stringify(n).includes('50000'),false);
  assert.equal(JSON.stringify(n).includes('purchase'),false);
});
test('clear removes previous records and audit; revoke clears all content and requires new grant',()=>{
  const s=command(grant(),'ADD',{record:pref()}),cleared=command(s,'CLEAR');
  assert.equal(cleared.consent,true);
  assert.equal(cleared.audit.length,1);
  assert.equal(cleared.audit[0].action,'CLEAR');
  const revoked=command(cleared,'REVOKE');
  assert.equal(revoked.consent,false);
  assert.deepEqual(revoked.records,[]);
  assert.deepEqual(revoked.audit,[]);
  assert.throws(()=>command(revoked,'ADD',{record:pref()}),RangeError);
  assert.equal(command(revoked,'GRANT').records.length,0);
});
test('duplicate subjects, unknown fields, arbitrary free text and long validity are rejected',()=>{
  const s=command(grant(),'ADD',{record:pref()});
  for(const record of [pref({id:'other'}),pref({id:'text',value:{key:'PURCHASE_STYLE',value:'arbitrary'}}),
    pref({id:'secret',extra:'secret'}),pref({id:'long',validThrough:'2029-01-01'})])
    assert.throws(()=>command(s,'ADD',{record}),RangeError);
  assert.throws(()=>command(s,'DELETE',{id:'style',extra:true}),RangeError);
});
test('invalid dates, forged opted-out contents and nonmonotonic audit are rejected',()=>{
  assert.throws(()=>create('2027-02-29'),RangeError);
  assert.throws(()=>read({...create(day),records:[pref()]},day),RangeError);
  const s=command(grant(),'ADD',{record:pref()});
  assert.throws(()=>read({...s,audit:[...s.audit].reverse()},day),RangeError);
  assert.throws(()=>read(s,'2027-01-19'),RangeError);
});
test('returned context and state changes are detached from supplied objects',()=>{
  const record=pref(),s=command(grant(),'ADD',{record}),before=JSON.stringify(s);
  record.value.value='CREDIT';
  const r=read(s,day);r.active[0].value.value='CREDIT';r.audit[0].action='CLEAR';
  assert.equal(JSON.stringify(s),before);
  assert.equal(read(s,day).executed,false);
});
