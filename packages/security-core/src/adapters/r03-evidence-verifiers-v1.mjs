/**
 * Negresco Finance — R03 Node Evidence Verifier Bridge V1
 *
 * Bridges the pure portable ESM release gate (release-signing-and-qa-gate-v1.mjs)
 * with the repository's existing R03 verification tools in tooling/android/:
 * - configure-release-signing.cjs
 * - verify_ota_release_signing.cjs
 * - verify_release_apk_surface.py
 * - npm_lock_cyclonedx_sbom.cjs
 * - npm_lock_inventory_m221.cjs
 *
 * Strictly read-only/temporary-dir scoped: NEVER reads real signing keys,
 * NEVER publishes APKs/OTA/releases, and honestly tags synthetic qualification runs
 * with isSynthetic=true so they can NEVER authorize real distribution.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { CANONICAL_R03_VERIFIER_TOOLS } from '../release-signing-and-qa-gate-v1.mjs';

const require = createRequire(import.meta.url);

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function buildEvidenceRecord({
  tool,
  passed,
  evidenceRef,
  evidencePayload,
  candidateGitSha,
  candidateArtifactSha256 = null,
  isSynthetic = true,
  extra = {},
  nowMs = Date.now(),
}) {
  const canonical = JSON.stringify({
    tool,
    passed,
    evidenceRef,
    evidencePayload,
    candidateGitSha,
    candidateArtifactSha256,
  });
  return Object.freeze({
    status: passed ? 'PASS' : 'FAIL',
    verifierTool: tool,
    evidenceRef,
    evidenceSha256: sha256Hex(canonical),
    recordedAtMs: nowMs,
    isSynthetic,
    evidenceOrigin: isSynthetic ? 'synthetic_qualification' : 'authentic_verifier',
    candidateGitSha,
    ...(candidateArtifactSha256 ? { candidateArtifactSha256 } : {}),
    ...extra,
  });
}

/**
 * Runs tooling/android/verify_ota_release_signing.cjs against an app.json file.
 */
export function runOtaReleaseSigningVerifier({
  repoRoot,
  appJsonPath,
  candidateGitSha,
  now = new Date(),
  isSynthetic = true,
}) {
  const verifierPath = path.join(repoRoot, 'tooling/android/verify_ota_release_signing.cjs');
  const { verify } = require(verifierPath);
  try {
    const result = verify(appJsonPath, now);
    return {
      ok: true,
      result,
      evidence: buildEvidenceRecord({
        tool: CANONICAL_R03_VERIFIER_TOOLS.OTA_SIGNING,
        passed: true,
        evidenceRef: path.basename(appJsonPath),
        evidencePayload: result,
        candidateGitSha,
        isSynthetic,
        nowMs: now.getTime(),
      }),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      evidence: buildEvidenceRecord({
        tool: CANONICAL_R03_VERIFIER_TOOLS.OTA_SIGNING,
        passed: false,
        evidenceRef: path.basename(appJsonPath),
        evidencePayload: { error: err instanceof Error ? err.message : String(err) },
        candidateGitSha,
        isSynthetic,
        nowMs: now.getTime(),
      }),
    };
  }
}

/**
 * Runs tooling/android/verify_release_apk_surface.py against a candidate APK file.
 */
