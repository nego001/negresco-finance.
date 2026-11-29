import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M195 checkpoint challenge verifies pinned Ed25519 and consumes nonce before returning fixture verdict',()=>{
 const s=readFileSync('tooling/native-lock-spike/src/main/kotlin/com/negresco/finance/security/SyntheticFinancialAuthorityChallengeLab.kt','utf8');
 const tokens=['if(consumed) return SyntheticFinancialAuthorityVerdictLab.DENY_CONSUMED_OR_EXPIRED','consumed=true','if(expired())','fingerprint(pin)','MessageDigest.isEqual(nonce,returnedNonce)','Signature.getInstance("Ed25519")','if(claim!=expected)','if(expired())','return SyntheticFinancialAuthorityVerdictLab.VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY','nonce.fill(0)'];
 let i=-1;for(const token of tokens){const n=s.indexOf(token,i+1);assert.ok(n>i,token);i=n;}
 assert.doesNotMatch(s,/VERIFIED_LIVE_CURRENT|unlock\(|PrivateKey/);
 assert.match(readFileSync('tooling/native-lock-spike/build.gradle.kts','utf8'),/dependsOn\("financialAuthorityChallengeCheckM195"\)/);
});
