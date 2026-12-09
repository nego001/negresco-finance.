import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  KeyPurpose,
  KeyState,
  OperationAuthorizationGuard,
  PLATFORM_SECURITY_PROFILES,
  VAULT_CONTRACT_SCHEMA_VERSION,
  VaultAuthMechanism,
  VaultErrorCode,
  VaultOperation,
  VaultPlatform,
  VaultStorageEngine,
  VaultStorageError,
  assertValidVaultAdapter,
  validateOperationAuthorization,
} from '../packages/security-core/src/native-vault-storage-contract-v1.mjs';
import {
  AndroidKeystoreBridgeDescriptor,
  EphemeralTestKeyProvider,
  LinuxSecretServiceKeyProvider,
  MacOsKeychainKeyProvider,
  WindowsDpapiCredentialProvider,
  generateVaultKeyMaterial,
} from '../packages/security-core/src/adapters/vault-key-providers-v1.mjs';
import {
  AuthenticatedAeadVaultStore,
  SqlCipherNativeVaultAdapter,
} from '../packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';

const ACCT_A = 'acct-synth-alpha-01';
const ACCT_B = 'acct-synth-beta-02';

function makeAuth({
  operationId = `op-${Math.random().toString(16).slice(2)}-${Date.now()}`,
  accountId = ACCT_A,
  operation = VaultOperation.OVERVIEW,
  platform = VaultPlatform.LINUX,
  authMechanism = VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY,
  nowMs = Date.now(),
  ttlMs = 30_000,
  singleUse = true,
  cancelled = false,
  extra = {},
} = {}) {
  const nativeProofDigest = createHash('sha256')
    .update(`${accountId}|${operationId}|${operation}|${nowMs}`)
    .digest('hex');
  return {
    schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
    operationId,
    accountId,
    operation,
    platform,
    authMechanism,
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
    singleUse,
    nativeProofDigest,
    cancelled,
    ...extra,
  };
}

function makeSyntheticEntries(accountId = ACCT_A, prefix = 'ent') {
  return [
    {
      entryId: `${prefix}-salary-0001`,
      accountId,
      amountCents: 450000,
      currency: 'BRL',
      category: 'income-synthetic',
      description: 'Salario Sintetico R01 Confidencial',
      occurredAtMs: 1765240000000,
    },
    {
      entryId: `${prefix}-rent-0002`,
      accountId,
      amountCents: -125050,
      currency: 'BRL',
      category: 'housing-synthetic',
      description: 'Aluguel Sintetico R01 Privado',
      occurredAtMs: 1765243600000,
    },
  ];
}

// =============================================================================
// 1. MULTIPLATFORM CONTRACT TESTS (Android, Linux, Windows, macOS)
// =============================================================================

test('R01.1 contract: all four platforms forbid plaintext fallback and reuse key-lifecycle constants', () => {
  assert.deepEqual(Object.keys(PLATFORM_SECURITY_PROFILES).sort(), ['android', 'linux', 'macos', 'windows']);
  for (const profile of Object.values(PLATFORM_SECURITY_PROFILES)) {
    assert.equal(profile.plaintextFallbackAllowed, false);
    assert.equal(profile.preferredStorageEngine, VaultStorageEngine.NATIVE_SQLCIPHER_4);
  }
  assert.equal(KeyPurpose.SQLCIPHER_PAGE, 'sqlcipher-page');
  assert.equal(KeyState.SEALED, 'SEALED');
});

