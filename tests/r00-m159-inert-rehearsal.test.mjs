import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {propose} from '../tooling/android/guardiao_distribution_route_m159.mjs';
import {verifyDistributionRoute} from './helpers/guardiao_distribution_contract_m160.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const blob=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
const android='.github/workflows/android-apk.yml';
const ota='.github/workflows/ota-preview.yml';
const lab='.github/workflows/guardiao-distribution-rehearsal-m159.yml';
const historical='tooling/android/fixtures/r00-publication-firewall/guardiao-distribution-rehearsal-m159.yml.txt';

test('R00 M159 preserves exact original rehearsal outside executable workflow directory',()=>{
  assert.equal(blob(read(historical)),'1ed3cea1109efe543a5a9acedba6a624bb2bb45b');
});

test('R00 M159 historical baseline and proposal pass independent M160 contract without changing firewall bytes',()=>{
  const before=[read(android),read(ota)];
  const baseline=read('tooling/android/fixtures/guardiao-distribution-baseline-m161.yml.txt').toString('utf8');
  const proposal=propose(baseline);
  assert.equal(verifyDistributionRoute(baseline),'historical');
  assert.equal(verifyDistributionRoute(proposal),'reviewed-proposal');
  assert.equal(proposal,read('tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt').toString('utf8'));
  assert.deepEqual([read(android),read(ota)],before);
});

test('R00 M159 lab has scoped trigger, explicit inert comparison, preserved M148 rehearsal and no active YAML replacement',()=>{
  const source=read(lab).toString('utf8');
  const original=read(historical).toString('utf8');
  assert.match(source,/branches:\s*\n\s*- lab\/p01-guardiao-distribution-rehearsal-m159-v1/);
  assert.match(source,/permissions:\s*\n\s*contents: read/);
  assert.doesNotMatch(source,/(?:^|\n)\s*(?:cp|trap|mv|sed)\s|contents: write|secrets\.|upload-artifact|assembleRelease|assembleDebug|workflow_dispatch:|gh release/);
  assert.ok(source.includes('cmp tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt "$RUNNER_TEMP/m159-candidate-workflow.txt"'));
  assert.ok(source.includes('tests/r00-publication-firewall-hold.test.mjs'));
  const begin=original.indexOf('      - name: Rehearse exact reviewed install and prebuild from proposed route\n');
  const end=original.indexOf('      - name: Differential contracts against proposed workflow in disposable checkout only\n');
  assert.ok(begin>=0&&end>begin);
  assert.ok(source.includes(original.slice(begin,end)));
  assert.ok(source.includes('git diff --exit-code -- .github/workflows tooling/android/fixtures/r00-publication-firewall'));
});
