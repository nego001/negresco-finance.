import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  KNOWN_ANDROID_DEBUG_SHA256,
  REQUIRED_QA_IDS,
  ReleaseGateError,
  ReleaseGateErrorCode,
  ReleaseGateStatus,
  ReleasePlatform,
  evaluateReleaseReadiness,
  validateArtifactProvenanceBundle,
  validateControlledCiVerdict,
  validatePhysicalQaChecklist,
  validateReleaseCertificateMetadata,
} from '../packages/security-core/src/release-signing-and-qa-gate-v1.mjs';

const NOW = 1765890000000; // 2026-12-16
const SHA40 = 'c56a8ea693772875b67f644162e2d5b67f054b39';
const HASH_SRC = 'a'.repeat(64);
const HASH_SBOM = 'b'.repeat(64);
const HASH_ART = 'c'.repeat(64);
const PERM_CERT_FP = 'd'.repeat(64);

function makeAllPassQaResults() {
  const map = {};
  for (const id of REQUIRED_QA_IDS) map[id] = 'PASS';
  return map;
}

function makeSyntheticCompleteCandidate() {
  return {
    certificate: {
      platform: ReleasePlatform.ANDROID,
      isDebugCertificate: false,
      subjectDn: 'CN=Negresco Finance Release, O=Negresco OS, C=BR',
      sha256Fingerprint: PERM_CERT_FP,
      signatureAlgorithm: 'SHA256withECDSA',
      notBeforeMs: NOW - 86_400_000,
      notAfterMs: NOW + 365 * 86_400_000,
      hardwareOrKmsCustodyVerified: true,
    },
    provenance: {
      platform: ReleasePlatform.ANDROID,
      gitSha: SHA40,
      sourceManifestSha256: HASH_SRC,
      sbomCycloneDxSha256: HASH_SBOM,
      artifactSha256: HASH_ART,
      apksignerVerified: true,
      releaseSurfaceClean: true,
      otaDisabled: true,
      otaCodeSigningVerified: false,
      dependencyAuditIssue83Clean: true,
      historicalReleasesIssue86Deprecated: true,
    },
    ciVerdict: {
      runId: '48929059232',
      commitSha: SHA40,
      totalQualifiedJobs: 5,
      passedQualifiedJobs: 5,
      failedQualifiedJobs: 0,
    },
    physicalQa: {
      executedOnPhysicalHardware: true,
      isEmulatorOrSimulation: false,
      deviceModel: 'Samsung Galaxy S24 (Synthetic Fixture)',
      osVersion: 'Android 15',
      candidateArtifactSha256: HASH_ART,
      results: makeAllPassQaResults(),
    },
    externalBlockers: {
      androidPhysicalQaPassed: true,
      issues120And126Closed: true,
      windowsNativeCustodyVerified: true,
      macosNativeCustodyVerified: true,
      r02ExternalAuthorityProvisioned: true,
      ownerExplicitReleaseApproval: true,
    },
    nowMs: NOW,
  };
}

test('R03 portability: release-signing-and-qa-gate-v1.mjs is pure ESM with zero node:* imports', () => {
  const src = readFileSync('packages/security-core/src/release-signing-and-qa-gate-v1.mjs', 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'R03 release gate contract must remain pure ESM');
  assert.equal(REQUIRED_QA_IDS.length, 40);
  assert.equal(REQUIRED_QA_IDS[0], 'QA-01');
  assert.equal(REQUIRED_QA_IDS[39], 'QA-40');
});

test('R03 negative & adversarial: rejects debug cert, expired cert, weak alg, private keys, 4/5 HTTP 429 CI, emulator QA & unsigned OTA', () => {
  const base = makeSyntheticCompleteCandidate();

  // 1. Android Debug CN & historical debug SHA-256 rejected
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, subjectDn: 'CN=Android Debug, O=Android, C=US' }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, sha256Fingerprint: KNOWN_ANDROID_DEBUG_SHA256 }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, isDebugCertificate: true }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN
  );

  // 2. Weak algorithm, expired cert, unverified custody & private key material rejected
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, signatureAlgorithm: 'SHA1withRSA' }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.WEAK_SIGNING_ALGORITHM
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, notAfterMs: NOW - 1 }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.CERTIFICATE_EXPIRED
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, hardwareOrKmsCustodyVerified: false }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.PRIVATE_KEY_CUSTODY_UNVERIFIED
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...base.certificate, keystorePassword: 'secret' }, NOW),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.SECRET_FIELD_FORBIDDEN
  );

  // 3. Partial CI (4/5 with HTTP 429 on native-lock-spike) MUST NOT pass
  assert.throws(
    () => validateControlledCiVerdict({
      runId: '48989221348',
      commitSha: SHA40,
      totalQualifiedJobs: 5,
      passedQualifiedJobs: 4,
      failedQualifiedJobs: 1,
    }),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED
  );

  // 4. Unsigned OTA & contaminated release surface rejected
  assert.throws(
    () => validateArtifactProvenanceBundle({ ...base.provenance, otaDisabled: false, otaCodeSigningVerified: false }),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.UNSIGNED_OTA_FORBIDDEN
  );
  assert.throws(
    () => validateArtifactProvenanceBundle({ ...base.provenance, releaseSurfaceClean: false }),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.RELEASE_SURFACE_CONTAMINATED
  );

  // 5. Emulator QA & incomplete QA-01..40 rejected
  assert.throws(
    () => validatePhysicalQaChecklist({ ...base.physicalQa, isEmulatorOrSimulation: true }, HASH_ART),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED
  );
  const missingOne = makeAllPassQaResults();
  delete missingOne['QA-24'];
  assert.throws(
    () => validatePhysicalQaChecklist({ ...base.physicalQa, results: missingOne }, HASH_ART),
    err => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.QA_CHECKLIST_INCOMPLETE
  );
});

