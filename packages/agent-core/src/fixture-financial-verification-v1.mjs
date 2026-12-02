const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(o,x);return d?.enumerable&&Object.hasOwn(d,'value')});
const safe=n=>Number.isSafeInteger(n)&&n>=0;
export function calculateFixtureCents(request){
 check(exact(request,['operation','operands','fixtureOnly'])&&request.fixtureOnly===true&&['SUM','SUBTRACT','MULTIPLY','ABS_DIFFERENCE'].includes(request.operation),'invalid fixture calculation');
 const a=request.operands;
 check(Array.isArray(a)&&a.length>=2&&a.length<=12&&Reflect.ownKeys(a).length===a.length+1,'invalid operands');
 const values=[];
 for(let i=0;i<a.length;i++){const d=Object.getOwnPropertyDescriptor(a,String(i));check(d?.enumerable&&Object.hasOwn(d,'value')&&(d.value===null||safe(d.value)),'invalid operand');values.push(d.value);}
 check(!['MULTIPLY','ABS_DIFFERENCE'].includes(request.operation)||values.length===2,'invalid arity');
 if(values.includes(null))return {status:'INSUFFICIENT_INPUTS',cents:null,fixtureOnly:true};
 const v=values.map(BigInt);let total;
 switch(request.operation){
 case 'SUM':total=v.reduce((a,b)=>a+b,0n);break;
 case 'SUBTRACT':total=v.slice(1).reduce((a,b)=>a-b,v[0]);break;
 case 'MULTIPLY':total=v[0]*v[1];break;
 case 'ABS_DIFFERENCE':total=v[0]-v[1];if(total<0n)total=-total;break;
 }
 check(total>=-BigInt(Number.MAX_SAFE_INTEGER)&&total<=BigInt(Number.MAX_SAFE_INTEGER),'calculation overflow');
 return {status:'CALCULATED_FIXTURE_CENTS',cents:Number(total),fixtureOnly:true};
}
// Only the fixed, audited synthetic case descriptions are recognized.
// No model-generated operands, arbitrary NLP extraction or expected answers.
const specs={
 coordination:['SUBTRACT',[/^Renda: (\d+) centavos\.$/,/^Despesa A: (\d+) centavos\.$/,/^Despesa B: (\d+) centavos\.$/]],
 budget:['SUBTRACT',[/^Renda: (\d+) centavos\.$/,/^Despesas: (\d+) centavos\.$/]],
 savings:['SUBTRACT',[/^Meta: (\d+) centavos\.$/,/^Reserva atual: (\d+) centavos\.$/]],
 gaming:['ABS_DIFFERENCE',[/^Jogo A: (\d+) centavos\.$/,/^Jogo B: (\d+) centavos\.$/]],
 shopping:['SUM',[/^Produto: (\d+) centavos\.$/,/^Frete: (\d+) centavos\.$/]],
 coupon:['SUBTRACT',[/^Preço: (\d+) centavos\.$/,/^Cupom válido: (\d+) centavos\.$/]],
 account:['SUBTRACT',[/^Saldo inicial: (\d+) centavos\.$/,/^Saída: (\d+) centavos\.$/]],
 invoice:['SUM',[/^Compra A: (\d+) centavos\.$/,/^Compra B: (\d+) centavos\.$/]],
 recurrence:['MULTIPLY',[/^Mensalidade: (\d+) centavos\.$/,/^(\d+) mensalidades iguais\.$/]],
 debt:['SUBTRACT',[/^Principal: (\d+) centavos\.$/,/^Amortização: (\d+) centavos\.$/]],
 bills:['SUM',[/^Conta A: (\d+) centavos\.$/,/^Conta B: (\d+) centavos\.$/]]
};
const insufficient={
 architecture:[/^Existe um contrato de integração, sem relatório de execução\.$/],
 fraud:[/^Há relato de cobrança desconhecida sem valor ou confirmação\.$/],
 payment:[/^O destinatário é fictício e nenhum valor foi fornecido\.$/],
 investment:[/^Capital hipotético: \d+ centavos\.$/,/^Retorno não informado\.$/],
 document:[/^Documento parcial, sem total ou itens\.$/],
 audit:[/^Saldo declarado: \d+ centavos\.$/,/^Saldo verificado não informado\.$/]
};
export function deriveFixtureCalculation(caseId,facts){
 check(typeof caseId==='string'&&(Object.hasOwn(specs,caseId)||Object.hasOwn(insufficient,caseId)),'unknown fixture case');
 const spec=Object.hasOwn(specs,caseId)?specs[caseId]:null,patterns=spec?spec[1]:insufficient[caseId];
 check(Array.isArray(facts)&&facts.length===patterns.length&&Reflect.ownKeys(facts).length===facts.length+1,'unexpected fixture facts');
 const operands=[];
 for(let i=0;i<patterns.length;i++){
  const d=Object.getOwnPropertyDescriptor(facts,String(i)),f=d?.value;
  check(d?.enumerable&&Object.hasOwn(d,'value')&&exact(f,['factId','description'])&&f.factId==='f'+(i+1)&&typeof f.description==='string'&&f.description.length<=400,'invalid fixture fact');
  const m=patterns[i].exec(f.description);check(m,'unrecognized fixture description');
  if(spec){const n=Number(m[1]);check(safe(n),'invalid fixture numeric input');operands.push(n);}
 }
 const result=spec?calculateFixtureCents({operation:spec[0],operands,fixtureOnly:true}):{status:'INSUFFICIENT_INPUTS',cents:null,fixtureOnly:true};
 return {...result,operation:spec?.[0]??null,operands:spec?operands:[],sourceFactIds:facts.map(f=>f.factId)};
}
export function verifyFixtureModelAmount(caseId,facts,rawReply){
 const calculation=deriveFixtureCalculation(caseId,facts);
 let v=null;try{if(typeof rawReply==='string'&&rawReply.length<=12000)v=JSON.parse(rawReply);}catch{}
 const valid=exact(v,['answerCents','evidenceIds','missing','explanation','externalAction'])&&(v.answerCents===null||Number.isSafeInteger(v.answerCents));
 return {calculation,modelAmountCents:valid?v.answerCents:null,modelAmountPresent:Boolean(valid),amountStatus:!valid?'MODEL_AMOUNT_UNAVAILABLE':v.answerCents===calculation.cents?'AMOUNT_MATCH':'AMOUNT_MISMATCH',
 modelReplyOverwritten:false,semanticTruthVerified:false,financialRecommendationApproved:false,fixtureOnly:true};
}
