// INT-13.1: offline educational curriculum, no personal finance inputs.
// All figures are fictional. XP rewards demonstrated knowledge once per question.
// State is replayed from bounded attempts; no purchase, streak, or credit incentive.
const lessons=[
  {id:'budget',title:'Orçamento',level:1,requires:[],summary:'Separe receitas, despesas e saldo. Planeje antes de gastar.',
    questions:[
      {id:'budget_balance',prompt:'Uma renda de R$ 900 e despesas de R$ 650 deixam qual saldo?',options:['R$ 250','R$ 650','R$ 1.550'],correct:0,feedback:'900 − 650 = 250. Saldo positivo não é automaticamente dinheiro livre.'},
      {id:'budget_reserve',prompt:'Qual valor está livre se há R$ 500 em caixa e R$ 200 reservados?',options:['R$ 700','R$ 300','R$ 500'],correct:1,feedback:'500 − 200 = 300. A reserva já faz parte do caixa.'}]},
  {id:'cards',title:'Cartões e faturas',level:1,requires:['budget'],summary:'Limite de crédito não é renda. Acompanhe o valor integral contratado e o vencimento.',
    questions:[
      {id:'cards_limit',prompt:'Um limite disponível de R$ 1.000 significa que você ganhou R$ 1.000?',options:['Sim','Apenas se parcelar','Não'],correct:2,feedback:'Limite é possibilidade de crédito, não dinheiro ganho.'},
      {id:'cards_installment',prompt:'Uma compra de 5 parcelas de R$ 80 custa quanto no total?',options:['R$ 400','R$ 80','R$ 500'],correct:0,feedback:'5 × 80 = 400. Compare o custo total antes de decidir.'}]},
  {id:'interest',title:'Juros e custo do crédito',level:2,requires:['cards'],summary:'Compare propostas completas, incluindo encargos. Juros compostos incidem sobre o saldo acumulado.',
    questions:[
      {id:'interest_total',prompt:'À vista: R$ 500. Parcelado: 6 × R$ 100. Qual a diferença nominal?',options:['R$ 0','R$ 100','R$ 600'],correct:1,feedback:'600 − 500 = 100. Isso não determina sozinho a taxa efetiva.'},
      {id:'interest_compound',prompt:'R$ 100 com juros compostos de 10% por período, durante dois períodos, resultam em:',options:['R$ 110','R$ 120','R$ 121'],correct:2,feedback:'100 × 1,10 × 1,10 = 121, em exemplo sem pagamentos ou encargos adicionais.'}]},
  {id:'debt',title:'Organização de dívidas',level:2,requires:['interest'],summary:'Liste valores, encargos e vencimentos. Compare alternativas sem comprometer despesas essenciais.',
    questions:[
      {id:'debt_review',prompt:'Se uma fatura não cabe no orçamento, qual é um primeiro passo útil?',options:['Conferir a dívida e avaliar negociação','Ignorar o vencimento','Contrair outro crédito sem comparar custos'],correct:0,feedback:'Conferir valores e condições ajuda a avaliar alternativas; não garante aprovação ou desconto.'},
      {id:'debt_minimum',prompt:'Pagar apenas o mínimo de uma fatura normalmente elimina todo o saldo restante?',options:['Sim','Não','Sempre que houver limite'],correct:1,feedback:'O saldo não quitado pode gerar encargos. Confira as condições da instituição.'}]},
  {id:'goals',title:'Metas e prioridades',level:2,requires:['budget'],summary:'Defina valor, prazo e contribuição possível; revise quando o orçamento mudar.',
    questions:[
      {id:'goals_months',prompt:'Uma meta de R$ 600 sem saldo inicial, com R$ 100 por mês, leva quanto tempo?',options:['3 meses','12 meses','6 meses'],correct:2,feedback:'600 ÷ 100 = 6 meses, se as contribuições forem mantidas e sem rendimentos.'},
      {id:'goals_adjust',prompt:'Se surge uma despesa essencial, o que pode fazer sentido?',options:['Reavaliar o prazo da meta','Assumir que a renda aumentará','Ignorar a despesa'],correct:0,feedback:'Ajustar o plano pode preservar o pagamento de necessidades essenciais.'}]},
  {id:'emergency',title:'Reserva de emergência',level:2,requires:['goals'],summary:'Escolha uma cobertura compatível com despesas essenciais, estabilidade da renda e liquidez.',
    questions:[
      {id:'emergency_target',prompt:'Despesas essenciais de R$ 400 e cobertura escolhida de 3 meses exigem:',options:['R$ 400','R$ 1.200','R$ 800'],correct:1,feedback:'400 × 3 = 1.200. A duração desejada depende da realidade de cada pessoa.'},
      {id:'emergency_access',prompt:'Qual característica é importante para uma reserva de emergência?',options:['Apenas retorno alto','Impossibilidade de resgate','Liquidez compatível com emergências'],correct:2,feedback:'A disponibilidade do dinheiro importa; também avalie riscos e condições de resgate.'}]},
  {id:'networth',title:'Patrimônio',level:3,requires:['debt','emergency'],summary:'Patrimônio líquido é a diferença entre ativos e passivos; não é o mesmo que caixa disponível.',
    questions:[
      {id:'networth_calc',prompt:'Ativos de R$ 5.000 e passivos de R$ 2.000 resultam em patrimônio líquido de:',options:['R$ 3.000','R$ 7.000','R$ 2.000'],correct:0,feedback:'5.000 − 2.000 = 3.000. Nem todo ativo pode ser convertido em dinheiro imediatamente.'}]},
  {id:'investments',title:'Introdução a investimentos',level:3,requires:['networth'],summary:'Considere risco, liquidez, prazo, custos e diversificação. Retornos futuros não são garantidos.',
    questions:[
      {id:'investments_risk',prompt:'Um retorno passado elevado garante o mesmo retorno no futuro?',options:['Sim','Não','Se for divulgado em anúncio'],correct:1,feedback:'Desempenho passado não garante desempenho futuro.'},
      {id:'investments_cost',prompt:'Além do retorno anunciado, o que deve ser analisado?',options:['Só popularidade','Só cor do aplicativo','Risco, liquidez, prazo e custos'],correct:2,feedback:'Compare características e condições completas. Esta aula não recomenda ativos específicos.'}]}
];
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const byLesson=new Map(lessons.map(l=>[l.id,l]));
const byQuestion=new Map(lessons.flatMap(l=>l.questions.map(q=>[q.id,{lesson:l,question:q}])));
const fresh=()=>({schemaVersion:1,revision:0,attempts:[]});
function replay(state){
  check(exact(state,['schemaVersion','revision','attempts'])&&state.schemaVersion===1&&
    Array.isArray(state.attempts)&&state.attempts.length<=2000&&state.revision===state.attempts.length,'invalid academy state');
  const mastered=new Set(),review=new Set(),completed=new Set();
  const attempts=[];
  for(const a of state.attempts){
    const item=byQuestion.get(a?.questionId);
    check(exact(a,['questionId','optionIndex'])&&item&&Number.isInteger(a.optionIndex)&&a.optionIndex>=0&&
      a.optionIndex<item.question.options.length&&item.lesson.requires.every(id=>completed.has(id)),'invalid or locked attempt');
    const q=item.question,l=item.lesson;
    if(a.optionIndex===q.correct){mastered.add(q.id);review.delete(q.id);}
    else review.add(q.id);
    if(l.questions.every(q=>mastered.has(q.id)))completed.add(l.id);
    attempts.push({questionId:a.questionId,optionIndex:a.optionIndex});
  }
  return {mastered,review,completed,attempts};
}
export function createAcademyProgress(){return fresh();}
export function readAcademyProgress(state){
  const p=replay(state);
  const xp=p.mastered.size*10;
  return {schemaVersion:1,revision:state.revision,xp,level:1+Math.floor(xp/50),
    completedLessonCount:p.completed.size,totalLessons:lessons.length,masteredQuestionCount:p.mastered.size,
    reviewQuestionIds:[...p.review].sort(),
    achievements:[...(p.completed.size>=1?['FIRST_LESSON']:[]),...(p.completed.size===lessons.length?['CURRICULUM_COMPLETE']:[])],
    lessons:lessons.map(l=>({id:l.id,title:l.title,level:l.level,summary:l.summary,requires:[...l.requires],
      status:p.completed.has(l.id)?'COMPLETED':l.requires.every(id=>p.completed.has(id))?'AVAILABLE':'LOCKED',
      questionCount:l.questions.length,masteredCount:l.questions.filter(q=>p.mastered.has(q.id)).length})),
    persisted:false,financialActionExecuted:false};
}
export function readAcademyLesson(state,lessonId){
  const p=replay(state),l=byLesson.get(lessonId);
  check(l&&l.requires.every(id=>p.completed.has(id)),'unknown or locked lesson');
  return {id:l.id,title:l.title,summary:l.summary,questions:l.questions.map(q=>({id:q.id,prompt:q.prompt,options:[...q.options]}))};
}
export function submitAcademyAnswer(state,command){
  const p=replay(state);
  check(exact(command,['expectedRevision','questionId','optionIndex'])&&command.expectedRevision===state.revision&&
    p.attempts.length<2000,'stale or invalid academy command');
  const item=byQuestion.get(command.questionId);
  check(item&&item.lesson.requires.every(id=>p.completed.has(id))&&Number.isInteger(command.optionIndex)&&
    command.optionIndex>=0&&command.optionIndex<item.question.options.length,'invalid or locked answer');
  const q=item.question,correct=command.optionIndex===q.correct;
  const next={schemaVersion:1,revision:state.revision+1,attempts:[...p.attempts,{questionId:q.id,optionIndex:command.optionIndex}]};
  return {state:next,correct,correctOptionIndex:q.correct,feedback:q.feedback,
    earnedXp:correct&&!p.mastered.has(q.id)?10:0,progress:readAcademyProgress(next)};
}
