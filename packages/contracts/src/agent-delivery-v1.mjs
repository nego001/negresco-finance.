import {readAgentSignals} from './agent-communication-v1.mjs';

// AI-05.1C: bounded, replayable logical delivery of typed signals.
// Host-side state only: actors, ACKs and time are declared, not authenticated.
// No network, worker, durable storage, transaction or exactly-once guarantee.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,ks)=>plain(o)&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const time=x=>int(x,0,4102444800000);
const date=x=>new Date(x).toISOString().slice(0,10);
function array(a,max,fn){
  check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid array');
  const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid array slot');out.push(fn(a[i]));}return out;
}
function clone(x,depth=0){
  check(depth<=12,'invalid data depth');
  if(x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x))return x;
  if(Array.isArray(x))return array(x,2048,v=>clone(v,depth+1));
  check(plain(x),'invalid data');const o={};
  for(const k of Reflect.ownKeys(x)){
    check(typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_]*$/.test(k)&&!['constructor','prototype','toJSON'].includes(k)&&data(x,k),'invalid data field');
    o[k]=clone(x[k],depth+1);
  }return o;
}
function equal(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>equal(a[i],v));
  return plain(a)&&plain(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>own(a,k)&&equal(a[k],b[k]));
}
function policy(p){
  check(exact(p,['maxPending','maxInFlight','maxAttempts','ackTimeoutMs','retryDelayMs','maxLifetimeMs'])&&int(p.maxPending,1,64)&&int(p.maxInFlight,1,8)&&p.maxInFlight<=p.maxPending&&int(p.maxAttempts,1,3)&&int(p.ackTimeoutMs,100,300000)&&int(p.retryDelayMs,0,300000)&&int(p.maxLifetimeMs,p.ackTimeoutMs,86400000),'invalid delivery policy');return {...p};
}
function channelView(channel,ctx,owner,at){
  check(time(at),'invalid observation');
  const c=clone(channel);check(plain(c.config)&&Array.isArray(c.config.participants)&&c.config.participants.length>=2,'invalid channel');
  // Validate the full channel through the existing communication contract.
  readAgentSignals(c,owner,ctx,c.config.participants[0],date(at));return c;
}
function extendsChannel(old,next){
  return exact(old,['schemaVersion','owner','config','revision','messages'])&&old.schemaVersion===1&&old.owner===next.owner&&int(old.revision,0,256)&&Array.isArray(old.messages)&&old.messages.length===old.revision&&equal(old.config,next.config)&&next.revision>=old.revision&&old.messages.every((m,i)=>equal(m,next.messages[i]));
}
const terminal=x=>['ACK_REPORTED','FAILED','CANCELLED','EXPIRED','WITHDRAWN','DEPENDENCY_FAILED'].includes(x.status);
const rowKey=(m,r)=>m+':'+r;
function active(s){return [...s.rows.values()].filter(r=>!terminal(r));}
function withdrawSet(messages){
  const withdrawn=new Set(messages.filter(m=>m.type==='RETRACT').map(m=>m.replyTo));
  for(const m of messages)if(m.type!=='RETRACT'&&withdrawn.has(m.replyTo))withdrawn.add(m.id);
  return withdrawn;
}
function refresh(s,at,messages){
  const withdrawn=withdrawSet(messages);
  for(const r of s.rows.values()){
    r.withdrawn=withdrawn.has(r.messageId);
    if(terminal(r))continue;
    if(r.withdrawn){r.status='WITHDRAWN';continue;}
    if(at-r.enqueuedAt>=s.p.maxLifetimeMs){r.status='EXPIRED';continue;}
    if(r.status==='IN_FLIGHT'&&at>=r.deadlineAt){
      r.status=r.attempts>=s.p.maxAttempts?'FAILED':'RETRY_WAIT';
      r.nextAt=r.deadlineAt+s.p.retryDelayMs;r.failure='ACK_TIMEOUT';
    }
    if(r.status==='RETRY_WAIT'&&at>=r.nextAt)r.status='QUEUED';
  }
  for(const r of s.rows.values()){
    if(terminal(r))continue;
    const m=messages[r.index],parent=m.replyTo===null?null:messages.find(x=>x.id===m.replyTo);
    if(parent&&m.type!=='RETRACT'&&parent.recipients.includes(r.recipient)){
      const p=s.rows.get(rowKey(parent.id,r.recipient));
      if(p&&terminal(p)&&p.status!=='ACK_REPORTED')r.status='DEPENDENCY_FAILED';
    }
  }
}
function ready(s,r,messages){
  if(r.status!=='QUEUED')return false;
  const m=messages[r.index],parent=m.replyTo===null?null:messages.find(x=>x.id===m.replyTo);
  if(parent&&m.type!=='RETRACT'&&parent.recipients.includes(r.recipient)&&s.rows.get(rowKey(parent.id,r.recipient))?.status!=='ACK_REPORTED')return false;
  // FIFO per recipient, independent progress for distinct recipients.
  return ![...s.rows.values()].some(x=>x.recipient===r.recipient&&x.index<r.index&&!terminal(x));
}
const eventFields={ENQUEUE:['messageId'],START:['messageId','recipient','attemptId'],ACK:['messageId','recipient','attemptId'],NACK:['messageId','recipient','attemptId','failure'],CANCEL:['messageId'],TICK:[]};
function shape(e){
  check(plain(e)&&data(e,'action')&&own(eventFields,e.action)&&exact(e,['action','eventId','actor','at','channelRevision',...eventFields[e.action]])&&id(e.eventId)&&id(e.actor)&&time(e.at)&&int(e.channelRevision,0,256),'invalid delivery event');
  if(e.action!=='TICK')check(id(e.messageId),'invalid message id');
  if(['START','ACK','NACK'].includes(e.action))check(id(e.recipient)&&id(e.attemptId),'invalid attempt reference');
  return e;
}
function apply(s,e,channel){
  shape(e);check(e.at>=s.lastAt&&e.channelRevision>=s.channelRevision&&e.channelRevision<=channel.revision&&!s.eventIds.has(e.eventId),'stale or duplicate delivery event');
  const messages=channel.messages.slice(0,e.channelRevision);
  check(date(e.at)>=channel.config.openedOn&&date(e.at)<=channel.config.validThrough&&messages.every(m=>m.date<=date(e.at)),'event outside channel time');
  refresh(s,e.at,messages);
  if(e.action==='ENQUEUE'){
    const index=s.nextIndex,m=messages[index];
    check(m&&m.id===e.messageId&&e.actor===m.sender,'enqueue must follow channel order and sender');
    const withdrawn=withdrawSet(messages).has(m.id);
    check(withdrawn||active(s).length+m.recipients.length<=s.p.maxPending,'queue backpressure');
    for(const recipient of m.recipients)s.rows.set(rowKey(m.id,recipient),{messageId:m.id,recipient,sender:m.sender,index,status:withdrawn?'WITHDRAWN':'QUEUED',attempts:0,attemptId:null,enqueuedAt:e.at,deadlineAt:null,nextAt:null,failure:null,withdrawn});
    s.nextIndex++;
  }else if(e.action==='TICK'){
    check(e.actor==='dispatcher','dispatcher required');
  }else if(e.action==='CANCEL'){
    const m=messages.find(m=>m.id===e.messageId);
    check(m&&e.actor===m.sender&&[...s.rows.values()].some(r=>r.messageId===m.id&&!terminal(r)),'nothing cancellable');
    for(const r of s.rows.values())if(r.messageId===m.id&&!terminal(r))r.status='CANCELLED';
  }else{
    const r=s.rows.get(rowKey(e.messageId,e.recipient));
    check(r,'unknown recipient delivery');
    if(e.action==='START'){
      check(e.actor==='dispatcher'&&ready(s,r,messages)&&!s.attemptIds.has(e.attemptId)&&active(s).filter(x=>x.status==='IN_FLIGHT').length<s.p.maxInFlight,'delivery not ready');
      r.status='IN_FLIGHT';r.attempts++;r.attemptId=e.attemptId;r.deadlineAt=e.at+s.p.ackTimeoutMs;r.nextAt=null;r.failure=null;s.attemptIds.add(e.attemptId);
    }else{
      check(e.actor===r.recipient&&r.status==='IN_FLIGHT'&&r.attemptId===e.attemptId,'stale or foreign acknowledgement');
      if(e.action==='ACK'){r.status='ACK_REPORTED';r.failure=null;}
      else{
        check(['TRANSIENT','PERMANENT'].includes(e.failure),'invalid delivery failure');
        r.failure=e.failure;r.status=e.failure==='TRANSIENT'&&r.attempts<s.p.maxAttempts?'RETRY_WAIT':'FAILED';r.nextAt=e.at+s.p.retryDelayMs;
      }
    }
  }
  s.eventIds.add(e.eventId);s.lastAt=e.at;s.channelRevision=e.channelRevision;refresh(s,e.at,messages);
}
function replay(state,owner,channel){
  check(id(owner)&&exact(state,['schemaVersion','owner','channel','policy','createdAt','revision','events'])&&state.schemaVersion===1&&state.owner===owner&&time(state.createdAt)&&extendsChannel(state.channel,channel),'invalid delivery state binding');
  const s={p:policy(state.policy),rows:new Map(),eventIds:new Set(),attemptIds:new Set(),lastAt:state.createdAt,channelRevision:0,nextIndex:0};
  const events=array(state.events,512,x=>x);check(state.revision===events.length,'invalid delivery revision');
  for(const e of events){check(e.channelRevision<=state.channel.revision,'event beyond stored channel');apply(s,e,state.channel);}
  return s;
}
export function createAgentDelivery(owner,channel,contextState,p,at){
  check(id(owner),'invalid owner');const c=channelView(channel,contextState,owner,at);
  return {schemaVersion:1,owner,channel:c,policy:policy(p),createdAt:at,revision:0,events:[]};
}
export function changeAgentDelivery(state,owner,channel,contextState,command){
  check(exact(command,['expectedRevision','event']),'invalid command');
  const e=shape(command.event),c=channelView(channel,contextState,owner,e.at);
  const old=clone(state),s=replay(old,owner,c);
  // Identical event retry is idempotent; conflicting reuse never succeeds.
  const prior=old.events.find(x=>x.eventId===e.eventId);
  if(prior){check(equal(prior,e),'conflicting duplicate event');return old;}
  check(command.expectedRevision===old.revision&&old.events.length<512&&e.channelRevision===c.revision,'stale command or channel revision');
  apply(s,e,c);
  return {...old,channel:c,revision:old.revision+1,events:[...old.events,clone(e)]};
}
export function readAgentDelivery(state,owner,channel,contextState,actor,at){
  const c=channelView(channel,contextState,owner,at),s=replay(clone(state),owner,c);
  check(at>=s.lastAt&&(actor==='dispatcher'||c.config.participants.includes(actor)),'invalid delivery reader or time');
  refresh(s,at,c.messages);
  const rows=[...s.rows.values()];
  const visible=actor==='dispatcher'?rows:rows.filter(r=>r.sender===actor||r.recipient===actor);
  const capacity=Math.max(0,s.p.maxInFlight-rows.filter(r=>r.status==='IN_FLIGHT').length);
  const dispatchable=actor==='dispatcher'?rows.filter(r=>ready(s,r,c.messages)).slice(0,capacity).map(r=>({messageId:r.messageId,recipient:r.recipient})):[];
  return {schemaVersion:1,channelId:c.config.channelId,actor,asOf:at,deliveries:visible.map(({index,...r})=>actor==='dispatcher'?{index,...r}:r),dispatchable,
    nextMessageId:actor==='dispatcher'?c.messages[s.nextIndex]?.id??null:null,fixtureOnly:true,identityVerified:false,delivered:false,authorizationGranted:false,executed:false,persisted:false};
}
