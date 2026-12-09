import {readCiWorkflow} from './helpers/r00_ci_workflow_selector.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M175 mandatory JVM policy task executes actual native preflight source across all eight observation combinations',()=>{
 const g=readFileSync('tooling/native-lock-spike/build.gradle.kts','utf8');
 const k=readFileSync('tooling/native-lock-spike/src/test/kotlin/com/negresco/finance/security/FinancialPreflightM175Test.kt','utf8');
 const w=readCiWorkflow();
 assert.ok(g.includes('source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeFinancialOperationPreflight.kt"))'));
 assert.match(g,/tasks.named\("policyCheck"\)\s*\{\s*dependsOn\("financialPreflightCheckM175"\)/);
 assert.match(g,/mainClass.set\("com.negresco.finance.security.FinancialPreflightM175TestKt"\)/);
 assert.match(w,/gradle -p tooling\/native-lock-spike policyCheck --no-daemon/);
 const cases=[...k.matchAll(/Triple\((true|false), (true|false), (true|false)\) to "(HOLD_[A-Z_]+)"/g)];
 assert.equal(cases.length,8);
 assert.equal(new Set(cases.map(x=>x.slice(1,4).join(','))).size,8);
 assert.match(k,/NativeFinancialOperationPreflight\.evaluate\(/);
 assert.match(k,/observed.name == hold/);
});
