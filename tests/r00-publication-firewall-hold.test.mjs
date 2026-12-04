import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const gitBlob=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');

test('R00 Android entry is an exact deny-only manual workflow',()=>{
  assert.equal(read('.github/workflows/android-apk.yml').toString('utf8'),"name: Android APK (R00 consolidation - build and publication held)\non:\n  workflow_dispatch:\npermissions:\n  contents: read\njobs:\n  block-unqualified-candidate:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - name: Deny APK generation until consolidation contracts are qualified\n        run: |\n          echo \"::error::R00 HOLD: Android candidate build, stable signing and distribution are disabled pending contract migration and independent candidate review.\"\n          exit 1\n");
});

test('R00 OTA entry matches the merged deny-only firewall exactly',()=>{
  assert.equal(gitBlob(read('.github/workflows/ota-preview.yml')),'b2aa3564dc8d6cb70b129db129c2bd091546977c');
});

test('R00 archived Android and OTA workflows preserve exact historical bytes outside Actions',()=>{
  assert.equal(gitBlob(read('tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt')),'10e4c4ffca38f036b636a9bd96311ae3637c7210');
  assert.equal(gitBlob(read('tooling/android/fixtures/r00-publication-firewall/ota-preview.yml.txt')),'8f489a85e395e838db36b707f6c14c472aa02952');
});

test('R00 retains exact M148 locked installer; no fallback installation policy changes',()=>{
  assert.equal(gitBlob(read('tooling/android/guardiao_ci_locked_install_m148.mjs')),'b62cdb515fc9212420dd0c3523be1f20adabec58');
});
