import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  FinancialVaultDomainService,
  normalizePersistedEntry,
} from '../packages/app-core/src/vault-domain-service-v1.mjs';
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
  ProviderExecutionMode,
  generateVaultKeyMaterial,
} from '../packages/security-core/src/adapters/vault-key-providers-v1.mjs';
import {
  AuthenticatedAeadVaultStore,
  SqlCipherNativeVaultAdapter,
} from '../packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';

const ACCT = 'acct-r01-3-domain-01';
const USER = 'user-r01-3-synth';
const NOW = 1765368000000; // 2026-12-10T12:00:00Z

function makeSession(overrides = {}) {
  return {
    authenticated: true,
    userId: USER,
    expiresAt: NOW + 600_000,
    ...overrides,
  };
}

function makeEnv(session, overrides = {}) {
  return {
    session,
    scopes: ['finance.read'],
    signals: {},
    ...overrides,
  };
}

function makeStepUp(overrides = {}) {
  return {
    verified: true,
    userId: USER,
    verifiedAt: NOW - 5_000,
    ...overrides,
  };
}

function makeEntries(prefix = 'dom') {
  return [
    {
      entryId: `${prefix}-salary-0001`,
      accountId: ACCT,
      amountCents: 450000,
      currency: 'BRL',
      category: 'income-salary',
      description: 'Salario Dominio R013 Confidencial',
      occurredAtMs: NOW - 86_400_000,
    },
    {
      entryId: `${prefix}-rent-0002`,
      accountId: ACCT,
      amountCents: -125050,
      currency: 'BRL',
      category: 'housing-rent',
      description: 'Aluguel Dominio R013 Privado',
      occurredAtMs: NOW,
    },
  ];
}

const hasOfficialSqlCipher = (() => {
  const r = spawnSync('sqlcipher', [':memory:', 'PRAGMA cipher_version;'], { encoding: 'utf8', timeout: 3000 });
  return !r.error && r.status === 0 && /^4\.\d+/.test((r.stdout || '').trim());
})();

test('R01.3 portability: FinancialVaultDomainService is pure ESM with zero node: imports and rejects insecure adapters', () => {
  const src = readFileSync('packages/app-core/src/vault-domain-service-v1.mjs', 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'Domain service must stay portable across Android/Linux/Windows/macOS');

  const authority = new NativeOperationAuthority({
    platform: VaultPlatform.LINUX,
    attestor: new SyntheticTestAttestor(),
    productionMode: false,
  });
  try {
    assert.throws(
      () => new FinancialVaultDomainService({
        accountId: ACCT,
        vaultAdapter: { capabilities: { plaintextFallbackAllowed: true } },
        authority,
      }),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.PLAINTEXT_FALLBACK_FORBIDDEN
    );
    assert.throws(
      () => normalizePersistedEntry({ entryId: 'bad', amountCents: 12.34 }),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
    );
  } finally {
    authority.destroy();
  }
});

