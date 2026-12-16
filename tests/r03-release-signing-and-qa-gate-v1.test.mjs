import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  CANONICAL_R03_VERIFIER_TOOLS,
  CANONICAL_REPOSITORY,
  KNOWN_ANDROID_DEBUG_SHA256,
  REQUIRED_CONTROLLED_CI_JOBS,
  REQUIRED_QA_IDS,
  ReleaseGateError,
  ReleaseGateErrorCode,
  ReleaseGateStatus,
  ReleasePlatform,
  assertNoForbiddenSecretFieldsDeep,
  evaluateReleaseReadiness,
  validateControlledCiVerdict,
  validatePhysicalQaChecklist,
  validateReleaseCertificateMetadata,
  validateReleaseMetadataStructure,
  verifyAuthenticEvidenceBundle,
} from '../packages/security-core/src/release-signing-and-qa-gate-v1.mjs';
import {
  runConfigureReleaseSigningQualifier,
  runCycloneDxSbomInventory,
  runOtaReleaseSigningVerifier,
  runReleaseApkSurfaceVerifier,
} from '../packages/security-core/src/adapters/r03-evidence-verifiers-v1.mjs';

const REPO_ROOT = process.cwd();
const NOW_MS = Date.UTC(2026, 11, 16, 15, 0, 0);

function deterministicDigest(label, len = 64) {
  return crypto.createHash('sha256').update(`negresco-r03-fixture:${label}`).digest('hex').slice(0, len);
}

function makeEvidence(tool, label, { gitSha, artifactSha256 = null, isSynthetic = false, extra = {} } = {}) {
  return {
    status: 'PASS',
    verifierTool: tool,
    evidenceRef: `evidence/${label}.json`,
    evidenceSha256: deterministicDigest(`ev-${label}`),
    recordedAtMs: NOW_MS - 60_000,
    isSynthetic,
    evidenceOrigin: isSynthetic ? 'synthetic_qualification' : 'authentic_verifier',
    ...(gitSha ? { candidateGitSha: gitSha } : {}),
    ...(artifactSha256 ? { candidateArtifactSha256: artifactSha256 } : {}),
    ...extra,
  };
}

function makeQaResults(deviceSerialHash, { isSynthetic = false } = {}) {
  return Object.fromEntries(
    REQUIRED_QA_IDS.map((id) => [
      id,
      {
        status: 'PASS',
        evidenceRef: `qa/samsung-a55/${id}.log`,
        evidenceSha256: deterministicDigest(`qa-${id}`),
        recordedAtMs: NOW_MS - 120_000,
        deviceSerialHash,
        isSynthetic,
      },
    ])
  );
}

