import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  AuthorityTrustRegistry,
  ExternalAuthorityBoundaryStatus,
  RecoveryAuthorityError,
  RecoveryAuthorityErrorCode,
  RecoveryAuthorityMode,
  assertExternalAuthorityBoundaryReady,
  evaluateExternalAuthorityBoundary,
  generateRecoveryAuthorityKeyPair,
} from '../packages/security-core/src/recovery-authority-contract-v1.mjs';

test('R02.5 external boundary qualification: fail-closed when unpinned, local-only, or endpoint not provisioned', async () => {
  const emptyTrust = new AuthorityTrustRegistry();
  const resEmpty = evaluateExternalAuthorityBoundary({ trustRegistry: emptyTrust });
  assert.equal(resEmpty.qualifiedForCrossDevice, false);
  assert.equal(resEmpty.status, ExternalAuthorityBoundaryStatus.UNQUALIFIED_NO_ANCHOR);
  assert.throws(
    () => assertExternalAuthorityBoundaryReady({ trustRegistry: emptyTrust }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // Only LOCAL_SCOPED_AUTHORITY pinned -> blocked for cross-device
  const localKey = await generateRecoveryAuthorityKeyPair({
    keyId: 'local-only-r02-5',
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
  });
  const localTrust = new AuthorityTrustRegistry();
  await localTrust.registerAnchor(localKey.anchor);
  const resLocal = evaluateExternalAuthorityBoundary({
    trustRegistry: localTrust,
    deployedEndpointVerified: true,
  });
  assert.equal(resLocal.qualifiedForCrossDevice, false);
  assert.equal(resLocal.status, ExternalAuthorityBoundaryStatus.LOCAL_SCOPED_ONLY_BLOCKED_CROSS_DEVICE);
  assert.equal(resLocal.reason, 'ONLY_LOCAL_SCOPED_ANCHORS_PRESENT');

  // EXTERNAL anchor pinned, but deployedEndpointVerified=false -> STILL blocked (never confuse local key with deployed external service)
  const extKey = await generateRecoveryAuthorityKeyPair({
    keyId: 'ext-pinned-r02-5',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const extTrust = new AuthorityTrustRegistry();
  await extTrust.registerAnchor(extKey.anchor);
  const resUnprovisioned = evaluateExternalAuthorityBoundary({
    trustRegistry: extTrust,
    requiredKeyId: extKey.anchor.keyId,
    deployedEndpointVerified: false,
  });
  assert.equal(resUnprovisioned.qualifiedForCrossDevice, false);
  assert.equal(resUnprovisioned.reason, 'EXTERNAL_SERVICE_ENDPOINT_NOT_PROVISIONED');
  assert.throws(
    () => assertExternalAuthorityBoundaryReady({
      trustRegistry: extTrust,
      requiredKeyId: extKey.anchor.keyId,
      deployedEndpointVerified: false,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // EXTERNAL anchor pinned AND deployedEndpointVerified=true -> qualified
  const resQualified = assertExternalAuthorityBoundaryReady({
    trustRegistry: extTrust,
    requiredKeyId: extKey.anchor.keyId,
    deployedEndpointVerified: true,
  });
  assert.equal(resQualified.qualifiedForCrossDevice, true);
  assert.equal(resQualified.status, ExternalAuthorityBoundaryStatus.EXTERNAL_ANCHOR_QUALIFIED);
});

test('R02.5 Android src/main Kotlin mirror: pure contract preserves M164/M170/M209 release isolation and mirrors R02 rules', () => {
  const ktPath = 'apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeRecoveryContractV1.kt';
  const kt = readFileSync(ktPath, 'utf8');

  assert.match(kt, /internal object NativeRecoveryContractV1/);
  assert.match(kt, /EXTERNAL_INDEPENDENT_AUTHORITY/);
  assert.match(kt, /LOCAL_SCOPED_AUTHORITY/);
  assert.match(kt, /enum class RecoveryJournalPhase/);
  assert.match(kt, /PREPARED\("PREPARED"\)/);
  assert.match(kt, /COMMITTED\("COMMITTED"\)/);
  assert.match(kt, /fun validateMonotonicTransition\(/);
  assert.match(kt, /fun checkPendingJournalGate\(/);
  assert.match(kt, /fun evaluateCrossDeviceBoundary\(/);
  assert.match(kt, /EXTERNAL_SERVICE_ENDPOINT_NOT_PROVISIONED/);

  // Strictly forbid SQLCipher, Biometric, Keystore, DataStore or openDatabase in src/main release mirror
  const executableKt = kt.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
  assert.doesNotMatch(
    executableKt,
    /net\.zetetic|SQLiteDatabase|BiometricPrompt|CryptoObject|AndroidKeyStore|DataStore|openDatabase/
  );

  // Confirm all 3 R02 core JS modules remain pure ESM (zero node:* imports)
  for (const rel of [
    'packages/security-core/src/recovery-authority-contract-v1.mjs',
    'packages/security-core/src/portable-recovery-envelope-v1.mjs',
    'packages/app-core/src/vault-domain-service-v1.mjs',
  ]) {
    assert.doesNotMatch(readFileSync(rel, 'utf8'), /from\s+['"]node:/, `${rel} must remain pure ESM`);
  }
});
