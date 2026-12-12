import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  AuthorityTrustRegistry,
  IndependentRecoveryAuthorityV1,
  RecoveryAuthorityMode,
  RecoveryCheckpointOperation,
  generateRecoveryAuthorityKeyPair,
  sha256Hex,
} from '../packages/security-core/src/recovery-authority-contract-v1.mjs';
import {
  PortableEnvelopeError,
  PortableEnvelopeErrorCode,
  PortablePlatform,
  generateHighEntropyRecoveryKit,
  openPortableRecoveryEnvelope,
  parseAndValidateRecoveryKit,
  sealPortableRecoveryEnvelope,
  verifyPortableRecoveryEnvelopeManifest,
} from '../packages/security-core/src/portable-recovery-envelope-v1.mjs';

const ACCT_A = 'acct-r02-3-portable-01';
const ACCT_B = 'acct-r02-3-portable-02';
const NOW = 1765544400000;

function flipLastHexByte(hex) {
  const lastByte = parseInt(hex.slice(-2), 16) ^ 0x01;
  return hex.slice(0, -2) + lastByte.toString(16).padStart(2, '0');
}

test('R02.3 portability: portable-recovery-envelope-v1.mjs is pure ESM with zero node:* imports', () => {
  const src = readFileSync('packages/security-core/src/portable-recovery-envelope-v1.mjs', 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'R02.3 envelope must be pure Web Crypto ESM without node:* imports');
});

test('R02.3 positive: cross-platform seal/open (Android -> Linux) with high-entropy kit, R02.2 Ed25519 receipt & zero secret leakage', async () => {
  const extKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'ext-env-auth-2026-01',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(extKeys.anchor);

  const authority = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    keyId: extKeys.anchor.keyId,
    privateKey: extKeys.privateKey,
    publicKeyHex: extKeys.anchor.publicKeyHex,
    trustRegistry: trust,
  });

  const payloadObj = {
    accountId: ACCT_A,
    entries: [
      { id: 'r023-e1', amountCents: 890000, currency: 'BRL', description: 'Salario Confidencial CrossDevice' },
    ],
  };
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
  const stateHash = await sha256Hex(payloadBytes);

  // Obtain real R02.2 chained Ed25519 receipt
  const ch = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    expectedCheckpointSeq: 0,
    nowMs: NOW,
  });
  const receipt = await authority.commitCheckpoint({
    challenge: ch,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    nextGeneration: 1,
    expectedCheckpointSeq: 0,
    nextCheckpointSeq: 1,
    stateHash,
    nowMs: NOW + 50,
  });

  // Generate high-entropy 256-bit recovery kit
  const kit = await generateHighEntropyRecoveryKit();
  assert.match(kit.recoveryCode, /^NGFRK1-kit-[0-9a-f]{32}-([0-9a-f]{8}-){8}[0-9a-f]{8}$/);

  const auditEvents = [];
  const envelope = await sealPortableRecoveryEnvelope({
    accountId: ACCT_A,
    originPlatform: PortablePlatform.ANDROID,
    vaultGeneration: 1,
    checkpointSeq: 1,
    stateHash,
    payloadBytes,
    recoveryKit: kit.recoveryCode,
    authorityPrivateKey: extKeys.privateKey,
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    authorityKeyId: extKeys.anchor.keyId,
    receipt,
    nowMs: NOW + 100,
    auditSink: ev => auditEvents.push(ev),
  });

  // Wire serialization roundtrip (simulating transfer Android -> Linux without local keystore)
  const wireJson = JSON.stringify(envelope);
  assert.ok(!wireJson.includes('Salario Confidencial'), 'plaintext payload must NEVER appear in envelope');
  assert.ok(!wireJson.includes('890000'), 'plaintext amount must NEVER appear in envelope');
  assert.ok(!wireJson.includes(kit.recoveryCode), 'recovery code must NEVER appear in envelope');
  const receivedEnvelope = JSON.parse(wireJson);

  const opened = await openPortableRecoveryEnvelope({
    envelope: receivedEnvelope,
    recoveryKit: kit.recoveryCode,
    trustRegistry: trust,
    expectedAccountId: ACCT_A,
    targetPlatform: PortablePlatform.LINUX,
    minGeneration: 1,
    minCheckpointSeq: 1,
    requireExternalAuthority: true,
    nowMs: NOW + 200,
    auditSink: ev => auditEvents.push(ev),
  });

  assert.equal(opened.verified, true);
  assert.equal(opened.originPlatform, PortablePlatform.ANDROID);
  assert.equal(opened.targetPlatform, PortablePlatform.LINUX);
  assert.equal(opened.vaultGeneration, 1);
  assert.equal(opened.checkpointSeq, 1);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(opened.payloadBytes)), payloadObj);

  // Audit events are metadata-only (zero secrets or financial payload)
  assert.equal(auditEvents.length, 2);
  const auditStr = JSON.stringify(auditEvents);
  assert.ok(!auditStr.includes('Salario'));
  assert.ok(!auditStr.includes('890000'));
  assert.ok(!auditStr.includes(kit.recoveryCode));

  kit.secretBytes.fill(0);
  opened.payloadBytes.fill(0);
});

