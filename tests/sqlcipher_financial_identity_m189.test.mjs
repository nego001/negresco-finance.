import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M189 identified batch persists exact canonical payload and receipt in the same transaction',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const a=s.split('@Synchronized fun appendIdentifiedBatch(')[1].split('enum class RecoveryState')[0];
 const tokens=['db.beginTransaction()','WHERE operation_id=?','contentEquals(payload)','observeAttempt(owned)','insertRows(owned)','INSERT INTO synthetic_financial_operation','db.setTransactionSuccessful()','db.endTransaction()','return result'];
 let p=-1; for(const token of tokens){const next=a.indexOf(token,p+1);assert.ok(next>p,token);p=next;}
 assert.match(s,/batch.sortedBy \{ it.id \}/);
 assert.match(s,/CHECK\(version=2\)/);
 assert.match(s,/c.getInt\(0\)==2/);
 assert.doesNotMatch(a,/INSERT OR REPLACE|INSERT OR IGNORE|delete\(/);
});
