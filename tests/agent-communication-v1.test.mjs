import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentContext,changeAgentContext} from '../packages/contracts/src/agent-context-v1.mjs';
import {createAgentChannel as create,appendAgentSignal as append,readAgentSignals as read} from '../packages/contracts/src/agent-communication-v1.mjs';
const user='u1',date='2026-12-01',end='2026-12-03';
const ctx=changeAgentContext(createAgentContext(user,date),user,{action:'OPEN',expectedRevision:0,date,session:{id:'s1',mode:'TEAM',agentIds:['cto','finance','goals','guardian'],openedOn:date,validThrough:end}});
const route=(from,to,types=['CONSULT','RESPOND','OBJECT','RETRACT'])=>({from,to,topics:['CASH_FLOW'],types});
const config={channelId:'c1',sessionId:'s1',contextRevision:1,openedOn:date,validThrough:end,participants:['cto','finance','goals'],routes:[route('cto','finance'),route('finance','cto'),route('finance','goals'),route('cto','goals')],maxMessages:12,maxFanout:2};
const make=()=>create(user,ctx,config);
const msg=(extra={})=>({id:'m1',sender:'cto',recipients:['finance'],topic:'CASH_FLOW',type:'CONSULT',signal:'REQUEST_ANALYSIS',replyTo:null,date,...extra});
const add=(s,m,actor=m.sender)=>append(s,user,ctx,actor,{expectedRevision:s.revision,message:m});
const first=()=>add(make(),msg());
const view=(s,actor,at=date)=>read(s,user,ctx,actor,at);
test('directed signals have only declared audience and no financial authority',()=>{
 const s=first();assert.equal(view(s,'finance').messages.length,1);assert.equal(view(s,'cto').messages.length,1);
 assert.deepEqual(view(s,'goals').messages,[]);assert.equal(view(s,'cto').authorizationGranted,false);
 assert.equal(view(s,'cto').delivered,false);assert.equal(view(s,'cto').identityVerified,false);
});
test('a specialist may object to the coordinator without role hierarchy suppressing it',()=>{
 const s=add(first(),msg({id:'m2',sender:'finance',recipients:['cto'],type:'OBJECT',signal:'REVIEW_REQUIRED',replyTo:'m1'}));
 assert.equal(view(s,'cto').messages[1].type,'OBJECT');
});
test('group fanout requires each explicit route and does not broadcast to all session members',()=>{
 const s=add(make(),msg({recipients:['finance','goals']}));
 assert.equal(view(s,'goals').messages.length,1);
 assert.throws(()=>view(s,'guardian'),RangeError);
 assert.throws(()=>add(make(),msg({recipients:['finance','guardian']})),RangeError);
});
test('private thread cannot expand its audience even along an otherwise allowed route',()=>{
 const s=first();
 assert.throws(()=>add(s,msg({id:'m2',sender:'finance',recipients:['cto','goals'],type:'RESPOND',signal:'ACKNOWLEDGE',replyTo:'m1'})),RangeError);
 assert.throws(()=>add(s,msg({id:'m2',sender:'goals',recipients:['cto'],type:'OBJECT',signal:'REVIEW_REQUIRED',replyTo:'m1'})),RangeError);
});
test('responses require a known causal parent and topic',()=>{
 const s=first();
 for(const replyTo of [null,'missing'])assert.throws(()=>add(s,msg({id:'m2',sender:'finance',recipients:['cto'],type:'RESPOND',signal:'ACKNOWLEDGE',replyTo})),RangeError);
 assert.throws(()=>add(s,msg({id:'m2',topic:'CREDIT',replyTo:'m1'})),RangeError);
});
test('withdrawal preserves the original signal and prevents replies to withdrawn parent',()=>{
 const s=add(first(),msg({id:'m2',type:'RETRACT',signal:'WITHDRAW_SIGNAL',replyTo:'m1'}));
 assert.equal(view(s,'finance').messages[0].withdrawn,true);assert.equal(view(s,'finance').messages.length,2);
 assert.throws(()=>add(s,msg({id:'m3',sender:'finance',recipients:['cto'],type:'OBJECT',signal:'REVIEW_REQUIRED',replyTo:'m1'})),RangeError);
 assert.throws(()=>add(first(),msg({id:'m3',sender:'finance',recipients:['cto'],type:'RETRACT',signal:'WITHDRAW_SIGNAL',replyTo:'m1'})),RangeError);
});
test('unapproved routes, types, topics and arbitrary payloads are denied',()=>{
 for(const m of [msg({sender:'goals',recipients:['cto']}),msg({type:'PROPOSE',signal:'REQUEST_REVIEW'}),msg({topic:'GOALS'}),msg({signal:'PAYMENT_EXECUTE'}),{...msg(),content:'secret'}])assert.throws(()=>add(make(),m),RangeError);
});
test('actor mismatch, duplicate IDs, stale revisions and capacity are denied',()=>{
 const s=first();assert.throws(()=>add(make(),msg(),'finance'),RangeError);assert.throws(()=>add(s,msg()),RangeError);
 assert.throws(()=>append(s,user,ctx,'cto',{expectedRevision:0,message:msg({id:'m2'})}),RangeError);
 const limited=create(user,ctx,{...config,maxMessages:1});assert.throws(()=>add(add(limited,msg()),msg({id:'m2'})),RangeError);
});
test('revoked and expired sessions freeze access and sending',()=>{
 const s=first(),closed=changeAgentContext(ctx,user,{action:'CLOSE',expectedRevision:1,date,sessionId:'s1'});
 assert.throws(()=>read(s,user,closed,'cto',date),RangeError);
 assert.throws(()=>append(s,user,closed,'cto',{expectedRevision:1,message:msg({id:'m2'})}),RangeError);
 assert.throws(()=>view(s,'cto','2026-12-04'),RangeError);
});
test('foreign owner and hidden internal service cannot join or inspect channel',()=>{
 assert.throws(()=>read(first(),'u2',ctx,'cto',date),RangeError);
 assert.throws(()=>create(user,ctx,{...config,participants:['cto','operations']}),RangeError);
 assert.throws(()=>create(user,ctx,{...config,participants:['cto','finance','auditor']}),RangeError);
});
test('nonmonotonic messages, malformed routes and sparse arrays fail closed',()=>{
 const s=add(first(),msg({id:'m2',date:'2026-12-02'}));
 assert.throws(()=>add(s,msg({id:'m3'})),RangeError);
 assert.throws(()=>create(user,ctx,{...config,routes:[...config.routes,config.routes[0]]}),RangeError);
 assert.throws(()=>add(make(),msg({recipients:Array(1)})),RangeError);
});
test('outputs are detached and replay validates stored messages',()=>{
 const input=msg(),s=add(make(),input);input.recipients.push('goals');
 const p=view(s,'finance');p.messages[0].recipients.push('goals');
 assert.deepEqual(view(s,'goals').messages,[]);
 assert.throws(()=>view({...s,messages:[{...s.messages[0],signal:'PAYMENT_EXECUTE'}]},'cto'),RangeError);
});
