/**
 * Negresco Finance — R03 Release Signing, Provenance, SBOM & Physical QA Gate V1 (Hardened R03.2)
 *
 * Pure portable ESM module (zero node:* imports) unifying the R03 (P0-4/5/6)
 * release-readiness invariants across Android, Linux, Windows and macOS:
 * 1. Definitively separates structural metadata validation from authentic evidence verification.
 * 2. Prevents caller-declared booleans, fictitious hashes, or synthetic fixtures from authorizing
 *    any real distribution.
 * 3. Integrates structured evidence records produced by canonical repository verifiers
 *    (configure-release-signing.cjs, build_provenance_m219.py, npm_lock_inventory_m221.cjs,
 *    npm_lock_cyclonedx_sbom.cjs, npm_audit_sbom_ledger.cjs, verify_combined_apk_provenance.cjs,
 *    verify_ota_release_signing.cjs, verify_release_apk_surface.py, apksigner).
 * 4. Strictly cross-binds certificate, platform, artifact, commit SHA, CI run, and physical QA
 *    to the exact same candidate.
 * 5. Individually validates every mandatory controlled CI job (name, conclusion, commit, origin).
 * 6. Requires structured verifiable evidence objects for every QA-01..40 item (never bare 'PASS').
 * 7. Separates technical readiness, explicit owner authorization, and effective publication
 *    permission — Production HOLD ALWAYS blocks distribution regardless of all other results.
 * 8. Hardens temporal bounds, platform-aware signing algorithms, and recursive rejection of
 *    forbidden secret fields/PEM private keys across nested objects and arrays.
 */
import { createAuditEvent } from '../../audit-core/src/events.mjs';

export const RELEASE_GATE_SCHEMA_VERSION = 2;

export const ReleaseGateStatus = Object.freeze({
  HOLD_BLOCKED: 'HOLD_BLOCKED',
  TECHNICALLY_READY_AWAITING_OWNER_APPROVAL: 'TECHNICALLY_READY_AWAITING_OWNER_APPROVAL',
  PUBLICATION_PERMITTED: 'PUBLICATION_PERMITTED',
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
  CERTIFICATE_TEMPORAL_INVALID: 'R03_CERTIFICATE_TEMPORAL_INVALID',
  WEAK_SIGNING_ALGORITHM: 'R03_WEAK_SIGNING_ALGORITHM',
  PRIVATE_KEY_CUSTODY_UNVERIFIED: 'R03_PRIVATE_KEY_CUSTODY_UNVERIFIED',
  AUTHENTIC_EVIDENCE_REQUIRED: 'R03_AUTHENTIC_EVIDENCE_REQUIRED',
  SYNTHETIC_EVIDENCE_FORBIDDEN: 'R03_SYNTHETIC_EVIDENCE_FORBIDDEN',
  FICTITIOUS_DIGEST_FORBIDDEN: 'R03_FICTITIOUS_DIGEST_FORBIDDEN',
  PROVENANCE_INCOMPLETE: 'R03_PROVENANCE_INCOMPLETE',
  RELEASE_SURFACE_CONTAMINATED: 'R03_RELEASE_SURFACE_CONTAMINATED',
  UNSIGNED_OTA_FORBIDDEN: 'R03_UNSIGNED_OTA_FORBIDDEN',
  CI_NOT_FULLY_QUALIFIED: 'R03_CI_NOT_FULLY_QUALIFIED',
  PHYSICAL_DEVICE_QA_REQUIRED: 'R03_PHYSICAL_DEVICE_QA_REQUIRED',
  QA_CHECKLIST_INCOMPLETE: 'R03_QA_CHECKLIST_INCOMPLETE',
  CANDIDATE_BINDING_MISMATCH: 'R03_CANDIDATE_BINDING_MISMATCH',
  EXTERNAL_BLOCKERS_OPEN: 'R03_EXTERNAL_BLOCKERS_OPEN',
  PRODUCTION_HOLD_ACTIVE: 'R03_PRODUCTION_HOLD_ACTIVE',
});

/** Known Android Debug SHA-256 fingerprint from historical #86 audit (never allowed in release). */
export const KNOWN_ANDROID_DEBUG_SHA256 = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';

export const CANONICAL_REPOSITORY = 'nego001/negresco-finance.';

export const REQUIRED_CONTROLLED_CI_JOBS = Object.freeze([
  'contracts',
  'expo-native-diagnostic-compile',
  'sqlcipher-android-lab',
  'native-lock-spike',
  'native-lock-android-lab',
]);

export const CANONICAL_R03_VERIFIER_TOOLS = Object.freeze({
  RELEASE_SIGNING_CONFIG: 'configure-release-signing.cjs',
  APKSIGNER: 'apksigner',
  BUILD_PROVENANCE_M219: 'build_provenance_m219.py',
  NPM_LOCK_INVENTORY_M221: 'npm_lock_inventory_m221.cjs',
  CYCLONEDX_SBOM: 'npm_lock_cyclonedx_sbom.cjs',
  DEPENDENCY_AUDIT_83: 'npm-audit-issue-83',
  COMBINED_PROVENANCE: 'verify_combined_apk_provenance.cjs',
  OTA_SIGNING: 'verify_ota_release_signing.cjs',
  RELEASE_APK_SURFACE: 'verify_release_apk_surface.py',
  HISTORICAL_DEPRECATION_86: 'github-releases-deprecation-86',
  KEY_CUSTODY_ATTESTATION: 'hsm-kms-offline-custody-attestation',
});

