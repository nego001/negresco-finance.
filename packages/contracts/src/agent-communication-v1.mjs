import {getAgentProfile} from './agent-catalog-v1.mjs';
import {readAgentContext} from './agent-context-v1.mjs';

// AI-05.1A: replayable local signaling only. Actors and route consent are
// caller assertions; no authentication, content delivery, financial data or tools.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const visible=x=>getAgentProfile(x)?.visible===true;
const topics=['CASH_FLOW','CAREER','CREDIT','GOALS','SHOPPING','EDUCATION','SECURITY','AUDIT','COORDINATION'];
const signals={CONSULT:['REQUEST_ANALYSIS'],PROPOSE:['REQUEST_REVIEW'],CLARIFY:['NEED_INPUT'],RESPOND:['ACKNOWLEDGE','DECLINE','INSUFFICIENT_DATA'],OBJECT:['REVIEW_REQUIRED'],RETRACT:['WITHDRAW_SIGNAL'],ESCALATE:['NEED_COORDINATION']};
function array(a,max,fn){
  check(Array.isArray(a)&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,'invalid list');
  const out=[];for(let i=0;i<a.length;i++){check(data(a,String(i)),'invalid slot');out.push(fn(a[i]));}return out;
}
function choices(a,max,allowed){
  const v=array(a,max,x=>{check(allowed(x),'invalid choice');return x;});
  check(v.length>0&&new Set(v).size===v.length,'empty or duplicate choices');return v.sort();
}
function config(c){
  check(exact(c,['channelId','sessionId','contextRevision','openedOn','validThrough','participants','routes','maxMessages','maxFanout'])&&id(c.channelId)&&id(c.sessionId)&&Number.isSafeInteger(c.contextRevision)&&c.contextRevision>=0&&day(c.openedOn)&&day(c.validThrough)&&c.openedOn<=c.validThrough&&Number.isInteger(c.maxMessages)&&c.maxMessages>=1&&c.maxMessages<=256&&Number.isInteger(c.maxFanout)&&c.maxFanout>=1&&c.maxFanout<=8,'invalid channel config');
  const participants=choices(c.participants,17,visible);check(participants.length>=2,'team channel needs two participants');
  const routes=array(c.routes,272,r=>{
    check(exact(r,['from','to','topics','types'])&&participants.includes(r.from)&&participants.includes(r.to)&&r.from!==r.to,'invalid directed route');
    return {from:r.from,to:r.to,topics:choices(r.topics,topics.length,x=>topics.includes(x)),types:choices(r.types,Object.keys(signals).length,x=>typeof x==='string'&&own(signals,x))};
  });
  check(routes.length>0&&new Set(routes.map(r=>r.from+':'+r.to)).size===routes.length,'empty or duplicate routes');
  return {...c,participants,routes};
}
function sessionCheck(c,ctx,owner,asOf){
  const s=readAgentContext(ctx,owner,asOf);
  check(s.revision===c.contextRevision,'channel consent revision changed');
  const session=s.sessions.find(x=>x.id===c.sessionId);
  check(session?.mode==='TEAM'&&session.status==='ACTIVE'&&c.openedOn>=session.openedOn&&c.validThrough<=session.validThrough&&asOf>=c.openedOn&&asOf<=c.validThrough&&c.participants.every(a=>session.agentIds.includes(a)),'session unavailable');
}
function audience(m){return [m.sender,...m.recipients];}
function normalizeMessage(m,c,history){
  check(exact(m,['id','sender','recipients','topic','type','signal','replyTo','date'])&&id(m.id)&&c.participants.includes(m.sender)&&topics.includes(m.topic)&&typeof m.type==='string'&&own(signals,m.type)&&signals[m.type].includes(m.signal)&&day(m.date)&&m.date>=c.openedOn&&m.date<=c.validThrough,'invalid message');
  check(!history.some(x=>x.id===m.id)&&m.date>=(history.at(-1)?.date??c.openedOn),'duplicate or nonmonotonic message');
  const recipients=choices(m.recipients,c.maxFanout,x=>c.participants.includes(x)&&x!==m.sender);
  for(const to of recipients)check(c.routes.some(r=>r.from===m.sender&&r.to===to&&r.topics.includes(m.topic)&&r.types.includes(m.type)),'directed route not declared');
  const parent=m.replyTo===null?null:history.find(x=>x.id===m.replyTo);
  check(m.replyTo===null||parent,'unknown parent');
  if(['RESPOND','OBJECT','RETRACT'].includes(m.type))check(parent,'response requires parent');
  if(parent){
    check(parent.topic===m.topic&&[m.sender,...recipients].every(x=>audience(parent).includes(x)),'causal audience expansion prohibited');
    if(m.type==='RETRACT')check(parent.sender===m.sender&&parent.type!=='RETRACT'&&recipients.length===parent.recipients.length&&recipients.every(x=>parent.recipients.includes(x))&&!history.some(x=>x.type==='RETRACT'&&x.replyTo===parent.id),'invalid retraction');
    check(!history.some(x=>x.type==='RETRACT'&&x.replyTo===parent.id),'parent withdrawn');
  }
  return {...m,recipients};
}
function replay(state,owner){
  check(id(owner)&&exact(state,['schemaVersion','owner','config','revision','messages'])&&state.schemaVersion===1&&state.owner===owner,'invalid channel owner');
  const c=config(state.config),history=[];
  const rows=array(state.messages,c.maxMessages,x=>x);
  check(state.revision===rows.length,'invalid channel revision');
  for(const m of rows)history.push(normalizeMessage(m,c,history));
  return {c,history};
}
export function createAgentChannel(owner,contextState,configuration){
  check(id(owner),'invalid owner');const c=config(configuration);
  sessionCheck(c,contextState,owner,c.openedOn);
  return {schemaVersion:1,owner,config:c,revision:0,messages:[]};
}
export function appendAgentSignal(state,owner,contextState,actor,command){
  const {c,history}=replay(state,owner);
  check(exact(command,['expectedRevision','message'])&&command.expectedRevision===state.revision&&history.length<c.maxMessages,'stale channel or message limit');
  const m=normalizeMessage(command.message,c,history);
  check(actor===m.sender,'declared actor mismatch');
  sessionCheck(c,contextState,owner,m.date);
  history.push(m);
  return {schemaVersion:1,owner,config:c,revision:history.length,messages:history};
}
export function readAgentSignals(state,owner,contextState,actor,asOf){
  const {c,history}=replay(state,owner);
  check(c.participants.includes(actor)&&day(asOf)&&asOf>=(history.at(-1)?.date??c.openedOn),'invalid channel reader or date');
  sessionCheck(c,contextState,owner,asOf);
  const messages=history.filter(m=>audience(m).includes(actor)).map(m=>({...m,recipients:[...m.recipients],withdrawn:history.some(x=>x.type==='RETRACT'&&x.replyTo===m.id)}));
  return {schemaVersion:1,channelId:c.channelId,actor,asOf,messages,fixtureOnly:true,identityVerified:false,authorizationGranted:false,delivered:false,executed:false,persisted:false};
}
