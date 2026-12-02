const $=id=>document.getElementById(id);
let catalog=null,selected=null,plan=null,busy=false;
let chatState=null,chatLoad=0;
const names=id=>catalog.agents.find(a=>a.id===id)?.name??id;
const el=(tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
function controls(){
 $('ask').disabled=busy||!selected;$('prepare').disabled=busy||!catalog;
 $('approve').disabled=busy||!plan;$('decline').disabled=busy||!plan;$('cancel').disabled=!busy;
 const ready=!busy&&chatState?.agentId===selected;
 $('chat-send').disabled=!ready||!$('chat-consent').checked||!$('chat-message').value.trim();
 $('chat-forward').disabled=$('chat-send').disabled||!$('chat-peer').value;
 $('chat-clear').disabled=!ready;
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
 $('chat-title').textContent='Conversa com '+agent.name;
 $('chat-message').value='';$('chat-consent').checked=false;
 $('chat-peer').replaceChildren(...catalog.agents.filter(a=>a.id!==selected).map(a=>{const o=el('option',a.name);o.value=a.id;return o;}));
 loadChat(selected);controls();
}
function renderCouncil(v){
 const root=$('council');root.replaceChildren(el('h3','Resultado: '+v.status));
 if(!v.council)return;
 root.append(el('p','Respostas não verificadas · divergências: '+v.council.disagreements.length+' · revisão humana necessária'));
 for(const a of v.council.assessments){const box=el('div','','opinion');box.append(el('strong',names(a.agentId)+' — '+(a.opinion?.position??a.status)),el('p',a.opinion?.reason??'Sem avaliação disponível.'));root.append(box);}
 for(const a of v.council.reviews){const box=el('div','','opinion');box.append(el('strong',names(a.agentId)+' revisou '+names(a.targetAgentId)+' — '+(a.opinion?.verdict??a.status)),el('p',a.opinion?.reason??'Sem revisão disponível.'));root.append(box);}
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
function renderChat(v){
 chatState=v;const root=$('chat-history');root.replaceChildren();
 for(const turn of v.turns){root.append(el('div',turn.message,'chat-user'),el('div',turn.reply,'chat-reply'));}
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
try{
 const r=await fetch('/api/catalog');if(!r.ok)throw Error('Central indisponível');catalog=await r.json();
 $('provider').textContent='Modelo configurado: '+catalog.model+' · inferência não atestada';$('count').textContent='('+catalog.agents.length+')';
 for(const a of catalog.agents){const b=el('button',a.name);b.dataset.id=a.id;b.append(el('small',a.title));b.addEventListener('click',()=>selectAgent(a));$('agents').append(b);}
 for(const c of catalog.scenarios){const o=el('option',c.title);o.value=c.id;$('scenario').append(o);}
 selectAgent(catalog.agents[0]);
}catch(e){$('provider').textContent=e.message;}controls();