export const ALLOWED_SIGNING_ALGORITHMS_BY_PLATFORM = Object.freeze({
  [ReleasePlatform.ANDROID]: Object.freeze(new Set([
    'SHA256withRSA',
    'SHA256withECDSA',
    'SHA384withECDSA',
    'SHA512withECDSA',
  ])),
  [ReleasePlatform.LINUX]: Object.freeze(new Set([
    'Ed25519',
    'SHA256withECDSA',
    'SHA384withECDSA',
    'SHA512withECDSA',
    'SHA256withRSA',
  ])),
  [ReleasePlatform.WINDOWS]: Object.freeze(new Set([
    'SHA256withRSA',
    'SHA256withECDSA',
    'SHA384withECDSA',
  ])),
  [ReleasePlatform.MACOS]: Object.freeze(new Set([
    'SHA256withRSA',
    'SHA256withECDSA',
    'SHA384withECDSA',
  ])),
});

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

export const MIN_PLAUSIBLE_EPOCH_MS = Date.UTC(2025, 0, 1);
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes
export const MIN_CERT_REMAINING_VALIDITY_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const MAX_CERT_LIFETIME_MS_BY_PLATFORM = Object.freeze({
  [ReleasePlatform.ANDROID]: 30 * 366 * 24 * 60 * 60 * 1000, // Android Play/permanent signing up to 30y
  [ReleasePlatform.LINUX]: 10 * 366 * 24 * 60 * 60 * 1000,
  [ReleasePlatform.WINDOWS]: 5 * 366 * 24 * 60 * 60 * 1000,
  [ReleasePlatform.MACOS]: 5 * 366 * 24 * 60 * 60 * 1000,
});
export const MAX_EVIDENCE_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const VALID_PLATFORMS = new Set(Object.values(ReleasePlatform));
const HEX_40_RE = /^[0-9a-f]{40}$/;
const HEX_64_RE = /^[0-9a-f]{64}$/;
const REPEATED_PATTERN_RE = /^([0-9a-f]{1,8})\1+$/;
const SEQUENTIAL_PLACEHOLDER_PATTERNS = [
  '0123456789abcdef',
  'fedcba9876543210',
  'deadbeef',
  'cafebabe',
  '12345678',
  'abcdef01',
];

const FORBIDDEN_SECRET_KEY_RE = /^(?:private[_-]?key(?:pem)?|pem[_-]?private[_-]?key|keystore[_-]?password|key[_-]?password|store[_-]?password|jks[_-]?bytes|pfx[_-]?bytes|p12[_-]?bytes|signing[_-]?secret|passphrase|secret(?:[_-]?key)?|api[_-]?key|access[_-]?token|auth[_-]?token|bearer[_-]?token|token|mnemonic|seed[_-]?phrase|raw[_-]?device[_-]?serial|device[_-]?serial)$/i;
const FORBIDDEN_PEM_PRIVATE_KEY_RE = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;

export class ReleaseGateError extends Error {
  constructor(code, message, details = null) {
    super(`${code}: ${message}`);
    this.name = 'ReleaseGateError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Recursively rejects forbidden secret field names and embedded PEM private keys
 * across nested objects and arrays (cycle-safe, depth-bounded).
 */
export function assertNoForbiddenSecretFieldsDeep(value, context = 'payload', maxDepth = 16) {
  const seen = new WeakSet();
  function walk(node, path, depth) {
    if (node === null || node === undefined) return;
    if (depth > maxDepth) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.INVALID_ARGUMENT,
        `Maximum nesting depth (${maxDepth}) exceeded in ${path}`
      );
    }
    if (typeof node === 'string') {
      if (FORBIDDEN_PEM_PRIVATE_KEY_RE.test(node)) {
        throw new ReleaseGateError(
          ReleaseGateErrorCode.SECRET_FIELD_FORBIDDEN,
          `Embedded PEM private key material rejected at ${path}`
        );
      }
      return;
    }
    if (typeof node !== 'object') return;
    if (seen.has(node)) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.INVALID_ARGUMENT,
        `Circular reference rejected at ${path}`
      );
    }
    seen.add(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        walk(node[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }
    for (const key of Object.keys(node)) {
      if (FORBIDDEN_SECRET_KEY_RE.test(key)) {
        throw new ReleaseGateError(
          ReleaseGateErrorCode.SECRET_FIELD_FORBIDDEN,
          `Forbidden secret field "${key}" rejected at ${path}.${key}`
        );
      }
      walk(node[key], `${path}.${key}`, depth + 1);
    }
  }
  walk(value, context, 0);
}

function assertValidNowMs(nowMs) {
  if (!Number.isSafeInteger(nowMs) || nowMs < MIN_PLAUSIBLE_EPOCH_MS) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID,
      `Invalid reference timestamp nowMs: ${nowMs}`
    );
  }
}

function assertValidTimestamp(ts, label, nowMs, { maxAgeMs = MAX_EVIDENCE_AGE_MS } = {}) {
  if (!Number.isSafeInteger(ts) || ts < MIN_PLAUSIBLE_EPOCH_MS) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID,
      `Invalid or implausible timestamp for ${label}`
    );
  }
  if (ts > nowMs + MAX_CLOCK_SKEW_MS) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID,
      `Future timestamp rejected for ${label} (exceeds ${MAX_CLOCK_SKEW_MS}ms clock skew)`
    );
  }
  if (maxAgeMs !== null && nowMs - ts > maxAgeMs) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID,
      `Stale evidence timestamp rejected for ${label} (older than ${maxAgeMs}ms)`
    );
  }
}

/**
 * Validates that a hex digest is structurally valid AND not a fictitious placeholder
 * (repeated characters, short cyclic patterns, sequential placeholders, or low hex diversity).
 */
