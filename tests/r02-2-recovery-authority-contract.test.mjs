import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  AuthorityTrustRegistry,
  GENESIS_RECEIPT_HASH,
  IndependentRecoveryAuthorityV1,
  RecoveryAuthorityError,
  RecoveryAuthorityErrorCode,
  RecoveryAuthorityMode,
  RecoveryCheckpointOperation,
  generateRecoveryAuthorityKeyPair,
  sha256Hex,
  verifyReceiptChain,
  verifyRecoveryChallenge,
  verifySignedReceipt,
} from '../packages/security-core/src/recovery-authority-contract-v1.mjs';

const ACCT_A = 'acct-r02-2-alpha-01';
const ACCT_B = 'acct-r02-2-beta-02';
const NOW = 1765540800000; // 2026-12-12T12:00:00Z

test('R02.2 portability: recovery-authority-contract-v1.mjs is pure ESM with zero node:* imports', () => {
  const src = readFileSync('packages/security-core/src/recovery-authority-contract-v1.mjs', 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'R02.2 contract must be pure Web Crypto ESM without node:* imports');
});

test('R02.2 positive: Ed25519 challenges, monotonic CAS, chained receipts (checkpoint -> rekey -> cross-device recovery) & durable state reload', async () => {
  const extKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'ext-auth-key-2026-01',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(extKeys.anchor);

  const auditEvents = [];
  const authority = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    keyId: extKeys.anchor.keyId,
    privateKey: extKeys.privateKey,
    publicKeyHex: extKeys.anchor.publicKeyHex,
    trustRegistry: trust,
    auditSink: ev => auditEvents.push(ev),
  });

  // 1. Genesis checkpoint commit: (0,0) -> (1,1)
  const h1 = await sha256Hex('vault-state-gen1-seq1');
  const ch1 = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    expectedCheckpointSeq: 0,
    nowMs: NOW,
  });
  assert.equal(ch1.nonceHex.length, 64);
  const vCh1 = await verifyRecoveryChallenge({
    challenge: ch1,
    trustRegistry: trust,
    expectedAccountId: ACCT_A,
    expectedOperation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    requireExternalAuthority: true,
    nowMs: NOW,
  });
  assert.equal(vCh1.verified, true);

  const r1 = await authority.commitCheckpoint({
    challenge: ch1,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    nextGeneration: 1,
    expectedCheckpointSeq: 0,
    nextCheckpointSeq: 1,
    stateHash: h1,
    nowMs: NOW + 100,
  });
  assert.equal(r1.previousReceiptHash, GENESIS_RECEIPT_HASH);
  assert.equal(r1.vaultGeneration, 1);
  assert.equal(r1.checkpointSeq, 1);
  assert.equal(r1.authorityMode, RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY);

  // 2. Second checkpoint in same generation: (1,1) -> (1,2)
  const h2 = await sha256Hex('vault-state-gen1-seq2');
  const ch2 = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    expectedCheckpointSeq: 1,
    nowMs: NOW + 200,
  });
  const r2 = await authority.commitCheckpoint({
    challenge: ch2,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    nextGeneration: 1,
    expectedCheckpointSeq: 1,
    nextCheckpointSeq: 2,
    stateHash: h2,
    nowMs: NOW + 300,
  });
  assert.equal(r2.previousReceiptHash, r1.receiptHash);

  // 3. Rekey rotation bumps generation +1 and seq +1: (1,2) -> (2,3)
  const h3 = await sha256Hex('vault-state-gen2-seq3-rekeyed');
  const ch3 = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.REKEY_ROTATION,
    expectedGeneration: 1,
    expectedCheckpointSeq: 2,
    nowMs: NOW + 400,
  });
  const r3 = await authority.commitCheckpoint({
    challenge: ch3,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.REKEY_ROTATION,
    expectedGeneration: 1,
    nextGeneration: 2,
    expectedCheckpointSeq: 2,
    nextCheckpointSeq: 3,
    stateHash: h3,
    nowMs: NOW + 500,
  });
  assert.equal(r3.vaultGeneration, 2);
  assert.equal(r3.checkpointSeq, 3);
  assert.equal(r3.previousReceiptHash, r2.receiptHash);

  // 4. Reload exported monotonic state into fresh authority instance (simulating durable restart)
  const persistedState = authority.exportMonotonicState();
  const restarted = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    keyId: extKeys.anchor.keyId,
    privateKey: extKeys.privateKey,
    publicKeyHex: extKeys.anchor.publicKeyHex,
    trustRegistry: trust,
    initialState: persistedState,
  });
  const h4 = await sha256Hex('vault-state-gen3-seq4-cross-device');
  const ch4 = await restarted.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY,
    expectedGeneration: 2,
    expectedCheckpointSeq: 3,
    nowMs: NOW + 600,
  });
  const r4 = await restarted.commitCheckpoint({
    challenge: ch4,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY,
    expectedGeneration: 2,
    nextGeneration: 3,
    expectedCheckpointSeq: 3,
    nextCheckpointSeq: 4,
    stateHash: h4,
    nowMs: NOW + 700,
  });
  assert.equal(r4.vaultGeneration, 3);
  assert.equal(r4.checkpointSeq, 4);
  assert.equal(r4.previousReceiptHash, r3.receiptHash);

  // Full 4-receipt Ed25519 chain verifies end-to-end from genesis
  const chainCheck = await verifyReceiptChain({
    receipts: [r1, r2, r3, r4],
    trustRegistry: trust,
    expectedAccountId: ACCT_A,
    requireExternalAuthority: true,
  });
  assert.equal(chainCheck.verified, true);
  assert.equal(chainCheck.length, 4);
  assert.equal(chainCheck.tipGeneration, 3);
  assert.equal(chainCheck.tipCheckpointSeq, 4);
  assert.equal(chainCheck.tipReceiptHash, r4.receiptHash);
  assert.ok(auditEvents.length >= 6);
});

