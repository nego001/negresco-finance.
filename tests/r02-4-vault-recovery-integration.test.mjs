import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import { FinancialVaultDomainService } from '../packages/app-core/src/vault-domain-service-v1.mjs';
import {
  NativeOperationAuthority,
  SyntheticTestAttestor,
  VaultErrorCode,
  VaultOperation,
  VaultPlatform,
  VaultStorageError,
} from '../packages/security-core/src/native-vault-storage-contract-v1.mjs';
import {
  EphemeralTestKeyProvider,
  generateVaultKeyMaterial,
} from '../packages/security-core/src/adapters/vault-key-providers-v1.mjs';
import {
  AuthenticatedAeadVaultStore,
  SqlCipherNativeVaultAdapter,
} from '../packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';
import {
  AuthorityTrustRegistry,
  IndependentRecoveryAuthorityV1,
  RecoveryAuthorityMode,
  generateRecoveryAuthorityKeyPair,
  verifyReceiptChain,
} from '../packages/security-core/src/recovery-authority-contract-v1.mjs';
import {
  PortableEnvelopeError,
  PortableEnvelopeErrorCode,
  PortablePlatform,
  generateHighEntropyRecoveryKit,
} from '../packages/security-core/src/portable-recovery-envelope-v1.mjs';

const ACCT = 'acct-r02-4-recover-01';
const USER = 'user-r02-4-synth';
const NOW = 1765548000000;

const hasOfficialSqlCipher = (() => {
  const r = spawnSync('sqlcipher', [':memory:', 'PRAGMA cipher_version;'], { encoding: 'utf8', timeout: 3000 });
  return !r.error && r.status === 0 && /^4\.\d+/.test((r.stdout || '').trim());
})();

function makeSession() {
  return { authenticated: true, userId: USER, expiresAt: NOW + 600_000 };
}
function makeEnv(session) {
  return { session, scopes: ['finance.read'], signals: {} };
}
function makeStepUp() {
  return { verified: true, userId: USER, verifiedAt: NOW - 5_000 };
}
function makeEntries(prefix) {
  return [
    {
      entryId: `${prefix}-sal-0001`,
      accountId: ACCT,
      amountCents: 450000,
      currency: 'BRL',
      category: 'income-salary',
      description: 'Salario R024 Confidencial',
      occurredAtMs: NOW - 86_400_000,
    },
    {
      entryId: `${prefix}-rent-0002`,
      accountId: ACCT,
      amountCents: -125050,
      currency: 'BRL',
      category: 'housing-rent',
      description: 'Aluguel R024 Privado',
      occurredAtMs: NOW,
    },
  ];
}

function makeAdapter(kind, { rootDir, keyProvider, authority }) {
  if (kind === 'sqlcipher') {
    return new SqlCipherNativeVaultAdapter({
      rootDir,
      accountId: ACCT,
      keyProvider,
      authority,
      platform: VaultPlatform.LINUX,
    });
  }
  return new AuthenticatedAeadVaultStore({
    rootDir,
    accountId: ACCT,
    keyProvider,
    authority,
    platform: VaultPlatform.LINUX,
  });
}