test('R01.1 contract: negative authorization checks fail closed (secrets, replay, expiry, scope, cancel, synthetic-in-prod)', () => {
  const now = 1765240000000;
  const guard = new OperationAuthorizationGuard();

  // Forbidden secret field rejected
  assert.throws(
    () => validateOperationAuthorization(makeAuth({ nowMs: now, extra: { rawKey: 'deadbeef' } }), null, now),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.SECRET_FIELD_FORBIDDEN
  );

  // Non-single-use rejected
  assert.throws(
    () => validateOperationAuthorization(makeAuth({ nowMs: now, singleUse: false }), null, now),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );

  // Expired rejected
  assert.throws(
    () => validateOperationAuthorization(makeAuth({ nowMs: now - 60_000, ttlMs: 10_000 }), null, now),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_EXPIRED
  );

  // Cancelled rejected
  assert.throws(
    () => validateOperationAuthorization(makeAuth({ nowMs: now, cancelled: true }), null, now),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );

  // Account mismatch rejected
  assert.throws(
    () => validateOperationAuthorization(makeAuth({ nowMs: now, accountId: ACCT_A }), { accountId: ACCT_B }, now),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );

  // Operation mismatch rejected
  assert.throws(
    () => validateOperationAuthorization(
      makeAuth({ nowMs: now, operation: VaultOperation.OVERVIEW }),
      { operation: VaultOperation.APPEND },
      now
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_SCOPE_MISMATCH
  );

  // Synthetic test auth CANNOT authorize production / physical QA
  assert.throws(
    () => validateOperationAuthorization(
      makeAuth({ nowMs: now, authMechanism: VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY }),
      { requireProductionAuth: true },
      now
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );

  // Replay rejected
  const single = makeAuth({ operationId: 'op-single-use-1001', nowMs: now });
  guard.consume(single, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW }, { nowMs: now });
  assert.throws(
    () => guard.consume(single, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW }, { nowMs: now + 100 }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_REPLAYED
  );

  // Adapter allowing plaintext fallback rejected
  assert.throws(
    () => assertValidVaultAdapter({ capabilities: { plaintextFallbackAllowed: true } }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.PLAINTEXT_FALLBACK_FORBIDDEN
  );
});

// =============================================================================
// 2. PLATFORM KEY CUSTODY PROVIDERS (Linux, Windows, macOS, Android)
// =============================================================================

test('R01.1 key providers: Linux Secret Service fails closed without D-Bus and passes secrets via stdin only', () => {
  // Real fail-closed check when DBUS_SESSION_BUS_ADDRESS is absent
  const headless = new LinuxSecretServiceKeyProvider({ env: {} });
  assert.throws(
    () => headless.retrieveKey(ACCT_A),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.KEY_CUSTODY_UNAVAILABLE
  );

  // Contract check with stubbed runner verifying secret is NEVER in argv
  const key = generateVaultKeyMaterial();
  let capturedArgs = null;
  let capturedInput = null;
  const provider = new LinuxSecretServiceKeyProvider({
    binaryPath: '/usr/bin/secret-tool',
    platform: 'linux',
    env: { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus' },
    runner: (_bin, args, opts) => {
      capturedArgs = args;
      capturedInput = opts.input;
      if (args[0] === 'lookup') return { status: 0, stdout: `${key.toString('hex')}\n` };
      return { status: 0, stdout: '' };
    },
  });
  provider.storeKey(ACCT_A, key);
  assert.ok(!capturedArgs.join(' ').includes(key.toString('hex')), 'key hex must NEVER appear in argv');
  assert.equal(capturedInput.trim(), key.toString('hex'));
  const roundtrip = provider.retrieveKey(ACCT_A);
  assert.ok(roundtrip.equals(key));
  key.fill(0);
  roundtrip.fill(0);
});

test('R01.1 key providers: Windows DPAPI + Credential Manager fails closed outside win32 and enforces stdin/CurrentUser', () => {
  const wrongOs = new WindowsDpapiCredentialProvider({ platform: 'linux' });
  assert.throws(
    () => wrongOs.retrieveKey(ACCT_A),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.UNSUPPORTED_PLATFORM
  );

  const key = generateVaultKeyMaterial();
  let capturedArgs = null;
  let capturedInput = null;
  const winProvider = new WindowsDpapiCredentialProvider({
    platform: 'win32',
    runner: (_bin, args, opts) => {
      capturedArgs = args;
      capturedInput = opts.input;
      if (args.join(' ').includes('CredRead')) return { status: 0, stdout: key.toString('hex') };
      return { status: 0, stdout: '' };
    },
  });
  winProvider.storeKey(ACCT_A, key);
  const script = capturedArgs.join(' ');
  assert.match(script, /ProtectedData\]::Protect/);
  assert.match(script, /DataProtectionScope\]::CurrentUser/);
  assert.match(script, /CredWriteW/);
  assert.match(script, /\[Console\]::In\.ReadToEnd\(\)/);
  assert.match(script, /Array\]::Clear/);
  assert.ok(!script.includes(key.toString('hex')), 'key hex must NEVER appear in PowerShell argv');
  assert.equal(capturedInput, key.toString('hex'));
  const out = winProvider.retrieveKey(ACCT_A);
  assert.ok(out.equals(key));
  key.fill(0);
  out.fill(0);
});

