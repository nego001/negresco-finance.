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
 const gradle=readFileSync('tooling/sqlcipher-android-lab/build.gradle.kts','utf8');
 const testSource=readFileSync('tooling/sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedgerInstrumentedTest.kt','utf8');
 assert.match(gradle,/androidTestImplementation\("org\.bouncycastle:bcprov-jdk18on:1\.87"\)/);
 assert.match(testSource,/getInstance\("Ed25519",authorityProvider\)\.generateKeyPair\(\)/);
 assert.match(testSource,/getInstance\("Ed25519",authorityProvider\)\.run/);
 assert.doesNotMatch(testSource,/Security\.(addProvider|insertProviderAt|removeProvider)\(/);
 assert.match(s,/labVerifierProvider:Provider\?=null/);
 assert.doesNotMatch(s,/VERIFIED_LIVE_CURRENT|appendBatch\(|appendIdentifiedBatch\(|execSQL|unlock\(/);
});
