import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const base = 'apps/mobile/modules/negresco-finance-security/';
const native = base+'android/src/';
const kotlin = '/java/com/negresco/finance/security/NegrescoFinancePreviewModule.kt';

test('closeout preview launch is Debug-only and Release registration has no callable functions',()=>{
  const debug=read(native+'debug'+kotlin);
  const release=read(native+'release'+kotlin);
  const main=read(native+'main/java/com/negresco/finance/security/NegrescoFinanceSecurityV1Module.kt');
  const config=JSON.parse(read(base+'expo-module.config.json'));
  assert.ok(config.android.modules.includes('com.negresco.finance.security.NegrescoFinancePreviewModule'));
  assert.match(debug,/AsyncFunction\("openPreview"\) Coroutine \{ ->/);
  assert.match(debug,/Lifecycle\.State\.RESUMED/);
  assert.match(debug,/activity\.startActivity\(Intent\(activity, SyntheticBiometricSqlcipherManualQaActivity::class\.java\)/);
  assert.doesNotMatch(debug,/startManualQa\(|putExtra\(|SQLiteDatabase|KeyStore/);
  assert.match(release,/Name\("NegrescoFinancePreview"\)/);
  assert.doesNotMatch(release,/AsyncFunction|Function\(|startActivity|SyntheticBiometric|openPreview/);
  assert.equal((main.match(/AsyncFunction\(/g)||[]).length,3);
  assert.doesNotMatch(main,/openPreview/);
});

test('closeout Home routes only an explicit Debug Android tap to the optional native launcher',()=>{
  const app=read('apps/mobile/App.tsx');
  const bridge=read(base+'src/NegrescoFinancePreview.ts');
  assert.match(app,/\{__DEV__&&Platform\.OS==='android'&&<View/);
  assert.match(app,/accessibilityLabel="Abrir demonstração financeira nativa" onPress=\{launchFinancialPreview\}/);
  assert.match(app,/const opened=await openNativeFinancialPreview\(\)/);
  assert.match(bridge,/if \(!__DEV__ \|\| Platform\.OS !== 'android'\) return false/);
  assert.match(bridge,/requireOptionalNativeModule\('NegrescoFinancePreview'\)/);
  assert.match(bridge,/return await host\.openPreview\(\) === true/);
});
