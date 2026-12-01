import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademyProgress as create,readAcademyProgress as read,readAcademyLesson as lesson,submitAcademyAnswer as answer} from '../packages/contracts/src/financial-academy-v1.mjs';
const submit=(s,questionId,optionIndex)=>answer(s,{expectedRevision:s.revision,questionId,optionIndex});
const finishBudget=()=>{let s=create();s=submit(s,'budget_balance',0).state;return submit(s,'budget_reserve',1).state;};
test('initial curriculum has eight lessons and only budget unlocked',()=>{
  const s=create(),p=read(s);
  assert.equal(p.xp,0);assert.equal(p.totalLessons,8);
  assert.deepEqual(p.lessons.filter(l=>l.status==='AVAILABLE').map(l=>l.id),['budget']);
  assert.equal(p.persisted,false);
  assert.throws(()=>lesson(s,'cards'),RangeError);
});
test('lesson view contains questions without answer key or mutable catalog references',()=>{
  const s=create(),l=lesson(s,'budget');
  assert.equal(l.questions.length,2);
  assert.equal(Object.hasOwn(l.questions[0],'correct'),false);
  l.questions[0].options[0]='modified';
  assert.equal(lesson(s,'budget').questions[0].options[0],'R$ 250');
});
test('wrong answers give feedback and review without XP',()=>{
  const s=create(),r=submit(s,'budget_balance',1);
  assert.equal(r.correct,false);assert.equal(r.earnedXp,0);
  assert.equal(r.correctOptionIndex,0);
  assert.deepEqual(r.progress.reviewQuestionIds,['budget_balance']);
  const fixed=submit(r.state,'budget_balance',0);
  assert.equal(fixed.earnedXp,10);assert.deepEqual(fixed.progress.reviewQuestionIds,[]);
});
test('repeated correct answers never farm XP; later mistakes return to review',()=>{
  const a=submit(create(),'budget_balance',0),b=submit(a.state,'budget_balance',0);
  assert.equal(b.earnedXp,0);assert.equal(b.progress.xp,10);
  const c=submit(b.state,'budget_balance',2);
  assert.equal(c.progress.xp,10);
  assert.deepEqual(c.progress.reviewQuestionIds,['budget_balance']);
  assert.equal(submit(c.state,'budget_balance',0).earnedXp,0);
});
test('lesson completion unlocks both dependent branches and awards achievement once',()=>{
  const s=finishBudget(),p=read(s);
  assert.equal(p.completedLessonCount,1);
  assert.deepEqual(p.lessons.filter(l=>l.status==='AVAILABLE').map(l=>l.id),['cards','goals']);
  assert.deepEqual(p.achievements,['FIRST_LESSON']);
  assert.throws(()=>submit(s,'networth_calc',0),RangeError);
});
test('complete curriculum yields 150 XP, four levels and no financial actions',()=>{
  let s=finishBudget();
  for(const [q,i] of [['cards_limit',2],['cards_installment',0],['interest_total',1],['interest_compound',2],
    ['debt_review',0],['debt_minimum',1],['goals_months',2],['goals_adjust',0],
    ['emergency_target',1],['emergency_access',2],['networth_calc',0],['investments_risk',1],['investments_cost',2]])
    s=submit(s,q,i).state;
  const p=read(s);assert.equal(p.completedLessonCount,8);assert.equal(p.masteredQuestionCount,15);
  assert.equal(p.xp,150);assert.equal(p.level,4);
  assert.deepEqual(p.achievements,['FIRST_LESSON','CURRICULUM_COMPLETE']);
  assert.equal(p.financialActionExecuted,false);
});
test('invalid options, stale revision and extra financial fields fail closed',()=>{
  const s=create();
  for(const command of [{expectedRevision:1,questionId:'budget_balance',optionIndex:0},
    {expectedRevision:0,questionId:'budget_balance',optionIndex:3},
    {expectedRevision:0,questionId:'unknown',optionIndex:0},
    {expectedRevision:0,questionId:'budget_balance',optionIndex:0,amountCents:1000}])
    assert.throws(()=>answer(s,command),RangeError);
});
test('replay rejects forged progress counters and locked historical answers',()=>{
  assert.throws(()=>read({...create(),xp:999}),RangeError);
  assert.throws(()=>read({schemaVersion:1,revision:1,attempts:[{questionId:'cards_limit',optionIndex:2}]}),RangeError);
  assert.throws(()=>read({schemaVersion:1,revision:2,attempts:[]}),RangeError);
});
test('state transitions are deterministic and do not mutate prior attempts',()=>{
  const s=finishBudget(),before=JSON.stringify(s),r=submit(s,'cards_limit',2);
  assert.deepEqual(submit(s,'cards_limit',2),r);
  r.state.attempts[0].optionIndex=2;
  assert.equal(JSON.stringify(s),before);
});
