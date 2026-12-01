import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademyProgress as create,submitAcademyAnswer as answer} from '../packages/contracts/src/financial-academy-v1.mjs';
import {createAppliedAcademy as start,readAppliedAcademy as read,readAppliedChallenge as challenge,submitAppliedChallenge as submit} from '../packages/contracts/src/financial-academy-applied-v2.mjs';
const date='2027-01-20';
const base=()=>{let s=create();for(const [questionId,optionIndex] of [['budget_balance',0],['budget_reserve',1]])s=answer(s,{expectedRevision:s.revision,questionId,optionIndex}).state;return s;};
const solve=(b,s,answerCents,day=date)=>submit(b,s,{caseId:'cash',date:day,answerCents,expectedRevision:s.revision});
test('applied curriculum unlocks only completed foundational lessons',()=>{
  assert.equal(read(create(),start(),date).nextCaseId,null);
  assert.equal(read(base(),start(),date).nextCaseId,'cash');
  assert.throws(()=>challenge(base(),start(),'credit',date),RangeError);
});
test('numeric challenges increase difficulty and change values without exposing answers',()=>{
  const b=base(),s=start(),q=challenge(b,s,'cash',date);
  assert.equal(q.difficulty,1);assert.equal(Object.hasOwn(q,'answer'),false);
  const a=solve(b,s,40000);assert.equal(a.correct,true);assert.equal(a.earnedXp,20);
  const q2=challenge(b,a.state,'cash',date);assert.equal(q2.difficulty,2);
  assert.equal(q2.prompt===q.prompt,false);
  const next=solve(b,a.state,35000);assert.equal(next.correct,true);assert.equal(next.progress.appliedXp,40);
});
test('wrong answer reduces difficulty and schedules review next day',()=>{
  const b=base(),a=solve(b,start(),40000),w=solve(b,a.state,1);
  assert.equal(w.correct,false);assert.equal(w.earnedXp,0);
  assert.equal(w.progress.items[0].difficulty,1);
  assert.equal(w.progress.items[0].dueOn,'2027-01-21');
  assert.equal(read(b,w.state,'2027-01-21').items[0].reviewDue,true);
  assert.equal(solve(b,w.state,50000,'2027-01-21').earnedXp,0);
});
test('three mastered levels cap per-case XP and schedule longer review',()=>{
  const b=base();let s=start();for(const n of [40000,35000,30000])s=solve(b,s,n).state;
  assert.equal(read(b,s,date).appliedXp,60);
  assert.equal(read(b,s,date).items[0].dueOn,'2027-02-03');
  assert.equal(solve(b,s,35000).earnedXp,0);
});
test('invalid cents, revision, dates and unknown cases are rejected',()=>{
  const b=base(),s=start();
  for(const patch of [{answerCents:1.5},{expectedRevision:2},{date:'2027-02-29'},{caseId:'unknown'}])
    assert.throws(()=>submit(b,s,{caseId:'cash',date,answerCents:40000,expectedRevision:0,...patch}),RangeError);
});
test('replay rejects forged counters and detaches prior state',()=>{
  const b=base(),s=solve(b,start(),40000).state,before=JSON.stringify(s);
  assert.throws(()=>read(b,{...s,revision:99},date),RangeError);
  assert.throws(()=>solve(b,s,35000,'2027-01-19'),RangeError);
  const next=solve(b,s,35000);next.state.attempts[0].answerCents=0;
  assert.equal(JSON.stringify(s),before);assert.equal(next.progress.financialActionExecuted,false);
});
