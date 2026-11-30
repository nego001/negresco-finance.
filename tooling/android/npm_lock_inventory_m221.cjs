'use strict';
// Lock metadata only: not installed bytes, a vulnerability scan, or a release SBOM.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const stable = require('./verify_stable_npm_lock.cjs');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

function capture(manifestPath, lockPath) {
  const manifest = fs.readFileSync(manifestPath);
  const lock = fs.readFileSync(lockPath);
  const count = stable.verify(manifestPath, lockPath);
  if (!manifest.equals(fs.readFileSync(manifestPath)) || !lock.equals(fs.readFileSync(lockPath))) {
    throw new Error('M221 BLOCK: npm inputs changed during inspection');
  }
  const parsed = stable.parseUniqueJson(lock.toString('utf8'));
  const components = Object.entries(parsed.packages).filter(([key]) => key !== '')
    .map(([location, pkg]) => ({
      location,
      name: pkg.name || location.split('node_modules/').at(-1),
      version: pkg.version,
      resolved: pkg.resolved,
      integrity: pkg.integrity,
      dev: pkg.dev === true,
      optional: pkg.optional === true,
      declaredDependencies: Object.fromEntries(Object.entries(pkg.dependencies || {}).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0))
    })).sort((a,b) => a.location < b.location ? -1 : a.location > b.location ? 1 : 0);
  if (components.length !== count) throw new Error('M221 BLOCK: component count mismatch');
  return {
    schemaVersion: 1, scope: 'NPM_LOCK_METADATA_ONLY', releaseAuthorization: false,
    package: {name: parsed.name, version: parsed.version},
    manifestSha256: sha(manifest), lockSha256: sha(lock),
    componentCount: count, components
  };
}
if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw new Error('expected manifest and lock paths');
    const result = capture(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (_) {
    console.error('M221 BLOCK: npm lock inventory incomplete');
    process.exitCode = 1;
  }
}
module.exports = {capture};
