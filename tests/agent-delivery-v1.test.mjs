import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createAgentChannel,appendAgentSignal} from '../packages/contracts/src/agent-communication-v1.mjs';
import {createAgentDelivery as create,changeAgentDelivery as change,readAgentDelivery as read} from '../packages/contracts/src/agent-delivery-v1.mjs';
const user='u1',day='2026-12-01',end='2026-12-03',t0=Date.parse(day+'T00:00:00Z');
const ctx=changeAgentContext(createAgentContext(user,day),user,{action:'OPEN',expectedRevision:0,date:day,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','goals'],openedOn:day,validThrough:end}});
const route=(from,to)=>({from,to,topics:['CASH_FLOW'],types:['CONSULT','PROPOSE','RESPOND','RETRACT']});
const cfg={channelId:'c1',sessionId:'s1',contextRevision:1,openedOn:day,validThrough:end,participants:['cto','finance','goals'],routes:[route('cto','finance'),route('cto','goals'),route('finance','cto'),route('goals','cto')],maxMessages:32,maxFanout:2};
const policy={maxPending:8,maxInFlight:2,maxAttempts:2,ackTimeoutMs:100,retryDelayMs:50,maxLifetimeMs:1000};
const msg=(patch={})=>({id:'m1',sender:'cto',recipients:['finance','goals'],topic:'CASH_FLOW',type:'CONSULT',signal:'REQUEST_ANALYSIS',replyTo:null,date:day,...patch});
function add(c,m){return appendAgentSignal(c,user,ctx,m.sender,{expectedRevision:c.revision,message:m})}
function make(patch={},messages=[msg()]){
 let c=createAgentChannel(user,ctx,cfg);
 for(const m of messages)c=add(c,m);
 return {c,s:create(user,c,ctx,{...policy,...patch},t0)};
}
function command(f,action,actor,fields={},offset=f.s.revision*10+1){
 return {expectedRevision:f.s.revision,event:{action,eventId:'e'+f.s.revision,actor,at:t0+offset,channelRevision:f.c.revision,...fields}};
}
function apply(f,cmd){f.s=change(f.s,user,f.c,ctx,cmd);return f.s}
function ev(f,action,actor,fields={},offset){return apply(f,command(f,action,actor,fields,offset))}
const enq=(f,messageId='m1',offset)=>ev(f,'ENQUEUE','cto',{messageId},offset);
const start=(f,recipient='finance',attemptId='a'+f.s.revision,messageId='m1',offset)=>ev(f,'START','dispatcher',{messageId,recipient,attemptId},offset);
const ack=(f,recipient='finance',attemptId='a1',messageId='m1',offset)=>ev(f,'ACK',recipient,{messageId,recipient,attemptId},offset);
const view=(f,actor='dispatcher',offset=f.s.events.length?f.s.events.at(-1).at-t0:0)=>read(f.s,user,f.c,ctx,actor,t0+offset);
const row=(f,recipient='finance',messageId='m1',offset)=>view(f,'dispatcher',offset).deliveries.find(r=>r.recipient===recipient&&r.messageId===messageId);
test('fanout creates independent recipient deliveries and no real delivery claims',()=>{
 const f=make();enq(f);
 assert.equal(view(f).dispatchable.length,2);
 assert.equal(view(f,'finance').deliveries.length,1);
 assert.equal(Object.hasOwn(view(f,'finance').deliveries[0],'index'),false);
 assert.deepEqual(view(f,'finance').dispatchable,[]);
 assert.equal(view(f,'finance').delivered,false);
 start(f);start(f,'goals','g1');ack(f);
 assert.equal(row(f).status,'ACK_REPORTED');assert.equal(row(f,'goals').status,'IN_FLIGHT');
});
test('ack requires exact recipient and live attempt; replayed identical event is idempotent',()=>{
 const f=make();enq(f);start(f);
 assert.throws(()=>ev(f,'ACK','goals',{messageId:'m1',recipient:'finance',attemptId:'a1'}),RangeError);
 assert.throws(()=>ack(f,'finance','wrong'),RangeError);
 const cmd=command(f,'ACK','finance',{messageId:'m1',recipient:'finance',attemptId:'a1'});
 apply(f,cmd);const before=JSON.stringify(f.s);apply(f,cmd);assert.equal(JSON.stringify(f.s),before);
 assert.throws(()=>apply(f,{...cmd,event:{...cmd.event,attemptId:'wrong'}}),RangeError);
 assert.throws(()=>ack(f),RangeError);
});
test('timeout, retry delay and max attempts prevent late acknowledgement',()=>{
 const f=make();enq(f, 'm1',1);start(f,'finance','a1','m1',10);
 assert.equal(row(f,'finance','m1',110).status,'RETRY_WAIT');
 assert.equal(row(f,'finance','m1',160).status,'QUEUED');
 assert.throws(()=>ack(f,'finance','a1','m1',110),RangeError);
 assert.throws(()=>start(f,'finance','a1','m1',160),RangeError);
 start(f,'finance','a2','m1',160);
 assert.throws(()=>ack(f,'finance','a1','m1',161),RangeError);
 assert.equal(row(f,'finance','m1',260).status,'FAILED');
});
test('transient NACK delays retry; permanent failure does not retry',()=>{
 const f=make();enq(f);start(f);
 ev(f,'NACK','finance',{messageId:'m1',recipient:'finance',attemptId:'a1',failure:'TRANSIENT'});
 assert.equal(row(f).status,'RETRY_WAIT');
 start(f,'finance','a2','m1',71);
 ev(f,'NACK','finance',{messageId:'m1',recipient:'finance',attemptId:'a2',failure:'PERMANENT'},72);
 assert.equal(row(f).status,'FAILED');
});
test('FIFO per recipient blocks out-of-order start without blocking other recipients',()=>{
 const f=make({},[msg(),msg({id:'m2',recipients:['finance']})]);
 enq(f);enq(f,'m2');
 assert.throws(()=>start(f,'finance','early','m2'),RangeError);
 start(f,'finance','a1');start(f,'goals','g1');ack(f);
 assert.deepEqual(view(f).dispatchable,[{messageId:'m2',recipient:'finance'}]);
});
test('backpressure rejects entire fanout and permits enqueue after capacity frees',()=>{
 const f=make({maxPending:2,maxInFlight:1},[msg(),msg({id:'m2',recipients:['finance']})]);
 enq(f);assert.throws(()=>enq(f,'m2'),RangeError);
 start(f);assert.throws(()=>start(f,'goals','g1'),RangeError);
 ack(f);enq(f,'m2');assert.equal(view(f).deliveries.length,3);
});
test('causal dependency fails after unsuccessful parent, unrelated deliveries proceed',()=>{
 const f=make({},[msg({recipients:['finance']}),msg({id:'m2',recipients:['finance'],type:'PROPOSE',signal:'REQUEST_REVIEW',replyTo:'m1'}),msg({id:'m3',recipients:['finance']})]);
 enq(f);enq(f,'m2');enq(f,'m3');start(f,'finance','a1');
 ev(f,'NACK','finance',{messageId:'m1',recipient:'finance',attemptId:'a1',failure:'PERMANENT'});
 assert.equal(row(f,'finance','m2').status,'DEPENDENCY_FAILED');
 assert.deepEqual(view(f).dispatchable,[{messageId:'m3',recipient:'finance'}]);
});
test('channel append is accepted but historical mutation and truncation are denied',()=>{
 const f=make();enq(f);
 const earlier=f.c;f.c=add(f.c,msg({id:'m2',recipients:['finance']}));enq(f,'m2');
 assert.equal(view(f).deliveries.length,3);
 assert.throws(()=>read(f.s,user,earlier,ctx,'dispatcher',t0+20),RangeError);
 const forged={...f.c,messages:f.c.messages.map((m,i)=>i===0?{...m,recipients:['finance']}:m)};
 assert.throws(()=>read(f.s,user,forged,ctx,'dispatcher',t0+20),RangeError);
});
test('withdrawal stops pending attempts and preserves already reported ACK history',()=>{
 const f=make();enq(f);start(f);start(f,'goals','g1');ack(f);
 f.c=add(f.c,msg({id:'m2',type:'RETRACT',signal:'WITHDRAW_SIGNAL',replyTo:'m1'}));
 assert.equal(row(f,'goals').status,'WITHDRAWN');
 assert.equal(row(f).status,'ACK_REPORTED');assert.equal(row(f).withdrawn,true);
 assert.throws(()=>ack(f,'goals','g1'),RangeError);
 enq(f,'m2');assert.equal(view(f).dispatchable.length,2);
});
test('sender cancellation preserves reported acknowledgements and blocks late reports',()=>{
 const f=make();enq(f);start(f);start(f,'goals','g1');ack(f);
 assert.throws(()=>ev(f,'CANCEL','finance',{messageId:'m1'}),RangeError);
 ev(f,'CANCEL','cto',{messageId:'m1'});
 assert.equal(row(f).status,'ACK_REPORTED');assert.equal(row(f,'goals').status,'CANCELLED');
 assert.throws(()=>ack(f,'goals','g1'),RangeError);
});
test('lifetime expiry and expired or revoked sessions prevent further dispatch',()=>{
 const f=make();enq(f);
 assert.equal(row(f,'finance','m1',1001).status,'EXPIRED');
 assert.deepEqual(view(f,'dispatcher',1001).dispatchable,[]);
 const closed=changeAgentContext(ctx,user,{action:'CLOSE',expectedRevision:1,date:day,sessionId:'s1'});
 assert.throws(()=>read(f.s,user,f.c,closed,'dispatcher',t0+10),RangeError);
 assert.throws(()=>read(f.s,user,f.c,ctx,'dispatcher',Date.parse('2026-12-04T00:00:00Z')),RangeError);
});
test('stale revisions, foreign owner, unauthorized reader and out-of-order enqueue reject',()=>{
 const f=make({},[msg(),msg({id:'m2',recipients:['finance']})]);
 assert.throws(()=>enq(f,'m2'),RangeError);
 enq(f);
 const c=command(f,'ENQUEUE','cto',{messageId:'m2'});
 assert.throws(()=>apply(f,{...c,expectedRevision:0}),RangeError);
 assert.throws(()=>apply(f,{...c,event:{...c.event,channelRevision:1}}),RangeError);
 assert.throws(()=>read(f.s,'other',f.c,ctx,'dispatcher',t0+20),RangeError);
 assert.throws(()=>view(f,'guardian'),RangeError);
});
test('state replay rejects corrupted event log and output cannot mutate state',()=>{
 const f=make();enq(f);const p=view(f);p.deliveries[0].status='ACK_REPORTED';
 assert.equal(row(f).status,'QUEUED');
 const broken={...f.s,events:[{...f.s.events[0],actor:'goals'}]};
 assert.throws(()=>read(broken,user,f.c,ctx,'dispatcher',t0+20),RangeError);
 assert.deepEqual(view(f),view(f));
});