function makeAuthenticCandidateBundle({ isSynthetic = false } = {}) {
  const gitSha = deterministicDigest('git-commit', 40);
  const artifactSha256 = deterministicDigest('release-apk');
  const certFp = deterministicDigest('permanent-release-cert');
  const deviceSerialHash = deterministicDigest('samsung-device-serial');

  const certificate = {
    platform: ReleasePlatform.ANDROID,
    isDebugCertificate: false,
    isSynthetic,
    subjectDn: 'CN=Negresco Finance Release, O=Negresco, C=BR',
    sha256Fingerprint: certFp,
    signatureAlgorithm: 'SHA256withECDSA',
    notBeforeMs: NOW_MS - 30 * 24 * 60 * 60 * 1000,
    notAfterMs: NOW_MS + 365 * 24 * 60 * 60 * 1000,
    custodyEvidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.KEY_CUSTODY_ATTESTATION, 'custody', { isSynthetic }),
  };

  const provenance = {
    platform: ReleasePlatform.ANDROID,
    isSynthetic,
    gitSha,
    sourceManifestSha256: deterministicDigest('m219-manifest'),
    sbomCycloneDxSha256: deterministicDigest('cyclonedx-sbom'),
    artifactSha256,
    signingCertificateSha256: certFp,
    otaMode: 'signed-ota',
    buildProvenanceEvidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.BUILD_PROVENANCE_M219, 'm219', { gitSha, isSynthetic }),
    sbomEvidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.CYCLONEDX_SBOM, 'sbom', { gitSha, isSynthetic }),
    dependencyAuditIssue83Evidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.DEPENDENCY_AUDIT_83, 'audit-83', {
      gitSha,
      isSynthetic,
      extra: { vulnerabilitySummary: { critical: 0, high: 0, moderate: 0, low: 0, info: 0, total: 0 } },
    }),
    historicalDeprecationIssue86Evidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.HISTORICAL_DEPRECATION_86, 'dep-86', { isSynthetic }),
    releaseSurfaceEvidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.RELEASE_APK_SURFACE, 'surface', {
      gitSha,
      artifactSha256,
      isSynthetic,
    }),
    apksignerEvidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.APKSIGNER, 'apksigner', {
      gitSha,
      artifactSha256,
      isSynthetic,
    }),
    otaEvidence: makeEvidence(CANONICAL_R03_VERIFIER_TOOLS.OTA_SIGNING, 'ota', { gitSha, isSynthetic }),
  };

  const ciVerdict = {
    runId: '49012345678',
    commitSha: gitSha,
    repository: CANONICAL_REPOSITORY,
    workflow: '.github/workflows/ci.yml',
    ref: 'refs/heads/integration/r00-consolidation-firewall-20261204',
    runEmulators: false,
    isSynthetic,
    jobs: REQUIRED_CONTROLLED_CI_JOBS.map((name) => ({
      name,
      conclusion: 'success',
      commitSha: gitSha,
      completedAtMs: NOW_MS - 300_000,
    })),
  };

  const physicalQa = {
    platform: ReleasePlatform.ANDROID,
    executedOnPhysicalHardware: true,
    isEmulatorOrSimulation: false,
    isSynthetic,
    deviceModel: 'Samsung Galaxy A55 5G',
    osVersion: 'Android 15',
    deviceSerialHash,
    candidateGitSha: gitSha,
    candidateArtifactSha256: artifactSha256,
    signingCertificateSha256: certFp,
    results: makeQaResults(deviceSerialHash, { isSynthetic }),
  };

  const externalBlockers = {
    androidPhysicalQaEvidence: makeEvidence('physical-android-qa-packet', 'qa-android', { gitSha, isSynthetic }),
    issues120And126Evidence: makeEvidence('physical-android-qa-packet', 'issues-120-126', { gitSha, isSynthetic }),
    windowsNativeCustodyEvidence: makeEvidence('windows-dpapi-credman-qa', 'win-native', { gitSha, isSynthetic }),
    macosNativeCustodyEvidence: makeEvidence('macos-keychain-qa', 'mac-native', { gitSha, isSynthetic }),
    r02ExternalAuthorityEvidence: makeEvidence('r02-external-authority-health', 'r02-ext', { gitSha, isSynthetic }),
  };

  const ownerAuthorization = {
    explicitReleaseApproval: true,
    approvedBy: 'Paulo Vitor (Owner)',
    approvalTicketRef: 'OWNER-RELEASE-APPROVAL-2026-12-16',
    approvedCommitSha: gitSha,
    approvedArtifactSha256: artifactSha256,
    approvedAtMs: NOW_MS - 30_000,
    isSynthetic,
  };

  return { certificate, provenance, ciVerdict, physicalQa, externalBlockers, ownerAuthorization };
}

test('R03.2 separates structural validation from authentic verification and blocks synthetic/fictitious evidence', () => {
  const syntheticBundle = makeAuthenticCandidateBundle({ isSynthetic: true });

  // Structural validation passes on well-formed synthetic fixtures
  const structural = validateReleaseMetadataStructure({ ...syntheticBundle, nowMs: NOW_MS });
  assert.equal(structural.valid, true, `Expected structural valid, got: ${structural.errors.join('; ')}`);

  // Authentic verification strictly rejects synthetic fixtures
  const authentic = verifyAuthenticEvidenceBundle({ ...syntheticBundle, nowMs: NOW_MS });
  assert.equal(authentic.authentic, false);
  assert.ok(authentic.blockers.some((b) => b.includes(ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN)));

  // Even with productionHold=false, synthetic fixture can NEVER authorize publication
  const verdict = evaluateReleaseReadiness({
    ...syntheticBundle,
    policy: { productionHold: false },
    nowMs: NOW_MS,
  });
  assert.equal(verdict.technicalReadiness.ready, false);
  assert.equal(verdict.publicationPermission.allowed, false);
  assert.equal(verdict.releaseAllowed, false);
  assert.equal(verdict.status, ReleaseGateStatus.HOLD_BLOCKED);

  // Fictitious repeated hashes (e.g. 'a'.repeat(64)) are rejected by authentic verification
  const fictitiousBundle = makeAuthenticCandidateBundle({ isSynthetic: false });
  fictitiousBundle.certificate.sha256Fingerprint = 'a'.repeat(64);
  fictitiousBundle.provenance.signingCertificateSha256 = 'a'.repeat(64);
  fictitiousBundle.physicalQa.signingCertificateSha256 = 'a'.repeat(64);
  const fictAuth = verifyAuthenticEvidenceBundle({ ...fictitiousBundle, nowMs: NOW_MS });
  assert.equal(fictAuth.authentic, false);
  assert.ok(fictAuth.blockers.some((b) => b.includes(ReleaseGateErrorCode.FICTITIOUS_DIGEST_FORBIDDEN)));
});

