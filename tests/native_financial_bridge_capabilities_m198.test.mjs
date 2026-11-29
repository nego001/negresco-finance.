import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectNativeFinanceReadiness} from '../apps/mobile/security/nativeFinanceReadiness.ts';
test('M198 real Expo module advertises fixed native operation holds through original diagnostic method only',async()=>{
 const k=readFileSync('apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeFinancialBridgeCapabilities.kt','utf8');
 const m=readFileSync('apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NegrescoFinanceSecurityV1Module.kt','utf8');
 const g=readFileSync('tooling/native-lock-spike/build.gradle.kts','utf8');
 assert.match(k,/BLOCKED_DIAGNOSTIC_ONLY/);
 assert.match(k,/HOLD_NATIVE_INTEGRATION_REQUIRED/);
 assert.match(m,/"financialOperationStatus" to NativeFinancialBridgeCapabilities.snapshot\(\)/);
 assert.deepEqual([...m.matchAll(/AsyncFunction\("([^"]+)"\)/g)].map(x=>x[1]),['getIntegrationInfo','inspectNativeLockStorePresence','inspectExistingNativeLockRecord']);
 assert.match(g,/dependsOn\("financialBridgeCapabilitiesCheckM198"\)/);
 for(const mode of ['BLOCKED_DIAGNOSTIC_ONLY','FORGED_GRANT',null]) {
   const r=await inspectNativeFinanceReadiness('android',{getIntegrationInfo:()=>({
     financialBridgeRevision:1,financialBridgeMode:mode,financialStorageAllowed:true,
     keyReleaseAllowed:true,migrationAllowed:true,financialOperationStatus:{append:'FORGED_SECRET'}
   })});
   assert.equal(r.financialStorageAllowed,false);assert.equal(r.keyReleaseAllowed,false);assert.equal(r.migrationAllowed,false);
   assert.equal(r.message.includes('Contrato de operações financeiras nativas v1 anunciado'),mode==='BLOCKED_DIAGNOSTIC_ONLY');
   assert.doesNotMatch(r.message,/FORGED/);
 }
});
