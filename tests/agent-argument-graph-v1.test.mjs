import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createIndependentCouncil,changeIndependentCouncil} from '../packages/contracts/src/agent-council-v1.mjs';
import {createArgumentGraph as create,changeArgumentGraph as change,readArgumentGraph as read} from '../packages/contracts/src/agent-argument-graph-v1.mjs';
import {createAdversarialReview,changeAdversarialReview,readAdversarialReview} from '../packages/contracts/src/agent-argument-graph-v1.mjs';
const owner='u1',date='2026-12-01',t0=Date.parse(date+'T00:00:00Z');
const ctx=changeAgentContext(createAgentContext(owner,date),owner,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','auditor','goals'],openedOn:date,validThrough:'2026-12-02'}});
const cfg={councilId:'c1',sessionId:'s1',contextRevision:1,mode:'TECHNICAL',participants:['cto','finance','auditor','goals'],agenda:[{id:'cash',topic:'CASH_FLOW',priority:'HIGH',agentIds:['finance','auditor'],quorum:2},{id:'goal',topic:'GOALS',priority:'NORMAL',agentIds:['goals'],quorum:1}],quorum:2,maxRounds:2,maxDurationMs:10000};
const gc={graphId:'g1',agendaId:'cash',audience:['cto','finance','auditor'],maxNodes:20,maxEdges:40};
function council(reveal=true,privateFinance=false){
 let c=createIndependentCouncil(owner,ctx,cfg,t0,[{agendaId:'cash',propositionId:'p1'},{agendaId:'goal',propositionId:'p2'}]);
 const e=(action,actor,fields={})=>{c=changeIndependentCouncil(c,owner,ctx,{expectedRevision:c.council.revision,event:{action,actor,eventId:'c'+c.council.revision,at:t0+c.council.revision+1,...fields}});};
 for(const a of ['finance','auditor','goals'])e('JOIN',a);
 e('ADVANCE','cto',{phase:'EVIDENCE_COLLECTION'});e('ADVANCE','cto',{phase:'INDEPENDENT_REVIEW'});
 e('SUBMIT','finance',{opinion:{id:'op1',agendaId:'cash',propositionId:'p1',position:'SUPPORT',reason:'METHOD',assumptionIds:['a1'],evidenceIds:['ev1'],alternativeId:null,recipients:privateFinance?['auditor']:['cto','auditor']}});
 e('SUBMIT','auditor',{opinion:{id:'op2',agendaId:'cash',propositionId:'p1',position:'OPPOSE',reason:'RISK',assumptionIds:['a2'],evidenceIds:['ev2'],alternativeId:null,recipients:['cto','finance']}});
 e('SUBMIT','goals',{opinion:{id:'op3',agendaId:'goal',propositionId:'p2',position:'CONDITIONAL',reason:'LIMITATION',assumptionIds:[],evidenceIds:[],alternativeId:null,recipients:['cto']}});
 if(reveal)e('ADVANCE','cto',{phase:'CROSS_REVIEW'});return c;
}
function make(patch={},c=council()){return {c,s:create(owner,c,ctx,{...gc,...patch},t0+20)};}
const ev=(f,action,actor,fields={},offset=21+f.s.revision)=>{f.s=change(f.s,owner,f.c,ctx,{expectedRevision:f.s.revision,event:{action,actor,eventId:'e'+f.s.revision,at:t0+offset,...fields}});return f.s;};
const node=(id,kind='CLAIM',opinionId='op1',referenceId='ref1',links=[])=>({id,kind,opinionId,referenceId,links});
const edge=(relation,targetId)=>({relation,targetId});
const add=(f,n=node('n1'),actor='finance')=>ev(f,'ADD',actor,{node:n});
const view=(f,actor='cto',at=t0+20+f.s.revision)=>read(f.s,owner,f.c,ctx,actor,at);
test('graph requires revealed opinions and a shared agenda',()=>{
 assert.throws(()=>make({},council(false)),RangeError);
 assert.throws(()=>make({audience:['cto','finance','goals']}),RangeError);
 const f=make();assert.equal(view(f).round,1);assert.equal(view(f).propositionId,'p1');assert.deepEqual(view(f).nodes,[]);
});
test('evidence and premise references must belong to the anchored opinion',()=>{
 const f=make();add(f,node('e','EVIDENCE','op1','ev1'));add(f,node('p','PREMISE','op1','a1'));
 assert.throws(()=>add(f,node('bad','EVIDENCE','op1','ev2')),RangeError);
 assert.throws(()=>add(f,node('bad','PREMISE','op1','fake')),RangeError);
 assert.equal(view(f).referencesVerified,false);
});
test('support, contradiction, limitation and response preserve both authors',()=>{
 const f=make();add(f);add(f,node('n2','OBJECTION','op2','risk',[edge('CONTRADICTS','n1')]),'auditor');
 add(f,node('n3','RESPONSE','op1','reply',[edge('LIMITS','n2')]));
 assert.deepEqual(view(f).activeContradictions,[{sourceId:'n2',targetId:'n1'}]);
 assert.deepEqual(view(f).nodes.map(n=>n.author),['finance','auditor','finance']);assert.equal(view(f).consensusEstablished,false);
});
test('future, self, missing and duplicate edge references fail closed',()=>{
 const f=make();assert.throws(()=>add(f,node('n1','CLAIM','op1','r',[edge('DEPENDS_ON','n1')])),RangeError);
 add(f);assert.throws(()=>add(f,node('n2','CLAIM','op1','r',[edge('DEPENDS_ON','future')])),RangeError);
 assert.throws(()=>add(f,node('n2','CLAIM','op1','r',[edge('SUPPORTS','n1'),edge('SUPPORTS','n1')])),RangeError);
});
test('retraction propagates along declared dependencies and keeps historical contradictions',()=>{
 const f=make();add(f);add(f,node('n2','CLAIM','op1','r2',[edge('DEPENDS_ON','n1')]));add(f,node('n3','HYPOTHESIS','op1','r3',[edge('DEPENDS_ON','n2')]));
 add(f,node('n4','OBJECTION','op2','r4',[edge('CONTRADICTS','n1')]),'auditor');
 ev(f,'RETRACT','finance',{nodeId:'n1',reason:'ERROR'});
 assert.deepEqual(view(f).nodes.map(n=>n.status),['RETRACTED','DEPENDENCY_INACTIVE','DEPENDENCY_INACTIVE','ACTIVE']);
 assert.deepEqual(view(f).activeContradictions,[]);assert.equal(view(f).edges.length,3);
 assert.throws(()=>add(f,node('bad','CLAIM','op1','r',[edge('DEPENDS_ON','n1')])),RangeError);
});
test('revision replaces own argument, preserves original and invalidates old dependents',()=>{
 const f=make();add(f);add(f,node('dep','CLAIM','op1','r',[edge('DEPENDS_ON','n1')]));
 add(f,node('revision','REVISION','op1','new',[edge('SUPERSEDES','n1')]));
 assert.deepEqual(view(f).nodes.map(n=>n.status),['SUPERSEDED','DEPENDENCY_INACTIVE','ACTIVE']);
 assert.throws(()=>ev(f,'RETRACT','finance',{nodeId:'n1',reason:'ERROR'}),RangeError);
});
test('revision cannot replace another author or depend on replaced ancestor',()=>{
 const f=make();add(f);add(f,node('dep','CLAIM','op1','r',[edge('DEPENDS_ON','n1')]));
 assert.throws(()=>add(f,node('r','REVISION','op1','r',[edge('SUPERSEDES','n1'),edge('DEPENDS_ON','dep')])),RangeError);
 assert.throws(()=>add(f,node('r','REVISION','op2','r',[edge('SUPERSEDES','n1')]),'auditor'),RangeError);
 assert.throws(()=>ev(f,'RETRACT','cto',{nodeId:'n1',reason:'ERROR'}),RangeError);
});
test('facilitator can contest a visible argument but cannot impersonate its author',()=>{
 const f=make();add(f);
 assert.throws(()=>add(f,node('fake','CLAIM','op1','r'),'cto'),RangeError);
 add(f,node('q','OBJECTION','op1','question',[edge('LIMITS','n1')]),'cto');
 assert.equal(view(f).nodes[1].author,'cto');
});
test('private opinion cannot become a shared argument or leak references',()=>{
 const f=make({},council(true,true));
 assert.throws(()=>add(f),RangeError);
 add(f,node('audit','CLAIM','op2','r'),'auditor');
 assert.deepEqual(view(f).nodes.map(n=>n.opinionId),['op2']);
 assert.throws(()=>view(f,'goals'),RangeError);
});
test('objection and response require meaningful target types',()=>{
 const f=make();add(f);
 assert.throws(()=>add(f,node('q','OBJECTION','op1','r',[])),RangeError);
 assert.throws(()=>add(f,node('q','RESPONSE','op1','r',[edge('SUPPORTS','n1')])),RangeError);
 assert.throws(()=>add(f,node('q','CLAIM','op1','r',[edge('SUPERSEDES','n1')])),RangeError);
});
test('node and edge budgets are enforced without partial changes',()=>{
 const f=make({maxNodes:2,maxEdges:1});add(f);
 assert.throws(()=>add(f,node('n2','CLAIM','op1','r',[edge('SUPPORTS','n1'),edge('LIMITS','n1')])),RangeError);
 assert.equal(view(f).nodes.length,1);add(f,node('n2','CLAIM','op1','r',[edge('SUPPORTS','n1')]));
 assert.throws(()=>add(f,node('n3')),RangeError);
});
test('changed council, expiry and context revocation block current graph',()=>{
 const f=make();add(f);
 const next=changeIndependentCouncil(f.c,owner,ctx,{expectedRevision:f.c.council.revision,event:{action:'NEXT_ROUND',actor:'cto',eventId:'next',at:t0+100,reason:'NEW_EVIDENCE'}});
 assert.throws(()=>read(f.s,owner,next,ctx,'cto',t0+100),RangeError);
 assert.throws(()=>view(f,'cto',t0+10000),RangeError);
 const closed=changeAgentContext(ctx,owner,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>read(f.s,owner,f.c,closed,'cto',t0+100),RangeError);
});
test('malformed history, stale revisions and foreign owners reject; views are detached',()=>{
 const f=make();add(f);const v=view(f);v.nodes[0].referenceId='fake';assert.equal(view(f).nodes[0].referenceId,'ref1');
 assert.throws(()=>read({...f.s,events:[{...f.s.events[0],actor:'auditor'}]},owner,f.c,ctx,'cto',t0+30),RangeError);
 assert.throws(()=>read(f.s,'other',f.c,ctx,'cto',t0+30),RangeError);
 assert.throws(()=>change(f.s,owner,f.c,ctx,{expectedRevision:0,event:{action:'ADD',eventId:'x',actor:'finance',at:t0+30,node:node('n2')}}),RangeError);
});

function reviewMake(withGraph=true,privateFinance=false,limit=20){
 const f=make({},council(true,privateFinance));
 if(withGraph){add(f);add(f,node('n2','OBJECTION','op2','risk',[edge('CONTRADICTS','n1')]),'auditor');}
 f.r=createAdversarialReview(owner,f.s,f.c,ctx,{reviewId:'r1',maxChallenges:limit},t0+100);return f;
}
const rv=(f,actor='cto',at=t0+100+f.r.revision)=>readAdversarialReview(f.r,owner,f.s,f.c,ctx,actor,at);
function re(f,action,actor,fields={}){
 f.r=changeAdversarialReview(f.r,owner,f.s,f.c,ctx,{expectedRevision:f.r.revision,event:{action,actor,eventId:'r'+f.r.revision,at:t0+101+f.r.revision,...fields}});return f.r;
}
const ch=(f,patch={},actor='auditor')=>re(f,'CHALLENGE',actor,{challengeId:'ch1',targetKind:'PROPOSITION',targetId:'p1',opinionId:'op2',reason:'RISK',criterion:'RECALCULATE',referenceId:'ref1',...patch});
const reply=(f,challengeId='ch1',responseKind='EXPLANATION',actor='cto')=>re(f,'REPLY',actor,{challengeId,responseKind,referenceId:'reply1'});
test('active graph objections are automatically preserved in review',()=>{
 const f=reviewMake();const v=rv(f);
 assert.equal(v.challenges.length,1);assert.equal(v.challenges[0].challenger,'auditor');assert.equal(v.challenges[0].respondent,'finance');
 assert.equal(v.challenges[0].origin,'GRAPH_OBJECTION');assert.equal(v.unresolvedChallengeIds.length,1);
 assert.equal(v.reviewStatus,'UNRESOLVED_OBJECTIONS');assert.equal(v.consensusEstablished,false);
});
test('specialist can challenge a proposition facilitated by CTO',()=>{
 const f=reviewMake(false);ch(f);const v=rv(f);
 assert.equal(v.challenges[0].respondent,'cto');assert.equal(v.challenges[0].criterion,'RECALCULATE');
 assert.equal(v.decisionAuthorized,false);
 assert.throws(()=>re(f,'WITHDRAW_CHALLENGE','cto',{challengeId:'ch1',reason:'ERROR'}),RangeError);
 assert.throws(()=>re(f,'ACCEPT_REPLY','cto',{challengeId:'ch1'}),RangeError);
});
test('reply does not resolve objection until challenger accepts it',()=>{
 const f=reviewMake(false);ch(f);reply(f);
 assert.equal(rv(f).challenges[0].status,'REPLY_RECORDED');assert.deepEqual(rv(f).unresolvedChallengeIds,['ch1']);
 assert.throws(()=>re(f,'ACCEPT_REPLY','cto',{challengeId:'ch1'}),RangeError);
 re(f,'ACCEPT_REPLY','auditor',{challengeId:'ch1'});
 assert.equal(rv(f).challenges[0].status,'REPLY_ACCEPTED_DECLARED');assert.deepEqual(rv(f).unresolvedChallengeIds,[]);
 assert.equal(rv(f).resolutionVerified,false);assert.equal(rv(f).consensusEstablished,false);
});
test('disputes, escalation and multiple replies preserve unresolved minority objection',()=>{
 const f=reviewMake(false);ch(f);reply(f);
 re(f,'DISPUTE_REPLY','auditor',{challengeId:'ch1',reason:'MISSING_EVIDENCE'});
 re(f,'ESCALATE','auditor',{challengeId:'ch1'});
 assert.equal(rv(f).challenges[0].status,'DISPUTED');assert.equal(rv(f).challenges[0].escalated,true);
 assert.throws(()=>re(f,'ESCALATE','auditor',{challengeId:'ch1'}),RangeError);
 reply(f,'ch1','NEED_DATA');assert.throws(()=>re(f,'ACCEPT_REPLY','auditor',{challengeId:'ch1'}),RangeError);
 re(f,'DISPUTE_REPLY','auditor',{challengeId:'ch1',reason:'LIMITATION'});reply(f,'ch1','COUNTER_REFERENCE');
 re(f,'DISPUTE_REPLY','auditor',{challengeId:'ch1',reason:'METHOD'});assert.throws(()=>reply(f),RangeError);
 assert.equal(rv(f).challenges[0].replies.length,3);assert.equal(rv(f).challenges[0].disputes.length,3);
 assert.deepEqual(rv(f).unresolvedChallengeIds,['ch1']);
});
test('only challenger can withdraw and historical replies survive withdrawal',()=>{
 const f=reviewMake(false);ch(f);reply(f);
 assert.throws(()=>re(f,'WITHDRAW_CHALLENGE','finance',{challengeId:'ch1',reason:'ERROR'}),RangeError);
 re(f,'WITHDRAW_CHALLENGE','auditor',{challengeId:'ch1',reason:'REVISED_POSITION'});
 assert.equal(rv(f).challenges[0].status,'WITHDRAWN');assert.equal(rv(f).challenges[0].replies.length,1);
 assert.throws(()=>reply(f),RangeError);assert.equal(rv(f).positions.length,2);
});
test('derived graph challenge is addressable and cannot be forged or self-accepted',()=>{
 const f=reviewMake(),cid=rv(f).challenges[0].challengeId;
 reply(f,cid,'EXPLANATION','finance');re(f,'ACCEPT_REPLY','auditor',{challengeId:cid});
 assert.deepEqual(rv(f).unresolvedChallengeIds,[]);
 const g=reviewMake(false);
 assert.throws(()=>ch(g,{challengeId:'graph:fake'}),RangeError);
 const h=make();add(h);add(h,node('self','CLAIM','op1','x',[edge('CONTRADICTS','n1')]));
 h.r=createAdversarialReview(owner,h.s,h.c,ctx,{reviewId:'selfreview',maxChallenges:20},t0+100);
 const sid=rv(h).challenges[0].challengeId;reply(h,sid,'EXPLANATION','finance');
 assert.throws(()=>re(h,'ACCEPT_REPLY','finance',{challengeId:sid}),RangeError);
});
test('only shared substantive authors may contest and only respondent can reply',()=>{
 const f=reviewMake(false);assert.throws(()=>ch(f,{},'finance'),RangeError);assert.throws(()=>ch(f,{},'goals'),RangeError);
 assert.throws(()=>ch(f,{targetId:'wrong'}),RangeError);ch(f);
 assert.throws(()=>reply(f,'ch1','EXPLANATION','finance'),RangeError);
 assert.throws(()=>ch(f,{challengeId:'ch2'}),RangeError);
 const g=reviewMake(false,true);assert.throws(()=>ch(g,{opinionId:'op1'},'finance'),RangeError);
 assert.equal(rv(g).sharedPositionSummary,'PARTIAL_SHARED_VIEW');assert.equal(rv(g).consensusEstablished,false);
});
test('node challenge can contest facilitator argument without overriding its author',()=>{
 const f=make();add(f);add(f,node('q','OBJECTION','op1','question',[edge('LIMITS','n1')]),'cto');
 f.r=createAdversarialReview(owner,f.s,f.c,ctx,{reviewId:'r1',maxChallenges:20},t0+100);
 ch(f,{targetKind:'NODE',targetId:'q'});
 assert.equal(rv(f).challenges.find(x=>x.challengeId==='ch1').respondent,'cto');
 assert.equal(rv(f).positions.find(x=>x.agentId==='auditor').position,'OPPOSE');
});
test('opposed shared positions remain visible without false unanimity or vote winner',()=>{
 const f=reviewMake(false);const v=rv(f);
 assert.equal(v.sharedPositionSummary,'DECLARED_DIVERGENCE');assert.deepEqual(v.positions.map(x=>x.position).sort(),['OPPOSE','SUPPORT']);
 assert.deepEqual(v.minorityPositions,[]);assert.equal(v.minorityScope,'SHARED_SUBSTANTIVE_POSITIONS_ONLY');
 assert.equal(v.consensusEstablished,false);assert.equal(v.reviewStatus,'NO_OPEN_RECORDED_CHALLENGES');
});
test('minority position survives two supporting positions in same agenda',()=>{
 const cc={...cfg,agenda:[{id:'cash',topic:'CASH_FLOW',priority:'HIGH',agentIds:['finance','auditor','goals'],quorum:2}]};
 let c=createIndependentCouncil(owner,ctx,cc,t0,[{agendaId:'cash',propositionId:'p1'}]);
 const ce=(action,actor,fields={})=>{c=changeIndependentCouncil(c,owner,ctx,{expectedRevision:c.council.revision,event:{action,actor,eventId:'m'+c.council.revision,at:t0+c.council.revision+1,...fields}});};
 const aa=['finance','auditor','goals'];
 for(const a of aa)ce('JOIN',a);
 ce('ADVANCE','cto',{phase:'EVIDENCE_COLLECTION'});ce('ADVANCE','cto',{phase:'INDEPENDENT_REVIEW'});
 for(const [i,a] of aa.entries())ce('SUBMIT',a,{opinion:{id:'op'+(i+1),agendaId:'cash',propositionId:'p1',position:a==='auditor'?'OPPOSE':'SUPPORT',reason:'METHOD',assumptionIds:[],evidenceIds:[],alternativeId:null,recipients:['cto',...aa.filter(x=>x!==a)]}});
 ce('ADVANCE','cto',{phase:'CROSS_REVIEW'});
 const f=make({audience:['cto',...aa]},c);
 f.r=createAdversarialReview(owner,f.s,f.c,ctx,{reviewId:'r1',maxChallenges:20},t0+100);
 assert.deepEqual(rv(f).minorityPositions,[{id:'op2',agentId:'auditor',position:'OPPOSE'}]);
 ch(f);reply(f);re(f,'ACCEPT_REPLY','auditor',{challengeId:'ch1'});
 assert.equal(rv(f).minorityPositions[0].agentId,'auditor');assert.equal(rv(f).consensusEstablished,false);
});
test('review budget, revisions, context revocation and changed graph are enforced',()=>{
 const f=reviewMake(false,false,1);ch(f);
 assert.throws(()=>ch(f,{challengeId:'ch2',reason:'METHOD'}),RangeError);
 assert.throws(()=>rv(f,'goals'),RangeError);
 assert.throws(()=>rv(f,'cto',t0+10000),RangeError);
 assert.throws(()=>changeAdversarialReview(f.r,owner,f.s,f.c,ctx,{expectedRevision:0,event:{action:'ESCALATE',actor:'auditor',eventId:'stale',at:t0+200,challengeId:'ch1'}}),RangeError);
 const closed=changeAgentContext(ctx,owner,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>readAdversarialReview(f.r,owner,f.s,f.c,closed,'cto',t0+200),RangeError);
 add(f);assert.throws(()=>rv(f),RangeError);
});
test('malformed journals and foreign owners fail closed and views are detached',()=>{
 const f=reviewMake(false);ch(f);const v=rv(f);v.challenges[0].reason='fake';
 assert.equal(rv(f).challenges[0].reason,'RISK');
 assert.throws(()=>readAdversarialReview({...f.r,events:[{...f.r.events[0],actor:'finance'}]},owner,f.s,f.c,ctx,'cto',t0+200),RangeError);
 assert.throws(()=>readAdversarialReview(f.r,'other',f.s,f.c,ctx,'cto',t0+200),RangeError);
});