test('R03.2 Production HOLD blocks publication regardless of technical readiness and owner approval', () => {
  const bundle = makeAuthenticCandidateBundle({ isSynthetic: false });
  const events = [];

  // Default policy (productionHold omitted -> defaults to true)
  const holdDefault = evaluateReleaseReadiness({
    ...bundle,
    nowMs: NOW_MS,
    auditSink: (ev) => events.push(ev),
  });
  assert.equal(holdDefault.structuralValidation.valid, true);
  assert.equal(holdDefault.technicalReadiness.ready, true);
  assert.equal(holdDefault.ownerAuthorization.granted, true);
  assert.equal(holdDefault.publicationPermission.productionHold, true);
  assert.equal(holdDefault.publicationPermission.allowed, false);
  assert.equal(holdDefault.releaseAllowed, false);
  assert.equal(holdDefault.status, ReleaseGateStatus.HOLD_BLOCKED);
  assert.ok(holdDefault.blockers.some((b) => b.includes(ReleaseGateErrorCode.PRODUCTION_HOLD_ACTIVE)));
  assert.equal(events[0].type, 'POLICY_DENIED');

  // With productionHold=false but WITHOUT owner approval -> technically ready, publication still denied
  const awaitingOwner = evaluateReleaseReadiness({
    ...bundle,
    ownerAuthorization: { explicitReleaseApproval: false },
    policy: { productionHold: false },
    nowMs: NOW_MS,
  });
  assert.equal(awaitingOwner.technicalReadiness.ready, true);
  assert.equal(awaitingOwner.ownerAuthorization.granted, false);
  assert.equal(awaitingOwner.publicationPermission.allowed, false);
  assert.equal(awaitingOwner.releaseAllowed, false);
  assert.equal(awaitingOwner.status, ReleaseGateStatus.TECHNICALLY_READY_AWAITING_OWNER_APPROVAL);

  // Only when all three (technicalReadiness + ownerAuthorization + productionHold=false) are satisfied
  const permitted = evaluateReleaseReadiness({
    ...bundle,
    policy: { productionHold: false },
    nowMs: NOW_MS,
  });
  assert.equal(permitted.technicalReadiness.ready, true);
  assert.equal(permitted.ownerAuthorization.granted, true);
  assert.equal(permitted.publicationPermission.allowed, true);
  assert.equal(permitted.releaseAllowed, true);
  assert.equal(permitted.status, ReleaseGateStatus.PUBLICATION_PERMITTED);
});