export function runReleaseApkSurfaceVerifier({
  repoRoot,
  apkPath,
  candidateGitSha,
  isSynthetic = true,
  nowMs = Date.now(),
}) {
  const scriptPath = path.join(repoRoot, 'tooling/android/verify_release_apk_surface.py');
  const apkSha256 = fs.existsSync(apkPath) ? sha256Hex(fs.readFileSync(apkPath)) : null;
  try {
    const stdout = execFileSync('python3', [scriptPath, apkPath], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return {
      ok: true,
      stdout,
      apkSha256,
      evidence: buildEvidenceRecord({
        tool: CANONICAL_R03_VERIFIER_TOOLS.RELEASE_APK_SURFACE,
        passed: true,
        evidenceRef: path.basename(apkPath),
        evidencePayload: { stdout, apkSha256 },
        candidateGitSha,
        candidateArtifactSha256: apkSha256,
        isSynthetic,
        nowMs,
      }),
    };
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : String(err.message || err);
    return {
      ok: false,
      error: stderr,
      apkSha256,
      evidence: buildEvidenceRecord({
        tool: CANONICAL_R03_VERIFIER_TOOLS.RELEASE_APK_SURFACE,
        passed: false,
        evidenceRef: path.basename(apkPath),
        evidencePayload: { error: stderr, apkSha256 },
        candidateGitSha,
        candidateArtifactSha256: apkSha256,
        isSynthetic,
        nowMs,
      }),
    };
  }
}

/**
 * Runs tooling/android/configure-release-signing.cjs in an isolated temporary directory
 * using synthetic material only (verifying env-var-only Gradle patching & 0o600 keystore perms).
 */
export function runConfigureReleaseSigningQualifier({
  repoRoot,
  tempProjectRoot,
  env,
  candidateGitSha,
  nowMs = Date.now(),
}) {
  const scriptPath = path.join(repoRoot, 'tooling/android/configure-release-signing.cjs');
  const { configureFromEnvironment } = require(scriptPath);
  try {
    const message = configureFromEnvironment(env, tempProjectRoot);
    const gradlePath = path.join(tempProjectRoot, 'android/app/build.gradle');
    const patchedGradle = fs.readFileSync(gradlePath, 'utf8');
    const keystorePath = path.resolve(env.NEGRESCO_SIGNING_STORE_FILE);
    const keystoreMode = fs.statSync(keystorePath).mode & 0o777;
    const leaksSecret =
      patchedGradle.includes(env.NEGRESCO_RELEASE_STORE_PASSWORD) ||
      patchedGradle.includes(env.NEGRESCO_RELEASE_KEY_PASSWORD) ||
      patchedGradle.includes(env.NEGRESCO_RELEASE_KEY_ALIAS);
    if (leaksSecret || keystoreMode !== 0o600) {
      throw new Error(`Qualification invariant failed (leaksSecret=${leaksSecret}, mode=${keystoreMode.toString(8)})`);
    }
    return {
      ok: true,
      message,
      keystoreMode,
      evidence: buildEvidenceRecord({
        tool: CANONICAL_R03_VERIFIER_TOOLS.RELEASE_SIGNING_CONFIG,
        passed: true,
        evidenceRef: 'android/app/build.gradle',
        evidencePayload: { message, keystoreMode, gradleSha256: sha256Hex(patchedGradle) },
        candidateGitSha,
        isSynthetic: true, // Always synthetic qualification
        nowMs,
      }),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      evidence: buildEvidenceRecord({
        tool: CANONICAL_R03_VERIFIER_TOOLS.RELEASE_SIGNING_CONFIG,
        passed: false,
        evidenceRef: 'android/app/build.gradle',
        evidencePayload: { error: err instanceof Error ? err.message : String(err) },
        candidateGitSha,
        isSynthetic: true,
        nowMs,
      }),
    };
  }
}

/**
 * Runs tooling/android/npm_lock_cyclonedx_sbom.cjs to produce a deterministic CycloneDX 1.6 SBOM
 * inventory record (explicitly distinguished from vulnerability scanning!).
 */
export function runCycloneDxSbomInventory({
  repoRoot,
  lockfilePath,
  candidateGitSha,
  isSynthetic = false,
  nowMs = Date.now(),
}) {
  const sbomModPath = path.join(repoRoot, 'tooling/android/npm_lock_cyclonedx_sbom.cjs');
  const { sbom } = require(sbomModPath);
  const lockBytes = fs.readFileSync(lockfilePath);
  const bom = sbom(lockBytes);
  const bomBytes = Buffer.from(JSON.stringify(bom, null, 2) + '\n', 'utf8');
  const bomSha256 = sha256Hex(bomBytes);
  return {
    ok: true,
    specVersion: bom.specVersion,
    componentCount: Array.isArray(bom.components) ? bom.components.length : 0,
    bomSha256,
    lockSha256: sha256Hex(lockBytes),
    evidence: buildEvidenceRecord({
      tool: CANONICAL_R03_VERIFIER_TOOLS.CYCLONEDX_SBOM,
      passed: true,
      evidenceRef: path.relative(repoRoot, lockfilePath) || path.basename(lockfilePath),
      evidencePayload: {
        specVersion: bom.specVersion,
        componentCount: Array.isArray(bom.components) ? bom.components.length : 0,
        bomSha256,
        note: 'SBOM inventory only; does not replace vulnerability scanning (#83)',
      },
      candidateGitSha,
      isSynthetic,
      nowMs,
    }),
  };
}