test('R03 positive synthetic contract vs real live candidate HOLD check (reusing real M219 provenance & CycloneDX 1.6 SBOM tools)', async t => {
  // 1. Synthetic complete bundle passes ONLY when 100% of gates & blockers are satisfied
  const auditEvents = [];
  const synth = makeSyntheticCompleteCandidate();
  const okRes = evaluateReleaseReadiness({ ...synth, auditSink: ev => auditEvents.push(ev) });
  assert.equal(okRes.status, ReleaseGateStatus.QUALIFIED_FOR_OWNER_RELEASE_APPROVAL);
  assert.equal(okRes.releaseAllowed, true);
  assert.equal(okRes.blockerCount, 0);
  assert.equal(auditEvents.length, 1);

  // 2. Real offline execution of M221 lockfile inventory + CycloneDX 1.6 SBOM capture & verify on current repo candidate
  const tmpDir = await mkdtemp(join(tmpdir(), 'negresco-r03-prov-'));
  t.after(() => rm(tmpDir, { recursive: true, force: true }));

  const m221 = spawnSync('node', ['tooling/android/npm_lock_inventory_m221.cjs', 'apps/mobile/package.json', 'apps/mobile/package-lock.json'], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert.equal(m221.status, 0, `M221 lock inventory failed: ${m221.stderr}`);
  const sourceManifestSha256 = createHash('sha256').update(m221.stdout).digest('hex');

  const sbomOutPath = join(tmpDir, 'sbom.cdx.json');
  const sbomCap = spawnSync(
    'node',
    ['tooling/android/npm_lock_cyclonedx_sbom.cjs', 'capture', 'apps/mobile/package-lock.json', sbomOutPath],
    { encoding: 'utf8', timeout: 15_000 }
  );
  assert.equal(sbomCap.status, 0, `CycloneDX SBOM capture failed: ${sbomCap.stderr}`);
  const sbomVer = spawnSync(
    'node',
    ['tooling/android/npm_lock_cyclonedx_sbom.cjs', 'verify', 'apps/mobile/package-lock.json', sbomOutPath],
    { encoding: 'utf8', timeout: 15_000 }
  );
  assert.equal(sbomVer.status, 0, `CycloneDX SBOM verify failed: ${sbomVer.stderr}`);
  const sbomRaw = readFileSync(sbomOutPath, 'utf8');
  const sbomParsed = JSON.parse(sbomRaw);
  assert.equal(sbomParsed.bomFormat, 'CycloneDX');
  assert.equal(sbomParsed.specVersion, '1.6');
  assert.ok(Array.isArray(sbomParsed.components) && sbomParsed.components.length > 0);
  const sbomSha256 = createHash('sha256').update(sbomRaw).digest('hex');

  // Evaluate REAL current candidate state (Run 48989221348 4/5 + open external blockers) -> MUST stay HOLD_BLOCKED
  const liveEval = evaluateReleaseReadiness({
    certificate: {
      platform: ReleasePlatform.ANDROID,
      isDebugCertificate: true,
      subjectDn: 'CN=Android Debug, O=Android, C=US',
      sha256Fingerprint: KNOWN_ANDROID_DEBUG_SHA256,
      signatureAlgorithm: 'SHA256withRSA',
      notBeforeMs: NOW - 1000,
      notAfterMs: NOW + 1000,
      hardwareOrKmsCustodyVerified: false,
    },
    provenance: {
      platform: ReleasePlatform.ANDROID,
      gitSha: SHA40,
      sourceManifestSha256,
      sbomCycloneDxSha256: sbomSha256,
      artifactSha256: '0'.repeat(64),
      apksignerVerified: false,
      releaseSurfaceClean: true,
      otaDisabled: true,
      dependencyAuditIssue83Clean: false,
      historicalReleasesIssue86Deprecated: true,
    },
    ciVerdict: {
      runId: '48989221348',
      commitSha: SHA40,
      totalQualifiedJobs: 5,
      passedQualifiedJobs: 4,
      failedQualifiedJobs: 1,
    },
    physicalQa: {
      executedOnPhysicalHardware: false,
      isEmulatorOrSimulation: false,
      deviceModel: '',
      osVersion: '',
      candidateArtifactSha256: '0'.repeat(64),
      results: {},
    },
    externalBlockers: {
      androidPhysicalQaPassed: false,
      issues120And126Closed: false,
      windowsNativeCustodyVerified: false,
      macosNativeCustodyVerified: false,
      r02ExternalAuthorityProvisioned: false,
      ownerExplicitReleaseApproval: false,
    },
    nowMs: NOW,
  });

  assert.equal(liveEval.status, ReleaseGateStatus.HOLD_BLOCKED);
  assert.equal(liveEval.releaseAllowed, false);
  assert.equal(liveEval.checks.certificate, false);
  assert.equal(liveEval.checks.ciVerdict, false);
  assert.equal(liveEval.checks.physicalQa, false);
  assert.equal(liveEval.checks.externalBlockers, false);
  assert.ok(liveEval.blockerCount >= 10, `Expected all real blockers to remain open, got ${liveEval.blockerCount}`);
});
