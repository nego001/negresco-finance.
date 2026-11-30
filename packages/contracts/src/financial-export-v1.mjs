import {compareFinancialPeriods} from './financial-reports-v1.mjs';

// FIN-05.3: in-memory export preparation. No filesystem, network, sharing or native auth.
// Confirmation binds the exact preview content and format; it is not a security credential.
// XLSX and PDF consume the typed preview in future adapters, not fake file extensions.
export function prepareFinancialExport(input,options){
  const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
  check(options&&['CSV','PDF','XLSX'].includes(options.format)&&
    ['NONE','ANONYMOUS','NAMED'].includes(options.categoryMode)&&
    typeof options.includeBalances==='boolean'&&typeof options.includeMonthly==='boolean'&&
    Object.keys(options).every(k=>['format','categoryMode','includeBalances','includeMonthly'].includes(k)),'invalid export scope');
  const r=compareFinancialPeriods(input);
  const labels={incomeCents:'Receitas',cashExpenseCents:'Despesas diretas',invoicePaymentCents:'Pagamentos de faturas',
    creditPurchaseCents:'Compras no crédito (valor contratado)',transferInCents:'Transferências recebidas',
    transferOutCents:'Transferências enviadas',internalTransferCents:'Transferências internas'};
  const text=value=>({type:'TEXT',value});
  const money=value=>({type:'BRL_CENTS',value});
  const percent=value=>value===null?text('Sem percentual disponível'):{type:'BASIS_POINTS',value};
  const count=value=>({type:'INTEGER',value});
  const sections=[];
  const section=(name,headers,rows)=>sections.push({name,headers,rows});
  section('Resumo',['Indicador','Período anterior','Período atual','Diferença','Variação percentual'],
    Object.entries(labels).map(([key,label])=>{
      const m=r.metrics[key];
      return [text(label),money(m.previousCents),money(m.currentCents),money(m.differenceCents),percent(m.changeBasisPoints)];
    }));
  if(options.includeBalances)section('Saldos das contas selecionadas',['Indicador','Anterior','Atual'],[
    [text('Saldo inicial'),money(r.previous.openingCents),money(r.current.openingCents)],
    [text('Saldo final'),money(r.previous.closingCents),money(r.current.closingCents)],
    [text('Variação de saldo'),money(r.previous.balanceDeltaCents),money(r.current.balanceDeltaCents)]]);
  if(options.categoryMode!=='NONE'){
    const ids=[...new Set(r.categories.map(c=>c.categoryId))].sort();
    const anonymous=new Map(ids.map((id,i)=>[id,'Categoria '+(i+1)]));
    const names=new Map((input.categories??[]).map(c=>[c.id,c.name]));
    const label=id=>options.categoryMode==='ANONYMOUS'?anonymous.get(id):names.get(id)??anonymous.get(id);
    section('Categorias',['Categoria','Tipo','Anterior','Atual','Diferença','Quantidade anterior','Quantidade atual'],
      r.categories.map(c=>[text(label(c.categoryId)),text(labels[c.kind]),money(c.previousCents),money(c.currentCents),
        money(c.differenceCents),count(c.previousCount),count(c.currentCount)]));
  }
  if(options.includeMonthly)section('Consolidação mensal',['Período','Mês','Cobertura','Receitas','Despesas diretas','Faturas pagas','Compras no crédito'],
    [['Anterior',r.previous],['Atual',r.current]].flatMap(([name,p])=>p.months.map(m=>[
      text(name),text(m.month),text(m.partial?'Parcial':'Completo'),money(m.incomeCents),money(m.cashExpenseCents),
      money(m.invoicePaymentCents),money(m.creditPurchaseCents)])));
  return {schemaVersion:1,format:options.format,scope:{categoryMode:options.categoryMode,
    includeBalances:options.includeBalances,includeMonthly:options.includeMonthly},
    periods:{previous:{from:r.previous.from,to:r.previous.to},current:{from:r.current.from,to:r.current.to}},
    asOf:r.asOf,currency:'BRL',sections,
    notes:['Valores de caixa e compras no crédito são bases distintas; não somar.',
      'Saldos, se incluídos, representam as contas selecionadas sem filtro de categoria.',
      'Categorias anônimas não garantem anonimato dos valores financeiros.'],
    containsTransactionRows:false,shared:false};
}

export function renderFinancialCsv(input,options,confirmation){
  const preview=prepareFinancialExport(input,options);
  if(preview.format!=='CSV'||confirmation?.approved!==true||
    confirmation.previewJson!==JSON.stringify(preview))throw new RangeError('exact CSV preview approval required');
  const decimal=n=>{
    if(!Number.isSafeInteger(n))throw new RangeError('invalid numeric cell');
    const s=String(Math.abs(n)).padStart(3,'0');
    return (n<0?'-':'')+s.slice(0,-2)+','+s.slice(-2);
  };
  const quote=value=>'"'+value.replace(/"/g,'""')+'"';
  const safeText=value=>{
    if(typeof value!=='string'||/[\p{Cc}\p{Cf}]/u.test(value))throw new RangeError('invalid text cell');
    // Neutralize formula-like strings even with Unicode compatibility or leading whitespace.
    const prefix=value.normalize('NFKC').trimStart();
    return quote(/^[=+\-@]/.test(prefix)?"'"+value:value);
  };
  const cell=c=>{
    if(c.type==='TEXT')return safeText(c.value);
    if(c.type==='BRL_CENTS')return decimal(c.value);
    if(c.type==='BASIS_POINTS')return decimal(c.value)+'%';
    if(c.type==='INTEGER'&&Number.isSafeInteger(c.value)&&c.value>=0)return String(c.value);
    throw new RangeError('invalid cell type');
  };
  const rows=[
    [safeText('Negresco Finance - Relatório financeiro')],
    [safeText('Anterior'),safeText(preview.periods.previous.from),safeText(preview.periods.previous.to)],
    [safeText('Atual'),safeText(preview.periods.current.from),safeText(preview.periods.current.to)],
    [safeText('Referência'),safeText(preview.asOf)],
    ...preview.notes.map(n=>[safeText(n)])
  ];
  for(const s of preview.sections){
    rows.push([], [safeText(s.name)],s.headers.map(safeText),...s.rows.map(row=>row.map(cell)));
  }
  return {format:'CSV',mediaType:'text/csv;charset=utf-8',suggestedFilename:'negresco-finance-'+preview.asOf+'.csv',
    content:'\uFEFF'+rows.map(row=>row.join(';')).join('\r\n')+'\r\n',written:false,shared:false};
}
