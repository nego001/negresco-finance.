import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M188 biometric financial append uses actual one-use unwrap and does not export keys or handles',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricFinancialAppendLab.kt','utf8');
 const tokens=['val batch = entries.toList()','validateEnvelopeForLabOnly(envelope)','val frame = envelope.copyOf()','withContext(Dispatchers.Main.immediate)','Lifecycle.State.RESUMED','unwrapForLabOnly(activity, frame)','coroutineContext.ensureActive()','Lifecycle.State.RESUMED','SyntheticFinancialLedger.open(activity.applicationContext,key).use','ledger.appendBatch(batch)','key.fill(0)','frame.fill(0)'];
 let p=-1;for(const token of tokens){const next=s.indexOf(token,p+1);assert.ok(next>p,token);p=next;}
 assert.equal([...s.matchAll(/unwrapForLabOnly\(/g)].length,1);
 assert.doesNotMatch(s,/createFreshSynthetic|SyntheticFinancialLedger\.create|provisionForLabOnly|SyntheticSqlCipherKeyWrap|authenticated\s*:/);
 const t=readFileSync('tooling/sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab/BiometricManualRealPromptInstrumentedTest.kt','utf8');
 assert.match(t,/manuallyAuthorizeFinancialAppendWithRealBiometricKey/);
});