test('R02.3 adversarial tampering: rejects bit-flips in ciphertext/authTag/IV/AAD, manifest tamper, bad signature & unsupported schema', async () => {
  const extKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'ext-env-tamper-01',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(extKeys.anchor);
  const kit = await generateHighEntropyRecoveryKit();
  const payloadBytes = new TextEncoder().encode('{"secret":"ledger-data"}');
  const stateHash = await sha256Hex(payloadBytes);

  const env = await sealPortableRecoveryEnvelope({
    accountId: ACCT_A,
    originPlatform: PortablePlatform.WINDOWS,
    vaultGeneration: 2,
    checkpointSeq: 5,
    stateHash,
    payloadBytes,
    recoveryKit: kit,
    authorityPrivateKey: extKeys.privateKey,
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    authorityKeyId: extKeys.anchor.keyId,
    nowMs: NOW,
  });

  // 1. 1-bit flip in ciphertextHex rejected
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: { ...env, ciphertextHex: flipLastHexByte(env.ciphertextHex) },
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED
  );

  // 2. 1-bit flip in authTagHex rejected
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: { ...env, authTagHex: flipLastHexByte(env.authTagHex) },
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED
  );

  // 3. 1-bit flip in ivHex rejected
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: { ...env, ivHex: flipLastHexByte(env.ivHex) },
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED
  );

  // 4. Tampered AAD rejected
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: { ...env, aadJson: env.aadJson.replace('windows', 'macos') },
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED
  );

  // 5. Tampered manifest field fails Ed25519 signature verification
  await assert.rejects(
    () => verifyPortableRecoveryEnvelopeManifest({
      envelope: { ...env, manifest: { ...env.manifest, checkpointSeq: 6 } },
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.INVALID_SIGNATURE
  );

  // 6. Tampered Ed25519 signature rejected
  await assert.rejects(
    () => verifyPortableRecoveryEnvelopeManifest({
      envelope: { ...env, manifestSignatureHex: flipLastHexByte(env.manifestSignatureHex) },
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.INVALID_SIGNATURE
  );

  // 7. Unsupported schemaVersion rejected
  await assert.rejects(
    () => verifyPortableRecoveryEnvelopeManifest({
      envelope: { ...env, schemaVersion: 99 },
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.UNSUPPORTED_SCHEMA_VERSION
  );

  // 8. Forbidden secret field in envelope rejected
  await assert.rejects(
    () => verifyPortableRecoveryEnvelopeManifest({
      envelope: { ...env, recoveryCode: 'should-never-be-here' },
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.SECRET_FIELD_FORBIDDEN
  );

  kit.secretBytes.fill(0);
});

test('R02.3 anti-rollback, isolation, authority mode & weak recovery kit rejections (no secret leakage in errors)', async () => {
  const localKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'local-env-auth-01',
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
  });
  const unpinnedKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'unpinned-env-auth-99',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(localKeys.anchor);

  const kit = await generateHighEntropyRecoveryKit();
  const wrongKit = await generateHighEntropyRecoveryKit();
  const payloadBytes = new TextEncoder().encode('{"balance":12345}');
  const stateHash = await sha256Hex(payloadBytes);

  const localEnv = await sealPortableRecoveryEnvelope({
    accountId: ACCT_A,
    originPlatform: PortablePlatform.MACOS,
    vaultGeneration: 2,
    checkpointSeq: 4,
    stateHash,
    payloadBytes,
    recoveryKit: kit,
    authorityPrivateKey: localKeys.privateKey,
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
    authorityKeyId: localKeys.anchor.keyId,
    nowMs: NOW,
  });

  // 1. Account mismatch rejected
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: localEnv,
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_B,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );

  // 2. Generation rollback rejected (minGeneration = 3 > 2)
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: localEnv,
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
      minGeneration: 3,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.GENERATION_REGRESSION
  );

  // 3. Checkpoint sequence rollback rejected (minCheckpointSeq = 5 > 4)
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: localEnv,
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
      minGeneration: 2,
      minCheckpointSeq: 5,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.ROLLBACK_DETECTED
  );

  // 4. LOCAL_SCOPED_AUTHORITY envelope rejected when EXTERNAL_INDEPENDENT_AUTHORITY is required
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: localEnv,
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
      requireExternalAuthority: true,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // 5. Untrusted/unpinned key rejected
  const unpinnedEnv = await sealPortableRecoveryEnvelope({
    accountId: ACCT_A,
    originPlatform: PortablePlatform.LINUX,
    vaultGeneration: 2,
    checkpointSeq: 4,
    stateHash,
    payloadBytes,
    recoveryKit: kit,
    authorityPrivateKey: unpinnedKeys.privateKey,
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    authorityKeyId: unpinnedKeys.anchor.keyId,
    nowMs: NOW,
  });
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: unpinnedEnv,
      recoveryKit: kit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.UNTRUSTED_KEY_ID
  );

  // 6. Wrong recovery kit rejected
  await assert.rejects(
    () => openPortableRecoveryEnvelope({
      envelope: localEnv,
      recoveryKit: wrongKit,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED
  );

  // 7. Weak / low-entropy recovery kits rejected without leaking secret material in error messages
  const weakBytes = new Uint8Array(32).fill(0xaa);
  await assert.rejects(
    () => parseAndValidateRecoveryKit({ kitId: kit.kitId, secretBytes: weakBytes }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT && !err.message.includes('aaaa')
  );
  await assert.rejects(
    () => parseAndValidateRecoveryKit('short-weak-password'),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT && !err.message.includes('short-weak-password')
  );

  // 8. Corrupted recovery kit checksum rejected without leaking recoveryCode
  const badCode = flipLastHexByte(kit.recoveryCode);
  await assert.rejects(
    () => parseAndValidateRecoveryKit(badCode),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.INVALID_RECOVERY_KIT_CHECKSUM && !err.message.includes(badCode.slice(0, 20))
  );

  kit.secretBytes.fill(0);
  wrongKit.secretBytes.fill(0);
});
