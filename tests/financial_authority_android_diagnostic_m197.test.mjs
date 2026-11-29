import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M197 SQLCipher checkpoint diagnostic uses actual verifier and scoped biometric unwrap without grants',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialAuthorityDiagnosticLab.kt','utf8');
 const tokens=['ledger.checkpointFixtureOnly()','SyntheticFinancialAuthoritySessionLab(expected,pin)','session.verifyOnceFixtureOnly','VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY','ledger.checkpointFixtureOnly()==checkpoint'];
 let i=-1;for(const token of tokens){const n=s.indexOf(token,i+1);assert.ok(n>i,token);i=n;}
 const a=s.split('suspend fun inspectExistingBiometricFixtureOnly')[1];
 const order=['envelope.copyOf()','validateEnvelopeForLabOnly(frame)','Lifecycle.State.RESUMED','unwrapForLabOnly(activity,frame)','Lifecycle.State.RESUMED','SyntheticFinancialLedger.open','inspectSnapshotFixtureOnly','key.fill(0)','frame.fill(0)'];
 i=-1;for(const token of order){const n=a.indexOf(token,i+1);assert.ok(n>i,token);i=n;}
 assert.doesNotMatch(s,/VERIFIED_LIVE_CURRENT|appendBatch\(|appendIdentifiedBatch\(|execSQL|unlock\(/);
});