test('R03.2 rejects bare booleans, bare PASS strings, candidate mismatches, partial CI, temporal abuse, and nested secrets', () => {
  const bundle = makeAuthenticCandidateBundle({ isSynthetic: false });

  // 1. Bare caller-declared boolean in custody or provenance rejected
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...bundle.certificate, custodyEvidence: true }, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED
  );

  // 2. Bare 'PASS' string in QA-01..40 rejected
  const barePassQa = structuredClone(bundle.physicalQa);
  barePassQa.results['QA-01'] = 'PASS';
  assert.throws(
    () => validatePhysicalQaChecklist(barePassQa, {
      expectedPlatform: ReleasePlatform.ANDROID,
      expectedGitSha: bundle.provenance.gitSha,
      expectedArtifactSha256: bundle.provenance.artifactSha256,
      expectedCertSha256: bundle.certificate.sha256Fingerprint,
    }, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED
  );

  // 3. Partial CI (native-lock-spike failure due to HTTP 429) & non-canonical repository rejected
  const failedSpikeCi = structuredClone(bundle.ciVerdict);
  failedSpikeCi.jobs = failedSpikeCi.jobs.map((j) => (
    j.name === 'native-lock-spike' ? { ...j, conclusion: 'failure' } : j
  ));
  assert.throws(
    () => validateControlledCiVerdict(failedSpikeCi, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED && err.message.includes('native-lock-spike:failure')
  );
  assert.throws(
    () => validateControlledCiVerdict({ ...bundle.ciVerdict, repository: 'attacker/negresco-finance.' }, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED
  );

  // 4. Cross-candidate mismatch (certificate fingerprint mismatch)
  const mismatched = structuredClone(bundle);
  mismatched.provenance.signingCertificateSha256 = deterministicDigest('other-cert');
  const mismatchAuth = verifyAuthenticEvidenceBundle({ ...mismatched, nowMs: NOW_MS });
  assert.equal(mismatchAuth.authentic, false);
  assert.ok(mismatchAuth.blockers.some((b) => b.includes(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH)));

  // 5. Temporal hardening (<30 days remaining, future notBefore, excessive lifetime) & platform algorithm check
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...bundle.certificate, notAfterMs: NOW_MS + 10 * 24 * 60 * 60 * 1000 }, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...bundle.certificate, signatureAlgorithm: 'Ed25519' }, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.WEAK_SIGNING_ALGORITHM
  );
  assert.throws(
    () => validateReleaseCertificateMetadata({ ...bundle.certificate, sha256Fingerprint: KNOWN_ANDROID_DEBUG_SHA256 }, NOW_MS),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN
  );

  // 6. Deep nested secret fields & PEM private keys rejected recursively
  assert.throws(
    () => assertNoForbiddenSecretFieldsDeep({ meta: { nested: [{ keystore_password: 'secret' }] } }, 'test'),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.SECRET_FIELD_FORBIDDEN
  );
  assert.throws(
    () => assertNoForbiddenSecretFieldsDeep({ notes: ['ok', '-----BEGIN RSA PRIVATE KEY-----\nabc'] }, 'test'),
    (err) => err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.SECRET_FIELD_FORBIDDEN
  );
});

