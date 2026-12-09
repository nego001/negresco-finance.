import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const candidate=read('tooling/android/fixtures/r00-ci-hardening/ci.candidate.yml.txt');
const routes=[["negresco-npm-lock-m221","r00_npm_lock","success"],["negresco-source-inputs-m219","r00_source_inputs","success"],["negresco-native-dependencies-m220","r00_native_graph","success"],["expo-native-synthetic-test-reports","r00_expo_reports","always"],["native-lock-emulator-test-reports","r00_native_lock_reports","failure"],["sqlcipher-emulator-test-reports","r00_sqlcipher_reports","always"]];
test('R00 all six inert CI uploads are gated and target isolated staging',()=>{
 const blocks=candidate.split(/^      - /m);
 const uploads=blocks.filter(b=>/uses: actions\/upload-artifact@/.test(b));
 assert.equal(uploads.length,6);
 for(const [name,id,status] of routes){
  const i=blocks.findIndex(b=>b.includes('id: '+id+'\n'));
  assert.ok(i>=0);
  const guard=blocks[i], upload=blocks[i+1];
  assert.ok(guard.includes('run: python3 tooling/android/r00_artifact_guard.py '+name+'\n'));
  assert.ok(guard.includes('if: '+status+'()'));
  assert.ok(upload.includes("steps."+id+".outcome == 'success'"));
  assert.ok(upload.includes('path: ${{ runner.temp }}/r00-artifacts/'+name+'/'));
  assert.ok(upload.includes('if-no-files-found: error'));
  assert.ok(upload.includes('overwrite: false')&&upload.includes('include-hidden-files: false'));
 }
 assert.equal(read('.github/workflows/ci.yml'),read('tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt'));
 assert.doesNotMatch(read('.github/workflows/android-apk.yml'),/uses:|upload-artifact/);
 assert.doesNotMatch(read('.github/workflows/ota-preview.yml'),/uses:|upload-artifact/);
});