async function runEndToEndVaultRecoverySuite(kind, t) {
  const root1 = await mkdtemp(join(tmpdir(), `negresco-r02-4-${kind}-d1-`));
  const root2 = await mkdtemp(join(tmpdir(), `negresco-r02-4-${kind}-d2-`));
  const root3 = await mkdtemp(join(tmpdir(), `negresco-r02-4-${kind}-d3-`));
  t.after(() => Promise.all([
    rm(root1, { recursive: true, force: true }),
    rm(root2, { recursive: true, force: true }),
    rm(root3, { recursive: true, force: true }),
  ]));

  // Independent local keys per device (proving cross-device recovery does NOT depend on origin device key)
  const kp1 = new EphemeralTestKeyProvider();
  const kp2 = new EphemeralTestKeyProvider();
  const kp3 = new EphemeralTestKeyProvider();
  t.after(() => { kp1.clearAll(); kp2.clearAll(); kp3.clearAll(); });
  kp1.storeKey(ACCT, generateVaultKeyMaterial());
  kp2.storeKey(ACCT, generateVaultKeyMaterial());
  kp3.storeKey(ACCT, generateVaultKeyMaterial());

  const opAuth1 = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor: new SyntheticTestAttestor(), productionMode: false });
  const opAuth2 = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor: new SyntheticTestAttestor(), productionMode: false });
  const opAuth3 = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor: new SyntheticTestAttestor(), productionMode: false });
  t.after(() => { opAuth1.destroy(); opAuth2.destroy(); opAuth3.destroy(); });

  const extKeys = await generateRecoveryAuthorityKeyPair({
    keyId: `ext-r02-4-${kind}-01`,
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
  });
  const localKeys = await generateRecoveryAuthorityKeyPair({
    keyId: `loc-r02-4-${kind}-01`,
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
  });
  const trust = new AuthorityTrustRegistry();
  await trust.registerAnchor(extKeys.anchor);
  await trust.registerAnchor(localKeys.anchor);

  const extAuthority = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY,
    keyId: extKeys.anchor.keyId,
    privateKey: extKeys.privateKey,
    publicKeyHex: extKeys.anchor.publicKeyHex,
    trustRegistry: trust,
  });
  const localAuthority = new IndependentRecoveryAuthorityV1({
    authorityMode: RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY,
    keyId: localKeys.anchor.keyId,
    privateKey: localKeys.privateKey,
    publicKeyHex: localKeys.anchor.publicKeyHex,
    trustRegistry: trust,
  });

  const kit = await generateHighEntropyRecoveryKit();
  t.after(() => kit.secretBytes.fill(0));

  const session = makeSession();
  const environment = makeEnv(session);
  const stepUp = makeStepUp();
  const auditEvents = [];

  // 1. Device 1: write entries + export PortableRecoveryEnvelopeV1 bound to R02.2 Ed25519 receipt
  const adapter1 = makeAdapter(kind, { rootDir: root1, keyProvider: kp1, authority: opAuth1 });
  const svc1 = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: adapter1, authority: opAuth1, auditSink: e => auditEvents.push(e) });
  await svc1.unlockAccount({
    session, environment,
    auth: await svc1.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  await svc1.recordEntries({
    session, environment,
    auth: await svc1.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: NOW }),
    entries: makeEntries('d1'),
    nowMs: NOW,
  });
  const exported1 = await svc1.exportPortableRecoveryEnvelope({
    session, environment, stepUp,
    originPlatform: PortablePlatform.ANDROID,
    recoveryKit: kit.recoveryCode,
    recoveryAuthority: extAuthority,
    authorityPrivateKey: extKeys.privateKey,
    nowMs: NOW + 100,
  });
  assert.equal(exported1.vaultMeta.vaultGeneration, 1);
  assert.equal(exported1.vaultMeta.checkpointSeq, 1);
  assert.equal(exported1.receipt.authorityMode, RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY);

  // 2. Device 2 (clean vault, independent device key): cross-device recovery advances generation (1->2, seq 1->2)
  const adapter2 = makeAdapter(kind, { rootDir: root2, keyProvider: kp2, authority: opAuth2 });
  const svc2 = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: adapter2, authority: opAuth2, auditSink: e => auditEvents.push(e) });
  const rec2 = await svc2.importPortableRecoveryEnvelope({
    session, environment, stepUp,
    envelope: JSON.parse(JSON.stringify(exported1.envelope)),
    recoveryKit: kit.recoveryCode,
    trustRegistry: trust,
    recoveryAuthority: extAuthority,
    targetPlatform: PortablePlatform.LINUX,
    nowMs: NOW + 200,
  });
  assert.equal(rec2.recovered, true);
  assert.equal(rec2.entryCount, 2);
  assert.equal(rec2.vaultMeta.vaultGeneration, 2);
  assert.equal(rec2.vaultMeta.checkpointSeq, 2);

  const ov2 = await svc2.getAccountOverview({
    session, environment,
    auth: await svc2.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW + 250 }),
    nowMs: NOW + 250,
  });
  assert.equal(ov2.totalsByCurrency.BRL, 324950);

  // Zero plaintext on Device 2 disk
  const d2File = kind === 'sqlcipher' ? adapter2.dbPath : adapter2.vaultFilePath;
  const d2Raw = (await readFile(d2File)).toString('latin1');
  assert.ok(!d2Raw.includes('Salario R024'));
  assert.ok(!d2Raw.includes('SQLite format 3'));

  // 3. Anti-rollback / replay rejection: re-importing older envelope1 (gen=1, seq=1) on Device 2 (gen=2, seq=2) fails closed
  await assert.rejects(
    () => svc2.importPortableRecoveryEnvelope({
      session, environment, stepUp,
      envelope: exported1.envelope,
      recoveryKit: kit.recoveryCode,
      trustRegistry: trust,
      recoveryAuthority: extAuthority,
      targetPlatform: PortablePlatform.LINUX,
      nowMs: NOW + 300,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.TRANSACTION_ABORTED
  );

  // 4. LOCAL_SCOPED_AUTHORITY envelope MUST be rejected for cross-device recovery
  const localRoot = await mkdtemp(join(tmpdir(), `negresco-r02-4-${kind}-loc-`));
  t.after(() => rm(localRoot, { recursive: true, force: true }));
  const opAuthLoc = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor: new SyntheticTestAttestor(), productionMode: false });
  t.after(() => opAuthLoc.destroy());
  const localAdapter = makeAdapter(kind, { rootDir: localRoot, keyProvider: kp1, authority: opAuthLoc });
  const localSvc = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: localAdapter, authority: opAuthLoc });
  await localSvc.unlockAccount({
    session, environment,
    auth: await localSvc.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  await localSvc.recordEntries({
    session, environment,
    auth: await localSvc.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: NOW }),
    entries: makeEntries('loc'),
    nowMs: NOW,
  });
  const localExported = await localSvc.exportPortableRecoveryEnvelope({
    session, environment, stepUp,
    originPlatform: PortablePlatform.LINUX,
    recoveryKit: kit.recoveryCode,
    recoveryAuthority: localAuthority,
    authorityPrivateKey: localKeys.privateKey,
    nowMs: NOW + 350,
  });

  // Attempting to import LOCAL_SCOPED_AUTHORITY envelope into Device 3 fails closed (AUTHORITY_MODE_VIOLATION)
  const adapter3 = makeAdapter(kind, { rootDir: root3, keyProvider: kp3, authority: opAuth3 });
  const svc3 = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: adapter3, authority: opAuth3, auditSink: e => auditEvents.push(e) });
  await assert.rejects(
    () => svc3.importPortableRecoveryEnvelope({
      session, environment, stepUp,
      envelope: localExported.envelope,
      recoveryKit: kit.recoveryCode,
      trustRegistry: trust,
      recoveryAuthority: extAuthority,
      targetPlatform: PortablePlatform.MACOS,
      nowMs: NOW + 400,
    }),
    err => err instanceof PortableEnvelopeError && err.code === PortableEnvelopeErrorCode.AUTHORITY_MODE_VIOLATION
  );

  // 5. Real crash between PREPARED and COMMITTED on Device 3 -> reopen detects & blocks until reconciled -> idempotent recovery!
  // Seed Device 3 with an existing baseline entry so we prove crash preserves committed data cleanly.
  await svc3.recordEntries({
    session, environment,
    auth: await svc3.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: NOW + 450 }),
    entries: [{
      entryId: 'd3-baseline-0001', accountId: ACCT, amountCents: 10000, currency: 'BRL',
      category: 'baseline', description: 'Baseline PreCrash', occurredAtMs: NOW + 450,
    }],
    nowMs: NOW + 450,
  });

  // Export envelope2 from Device 2 (gen=2, seq=3)
  const exported2 = await svc2.exportPortableRecoveryEnvelope({
    session, environment, stepUp,
    originPlatform: PortablePlatform.LINUX,
    recoveryKit: kit.recoveryCode,
    recoveryAuthority: extAuthority,
    authorityPrivateKey: extKeys.privateKey,
    nowMs: NOW + 500,
  });
  assert.equal(exported2.vaultMeta.vaultGeneration, 2);
  assert.equal(exported2.vaultMeta.checkpointSeq, 3);

  // Inject crash right after PREPARED is persisted on Device 3
  await assert.rejects(
    () => svc3.importPortableRecoveryEnvelope({
      session, environment, stepUp,
      envelope: exported2.envelope,
      recoveryKit: kit.recoveryCode,
      trustRegistry: trust,
      recoveryAuthority: extAuthority,
      targetPlatform: PortablePlatform.WINDOWS,
      nowMs: NOW + 600,
      beforeCommitCrashHook: async () => { throw new Error('SIMULATED_POWER_LOSS_AFTER_PREPARED'); },
    }),
    /SIMULATED_POWER_LOSS_AFTER_PREPARED/
  );

  // Simulate process restart on Device 3 (fresh authority + fresh adapter + fresh domain service)
  const opAuth3Restarted = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor: new SyntheticTestAttestor(), productionMode: false });
  t.after(() => opAuth3Restarted.destroy());
  const adapter3Restarted = makeAdapter(kind, { rootDir: root3, keyProvider: kp3, authority: opAuth3Restarted });
  const svc3Restarted = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: adapter3Restarted, authority: opAuth3Restarted });

  const reopen3 = await svc3Restarted.unlockAccount({
    session, environment,
    auth: await svc3Restarted.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW + 700 }),
    nowMs: NOW + 700,
  });
  assert.ok(reopen3.pendingRecoveryJournal, 'Reopen must detect uncommitted PREPARED journal');
  assert.equal(reopen3.pendingRecoveryJournal.phase, 'PREPARED');

  // Financial reads MUST be blocked fail-closed until interrupted journal is reconciled
  await assert.rejects(
    async () => svc3Restarted.getAccountOverview({
      session, environment,
      auth: await svc3Restarted.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW + 710 }),
      nowMs: NOW + 710,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.TRANSACTION_ABORTED
  );

  // Reconcile interrupted journal idempotently -> original committed baseline intact!
  const recJ1 = await svc3Restarted.reconcileInterruptedRecovery({ session, environment, nowMs: NOW + 720 });
  assert.equal(recJ1.reconciled, true);
  assert.equal(recJ1.hadPendingJournal, true);
  const recJ2 = await svc3Restarted.reconcileInterruptedRecovery({ session, environment, nowMs: NOW + 730 });
  assert.equal(recJ2.reconciled, true);
  assert.equal(recJ2.hadPendingJournal, false);

  const ov3Baseline = await svc3Restarted.getAccountOverview({
    session, environment,
    auth: await svc3Restarted.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW + 740 }),
    nowMs: NOW + 740,
  });
  assert.equal(ov3Baseline.totalsByCurrency.BRL, 10000);

  // Retry cross-device recovery cleanly -> succeeds atomically (gen=3, seq=4)
  const rec3Final = await svc3Restarted.importPortableRecoveryEnvelope({
    session, environment, stepUp,
    envelope: exported2.envelope,
    recoveryKit: kit.recoveryCode,
    trustRegistry: trust,
    recoveryAuthority: extAuthority,
    targetPlatform: PortablePlatform.WINDOWS,
    nowMs: NOW + 800,
  });
  assert.equal(rec3Final.recovered, true);
  assert.equal(rec3Final.vaultMeta.vaultGeneration, 3);
  assert.equal(rec3Final.vaultMeta.checkpointSeq, 4);

  const ov3Final = await svc3Restarted.getAccountOverview({
    session, environment,
    auth: await svc3Restarted.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW + 850 }),
    nowMs: NOW + 850,
  });
  assert.equal(ov3Final.totalsByCurrency.BRL, 324950);

  // Verify entire 4-receipt Ed25519 chain from genesis on EXTERNAL_INDEPENDENT_AUTHORITY
  const chainCheck = await verifyReceiptChain({
    receipts: extAuthority.getReceiptChain(ACCT),
    trustRegistry: trust,
    expectedAccountId: ACCT,
    requireExternalAuthority: true,
  });
  assert.equal(chainCheck.verified, true);
  assert.equal(chainCheck.length, 4);
  assert.equal(chainCheck.tipGeneration, 3);
  assert.equal(chainCheck.tipCheckpointSeq, 4);

  // Verify zero secret/payload leakage in metadata-only audit events
  const auditStr = JSON.stringify(auditEvents);
  assert.ok(!auditStr.includes('Salario'));
  assert.ok(!auditStr.includes('450000'));
  assert.ok(!auditStr.includes(kit.recoveryCode));
}

