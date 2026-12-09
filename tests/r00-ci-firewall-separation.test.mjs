import test from 'node:test';
import assert from 'node:assert/strict';
import {readCiWorkflow, EXPECTED_CI_BLOBS} from './helpers/r00_ci_workflow_selector.mjs';

test('R00 active controlled CI matches qualified SHA-40 candidate with 4 unqualified jobs locked off', () => {
  const active = readCiWorkflow('active');
  const candidate = readCiWorkflow('candidate');
  assert.equal(active, candidate);
  assert.match(active, /^on:\n  workflow_dispatch:/m);
  assert.match(active, /^permissions:\n  contents: read$/m);
  assert.equal((active.match(/^\s{4}if: \$\{\{ false \}\}$/gm) || []).length, 4, 'all 4 unqualified jobs (3 emulators + postgres) must remain locked off');
  assert.doesNotMatch(active, /contents:\s*write|packages:\s*write|id-token:\s*write|secrets\.|gh release|eas update|assembleRelease/);
});

test('R00 historical and qualified candidate CI fixtures are distinct, immutable and read-only', () => {
  assert.equal(EXPECTED_CI_BLOBS.active, EXPECTED_CI_BLOBS.candidate);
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