test('R01.1 key providers: macOS Keychain fails closed outside darwin and uses security -i stdin batch mode', () => {
  const wrongOs = new MacOsKeychainKeyProvider({ platform: 'linux' });
  assert.throws(
    () => wrongOs.retrieveKey(ACCT_A),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.UNSUPPORTED_PLATFORM
  );

  const key = generateVaultKeyMaterial();
  let capturedArgs = null;
  let capturedInput = null;
  const macProvider = new MacOsKeychainKeyProvider({
    platform: 'darwin',
    runner: (_bin, args, opts) => {
      capturedArgs = args;
      capturedInput = opts.input;
      if (args[0] === 'find-generic-password') return { status: 0, stdout: `${key.toString('hex')}\n` };
      return { status: 0, stdout: '' };
    },
  });
  macProvider.storeKey(ACCT_A, key);
  assert.deepEqual(capturedArgs, ['-i']);
  assert.ok(!capturedArgs.join(' ').includes(key.toString('hex')), 'key hex must NEVER appear in macOS security argv');
  assert.match(capturedInput, /add-generic-password -U -s com\.negresco\.finance\.vault -a acct-synth-alpha-01 -w /);
  const out = macProvider.retrieveKey(ACCT_A);
  assert.ok(out.equals(key));
  key.fill(0);
  out.fill(0);
});

test('R01.1 Android promotion: Kotlin contract in src/main and SQLCipher adapter in src/debug preserve release isolation', () => {
  assert.equal(AndroidKeystoreBridgeDescriptor.jsKeyMaterialExposureForbidden, true);
  assert.equal(AndroidKeystoreBridgeDescriptor.plaintextFallbackAllowed, false);

  const mainContract = readFileSync(AndroidKeystoreBridgeDescriptor.kotlinContract, 'utf8');
  assert.match(mainContract, /internal interface NativeVaultStorageContractV1/);
  assert.match(mainContract, /fun validateFailClosed\(/);
  assert.match(mainContract, /ACCOUNT_ISOLATION_VIOLATION/);
  assert.match(mainContract, /AUTHORIZATION_REPLAYED/);
  assert.doesNotMatch(mainContract, /net\.zetetic|BiometricPrompt|openDatabase/);

  const debugAdapter = readFileSync(AndroidKeystoreBridgeDescriptor.kotlinDebugAdapter, 'utf8');
  assert.match(debugAdapter, /class AndroidSqlCipherVaultAdapterV1/);
  assert.match(debugAdapter, /import net\.zetetic\.database\.sqlcipher\.SQLiteDatabase/);
  assert.match(debugAdapter, /PRAGMA journal_mode = WAL;/);
  assert.match(debugAdapter, /PRAGMA synchronous = FULL;/);
  assert.match(debugAdapter, /PRAGMA cipher_integrity_check;/);
  assert.match(debugAdapter, /keyBytes\.fill\(0\)/);
  assert.match(debugAdapter, /beginTransactionNonExclusive\(\)/);
  assert.match(debugAdapter, /setTransactionSuccessful\(\)/);
  assert.match(debugAdapter, /endTransaction\(\)/);
});

// =============================================================================
// 3. SQLCIPHER ADAPTER FAIL-CLOSED VERIFICATION (NO PLAINTEXT SQLITE3 FALLBACK)
// =============================================================================

test('R01.1 SQLCipher adapter: fails closed when official sqlcipher binary is absent (never falls back to plaintext sqlite3)', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-sqlcipher-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT_A, generateVaultKeyMaterial());

  const adapter = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_A,
    keyProvider: kp,
    platform: VaultPlatform.LINUX,
    binaryPath: '/nonexistent/sqlcipher-binary',
  });
  assert.equal(adapter.probeOfficialSqlCipher().available, false);
  await assert.rejects(
    () => adapter.open(makeAuth({ operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE
  );

  // Verify SQLCipher invocation passes PRAGMA key via stdin (never argv) when binary is present
  let capturedInput = '';
  let capturedArgs = [];
  const fakeSqlCipher = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_A,
    keyProvider: kp,
    platform: VaultPlatform.LINUX,
    binaryPath: 'sqlcipher',
    runner: (_bin, args, opts) => {
      if (args[1] === 'PRAGMA cipher_version;') return { status: 0, stdout: '4.18.0 community\n' };
      capturedArgs = args;
      capturedInput = opts.input || '';
      return { status: 0, stdout: 'ok\n' };
    },
  });
  await fakeSqlCipher.open(makeAuth({ operation: VaultOperation.OVERVIEW }));
  assert.ok(!capturedArgs.join(' ').includes('PRAGMA key'), 'key must never appear in argv');
  assert.match(capturedInput, /PRAGMA key = "x'[0-9a-f]{64}'";/);
  assert.match(capturedInput, /PRAGMA cipher_compatibility = 4;/);
  assert.match(capturedInput, /PRAGMA journal_mode = WAL;/);
  assert.match(capturedInput, /PRAGMA cipher_integrity_check;/);
});

