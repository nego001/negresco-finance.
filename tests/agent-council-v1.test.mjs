import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createAgentCouncil as create,changeAgentCouncil as change,readAgentCouncil as read} from '../packages/contracts/src/agent-council-v1.mjs';
const owner='u1',date='2026-12-01',t0=Date.parse(date+'T00:00:00Z');
const ctx=changeAgentContext(createAgentContext(owner,date),owner,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','goals','auditor','shopping'],openedOn:date,validThrough:'2026-12-02'}});
const cfg={councilId:'c1',sessionId:'s1',contextRevision:1,mode:'EXECUTIVE',participants:['cto','finance','goals','auditor'],agenda:[{id:'cash',topic:'CASH_FLOW',priority:'HIGH',agentIds:['finance','auditor'],quorum:2},{id:'goal',topic:'GOALS',priority:'NORMAL',agentIds:['goals'],quorum:1}],quorum:2,maxRounds:2,maxDurationMs:10000};
const make=(patch={})=>create(owner,ctx,{...cfg,...patch},t0);
const ev=(s,action,actor='cto',fields={},offset=s.revision*10+1)=>change(s,owner,ctx,{expectedRevision:s.revision,event:{action,actor,eventId:'e'+s.revision,at:t0+offset,...fields}});
const view=(s,actor='cto',offset=(s.events.at(-1)?.at??t0)-t0)=>read(s,owner,ctx,actor,t0+offset);
const advance=(s,phase)=>ev(s,'ADVANCE','cto',{phase});
const joined=()=>['finance','goals','auditor'].reduce((s,a)=>ev(s,'JOIN',a),make());
const review=()=>advance(advance(joined(),'EVIDENCE_COLLECTION'),'INDEPENDENT_REVIEW');
const respond=(s,actor,agendaId,disposition='READY',reason=null)=>ev(s,'DISPOSITION',actor,{agendaId,disposition,reason});
const complete=(s=review())=>respond(respond(respond(s,'finance','cash'),'auditor','cash','ABSTAIN','NO_POSITION'),'goals','goal');
test('council begins with invitations, typed agenda and no real attendance or decision claims',()=>{
 const v=view(make());assert.equal(v.phase,'CONVENED');assert.equal(v.round,1);assert.equal(v.attendanceQuorum,false);
 assert.equal(v.ownAttendance,'FACILITATOR');assert.equal(v.opinionsGenerated,false);assert.equal(v.evidenceVerified,false);assert.equal(v.decisionAuthorized,false);
});
test('global quorum and every agenda quorum must be met independently',()=>{
 let s=ev(make(),'JOIN','finance');s=ev(s,'JOIN','auditor');
 assert.equal(view(s).attendanceQuorum,false);assert.throws(()=>advance(s,'EVIDENCE_COLLECTION'),RangeError);
 s=ev(s,'JOIN','goals');assert.equal(view(s).attendanceQuorum,true);assert.equal(view(advance(s,'EVIDENCE_COLLECTION')).phase,'EVIDENCE_COLLECTION');
});
test('declined invitation is respected and facilitator cannot force attendance',()=>{
 const s=ev(make(),'DECLINE','auditor');
 assert.throws(()=>ev(s,'JOIN','auditor'),RangeError);assert.throws(()=>ev(s,'JOIN','cto'),RangeError);
 assert.equal(view(s,'auditor').ownAttendance,'DECLINED');
 assert.equal(view(ev(s,'CLOSE','cto',{outcome:'INCONCLUSIVE'})).phase,'CLOSED');
});
test('phases cannot be skipped or advanced by specialists; invitations lock after convening',()=>{
 const s=joined();assert.throws(()=>advance(s,'SYNTHESIS'),RangeError);
 assert.throws(()=>ev(s,'ADVANCE','finance',{phase:'EVIDENCE_COLLECTION'}),RangeError);
 const c=advance(s,'EVIDENCE_COLLECTION');assert.throws(()=>ev(c,'JOIN','finance'),RangeError);
 assert.throws(()=>respond(c,'finance','cash'),RangeError);
});
test('abstention counts as a response but not a ready disposition',()=>{
 const s=complete(),v=view(s);assert.equal(v.responseQuorum,true);
 assert.equal(v.agenda[0].counts.responded,2);assert.equal(v.agenda[0].counts.ready,1);assert.equal(v.agenda[0].counts.abstained,1);
 const c=ev(advance(advance(s,'CROSS_REVIEW'),'SYNTHESIS'),'CLOSE','cto',{outcome:'PROCEDURE_COMPLETE'});
 assert.equal(view(c).outcome,'PROCEDURE_COMPLETE');assert.equal(view(c).consensusEstablished,false);assert.equal(view(c).authorizationGranted,false);
});
test('missing response quorum prevents cross review, missing data prevents complete closure',()=>{
 let s=respond(review(),'finance','cash');assert.throws(()=>advance(s,'CROSS_REVIEW'),RangeError);
 s=respond(s,'auditor','cash','NEED_DATA','MISSING_EVIDENCE');s=respond(s,'goals','goal');
 s=advance(advance(s,'CROSS_REVIEW'),'SYNTHESIS');
 assert.throws(()=>ev(s,'CLOSE','cto',{outcome:'PROCEDURE_COMPLETE'}),RangeError);
 assert.equal(view(ev(s,'CLOSE','cto',{outcome:'INCONCLUSIVE'})).outcome,'INCONCLUSIVE');
});
test('all abstentions do not count as readiness',()=>{
 let s=respond(review(),'finance','cash','ABSTAIN','NO_POSITION');s=respond(s,'auditor','cash','ABSTAIN','OUTSIDE_COMPETENCE');s=respond(s,'goals','goal');
 s=advance(advance(s,'CROSS_REVIEW'),'SYNTHESIS');
 assert.throws(()=>ev(s,'CLOSE','cto',{outcome:'PROCEDURE_COMPLETE'}),RangeError);
});
test('round changes reset current dispositions and retain own history, max rounds enforced',()=>{
 let s=advance(complete(),'CROSS_REVIEW');s=ev(s,'NEXT_ROUND','cto',{reason:'NEW_EVIDENCE'});
 assert.equal(view(s).round,2);assert.equal(view(s).agenda[0].counts.responded,0);assert.equal(view(s,'finance').ownHistory.length,1);
 s=complete(advance(s,'INDEPENDENT_REVIEW'));s=advance(s,'CROSS_REVIEW');
 assert.throws(()=>ev(s,'NEXT_ROUND','cto',{reason:'NEW_EVIDENCE'}),RangeError);
});
test('participant sees only own assigned agenda and own responses',()=>{
 const s=complete(),v=view(s,'finance');
 assert.equal(v.agenda.length,1);assert.equal(v.agenda[0].id,'cash');assert.equal(v.agenda[0].ownDisposition,'READY');
 assert.equal(Object.hasOwn(v.agenda[0],'counts'),false);assert.equal(v.attendance,null);assert.equal(v.responseQuorum,null);
 assert.equal(v.ownHistory.length,1);assert.throws(()=>view(s,'shopping'),RangeError);
});
test('wrong assignment, duplicate disposition, invalid reason and foreign actor rejected',()=>{
 const s=review();assert.throws(()=>respond(s,'finance','goal'),RangeError);assert.throws(()=>respond(s,'finance','cash','ABSTAIN',null),RangeError);
 assert.throws(()=>respond(s,'cto','cash'),RangeError);const n=respond(s,'finance','cash');
 assert.throws(()=>respond(n,'finance','cash'),RangeError);
});
test('deadline blocks new events and reports expired phase without invented closure',()=>{
 const s=make();assert.equal(view(s,'cto',10000).phase,'EXPIRED');
 assert.throws(()=>ev(s,'JOIN','finance',{},10000),RangeError);
 assert.throws(()=>ev(s,'CLOSE','cto',{outcome:'INCONCLUSIVE'},10000),RangeError);
});
test('revocation blocks read and change while logical cancellation is possible',()=>{
 const s=joined(),closed=changeAgentContext(ctx,owner,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>read(s,owner,closed,'cto',t0+100),RangeError);
 const cmd={expectedRevision:s.revision,event:{action:'ADVANCE',actor:'cto',eventId:'next',at:t0+100,phase:'EVIDENCE_COLLECTION'}};
 assert.throws(()=>change(s,owner,closed,cmd),RangeError);
 const n=change(s,owner,closed,{...cmd,event:{action:'CANCEL',actor:'cto',eventId:'cancel',at:t0+100,reason:'SESSION_REVOKED'}});
 assert.equal(view(n).phase,'CANCELLED');assert.throws(()=>read(n,owner,closed,'cto',t0+100),RangeError);
});
test('configuration rejects unassigned members, invalid agenda, foreign owner and inaccessible sessions',()=>{
 assert.throws(()=>make({participants:[...cfg.participants,'shopping']}),RangeError);
 assert.throws(()=>make({agenda:[...cfg.agenda,cfg.agenda[0]]}),RangeError);
 assert.throws(()=>make({participants:['cto','finance','operations']}),RangeError);
 assert.throws(()=>make({quorum:4}),RangeError);
 assert.throws(()=>create('u2',ctx,cfg,t0),RangeError);
 assert.throws(()=>make({sessionId:'missing'}),RangeError);
});
test('journal replay rejects duplicate event, stale revision and malformed history; views detached',()=>{
 const s=ev(make(),'JOIN','finance');const p=view(s);p.agenda[0].agentIds.push('goals');
 assert.equal(view(s).agenda[0].agentIds.length,2);
 assert.throws(()=>view({...s,revision:2,events:[...s.events,...s.events]}),RangeError);
 assert.throws(()=>view({...s,events:[{...s.events[0],actor:'shopping'}]}),RangeError);
 assert.throws(()=>change(s,owner,ctx,{expectedRevision:0,event:{action:'JOIN',actor:'goals',eventId:'x',at:t0+100}}),RangeError);
 assert.deepEqual(view(s),view(s));
});