export function assertNonFictitiousHexDigest(value, length, label, { enforceAuthenticity = true } = {}) {
  const re = length === 40 ? HEX_40_RE : HEX_64_RE;
  if (typeof value !== 'string' || !re.test(value)) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.PROVENANCE_INCOMPLETE,
      `Valid lowercase ${length}-hex digest required for ${label}`
    );
  }
  if (!enforceAuthenticity) return value;
  if (REPEATED_PATTERN_RE.test(value)) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.FICTITIOUS_DIGEST_FORBIDDEN,
      `Fictitious repeated-pattern digest rejected for ${label}`
    );
  }
  for (const seq of SEQUENTIAL_PLACEHOLDER_PATTERNS) {
    if (value.includes(seq)) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.FICTITIOUS_DIGEST_FORBIDDEN,
        `Fictitious sequential placeholder digest rejected for ${label}`
      );
    }
  }
  const distinctHexChars = new Set(value.split('')).size;
  if (distinctHexChars < 8) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.FICTITIOUS_DIGEST_FORBIDDEN,
      `Low-entropy fictitious digest (${distinctHexChars} distinct hex chars) rejected for ${label}`
    );
  }
  return value;
}

/**
 * Validates a structured EvidenceRecordV1 object (replaces caller-declared booleans).
 */
export function validateEvidenceRecord(
  record,
  {
    label,
    expectedTool = null,
    expectedGitSha = null,
    expectedArtifactSha256 = null,
    nowMs = Date.now(),
    enforceAuthenticity = true,
    maxAgeMs = MAX_EVIDENCE_AGE_MS,
  }
) {
  assertValidNowMs(nowMs);
  if (typeof record === 'boolean') {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
      `Caller-declared boolean rejected for ${label}; structured verifiable evidence object required`
    );
  }
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
      `Structured verifiable evidence object required for ${label}`
    );
  }
  assertNoForbiddenSecretFieldsDeep(record, label);
  if (record.status !== 'PASS') {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
      `Evidence status for ${label} must be PASS (got ${record.status})`
    );
  }
  if (typeof record.verifierTool !== 'string' || record.verifierTool.trim().length < 3) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
      `verifierTool required in ${label}`
    );
  }
  if (expectedTool && record.verifierTool !== expectedTool) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
      `Unexpected verifierTool for ${label}: expected "${expectedTool}", got "${record.verifierTool}"`
    );
  }
  if (typeof record.evidenceRef !== 'string' || record.evidenceRef.trim().length < 3) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
      `evidenceRef required in ${label}`
    );
  }
  assertNonFictitiousHexDigest(record.evidenceSha256, 64, `${label}.evidenceSha256`, { enforceAuthenticity });
  assertValidTimestamp(record.recordedAtMs, `${label}.recordedAtMs`, nowMs, { maxAgeMs });

  if (enforceAuthenticity) {
    if (record.isSynthetic !== false || record.evidenceOrigin !== 'authentic_verifier') {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN,
        `Synthetic or unauthenticated evidence cannot satisfy ${label} for release`
      );
    }
  }
  if (expectedGitSha !== null && record.candidateGitSha !== expectedGitSha) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH,
      `${label}.candidateGitSha does not match candidate gitSha`
    );
  }
  if (expectedArtifactSha256 !== null && record.candidateArtifactSha256 !== expectedArtifactSha256) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH,
      `${label}.candidateArtifactSha256 does not match candidate artifactSha256`
    );
  }

  return Object.freeze({
    valid: true,
    verifierTool: record.verifierTool,
    evidenceSha256: record.evidenceSha256,
    recordedAtMs: record.recordedAtMs,
    isSynthetic: record.isSynthetic === true,
  });
}

function toSafeAuditId(value, fallback = 'r03') {
  const cleaned = String(value || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Validates permanent release signing certificate metadata (fail-closed).
 * Enforces deep secret rejection, platform-aware algorithms, temporal bounds,
 * and structured HSM/KMS/offline custody evidence (no bare booleans).
 */
export function validateReleaseCertificateMetadata(
  cert,
  nowMs = Date.now(),
  { enforceAuthenticity = true } = {}
) {
  assertValidNowMs(nowMs);
  if (!cert || typeof cert !== 'object' || Array.isArray(cert)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, 'Certificate metadata object required');
  }
  assertNoForbiddenSecretFieldsDeep(cert, 'ReleaseCertificateMetadata');
  if (!VALID_PLATFORMS.has(cert.platform)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, `Unsupported release platform: ${cert.platform}`);
  }
  if (cert.isDebugCertificate === true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN, 'Debug certificate is strictly forbidden for release');
  }
  if (enforceAuthenticity && cert.isSynthetic === true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN, 'Synthetic certificate fixture forbidden for release');
  }
  const subject = typeof cert.subjectDn === 'string' ? cert.subjectDn.trim() : '';
  if (!subject || /android\s+debug|cn=debug|test-key|snakeoil|synthetic|localhost/i.test(subject)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN, 'Debug, synthetic, or test subject DN rejected');
  }
  const fp = typeof cert.sha256Fingerprint === 'string' ? cert.sha256Fingerprint.toLowerCase() : '';
  if (!HEX_64_RE.test(fp) || fp === KNOWN_ANDROID_DEBUG_SHA256) {
    throw new ReleaseGateError(ReleaseGateErrorCode.DEBUG_CERTIFICATE_FORBIDDEN, 'Invalid or known Android Debug SHA-256 fingerprint');
  }
  assertNonFictitiousHexDigest(fp, 64, 'certificate.sha256Fingerprint', { enforceAuthenticity });

  const allowedForPlatform = ALLOWED_SIGNING_ALGORITHMS_BY_PLATFORM[cert.platform];
  if (!allowedForPlatform || !allowedForPlatform.has(cert.signatureAlgorithm)) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.WEAK_SIGNING_ALGORITHM,
      `Signing algorithm "${cert.signatureAlgorithm}" is weak or not permitted for platform "${cert.platform}"`
    );
  }
  if (!Number.isSafeInteger(cert.notBeforeMs) || !Number.isSafeInteger(cert.notAfterMs) || cert.notAfterMs <= cert.notBeforeMs) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID, 'Invalid certificate validity window');
  }
  if (cert.notBeforeMs > nowMs + MAX_CLOCK_SKEW_MS) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID, 'Certificate notBeforeMs is in the future');
  }
  if (nowMs >= cert.notAfterMs) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID, 'Certificate is expired');
  }
  if (cert.notAfterMs - nowMs < MIN_CERT_REMAINING_VALIDITY_MS) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID,
      'Certificate has less than 30 days of remaining validity'
    );
  }
  const maxLifetime = MAX_CERT_LIFETIME_MS_BY_PLATFORM[cert.platform];
  if (cert.notAfterMs - cert.notBeforeMs > maxLifetime) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CERTIFICATE_TEMPORAL_INVALID,
      `Certificate lifetime exceeds platform maximum for ${cert.platform}`
    );
  }
  validateEvidenceRecord(cert.custodyEvidence, {
    label: 'certificate.custodyEvidence',
    expectedTool: CANONICAL_R03_VERIFIER_TOOLS.KEY_CUSTODY_ATTESTATION,
    nowMs,
    enforceAuthenticity,
    maxAgeMs: null, // custody ceremony can be older than 30d while cert is valid
  });

  return Object.freeze({
    valid: true,
    platform: cert.platform,
    sha256Fingerprint: fp,
    signatureAlgorithm: cert.signatureAlgorithm,
  });
}

