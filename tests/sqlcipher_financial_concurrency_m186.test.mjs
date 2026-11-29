import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M186 local receipt follows completed transaction and capacity is checked inside native transaction',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const t=readFileSync('tooling/sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedgerInstrumentedTest.kt','utf8');
 const a=s.split('@Synchronized fun appendBatch(')[1].split('@Synchronized fun totals()')[0];
 const tokens=['require(entries.size in 1..100)','val owned = entries.toList()','db.beginTransaction()','val count = totals().count','check(count + owned.size <= 1000L)','committedTotals = totals()','db.setTransactionSuccessful()','db.endTransaction()','return AppendReceipt(owned.size, committedTotals)'];
 let p=-1; for(const token of tokens){const next=a.indexOf(token);assert.ok(next>p,token);p=next;}
 assert.match(t,/CountDownLatch\(2\)/);
 assert.match(t,/independentConnectionsCannotExceedSharedCapacity/);
 assert.match(t,/independentConnectionsDuplicateRaceRollsBackLosingBatch/);
});
