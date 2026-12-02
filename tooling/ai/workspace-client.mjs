const $=id=>document.getElementById(id);
let catalog=null,selected=null,plan=null,busy=false;
let chatState=null,chatLoad=0;
const photos=new Map();let photoSelection=0;
let personality=null,personalityLoad=0,personalityDraft={};
let groupState=null;
const names=id=>catalog.agents.find(a=>a.id===id)?.name??id;
const el=(tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
function avatar(agentId,cls='avatar'){
 const a=catalog.agents.find(a=>a.id===agentId),img=document.createElement('img');
 img.className=cls;img.alt='';img.src=photos.get(agentId)??a.portraitUrl;img.decoding='async';
 img.addEventListener('error',()=>{if(img.getAttribute('src')!==a.portraitUrl)img.src=a.portraitUrl;},{once:true});
 return img;
}
function profileHeader(agent){
 $('chat-title').textContent=agent.name;$('chat-role').textContent=agent.title+' · Assistente IA';
 const root=$('chat-profile');root.querySelector('img')?.remove();root.prepend(avatar(agent.id,'avatar avatar-large'));
}
function refreshPortraits(){
 for(const b of $('agents').children){b.querySelector('img')?.remove();b.prepend(avatar(b.dataset.id));}
 if(selected)profileHeader(catalog.agents.find(a=>a.id===selected));
 if(chatState?.agentId===selected)renderChat(chatState);
 if(groupState)renderGroup(groupState);
}
function controls(){
 $('queue-status-button').disabled=!catalog;
 $('runtime-status-button').disabled=busy||!catalog;
 $('resource-plan').disabled=busy||!catalog||!$('resource-question').value.trim();
 $('ask').disabled=busy||!selected;$('prepare').disabled=busy||!catalog;
 $('approve').disabled=busy||!plan;$('decline').disabled=busy||!plan;$('cancel').disabled=!busy;
 const ready=!busy&&chatState?.agentId===selected;
 $('chat-send').disabled=!ready||!$('chat-consent').checked||!$('chat-message').value.trim();
 $('chat-forward').disabled=$('chat-send').disabled||!$('chat-peer').value;
 $('chat-clear').disabled=!ready;
 $('profile-photo').disabled=busy||!selected;$('profile-reset').disabled=busy||!photos.has(selected);
 const pr=!busy&&personality?.agentId===selected;
 for(const id of ['personality-preset','personality-apply','personality-reset'])$(id).disabled=!pr;
 $('personality-save').disabled=!pr||!Object.keys(personalityDraft).length;
 for(const x of $('personality-controls').querySelectorAll('input,select'))x.disabled=!pr;
 groupControls();
 for(const b of $('agents').children)b.disabled=busy;
}
async function api(path,data){
 const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json','x-workspace-token':catalog.token},body:JSON.stringify(data)});
 const v=await r.json();if(!r.ok)throw Error(v.error??'Falha na solicitação');return v;
}
function selectAgent(agent){
 if(busy)return;
 selected=agent.id;$('agent-title').textContent=agent.name+' — '+agent.title;
 const c=catalog.cases.find(c=>c.agentId===agent.id);$('question').textContent=c.question;
 $('facts').replaceChildren(...c.facts.map(f=>el('li',f.description)));
 $('answer').replaceChildren();for(const b of $('agents').children)b.setAttribute('aria-pressed',String(b.dataset.id===selected));
 photoSelection++;$('profile-photo').value='';$('profile-status').textContent='';profileHeader(agent);
 $('chat-message').value='';$('chat-consent').checked=false;
 $('chat-peer').replaceChildren(...catalog.agents.filter(a=>a.id!==selected).map(a=>{const o=el('option',a.name);o.value=a.id;return o;}));
 loadChat(selected);loadPersonality(selected);controls();
}
function renderCouncil(v){
 const root=$('council');root.replaceChildren(el('h3','Resultado: '+v.status));
 if(!v.council)return;
 root.append(el('p','Respostas não verificadas · divergências: '+v.council.disagreements.length+' · revisão humana necessária'));
 for(const a of v.council.assessments){const box=el('div','','opinion');const head=el('div','','opinion-header');head.append(avatar(a.agentId,'avatar avatar-message'),el('strong',names(a.agentId)+' — '+(a.opinion?.position??a.status)));box.append(head,el('p',a.opinion?.reason??'Sem avaliação disponível.'));root.append(box);}
 for(const a of v.council.reviews){const box=el('div','','opinion');const head=el('div','','opinion-header');head.append(avatar(a.agentId,'avatar avatar-message'),el('strong',names(a.agentId)+' revisou '+names(a.targetAgentId)+' — '+(a.opinion?.verdict??a.status)));box.append(head,el('p',a.opinion?.reason??'Sem revisão disponível.'));root.append(box);}
}
async function execute(action){
 if(!plan||busy)return;const digest=plan.planDigest;plan=null;busy=true;controls();$('council').textContent='Processando…';
 try{renderCouncil(await api('/api/approve',{planDigest:digest,approved:action}));}catch(e){$('council').textContent=e.message;}
 finally{busy=false;controls();}
}
$('ask').addEventListener('click',async()=>{
 if(busy||!selected)return;const agent=selected;plan=null;$('plan').replaceChildren();busy=true;controls();$('answer').textContent='Consultando…';
 try{const v=await api('/api/individual',{agentId:agent});const r=v.results[0];
 if(selected===agent)$('answer').replaceChildren(el('strong',r.evaluation?.status??r.status),el('p',r.evaluation?.explanation??'Nenhuma resposta estruturada disponível.'),el('p','Revisão humana necessária.'));
 }catch(e){if(selected===agent)$('answer').textContent=e.message;}finally{busy=false;controls();}
});
$('prepare').addEventListener('click',async()=>{
 if(busy)return;plan=null;busy=true;controls();$('plan').textContent='Preparando…';$('council').replaceChildren();
 try{const v=await api('/api/plan',{scenarioId:$('scenario').value});if(v.status==='AWAITING_APPROVAL')plan=v;
 $('plan').replaceChildren(el('strong',v.status),el('p',v.proposition??v.reason??''),el('p',(v.participants??[]).map(names).join(' · ')),el('p','Chamadas máximas: '+(v.maximumModelCalls??0)));
 }catch(e){$('plan').textContent=e.message;}finally{busy=false;controls();}
});
$('approve').addEventListener('click',()=>execute(true));$('decline').addEventListener('click',()=>execute(false));
$('cancel').addEventListener('click',async()=>{try{await api('/api/cancel',{});}catch(e){$('council').textContent=e.message;}});
function showRouting(v){
 if(v.resourceGuard)renderPressure(v.resourceGuard);
 if(Number.isFinite(v.queueWaitMs))$('queue-summary').textContent='Espera na fila: '+Math.round(v.queueWaitMs)+' ms';
 if(!v.routing)return;
 const r=v.routing;
 $('auto-routing').textContent=r.model?'Última seleção automática: '+r.model+' · estimativa de memória, resposta não verificada':'Seleção automática bloqueada: '+r.status;
 if(r.gpu)$('auto-routing').append(document.createTextNode(' · backend solicitado: '+r.gpu.requestedBackend+' (não verificado)'));
 if(r.lifecycle)$('auto-routing').append(document.createTextNode(' · retenção solicitada: '+r.lifecycle.keepAliveSeconds+' s'));
 const metrics=[v.runtime,...(v.attempt??[]).map(a=>a.runtime),...(v.dialogue?.messages??[]).map(a=>a.runtime)].filter(Boolean);
 const times=metrics.map(m=>m.providerLoadMs).filter(Number.isFinite);
 if(times.length)$('auto-routing').append(document.createTextNode(' · carregamento informado: '+Math.round(times.reduce((a,b)=>a+b,0))+' ms'));
}
function renderChat(v){
 showRouting(v);
 chatState=v;const root=$('chat-history');root.replaceChildren();
 for(const turn of v.turns){
  const user=el('div','','chat-line chat-line-user'),userBubble=el('div','','chat-user');
  userBubble.append(el('strong','Você','message-name'),el('div',turn.message));user.append(userBubble);root.append(user);
  const reply=el('div','','chat-line'),bubble=el('div','','chat-reply');
  const name=el('strong',names(v.agentId),'message-name');if(turn.model)name.append(document.createTextNode(' · '+turn.model));
  bubble.append(name,el('div',turn.reply));reply.append(avatar(v.agentId,'avatar avatar-message'),bubble);root.append(reply);
 }
 if(!v.turns.length)root.append(el('p','Nenhuma mensagem nesta conversa.'));
 $('chat-status').textContent=v.status??'Histórico temporário · revisão humana necessária.';
}
async function loadChat(agentId){
 const n=++chatLoad;chatState=null;$('chat-history').replaceChildren();controls();
 try{const v=await api('/api/chat/read',{agentId});if(n===chatLoad&&selected===agentId)renderChat(v);}
 catch(e){if(n===chatLoad)$('chat-status').textContent=e.message;}finally{controls();}
}
async function sendChat(peer){
 if(busy||!chatState||chatState.agentId!==selected||!$('chat-consent').checked)return;
 const message=$('chat-message').value.trim(),source=selected,target=peer?$('chat-peer').value:source;
 if(!message||!target)return;
 busy=true;plan=null;$('plan').replaceChildren();controls();$('chat-status').textContent='Consultando…';
 try{
  const state=peer?await api('/api/chat/read',{agentId:target}):chatState;
  const v=await api(peer?'/api/chat/peer':'/api/chat/send',peer?{sourceAgentId:source,targetAgentId:target,message,expectedRevision:state.revision,fixtureOnly:true}:{agentId:source,message,expectedRevision:state.revision,fixtureOnly:true});
  showRouting(v);
  if(v.status==='UNVERIFIED_MODEL_REPLY'){
   $('chat-message').value='';$('chat-consent').checked=false;
   if(peer){busy=false;selectAgent(catalog.agents.find(a=>a.id===target));return;}
  }
  if(!peer)renderChat(v);else $('chat-status').textContent=v.status;
 }catch(e){$('chat-status').textContent=e.message;}finally{busy=false;controls();}
}
$('chat-message').addEventListener('input',controls);$('chat-consent').addEventListener('change',controls);$('chat-peer').addEventListener('change',controls);
$('chat-send').addEventListener('click',()=>sendChat(false));$('chat-forward').addEventListener('click',()=>sendChat(true));
$('chat-clear').addEventListener('click',async()=>{
 if(busy||!chatState||chatState.agentId!==selected)return;
 busy=true;controls();try{renderChat(await api('/api/chat/clear',{agentId:selected,expectedRevision:chatState.revision}));}
 catch(e){$('chat-status').textContent=e.message;}finally{busy=false;controls();}
});
$('profile-photo').addEventListener('change',async()=>{
 const file=$('profile-photo').files[0],id=selected,n=++photoSelection;
 if(!file||!id||busy)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){$('profile-status').textContent='Use JPG, PNG ou WebP de até 2 MB.';$('profile-photo').value='';return;}
 const url=URL.createObjectURL(file),img=new Image();img.src=url;
 try{await img.decode();if(img.naturalWidth<1||img.naturalHeight<1||img.naturalWidth>4096||img.naturalHeight>4096)throw Error('invalid image');
  if(n!==photoSelection||id!==selected||busy){URL.revokeObjectURL(url);return;}
  const old=photos.get(id);photos.set(id,url);refreshPortraits();if(old)URL.revokeObjectURL(old);
  $('profile-status').textContent='Foto local atualizada.';controls();
 }catch{URL.revokeObjectURL(url);if(n===photoSelection)$('profile-status').textContent='Não foi possível abrir a foto.';}
 finally{if(n===photoSelection)$('profile-photo').value='';}
});
$('profile-reset').addEventListener('click',()=>{
 if(busy||!selected)return;photoSelection++;const old=photos.get(selected);photos.delete(selected);refreshPortraits();if(old)URL.revokeObjectURL(old);
 $('profile-status').textContent='Retrato padrão restaurado.';controls();
});
const traitLabels={formality:'Formalidade',humor:'Humor',sarcasm:'Sarcasmo',assertiveness:'Assertividade',empathy:'Empatia',creativity:'Criatividade',curiosity:'Curiosidade',energy:'Energia',patience:'Paciência',initiative:'Iniciativa',caution:'Cautela',emojiIntensity:'Emojis',allowProfanity:'Permitir palavrões',correctPortuguese:'Corrigir português',useSlang:'Usar gírias',offerClarifyingQuestions:'Fazer perguntas de esclarecimento',offerTeaching:'Oferecer explicações',language:'Idioma',regionalStyle:'Estilo regional',responseLength:'Extensão da resposta',explanationDepth:'Profundidade',disagreementStyle:'Modo de discordar',structure:'Estrutura'};
const optionLabels={PROFESSIONAL:'Profissional',RELAXED:'Descontraído',CARIOCA:'Carioca',TEACHER:'Professor',DIRECT:'Direto',STANDARD:'Padrão',INFORMAL:'Informal',SHORT:'Curta',BALANCED:'Equilibrada',DETAILED:'Detalhada',SIMPLE:'Simples',TECHNICAL:'Técnica',GENTLE:'Gentil',SOCRATIC:'Socrática',NATURAL:'Natural',STRUCTURED:'Estruturada',STEP_BY_STEP:'Passo a passo','pt-BR':'Português (Brasil)','en-US':'Inglês','es-ES':'Espanhol'};
function optionsInto(select,values){
 select.replaceChildren(...values.map(value=>{const o=el('option',optionLabels[value]??value);o.value=value;return o;}));
}
function renderPersonality(v){
 personality=v;personalityDraft={};$('personality-title').textContent='Personalidade de '+names(v.agentId);
 optionsInto($('personality-preset'),v.options.presets);
 const root=$('personality-controls');root.replaceChildren();
 const change=(key,value)=>{if(value===v.preferences[key])delete personalityDraft[key];else personalityDraft[key]=value;controls();};
 for(const key of v.options.traits){
  const label=el('label','','trait-control'),heading=el('span',traitLabels[key]??key),out=el('output',String(v.preferences[key]));
  const input=document.createElement('input');input.type='range';input.min='0';input.max='100';input.value=String(v.preferences[key]);input.setAttribute('aria-label',traitLabels[key]??key);
  input.addEventListener('input',()=>{out.textContent=input.value;change(key,Number(input.value));});
  const row=el('span','','trait-heading');row.append(heading,out);label.append(row,input);root.append(label);
 }
 for(const key of v.options.booleanFields){
  const label=el('label','','trait-toggle'),input=document.createElement('input');input.type='checkbox';input.checked=v.preferences[key];
  input.addEventListener('change',()=>change(key,input.checked));label.append(input,document.createTextNode(traitLabels[key]??key));root.append(label);
 }
 for(const [key,values] of Object.entries(v.options.options)){
  const label=el('label',traitLabels[key]??key,'trait-control'),select=document.createElement('select');optionsInto(select,values);select.value=v.preferences[key];
  select.addEventListener('change',()=>change(key,select.value));label.append(select);root.append(label);
 }
 $('personality-status').textContent='Configuração temporária · revisão '+v.revision;
 controls();
}
async function loadPersonality(agentId){
 const n=++personalityLoad;personality=null;personalityDraft={};$('personality-controls').replaceChildren();controls();
 try{const v=await api('/api/personality/read',{agentId});if(n===personalityLoad&&selected===agentId)renderPersonality(v);}
 catch(e){if(n===personalityLoad)$('personality-status').textContent=e.message;}finally{controls();}
}
async function updatePersonality(action,fields={}){
 if(busy||!personality||personality.agentId!==selected)return;
 busy=true;controls();
 try{renderPersonality(await api('/api/personality/change',{agentId:selected,action,expectedRevision:personality.revision,...fields}));}
 catch(e){$('personality-status').textContent=e.message;if(e.message==='STALE_PERSONALITY')await loadPersonality(selected);}
 finally{busy=false;controls();}
}
$('personality-apply').addEventListener('click',()=>updatePersonality('APPLY_PRESET',{preset:$('personality-preset').value}));
$('personality-save').addEventListener('click',()=>updatePersonality('PATCH',{patch:{...personalityDraft}}));
$('personality-reset').addEventListener('click',()=>updatePersonality('RESET'));
function groupControls(){
 const editable=!busy&&groupState&&!groupState.busy;
 const checks=[...$('group-members').querySelectorAll('input')],count=checks.filter(c=>c.checked).length;
 for(const c of checks)c.disabled=!editable||groupState.turns.length>0;
 $('group-configure').disabled=!editable||groupState.turns.length>0||count<2||count>5;
 $('group-target').disabled=!editable||!groupState.participants.length;
 $('group-send').disabled=!editable||groupState.participants.length<2||!$('group-consent').checked||!$('group-message').value.trim();
 $('group-clear').disabled=!editable||groupState.turns.length===0;
 const hasTurn=Boolean($('debate-turn').value);
 for(const id of ['debate-turn','debate-source','debate-target','debate-rounds','debate-consent'])$(id).disabled=!editable||!hasTurn;
 $('debate-start').disabled=!editable||!hasTurn||!$('debate-consent').checked||!$('debate-source').value||!$('debate-target').value||$('debate-source').value===$('debate-target').value;
}
function renderGroup(v){
 showRouting(v);
 groupState=v;
 for(const c of $('group-members').querySelectorAll('input'))c.checked=v.participants.includes(c.value);
 const target=$('group-target').value;
 $('group-target').replaceChildren(...['',...v.participants].map(id=>{const o=el('option',id?names(id):'Todos os participantes');o.value=id;return o;}));
 $('group-target').value=v.participants.includes(target)?target:'';
 $('group-avatars').replaceChildren(...v.participants.map(id=>{const a=avatar(id);a.title=names(id);return a;}));
 const root=$('group-history');root.replaceChildren();
 for(const turn of v.turns){
  const user=el('div','','chat-line chat-line-user'),bubble=el('div','','chat-user');
  bubble.append(el('strong','Você · '+(turn.targetAgentId?names(turn.targetAgentId):'Todos'),'message-name'),el('div',turn.message));user.append(bubble);root.append(user);
  for(const r of turn.replies){
   const line=el('div','','chat-line'),b=el('div','','chat-reply');b.append(el('strong',names(r.agentId)+(turn.model?' · '+turn.model:''),'message-name'),el('div',r.reply??('Sem resposta: '+r.status)));line.append(avatar(r.agentId,'avatar avatar-message'),b);root.append(line);
  }
  if(turn.dialogue){
   root.append(el('p','Debate · '+turn.dialogue.status));
   for(const r of turn.dialogue.messages){
    const line=el('div','','chat-line'),b=el('div','','chat-reply');
    b.append(el('strong',names(r.agentId)+' → '+names(r.targetAgentId)+' · '+(r.opinion?.kind??r.status),'message-name'),el('div',r.opinion?.text??'Sem resposta válida.'));
    line.append(avatar(r.agentId,'avatar avatar-message'),b);root.append(line);
   }
  }
 }
 if(!v.turns.length)root.append(el('p','Nenhuma mensagem no grupo.'));
 const old=$('debate-turn').value,eligible=v.turns.filter(t=>!t.dialogue&&t.replies.filter(r=>r.reply!==null).length>=2);
 $('debate-turn').replaceChildren(...eligible.map(t=>{const o=el('option','Rodada '+t.turnId);o.value=String(t.turnId);return o;}));
 if(eligible.some(t=>String(t.turnId)===old))$('debate-turn').value=old;
 debateParticipants();
 $('group-status').textContent=v.status??'Histórico temporário · opiniões não verificadas.';
 groupControls();
}
function debateParticipants(){
 const turn=groupState?.turns.find(t=>String(t.turnId)===$('debate-turn').value);
 const ids=turn?.replies.filter(r=>r.reply!==null).map(r=>r.agentId)??[];
 for(const key of ['debate-source','debate-target']){
  const old=$(key).value;$(key).replaceChildren(...ids.map(id=>{const o=el('option',names(id));o.value=id;return o;}));
  if(ids.includes(old))$(key).value=old;else if(key==='debate-target'&&ids.length>1)$(key).value=ids[1];
 }
 groupControls();
}
$('debate-turn').addEventListener('change',()=>{$('debate-consent').checked=false;debateParticipants();});
for(const id of ['debate-source','debate-target','debate-rounds'])$(id).addEventListener('change',()=>{$('debate-consent').checked=false;groupControls();});
$('debate-consent').addEventListener('change',groupControls);
$('debate-start').addEventListener('click',()=>{
 if($('debate-start').disabled)return;
 const data={turnId:Number($('debate-turn').value),sourceAgentId:$('debate-source').value,targetAgentId:$('debate-target').value,maxRounds:Number($('debate-rounds').value),expectedRevision:groupState.revision,fixtureOnly:true};
 $('debate-consent').checked=false;plan=null;$('plan').replaceChildren();groupAction('/api/group/debate',data);
});
async function groupAction(path,data){
 if(busy)return;busy=true;controls();$('group-status').textContent='Processando…';
 try{const v=await api(path,data);renderGroup(v);
 if(path==='/api/group/send'&&['GROUP_REPLIES_AVAILABLE','PARTIAL_GROUP_REPLIES'].includes(v.status)){$('group-message').value='';$('group-consent').checked=false;}
 if(v.status==='NO_GROUP_REPLIES'||v.status==='CANCELLED')$('group-status').textContent=v.status+' · '+(v.attempt??[]).map(r=>names(r.agentId)+': '+r.status).join(' · ');
 }catch(e){$('group-status').textContent=e.message;}
 finally{busy=false;controls();}
}
$('group-configure').addEventListener('click',()=>groupAction('/api/group/configure',{participants:[...$('group-members').querySelectorAll('input:checked')].map(c=>c.value),expectedRevision:groupState.revision}));
$('group-clear').addEventListener('click',()=>groupAction('/api/group/clear',{expectedRevision:groupState.revision}));
$('group-send').addEventListener('click',()=>{if($('group-send').disabled)return;plan=null;$('plan').replaceChildren();groupAction('/api/group/send',{message:$('group-message').value.trim(),targetAgentId:$('group-target').value||null,expectedRevision:groupState.revision,fixtureOnly:true});});
$('group-message').addEventListener('input',groupControls);$('group-consent').addEventListener('change',groupControls);
$('resource-question').addEventListener('input',controls);
$('resource-plan').addEventListener('click',async()=>{
 if(busy||!catalog)return;
 busy=true;controls();$('resource-result').textContent='Consultando inventário local…';
 try{
  const v=await api('/api/resources/plan',{taskKind:$('resource-kind').value,question:$('resource-question').value.trim(),reserveMiB:Number($('resource-reserve').value),maxModelMiB:Number($('resource-budget').value),fixtureOnly:true});
  const gib=n=>(n/1073741824).toFixed(2)+' GiB';
  const root=$('resource-result');root.replaceChildren(el('strong',v.suggestedModel?'Candidato experimental: '+v.suggestedModel:v.status),el('p','Memória observada: '+gib(v.resources.availableBytes)+' disponíveis · orçamento estimado: '+gib(v.budgetBytes)),el('p','Estimativa heurística, não garantia de capacidade ou qualidade. Modelo do chat inalterado.'));
  for(const m of v.models)root.append(el('p',m.model+' · '+gib(m.estimatedMemoryBytes)+' estimados · '+(m.eligible?'Dentro do limite':'Fora do limite')));
 }catch(e){$('resource-result').textContent=e.message;}finally{busy=false;controls();}
});
$('runtime-status-button').addEventListener('click',async()=>{
 if(busy||!catalog)return;
 busy=true;controls();$('runtime-status-result').textContent='Consultando modelos residentes…';
 try{
  const v=await api('/api/runtime/status',{}),gib=n=>(n/1073741824).toFixed(2)+' GiB';
  const root=$('runtime-status-result');
  root.replaceChildren(el('p','RAM disponível observada: '+gib(v.resources.availableBytes)),el('p','Residência informada pelo Ollama: '+v.residency.status));
  for(const m of v.residency.models)root.append(el('p',m.model+' · tamanho informado '+gib(m.reportedBytes)+' · VRAM '+gib(m.reportedVramBytes)+' · expiração '+(m.expiresAt?new Date(m.expiresAt).toLocaleString('pt-BR'):'indisponível')));
  if(v.residency.status==='RESIDENCY_REPORTED'&&!v.residency.models.length)root.append(el('p','Nenhum modelo residente informado.'));
 }catch(e){$('runtime-status-result').textContent=e.message;}finally{busy=false;controls();}
});
function renderPressure(g){
 if(!g)return;
 const gib=n=>(n/1073741824).toFixed(2)+' GiB';
 $('pressure-summary').textContent=(g.stopReason?'Interrupção solicitada: '+g.stopReason:g.active?'Monitor ativo: '+g.status:'Monitor em repouso')+(g.lastSample?' · RAM disponível '+gib(g.lastSample.availableBytes)+' · CPUs lógicas '+g.lastSample.logicalCpuCount:'')+' · '+g.samples+' amostras';
 if(g.energy){const e=g.energy.telemetry,show=(n,s)=>n===null?'indisponível':n.toFixed(0)+s;$('pressure-summary').append(document.createTextNode(' · CPU '+show(e.cpuBusyPercent,'%')+' · temperatura '+show(e.cpuTemperatureC,' °C')+' · bateria '+show(e.batteryPercent,'%')+' · energia '+g.energy.mode));}
 if(g.gpu){const list=g.gpu.devices.map(d=>d.vendor+' '+(d.card??'')+' · carga '+(d.busyPercent===null?'indisponível':d.busyPercent+'%')+' · VRAM '+(d.memoryPercent===null?'indisponível':d.memoryPercent.toFixed(0)+'%')).join(' | ');$('pressure-summary').append(document.createTextNode(' · GPU: '+g.gpu.mode+(list?' · '+list:'')));}
}
let queuePolling=false;
async function refreshQueue(){
 if(!catalog||queuePolling)return;
 queuePolling=true;
 try{
  const v=await api('/api/queue/status',{});
  $('queue-summary').textContent=v.queueEnabled?'Em execução: '+(v.running??'nenhuma')+' · aguardando: '+v.pendingCount+'/'+v.maxPending+' · concluídas: '+v.completed+' · expiradas: '+v.expired:'Fila automática desativada.';
  renderPressure(v.resourceGuard);
 }catch(e){$('queue-summary').textContent=e.message;}finally{queuePolling=false;}
}
$('queue-status-button').addEventListener('click',refreshQueue);
setInterval(()=>{if(catalog?.queueEnabled&&!document.hidden)void refreshQueue();},2000);
try{
 const r=await fetch('/api/catalog');if(!r.ok)throw Error('Central indisponível');catalog=await r.json();
 $('provider').textContent=(catalog.automaticRoutingEnabled?'Chat em modo automático · modelo fixo para avaliações: ':'Modelo fixo: ')+catalog.model+' · inferência não atestada';$('count').textContent='('+catalog.agents.length+')';
 for(const a of catalog.agents){const b=el('button','');b.dataset.id=a.id;const label=el('span',a.name,'contact-label');label.append(el('small',a.title));b.append(avatar(a.id),label);b.addEventListener('click',()=>selectAgent(a));$('agents').append(b);}
 for(const c of catalog.scenarios){const o=el('option',c.title);o.value=c.id;$('scenario').append(o);}
 selectAgent(catalog.agents[0]);
 for(const a of catalog.agents){const label=el('label','','group-member'),c=document.createElement('input');c.type='checkbox';c.value=a.id;c.addEventListener('change',groupControls);label.append(c,avatar(a.id,'avatar avatar-message'),document.createTextNode(a.name));$('group-members').append(label);}
 renderGroup(await api('/api/group/read',{}));
}catch(e){$('provider').textContent=e.message;}controls();
