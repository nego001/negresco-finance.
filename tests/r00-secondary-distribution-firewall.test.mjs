import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const pins=Object.freeze({
  "forge-141-android-candidate": "265aeddd2acae6e2d202d6f802b47e09bfe05911",
  "forge-141-minimum-android-permissions": "1a58eeb1df225e6d0bf67ce0a917c595b540e545",
  "forge-142-android-minimum-permissions": "ed755c4bc76fbf94d14af407a8c2c1110691189f",
  "image-size-major-lab": "7aadb401d5cd5f1fc67f5aee7e0262d7c54daf21",
  "postcss-advisory-lab": "ecb135f6867ca36a48bb832f7fca81897b6cfd09"
});
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const gitBlob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
const expected=n=>`name: R00 HOLD - ${n}
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  block-unqualified-lab:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Deny binary generation and distribution pending independent review
        run: |
          echo "::error::R00 HOLD: laboratory APK generation and artifact distribution are disabled."
          exit 1
`;

for(const [name,sha] of Object.entries(pins)){
 test('R00 secondary deny-only route: '+name,()=>{
  assert.equal(read('.github/workflows/'+name+'.yml').toString('utf8'),expected(name));
 });
 test('R00 secondary exact historical archive: '+name,()=>{
  assert.equal(gitBlob(read('tooling/android/fixtures/r00-secondary-distribution-firewall/'+name+'.yml.txt')),sha);
 });
}
