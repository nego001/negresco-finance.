import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M190 financial crash boundaries exercise the actual identified native append in isolated process',()=>{
 const l=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8').split('@Synchronized fun appendIdentifiedBatch(')[1].split('enum class RecoveryState')[0];
 const tokens=['INSERT INTO synthetic_financial_operation','crashProbe?.reach(SyntheticFinancialCrashProbe.Point.BEFORE_COMMIT)','db.setTransactionSuccessful()','db.endTransaction()','crashProbe?.reach(SyntheticFinancialCrashProbe.Point.AFTER_COMMIT)','return result'];
 let p=-1;for(const token of tokens){const next=l.indexOf(token,p+1);assert.ok(next>p,token);p=next;}
 const c=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialCrashProbe.kt','utf8');
 assert.match(c,/endsWith\(":sqlcipher_crash_test"\)/);
 assert.match(c,/pending.renameTo\(witness\)/);
 assert.match(c,/check\(ack.isFile\)/);
 assert.match(c,/Process.killProcess\(Process.myPid\(\)\)/);
 const psrc=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticSqlCipherCrashProvider.kt','utf8');
 assert.match(psrc,/it.appendIdentifiedBatch\(SyntheticFinancialCrashProbe.OPERATION_ID/);
 const t=readFileSync('tooling/sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedgerInstrumentedTest.kt','utf8');
 assert.match(t,/live.any/);
 assert.match(t,/financialAck.createNewFile\(\)/);
 assert.ok(t.indexOf('live.any')<t.indexOf('financialAck.createNewFile()'));
 for(const name of ['killedFinancialProcessBeforeCommitRollsBackRowsAndReceipt','killedFinancialProcessAfterCommitRecoversOriginalReceiptWithoutDuplicate']) assert.ok(t.includes(name));
});
