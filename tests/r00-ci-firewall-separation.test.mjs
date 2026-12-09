import test from 'node:test';
import assert from 'node:assert/strict';
import {readCiWorkflow, EXPECTED_CI_BLOBS} from './helpers/r00_ci_workflow_selector.mjs';

test('R00 active CI firewall stays strictly deny-only while HOLD is active', () => {
  const active = readCiWorkflow('active');
  assert.match(active, /^name: R00 HOLD - ci$/m);
  assert.match(active, /workflow_dispatch:/);
  assert.match(active, /contents: read/);
  assert.match(active, /exit 1/);
  assert.doesNotMatch(active, /uses:|upload-artifact|contents:\s*write|secrets\./);
});

test('R00 historical and pinned candidate CI fixtures are distinct, immutable and read-only', () => {
  assert.notEqual(EXPECTED_CI_BLOBS.active, EXPECTED_CI_BLOBS.historical);
  assert.notEqual(EXPECTED_CI_BLOBS.historical, EXPECTED_CI_BLOBS.candidate);
  const historical = readCiWorkflow('historical');
  const candidate = readCiWorkflow('candidate');
  assert.ok(historical.length > 10000);
  assert.ok(candidate.length > 10000);
  assert.match(candidate, /^on:\n  workflow_dispatch:/m);
  assert.match(candidate, /^permissions:\n  contents: read$/m);
  assert.doesNotMatch(candidate, /contents:\s*write|packages:\s*write|id-token:\s*write|gh release|eas update|assembleRelease/);
  const uses = [...candidate.matchAll(/uses:\s*([^\s#]+)/g)].map(m => m[1]);
  assert.ok(uses.length > 0);
  for (const ref of uses) {
    assert.match(ref, /@[0-9a-f]{40}$/, `candidate CI action must be SHA-40 pinned: ${ref}`);
  }
  // Candidate strengthens historical M148 and upload controls (unconditional tracked lock + SHA-40 upload-artifact)
  assert.equal(candidate.split('git ls-files --error-unmatch package-lock.json').length - 1, 2);
  assert.doesNotMatch(candidate, /actions\/upload-artifact@v4/);
  assert.match(candidate, /actions\/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02/);
});
