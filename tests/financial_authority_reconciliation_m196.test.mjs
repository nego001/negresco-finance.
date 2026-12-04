// R00: historical CI contract; active HOLD and hardened proposal checked separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M196 signs persisted PostgreSQL head, not supplied candidate, and yields no access grant',()=>{
 const s=readFileSync('tooling/native-lock-spike/src/test/kotlin/com/negresco/finance/security/SyntheticJdbcFinancialAuthorityM196Test.kt','utf8');
 const a=s.split('fun signedCurrent(')[1].split('private enum class')[0];
 assert.match(a,/val claim=current\(account\) \?: return null/);
 assert.match(a,/payloadFixtureOnly\(claim,owned\)/);
 assert.match(s,/session.verifyOnceFixtureOnly\(response.nonce,response.claim,response.signature\)/);
 assert.match(s,/HOLD_UNAVAILABLE/);
 assert.match(s,/TOCTOU boundary/);
 assert.doesNotMatch(s,/VERIFIED_LIVE_CURRENT|unlock\(/);
 const w=readFileSync('tooling/android/fixtures/r00-ci-hardening/ci.original.yml.txt','utf8').split('  authority-postgres-lab:')[1];
 const pre=w.indexOf('bash tooling/ci/gradle-metadata-429-preflight.sh tooling/native-lock-spike');
 const previous='gradle -p tooling/native-lock-spike pgBoundProofCheck pgRekeyCasCheck --no-daemon';
 const current='gradle -p tooling/native-lock-spike pgFinancialAuthorityCheckM196 --no-daemon';
 assert.ok(pre>=0 && w.indexOf(previous)>pre && w.indexOf(current)>w.indexOf(previous));
 assert.equal(w.split(previous).length-1,1);
 assert.equal(w.split(current).length-1,1);
 assert.doesNotMatch(w,/continue-on-error:\s*true/);
});
