import {readCiWorkflow} from './helpers/r00_ci_workflow_selector.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';

const read=p=>readFileSync(p,'utf8');
const root='apps/mobile/modules/negresco-finance-security/';
const native=root+'android/src/main/java/com/negresco/finance/security/';
const inventory=JSON.parse(read('docs/security/financial_integration_readiness_m209.json'));
const expected=['key-custody','strong-authentication','encrypted-storage','integrity-authority','transaction-recovery','physical-qa'];

test('M209 readiness inventory never acts as release authorization',()=>{
 assert.equal(inventory.schemaVersion,1);
 assert.equal(inventory.scope,'STATIC_READINESS_INVENTORY_ONLY');
 assert.equal(inventory.releaseAuthorization,false);
 assert.match(inventory.baselineCommit,/^[0-9a-f]{40}$/);
 assert.deepEqual(inventory.gates.map(g=>g.id),expected);
 for(const g of inventory.gates){
   assert.equal(g.status,'HOLD');
   assert.ok(g.evidence.length>0 && g.required.length>=2);
   for(const file of g.evidence){
     assert.match(file,/^docs\/security\/[A-Z0-9_]+\.md$/);
     assert.ok(existsSync(file),file);
   }
 }
});

test('M209 inventory matches fixed native denial gates and existing Expo module',()=>{
 const k=read(native+'NativeFinancialBridgeCapabilities.kt');
 const m=read(native+'NegrescoFinanceSecurityV1Module.kt');
 const section=k.slice(k.indexOf('enum class IntegrationGate'),k.indexOf('fun integrationGateSnapshot'));
 assert.deepEqual([...section.matchAll(/\("([a-z-]+)"\)/g)].map(x=>x[1]),expected);
 assert.match(k,/IntegrationGate.entries.associate\s*\{ it.wireId to "HOLD_NOT_PROVEN_IN_APP" \}/);
 assert.match(m,/"financialIntegrationGates" to NativeFinancialBridgeCapabilities.integrationGateSnapshot\(\)/);
 assert.deepEqual([...m.matchAll(/AsyncFunction\("([^"]+)"\)/g)].map(x=>x[1]),
 ['getIntegrationInfo','inspectNativeLockStorePresence','inspectExistingNativeLockRecord']);
 for(const flag of ['financialStorageAllowed','keyReleaseAllowed','migrationAllowed']){
   const matches=[...m.matchAll(new RegExp('"'+flag+'" to (\\w+)','g'))];
   assert.equal(matches.length,3,flag);assert.ok(matches.every(x=>x[1]==='false'),flag);
 }
});

test('M209 module source declarations keep SQLCipher and biometric in QA scopes',()=>{
 const gradle=read(root+'android/build.gradle');
 const declarations=gradle.split(/\r?\n/).map(s=>s.trim()).filter(s=>!s.startsWith('//')&& /(?:net\.zetetic:|androidx\.biometric:|androidx\.sqlite:)/.test(s));
 assert.equal(declarations.length,6);
 for(const line of declarations)assert.match(line,/^(androidTestImplementation|debugImplementation)\s+['"]/);
 assert.ok(declarations.some(s=>s.startsWith('debugImplementation')&&s.includes('net.zetetic:sqlcipher-android:4.19.1')));
 assert.ok(declarations.some(s=>s.startsWith('androidTestImplementation')&&s.includes('androidx.biometric:biometric:1.1.0')));
 // Actual resolved graph and compiled AAR checks remain independent CI gates.
 const ci=readCiWorkflow();
 assert.ok(ci.includes('guardiao_native_release_dependency_m164.gradle'));
 assert.ok(ci.includes('guardiao_native_aar_isolation_m170.py'));
});
