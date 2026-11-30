import test from 'node:test';
import assert from 'node:assert/strict';
import {projectFinancialProfile as project} from '../packages/contracts/src/financial-profile-v1.mjs';
const fixture=()=>({asOf:'2027-01-15',months:4,profile:{
  consent:true,mode:'APPRENTICE',essentialsComplete:false,
  incomeSources:[
    {id:'contract',kind:'FIXED',startDate:'2027-01-01',endDate:'2027-03-15',estimatedMonthlyCents:80000,payDay:10,
      confirmedPayments:[{date:'2027-02-10',amountCents:75000}]},
    {id:'extra',kind:'EXTRAORDINARY',startDate:'2027-01-01',endDate:null,estimatedMonthlyCents:null,payDay:null,
      confirmedPayments:[{date:'2027-03-05',amountCents:5000}]},
    {id:'freelance',kind:'VARIABLE',startDate:'2027-02-01',endDate:null,estimatedMonthlyCents:null,payDay:null,confirmedPayments:[]}
  ],essentials:[{id:'transport',monthlyCents:15000,dueDay:20,startDate:'2027-01-01',endDate:null}]
}});
test('confirmed income replaces estimates for the same source and month',()=>{
  const r=project(fixture());
  assert.equal(r.confirmedIncomeCents,80000);
  assert.equal(r.estimatedIncomeCents,80000);
  assert.equal(r.months[1].confirmedIncomeCents,75000);
  assert.equal(r.months[1].estimatedIncomeCents,0);
  assert.equal(r.months[2].estimatedIncomeCents,80000);
  assert.equal(r.months[2].confirmedIncomeCents,5000);
});
test('no estimated salary after exact contract end and no retroactive income',()=>{
  const r=project(fixture());
  assert.equal(r.months[0].estimatedIncomeCents,0);
  assert.equal(r.months[3].confirmedIncomeCents,0);
  assert.equal(r.months[3].estimatedIncomeCents,0);
  assert.equal(r.months[3].confirmedMinusKnownEssentialsCents,-15000);
});
test('unknown variable income and incomplete essentials remain explicit',()=>{
  const r=project(fixture());
  assert.deepEqual(r.months[1].unknownSourceIds,['freelance']);
  assert.equal(r.essentialsComplete,false);
  assert.equal(r.essentialCents,60000);
  assert.equal(r.affordability,'NOT_ASSESSED');
});
test('calendar day clamps correctly without changing recurring anchor',()=>{
  const f=fixture();f.asOf='2027-01-01';f.profile.essentials[0].dueDay=31;
  assert.deepEqual(project(f).months.map(m=>m.events.find(e=>e.kind==='ESSENTIAL_EXPENSE').date),
    ['2027-01-31','2027-02-28','2027-03-31','2027-04-30']);
});
test('profile removal yields unknown rather than assuming zero; explicit consent required',()=>{
  const f=fixture();
  assert.equal(project({...f,profile:null}).confirmedIncomeCents,null);
  assert.equal(project({...f,profile:undefined}).status,'PROFILE_NOT_PROVIDED');
  f.profile.consent=false;
  assert.throws(()=>project(f),RangeError);
});
test('confirmed payment outside contract and duplicates fail closed',()=>{
  const f=fixture(),s=f.profile.incomeSources[0];
  s.confirmedPayments.push({date:'2027-04-10',amountCents:75000});
  assert.throws(()=>project(f),RangeError);
  s.confirmedPayments=[{date:'2027-02-10',amountCents:75000},{date:'2027-02-10',amountCents:75000}];
  assert.throws(()=>project(f),RangeError);
});
test('invalid income, recurring extraordinary income and malformed dates fail closed',()=>{
  for(const patch of [{estimatedMonthlyCents:-1},{payDay:32},{endDate:'2027-02-29'},{startDate:'2027-05-01'},{kind:'EXTRAORDINARY'}]){
    const f=fixture();Object.assign(f.profile.incomeSources[0],patch);
    assert.throws(()=>project(f),RangeError);
  }
  assert.throws(()=>project({...fixture(),months:121}),RangeError);
});
test('financial mode alone never creates income or an employment forecast',()=>{
  const f=fixture();f.profile.incomeSources=[];f.profile.mode='EMPLOYEE';
  const r=project(f);
  assert.equal(r.confirmedIncomeCents,0);
  assert.equal(r.estimatedIncomeCents,0);
  assert.equal(r.executed,false);
});
test('source ordering is deterministic and input remains unchanged',()=>{
  const f=fixture(),before=JSON.stringify(f),r=project(f);
  const g={...f,profile:{...f.profile,incomeSources:[...f.profile.incomeSources].reverse()}};
  assert.deepEqual(project(g),r);
  assert.equal(JSON.stringify(f),before);
});
