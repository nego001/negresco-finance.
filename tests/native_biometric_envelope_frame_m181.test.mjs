import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M181 shared frame is compiled into mandatory JVM and unwrap uses one owned snapshot across prompt',()=>{
 const g=readFileSync('tooling/native-lock-spike/build.gradle.kts','utf8');
 const e=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricSqlCipherKeyEnvelopeLab.kt','utf8');
 const h=readFileSync('tooling/native-lock-spike/src/test/kotlin/com/negresco/finance/sqlcipher/lab/BiometricEnvelopeFrameM181Test.kt','utf8');
 assert.ok(g.includes('source(rootProject.file("../../tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricEnvelopeFrameLab.kt"))'));
 assert.match(g,/tasks.named\("policyCheck"\)\s*\{\s*dependsOn\("biometricEnvelopeFrameCheckM181"\)/);
 const unwrap=e.split('suspend fun unwrapForLabOnly')[1];
 assert.ok(unwrap.indexOf('BiometricEnvelopeFrameLab.snapshot(envelope)')<unwrap.indexOf('withContext('));
 assert.match(unwrap,/snapshot\.iv\(\)/);
 assert.match(unwrap,/approved\.doFinal\(snapshot\.body\(\)\)/);
 assert.match(unwrap,/finally\s*\{\s*snapshot.close\(\)/);
 assert.doesNotMatch(unwrap,/envelope\.copyOfRange/);
 assert.equal([...h.matchAll(/scenario\("[a-z0-9-]+"\)/g)].length,9);
 assert.match(h,/AEADBadTagException/);
});
