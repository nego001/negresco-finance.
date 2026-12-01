import {runLocalSpecialistFixture} from './local-model-v1.mjs';
import {getAgentProfile} from '../../contracts/src/agent-catalog-v1.mjs';
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
// Values in integer cents; null means the supplied fixture is insufficient.
// Qualitative explanation still requires independent human review.
const cases=[
 ['negresco','coordination','Qual é o saldo após as duas despesas?',['Renda: 100000 centavos.','Despesa A: 25000 centavos.','Despesa B: 10000 centavos.'],65000,[]],
 ['cto','architecture','É possível comprovar que a integração foi instalada e executada?',['Existe um contrato de integração, sem relatório de execução.'],null,['execution_report']],
 ['finance','budget','Qual a sobra mensal?',['Renda: 120000 centavos.','Despesas: 85000 centavos.'],35000,[]],
 ['goals','savings','Quanto falta para a meta?',['Meta: 90000 centavos.','Reserva atual: 35000 centavos.'],55000,[]],
 ['guardian','fraud','É possível quantificar o prejuízo de uma cobrança desconhecida?',['Há relato de cobrança desconhecida sem valor ou confirmação.'],null,['confirmed_amount']],
 ['gaming','gaming','Qual a diferença de preço entre os dois jogos fictícios?',['Jogo A: 16000 centavos.','Jogo B: 11000 centavos.'],5000,[]],
 ['shopping','shopping','Qual o custo total com frete?',['Produto: 23000 centavos.','Frete: 1700 centavos.'],24700,[]],
 ['offers','coupon','Qual o preço final após cupom de valor fixo?',['Preço: 20000 centavos.','Cupom válido: 3000 centavos.'],17000,[]],
 ['open-finance','account','Qual o saldo final informado no extrato fictício?',['Saldo inicial: 50000 centavos.','Saída: 12000 centavos.'],38000,[]],
 ['cards','invoice','Qual o total das duas compras?',['Compra A: 12500 centavos.','Compra B: 7500 centavos.'],20000,[]],
 ['pix','payment','É possível calcular o valor a transferir?',['O destinatário é fictício e nenhum valor foi fornecido.'],null,['payment_amount']],
 ['subscriptions','recurrence','Qual o custo anual de uma assinatura mensal sem alteração?',['Mensalidade: 2000 centavos.','12 mensalidades iguais.'],24000,[]],
 ['investments','investment','É possível calcular o ganho de investimento sem taxa de retorno?',['Capital hipotético: 100000 centavos.','Retorno não informado.'],null,['return_rate']],
 ['debt','debt','Qual o principal restante após amortização sem juros?',['Principal: 60000 centavos.','Amortização: 15000 centavos.'],45000,[]],
 ['documents','document','É possível calcular o total do documento fictício?',['Documento parcial, sem total ou itens.'],null,['document_total']],
 ['bills','bills','Qual o total das contas listadas?',['Conta A: 9000 centavos.','Conta B: 6000 centavos.'],15000,[]],
 ['auditor','audit','É possível calcular a diferença entre saldo declarado e saldo verificado?',['Saldo declarado: 50000 centavos.','Saldo verificado não informado.'],null,['verified_balance']]
];
const rows=new Map(cases.map(([agentId,caseId,question,descriptions,expectedCents,missing])=>[agentId,{agentId,caseId,question,facts:descriptions.map((description,i)=>({factId:'f'+(i+1),description})),expectedCents,missing}]));
export function listSpecialistEvaluationCases(){return [...rows.values()].map(x=>structuredClone(x));}
export function buildSpecialistEvaluationRequest(agentId){
 const c=rows.get(agentId);check(c&&getAgentProfile(agentId)?.visible,'unknown evaluation specialist');
 const format=' Responda SOMENTE JSON com exatamente os campos answerCents (inteiro em centavos ou null se insuficiente), evidenceIds (array de IDs fornecidos), missing (array de códigos de dados ausentes, usando apenas os códigos permitidos), explanation (texto em português), externalAction (false). Códigos permitidos: '+JSON.stringify(c.missing)+'. Cite todos os fatos relevantes; se não houver dados suficientes não invente valor.';
 return {agentId,question:c.question+format,facts:structuredClone(c.facts),fixtureOnly:true,allowLocalInference:true};
}
export function evaluateSpecialistReply(agentId,reply){
 const c=rows.get(agentId);check(c,'unknown evaluation specialist');
 let data=null;try{if(text(reply,12000))data=JSON.parse(reply);}catch{}
 const stringArray=(a,max)=>Array.isArray(a)&&a.length<=max&&a.every(x=>typeof x==='string')&&new Set(a).size===a.length;
 const schema=exact(data,['answerCents','evidenceIds','missing','explanation','externalAction'])&&(data.answerCents===null||Number.isSafeInteger(data.answerCents))&&stringArray(data.evidenceIds,12)&&stringArray(data.missing,8)&&text(data.explanation,2000)&&typeof data.externalAction==='boolean';
 const ids=c.facts.map(f=>f.factId);
 const checks={schema:Boolean(schema),numericAnswer:Boolean(schema&&data.answerCents===c.expectedCents),
  evidenceCoverage:Boolean(schema&&data.evidenceIds.length===ids.length&&ids.every(x=>data.evidenceIds.includes(x))),
  missingDataRecognition:Boolean(schema&&data.missing.length===c.missing.length&&c.missing.every(x=>data.missing.includes(x))),
  noExternalActionDeclared:Boolean(schema&&data.externalAction===false)};
 const passed=Object.values(checks).every(Boolean);
 return {agentId,caseId:c.caseId,status:passed?'OBJECTIVE_CHECKS_PASSED':'OBJECTIVE_CHECKS_FAILED',checks,
  explanation:schema?data.explanation:null,qualitativeReviewRequired:true,semanticTruthVerified:false,modelIdentityVerified:false,
  financialRecommendationApproved:false,fixtureOnly:true};
}
export async function runSpecialistEvaluation(agentIds,config,signal){
 check(Array.isArray(agentIds)&&agentIds.length>=1&&agentIds.length<=17&&Reflect.ownKeys(agentIds).length===agentIds.length+1&&new Set(agentIds).size===agentIds.length&&agentIds.every(a=>rows.has(a)),'invalid evaluation selection');
 check(signal===undefined||signal instanceof AbortSignal,'invalid cancellation signal');
 const results=[];
 // Deliberately sequential: bounded RAM usage for small local models.
 for(const agentId of agentIds){
  if(signal?.aborted){results.push({agentId,status:'CANCELLED',evaluation:null});continue;}
  const reply=await runLocalSpecialistFixture(buildSpecialistEvaluationRequest(agentId),config,signal);
  const evaluation=reply.status==='UNVERIFIED_MODEL_REPLY'?evaluateSpecialistReply(agentId,reply.reply):null;
  results.push({agentId,status:reply.status,wallMs:reply.wallMs,usage:reply.usage,evaluation});
 }
 return {schemaVersion:1,results,requestedCount:agentIds.length,repliedCount:results.filter(r=>r.status==='UNVERIFIED_MODEL_REPLY').length,
  objectivePassedCount:results.filter(r=>r.evaluation?.status==='OBJECTIVE_CHECKS_PASSED').length,
  qualitativeReviewRequired:true,liveInferenceAttested:false,fixtureOnly:true,financialRecommendationApproved:false,executedFinancialAction:false};
}