// =============================================================================
// 4. REAL NATIVE LINUX/CACHYOS EXECUTION (AuthenticatedAeadVaultStore — AES-256-GCM + HKDF-SHA256)
// =============================================================================

test('R01.1 native Linux execution: positive lifecycle, exact cent totals, 0700/0600 perms, zero plaintext on disk, backup/restore', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-native-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT_A, generateVaultKeyMaterial());

  const store = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_A, keyProvider: kp });
  const opened = await store.open(makeAuth({ operation: VaultOperation.OVERVIEW }));
  assert.equal(opened.opened, true);
  assert.equal(opened.storageEngine, VaultStorageEngine.AUTHENTICATED_AEAD_STORE_V1);

  const opId = 'op-append-synthetic-001';
  const receipt = await store.appendTransaction(
    makeAuth({ operationId: opId, operation: VaultOperation.APPEND }),
    makeSyntheticEntries(ACCT_A, 'e1')
  );
  assert.equal(receipt.entriesCount, 2);
  assert.equal(receipt.idempotentReplay, false);

  // Overview reconciles exact integer cents (450000 - 125050 = 324950)
  const ov = await store.getOverview(makeAuth({ operation: VaultOperation.OVERVIEW }));
  assert.equal(ov.entryCount, 2);
  assert.equal(ov.totalsByCurrency.BRL, 324950);

  // History and receipt recovery
  const hist = await store.getHistory(makeAuth({ operation: VaultOperation.HISTORY }));
  assert.equal(hist.entries.length, 2);
  const rec = await store.recoverReceipt(makeAuth({ operation: VaultOperation.RECOVER_RECEIPT }), opId);
  assert.equal(rec.found, true);
  assert.equal(rec.receipt.batchDigest, receipt.batchDigest);

  // POSIX permissions check on Linux/CachyOS (0700 dir, 0600 file)
  const dirStat = await stat(store.accountDir);
  const fileStat = await stat(store.vaultFilePath);
  assert.equal(dirStat.mode & 0o777, 0o700);
  assert.equal(fileStat.mode & 0o777, 0o600);
  const integ = await store.verifyIntegrity();
  assert.equal(integ.valid, true);
  assert.equal(integ.posixMode, '0600');

  // Verify ZERO plaintext leakage in raw encrypted vault file on disk
  const diskBytes = await readFile(store.vaultFilePath);
  const diskText = diskBytes.toString('latin1');
  assert.ok(!diskText.includes('Salario Sintetico'), 'plaintext description leaked to disk');
  assert.ok(!diskText.includes('Aluguel Sintetico'), 'plaintext description leaked to disk');
  assert.ok(!diskText.includes('e1-salary-0001'), 'plaintext entryId leaked to disk');
  assert.ok(!diskText.includes('450000'), 'plaintext amount leaked to disk');

  // Encrypted backup + lock + restore into fresh directory
  const backup = await store.exportEncryptedBackup(makeAuth({ operation: VaultOperation.EXPORT }));
  assert.ok(!backup.bytes.toString('latin1').includes('Salario Sintetico'));
  await store.lock();
  await assert.rejects(
    () => store.getOverview(makeAuth({ operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.VAULT_LOCKED
  );

  const restoreDir = await mkdtemp(join(tmpdir(), 'negresco-r01-restore-'));
  t.after(() => rm(restoreDir, { recursive: true, force: true }));
  const restored = new AuthenticatedAeadVaultStore({ rootDir: restoreDir, accountId: ACCT_A, keyProvider: kp });
  const rRes = await restored.restoreEncryptedBackup(makeAuth({ operation: VaultOperation.RESTORE }), backup.bytes);
  assert.equal(rRes.restored, true);
  assert.equal(rRes.entryCount, 2);
  const ov2 = await restored.getOverview(makeAuth({ operation: VaultOperation.OVERVIEW }));
  assert.equal(ov2.totalsByCurrency.BRL, 324950);
});

test('R01.1 native Linux execution: 1-bit corruption, unsafe permissions, cancellation rollback, concurrency, crash recovery & cross-account isolation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-adversarial-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT_A, generateVaultKeyMaterial());
  kp.storeKey(ACCT_B, generateVaultKeyMaterial());

  const storeA = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_A, keyProvider: kp });
  await storeA.open(makeAuth({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  const op1 = 'op-commit-before-fault-01';
  await storeA.appendTransaction(
    makeAuth({ operationId: op1, accountId: ACCT_A, operation: VaultOperation.APPEND }),
    makeSyntheticEntries(ACCT_A, 'base')
  );

  // 1. Mid-transaction cancellation (AbortSignal) rolls back cleanly with zero state mutation
  const ac = new AbortController();
  await assert.rejects(
    () => storeA.appendTransaction(
      makeAuth({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
      makeSyntheticEntries(ACCT_A, 'cancelled'),
      {
        signal: ac.signal,
        beforeCommitHook: async () => { ac.abort(); },
      }
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );
  const ovAfterCancel = await storeA.getOverview(makeAuth({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(ovAfterCancel.entryCount, 2);

  // 2. Real concurrency conflict on same accountId (O_EXCL lock)
  let releaseFirst;
  const firstEntered = new Promise(r => { releaseFirst = r; });
  let allowFirstFinish;
  const holdFirst = new Promise(r => { allowFirstFinish = r; });
  const tx1 = storeA.appendTransaction(
    makeAuth({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
    [{
      entryId: 'conc-entry-0001',
      accountId: ACCT_A,
      amountCents: 10000,
      currency: 'BRL',
      category: 'conc-test',
      description: 'Lancamento Concorrente 1',
      occurredAtMs: 1765249000000,
    }],
    {
      beforeCommitHook: async () => {
        releaseFirst();
        await holdFirst;
      },
    }
  );
  await firstEntered;
  await assert.rejects(
    () => storeA.appendTransaction(
      makeAuth({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
      [{
        entryId: 'conc-entry-0002',
        accountId: ACCT_A,
        amountCents: 20000,
        currency: 'BRL',
        category: 'conc-test',
        description: 'Lancamento Concorrente 2',
        occurredAtMs: 1765249100000,
      }]
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.CONCURRENCY_LOCK_CONFLICT
  );
  allowFirstFinish();
  await tx1;

  // 3. Crash / kill-restart recovery: orphan .tmp cleaned and receipt recovered by fresh store instance
  await writeFile(join(storeA.accountDir, 'vault.enc.99999.deadbeef.tmp'), Buffer.from('partial-crash-garbage'));
  const restartedA = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_A, keyProvider: kp });
  const reopen = await restartedA.open(makeAuth({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(reopen.orphansCleaned, 1);
  const recAfterRestart = await restartedA.recoverReceipt(
    makeAuth({ accountId: ACCT_A, operation: VaultOperation.RECOVER_RECEIPT }),
    op1
  );
  assert.equal(recAfterRestart.found, true);

  // 4. Cross-account isolation: backup of ACCT_A cannot restore into ACCT_B
  const backupA = await restartedA.exportEncryptedBackup(makeAuth({ accountId: ACCT_A, operation: VaultOperation.EXPORT }));
  const storeB = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_B, keyProvider: kp });
  await assert.rejects(
    () => storeB.restoreEncryptedBackup(makeAuth({ accountId: ACCT_B, operation: VaultOperation.RESTORE }), backupA.bytes),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );

  // 5. Unsafe file permissions (0644) detected fail-closed
  await chmod(restartedA.vaultFilePath, 0o644);
  await assert.rejects(
    () => restartedA.verifyIntegrity(),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  await chmod(restartedA.vaultFilePath, 0o600);

  // 6. 1-bit ciphertext corruption detected fail-closed
  const origBytes = await readFile(restartedA.vaultFilePath);
  const tampered = Buffer.from(origBytes);
  tampered[tampered.length - 1] ^= 0x01;
  await writeFile(restartedA.vaultFilePath, tampered);
  await assert.rejects(
    () => restartedA.verifyIntegrity(),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  await assert.rejects(
    () => restartedA.getOverview(makeAuth({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
});
