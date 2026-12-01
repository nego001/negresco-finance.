import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createTaskNegotiation as create,changeTaskNegotiation as change,readTaskNegotiation as read} from '../packages/contracts/src/agent-task-negotiation-v1.mjs';
const user='u1',day='2026-12-01',t0=Date.parse(day+'T00:00:00Z');
const ctx=changeAgentContext(createAgentContext(user,day),user,{action:'OPEN',expectedRevision:0,date:day,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','goals','auditor','shopping','negresco'],openedOn:day,validThrough:'2026-12-03'}});
const req={planId:'p1',userId:user,sessionId:'s1',asOf:day,depth:'DEEP',objectives:[{id:'o1',intent:'CAREER_TRANSITION',parameters:{incomeEndDate:{value:'2027-03-31',confirmed:true}}}],limits:{maxTasks:32,maxParallel:3,maxDepth:8,maxEstimatedUnits:100}};
const policy={maxRounds:3,maxOpen:3,maxPerAgent:2,maxUnits:12,maxDurationMs:10000};
const make=(p={},q=req)=>create(q,ctx,1,{...policy,...p},t0);
const ev=(s,action,actor,fields={},offset=s.revision*10+1)=>change(s,user,ctx,{expectedRevision:s.revision,event:{action,actor,eventId:'e'+s.revision,at:t0+offset,...fields}});
const offer=(s,taskId='o1:cash',offerId='f'+s.revision,units=3,dueAt=t0+5000)=>ev(s,'OFFER','cto',{taskId,offerId,units,dueAt});
const accept=(s,actor='finance',taskId='o1:cash',offerId='f0')=>ev(s,'ACCEPT',actor,{taskId,offerId});
const view=(s,actor='cto',offset=s.events.length?s.events.at(-1).at-t0:0)=>read(s,user,ctx,actor,t0+offset);
const row=(s,taskId='o1:cash')=>view(s).tasks.find(t=>t.taskId===taskId);
test('offers preserve planned specialist, scope and advisory status',()=>{
 const s=offer(make());const r=row(s);assert.equal(r.agentId,'finance');assert.equal(r.scope,'budget.analyze');assert.equal(r.status,'OFFERED');assert.equal(view(s).reservedUnits,3);
 assert.equal(view(s).dispatched,false);assert.equal(view(s).authorizationGranted,false);
});
test('specialist may accept the coordinator proposal and receives no new authority',()=>{
 const s=accept(offer(make()));assert.equal(row(s).status,'ACCEPTED');assert.deepEqual(view(s).negotiatedCandidateIds,['o1:cash']);assert.equal(view(s).dependenciesExecuted,false);
 assert.equal(view(s,'finance').tasks.length,1);assert.deepEqual(view(s,'finance').negotiatedCandidateIds,[]);
});
test('counteroffers require reciprocal acceptance and replace reserved units',()=>{
 let s=offer(make());s=ev(s,'COUNTER','finance',{taskId:'o1:cash',priorOfferId:'f0',offerId:'f1',units:5,dueAt:t0+6000,reason:'NEED_MORE_TIME'});
 assert.equal(view(s).reservedUnits,5);assert.equal(row(s).rounds,2);
 assert.throws(()=>accept(s,'finance','o1:cash','f1'),RangeError);
 assert.throws(()=>accept(s,'cto','o1:cash','f0'),RangeError);
 s=accept(s,'cto','o1:cash','f1');assert.equal(row(s).acceptedBy,'cto');
});
test('coordinator can revise counteroffer but cannot self accept',()=>{
 let s=offer(make());s=ev(s,'COUNTER','finance',{taskId:'o1:cash',priorOfferId:'f0',offerId:'f1',units:4,dueAt:t0+6000,reason:'NEED_MORE_EFFORT'});
 s=ev(s,'COUNTER','cto',{taskId:'o1:cash',priorOfferId:'f1',offerId:'f2',units:3,dueAt:t0+7000,reason:'PRIORITY_CHANGED'});
 assert.throws(()=>accept(s,'cto','o1:cash','f2'),RangeError);
 assert.equal(row(accept(s,'finance','o1:cash','f2')).status,'ACCEPTED');
});
test('decline or withdrawal releases reservation without overriding the refusal',()=>{
 let s=offer(make());assert.throws(()=>ev(s,'DECLINE','cto',{taskId:'o1:cash',offerId:'f0',reason:'CAPACITY'}),RangeError);
 s=ev(s,'DECLINE','finance',{taskId:'o1:cash',offerId:'f0',reason:'NEED_INPUT'});
 assert.equal(row(s).status,'DECLINED');assert.equal(view(s).reservedUnits,0);assert.throws(()=>offer(s),RangeError);
 const w=ev(offer(make()),'WITHDRAW','cto',{taskId:'o1:cash',offerId:'f0',reason:'USER_REQUEST'});assert.equal(row(w).status,'WITHDRAWN');
});
test('budget, open offer and specialist capacity apply to pending and accepted reservations',()=>{
 let s=offer(make({maxUnits:5}));assert.throws(()=>offer(s,'o1:goals'),RangeError);
 s=accept(s);assert.throws(()=>offer(s,'o1:goals'),RangeError);
 const a=offer(make({maxOpen:1}));assert.throws(()=>offer(a,'o1:goals'),RangeError);
 const q={...req,objectives:[...req.objectives,{...req.objectives[0],id:'o2'}]};
 const b=offer(make({maxPerAgent:1},q));assert.throws(()=>offer(b,'o2:cash'),RangeError);
});
test('deadline expiry releases capacity and prevents late acceptance',()=>{
 const s=offer(make(), 'o1:cash','f0',3,t0+100);
 assert.equal(view(s,'cto',100).tasks[0].status,'EXPIRED');assert.equal(view(s,'cto',100).reservedUnits,0);
 assert.throws(()=>ev(s,'ACCEPT','finance',{taskId:'o1:cash',offerId:'f0'},100),RangeError);
 assert.equal(view(s,'cto',10000).status,'EXPIRED');
});
test('offer IDs, rounds, unchanged counteroffers and stale revisions are rejected',()=>{
 const s=offer(make({maxRounds:1}));assert.throws(()=>ev(s,'COUNTER','finance',{taskId:'o1:cash',priorOfferId:'f0',offerId:'f1',units:4,dueAt:t0+6000,reason:'NEED_MORE_TIME'}),RangeError);
 const a=offer(make());assert.throws(()=>offer(a,'o1:goals','f0'),RangeError);
 assert.throws(()=>ev(a,'COUNTER','finance',{taskId:'o1:cash',priorOfferId:'f0',offerId:'f1',units:3,dueAt:t0+5000,reason:'NEED_MORE_TIME'}),RangeError);
 assert.throws(()=>change(a,user,ctx,{expectedRevision:0,event:{action:'TICK',actor:'cto',eventId:'x',at:t0+20}}),RangeError);
});
test('unconfirmed, over-limit and planned-only tasks cannot be negotiated',()=>{
 const q={...req,objectives:[{id:'o1',intent:'PURCHASE_DECISION',parameters:{amountCents:{value:10000,confirmed:true},targetDate:{value:'2027-01-01',confirmed:true}}}]};
 const s=make({},q);assert.equal(row(s,'o1:compare').status,'BLOCKED');assert.throws(()=>offer(s,'o1:compare'),RangeError);
 const unconfirmed={...q,objectives:[{...q.objectives[0],parameters:{}}]};assert.throws(()=>offer(make({},unconfirmed)),RangeError);
 const limited={...req,limits:{...req.limits,maxTasks:1}};assert.throws(()=>offer(make({},limited)),RangeError);
});
test('dependency negotiation is not execution; downstream candidate requires prerequisite agreements',()=>{
 let s=offer(make(),'o1:audit','audit',2);s=accept(s,'auditor','o1:audit','audit');
 assert.deepEqual(view(s).negotiatedCandidateIds,[]);
 s=offer(s,'o1:cash','cash');s=accept(s,'finance','o1:cash','cash');
 s=offer(s,'o1:goals','goals');s=accept(s,'goals','o1:goals','goals');
 assert.deepEqual(view(s).negotiatedCandidateIds,['o1:cash','o1:goals','o1:audit']);assert.equal(view(s).dependenciesExecuted,false);
});
test('scope alteration, third party acceptance and unknown tasks fail closed',()=>{
 const s=offer(make());
 assert.throws(()=>accept(s,'goals'),RangeError);
 assert.throws(()=>ev(make(),'OFFER','finance',{taskId:'o1:cash',offerId:'x',units:3,dueAt:t0+5000}),RangeError);
 assert.throws(()=>ev(make(),'OFFER','cto',{taskId:'o1:cash',offerId:'x',units:3,dueAt:t0+5000,scope:'payment.prepare'}),RangeError);
 assert.throws(()=>offer(make(),'o1:missing'),RangeError);
});
test('revoked session and foreign owner block reads and changes',()=>{
 const s=offer(make());const closed=changeAgentContext(ctx,user,{action:'CLOSE',expectedRevision:1,date:day,sessionId:'s1'});
 assert.throws(()=>read(s,user,closed,'cto',t0+20),RangeError);assert.throws(()=>read(s,'other',ctx,'cto',t0+20),RangeError);
 assert.throws(()=>change(s,user,closed,{expectedRevision:1,event:{action:'TICK',actor:'cto',eventId:'new',at:t0+20}}),RangeError);
 assert.throws(()=>view(s,'guardian'),RangeError);
});
test('replay rejects malformed history and returned views are detached',()=>{
 const s=offer(make());const v=view(s);v.tasks[0].units=999;assert.equal(row(s).units,3);
 assert.deepEqual(view(s),view(s));assert.throws(()=>view({...s,events:[{...s.events[0],actor:'finance'}]}),RangeError);
 assert.throws(()=>view({...s,events:[...s.events,...s.events],revision:2}),RangeError);
});

test('transitive prerequisite agreements are required even when immediate prerequisite accepted',()=>{
 const q={...req,objectives:[{id:'o1',intent:'GOAL_PLAN',parameters:{goalId:{value:'study',confirmed:true},targetDate:{value:'2027-06-01',confirmed:true}}}]};
 let s=offer(make({},q),'o1:goals','g1');s=accept(s,'goals','o1:goals','g1');
 s=offer(s,'o1:audit','a1',2);s=accept(s,'auditor','o1:audit','a1');
 assert.deepEqual(view(s).negotiatedCandidateIds,[]);
 s=offer(s,'o1:cash','c1');s=accept(s,'finance','o1:cash','c1');
 assert.deepEqual(view(s).negotiatedCandidateIds,['o1:cash','o1:goals','o1:audit']);
});
