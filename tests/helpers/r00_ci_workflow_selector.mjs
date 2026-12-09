import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const activePath = new URL('../../.github/workflows/ci.yml', import.meta.url);
const historicalPath = new URL('../../tooling/android/fixtures/r00-ci-hardening/ci.original.yml.txt', import.meta.url);
const hardeningPath = new URL('../../tooling/android/fixtures/r00-ci-hardening/ci.candidate.yml.txt', import.meta.url);
const candidatePath = new URL('../../tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt', import.meta.url);

export const EXPECTED_CI_BLOBS = Object.freeze({
  active: '4b5f7799d2e741886a6537a30d619004deee611a',
  historical: 'a8bff6b004971fa9096872219a418ea58456c621',
  hardening: 'def2cf999bae2bc2c055de292fac08a5a4e6dc23',
  candidate: 'b5c6cb082d417e56564389fc0b54bfc43a1e4f5f',
});

const gitBlob = bytes => createHash('sha1').update(Buffer.from('blob ' + bytes.length + '\0')).update(bytes).digest('hex');

const paths = {
  active: activePath,
  historical: historicalPath,
  hardening: hardeningPath,
  candidate: candidatePath,
};

/**
 * Explicit selector separating:
 * - 'active': live .github/workflows/ci.yml (R00 HOLD deny-only firewall)
 * - 'historical': archived pre-HOLD ci.yml fixture (exact immutable Git blob)
 * - 'hardening': R00 CI hardening proposal fixture
 * - 'candidate': R00 SHA-40 pinned supply-chain candidate CI fixture (default for CI contract tests)
 */
export function readCiWorkflow(mode = process.env.R00_CI_WORKFLOW_MODE ?? 'candidate') {
  assert.ok(Object.hasOwn(paths, mode), `unrecognized R00 CI workflow mode: ${mode}`);
  const activeBytes = readFileSync(activePath);
  assert.equal(gitBlob(activeBytes), EXPECTED_CI_BLOBS.active, 'active ci.yml drifted from R00 HOLD deny-only firewall');
  const bytes = readFileSync(paths[mode]);
  assert.equal(gitBlob(bytes), EXPECTED_CI_BLOBS[mode], `${mode} ci.yml fixture drift`);
  return bytes.toString('utf8');
}