test('R01.3 end-to-end native SQLCipher 4.18.0: FinancialVaultDomainService full lifecycle, FIN-01 reconciliation, step-up backup/restore & wipe', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-3-sqlcipher-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT, generateVaultKeyMaterial());

  const authority = new NativeOperationAuthority({
    platform: VaultPlatform.LINUX,
    attestor: new SyntheticTestAttestor(),
    productionMode: false,
  });
  t.after(() => authority.destroy());

  const sqlCipherAdapter = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT,
    keyProvider: kp,
    authority,
    platform: VaultPlatform.LINUX,
  });
  assert.equal(sqlCipherAdapter.capabilities.sqlCipherExecutionMode, ProviderExecutionMode.NATIVE_OS_PROCESS);

  const session = makeSession();
  const environment = makeEnv(session);

  let adapter = sqlCipherAdapter;
  if (!hasOfficialSqlCipher) {
    // Runner without official sqlcipher CLI: verify fail-closed VAULT_SQLCIPHER_BINARY_UNAVAILABLE
    // through FinancialVaultDomainService (zero plaintext fallback), then exercise full domain
    // lifecycle over AuthenticatedAeadVaultStore.
    const sqlSvc = new FinancialVaultDomainService({
      accountId: ACCT,
      vaultAdapter: sqlCipherAdapter,
      authority,
    });
    await assert.rejects(
      async () => sqlSvc.unlockAccount({
        session,
        environment,
        auth: await sqlSvc.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
        nowMs: NOW,
      }),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE
    );
    adapter = new AuthenticatedAeadVaultStore({
      rootDir: dir,
      accountId: ACCT,
      keyProvider: kp,
      authority,
      platform: VaultPlatform.LINUX,
    });
  }

  const auditEvents = [];
  const service = new FinancialVaultDomainService({
    accountId: ACCT,
    vaultAdapter: adapter,
    authority,
    auditSink: ev => auditEvents.push(ev),
  });
  assert.equal(service.isLocked, true);

  // 1. Unlock account through domain boundary
  const openTok = await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW });
  const unlocked = await service.unlockAccount({ session, environment, auth: openTok, nowMs: NOW });
  assert.equal(unlocked.opened, true);
  assert.equal(service.isLocked, false);

  // 2. Atomic write in integer cents
  const appendTok = await service.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: NOW });
  const receipt = await service.recordEntries({
    session,
    environment,
    auth: appendTok,
    entries: makeEntries('sqlc3'),
    nowMs: NOW,
  });
  assert.equal(receipt.entriesCount, 2);

  // Zero plaintext on disk + 0700/0600 permissions
  const persistedFilePath = hasOfficialSqlCipher ? adapter.dbPath : adapter.vaultFilePath;
  const rawDisk = (await readFile(persistedFilePath)).toString('latin1');
  assert.ok(!rawDisk.includes('SQLite format 3'));
  assert.ok(!rawDisk.includes('Salario Dominio R013'));
  assert.ok(!rawDisk.includes('450000'));
  assert.equal((await stat(adapter.accountDir)).mode & 0o777, 0o700);
  assert.equal((await stat(persistedFilePath)).mode & 0o777, 0o600);

  // 3. Overview, normalized history & FIN-01 state reconciliation
  const ovTok = await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW });
  const overview = await service.getAccountOverview({ session, environment, auth: ovTok, nowMs: NOW });
  assert.equal(overview.entryCount, 2);
  assert.equal(overview.totalsByCurrency.BRL, 324950);

  const histTok = await service.issueNativeAuthorization({ operation: VaultOperation.HISTORY, nowMs: NOW });
  const listed = await service.listAccountEntries({ session, environment, auth: histTok, nowMs: NOW });
  assert.equal(listed.entries.length, 2);
  assert.equal(listed.entries[0].entryId, 'sqlc3-salary-0001');
  assert.equal(listed.entries[0].amountCents, 450000);

  const recTok = await service.issueNativeAuthorization({ operation: VaultOperation.HISTORY, nowMs: NOW });
  const finState = await service.reconcileAccountState({
    session,
    environment,
    auth: recTok,
    openingCents: 100000,
    reservations: [{ id: 'res-tax-01', amountCents: 50000 }],
    nowMs: NOW,
  });
  assert.equal(finState.reconciled.openingCents, 100000);
  assert.equal(finState.reconciled.incomeCents, 450000);
  assert.equal(finState.reconciled.expenseCents, 125050);
  assert.equal(finState.reconciled.balanceCents, 424950);
  assert.equal(finState.reconciled.reservedCents, 50000);
  assert.equal(finState.reconciled.unreservedCents, 374950);

  // 4. Receipt recovery & integrity check
  const recOpTok = await service.issueNativeAuthorization({ operation: VaultOperation.RECOVER_RECEIPT, nowMs: NOW });
  const recRes = await service.recoverOperationReceipt({
    session,
    environment,
    auth: recOpTok,
    targetOperationId: receipt.operationId,
    nowMs: NOW,
  });
  assert.equal(recRes.found, true);

  const integ = await service.verifyVaultIntegrity({ session, environment, nowMs: NOW });
  assert.equal(integ.valid, true);

  // 5. Export + restore require step-up AND native auth
  const stepUp = makeStepUp();
  const expTok = await service.issueNativeAuthorization({ operation: VaultOperation.EXPORT, nowMs: NOW });
  const backup = await service.exportBackup({ session, environment, stepUp, auth: expTok, nowMs: NOW });
  assert.ok(!backup.bytes.toString('latin1').includes('Salario Dominio R013'));

  const rstTok = await service.issueNativeAuthorization({ operation: VaultOperation.RESTORE, nowMs: NOW });
  const restored = await service.restoreBackup({
    session,
    environment,
    stepUp,
    auth: rstTok,
    backupBytes: backup.bytes,
    nowMs: NOW,
  });
  assert.equal(restored.restored, true);

  // 6. Metadata-only audit events contain ZERO sensitive financial data
  assert.ok(auditEvents.length >= 6);
  const serializedAudit = JSON.stringify(auditEvents);
  assert.ok(!serializedAudit.includes('Salario'));
  assert.ok(!serializedAudit.includes('450000'));
  assert.ok(!serializedAudit.includes('324950'));

  // 7. Authorized wipe with step-up + dedicated WIPE native auth
  const wipeTok = await service.issueNativeAuthorization({ operation: VaultOperation.WIPE, nowMs: NOW });
  const wiped = await service.wipeAccountVault({ session, environment, stepUp, auth: wipeTok, nowMs: NOW });
  assert.equal(wiped.wiped, true);
  assert.equal(service.isLocked, true);
  assert.equal(existsSync(adapter.accountDir), false);
});