test('R03.2 qualifies configure-release-signing.cjs, verify_ota_release_signing.cjs, verify_release_apk_surface.py and CycloneDX SBOM with synthetic material', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'negresco-r03-qual-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const candidateGitSha = deterministicDigest('r03-2-qual-sha', 40);

  // 1. Qualify configure-release-signing.cjs on synthetic Expo Groovy build.gradle
  const androidAppDir = path.join(tmpDir, 'android/app');
  fs.mkdirSync(androidAppDir, { recursive: true });
  const syntheticGradle = [
    'android {',
    '  defaultConfig { applicationId "com.negresco.finance" }',
    '  buildTypes {',
    '    release {',
    '      signingConfig signingConfigs.debug',
    '    }',
    '  }',
    '}',
  ].join('\n');
  fs.writeFileSync(path.join(androidAppDir, 'build.gradle'), syntheticGradle, 'utf8');
  const syntheticKeystoreBytes = crypto.randomBytes(128);
  const signingQual = runConfigureReleaseSigningQualifier({
    repoRoot: REPO_ROOT,
    tempProjectRoot: tmpDir,
    candidateGitSha,
    nowMs: NOW_MS,
    env: {
      NEGRESCO_RELEASE_KEYSTORE_B64: syntheticKeystoreBytes.toString('base64'),
      NEGRESCO_RELEASE_STORE_PASSWORD: 'synthetic-store-pass-only',
      NEGRESCO_RELEASE_KEY_ALIAS: 'synthetic-alias',
      NEGRESCO_RELEASE_KEY_PASSWORD: 'synthetic-key-pass-only',
      NEGRESCO_SIGNING_STORE_FILE: path.join(androidAppDir, 'negresco-ci-release.jks'),
    },
  });
  assert.equal(signingQual.ok, true, `configure-release-signing qualification failed: ${signingQual.error}`);
  assert.equal(signingQual.keystoreMode, 0o600);
  assert.equal(signingQual.evidence.isSynthetic, true);

  // 2. Qualify verify_ota_release_signing.cjs (embedded-only positive, signed-ota positive with synthetic X.509 RSA-2048, live app.json negative)
  const embeddedAppJson = path.join(tmpDir, 'app-embedded.json');
  fs.writeFileSync(embeddedAppJson, JSON.stringify({ expo: { updates: { enabled: false } } }), 'utf8');
  const otaEmbedded = runOtaReleaseSigningVerifier({
    repoRoot: REPO_ROOT,
    appJsonPath: embeddedAppJson,
    candidateGitSha,
    now: new Date(NOW_MS),
    isSynthetic: true,
  });
  assert.equal(otaEmbedded.ok, true, otaEmbedded.error);
  assert.equal(otaEmbedded.result.mode, 'embedded-only');

  const syntheticCertPath = path.join(tmpDir, 'ota-synthetic-cert.pem');
  const syntheticKeyPath = path.join(tmpDir, 'ota-synthetic-key.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', syntheticKeyPath,
    '-out', syntheticCertPath,
    '-days', '90',
    '-subj', '/CN=Negresco Synthetic OTA Test/O=Negresco QA',
  ], { stdio: 'ignore' });
  fs.rmSync(syntheticKeyPath, { force: true }); // verifier never reads private key

  const signedOtaAppJson = path.join(tmpDir, 'app-signed-ota.json');
  fs.writeFileSync(signedOtaAppJson, JSON.stringify({
    expo: {
      updates: {
        enabled: true,
        url: 'https://u.expo.dev/a506611f-a159-4341-bed7-28dcbd47bf95',
        requestHeaders: { 'expo-channel-name': 'production' },
        codeSigningCertificate: './ota-synthetic-cert.pem',
        codeSigningMetadata: { alg: 'rsa-v1_5-sha256', keyid: 'synthetic-key-1' },
      },
    },
  }), 'utf8');
  const otaSigned = runOtaReleaseSigningVerifier({
    repoRoot: REPO_ROOT,
    appJsonPath: signedOtaAppJson,
    candidateGitSha,
    now: new Date(), // current wall-clock matches freshly generated openssl cert
    isSynthetic: true,
  });
  assert.equal(otaSigned.ok, true, otaSigned.error);
  assert.equal(otaSigned.result.mode, 'signed-ota');
  assert.equal(otaSigned.evidence.isSynthetic, true);

  // Live apps/mobile/app.json (preview channel without cert) MUST fail closed
  const otaLive = runOtaReleaseSigningVerifier({
    repoRoot: REPO_ROOT,
    appJsonPath: path.join(REPO_ROOT, 'apps/mobile/app.json'),
    candidateGitSha,
    now: new Date(NOW_MS),
    isSynthetic: false,
  });
  assert.equal(otaLive.ok, false);
  assert.match(otaLive.error, /BLOCK: unsigned Expo OTA stable release/);

  // 3. Qualify verify_release_apk_surface.py (clean synthetic APK passes, debug-contaminated APK fails closed)
  const cleanApk = path.join(tmpDir, 'synthetic-clean-release.apk');
  const dirtyApk = path.join(tmpDir, 'synthetic-dirty-release.apk');
  execFileSync('python3', [
    '-c',
    `import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('classes.dex', b'dex\\n035\\x00clean_release_bytecode')
    z.writestr('AndroidManifest.xml', b'com.negresco.finance')
with zipfile.ZipFile(sys.argv[2], 'w') as z:
    z.writestr('classes.dex', b'dex\\n035\\x00SyntheticBiometricManualQaActivity')
    z.writestr('AndroidManifest.xml', b'com.negresco.finance')`,
    cleanApk,
    dirtyApk,
  ], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });

  const surfaceClean = runReleaseApkSurfaceVerifier({
    repoRoot: REPO_ROOT,
    apkPath: cleanApk,
    candidateGitSha,
    isSynthetic: true,
    nowMs: NOW_MS,
  });
  assert.equal(surfaceClean.ok, true, surfaceClean.error);
  assert.equal(surfaceClean.evidence.isSynthetic, true);

  const surfaceDirty = runReleaseApkSurfaceVerifier({
    repoRoot: REPO_ROOT,
    apkPath: dirtyApk,
    candidateGitSha,
    isSynthetic: true,
    nowMs: NOW_MS,
  });
  assert.equal(surfaceDirty.ok, false);
  assert.match(surfaceDirty.error, /SyntheticBiometricManualQaActivity/);

  // 4. CycloneDX 1.6 SBOM inventory on live apps/mobile/package-lock.json
  const sbomResult = runCycloneDxSbomInventory({
    repoRoot: REPO_ROOT,
    lockfilePath: path.join(REPO_ROOT, 'apps/mobile/package-lock.json'),
    candidateGitSha,
    isSynthetic: false,
    nowMs: NOW_MS,
  });
  assert.equal(sbomResult.ok, true);
  assert.equal(sbomResult.specVersion, '1.6');
  assert.ok(sbomResult.componentCount > 500);
});