/**
 * Validates candidate artifact provenance (M219), CycloneDX SBOM (M221), Release surface isolation,
 * OTA code signing, #83 dependency audit (distinguishing SBOM inventory from real vulnerability scan),
 * and #86 historical deprecation using structured verifiable evidence objects.
 */
export function validateArtifactProvenanceBundle(
  bundle,
  nowMs = Date.now(),
  { enforceAuthenticity = true } = {}
) {
  assertValidNowMs(nowMs);
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PROVENANCE_INCOMPLETE, 'Provenance bundle required');
  }
  assertNoForbiddenSecretFieldsDeep(bundle, 'ArtifactProvenanceBundle');
  if (!VALID_PLATFORMS.has(bundle.platform)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, 'Invalid platform in provenance bundle');
  }
  if (enforceAuthenticity && bundle.isSynthetic === true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN, 'Synthetic provenance fixture forbidden for release');
  }

  const gitSha = assertNonFictitiousHexDigest(bundle.gitSha, 40, 'provenance.gitSha', { enforceAuthenticity });
  const sourceManifestSha256 = assertNonFictitiousHexDigest(
    bundle.sourceManifestSha256,
    64,
    'provenance.sourceManifestSha256',
    { enforceAuthenticity }
  );
  const sbomCycloneDxSha256 = assertNonFictitiousHexDigest(
    bundle.sbomCycloneDxSha256,
    64,
    'provenance.sbomCycloneDxSha256',
    { enforceAuthenticity }
  );
  const artifactSha256 = assertNonFictitiousHexDigest(
    bundle.artifactSha256,
    64,
    'provenance.artifactSha256',
    { enforceAuthenticity }
  );
  const signingCertificateSha256 = assertNonFictitiousHexDigest(
    bundle.signingCertificateSha256,
    64,
    'provenance.signingCertificateSha256',
    { enforceAuthenticity }
  );

  // Build provenance M219 evidence
  validateEvidenceRecord(bundle.buildProvenanceEvidence, {
    label: 'provenance.buildProvenanceEvidence',
    expectedTool: CANONICAL_R03_VERIFIER_TOOLS.BUILD_PROVENANCE_M219,
    expectedGitSha: gitSha,
    nowMs,
    enforceAuthenticity,
  });

  // CycloneDX 1.6 SBOM inventory evidence (distinct from vulnerability audit!)
  validateEvidenceRecord(bundle.sbomEvidence, {
    label: 'provenance.sbomEvidence',
    expectedTool: CANONICAL_R03_VERIFIER_TOOLS.CYCLONEDX_SBOM,
    expectedGitSha: gitSha,
    nowMs,
    enforceAuthenticity,
  });

  // Real dependency vulnerability audit (#83) — MUST include explicit zero critical/high unresolved counts
  validateEvidenceRecord(bundle.dependencyAuditIssue83Evidence, {
    label: 'provenance.dependencyAuditIssue83Evidence',
    expectedTool: CANONICAL_R03_VERIFIER_TOOLS.DEPENDENCY_AUDIT_83,
    expectedGitSha: gitSha,
    nowMs,
    enforceAuthenticity,
  });
  const vulns = bundle.dependencyAuditIssue83Evidence?.vulnerabilitySummary;
  if (
    !vulns ||
    typeof vulns !== 'object' ||
    !Number.isSafeInteger(vulns.critical) ||
    !Number.isSafeInteger(vulns.high) ||
    vulns.critical !== 0 ||
    vulns.high !== 0
  ) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.PROVENANCE_INCOMPLETE,
      'Issue #83 dependency vulnerability audit requires verified 0 critical and 0 high unresolved advisories'
    );
  }

  // Historical prereleases deprecation (#86)
  validateEvidenceRecord(bundle.historicalDeprecationIssue86Evidence, {
    label: 'provenance.historicalDeprecationIssue86Evidence',
    expectedTool: CANONICAL_R03_VERIFIER_TOOLS.HISTORICAL_DEPRECATION_86,
    nowMs,
    enforceAuthenticity,
    maxAgeMs: null,
  });

  // Release surface isolation (verify_release_apk_surface.py)
  try {
    validateEvidenceRecord(bundle.releaseSurfaceEvidence, {
      label: 'provenance.releaseSurfaceEvidence',
      expectedTool: CANONICAL_R03_VERIFIER_TOOLS.RELEASE_APK_SURFACE,
      expectedGitSha: gitSha,
      expectedArtifactSha256: artifactSha256,
      nowMs,
      enforceAuthenticity,
    });
  } catch (err) {
    if (err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.RELEASE_SURFACE_CONTAMINATED,
        `Release surface isolation evidence invalid: ${err.message}`
      );
    }
    throw err;
  }

  // Android-specific apksigner verification
  if (bundle.platform === ReleasePlatform.ANDROID) {
    validateEvidenceRecord(bundle.apksignerEvidence, {
      label: 'provenance.apksignerEvidence',
      expectedTool: CANONICAL_R03_VERIFIER_TOOLS.APKSIGNER,
      expectedGitSha: gitSha,
      expectedArtifactSha256: artifactSha256,
      nowMs,
      enforceAuthenticity,
    });
  }

  // Expo OTA code signing policy (verify_ota_release_signing.cjs)
  if (bundle.otaMode !== 'embedded-only' && bundle.otaMode !== 'signed-ota') {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.UNSIGNED_OTA_FORBIDDEN,
      'OTA mode must explicitly be "embedded-only" or "signed-ota"'
    );
  }
  try {
    validateEvidenceRecord(bundle.otaEvidence, {
      label: 'provenance.otaEvidence',
      expectedTool: CANONICAL_R03_VERIFIER_TOOLS.OTA_SIGNING,
      expectedGitSha: gitSha,
      nowMs,
      enforceAuthenticity,
    });
  } catch (err) {
    if (err instanceof ReleaseGateError && err.code === ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.UNSIGNED_OTA_FORBIDDEN,
        `OTA code-signing verification evidence invalid: ${err.message}`
      );
    }
    throw err;
  }

  return Object.freeze({
    valid: true,
    platform: bundle.platform,
    gitSha,
    artifactSha256,
    sourceManifestSha256,
    sbomCycloneDxSha256,
    signingCertificateSha256,
  });
}

