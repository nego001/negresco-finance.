import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M191 identified commit and receipt recovery share one private per-use biometric gate',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricFinancialAppendLab.kt','utf8');
 const a=s.split('suspend fun appendIdentifiedExistingForLabOnly(')[1].split('private suspend fun')[0];
 assert.match(a,/operationId.length == 36/);
 assert.match(a,/withAuthorizedExistingLedger\(activity,envelope,entries\)/);
 assert.match(a,/ledger.appendIdentifiedBatch\(operationId,batch\)/);
 assert.equal([...s.matchAll(/unwrapForLabOnly\(/g)].length,1);
 assert.match(s,/private suspend fun <T> withAuthorizedExistingLedger/);
 assert.doesNotMatch(a,/unwrapForLabOnly|observeAttempt|PREVIOUSLY_COMMITTED|crashProbe/);
 const t=readFileSync('tooling/sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab/BiometricManualRealPromptInstrumentedTest.kt','utf8');
 assert.match(t,/manuallyAuthorizeIdentifiedCommitAndReplayWithFreshBiometricEachTime/);
});