test('R02.4 portability: vault-domain-service-v1.mjs remains pure ESM with zero node:* imports', () => {
  const src = readFileSync('packages/app-core/src/vault-domain-service-v1.mjs', 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'FinancialVaultDomainService must remain pure ESM (zero node:* imports)');
});

test('R02.4 E2E portable (AuthenticatedAeadVaultStore): vault_meta, 2-phase crash recovery, anti-rollback & cross-device recovery', async t => {
  await runEndToEndVaultRecoverySuite('aead', t);
});

test('R02.4 E2E native SQLCipher 4.18.0 (SqlCipherNativeVaultAdapter): vault_meta, 2-phase crash recovery, anti-rollback & cross-device recovery', async t => {
  if (!hasOfficialSqlCipher) {
    // Runner without sqlcipher CLI (e.g. ubuntu-24.04 CI): assert strict fail-closed VAULT_SQLCIPHER_BINARY_UNAVAILABLE
    const dir = await mkdtemp(join(tmpdir(), 'negresco-r02-4-sqlc-absent-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const kp = new EphemeralTestKeyProvider();
    t.after(() => kp.clearAll());
    kp.storeKey(ACCT, generateVaultKeyMaterial());
    const opAuth = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor: new SyntheticTestAttestor(), productionMode: false });
    t.after(() => opAuth.destroy());
    const adapter = makeAdapter('sqlcipher', { rootDir: dir, keyProvider: kp, authority: opAuth });
    const svc = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: adapter, authority: opAuth });
    const session = makeSession();
    const environment = makeEnv(session);
    await assert.rejects(
      async () => svc.unlockAccount({
        session, environment,
        auth: await svc.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
        nowMs: NOW,
      }),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE
    );
    return;
  }
  await runEndToEndVaultRecoverySuite('sqlcipher', t);
});
