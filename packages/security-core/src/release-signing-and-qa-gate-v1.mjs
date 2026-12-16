/**
 * Negresco Finance — R03 Release Signing, Provenance, SBOM & Physical QA Gate V1
 *
 * Pure portable ESM module (zero node:* imports) unifying the R03 (P0-4/5/6)
 * release-readiness invariants across Android, Linux, Windows and macOS:
 * - Permanent signing certificate validation (strictly rejecting CN=Android Debug,
 *   known debug fingerprints, expired certs, weak algorithms, or private keys in payloads).
 * - Deterministic build provenance (M219), CycloneDX 1.6 SBOM (M221/npm_lock_cyclonedx_sbom),
 *   Release APK surface isolation (verify_release_apk_surface.py), OTA code-signing
 *   (verify_ota_release_signing.cjs), dependency gate (#83) and historical deprecation (#86).
 * - Strict controlled CI verdict (rejects partial runs such as 4/5 with HTTP 429).
 * - Complete physical device QA-01..40 checklist (docs/ANDROID_QA_V3.1.md), rejecting
 *   emulator-only or simulated runs.
 * - Mandatory pre-release external blockers (physical Android QA, #120/#126, native
 *   Windows & macOS custody, R02 external independent authority boundary, owner approval).
 *
 * Strictly fail-closed: NEVER reads private keys, NEVER signs/publishes artifacts,
 * and NEVER returns releaseAllowed=true while any blocker remains open.
 */
import { createAuditEvent } from '../../audit-core/src/events.mjs';

export const RELEASE_GATE_SCHEMA_VERSION = 1;

export const ReleaseGateStatus = Object.freeze({
  HOLD_BLOCKED: 'HOLD_BLOCKED',
  QUALIFIED_FOR_OWNER_RELEASE_APPROVAL: 'QUALIFIED_FOR_OWNER_RELEASE_APPROVAL',
});

export const ReleasePlatform = Object.freeze({
  ANDROID: 'android',
  LINUX: 'linux',
  WINDOWS: 'windows',
  MACOS: 'macos',
});

export const ReleaseGateErrorCode = Object.freeze({
  INVALID_ARGUMENT: 'R03_INVALID_ARGUMENT',
  SECRET_FIELD_FORBIDDEN: 'R03_SECRET_FIELD_FORBIDDEN',
  DEBUG_CERTIFICATE_FORBIDDEN: 'R03_DEBUG_CERTIFICATE_FORBIDDEN',
  CERTIFICATE_EXPIRED: 'R03_CERTIFICATE_EXPIRED',
  WEAK_SIGNING_ALGORITHM: 'R03_WEAK_SIGNING_ALGORITHM',
  PRIVATE_KEY_CUSTODY_UNVERIFIED: 'R03_PRIVATE_KEY_CUSTODY_UNVERIFIED',
  PROVENANCE_INCOMPLETE: 'R03_PROVENANCE_INCOMPLETE',
  RELEASE_SURFACE_CONTAMINATED: 'R03_RELEASE_SURFACE_CONTAMINATED',
  UNSIGNED_OTA_FORBIDDEN: 'R03_UNSIGNED_OTA_FORBIDDEN',
  CI_NOT_FULLY_QUALIFIED: 'R03_CI_NOT_FULLY_QUALIFIED',
  PHYSICAL_DEVICE_QA_REQUIRED: 'R03_PHYSICAL_DEVICE_QA_REQUIRED',
  QA_CHECKLIST_INCOMPLETE: 'R03_QA_CHECKLIST_INCOMPLETE',
  EXTERNAL_BLOCKERS_OPEN: 'R03_EXTERNAL_BLOCKERS_OPEN',
});

/** Known Android Debug SHA-256 fingerprint from historical #86 audit (never allowed in release). */
export const KNOWN_ANDROID_DEBUG_SHA256 = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';

export const ALLOWED_SIGNING_ALGORITHMS = Object.freeze(new Set([
  'SHA256withRSA',
  'SHA256withECDSA',
  'SHA384withECDSA',
  'SHA512withECDSA',
  'Ed25519',
]));

