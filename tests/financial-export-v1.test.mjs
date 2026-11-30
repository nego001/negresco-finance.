import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareFinancialExport as preview,renderFinancialCsv as render} from '../packages/contracts/src/financial-export-v1.mjs';
const fixture=()=>({
  openingDate:'2027-01-01',asOf:'2027-03-15',
  historyFrom:'2027-03-01',historyTo:'2027-03-15',comparison:{from:'2027-02-01',to:'2027-02-15'},
  accounts:[{id:'privateAccount',openingCents:20000}],reservations:[],
  categories:[{id:'privateFood',name:'Mercado; "Local"',kind:'EXPENSE',archived:false},
    {id:'privateFormula',name:'=2+2',kind:'EXPENSE',archived:false},
    {id:'privateUnicode',name:'＋2+2',kind:'EXPENSE',archived:false},
    {id:'privateIncome',name:'Salário',kind:'INCOME',archived:false}],
  entries:[{id:'privateEntry',date:'2027-02-02',kind:'EXPENSE',accountId:'privateAccount',categoryId:'privateFood',amountCents:2000},
    {id:'newEntry',date:'2027-03-02',kind:'EXPENSE',accountId:'privateAccount',categoryId:'privateFood',amountCents:1000},
    {id:'formulaEntry',date:'2027-03-03',kind:'EXPENSE',accountId:'privateAccount',categoryId:'privateFormula',amountCents:100},
    {id:'unicodeEntry',date:'2027-03-04',kind:'EXPENSE',accountId:'privateAccount',categoryId:'privateUnicode',amountCents:200},
    {id:'incomeEntry',date:'2027-03-05',kind:'INCOME',accountId:'privateAccount',categoryId:'privateIncome',amountCents:3000}],
  cards:[],cardPurchases:[],cardPayments:[]
});
const options=()=>({format:'CSV',categoryMode:'NONE',includeBalances:false,includeMonthly:false});
const approval=(f,o)=>({approved:true,previewJson:JSON.stringify(preview(f,o))});
test('minimum scope omits account, category and transaction identities, balances and detail',()=>{
  const r=preview(fixture(),options()),s=JSON.stringify(r);
  assert.equal(r.sections.length,1);
  assert.equal(r.containsTransactionRows,false);
  assert.equal(r.shared,false);
  for(const secret of ['privateAccount','privateFood','privateEntry','Mercado','Saldo inicial'])
    assert.equal(s.includes(secret),false);
});
test('optional balances and monthly aggregates stay explicitly scoped',()=>{
  const f=fixture(),o={...options(),includeBalances:true,includeMonthly:true};
  const r=preview(f,o);
  assert.deepEqual(r.sections.map(s=>s.name),['Resumo','Saldos das contas selecionadas','Consolidação mensal']);
  assert.equal(r.sections[1].rows[1][2].value,19700);
  assert.equal(r.sections[2].rows[0][2].value,'Parcial');
});
test('anonymous labels are consistent and named mode never includes internal IDs',()=>{
  const f=fixture(),a=preview(f,{...options(),categoryMode:'ANONYMOUS'});
  assert.equal(JSON.stringify(a).includes('Mercado'),false);
  assert.equal(a.sections[1].rows.every(row=>row[0].value.startsWith('Categoria ')),true);
  const named=JSON.stringify(preview(f,{...options(),categoryMode:'NAMED'}));
  assert.equal(named.includes('Mercado'),true);
  assert.equal(named.includes('privateFood'),false);
});
test('CSV quotes text, neutralizes formula-like names and preserves signed numeric amounts',()=>{
  const f=fixture(),o={...options(),categoryMode:'NAMED'};
  const r=render(f,o,approval(f,o));
  assert.equal(r.content.startsWith('\uFEFF'),true);
  assert.equal(r.content.includes('"Mercado; ""Local"""'),true);
  assert.equal(r.content.includes('"\'=2+2"'),true);
  assert.equal(r.content.includes('"\'＋2+2"'),true);
  assert.equal(r.content.includes('-10,00'),true);
  assert.equal(r.content.includes('-50,00%'),true);
  assert.equal(r.written,false);
  assert.equal(r.shared,false);
});
test('approval must match exact rendered preview and explicit scope',()=>{
  const f=fixture(),o=options(),a=approval(f,o);
  assert.throws(()=>render(f,o,undefined),RangeError);
  assert.throws(()=>render(f,o,{...a,approved:false}),RangeError);
  assert.throws(()=>render(f,{...o,includeBalances:true},a),RangeError);
  f.entries[0].amountCents=2001;
  assert.throws(()=>render(f,o,a),RangeError);
});
test('PDF and XLSX are typed adapter inputs, not mislabeled CSV or completed files',()=>{
  const f=fixture();
  for(const format of ['PDF','XLSX']){
    const o={...options(),format},p=preview(f,o);
    assert.equal(p.format,format);
    assert.equal(p.sections[0].rows[0][1].type,'BRL_CENTS');
    assert.equal(p.content,undefined);
    assert.throws(()=>render(f,o,approval(f,o)),RangeError);
  }
});
test('unknown or implicit export options fail closed',()=>{
  const f=fixture(),o=options();
  for(const patch of [{format:'HTML'},{categoryMode:'ALL'},{includeBalances:undefined},{includeMonthly:1},{share:true}])
    assert.throws(()=>preview(f,{...o,...patch}),RangeError);
});
test('preview and rendering do not mutate financial inputs',()=>{
  const f=fixture(),o=options(),before=JSON.stringify(f);
  const a=approval(f,o);
  assert.deepEqual(render(f,o,a),render(f,o,a));
  assert.equal(JSON.stringify(f),before);
});
