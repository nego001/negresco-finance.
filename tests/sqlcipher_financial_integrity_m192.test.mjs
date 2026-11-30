import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M192 financial audit validates one bounded transaction and denies inconsistent reopen',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const start=s.indexOf('private fun auditSnapshot(requireFullCoverage:Boolean=false)');
 const end=s.indexOf('private fun insertRows',start);
 assert.ok(start>=0 && end>start,'audited transaction body');
 const a=s.slice(start,end);
 const tokens=['db.beginTransaction()','LIMIT 1001','totals==totals()','ORDER BY total_count,operation_id LIMIT 1001','rows[rowId]==Entry(rowId,cents,category)','claimed.add(rowId)','db.setTransactionSuccessful()','db.endTransaction()'];
 let p=-1;for(const token of tokens){const next=a.indexOf(token,p+1);assert.ok(next>p,token);p=next;}
 assert.match(s,/ledger.auditIntegrity\(\)\s+return ledger/);
 assert.match(a,/if\(requireFullCoverage\) integrity\(gap==0L && extraIncome==0L && extraExpense==0L\)/);
 assert.match(a,/if\(requireFullCoverage\) integrity\(tail==0L && claimed.size==rows.size && previous==totals\)/);
 assert.match(a,/typeof\(income_cents\),typeof\(expense_cents\)/);
 assert.doesNotMatch(a,/execSQL|INSERT INTO|DELETE FROM|UPDATE synthetic/);
});