test('R02.2 anti-rollback & CAS adversarial: rejects rollback, replay, sequence gaps, concurrent CAS & monotonic expiry', async () => {
  const extKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'ext-auth-adv-01',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(extKeys.anchor);

  let monoClock = 1_000;
  const authority = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    keyId: extKeys.anchor.keyId,
    privateKey: extKeys.privateKey,
    publicKeyHex: extKeys.anchor.publicKeyHex,
    trustRegistry: trust,
    monotonicNow: () => monoClock,
  });

  const h1 = await sha256Hex('state-1');
  const ch1 = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    expectedCheckpointSeq: 0,
    nowMs: NOW,
  });
  await authority.commitCheckpoint({
    challenge: ch1,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    nextGeneration: 1,
    expectedCheckpointSeq: 0,
    nextCheckpointSeq: 1,
    stateHash: h1,
    nowMs: NOW + 10,
  });

  // 1. Replay of consumed challenge rejected
  await assert.rejects(
    () => authority.commitCheckpoint({
      challenge: ch1,
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
      expectedGeneration: 1,
      nextGeneration: 1,
      expectedCheckpointSeq: 1,
      nextCheckpointSeq: 2,
      stateHash: h1,
      nowMs: NOW + 20,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.CHALLENGE_REPLAYED
  );

  // 2. Rollback of expectedCheckpointSeq/expectedGeneration at challenge issuance rejected
  await assert.rejects(
    () => authority.issueChallenge({
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
      expectedGeneration: 0,
      expectedCheckpointSeq: 0,
      nowMs: NOW + 30,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.ROLLBACK_DETECTED
  );

  // 3. Sequence gap (+2) rejected
  const chGap = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    expectedCheckpointSeq: 1,
    nowMs: NOW + 40,
  });
  await assert.rejects(
    () => authority.commitCheckpoint({
      challenge: chGap,
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
      expectedGeneration: 1,
      nextGeneration: 1,
      expectedCheckpointSeq: 1,
      nextCheckpointSeq: 3,
      stateHash: h1,
      nowMs: NOW + 50,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.SEQUENCE_GAP_DETECTED
  );

  // 4. Generation regression (1 -> 0) rejected
  const chGenReg = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    expectedCheckpointSeq: 1,
    nowMs: NOW + 60,
  });
  await assert.rejects(
    () => authority.commitCheckpoint({
      challenge: chGenReg,
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
      expectedGeneration: 1,
      nextGeneration: 0,
      expectedCheckpointSeq: 1,
      nextCheckpointSeq: 2,
      stateHash: h1,
      nowMs: NOW + 70,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.GENERATION_REGRESSION
  );

  // 5. Concurrent CAS race: two challenges issued at (1,1); first commits (1,2), second rejected as ROLLBACK_DETECTED
  const raceA = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    expectedCheckpointSeq: 1,
    nowMs: NOW + 80,
  });
  const raceB = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    expectedCheckpointSeq: 1,
    nowMs: NOW + 85,
  });
  await authority.commitCheckpoint({
    challenge: raceA,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    nextGeneration: 1,
    expectedCheckpointSeq: 1,
    nextCheckpointSeq: 2,
    stateHash: await sha256Hex('state-race-a'),
    nowMs: NOW + 90,
  });
  const hashRaceB = await sha256Hex('state-race-b');
  await assert.rejects(
    () => authority.commitCheckpoint({
      challenge: raceB,
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
      expectedGeneration: 1,
      nextGeneration: 1,
      expectedCheckpointSeq: 1,
      nextCheckpointSeq: 2,
      stateHash: hashRaceB,
      nowMs: NOW + 95,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.ROLLBACK_DETECTED
  );

  // 6. Monotonic deadline rejects expired challenge even if wall clock did not advance past expiresAtMs
  const chMono = await authority.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 1,
    expectedCheckpointSeq: 2,
    ttlMs: 5_000,
    nowMs: NOW + 100,
  });
  monoClock += 6_000;
  await assert.rejects(
    () => authority.commitCheckpoint({
      challenge: chMono,
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
      expectedGeneration: 1,
      nextGeneration: 1,
      expectedCheckpointSeq: 2,
      nextCheckpointSeq: 3,
      stateHash: h1,
      nowMs: NOW + 150,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.CHALLENGE_EXPIRED
  );
});

