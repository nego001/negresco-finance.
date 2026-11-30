import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import inventory from '../tooling/android/npm_lock_inventory_m221.cjs';

const manifest = fileURLToPath(new URL('../apps/mobile/package.json', import.meta.url));
const lock = fileURLToPath(new URL('../apps/mobile/package-lock.json', import.meta.url));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('M221 all 762 reviewed npm component locations and SHA-512 pins match lock', () => {
  const result = inventory.capture(manifest, lock);
  const raw = JSON.parse(fs.readFileSync(lock, 'utf8')).packages;
  assert.equal(result.scope, 'NPM_LOCK_METADATA_ONLY');
  assert.equal(result.releaseAuthorization, false);
  assert.equal(result.componentCount, 762);
  assert.equal(result.manifestSha256, sha(manifest));
  assert.equal(result.lockSha256, sha(lock));
  assert.deepEqual(result.components.map(c => c.location), Object.keys(raw).filter(Boolean).sort());
  for (const c of result.components) {
    assert.equal(c.integrity, raw[c.location].integrity);
    assert.equal(c.version, raw[c.location].version);
    assert.equal(c.resolved, raw[c.location].resolved);
    assert.deepEqual(c.declaredDependencies, raw[c.location].dependencies || {});
  }
  assert.equal(JSON.stringify(result), JSON.stringify(inventory.capture(manifest, lock)));
});

test('M221 corrupted integrity or registry fails existing stable policy', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'negresco-m221-'));
  try {
    const target = path.join(tmp, 'lock.json');
    for (const field of ['integrity', 'resolved']) {
      const raw = JSON.parse(fs.readFileSync(lock, 'utf8'));
      const entry = Object.keys(raw.packages).find(Boolean);
      raw.packages[entry][field] = field === 'integrity' ? 'sha512-invalid' : 'https://example.invalid/pkg.tgz';
      fs.writeFileSync(target, JSON.stringify(raw));
      assert.throws(() => inventory.capture(manifest, target));
    }
  } finally { fs.rmSync(tmp, {recursive: true, force: true}); }
});