/**
 * Validates controlled CI verdict by individually checking every mandatory job
 * (name, conclusion === 'success', commitSha, timestamp) plus execution origin
 * (repository, workflow, ref, runEmulators === false).
 */
export function validateControlledCiVerdict(
  ci,
  nowMs = Date.now(),
  { enforceAuthenticity = true } = {}
) {
  assertValidNowMs(nowMs);
  if (!ci || typeof ci !== 'object' || Array.isArray(ci)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Controlled CI verdict object required');
  }
  assertNoForbiddenSecretFieldsDeep(ci, 'ControlledCiVerdict');
  if (enforceAuthenticity && ci.isSynthetic === true) {
    throw new ReleaseGateError(ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN, 'Synthetic CI fixture forbidden for release');
  }
  if (typeof ci.runId !== 'string' || !/^\d{6,20}$/.test(ci.runId)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Valid numeric GitHub Actions runId required');
  }
  const commitSha = assertNonFictitiousHexDigest(ci.commitSha, 40, 'ci.commitSha', { enforceAuthenticity });
  if (ci.repository !== CANONICAL_REPOSITORY) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED,
      `CI execution origin repository must be "${CANONICAL_REPOSITORY}" (got "${ci.repository}")`
    );
  }
  if (typeof ci.workflow !== 'string' || !ci.workflow.startsWith('.github/workflows/') || !ci.workflow.endsWith('.yml')) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Valid workflow path (.github/workflows/*.yml) required');
  }
  if (typeof ci.ref !== 'string' || ci.ref.trim().length < 3) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Valid git ref required in CI verdict');
  }
  if (ci.runEmulators !== false) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Controlled CI must keep runEmulators=false');
  }
  if (!Array.isArray(ci.jobs) || ci.jobs.length < REQUIRED_CONTROLLED_CI_JOBS.length) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED,
      'Individual CI jobs array with all mandatory qualified jobs required'
    );
  }

  const jobsByName = new Map();
  for (const job of ci.jobs) {
    if (!job || typeof job !== 'object' || typeof job.name !== 'string') {
      throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, 'Malformed CI job entry');
    }
    if (jobsByName.has(job.name)) {
      throw new ReleaseGateError(ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED, `Duplicate CI job entry: ${job.name}`);
    }
    jobsByName.set(job.name, job);
  }

  const missingOrFailed = [];
  for (const requiredName of REQUIRED_CONTROLLED_CI_JOBS) {
    const job = jobsByName.get(requiredName);
    if (!job) {
      missingOrFailed.push(`${requiredName}:missing`);
      continue;
    }
    if (job.conclusion !== 'success') {
      missingOrFailed.push(`${requiredName}:${job.conclusion || 'unknown'}`);
      continue;
    }
    if (job.commitSha !== commitSha) {
      missingOrFailed.push(`${requiredName}:commit_mismatch`);
      continue;
    }
    assertValidTimestamp(job.completedAtMs, `ci.jobs[${requiredName}].completedAtMs`, nowMs);
  }

  if (missingOrFailed.length > 0) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.CI_NOT_FULLY_QUALIFIED,
      `Mandatory CI jobs not 100% green: ${missingOrFailed.join(', ')}`,
      { missingOrFailed }
    );
  }

  return Object.freeze({
    valid: true,
    runId: ci.runId,
    commitSha,
    repository: ci.repository,
    workflow: ci.workflow,
    ref: ci.ref,
    qualifiedJobs: `${REQUIRED_CONTROLLED_CI_JOBS.length}/${REQUIRED_CONTROLLED_CI_JOBS.length}`,
  });
}

/**
 * Validates the physical device QA-01..40 checklist (docs/ANDROID_QA_V3.1.md).
 * Rejects emulator/simulated runs, bare 'PASS' strings, missing evidence digests,
 * raw device serials, or candidate mismatches.
 */
export function validatePhysicalQaChecklist(
  qa,
  { expectedPlatform = null, expectedGitSha = null, expectedArtifactSha256 = null, expectedCertSha256 = null } = {},
  nowMs = Date.now(),
  { enforceAuthenticity = true } = {}
) {
  assertValidNowMs(nowMs);
  if (!qa || typeof qa !== 'object' || Array.isArray(qa)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED, 'Physical QA report required');
  }
  assertNoForbiddenSecretFieldsDeep(qa, 'PhysicalQaChecklist');
  if (qa.executedOnPhysicalHardware !== true || qa.isEmulatorOrSimulation === true) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED,
      'Physical hardware QA required; emulator or synthetic simulation cannot pass R03'
    );
  }
  if (enforceAuthenticity && qa.isSynthetic === true) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN,
      'Synthetic physical QA fixture forbidden for release'
    );
  }
  if (!VALID_PLATFORMS.has(qa.platform)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.INVALID_ARGUMENT, 'Valid platform required in Physical QA report');
  }
  if (typeof qa.deviceModel !== 'string' || qa.deviceModel.trim().length < 3) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED, 'Physical deviceModel required');
  }
  if (typeof qa.osVersion !== 'string' || qa.osVersion.trim().length < 2) {
    throw new ReleaseGateError(ReleaseGateErrorCode.PHYSICAL_DEVICE_QA_REQUIRED, 'Physical osVersion required');
  }
  const deviceSerialHash = assertNonFictitiousHexDigest(
    qa.deviceSerialHash,
    64,
    'physicalQa.deviceSerialHash',
    { enforceAuthenticity }
  );
  const candidateGitSha = assertNonFictitiousHexDigest(
    qa.candidateGitSha,
    40,
    'physicalQa.candidateGitSha',
    { enforceAuthenticity }
  );
  const candidateArtifactSha256 = assertNonFictitiousHexDigest(
    qa.candidateArtifactSha256,
    64,
    'physicalQa.candidateArtifactSha256',
    { enforceAuthenticity }
  );
  const signingCertificateSha256 = assertNonFictitiousHexDigest(
    qa.signingCertificateSha256,
    64,
    'physicalQa.signingCertificateSha256',
    { enforceAuthenticity }
  );

  if (expectedPlatform && qa.platform !== expectedPlatform) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Physical QA platform mismatch');
  }
  if (expectedGitSha && candidateGitSha !== expectedGitSha) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Physical QA candidateGitSha mismatch');
  }
  if (expectedArtifactSha256 && candidateArtifactSha256 !== expectedArtifactSha256) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Physical QA candidateArtifactSha256 mismatch');
  }
  if (expectedCertSha256 && signingCertificateSha256 !== expectedCertSha256) {
    throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Physical QA signingCertificateSha256 mismatch');
  }

  const results = qa.results;
  if (!results || typeof results !== 'object' || Array.isArray(results)) {
    throw new ReleaseGateError(ReleaseGateErrorCode.QA_CHECKLIST_INCOMPLETE, 'QA-01..40 structured results map required');
  }

  const missingOrInvalid = [];
  for (const id of REQUIRED_QA_IDS) {
    const item = results[id];
    if (typeof item === 'string') {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.AUTHENTIC_EVIDENCE_REQUIRED,
        `Bare string "${item}" rejected for ${id}; structured verifiable evidence object required`
      );
    }
    if (!item || typeof item !== 'object' || Array.isArray(item) || item.status !== 'PASS') {
      missingOrInvalid.push(id);
      continue;
    }
    if (typeof item.evidenceRef !== 'string' || item.evidenceRef.trim().length < 3) {
      missingOrInvalid.push(`${id}:missing_evidenceRef`);
      continue;
    }
    assertNonFictitiousHexDigest(item.evidenceSha256, 64, `physicalQa.results.${id}.evidenceSha256`, { enforceAuthenticity });
    assertValidTimestamp(item.recordedAtMs, `physicalQa.results.${id}.recordedAtMs`, nowMs);
    if (item.deviceSerialHash !== deviceSerialHash) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH,
        `${id}.deviceSerialHash does not match physical QA deviceSerialHash`
      );
    }
    if (enforceAuthenticity && item.isSynthetic !== false) {
      throw new ReleaseGateError(
        ReleaseGateErrorCode.SYNTHETIC_EVIDENCE_FORBIDDEN,
        `Synthetic QA item rejected for ${id}`
      );
    }
  }
  if (missingOrInvalid.length > 0) {
    throw new ReleaseGateError(
      ReleaseGateErrorCode.QA_CHECKLIST_INCOMPLETE,
      `QA checklist incomplete (${missingOrInvalid.length} items invalid/not PASS: ${missingOrInvalid.slice(0, 5).join(', ')})`,
      { missingOrInvalid }
    );
  }

  return Object.freeze({
    valid: true,
    platform: qa.platform,
    deviceModel: qa.deviceModel,
    osVersion: qa.osVersion,
    passedCount: REQUIRED_QA_IDS.length,
  });
}