test('R02.2 cryptographic separation & tampering: LOCAL_SCOPED_AUTHORITY cannot pass as EXTERNAL, tampered payloads/chains/untrusted keys rejected', async () => {
  const localKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'local-auth-key-01',
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
  });
  const extKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'ext-auth-key-02',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const unpinnedKeys = await generateRecoveryAuthorityKeyPair({
    keyId: 'rogue-unpinned-key-99',
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });

  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(localKeys.anchor);
  await trust.registerAnchor(extKeys.anchor);

  const localAuth = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
    keyId: localKeys.anchor.keyId,
    privateKey: localKeys.privateKey,
    publicKeyHex: localKeys.anchor.publicKeyHex,
    trustRegistry: trust,
  });

  // 1. LOCAL_SCOPED_AUTHORITY cannot issue CROSS_DEVICE_RECOVERY challenge
  await assert.rejects(
    () => localAuth.issueChallenge({
      accountId: ACCT_A,
      operation: RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY,
      expectedGeneration: 0,
      expectedCheckpointSeq: 0,
      nowMs: NOW,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // 2. Valid LOCAL_SCOPED_AUTHORITY receipt passes local check, FAILS external check
  const chLocal = await localAuth.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    expectedCheckpointSeq: 0,
    nowMs: NOW,
  });
  const localReceipt = await localAuth.commitCheckpoint({
    challenge: chLocal,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    nextGeneration: 1,
    expectedCheckpointSeq: 0,
    nextCheckpointSeq: 1,
    stateHash: await sha256Hex('local-state-1'),
    nowMs: NOW + 10,
  });

  const okLocal = await verifySignedReceipt({
    receipt: localReceipt,
    trustRegistry: trust,
    expectedAccountId: ACCT_A,
    requireExternalAuthority: false,
  });
  assert.equal(okLocal.authorityMode, RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY);

  await assert.rejects(
    () => verifySignedReceipt({
      receipt: localReceipt,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
      requireExternalAuthority: true,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // 3. Attempting to forge authorityMode='EXTERNAL_INDEPENDENT_AUTHORITY' on a local receipt fails closed
  const forgedPromotion = { ...localReceipt, authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY };
  await assert.rejects(
    () => verifySignedReceipt({
      receipt: forgedPromotion,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
      requireExternalAuthority: true,
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // 4. Tampered stateHash fails Ed25519 signature check
  const tamperedState = { ...localReceipt, stateHash: await sha256Hex('tampered-state') };
  await assert.rejects(
    () => verifySignedReceipt({ receipt: tamperedState, trustRegistry: trust, expectedAccountId: ACCT_A }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.INVALID_SIGNATURE
  );

  // 5. Cross-account swap fails ACCOUNT_ISOLATION_VIOLATION
  await assert.rejects(
    () => verifySignedReceipt({ receipt: localReceipt, trustRegistry: trust, expectedAccountId: ACCT_B }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );

  // 6. Untrusted/unpinned key fails UNTRUSTED_KEY_ID
  const rogueAuth = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    keyId: unpinnedKeys.anchor.keyId,
    privateKey: unpinnedKeys.privateKey,
    publicKeyHex: unpinnedKeys.anchor.publicKeyHex,
  });
  const chRogue = await rogueAuth.issueChallenge({
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    expectedCheckpointSeq: 0,
    nowMs: NOW,
  });
  const rogueReceipt = await rogueAuth.commitCheckpoint({
    challenge: chRogue,
    accountId: ACCT_A,
    operation: RecoveryCheckpointOperation.CHECKPOINT_COMMIT,
    expectedGeneration: 0,
    nextGeneration: 1,
    expectedCheckpointSeq: 0,
    nextCheckpointSeq: 1,
    stateHash: await sha256Hex('rogue-state'),
    nowMs: NOW + 10,
  });
  await assert.rejects(
    () => verifySignedReceipt({ receipt: rogueReceipt, trustRegistry: trust, expectedAccountId: ACCT_A }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.UNTRUSTED_KEY_ID
  );

  // 7. Forbidden secret field in receipt rejected fail-closed
  await assert.rejects(
    () => verifySignedReceipt({ receipt: { ...localReceipt, privateKey: 'leaked' }, trustRegistry: trust, expectedAccountId: ACCT_A }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.SECRET_FIELD_FORBIDDEN
  );

  // 8. Broken chain (wrong previousReceiptHash) fails CHAIN_BROKEN
  await assert.rejects(
    () => verifySignedReceipt({
      receipt: localReceipt,
      trustRegistry: trust,
      expectedAccountId: ACCT_A,
      expectedPreviousReceiptHash: 'a'.repeat(64),
    }),
    err => err instanceof RecoveryAuthorityError && err.code === RecoveryAuthorityErrorCode.CHAIN_BROKEN
  );
});