export const REQUIRED_QA_IDS = Object.freeze(
  Array.from({ length: 40 }, (_, i) => `QA-${String(i + 1).padStart(2, '0')}`)
);

const VALID_PLATFORMS = new Set(Object.values(ReleasePlatform));
const HEX_40_RE = /^[0-9a-f]{40}$/;
const HEX_64_RE = /^[0-9a-f]{64}$/;

const FORBIDDEN_SECRET_FIELDS = new Set([
  'privateKey',
  'privateKeyPem',
  'keystorePassword',
  'keyPassword',
  'jksBytes',
  'pfxBytes',
  'p12Bytes',
  'signingSecret',
  'passphrase',
  'token',
  'apiKey',
]);

export class ReleaseGateError extends Error {
  constructor(code, message, details = null) {
    super(`${code}: ${message}`);
    this.name = 'ReleaseGateError';
    this.code = code;
    this.details = details;
  }
}

function assertNoForbiddenSecretFields(obj, context) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SECRET_FIELDS.has(key)) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.SECRET_FIELD_FORBIDDEN,
        `Forbidden secret field "${key}" rejected in ${context}`
      );
    }
  }
}

function toSafeAuditId(value, fallback = 'r03') {
  const cleaned = String(value || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Validates permanent release signing certificate metadata (fail-closed).
 * Never accepts debug certificates, weak algorithms, expired certs, or private key material.
 */
export function validateReleaseCertificateMetadata(cert, nowMs = Date.now()) {
  if (!cert || typeof cert !== 'object' || Array.isArray(cert)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, 'Certificate metadata object required');
  }
  assertNoForbiddenSecretFields(cert, 'ReleaseCertificateMetadata');
  if (!VALID_PLATFORMS.has(cert.platform)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, `Unsupported release platform: ${cert.platform}`);
  }
  if (cert.isDebugCertificate === true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN, 'Debug certificate is strictly forbidden for release');
  }
  const subject = typeof cert.subjectDn === 'string' ? cert.subjectDn.trim() : '';
  if (!subject || /android\s+debug|cn=debug|test-key|snakeoil/i.test(subject)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN, 'Debug or test subject DN rejected');
  }
  const fp = typeof cert.sha256Fingerprint === 'string' ? cert.sha256Fingerprint.toLowerCase() : '';
  if (!HEX_64_RE.test(fp) || fp === KNOWN_ANDROID_DEBUG_SHA256) {
    throw new ReleaseGateError(ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN, 'Invalid or known Android Debug SHA-256 fingerprint');
  }
  if (!ALLOWED_SIGNING_ALGORITHMS.has(cert.signatureAlgorithm)) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.WEAK_SIGNING_ALGORITHM,
      `Weak or unsupported signing algorithm: ${cert.signatureAlgorithm}`
    );
  }
  if (!Number.isSafeInteger(cert.notBeforeMs) || !Number.isSafeInteger(cert.notAfterMs) || cert.notAfterMs <= cert.notBeforeMs) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CERTIFICATE_EXPIRED, 'Invalid certificate validity window');
  }
  if (nowMs < cert.notBeforeMs || nowMs >= cert.notAfterMs) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CERTIFICATE_EXPIRED, 'Certificate is expired or not yet valid');
  }
  if (cert.hardwareOrKmsCustodyVerified !== true) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.PRIVATE_KEY_CUSTODY_UNVERIFIED,
      'Permanent signing key custody (HSM/KMS/offline vault) not verified'
    );
  }
  return Object.freeze({
    valid: true,
    platform: cert.platform,
    sha256Fingerprint: fp,
    signatureAlgorithm: cert.signatureAlgorithm,
  });
}

/**
 * Validates candidate artifact provenance (M219), CycloneDX SBOM, Release surface isolation,
 * OTA code signing, #83 dependency gate and #86 historical deprecation gate.
 */
