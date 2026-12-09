import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const prefix='tooling/android/fixtures/r00-ci-hardening/';
const pins={'ci':'a8bff6b004971fa9096872219a418ea58456c621','mobile-check':'63cc6894c1a838378d1ce660b28ca43476f39247'};
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const blob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
const deny=n=>`name: R00 HOLD - ${n}
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  block-unqualified-ci:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Deny unqualified CI execution
        run: |
          echo "::error::R00 HOLD: CI execution awaits independent review."
          exit 1
`;
for(const [n,sha] of Object.entries(pins)){
 test('R00 CI active containment/qualification and exact historical source: '+n,()=>{
  if(n==='ci'){
   assert.equal(read('.github/workflows/ci.yml').toString('utf8'),read('tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt').toString('utf8'));
  }else{
   assert.equal(read('.github/workflows/'+n+'.yml').toString('utf8'),deny(n));
  }
  assert.equal(blob(read(prefix+n+'.original.yml.txt')),sha);
 });
 test('R00 inert hardening proposal preserves job inventory with explicit isolation: '+n,()=>{
  const old=read(prefix+n+'.original.yml.txt').toString('utf8');
  const candidate=read(prefix+n+'.candidate.yml.txt').toString('utf8');
  const jobs=s=>[...s.split('jobs:\n')[1].matchAll(/^  ([a-z][a-z0-9-]+):$/gm)].map(m=>m[1]);
  assert.deepEqual(jobs(candidate),jobs(old));
  const count=n==='ci'?9:1;
  assert.equal(jobs(candidate).length,count);
  assert.equal((candidate.match(/persist-credentials: false/g)||[]).length,count);
  assert.equal((candidate.match(/if: github\.ref == 'refs\/heads\/integration\/r00-consolidation-firewall-20261204'/g)||[]).length,count);
  assert.equal((candidate.match(/Require tracked mobile lockfile \(fail closed\)/g)||[]).length,n==='ci'?2:1);
  assert.doesNotMatch(candidate,/^  (?:push|pull_request):|mobile_lock|npm install --no-audit|npx expo prebuild/m);
  assert.match(candidate,/^  workflow_dispatch:/m);
  assert.equal((candidate.match(/inputs\.run_emulators == true/g)||[]).length,n==='ci'?3:0);
  if(n==='ci')assert.match(candidate,/default: false/);
 });
}
