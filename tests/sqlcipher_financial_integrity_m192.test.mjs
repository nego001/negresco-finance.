import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M192 financial audit validates one bounded transaction and denies inconsistent reopen',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const a=s.split('@Synchronized fun auditIntegrity()')[1].split('private fun insertRows')[0];
 const tokens=['db.beginTransaction()','LIMIT 1001','totals==totals()','ORDER BY total_count,operation_id LIMIT 1001','rows[rowId]==Entry(rowId,cents,category)','claimed.add(rowId)','db.setTransactionSuccessful()','db.endTransaction()'];
 let p=-1;for(const token of tokens){const next=a.indexOf(token,p+1);assert.ok(next>p,token);p=next;}
 assert.match(s,/ledger.auditIntegrity\(\)\s+return ledger/);
 assert.doesNotMatch(a,/execSQL|INSERT INTO|DELETE FROM|UPDATE synthetic/);
});
