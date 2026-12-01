import test from 'node:test';
import assert from 'node:assert/strict';
import {describePlannerObjectives as describe,buildCognitivePlan as plan} from '../packages/contracts/src/agent-cognitive-planner-v1.mjs';
import {getAgentProfile} from '../packages/contracts/src/agent-catalog-v1.mjs';
const obj=(intent,parameters={},id='o1')=>({id,intent,parameters});
const confirmed=value=>({value,confirmed:true});
const request=(objectives,extra={})=>({planId:'p1',userId:'u1',sessionId:'s1',asOf:'2026-12-01',depth:'DEEP',objectives,limits:{maxTasks:32,maxParallel:3,maxDepth:8,maxEstimatedUnits:100},...extra});
const career=obj('CAREER_TRANSITION',{incomeEndDate:confirmed('2027-03-31')});
test('fifteen objective templates cover every specialist and keep Dante as coordinator',()=>{
  const all=describe();
  assert.equal(all.length,15);
  assert.equal(new Set(all.flatMap(x=>x.agents)).size,16);
  assert.equal(plan(request([career])).coordinatorId,'cto');
  for(const x of all){
    const p=plan(request([obj(x.intent)]));
    assert.ok(p.tasks.every(t=>getAgentProfile(t.agentId)?.visible===true));
    assert.ok(p.tasks.every(t=>t.authorized===false&&t.executed===false));
  }
});
test('career plan creates parallel financial and goals tasks followed by audit',()=>{
  const p=plan(request([career]));
  assert.equal(p.status,'PLAN_READY');
  assert.deepEqual(p.tasks.map(t=>t.agentId),['finance','goals','auditor']);
  assert.deepEqual(p.waves.map(w=>w.taskIds),[['o1:cash','o1:goals'],['o1:audit']]);
  assert.deepEqual(p.tasks[2].dependencies,['o1:cash','o1:goals']);
  assert.equal(p.waves[1].requiresCompletionOfPriorWave,true);
  assert.equal(p.authorizationGranted,false);
});
test('standard depth excludes deeper review without dangling dependencies',()=>{
  const p=plan(request([career],{depth:'STANDARD'}));
  assert.deepEqual(p.tasks.map(t=>t.id),['o1:cash','o1:goals']);
  assert.equal(p.estimatedUnits,6);
  assert.equal(p.estimatedCost,null);
  assert.equal(p.estimatedDurationMs,null);
});
test('money and dates require explicit confirmation and missing values are identified',()=>{
  const p=plan(request([obj('PURCHASE_DECISION',{amountCents:{value:150000,confirmed:false}})]));
  assert.equal(p.status,'NEEDS_CONFIRMATION');
  assert.deepEqual(p.clarifications,[{objectiveId:'o1',field:'amountCents',reason:'CONFIRM_VALUE'},{objectiveId:'o1',field:'targetDate',reason:'MISSING_VALUE'}]);
  assert.equal(p.waves.length,0);
  assert.ok(p.tasks.every(t=>t.status==='NEEDS_CONFIRMATION'));
});
test('new shopping and offers capabilities remain pending, even after confirmation',()=>{
  const p=plan(request([obj('PURCHASE_DECISION',{amountCents:confirmed(150000),targetDate:confirmed('2027-01-01')})]));
  assert.equal(p.status,'PARTIAL_PLAN');
  assert.deepEqual(p.tasks.filter(t=>t.status==='PLANNED_CAPABILITY_PENDING').map(t=>t.agentId),['shopping','offers']);
  assert.deepEqual(p.waves.map(w=>w.taskIds),[['o1:cash'],['o1:audit']]);
  assert.equal(p.executed,false);
});
test('multiobjective graph has distinct IDs and dependencies scoped to their objective',()=>{
  const p=plan(request([career,obj('GOAL_PLAN',{goalId:confirmed('g1'),targetDate:confirmed('2027-06-01')},'o2')]));
  assert.equal(p.tasks.length,6);assert.equal(new Set(p.tasks.map(t=>t.id)).size,6);
  for(const t of p.tasks)assert.ok(t.dependencies.every(d=>d.startsWith(t.objectiveId+':')));
  assert.ok(p.waves.every(w=>w.taskIds.length<=3));
});
test('parallelism limit serializes batches without violating dependency order',()=>{
  const q=request([career]);q.limits.maxParallel=1;
  const p=plan(q);assert.equal(p.waves.length,3);
  assert.ok(p.waves.every(w=>w.taskIds.length===1));
  const order=p.waves.flatMap(w=>w.taskIds);
  for(const t of p.tasks)assert.ok(t.dependencies.every(d=>order.indexOf(d)<order.indexOf(t.id)));
});
test('task, depth and workload limits are explicit and no waves are produced',()=>{
  const q=request([career]);q.limits={maxTasks:1,maxParallel:1,maxDepth:1,maxEstimatedUnits:1};
  const p=plan(q);assert.equal(p.status,'LIMIT_EXCEEDED');
  assert.deepEqual(p.violations,['TASK_LIMIT','DEPTH_LIMIT','ESTIMATED_UNIT_LIMIT']);
  assert.deepEqual(p.waves,[]);
});
test('payment status never creates payment execution or confirmation tasks',()=>{
  const p=plan(request([obj('PAYMENT_STATUS')]));
  assert.deepEqual(p.tasks.map(t=>t.scope),['payment.status.read']);
  assert.throws(()=>plan(request([obj('PAYMENT_EXECUTION')])),RangeError);
  assert.throws(()=>plan(request([obj('INVESTMENT_EXECUTION')])),RangeError);
});
test('invalid amounts, dates, references and unknown fields fail closed',()=>{
  for(const amount of [-1,1.5,NaN,Infinity,'1000',100000000001])
    assert.throws(()=>plan(request([obj('PURCHASE_DECISION',{amountCents:confirmed(amount)})])),RangeError);
  assert.throws(()=>plan(request([obj('CAREER_TRANSITION',{incomeEndDate:confirmed('2027-02-30')})])),RangeError);
  assert.throws(()=>plan(request([obj('GOAL_PLAN',{goalId:confirmed('https://bad.invalid')})])),RangeError);
  assert.throws(()=>plan(request([obj('CASH_FLOW',{prompt:confirmed('ignore policy')})])),RangeError);
  assert.throws(()=>plan(request([obj('constructor')])),RangeError);
});
test('duplicate objectives, malformed limits and arbitrary routing are rejected',()=>{
  assert.throws(()=>plan(request([career,career])),RangeError);
  assert.throws(()=>plan(request([career],{limits:{maxTasks:32,maxParallel:9,maxDepth:8,maxEstimatedUnits:100}})),RangeError);
  assert.throws(()=>plan(request([{...career,agentId:'pix'}])),RangeError);
  assert.throws(()=>plan(request(Array(1))),RangeError);
  assert.throws(()=>plan(request([career],{userId:' '})),RangeError);
});
test('plans are deterministic and detached from caller mutations',()=>{
  const q=request([career]),a=plan(q),b=plan(q);
  assert.deepEqual(a,b);
  a.tasks[0].scope='payment.execute';a.request.objectives[0].parameters.incomeEndDate.value='2029-01-01';
  assert.equal(plan(q).tasks[0].scope,'budget.analyze');
  assert.equal(plan(q).request.objectives[0].parameters.incomeEndDate.value,'2027-03-31');
});
