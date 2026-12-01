import test from 'node:test';
import assert from 'node:assert/strict';
import {createOrchestration as create,changeOrchestration as change,readOrchestration as read} from '../packages/contracts/src/agent-orchestrator-v1.mjs';
const owner='u1',versions={context:1,longTerm:2,financial:3};
const q={planId:'p1',userId:owner,sessionId:'s1',asOf:'2026-12-01',depth:'DEEP',objectives:[{id:'o1',intent:'CAREER_TRANSITION',parameters:{incomeEndDate:{value:'2027-03-31',confirmed:true}}}],limits:{maxTasks:32,maxParallel:2,maxDepth:8,maxEstimatedUnits:100}};
const policy={maxAttempts:2,maxAttemptMs:1000,maxRunMs:10000,maxLifetimeUnits:30};
const make=(p=policy,request=q)=>create(request,versions,p,0);
const act=(s,action,fields={},at=s.revision*10+1)=>change(s,owner,{expectedRevision:s.revision,event:{action,eventId:'e'+s.revision,at,...fields}});
const start=(s,taskId='o1:cash',attemptId='a'+s.revision,at)=>act(s,'START',{taskId,attemptId,versions},at);
const report=(s,taskId='o1:cash',attemptId='a0',outcome='SUCCESS',failure=null,at)=>act(s,'REPORT',{taskId,attemptId,outcome,failure,evidenceId:outcome==='SUCCESS'?'r'+s.revision:null,versions},at);
const view=(s,at=s.events.at(-1)?.at??0)=>read(s,owner,at);
test('initial plan exposes only dependency-ready tasks and no claimed execution',()=>{
 const p=view(make());assert.deepEqual(p.readyTaskIds,['o1:cash','o1:goals']);
 assert.equal(p.progress.verifiedSuccess,0);assert.equal(p.executed,false);assert.equal(p.authorizationGranted,false);
 assert.equal(p.tasks[2].status,'WAITING');
});
test('parallel attempts unlock audit only after both success reports',()=>{
 let s=start(make());s=start(s,'o1:goals','a1');
 assert.deepEqual(view(s).readyTaskIds,[]);
 s=report(s);assert.equal(view(s).tasks[2].status,'WAITING');
 s=report(s,'o1:goals','a1');assert.deepEqual(view(s).readyTaskIds,['o1:audit']);
 s=start(s,'o1:audit','a4');s=report(s,'o1:audit','a4');
 const p=view(s);assert.equal(p.status,'ALL_RESULTS_REPORTED');assert.equal(p.progress.reportedSuccess,3);assert.equal(p.progress.verifiedSuccess,0);
 assert.ok(p.tasks.every(t=>t.evidenceVerified===false));
});
test('failed dependency blocks dependent work without fabricating success',()=>{
 let s=start(make());s=report(s,'o1:cash','a0','FAILURE','INVALID_INPUT');
 assert.equal(view(s).tasks[2].status,'DEPENDENCY_FAILED');
 assert.throws(()=>start(s,'o1:audit'),RangeError);
});
test('transient failures allow bounded retries with unique attempt ids',()=>{
 let s=start(make());s=report(s,'o1:cash','a0','FAILURE','TRANSIENT');
 assert.equal(view(s).tasks[0].status,'RETRY_PENDING');
 assert.throws(()=>start(s,'o1:cash','a0'),RangeError);
 s=start(s,'o1:cash','a2');
 assert.throws(()=>report(s,'o1:cash','a0'),RangeError);
 s=report(s,'o1:cash','a2','FAILURE','TRANSIENT');
 assert.equal(view(s).tasks[0].status,'FAILED');assert.throws(()=>start(s),RangeError);
});
test('timeouts are derived from observation time and stale reports are rejected',()=>{
 let s=start(make(), 'o1:cash','a0',10);
 assert.equal(view(s,1010).tasks[0].status,'RETRY_PENDING');
 assert.throws(()=>report(s,'o1:cash','a0','SUCCESS',null,1010),RangeError);
 s=act(s,'TICK',{},1010);
 assert.equal(view(s).tasks[0].failure,'TIMEOUT');
 s=start(s,'o1:cash','a2',1011);
 assert.equal(view(s,2011).tasks[0].status,'FAILED');
});
test('pause stops new attempts while allowing pending reports; resume checks versions',()=>{
 let s=start(make());s=act(s,'PAUSE',{reason:'USER_PAUSED'});
 assert.deepEqual(view(s).readyTaskIds,[]);assert.throws(()=>start(s,'o1:goals'),RangeError);
 s=report(s);assert.equal(view(s).status,'PAUSED');
 assert.throws(()=>act(s,'RESUME',{versions:{...versions,longTerm:3}}),RangeError);
 s=act(s,'RESUME',{versions});assert.deepEqual(view(s).readyTaskIds,['o1:goals']);
});
test('cancellation refuses late results and any new attempts',()=>{
 let s=start(make());s=act(s,'CANCEL',{reason:'SESSION_REVOKED'});
 assert.equal(view(s).status,'CANCELLED');assert.equal(view(s).tasks[0].status,'CANCELLED');
 assert.throws(()=>report(s),RangeError);assert.throws(()=>start(s),RangeError);
});
test('changed context invalidates all previous results and in-flight attempts during replan',()=>{
 let s=start(make());s=report(s);s=start(s,'o1:goals','a2');
 const next={...versions,longTerm:3};
 s=act(s,'REPLAN',{request:q,versions:next});
 const p=view(s);assert.equal(p.generation,2);assert.equal(p.progress.reportedSuccess,0);assert.equal(p.usedEstimatedUnits,6);
 assert.throws(()=>report(s,'o1:goals','a2'),RangeError);
 assert.throws(()=>act(s,'START',{taskId:'o1:cash',attemptId:'a0',versions:next}),RangeError);
 assert.throws(()=>start(s),RangeError);
 s=act(s,'START',{taskId:'o1:cash',attemptId:'new1',versions:next});
 assert.equal(view(s).tasks[0].status,'ACTIVE_ATTEMPT');
});
test('replan blocks owner/session changes and revision rollback',()=>{
 const s=make();
 for(const request of [{...q,userId:'u2'},{...q,sessionId:'s2'},{...q,planId:'p2'}])assert.throws(()=>act(s,'REPLAN',{request,versions}),RangeError);
 assert.throws(()=>act(s,'REPLAN',{request:q,versions:{...versions,context:0}}),RangeError);
});
test('lifetime workload and parallel limits apply even after retries or replans',()=>{
 let s=start(make({...policy,maxLifetimeUnits:3}));
 assert.deepEqual(view(s).readyTaskIds,[]);
 assert.throws(()=>start(s,'o1:goals'),RangeError);
 s=report(s);assert.equal(view(s).status,'PARTIAL_OR_BLOCKED');
 const serial={...q,limits:{...q.limits,maxParallel:1}};
 const t=start(make(policy,serial));
 assert.throws(()=>start(t,'o1:goals'),RangeError);
});
test('unconfirmed and pending capabilities cannot be started',()=>{
 const req={...q,objectives:[{id:'o1',intent:'PURCHASE_DECISION',parameters:{amountCents:{value:1000,confirmed:false}}}]};
 const s=make(policy,req);assert.equal(view(s).status,'NEEDS_CONFIRMATION');assert.deepEqual(view(s).readyTaskIds,[]);
 assert.throws(()=>start(s),RangeError);
 const confirmed={...req,objectives:[{id:'o1',intent:'PURCHASE_DECISION',parameters:{amountCents:{value:1000,confirmed:true},targetDate:{value:'2027-01-01',confirmed:true}}}]};
 const p=make(policy,confirmed);assert.throws(()=>start(p,'o1:compare'),RangeError);
});
test('run expiry and revision mismatch are explicit',()=>{
 const s=make();assert.equal(view(s,10000).status,'EXPIRED');
 const t=act(s,'TICK',{},10000);assert.equal(view(t).status,'EXPIRED');
 assert.throws(()=>start(t,'o1:cash','later',10001),RangeError);
 assert.throws(()=>change(s,owner,{expectedRevision:1,event:{action:'TICK',eventId:'e1',at:1}}),RangeError);
});
test('malformed reports, duplicate events and cross-owner state are refused',()=>{
 const s=start(make());
 assert.throws(()=>act(s,'REPORT',{taskId:'o1:cash',attemptId:'a0',outcome:'SUCCESS',evidenceId:null,failure:null,versions}),RangeError);
 assert.throws(()=>act(s,'REPORT',{taskId:'o1:cash',attemptId:'a0',outcome:'SUCCESS',evidenceId:'r1',failure:null,versions:{...versions,context:2}}),RangeError);
 assert.throws(()=>change(s,owner,{expectedRevision:1,event:{action:'TICK',eventId:'e0',at:11}}),RangeError);
 assert.throws(()=>read(s,'u2',1),RangeError);
 assert.throws(()=>read({...s,events:[{...s.events[0],at:-1}]},owner,1),RangeError);
});
test('replayed state is deterministic and read results cannot mutate event log',()=>{
 const s=start(make());const p=view(s);assert.deepEqual(p,view(s));
 p.tasks[0].status='REPORTED_SUCCESS';p.versions.context=99;
 assert.equal(view(s).tasks[0].status,'ACTIVE_ATTEMPT');assert.equal(view(s).versions.context,1);
});
