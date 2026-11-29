import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('M176 mandatory native JVM policy executes actual denial fences and ten synthetic scenarios',()=>{
 const g=readFileSync('tooling/native-lock-spike/build.gradle.kts','utf8');
 const h=readFileSync('tooling/native-lock-spike/src/test/kotlin/com/negresco/finance/security/FinancialDenialFenceM176Test.kt','utf8');
 for(const file of ['NativeLockLifecycleFence.kt','NativeSyntheticOperationAttemptFence.kt','NativeSyntheticCallbackDenialFence.kt']){
   assert.ok(g.includes('source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/'+file+'"))'));
 }
 assert.match(g,/tasks.named\("policyCheck"\)\s*\{\s*dependsOn\("financialDenialFenceCheckM176"\)/);
 assert.match(g,/mainClass.set\("com.negresco.finance.security.FinancialDenialFenceM176TestKt"\)/);
 assert.equal([...h.matchAll(/scenario\("[a-z0-9-]+"\)/g)].length,10);
 assert.match(h,/Executors.newFixedThreadPool\(8\)/);
 assert.match(h,/CountDownLatch\(8\)/);
 assert.match(h,/HOLD_REPLAYED_ATTEMPT/);
 assert.match(h,/HOLD_NO_PENDING_CALLBACK/);
 assert.match(h,/HOLD_RECEIPT_MISMATCH/);
 assert.match(h,/HOLD_SESSION_REVOKED/);
 assert.match(h,/check\(passed == 10\)/);
});