export function validateArtifactProvenanceBundle(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, 'Provenance bundle required');
  }
  assertNoForbiddenSecretFields(bundle, 'ArtifactProvenanceBundle');
  if (!VALID_PLATFORMS.has(bundle.platform)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, 'Invalid platform in provenance bundle');
  }
  if (typeof bundle.gitSha !== 'string' || !HEX_40_RE.test(bundle.gitSha)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, 'Exact 40-hex gitSha required');
  }
  for (const field of ['sourceManifestSha256', 'sbomCycloneDxSha256', 'artifactSha256']) {
    if (typeof bundle[field] !== 'string' || !HEX_64_RE.test(bundle[field])) {
      throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, `Valid 64-hex ${field} required`);
    }
  }
  if (bundle.platform === ReleasePlatform.ANDROID && bundle.apksignerVerified !== true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, 'Official apksigner verification required for Android APK');
  }
  if (bundle.releaseSurfaceClean !== true) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.RELEASE_SURFACE_CONTAMINATED,
      'Release surface check (verify_release_apk_surface.py / AAR isolation) not clean'
    );
  }
  if (bundle.otaDisabled !== true && bundle.otaCodeSigningVerified !== true) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.UNSIGNED_OTA_FORBIDDEN,
      'Expo OTA must either be disabled or verified with X.509 code signing (verify_ota_release_signing.cjs)'
    );
  }
  if (bundle.dependencyAuditIssue83Clean !== true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, 'Dependency audit gate (#83) not satisfied');
  }
  if (bundle.historicalReleasesIssue86Deprecated !== true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, 'Historical prereleases deprecation gate (#86) not satisfied');
  }
  return Object.freeze({
    valid: true,
    gitSha: bundle.gitSha,
    artifactSha256: bundle.artifactSha256,
    sbomCycloneDxSha256: bundle.sbomCycloneDxSha256,
  });
}

/**
 * Validates that controlled CI passed 100% of qualified jobs (rejects 4/5 or HTTP 429 failures).
 */
export function validateControlledCiVerdict(ci) {
  if (!ci || typeof ci !== 'object' || Array.isArray(ci)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Controlled CI verdict object required');
  }
  if (typeof ci.runId !== 'string' || !/^\d{6,20}$/.test(ci.runId)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Valid numeric GitHub Actions runId required');
  }
  if (typeof ci.commitSha !== 'string' || !HEX_40_RE.test(ci.commitSha)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Exact 40-hex CI commitSha required');
  }
  if (
    !Number.isSafeInteger(ci.totalQualifiedJobs) ||
    ci.totalQualifiedJobs < 5 ||
    ci.passedQualifiedJobs !== ci.totalQualifiedJobs ||
    ci.failedQualifiedJobs !== 0
  ) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED,
      `Controlled CI must pass 100% of qualified jobs (got ${ci.passedQualifiedJobs}/${ci.totalQualifiedJobs}, failed=${ci.failedQualifiedJobs})`
    );
  }
  return Object.freeze({
    valid: true,
    runId: ci.runId,
    commitSha: ci.commitSha,
    qualifiedJobs: `${ci.passedQualifiedJobs}/${ci.totalQualifiedJobs}`,
  });
}

/**
 * Validates the physical device QA-01..40 checklist (docs/ANDROID_QA_V3.1.md).
 * Rejects emulator/simulated runs, mismatched candidate SHA-256, or any incomplete QA item.
 */
export function validatePhysicalQaChecklist(qa, expectedArtifactSha256) {
  if (!qa || typeof qa !== 'object' || Array.isArray(qa)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED, 'Physical QA report required');
  }
  assertNoForbiddenSecretFields(qa, 'PhysicalQaChecklist');
  if (qa.executedOnPhysicalHardware !== true || qa.isEmulatorOrSimulation === true) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED,
      'Physical hardware QA required; emulator or synthetic simulation cannot pass R03'
    );
  }
  if (typeof qa.deviceModel !== 'string' || qa.deviceModel.trim().length < 3) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED, 'Physical deviceModel required');
  }
  if (typeof qa.osVersion !== 'string' || qa.osVersion.trim().length < 2) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED, 'Physical osVersion required');
  }
  if (typeof qa.candidateArtifactSha256 !== 'string' || qa.candidateArtifactSha256 !== expectedArtifactSha256) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.QA_CHECKLIST_INCOMPLETE,
      'Physical QA candidateArtifactSha256 does not match exact release artifact'
    );
  }
  const results = qa.results;
  if (!results || typeof results !== 'object') {
    throw new ReleaseGateError(ReleaseGateErrorCode.QA_CHECKLIST_INCOMPLETE, 'QA-01..40 results map required');
  }
  const missingOrFailed = [];
  for (const id of REQUIRED_QA_IDS) {
    if (results[id] !== 'PASS') {
      missingOrFailed.push(id);
    }
  }
  if (missingOrFailed.length > 0) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.QA_CHECKLIST_INCOMPLETE,
      `QA checklist incomplete (${missingOrFailed.length} items not PASS: ${missingOrFailed.slice(0, 5).join(', ')})`,
      { missingOrFailed }
    );
  }
  return Object.freeze({
    valid: true,
    deviceModel: qa.deviceModel,
    osVersion: qa.osVersion,
    passedCount: REQUIRED_QA_IDS.length,
  });
}