/**
 * 1. Pure structural metadata validation (checks schema, algorithms, temporal windows,
 * deep secret rejection, and cross-candidate shape — does NOT assert non-synthetic origin).
 */
export function validateReleaseMetadataStructure({
  certificate,
  provenance,
  ciVerdict,
  physicalQa,
  nowMs = Date.now(),
} = {}) {
  const errors = [];
  const sections = {
    certificate: false,
    provenance: false,
    ciVerdict: false,
    physicalQa: false,
    candidateBinding: false,
  };

  let certSummary = null;
  let provSummary = null;
  let ciSummary = null;

  try {
    certSummary = validateReleaseCertificateMetadata(certificate, nowMs, { enforceAuthenticity: false });
    sections.certificate = true;
  } catch (err) {
    errors.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    provSummary = validateArtifactProvenanceBundle(provenance, nowMs, { enforceAuthenticity: false });
    sections.provenance = true;
  } catch (err) {
    errors.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    ciSummary = validateControlledCiVerdict(ciVerdict, nowMs, { enforceAuthenticity: false });
    sections.ciVerdict = true;
  } catch (err) {
    errors.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    validatePhysicalQaChecklist(
      physicalQa,
      {
        expectedPlatform: provSummary?.platform || certSummary?.platform || null,
        expectedGitSha: provSummary?.gitSha || ciSummary?.commitSha || null,
        expectedArtifactSha256: provSummary?.artifactSha256 || null,
        expectedCertSha256: certSummary?.sha256Fingerprint || provSummary?.signingCertificateSha256 || null,
      },
      nowMs,
      { enforceAuthenticity: false }
    );
    sections.physicalQa = true;
  } catch (err) {
    errors.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  // Cross-candidate binding across certificate, provenance, CI, and physical QA
  try {
    if (certSummary && provSummary) {
      if (certSummary.platform !== provSummary.platform) {
        throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Certificate platform does not match provenance platform');
      }
      if (certSummary.sha256Fingerprint !== provSummary.signingCertificateSha256) {
        throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Certificate SHA-256 does not match provenance signingCertificateSha256');
      }
    }
    if (provSummary && ciSummary && provSummary.gitSha !== ciSummary.commitSha) {
      throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Provenance gitSha does not match CI commitSha');
    }
    sections.candidateBinding = sections.certificate && sections.provenance && sections.ciVerdict && sections.physicalQa;
  } catch (err) {
    errors.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  return Object.freeze({
    valid: errors.length === 0,
    sections: Object.freeze(sections),
    errors: Object.freeze(errors),
  });
}

/**
 * 2. Authentic evidence verification (strictly rejects synthetic fixtures, fictitious digests,
 * bare booleans, bare 'PASS' strings, and unauthenticated origins).
 */
export function verifyAuthenticEvidenceBundle({
  certificate,
  provenance,
  ciVerdict,
  physicalQa,
  externalBlockers = {},
  nowMs = Date.now(),
} = {}) {
  const blockers = [];
  const checks = {
    certificate: false,
    provenance: false,
    ciVerdict: false,
    physicalQa: false,
    candidateBinding: false,
    externalBlockers: false,
  };

  let certSummary = null;
  let provSummary = null;
  let ciSummary = null;

  try {
    certSummary = validateReleaseCertificateMetadata(certificate, nowMs, { enforceAuthenticity: true });
    checks.certificate = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    provSummary = validateArtifactProvenanceBundle(provenance, nowMs, { enforceAuthenticity: true });
    checks.provenance = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    ciSummary = validateControlledCiVerdict(ciVerdict, nowMs, { enforceAuthenticity: true });
    checks.ciVerdict = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    validatePhysicalQaChecklist(
      physicalQa,
      {
        expectedPlatform: provSummary?.platform || certSummary?.platform || null,
        expectedGitSha: provSummary?.gitSha || ciSummary?.commitSha || null,
        expectedArtifactSha256: provSummary?.artifactSha256 || null,
        expectedCertSha256: certSummary?.sha256Fingerprint || provSummary?.signingCertificateSha256 || null,
      },
      nowMs,
      { enforceAuthenticity: true }
    );
    checks.physicalQa = true;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  try {
    if (certSummary && provSummary) {
      if (certSummary.platform !== provSummary.platform) {
        throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Certificate platform does not match provenance platform');
      }
      if (certSummary.sha256Fingerprint !== provSummary.signingCertificateSha256) {
        throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Certificate SHA-256 does not match provenance signingCertificateSha256');
      }
    }
    if (provSummary && ciSummary && provSummary.gitSha !== ciSummary.commitSha) {
      throw new ReleaseGateError(ReleaseGateErrorCode.CANDIDATE_BINDING_MISMATCH, 'Provenance gitSha does not match CI commitSha');
    }
    checks.candidateBinding = checks.certificate && checks.provenance && checks.ciVerdict && checks.physicalQa;
  } catch (err) {
    blockers.push(err instanceof ReleaseGateError ? err.message : String(err.message || err));
  }

  const requiredExternalEvidence = [
    ['androidPhysicalQaEvidence', 'OPEN_BLOCKER: Homologacao fisica Android'],
    ['issues120And126Evidence', 'OPEN_BLOCKER: Issues #120 e #126'],
    ['windowsNativeCustodyEvidence', 'OPEN_BLOCKER: Execucao nativa Windows (DPAPI/CredMan)'],
    ['macosNativeCustodyEvidence', 'OPEN_BLOCKER: Execucao nativa macOS (Keychain)'],
    ['r02ExternalAuthorityEvidence', 'OPEN_BLOCKER: Autoridade externa independente da R02'],
  ];

  const openExternal = [];
  for (const [field, label] of requiredExternalEvidence) {
    try {
      validateEvidenceRecord(externalBlockers?.[field], {
        label: `externalBlockers.${field}`,
        expectedGitSha: provSummary?.gitSha || null,
        nowMs,
        enforceAuthenticity: true,
      });
    } catch (err) {
      openExternal.push(label);
      blockers.push(`${label} (${err instanceof ReleaseGateError ? err.code : 'INVALID'})`);
    }
  }
  checks.externalBlockers = openExternal.length === 0;

  return Object.freeze({
    authentic: blockers.length === 0,
    checks: Object.freeze(checks),
    blockers: Object.freeze(blockers),
  });
}

/**
 * 3. Full R03 release evaluation strictly separating:
 * - structuralValidation (schema/format/coherence)
 * - technicalReadiness (authentic non-synthetic evidence + candidate binding + external technical blockers)
 * - ownerAuthorization (explicit owner approval bound to exact gitSha & artifactSha256)
 * - publicationPermission (Production HOLD ALWAYS blocks publication regardless of all other verdicts!)
 */
export function evaluateReleaseReadiness({
  certificate,
  provenance,
  ciVerdict,
  physicalQa,
  externalBlockers = {},
  ownerAuthorization = {},
  policy = { productionHold: true },
  nowMs = Date.now(),
  auditSink = null,
} = {}) {
  const productionHold = policy?.productionHold !== false; // fail-closed default: HOLD = true

  const structuralValidation = validateReleaseMetadataStructure({
    certificate,
    provenance,
    ciVerdict,
    physicalQa,
    nowMs,
  });

  const authenticVerification = verifyAuthenticEvidenceBundle({
    certificate,
    provenance,
    ciVerdict,
    physicalQa,
    externalBlockers,
    nowMs,
  });

  const technicalReadiness = Object.freeze({
    ready: structuralValidation.valid && authenticVerification.authentic,
    checks: authenticVerification.checks,
    blockers: authenticVerification.blockers,
  });

  // Explicit owner authorization bound to the exact candidate
  let ownerGranted = false;
  let ownerReason = 'OPEN_BLOCKER: Autorizacao explicita do proprietario para publicacao';
  try {
    assertNoForbiddenSecretFieldsDeep(ownerAuthorization, 'ownerAuthorization');
    if (
      ownerAuthorization &&
      typeof ownerAuthorization === 'object' &&
      ownerAuthorization.explicitReleaseApproval === true &&
      typeof ownerAuthorization.approvedBy === 'string' &&
      ownerAuthorization.approvedBy.trim().length >= 3 &&
      typeof ownerAuthorization.approvalTicketRef === 'string' &&
      ownerAuthorization.approvalTicketRef.trim().length >= 3 &&
      ownerAuthorization.isSynthetic !== true &&
      provenance?.gitSha &&
      ownerAuthorization.approvedCommitSha === provenance.gitSha &&
      provenance?.artifactSha256 &&
      ownerAuthorization.approvedArtifactSha256 === provenance.artifactSha256
    ) {
      assertValidTimestamp(ownerAuthorization.approvedAtMs, 'ownerAuthorization.approvedAtMs', nowMs);
      ownerGranted = true;
      ownerReason = 'OWNER_APPROVAL_BOUND_TO_CANDIDATE';
    }
  } catch (err) {
    ownerGranted = false;
    ownerReason = err instanceof ReleaseGateError ? err.message : String(err.message || err);
  }

  const ownerAuthorizationVerdict = Object.freeze({
    granted: ownerGranted,
    reason: ownerReason,
  });

  // Production HOLD overrides EVERYTHING
  const allBlockers = [...technicalReadiness.blockers];
  if (!ownerAuthorizationVerdict.granted) {
    allBlockers.push(ownerAuthorizationVerdict.reason);
  }
  if (productionHold) {
    allBlockers.push(`${ReleaseGateErrorCode.PRODUCTION_HOLD_ACTIVE}: Producao em HOLD bloqueia qualquer distribuicao independentemente dos demais resultados`);
  }

  const publicationAllowed = !productionHold && technicalReadiness.ready && ownerAuthorizationVerdict.granted;
  const publicationPermission = Object.freeze({
    allowed: publicationAllowed,
    productionHold,
    reason: productionHold
      ? ReleaseGateErrorCode.PRODUCTION_HOLD_ACTIVE
      : !technicalReadiness.ready
        ? 'TECHNICAL_READINESS_INCOMPLETE'
        : !ownerAuthorizationVerdict.granted
          ? 'OWNER_AUTHORIZATION_REQUIRED'
          : 'PUBLICATION_PERMITTED',
  });

  const status = publicationAllowed
    ? ReleaseGateStatus.PUBLICATION_PERMITTED
    : !productionHold && technicalReadiness.ready && !ownerAuthorizationVerdict.granted
      ? ReleaseGateStatus.TECHNICALLY_READY_AWAITING_OWNER_APPROVAL
      : ReleaseGateStatus.HOLD_BLOCKED;

  if (typeof auditSink === 'function') {
    auditSink(createAuditEvent(
      {
        type: publicationAllowed ? 'POLICY_ALLOWED' : 'POLICY_DENIED',
        correlationId: toSafeAuditId(provenance?.gitSha?.slice(0, 12) || 'r03_gate', 'r03_gate'),
        actorId: 'r03_release_gate',
        reasonCode: publicationPermission.reason,
      },
      nowMs
    ));
  }

  return Object.freeze({
    schemaVersion: RELEASE_GATE_SCHEMA_VERSION,
    status,
    releaseAllowed: publicationAllowed,
    structuralValidation,
    technicalReadiness,
    ownerAuthorization: ownerAuthorizationVerdict,
    publicationPermission,
    checks: technicalReadiness.checks,
    blockerCount: allBlockers.length,
    blockers: Object.freeze(allBlockers),
  });
}
