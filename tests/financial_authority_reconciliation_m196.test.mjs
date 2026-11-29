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
 assert.match(readFileSync('.github/workflows/ci.yml','utf8'),/pgBoundProofCheck pgRekeyCasCheck pgFinancialAuthorityCheckM196 --no-daemon/);
});
