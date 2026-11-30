import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectNativeFinanceReadiness} from '../apps/mobile/security/nativeFinanceReadiness.ts';
const ids=['key-custody','strong-authentication','encrypted-storage','integrity-authority','transaction-recovery','physical-qa'];
const valid=()=>({
 financialBridgeRevision:1,financialBridgeMode:'BLOCKED_DIAGNOSTIC_ONLY',
 financialIntegrationRevision:1,financialIntegrationMode:'HOLD_PRODUCTION_INTEGRATION',
 financialStorageAllowed:false,keyReleaseAllowed:false,migrationAllowed:false,
 financialIntegrationGates:Object.fromEntries(ids.map(id=>[id,'HOLD_NOT_PROVEN_IN_APP']))
});
const label='Seis requisitos da integração financeira de produção';
function denied(r){
 assert.equal(r.financialStorageAllowed,false);
 assert.equal(r.keyReleaseAllowed,false);
 assert.equal(r.migrationAllowed,false);
 assert.doesNotMatch(r.message,/FORGED_SECRET/);
}
test('M208 app-native gates use existing diagnostic export only',()=>{
 const root='apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/';
 const k=readFileSync(root+'NativeFinancialBridgeCapabilities.kt','utf8');
 const m=readFileSync(root+'NegrescoFinanceSecurityV1Module.kt','utf8');
 assert.match(k,/IntegrationGate.entries.associate/);
 assert.match(k,/HOLD_NOT_PROVEN_IN_APP/);
 for(const id of ids)assert.ok(k.includes('"'+id+'"'));
 assert.match(m,/"financialIntegrationGates" to NativeFinancialBridgeCapabilities.integrationGateSnapshot\(\)/);
 assert.deepEqual([...m.matchAll(/AsyncFunction\("([^"]+)"\)/g)].map(x=>x[1]),
 ['getIntegrationInfo','inspectNativeLockStorePresence','inspectExistingNativeLockRecord']);
});
test('M208 complete denial contract renders a fixed informational label',async()=>{
 const r=await inspectNativeFinanceReadiness('android',{getIntegrationInfo:valid});
 denied(r);assert.ok(r.message.includes(label));assert.equal(r.status,'native-lab-only');
});
test('M208 partial, forged, extra, inherited and obsolete gates never unlock',async()=>{
 const missing=valid();delete missing.financialIntegrationGates[ids[0]];
 const extra=valid();extra.financialIntegrationGates.extra='FORGED_SECRET';
 const changed=valid();changed.financialIntegrationGates[ids[0]]='FORGED_SECRET';
 const inherited=valid();inherited.financialIntegrationGates=Object.create(inherited.financialIntegrationGates);
 for(const info of [missing,extra,changed,inherited,
   {...valid(),financialIntegrationRevision:2},
   {...valid(),financialIntegrationMode:'FORGED_SECRET'},
   {...valid(),financialStorageAllowed:true},
   {...valid(),keyReleaseAllowed:true},
   {...valid(),migrationAllowed:true},
   {...valid(),financialIntegrationGates:[]},
   {financialBridgeRevision:1,financialBridgeMode:'BLOCKED_DIAGNOSTIC_ONLY'}]){
   const r=await inspectNativeFinanceReadiness('android',{getIntegrationInfo:()=>info});
   denied(r);assert.ok(!r.message.includes(label));
 }
});
test('M208 throwing gate getter fails closed',async()=>{
 const info=valid();
 Object.defineProperty(info.financialIntegrationGates,ids[0],{get(){throw Error('FORGED_SECRET')}});
 const r=await inspectNativeFinanceReadiness('android',{getIntegrationInfo:()=>info});
 denied(r);assert.equal(r.status,'native-diagnostic-error');assert.ok(!r.message.includes(label));
});
