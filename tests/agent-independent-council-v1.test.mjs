import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createIndependentCouncil as create,changeIndependentCouncil as change,readIndependentCouncil as read} from '../packages/contracts/src/agent-council-v1.mjs';
const owner='u1',date='2026-12-01',t0=Date.parse(date+'T00:00:00Z');
const ctx=changeAgentContext(createAgentContext(owner,date),owner,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','goals','auditor','shopping'],openedOn:date,validThrough:'2026-12-02'}});
const cfg={councilId:'c1',sessionId:'s1',contextRevision:1,mode:'EXECUTIVE',participants:['cto','finance','goals','auditor'],agenda:[{id:'cash',topic:'CASH_FLOW',priority:'HIGH',agentIds:['finance','auditor'],quorum:1},{id:'goal',topic:'GOALS',priority:'NORMAL',agentIds:['goals'],quorum:1}],quorum:2,maxRounds:2,maxDurationMs:10000};
const props=[{agendaId:'cash',propositionId:'p1'},{agendaId:'goal',propositionId:'p2'}];
const make=()=>create(owner,ctx,cfg,t0,props);
const ev=(s,action,actor='cto',fields={},offset=s.council.revision*10+1)=>change(s,owner,ctx,{expectedRevision:s.council.revision,event:{action,actor,eventId:'e'+s.council.revision,at:t0+offset,...fields}});
const view=(s,actor='cto',offset=(s.council.events.at(-1)?.at??t0)-t0)=>read(s,owner,ctx,actor,t0+offset);
const advance=(s,phase)=>ev(s,'ADVANCE','cto',{phase});
const review=()=>advance(advance(['finance','goals','auditor'].reduce((s,a)=>ev(s,'JOIN',a),make()),'EVIDENCE_COLLECTION'),'INDEPENDENT_REVIEW');
const op=(patch={})=>({id:'op1',agendaId:'cash',propositionId:'p1',position:'SUPPORT',reason:'EVIDENCE_REVIEW',assumptionIds:['a1'],evidenceIds:['ev1'],alternativeId:null,recipients:['cto','auditor'],...patch});
const submit=(s,actor='finance',opinion=op())=>ev(s,'SUBMIT',actor,{opinion});
const auditOp=op({id:'op2',position:'OPPOSE',reason:'RISK',recipients:['cto','finance']});
const goalOp=op({id:'op3',agendaId:'goal',propositionId:'p2',position:'CONDITIONAL',reason:'LIMITATION',recipients:['cto']});
const full=(s=review())=>submit(submit(submit(s),'auditor',auditOp),'goals',goalOp);
test('before reveal only own opinion is visible; facilitator receives no stance counts',()=>{
 const s=submit(review());assert.deepEqual(view(s).opinions,[]);assert.deepEqual(view(s,'auditor').opinions,[]);
 assert.equal(view(s,'finance').opinions[0].position,'SUPPORT');assert.equal(view(s).sealedRound,true);
 assert.equal(Object.hasOwn(view(s).agenda[0].counts,'ready'),false);
});
test('response quorum alone cannot expose a partial independent round',()=>{
 let s=submit(review());s=submit(s,'goals',goalOp);assert.equal(view(s).responseQuorum,true);
 assert.throws(()=>advance(s,'CROSS_REVIEW'),RangeError);assert.deepEqual(view(s).opinions,[]);
 s=submit(s,'auditor',auditOp);assert.equal(view(advance(s,'CROSS_REVIEW')).opinions.length,3);
});
test('opposing positions coexist after reveal with no consensus or factual verification claim',()=>{
 const s=advance(full(),'CROSS_REVIEW'),v=view(s);
 assert.deepEqual(v.opinions.map(o=>o.position),['SUPPORT','OPPOSE','CONDITIONAL']);
 assert.equal(v.sealedRound,false);assert.equal(v.consensusEstablished,false);assert.equal(v.referencesVerified,false);
 assert.equal(v.modelIndependenceVerified,false);assert.equal(v.cryptographicallySealed,false);
 assert.equal(v.opinions[0].provenance,'DECLARED_OPINION');assert.equal(v.authorizationGranted,false);
});
test('explicit recipients and agenda assignment limit reveal including facilitator',()=>{
 let s=submit(review(),'finance',op({recipients:['auditor']}));s=submit(s,'auditor',auditOp);s=submit(s,'goals',goalOp);
 s=advance(s,'CROSS_REVIEW');
 assert.deepEqual(view(s).opinions.map(x=>x.id),['op2','op3']);
 assert.deepEqual(view(s,'auditor').opinions.map(x=>x.id),['op1','op2']);
 assert.deepEqual(view(s,'goals').opinions.map(x=>x.id),['op3']);assert.throws(()=>view(s,'shopping'),RangeError);
 assert.equal(Object.hasOwn(view(s,'auditor').opinions[0],'recipients'),false);
});
test('propositions, references, position reasons and recipient scope are validated',()=>{
 const s=review();
 for(const patch of [{propositionId:'wrong'},{recipients:['goals']},{recipients:['finance']},{evidenceIds:['ev1','ev1']},{position:'SUPPORT',reason:'MISSING_EVIDENCE'},{alternativeId:'alt'}])
  assert.throws(()=>submit(s,'finance',op(patch)),RangeError);
 assert.throws(()=>create(owner,ctx,cfg,t0,[props[0]]),RangeError);
 assert.throws(()=>submit(s,'cto'),RangeError);
});
test('alternative, abstention and missing data are typed and distinct',()=>{
 let s=submit(review(),'finance',op({position:'ALTERNATIVE',alternativeId:'alt1'}));
 s=submit(s,'auditor',op({id:'op2',position:'ABSTAIN',reason:'CONFLICT_OF_INTEREST',assumptionIds:[],evidenceIds:[],recipients:['cto']}));
 s=submit(s,'goals',{...goalOp,position:'NEED_DATA',reason:'MISSING_EVIDENCE',assumptionIds:[],evidenceIds:[]});
 s=advance(s,'CROSS_REVIEW');assert.deepEqual(view(s).opinions.map(x=>x.position),['ALTERNATIVE','ABSTAIN','NEED_DATA']);
 s=advance(s,'SYNTHESIS');assert.throws(()=>ev(s,'CLOSE','cto',{outcome:'PROCEDURE_COMPLETE'}),RangeError);
 assert.equal(view(ev(s,'CLOSE','cto',{outcome:'INCONCLUSIVE'})).outcome,'INCONCLUSIVE');
});
test('new round seals new positions while authorized previous history stays visible',()=>{
 let s=advance(full(),'CROSS_REVIEW');s=ev(s,'NEXT_ROUND','cto',{reason:'NEW_EVIDENCE'});s=advance(s,'INDEPENDENT_REVIEW');
 assert.throws(()=>submit(s),RangeError);s=submit(s,'finance',op({id:'op4',position:'OPPOSE',reason:'RISK'}));
 assert.equal(view(s).sealedRound,true);assert.equal(view(s).opinions.length,3);assert.equal(view(s,'finance').opinions.at(-1).id,'op4');
 assert.equal(view(s,'auditor').opinions.some(x=>x.id==='op4'),false);
});
test('duplicate submissions, late edits, raw dispositions and stale revisions fail closed',()=>{
 const s=submit(review());assert.throws(()=>submit(s,'finance',op({id:'new'})),RangeError);
 assert.throws(()=>ev(s,'DISPOSITION','auditor',{agendaId:'cash',disposition:'READY',reason:null}),RangeError);
 assert.throws(()=>submit(advance(full(),'CROSS_REVIEW'),'finance',op({id:'new'})),RangeError);
 assert.throws(()=>change(s,owner,ctx,{expectedRevision:0,event:{action:'CANCEL',actor:'cto',eventId:'x',at:t0+200,reason:'USER_REQUEST'}}),RangeError);
});
test('unrevealed opinions stay sealed after inconclusive closure; cancellation hides peer history',()=>{
 const s=ev(submit(review()),'CLOSE','cto',{outcome:'INCONCLUSIVE'});assert.deepEqual(view(s).opinions,[]);
 const c=ev(advance(full(),'CROSS_REVIEW'),'CANCEL','cto',{reason:'USER_REQUEST'});assert.deepEqual(view(c).opinions,[]);
});
test('expiry and revoked session deny peer disclosure or updates',()=>{
 const s=advance(full(),'CROSS_REVIEW');assert.deepEqual(view(s,'cto',10000).opinions,[]);
 const closed=changeAgentContext(ctx,owner,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>read(s,owner,closed,'cto',t0+1000),RangeError);
 assert.throws(()=>change(s,owner,closed,{expectedRevision:s.council.revision,event:{action:'ADVANCE',actor:'cto',eventId:'z',at:t0+1000,phase:'SYNTHESIS'}}),RangeError);
});
test('journal mismatch, missing opinion and unassigned recipient reject; output detached',()=>{
 const s=submit(review());assert.throws(()=>view({...s,submissions:[]}),RangeError);
 assert.throws(()=>view({...s,submissions:[{...s.submissions[0],round:2}]}),RangeError);
 assert.throws(()=>view({...s,submissions:[{...s.submissions[0],opinion:{...s.submissions[0].opinion,recipients:['goals']}}]}),RangeError);
 const v=view(s,'finance');v.opinions[0].evidenceIds.push('fake');assert.deepEqual(view(s,'finance').opinions[0].evidenceIds,['ev1']);
});
test('declined participant cannot receive a submission and is not required for reveal',()=>{
 let s=ev(make(),'DECLINE','auditor');s=ev(ev(s,'JOIN','finance'),'JOIN','goals');s=advance(advance(s,'EVIDENCE_COLLECTION'),'INDEPENDENT_REVIEW');
 assert.throws(()=>submit(s),RangeError);s=submit(s,'finance',op({recipients:['cto']}));s=submit(s,'goals',goalOp);
 s=advance(s,'CROSS_REVIEW');assert.deepEqual(view(s,'auditor').opinions,[]);assert.equal(view(s).opinions.length,2);
});