test('R01.3 negative & adversarial domain boundaries: locked/expired/risk/cancelled auto-lock, missing step-up, invalid auth & float rejection', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-3-neg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT, generateVaultKeyMaterial());

  const authority = new NativeOperationAuthority({
    platform: VaultPlatform.LINUX,
    attestor: new SyntheticTestAttestor(),
    productionMode: false,
  });
  t.after(() => authority.destroy());

  const sqlCipherAdapter = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT,
    keyProvider: kp,
    authority,
    platform: VaultPlatform.LINUX,
  });
  const session = makeSession();
  const environment = makeEnv(session);

  let adapter = sqlCipherAdapter;
  if (!hasOfficialSqlCipher) {
    const sqlSvc = new FinancialVaultDomainService({
      accountId: ACCT,
      vaultAdapter: sqlCipherAdapter,
      authority,
    });
    await assert.rejects(
      async () => sqlSvc.unlockAccount({
        session,
        environment,
        auth: await sqlSvc.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
        nowMs: NOW,
      }),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE
    );
    adapter = new AuthenticatedAeadVaultStore({
      rootDir: dir,
      accountId: ACCT,
      keyProvider: kp,
      authority,
      platform: VaultPlatform.LINUX,
    });
  }

  const service = new FinancialVaultDomainService({
    accountId: ACCT,
    vaultAdapter: adapter,
    authority,
  });

  // 1. Locked domain session rejects read/write BEFORE touching storage
  await assert.rejects(
    async () => service.getAccountOverview({
      session,
      environment,
      auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
      nowMs: NOW,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.VAULT_LOCKED
  );

  // Unlock cleanly
  await service.unlockAccount({
    session,
    environment,
    auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  assert.equal(service.isLocked, false);

  // 2. Float amountCents rejected fail-closed at domain boundary
  await assert.rejects(
    async () => service.recordEntries({
      session,
      environment,
      auth: await service.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: NOW }),
      entries: [{
        entryId: 'float-bad-0001', accountId: ACCT, amountCents: 10.5, currency: 'BRL',
        category: 'bad', description: 'Float rejected', occurredAtMs: NOW,
      }],
      nowMs: NOW,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_RECORD_PAYLOAD
  );

  // 3. Caller-declared nativeProofDigest rejected fail-closed (never swallowed)
  await assert.rejects(
    () => service.getAccountOverview({
      session,
      environment,
      auth: { operationId: 'op-forged-0001', accountId: ACCT, nativeProofDigest: 'a'.repeat(64) },
      nowMs: NOW,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.SELF_DECLARED_PROOF_FORBIDDEN
  );

  // 4. Export without step-up denied AND auto-locks session
  await assert.rejects(
    async () => service.exportBackup({
      session,
      environment,
      auth: await service.issueNativeAuthorization({ operation: VaultOperation.EXPORT, nowMs: NOW }),
      nowMs: NOW,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED
  );
  assert.equal(service.isLocked, true);

  // Re-unlock, then test expired session auto-lock
  await service.unlockAccount({
    session,
    environment,
    auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  await assert.rejects(
    async () => service.getAccountOverview({
      session: makeSession({ expiresAt: NOW - 1 }),
      environment,
      auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
      nowMs: NOW,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_EXPIRED
  );
  assert.equal(service.isLocked, true);

  // Re-unlock, then test compromised app integrity (CRITICAL risk) auto-locks
  await service.unlockAccount({
    session,
    environment,
    auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  await assert.rejects(
    async () => service.getAccountOverview({
      session,
      environment: makeEnv(session, { signals: { appIntegrity: 'FAILED' } }),
      auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
      nowMs: NOW,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );
  assert.equal(service.isLocked, true);

  // Re-unlock, then test AbortSignal cancellation auto-locks
  await service.unlockAccount({
    session,
    environment,
    auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    async () => service.getAccountOverview({
      session,
      environment,
      auth: await service.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
      nowMs: NOW,
      signal: ac.signal,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );
  assert.equal(service.isLocked, true);
});

test('R01.3 adapter portability & Secret Service: domain service works with AuthenticatedAeadVaultStore and real Linux Secret Service + SQLCipher 4.18.0', async t => {
  // Part A: AuthenticatedAeadVaultStore portability
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-3-aead-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT, generateVaultKeyMaterial());
  const authority = new NativeOperationAuthority({
    platform: VaultPlatform.LINUX,
    attestor: new SyntheticTestAttestor(),
    productionMode: false,
  });
  t.after(() => authority.destroy());

  const aeadStore = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT, keyProvider: kp, authority });
  const aeadService = new FinancialVaultDomainService({ accountId: ACCT, vaultAdapter: aeadStore, authority });
  const session = makeSession();
  const environment = makeEnv(session);

  await aeadService.unlockAccount({
    session,
    environment,
    auth: await aeadService.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: NOW }),
    nowMs: NOW,
  });
  await aeadService.recordEntries({
    session,
    environment,
    auth: await aeadService.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: NOW }),
    entries: makeEntries('aead3'),
    nowMs: NOW,
  });
  const fin = await aeadService.reconcileAccountState({
    session,
    environment,
    auth: await aeadService.issueNativeAuthorization({ operation: VaultOperation.HISTORY, nowMs: NOW }),
    nowMs: NOW,
  });
  assert.equal(fin.reconciled.balanceCents, 324950);

  // Part B: Real Linux Secret Service + SQLCipher 4.18.0 through FinancialVaultDomainService
  if (hasOfficialSqlCipher && process.platform === 'linux' && existsSync('/usr/bin/secret-tool') && existsSync('/usr/bin/dbus-run-session') && existsSync('/usr/bin/gnome-keyring-daemon')) {
    const isoDir = await mkdtemp(join(tmpdir(), 'negresco-r01-3-ss-'));
    t.after(() => rm(isoDir, { recursive: true, force: true }));
    const homeDir = join(isoDir, 'home');
    const runDir = join(isoDir, 'run');
    await mkdir(homeDir, { recursive: true, mode: 0o700 });
    await mkdir(runDir, { recursive: true, mode: 0o700 });

    const script = `
      import assert from 'node:assert/strict';
      import { mkdtempSync, rmSync } from 'node:fs';
      import { join } from 'node:path';
      import { tmpdir } from 'node:os';
      import { FinancialVaultDomainService } from './packages/app-core/src/vault-domain-service-v1.mjs';
      import { NativeOperationAuthority, VaultOperation, VaultPlatform } from './packages/security-core/src/native-vault-storage-contract-v1.mjs';
      import { KeyCustodyPresenceAttestor, LinuxSecretServiceKeyProvider, generateVaultKeyMaterial } from './packages/security-core/src/adapters/vault-key-providers-v1.mjs';
      import { SqlCipherNativeVaultAdapter } from './packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';

      const acct = 'acct-r01-3-cachyos-ss';
      const now = 1765368000000;
      const kp = new LinuxSecretServiceKeyProvider();
      const k = generateVaultKeyMaterial();
      kp.storeKey(acct, k); k.fill(0);
      const authority = new NativeOperationAuthority({
        platform: VaultPlatform.LINUX,
        attestor: new KeyCustodyPresenceAttestor({ keyProvider: kp }),
        productionMode: true,
      });
      const vdir = mkdtempSync(join(tmpdir(), 'ngf-r01-3-ss-v-'));
      try {
        const adapter = new SqlCipherNativeVaultAdapter({ rootDir: vdir, accountId: acct, keyProvider: kp, authority, platform: VaultPlatform.LINUX });
        const svc = new FinancialVaultDomainService({ accountId: acct, vaultAdapter: adapter, authority });
        const session = { authenticated: true, userId: 'u-ss-1', expiresAt: now + 600000 };
        const environment = { session, scopes: ['finance.read'], signals: {} };
        await svc.unlockAccount({ session, environment, auth: await svc.issueNativeAuthorization({ operation: VaultOperation.OVERVIEW, nowMs: now }), nowMs: now });
        await svc.recordEntries({
          session, environment,
          auth: await svc.issueNativeAuthorization({ operation: VaultOperation.APPEND, nowMs: now }),
          entries: [{ entryId: 'dom-ss-0001', accountId: acct, amountCents: 185000, currency: 'BRL', category: 'salary', description: 'R01.3 Domain SS', occurredAtMs: now }],
          nowMs: now,
        });
        const rec = await svc.reconcileAccountState({ session, environment, auth: await svc.issueNativeAuthorization({ operation: VaultOperation.HISTORY, nowMs: now }), nowMs: now });
        assert.equal(rec.reconciled.balanceCents, 185000);
      } finally {
        authority.destroy();
        kp.deleteKey(acct);
        rmSync(vdir, { recursive: true, force: true });
      }
      console.log('R01_3_DOMAIN_SQLCIPHER_SS_OK');
    `;
    const res = spawnSync(
      '/usr/bin/dbus-run-session',
      ['--', 'bash', '-c', 'printf "r01-3-ss" | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; node --input-type=module -e "$NGF_R01_3_SCRIPT"'],
      {
        encoding: 'utf8',
        timeout: 25_000,
        env: {
          ...process.env,
          HOME: homeDir,
          XDG_DATA_HOME: join(homeDir, '.local', 'share'),
          XDG_CONFIG_HOME: join(homeDir, '.config'),
          XDG_RUNTIME_DIR: runDir,
          NGF_R01_3_SCRIPT: script,
        },
      }
    );
    assert.equal(res.status, 0, `R01.3 Domain + SQLCipher + Secret Service failed: ${res.stderr}`);
    assert.match(res.stdout, /R01_3_DOMAIN_SQLCIPHER_SS_OK/);
  }
});