/**
 * Evaluates complete R03 release readiness (fail-closed).
 * Collects every open blocker without swallowing failures; NEVER returns releaseAllowed=true
 * while any certificate, provenance, CI, QA-01..40, or mandatory external blocker is open.
 */
export function evaluateReleaseReadiness({
  certificate,
  provenance,
  ciVerdict,
  physicalQa,
  externalBlockers = {},
  nowMs = Date.now(),
  auditSink = null,
} = {}) {
  const blockers = [];
  const checks = {
    certificate: false,
    provenance: false,
    ciVerdict: false,
    physicalQa: false,
    externalBlockers: false,
  };

  try {
    validateReleaseCertificateMetadata(certificate, nowMs);
    checks.certificate = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  let artifactSha256 = null;
  try {
    const p = validateArtifactProvenanceBundle(provenance);
    artifactSha256 = p.artifactSha256;
    checks.provenance = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    const c = validateControlledCiVerdict(ciVerdict);
    if (provenance?.gitSha && c.commitSha !== provenance.gitSha) {
      throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'CI commitSha does not match provenance gitSha');
    }
    checks.ciVerdict = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    validatePhysicalQaChecklist(physicalQa, artifactSha256 || provenance?.artifactSha256);
    checks.physicalQa = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  const requiredExternal = [
    ['androidPhysicalQaPassed', 'OPEN_BLOCKER: Homologacao fisica Android'],
    ['issues120And126Closed', 'OPEN_BLOCKER: Issues #120 e #126'],
    ['windowsNativeCustodyVerified', 'OPEN_BLOCKER: Execucao nativa Windows (DPAPI/CredMan)'],
    ['macosNativeCustodyVerified', 'OPEN_BLOCKER: Execucao nativa macOS (Keychain)'],
    ['r02ExternalAuthorityProvisioned', 'OPEN_BLOCKER: Autoridade externa independente da R02'],
    ['ownerExplicitReleaseApproval', 'OPEN_BLOCKER: Autorizacao explicita do proprietario para publicacao'],
  ];
  const openExternal = [];
  for (const [flag, label] of requiredExternal) {
    if (externalBlockers?.[flag] !== true) {
      openExternal.push(label);
      blockers.push(label);
    }
  }
  checks.externalBlockers = openExternal.length === 0;

  const releaseAllowed = blockers.length === 0;
  const status = releaseAllowed
    ? ReleaseGateStatus.QUALIFIED_FOR_OWNER_RELEASE_APPROVAL
    : ReleaseGateStatus.HOLD_BLOCKED;

  if (typeof auditSink === 'function') {
    auditSink(createAuditEvent(
      {
        type: releaseAllowed ? 'POLICY_ALLOWED' : 'POLICY_DENIED',
        correlationId: toSafeAuditId(provenance?.gitSha?.slice(0, 12) || 'r03_gate', 'r03_gate'),
        actorId: 'r03_release_gate',
        reasonCode: releaseAllowed ? 'RELEASE_QUALIFIED' : 'HOLD_BLOCKED',
      },
      nowMs
    ));
  }

  return Object.freeze({
    schemaVersion: RELEASE_GATE_SCHEMA_VERSION,
    status,
    releaseAllowed,
    checks: Object.freeze(checks),
    blockerCount: blockers.length,
    blockers: Object.freeze(blockers),
  });
}
