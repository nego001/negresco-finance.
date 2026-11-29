import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('M179 mandatory JVM checks actual isolated biometric gate with twelve synthetic identity scenarios',()=>{
 const g=readFileSync('tooling/native-lock-spike/build.gradle.kts','utf8');
 const h=readFileSync('tooling/native-lock-spike/src/test/kotlin/com/negresco/finance/sqlcipher/lab/BiometricOperationGateM179Test.kt','utf8');
 assert.ok(g.includes('source(rootProject.file("../../tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricOperationGate.kt"))'));
 assert.match(g,/tasks.named\("policyCheck"\)\s*\{\s*dependsOn\("biometricOperationGateCheckM179"\)/);
 assert.match(g,/mainClass.set\("com.negresco.finance.sqlcipher.lab.BiometricOperationGateM179TestKt"\)/);
 assert.equal([...h.matchAll(/scenario\("[a-z0-9-]+"\)/g)].length,12);
 assert.equal([...h.matchAll(/repeat\(16\)/g)].length,3);
 assert.match(h,/check\(passed == 12\)/);
 assert.match(h,/it === c/);
 assert.match(h,/g.revoke\(\)/);
 assert.doesNotMatch(h,/\.init\(|\.doFinal\(|KeyStore\.getInstance|SecretKeySpec|openDatabase\(/);
});
