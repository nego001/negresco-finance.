import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {listAgentCatalog} from '../../packages/contracts/src/agent-catalog-v1.mjs';
import {listSpecialistEvaluationCases,runSpecialistEvaluation} from '../../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
import {prepareSupervisedModelCouncil} from '../../packages/agent-core/src/supervised-model-coordinator-v1.mjs';
import {createLocalModelConversations} from '../../packages/agent-core/src/local-model-conversation-v1.mjs';
import {getWorkspacePortrait,workspacePortraitUrl} from './workspace-portraits.mjs';
import {createPersonalityState,resolvePersonality,changePersonality,describePersonalityOptions} from '../../packages/contracts/src/agent-personality-v1.mjs';
import {createLocalModelGroup} from '../../packages/agent-core/src/local-model-group-v1.mjs';
import {inspectAndPlanLocalModels} from '../../packages/agent-core/src/local-model-resources-v1.mjs';
import {createAutomaticModelSelector} from '../../packages/agent-core/src/local-model-auto-runtime-v1.mjs';
import {readRuntimeDiagnostics} from '../../packages/agent-core/src/local-model-lifecycle-v1.mjs';
import {createLocalInferenceQueue} from '../../packages/agent-core/src/local-model-queue-v1.mjs';
import {createResourcePressureMonitor} from '../../packages/agent-core/src/local-model-pressure-v1.mjs';
import {observeHostEnergy} from '../../packages/agent-core/src/local-model-energy-v1.mjs';
import {observeHostGpu} from '../../packages/agent-core/src/local-model-gpu-v1.mjs';
const queuedPaths=new Set(['/api/chat/send','/api/chat/peer','/api/group/send','/api/group/debate']);
const scenarios=[
 {id:'goals',title:'Planejamento de metas',question:'planejamento de metas',proposition:'A reserva fictícia cobre a meta?',facts:[{factId:'target',description:'Meta fictícia: 60000 centavos.'},{factId:'reserve',description:'Reserva fictícia: 30000 centavos.'}]},
 {id:'gaming',title:'Compra de jogo',question:'comprar jogo',proposition:'É prudente comprar o jogo fictício agora?',facts:[{factId:'price',description:'Jogo fictício: 18000 centavos.'},{factId:'budget',description:'Orçamento de lazer fictício: 10000 centavos.'}]},
 {id:'cash',title:'Fluxo de caixa',question:'fluxo de caixa',proposition:'A renda fictícia cobre as despesas informadas?',facts:[{factId:'income',description:'Renda fictícia: 120000 centavos.'},{factId:'expenses',description:'Despesas fictícias: 85000 centavos.'}]}
];
const pages={'/':['workspace.html','text/html; charset=utf-8'],'/workspace-client.mjs':['workspace-client.mjs','text/javascript; charset=utf-8'],'/workspace.css':['workspace.css','text/css; charset=utf-8']};
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
async function body(req){
 if(req.headers['content-type']!=='application/json')throw Error('invalid content type');
 const chunks=[];let n=0;
 for await(const c of req){n+=c.length;if(n>2048)throw Error('oversized request');chunks.push(c);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function createIntelligenceWorkspace(config,options={}){
 const cfg={...config},token=randomBytes(32).toString('hex');
 // Validate configuration before starting the listener.
 const first=scenarios[0];prepareSupervisedModelCouncil({question:first.question,proposition:first.proposition,facts:first.facts,fixtureOnly:true,allowLocalInference:true,maxCouncilMs:600000,approvalWindowMs:120000},cfg);
 let pending=null,active=null;
 let personality=createPersonalityState('fixture');
 const automatic=options.automatic===true;
 const queue=createLocalInferenceQueue(options.queuePolicy);
 const queueEnabled=automatic;
 const energyObserver=options.resourceDependencies?.observeEnergy??(options.resourceDependencies?.observe?null:observeHostEnergy);
 const gpuObserver=options.resourceDependencies?.observeGpu??(options.resourceDependencies?.observe?null:observeHostGpu);
 const hardwarePolicy={...options.policy,adaptiveHardware:true,adaptiveEnergy:Boolean(energyObserver),adaptiveGpu:Boolean(gpuObserver),maxTokens:cfg.maxTokens};
 const guard=createResourcePressureMonitor({observe:options.resourceDependencies?.observe,policy:hardwarePolicy,observeEnergy:energyObserver,observeGpu:gpuObserver,intervalMs:options.pressureIntervalMs??2000});
 const selector=automatic?createAutomaticModelSelector(cfg,hardwarePolicy,{...options.resourceDependencies,observeEnergy:energyObserver,observeGpu:gpuObserver}):null;
 const chat=createLocalModelConversations(cfg,()=>personality,selector);
 const group=createLocalModelGroup(cfg,()=>personality,selector);
 const cases=listSpecialistEvaluationCases().map(({agentId,question,facts})=>({agentId,question,facts}));
 const agents=listAgentCatalog().visibleAgents.map(({id,name,title})=>({id,name,title,portraitUrl:workspacePortraitUrl(id),portraitKind:'FICTIONAL_ILLUSTRATION'}));
 const s=createServer(async(req,res)=>{
  res.setHeader('cache-control','no-store');
  res.setHeader('x-content-type-options','nosniff');
  res.setHeader('referrer-policy','no-referrer');
  res.setHeader('content-security-policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const send=(status,data)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}};
  const host='127.0.0.1:'+s.address().port,origin='http://'+host;
  if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)return send(403,{error:'ORIGIN_DENIED'});
  try{
   if(req.method==='GET'&&Object.hasOwn(pages,req.url)){
    const [file,type]=pages[req.url];res.writeHead(200,{'content-type':type});res.end(await readFile(new URL(file,import.meta.url)));return;
   }
   if(req.method==='GET'){
    const match=/^\/portraits\/([a-z-]+)\.svg$/.exec(req.url);
    if(match){const svg=getWorkspacePortrait(match[1]);if(!svg)return send(404,{error:'NOT_FOUND'});
     res.writeHead(200,{'content-type':'image/svg+xml; charset=utf-8'});res.end(svg);return;}
   }
   if(req.method==='GET'&&req.url==='/api/catalog')return send(200,{agents,cases,scenarios,token,model:cfg.model,automaticRoutingEnabled:automatic,queueEnabled,fixtureOnly:true,liveInferenceAttested:false});
   if(req.method!=='POST'||!['/api/individual','/api/plan','/api/approve','/api/cancel','/api/chat/read','/api/chat/send','/api/chat/clear','/api/chat/peer','/api/personality/read','/api/personality/change','/api/group/read','/api/group/configure','/api/group/clear','/api/group/send','/api/group/debate','/api/resources/plan','/api/runtime/status','/api/queue/status'].includes(req.url))return send(404,{error:'NOT_FOUND'});
   if(req.headers.origin!==origin||req.headers['x-workspace-token']!==token)return send(403,{error:'APPROVAL_CHANNEL_DENIED'});
   const b=await body(req);
   if(req.url==='/api/cancel'){
    if(!exact(b,[]))return send(400,{error:'INVALID_REQUEST'});
    if(active){active.abort();return send(200,{status:'CANCELLATION_REQUESTED'});}
    pending=null;return send(200,{status:'PLAN_DISCARDED'});
   }
   if(req.url==='/api/chat/read'){
    if(!exact(b,['agentId']))return send(400,{error:'INVALID_REQUEST'});
    return send(200,chat.read(b.agentId));
   }
   if(req.url==='/api/personality/read'){
    if(!exact(b,['agentId']))return send(400,{error:'INVALID_REQUEST'});
    return send(200,{...resolvePersonality(personality,'fixture',b.agentId),options:describePersonalityOptions()});
   }
   if(req.url==='/api/group/read'){
    if(!exact(b,[]))return send(400,{error:'INVALID_REQUEST'});
    return send(200,group.read());
   }
   if(req.url==='/api/queue/status'){
    if(!exact(b,[]))return send(400,{error:'INVALID_REQUEST'});
    return send(200,{...queue.read(),queueEnabled,resourceGuard:guard.read()});
   }
   if(queueEnabled&&queuedPaths.has(req.url)){
    // Validate the envelope before queueing; core methods recheck revisions
    // and membership at dispatch, not admission.
    const peer=req.url==='/api/chat/peer',debate=req.url==='/api/group/debate',collective=req.url.startsWith('/api/group/');
    const keys=debate?['turnId','sourceAgentId','targetAgentId','maxRounds','expectedRevision','fixtureOnly']:collective?['message','targetAgentId','expectedRevision','fixtureOnly']:peer?['sourceAgentId','targetAgentId','message','expectedRevision','fixtureOnly']:['agentId','message','expectedRevision','fixtureOnly'];
    if(!exact(b,keys)||b.fixtureOnly!==true)return send(400,{error:'INVALID_REQUEST'});
    if(active&&!queue.read().running)return send(409,{error:'WORKSPACE_BUSY'});
    const controller=new AbortController(),abort=()=>controller.abort();
    res.once('close',abort);
    try{
     const result=await queue.submit(collective?'COLLECTIVE':'INTERACTIVE',async signal=>{
      if(signal.aborted)return {status:'CANCELLED'};
      pending=null;active=controller;
      try{
       const input={...b,allowLocalInference:true};
       return await guard.run(controller,guardSignal=>debate?group.debate(input,guardSignal):collective?group.send(input,guardSignal):peer?chat.consultPeer(input,guardSignal):chat.send(input,guardSignal));
      }finally{active=null;}
     },controller.signal);
     if(result.status!=='EXECUTED')return send(result.status==='QUEUE_FULL'?429:409,{error:result.status});
     if(result.value.status==='QUEUE_CANCELLED')return send(409,{error:'QUEUE_CANCELLED'});
     return send(200,{...result.value,queueWaitMs:result.queueWaitMs});
    }finally{res.off('close',abort);}
   }
   if(active||queue.read().running)return send(409,{error:'WORKSPACE_BUSY'});
   if(req.url==='/api/runtime/status'){
    if(!exact(b,[]))return send(400,{error:'INVALID_REQUEST'});
    active=new AbortController();const controller=active;
    const abort=()=>controller.abort();res.once('close',abort);
    try{return send(200,await readRuntimeDiagnostics(cfg.port,controller.signal));}
    finally{res.off('close',abort);active=null;}
   }
   if(req.url==='/api/resources/plan'){
    if(!exact(b,['taskKind','question','reserveMiB','maxModelMiB','fixtureOnly'])||b.fixtureOnly!==true)return send(400,{error:'INVALID_REQUEST'});
    active=new AbortController();const controller=active;
    const abort=()=>controller.abort();res.once('close',abort);
    try{return send(200,await inspectAndPlanLocalModels(b,cfg.port,controller.signal));}
    finally{res.off('close',abort);active=null;}
   }
   if(req.url==='/api/group/configure')return send(200,group.configure(b));
   if(req.url==='/api/group/clear'){
    if(!exact(b,['expectedRevision']))return send(400,{error:'INVALID_REQUEST'});
    return send(200,group.clear(b.expectedRevision));
   }
   if(req.url==='/api/group/debate'){
    if(!exact(b,['turnId','sourceAgentId','targetAgentId','maxRounds','expectedRevision','fixtureOnly'])||b.fixtureOnly!==true)return send(400,{error:'INVALID_REQUEST'});
    pending=null;active=new AbortController();const controller=active;
    const abort=()=>controller.abort();res.once('close',abort);
    try{return send(200,await group.debate({...b,allowLocalInference:true},controller.signal));}
    finally{res.off('close',abort);active=null;}
   }
   if(req.url==='/api/group/send'){
    if(!exact(b,['message','targetAgentId','expectedRevision','fixtureOnly'])||b.fixtureOnly!==true)return send(400,{error:'INVALID_REQUEST'});
    pending=null;active=new AbortController();const controller=active;
    const abort=()=>controller.abort();res.once('close',abort);
    try{return send(200,await group.send({...b,allowLocalInference:true},controller.signal));}
    finally{res.off('close',abort);active=null;}
   }
   if(req.url==='/api/personality/change'){
    if(!b||!exact(b,b.action==='PATCH'?['agentId','action','expectedRevision','patch']:b.action==='APPLY_PRESET'?['agentId','action','expectedRevision','preset']:['agentId','action','expectedRevision'])||!['PATCH','APPLY_PRESET','RESET'].includes(b.action))return send(400,{error:'INVALID_PERSONALITY_COMMAND'});
    const {agentId,...command}=b;
    if(command.expectedRevision!==personality.revision)return send(409,{error:'STALE_PERSONALITY'});
    personality=changePersonality(personality,'fixture',{...command,target:{kind:'AGENT',agentId}});
    return send(200,{...resolvePersonality(personality,'fixture',agentId),options:describePersonalityOptions()});
   }
   if(req.url==='/api/chat/clear'){
    if(!exact(b,['agentId','expectedRevision']))return send(400,{error:'INVALID_REQUEST'});
    return send(200,chat.clear(b.agentId,b.expectedRevision));
   }
   if(req.url==='/api/chat/send'||req.url==='/api/chat/peer'){
    const peer=req.url==='/api/chat/peer';
    if(!exact(b,peer?['sourceAgentId','targetAgentId','message','expectedRevision','fixtureOnly']:['agentId','message','expectedRevision','fixtureOnly'])||b.fixtureOnly!==true)return send(400,{error:'INVALID_REQUEST'});
    pending=null;active=new AbortController();const controller=active;
    const abort=()=>controller.abort();res.once('close',abort);
    try{return send(200,await (peer?chat.consultPeer({...b,allowLocalInference:true},controller.signal):chat.send({...b,allowLocalInference:true},controller.signal)));}
    finally{res.off('close',abort);active=null;}
   }
   if(req.url==='/api/plan'){
    const c=exact(b,['scenarioId'])&&scenarios.find(c=>c.id===b.scenarioId);
    if(!c)return send(400,{error:'INVALID_SCENARIO'});
    pending=prepareSupervisedModelCouncil({question:c.question,proposition:c.proposition,facts:c.facts,fixtureOnly:true,allowLocalInference:true,maxCouncilMs:600000,approvalWindowMs:120000},cfg);
    return send(200,pending.plan);
   }
   if(req.url==='/api/individual'){
    if(!exact(b,['agentId'])||!cases.some(c=>c.agentId===b.agentId))return send(400,{error:'INVALID_SPECIALIST'});
    pending=null;active=new AbortController();const controller=active;
    const abort=()=>controller.abort();res.once('close',abort);
    try{return send(200,await runSpecialistEvaluation([b.agentId],cfg,controller.signal));}
    finally{res.off('close',abort);active=null;}
   }
   if(!exact(b,['planDigest','approved'])||typeof b.approved!=='boolean'||!pending||pending.plan.planDigest!==b.planDigest)return send(409,{error:'PLAN_NOT_CURRENT'});
   const plan=pending;pending=null;active=new AbortController();const controller=active;
   const abort=()=>controller.abort();res.once('close',abort);
   try{return send(200,await plan.execute(b,controller.signal));}
   finally{res.off('close',abort);active=null;}
  }catch{return send(400,{error:'WORKSPACE_REQUEST_FAILED'});}
 });
 return s;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),fixed=args.includes('--fixed'),tags=args.filter(x=>x!=='--fixed');
 const model=tags[0]??'qwen2.5:1.5b';
 if(tags.length>1){console.error('Uso: node tooling/ai/workspace-server.mjs [modelo-local-instalado] [--fixed]');process.exitCode=2;}
 else{
  const s=createIntelligenceWorkspace({model,port:11434,timeoutMs:120000,maxTokens:768},{automatic:!fixed});
  s.listen(8787,'127.0.0.1',()=>console.log('Intelligence Workspace: http://127.0.0.1:8787 — somente cenários fictícios.'));
 }
}
