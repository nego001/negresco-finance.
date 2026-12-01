import {buildCognitivePlan,describePlannerObjectives} from './agent-cognitive-planner-v1.mjs';

// AI-03.2: bounded Brazilian Portuguese grammar; no LLM, model/tool execution,
// implicit monetary confirmation or reuse of prior parameters.
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable===true&&own(d,'value')};
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>data(o,k));
const known=new Set(describePlannerObjectives().map(o=>o.intent));
const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const day=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const rules=[
 ['CASH_FLOW',/^(?:(?:analise|analisar|mostre|ver|como esta|como fica|qual e) )?(?:(?:o|meu|o meu) )?(?:fluxo de caixa|saldo projetado|saldo futuro|saldo no fim do periodo)$/],
 ['CAREER_TRANSITION',/^(?:fim do contrato|encerramento do contrato|risco profissional|interrupcao de renda|quando (?:meu|o) contrato acabar|(?:e )?se (?:eu )?(?:perder o emprego|ficar desempregado|ficar sem renda))$/],
 ['PURCHASE_DECISION',/^(?:analisar compra|analise (?:a |essa )?compra|comparar compra|posso comprar(?: isso| agora)?|vale a pena comprar|comprar agora ou parcelar)$/],
 ['GOAL_PLAN',/^(?:(?:planejar|analise|analisar|organizar|como estao) )?(?:(?:as|minhas|as minhas) )?(?:metas|metas financeiras|objetivos financeiros|planejamento de metas)$/],
 ['STUDY_PLAN',/^(?:plano de estudos|planejar estudos|quero estudar financas|estudar educacao financeira|trilha de estudos|organizar meus estudos)$/],
 ['CREDIT_REVIEW',/^(?:(?:analise|analisar|revisar|ver) )?(?:(?:o|meu|o meu|as|minhas|as minhas) )?(?:cartao|cartao de credito|faturas|fatura|credito|dividas|risco de endividamento)$/],
 ['SUBSCRIPTION_REVIEW',/^(?:(?:analise|analisar|revisar|ver) )?(?:(?:as|minhas|as minhas) )?assinaturas$/],
 ['GAME_PURCHASE',/^(?:analisar compra de jogo|comprar jogo|posso comprar um jogo|comparar jogos)$/],
 ['INVESTMENT_EDUCATION',/^(?:aprender sobre investimentos|estudar investimentos|educacao sobre investimentos|explique investimentos|como funcionam os investimentos)$/],
 ['DOCUMENT_REVIEW',/^(?:analisar documento|analise (?:o|este) documento|revisar documento|conferir documento)$/],
 ['BILL_REVIEW',/^(?:(?:analise|analisar|revisar|ver) )?(?:(?:as|minhas|as minhas) )?(?:contas a pagar|contas e vencimentos|vencimentos)$/],
 ['OPEN_FINANCE_REVIEW',/^(?:open finance|analisar open finance|revisar open finance|consultar contas conectadas)$/],
 ['PAYMENT_STATUS',/^(?:status (?:do pix|do pagamento)|consultar (?:o )?status (?:do pix|do pagamento)|ver status do pagamento)$/],
 ['SECURITY_REVIEW',/^(?:seguranca|analise de seguranca|verificar seguranca|revisar seguranca)$/],
 ['FINANCIAL_AUDIT',/^(?:auditoria financeira|auditar financas|revisar registros financeiros|conferir registros financeiros)$/]
];
for(const [intent] of rules)check(known.has(intent),'router intent drift');
const followups=new Set(['explique melhor','mostre os detalhes','e os detalhes','e nesse caso','continue a analise']);
const ambiguous=new Set(['e agora','e isso','quanto sobra','minha conta','meu saldo','investimentos','pix','comprar','o que fazer','me ajuda']);
const moneyPattern='(?:\\d{1,9}|\\d{1,3}(?:\\.\\d{3}){1,2})(?:,\\d{2})?';
const datePattern='(?:\\d{4}-\\d{2}-\\d{2}|\\d{2}/\\d{2}/\\d{4})';
function amount(raw){
  const [whole,fraction='00']=raw.replace(/\./g,'').split(',');
  const n=Number(whole)*100+Number(fraction);
  return Number.isSafeInteger(n)&&n>=0&&n<=100000000000?n:null;
}
function parseDate(raw){
  const parts=raw.split('/');
  const iso=parts.length===3?parts.reverse().join('-'):raw;
  return day(iso)?iso:null;
}
function matchClause(s){
  for(const [intent,re] of rules)if(re.test(s))return {intent,parameters:{}};
  // Explicit currency and full dates only; extraction is never confirmation.
  const purchase=s.match(new RegExp('^(?:posso comprar|analisar compra|analise a compra) por r\\$ ?('+moneyPattern+')(?: (?:em|ate) ('+datePattern+'))?$'));
  if(purchase){
    const n=amount(purchase[1]),d=purchase[2]?parseDate(purchase[2]):null;
    if(n===null||purchase[2]&&d===null)return {invalid:true};
    return {intent:'PURCHASE_DECISION',parameters:{amountCents:{value:n,confirmed:false},...(d?{targetDate:{value:d,confirmed:false}}:{})}};
  }
  const game=s.match(new RegExp('^(?:comprar jogo|posso comprar um jogo|analisar compra de jogo) por r\\$ ?('+moneyPattern+')$'));
  if(game){const n=amount(game[1]);return n===null?{invalid:true}:{intent:'GAME_PURCHASE',parameters:{amountCents:{value:n,confirmed:false}}};}
  const career=s.match(new RegExp('^(?:meu contrato (?:acaba|termina)|fim do contrato) (?:em|dia) ('+datePattern+')$'));
  if(career){const d=parseDate(career[1]);return d?{intent:'CAREER_TRANSITION',parameters:{incomeEndDate:{value:d,confirmed:false}}}:{invalid:true};}
  return null;
}
function previous(value){
  check(Array.isArray(value)&&value.length<=4&&Reflect.ownKeys(value).length===value.length+1,'invalid prior intents');
  const result=[];
  for(let i=0;i<value.length;i++){check(data(value,String(i))&&known.has(value[i])&&!result.includes(value[i]),'invalid prior intent');result.push(value[i]);}
  return result;
}
export function interpretAgentRequest(question,priorIntents=[]){
  const prior=previous(priorIntents);
  const result=(status,objectives=[],reason=null)=>({schemaVersion:1,status,objectives,reason,priorIntents:objectives.map(x=>x.intent),executed:false,authorizationGranted:false});
  if(typeof question!=='string'||question.length>600||/[\p{Cc}\p{Cf}]/u.test(question))return result('UNSUPPORTED',[],'INVALID_TEXT');
  const text=norm(question).replace(/[?!.]+$/,'').trim();
  if(!text)return result('CLARIFY',[],'EMPTY_REQUEST');
  if(followups.has(text))return prior.length===1?result('FOLLOWUP',[{id:'o1',intent:prior[0],parameters:{}}],'RECONFIRM_PARAMETERS'):result('CLARIFY',[],'AMBIGUOUS_FOLLOWUP');
  if(ambiguous.has(text))return result('CLARIFY',[],'AMBIGUOUS_REQUEST');
  const single=matchClause(text);
  // A whole-clause match wins over conjunction splitting (contas e vencimentos).
  // Bounded segmentation: preserve internal conjunctions while requiring every
  // clause to match. Never discard an unknown clause or resolve multiple parses.
  let parts=single?[single]:null;
  if(!parts){
    const separators=[...text.matchAll(/\s+(?:e tambem|alem disso|e)\s+|\s*[;?]\s*/g)];
    if(separators.length>12)return result('CLARIFY',[],'OBJECTIVE_LIMIT');
    const parses=[];
    function scan(start,priorParts){
      if(parses.length>1||priorParts.length>=5)return;
      const tail=matchClause(text.slice(start).trim());
      if(tail)parses.push([...priorParts,tail]);
      for(const m of separators){
        if(m.index<start)continue;
        const part=matchClause(text.slice(start,m.index).trim());
        if(part)scan(m.index+m[0].length,[...priorParts,part]);
      }
    }
    scan(0,[]);
    if(parses.length>1)return result('CLARIFY',[],'AMBIGUOUS_SEGMENTATION');
    parts=parses[0]??[];
  }
  if(parts.length>4)return result('CLARIFY',[],'OBJECTIVE_LIMIT');
  if(parts.some(x=>x?.invalid))return result('CLARIFY',[],'INVALID_AMOUNT_OR_DATE');
  if(!parts.length||parts.some(x=>!x))return result(/\d|r\$/.test(text)?'CLARIFY':'UNSUPPORTED',[],/\d|r\$/.test(text)?'STRUCTURED_INPUT_REQUIRED':'UNRECOGNIZED_CLAUSE');
  if(new Set(parts.map(x=>x.intent)).size!==parts.length)return result('CLARIFY',[],'REPEATED_OBJECTIVE');
  return result('RESOLVED',parts.map((x,i)=>({id:'o'+(i+1),intent:x.intent,parameters:x.parameters})));
}
// Meta is supplied by the application, not extracted from the message.
export function routeAgentRequest(question,priorIntents,meta){
  check(exact(meta,['planId','userId','sessionId','asOf','depth','limits']),'invalid plan metadata');
  const interpretation=interpretAgentRequest(question,priorIntents);
  if(!interpretation.objectives.length)return {interpretation,plan:null,executed:false,authorizationGranted:false};
  return {interpretation,plan:buildCognitivePlan({...meta,objectives:interpretation.objectives}),executed:false,authorizationGranted:false};
}
