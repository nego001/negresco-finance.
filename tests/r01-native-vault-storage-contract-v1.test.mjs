import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  AuthorizationAssurance,
  KeyPurpose,
  KeyState,
  NativeOperationAuthority,
  PLATFORM_SECURITY_PROFILES,
  SyntheticTestAttestor,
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
  KeyCustodyPresenceAttestor,
  LinuxSecretServiceKeyProvider,
  MacOsKeychainKeyProvider,
  ProviderExecutionMode,
  WindowsDpapiCredentialProvider,
  generateVaultKeyMaterial,
  hexDecodeKeyStrict,
  hexEncodeToBuffer,
} from '../packages/security-core/src/adapters/vault-key-providers-v1.mjs';
import {
  AuthenticatedAeadVaultStore,
  SqlCipherNativeVaultAdapter,
  evaluateSqlCipherIntegrityResults,
  parseMarkedSqlCipherJson,
} from '../packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';

const ACCT_A = 'acct-synth-alpha-01';
const ACCT_B = 'acct-synth-beta-02';

function makeTestAuthority(platform = VaultPlatform.LINUX, opts = {}) {
  return new NativeOperationAuthority({
    platform,
    attestor: new SyntheticTestAttestor(),
    productionMode: false,
    ...opts,
  });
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
// 1. MULTIPLATFORM CONTRACT & NATIVE-BOUNDARY AUTHORITY (R01.2)
// =============================================================================

test('R01.2 contract: all four platforms forbid plaintext fallback and reject caller-declared proofs', async () => {
  assert.deepEqual(Object.keys(PLATFORM_SECURITY_PROFILES).sort(), ['android', 'linux', 'macos', 'windows']);
  for (const profile of Object.values(PLATFORM_SECURITY_PROFILES)) {
    assert.equal(profile.plaintextFallbackAllowed, false);
    assert.equal(profile.preferredStorageEngine, VaultStorageEngine.NATIVE_SQLCIPHER_4);
  }
  assert.equal(KeyPurpose.SQLCIPHER_PAGE, 'sqlcipher-page');
  assert.equal(KeyState.SEALED, 'SEALED');

  const now = 1765240000000;
  // Caller-declared nativeProofDigest and hardwareCryptoAuthenticated are explicitly forbidden
  for (const forbiddenField of [
    { nativeProofDigest: 'a'.repeat(64) },
    { hardwareCryptoAuthenticated: true },
    { verified: true },
    { biometricVerified: true },
  ]) {
    assert.throws(
      () => validateOperationAuthorization({
        schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
        operationId: 'op-self-declared-001',
        accountId: ACCT_A,
        operation: VaultOperation.OVERVIEW,
        platform: VaultPlatform.LINUX,
        authMechanism: VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY,
        issuedAtMs: now,
        expiresAtMs: now + 30_000,
        singleUse: true,
        cancelled: false,
        ...forbiddenField,
      }, null, now),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.SELF_DECLARED_PROOF_FORBIDDEN
    );
  }

  // Adapter allowing plaintext fallback rejected
  assert.throws(
    () => assertValidVaultAdapter({ capabilities: { plaintextFallbackAllowed: true } }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.PLAINTEXT_FALLBACK_FORBIDDEN
  );
});

test('R01.2 authority: enforces native-boundary HMAC, single-use, restart epoch, monotonic expiry & destructive assurance', async () => {
  const now = 1765240000000;
  let monoClock = 10_000;
  const authy = makeTestAuthority(VaultPlatform.LINUX, { monotonicNow: () => monoClock });

  // Synthetic attestor CANNOT back a production authority
  assert.throws(
    () => new NativeOperationAuthority({
      platform: VaultPlatform.LINUX,
      attestor: new SyntheticTestAttestor(),
      productionMode: true,
    }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );

  // Production desktop session-custody attestor allows OVERVIEW but DENIES destructive WIPE
  const sessionAttestor = {
    assurance: AuthorizationAssurance.OS_USER_SESSION_CUSTODY,
    authMechanism: VaultAuthMechanism.LINUX_SECRET_SERVICE_SESSION,
    async attest() { return { verified: true, assurance: AuthorizationAssurance.OS_USER_SESSION_CUSTODY }; },
  };
  const prodAuthy = new NativeOperationAuthority({
    platform: VaultPlatform.LINUX,
    attestor: sessionAttestor,
    productionMode: true,
  });
  const okRead = await prodAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW, nowMs: now });
  assert.equal(okRead.assurance, AuthorizationAssurance.OS_USER_SESSION_CUSTODY);
  await assert.rejects(
    () => prodAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.WIPE, nowMs: now }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED
  );
  prodAuthy.destroy();

  // Forged HMAC tag rejected
  const validTok = await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW, nowMs: now, ttlMs: 10_000 });
  const forged = { ...validTok, authorityTag: 'f'.repeat(64) };
  assert.throws(
    () => authy.verifyAndConsume(forged, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW, platform: VaultPlatform.LINUX }, { nowMs: now }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );

  // Scope mismatch rejected (without consuming? wait: scope check runs before consume)
  assert.throws(
    () => authy.verifyAndConsume(validTok, { accountId: ACCT_A, operation: VaultOperation.APPEND, platform: VaultPlatform.LINUX }, { nowMs: now }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_SCOPE_MISMATCH
  );

  // Single-use consume succeeds once, then replay denied
  const verified = authy.verifyAndConsume(validTok, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW, platform: VaultPlatform.LINUX }, { nowMs: now });
  assert.equal(verified.verified, true);
  assert.throws(
    () => authy.verifyAndConsume(validTok, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW, platform: VaultPlatform.LINUX }, { nowMs: now + 50 }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_REPLAYED
  );

  // Monotonic expiry catches wall-clock rollback
  const monoTok = await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW, nowMs: now, ttlMs: 5_000 });
  monoClock += 6_000;
  assert.throws(
    () => authy.verifyAndConsume(monoTok, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW, platform: VaultPlatform.LINUX }, { nowMs: now + 100 }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_EXPIRED
  );

  // Restart / fresh authority rejects pre-restart token with AUTHORIZATION_STALE_EPOCH
  const preRestartTok = await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW, nowMs: now });
  const restartedAuthy = makeTestAuthority(VaultPlatform.LINUX);
  assert.throws(
    () => restartedAuthy.verifyAndConsume(preRestartTok, { accountId: ACCT_A, operation: VaultOperation.OVERVIEW, platform: VaultPlatform.LINUX }, { nowMs: now }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_STALE_EPOCH
  );

  authy.destroy();
  restartedAuthy.destroy();
});

// =============================================================================
// 2. PLATFORM KEY CUSTODY PROVIDERS (Buffer-only + Simulation vs Native Mode)
// =============================================================================

test('R01.2 key providers: Buffer-only hex codec, simulation vs native mode labeling, and 4-OS boundaries', () => {
  const raw = generateVaultKeyMaterial();
  const hexBuf = hexEncodeToBuffer(raw);
  assert.equal(hexBuf.length, 64);
  const decoded = hexDecodeKeyStrict(hexBuf);
  assert.ok(decoded.equals(raw));
  hexBuf.fill(0);
  decoded.fill(0);

  // Linux fail-closed without D-Bus
  const headless = new LinuxSecretServiceKeyProvider({ env: {} });
  assert.equal(headless.executionMode, ProviderExecutionMode.NATIVE_OS_PROCESS);
  assert.throws(
    () => headless.retrieveKey(ACCT_A),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.KEY_CUSTODY_UNAVAILABLE
  );

  // Windows simulation explicitly labeled INJECTED_SIMULATION, uses OpenStandardInput/Output (no PS secret strings)
  const wrongWin = new WindowsDpapiCredentialProvider({ platform: 'linux' });
  assert.throws(
    () => wrongWin.retrieveKey(ACCT_A),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.UNSUPPORTED_PLATFORM
  );
  let winArgs = null;
  let winInput = null;
  const winSim = new WindowsDpapiCredentialProvider({
    platform: 'win32',
    runner: (_bin, args, opts) => {
      winArgs = args;
      winInput = Buffer.isBuffer(opts.input) ? Buffer.from(opts.input) : null;
      if (args.join(' ').includes('CredRead')) return { status: 0, stdout: hexEncodeToBuffer(raw) };
      return { status: 0, stdout: Buffer.alloc(0) };
    },
  });
  assert.equal(winSim.executionMode, ProviderExecutionMode.INJECTED_SIMULATION);
  winSim.storeKey(ACCT_A, raw);
  const storeScript = winArgs.join(' ');
  assert.match(storeScript, /OpenStandardInput\(\)/);
  assert.match(storeScript, /DataProtectionScope\]::CurrentUser/);
  assert.match(storeScript, /CredWriteW/);
  assert.ok(Buffer.isBuffer(winInput) && winInput.length === 64);
  winInput.fill(0);
  const winOut = winSim.retrieveKey(ACCT_A);
  const retrieveScript = winArgs.join(' ');
  assert.match(retrieveScript, /OpenStandardOutput\(\)/);
  assert.ok(winOut.equals(raw));
  winOut.fill(0);

  // KeyCustodyPresenceAttestor REJECTS simulated providers unless allowSimulation=true
  assert.throws(
    () => new KeyCustodyPresenceAttestor({ keyProvider: winSim }),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );

  // macOS simulation explicitly labeled INJECTED_SIMULATION and uses Buffer stdin
  const wrongMac = new MacOsKeychainKeyProvider({ platform: 'linux' });
  assert.throws(
    () => wrongMac.retrieveKey(ACCT_A),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.UNSUPPORTED_PLATFORM
  );
  let macArgs = null;
  let macInput = null;
  const macSim = new MacOsKeychainKeyProvider({
    platform: 'darwin',
    runner: (_bin, args, opts) => {
      macArgs = args;
      macInput = Buffer.isBuffer(opts.input) ? Buffer.from(opts.input) : null;
      if (args[0] === 'find-generic-password') return { status: 0, stdout: hexEncodeToBuffer(raw) };
      return { status: 0, stdout: Buffer.alloc(0) };
    },
  });
  assert.equal(macSim.executionMode, ProviderExecutionMode.INJECTED_SIMULATION);
  macSim.storeKey(ACCT_A, raw);
  assert.deepEqual(macArgs, ['-i']);
  assert.ok(Buffer.isBuffer(macInput) && macInput.toString('ascii').startsWith('add-generic-password -U -s com.negresco.finance.vault -a acct-synth-alpha-01 -w '));
  macInput.fill(0);
  const macOut = macSim.retrieveKey(ACCT_A);
  assert.ok(macOut.equals(raw));
  macOut.fill(0);
  raw.fill(0);
});

// =============================================================================
// 3. REAL NATIVE LINUX SECRET SERVICE EXECUTION (isolated dbus-run-session)
// =============================================================================

test('R01.2 native Linux Secret Service: real /usr/bin/secret-tool + gnome-keyring-daemon in isolated D-Bus session', {
  skip: !(process.platform === 'linux' && existsSync('/usr/bin/secret-tool') && existsSync('/usr/bin/dbus-run-session') && existsSync('/usr/bin/gnome-keyring-daemon')),
}, async t => {
  const isoDir = await mkdtemp(join(tmpdir(), 'negresco-r01-secretservice-'));
  t.after(() => rm(isoDir, { recursive: true, force: true }));
  const homeDir = join(isoDir, 'home');
  const runDir = join(isoDir, 'run');
  await mkdir(homeDir, { recursive: true, mode: 0o700 });
  await mkdir(runDir, { recursive: true, mode: 0o700 });

  // Run an isolated D-Bus + gnome-keyring-daemon session exercising the REAL LinuxSecretServiceKeyProvider
  // and KeyCustodyPresenceAttestor + AuthenticatedAeadVaultStore with zero plaintext on disk.
  const childScript = `
    import assert from 'node:assert/strict';
    import { mkdtempSync, rmSync } from 'node:fs';
    import { join } from 'node:path';
    import { tmpdir } from 'node:os';
    import {
      AuthorizationAssurance, NativeOperationAuthority, VaultOperation, VaultPlatform,
    } from './packages/security-core/src/native-vault-storage-contract-v1.mjs';
    import {
      KeyCustodyPresenceAttestor, LinuxSecretServiceKeyProvider, ProviderExecutionMode, generateVaultKeyMaterial,
    } from './packages/security-core/src/adapters/vault-key-providers-v1.mjs';
    import { AuthenticatedAeadVaultStore } from './packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';

    const acct = 'acct-cachyos-ss-01';
    const kp = new LinuxSecretServiceKeyProvider();
    assert.equal(kp.executionMode, ProviderExecutionMode.NATIVE_OS_PROCESS);
    const key = generateVaultKeyMaterial();
    kp.storeKey(acct, key);
    const fetched = kp.retrieveKey(acct);
    assert.ok(fetched.equals(key));
    key.fill(0);
    fetched.fill(0);

    const attestor = new KeyCustodyPresenceAttestor({ keyProvider: kp });
    assert.equal(attestor.assurance, AuthorizationAssurance.OS_USER_SESSION_CUSTODY);
    assert.equal(attestor.isProductionEvidence, true);
    const authority = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor, productionMode: true });

    const vaultDir = mkdtempSync(join(tmpdir(), 'ngf-ss-vault-'));
    try {
      const store = new AuthenticatedAeadVaultStore({ rootDir: vaultDir, accountId: acct, keyProvider: kp, authority });
      const openTok = await authority.issue({ accountId: acct, operation: VaultOperation.OVERVIEW });
      const opened = await store.open(openTok);
      assert.equal(opened.opened, true);
      const appendTok = await authority.issue({ accountId: acct, operation: VaultOperation.APPEND });
      await store.appendTransaction(appendTok, [{
        entryId: 'ss-real-entry-001', accountId: acct, amountCents: 99900, currency: 'BRL',
        category: 'native-ss', description: 'Real Secret Service Custody Entry', occurredAtMs: 1765240000000,
      }]);
      const ovTok = await authority.issue({ accountId: acct, operation: VaultOperation.OVERVIEW });
      const ov = await store.getOverview(ovTok);
      assert.equal(ov.totalsByCurrency.BRL, 99900);
    } finally {
      authority.destroy();
      kp.deleteKey(acct);
      rmSync(vaultDir, { recursive: true, force: true });
    }
    console.log('NATIVE_SECRET_SERVICE_OK');
  `;

  const res = spawnSync(
    '/usr/bin/dbus-run-session',
    [
      '--',
      'bash',
      '-c',
      'printf "r01-2-isolated-unlock" | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; node --input-type=module -e "$NGF_SS_SCRIPT"',
    ],
    {
      encoding: 'utf8',
      timeout: 20_000,
      env: {
        ...process.env,
        HOME: homeDir,
        XDG_DATA_HOME: join(homeDir, '.local', 'share'),
        XDG_CONFIG_HOME: join(homeDir, '.config'),
        XDG_RUNTIME_DIR: runDir,
        NGF_SS_SCRIPT: childScript,
      },
    }
  );
  assert.equal(res.status, 0, `Isolated Secret Service test failed: ${res.stderr}`);
  assert.match(res.stdout, /NATIVE_SECRET_SERVICE_OK/);
});

// =============================================================================
// 4. SQLCIPHER HARDENING: INTEGRITY, JSON, CANCELLATION, BACKUP/RESTORE, WIPE
// =============================================================================

test('R01.2 SQLCipher hardening: strict cipher_integrity_check + marked JSON parser + cancellation + staging restore + wipe', async t => {
  // 1. Marked JSON parser ignores preceding PRAGMA output ("wal") and fails closed on corruption
  assert.deepEqual(
    parseMarkedSqlCipherJson('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[{"cnt":2}]\n__NGF_SQLCIPHER_JSON_END__\n'),
    [{ cnt: 2 }]
  );
  assert.deepEqual(
    parseMarkedSqlCipherJson('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n\n__NGF_SQLCIPHER_JSON_END__\n'),
    []
  );
  assert.throws(
    () => parseMarkedSqlCipherJson('wal\n[{"cnt":2}]'),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  assert.throws(
    () => parseMarkedSqlCipherJson('__NGF_SQLCIPHER_JSON_BEGIN__\n{broken\n__NGF_SQLCIPHER_JSON_END__'),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );

  // 2. Strict cipher_integrity_check (0 rows) AND integrity_check ("ok")
  assert.equal(evaluateSqlCipherIntegrityResults([], [{ integrity_check: 'ok' }]).valid, true);
  // Even if SQLite integrity_check says ok, ANY row from cipher_integrity_check MUST fail
  assert.equal(
    evaluateSqlCipherIntegrityResults([{ cipher_integrity_check: 'HMAC verification failed for page 2' }], [{ integrity_check: 'ok' }]).valid,
    false
  );
  assert.equal(evaluateSqlCipherIntegrityResults([], [{ integrity_check: 'row 1 missing from index' }]).valid, false);
  assert.equal(evaluateSqlCipherIntegrityResults([], []).valid, false);

  // 3. Fail-closed when official sqlcipher binary is absent
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-sqlcipher-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT_A, generateVaultKeyMaterial());
  const authy = makeTestAuthority(VaultPlatform.LINUX);
  t.after(() => authy.destroy());

  const missingBin = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_A,
    keyProvider: kp,
    authority: authy,
    platform: VaultPlatform.LINUX,
    binaryPath: '/nonexistent/sqlcipher-binary',
  });
  assert.equal(missingBin.probeOfficialSqlCipher().available, false);
  await assert.rejects(
    async () => missingBin.open(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE
  );

  // 4. Simulated runner: verify Buffer stdin (key never in argv), WAL export via sqlcipher_export,
  //    isolated staging restore with rollback, cancellation via AbortSignal, and dedicated WIPE authorization
  const capturedInputs = [];
  let simMode = 'ok';
  let postSwapFail = false;
  const simAdapter = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_A,
    keyProvider: kp,
    authority: authy,
    platform: VaultPlatform.LINUX,
    binaryPath: 'sqlcipher',
    runner: (_bin, args, opts) => {
      if (args[1] === 'PRAGMA cipher_version;') return { status: 0, stdout: '4.18.0 community\n' };
      assert.ok(!args.join(' ').includes('PRAGMA key'), 'key must NEVER appear in argv');
      assert.ok(Buffer.isBuffer(opts.input), 'SQLCipher stdin must be a Buffer');
      const text = opts.input.toString('utf8');
      capturedInputs.push(text);
      const dbTarget = args[0];
      if (text.includes("SELECT sqlcipher_export('backup');")) {
        const m = text.match(/ATTACH DATABASE '([^']+)' AS backup KEY/);
        assert.ok(m, 'ATTACH DATABASE staging path must be present');
        writeFileSync(m[1], Buffer.from('SIM_SQLCIPHER_EXPORTED_BACKUP'), { mode: 0o600 });
        return { status: 0, stdout: Buffer.from('wal\n') };
      }
      if (text.includes('CREATE TABLE IF NOT EXISTS')) {
        return { status: 0, stdout: Buffer.from('wal\n') };
      }
      if (text.includes('PRAGMA cipher_integrity_check;')) {
        if (simMode === 'corrupt-stage' && dbTarget.includes('restore-stage-')) {
          return { status: 0, stdout: Buffer.from('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[{"cipher_integrity_check":"HMAC mismatch page 1"}]\n__NGF_SQLCIPHER_JSON_END__\n') };
        }
        if (postSwapFail && dbTarget === simAdapter.dbPath) {
          return { status: 0, stdout: Buffer.from('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[{"cipher_integrity_check":"post-swap fault"}]\n__NGF_SQLCIPHER_JSON_END__\n') };
        }
        return { status: 0, stdout: Buffer.from('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n\n__NGF_SQLCIPHER_JSON_END__\n') };
      }
      if (text.includes('PRAGMA integrity_check;')) {
        return { status: 0, stdout: Buffer.from('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[{"integrity_check":"ok"}]\n__NGF_SQLCIPHER_JSON_END__\n') };
      }
      if (text.includes("FROM sqlite_master WHERE type='table'")) {
        return { status: 0, stdout: Buffer.from('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[{"name":"ledger_entries"},{"name":"operation_receipts"}]\n__NGF_SQLCIPHER_JSON_END__\n') };
      }
      if (text.includes('WHERE account_id !=')) {
        const cnt = simMode === 'foreign-stage' ? 1 : 0;
        return { status: 0, stdout: Buffer.from(`wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[{"cnt":${cnt}}]\n__NGF_SQLCIPHER_JSON_END__\n`) };
      }
      return { status: 0, stdout: Buffer.from('wal\n__NGF_SQLCIPHER_JSON_BEGIN__\n[]\n__NGF_SQLCIPHER_JSON_END__\n') };
    },
  });
  assert.equal(simAdapter.capabilities.sqlCipherExecutionMode, ProviderExecutionMode.INJECTED_SIMULATION);

  // Pre-create private db file for simulated open chmod/stat checks
  await mkdir(simAdapter.accountDir, { recursive: true, mode: 0o700 });
  const liveSentinel = Buffer.from('LIVE_SQLCIPHER_DB_BEFORE_RESTORE');
  await writeFile(simAdapter.dbPath, liveSentinel, { mode: 0o600 });

  await simAdapter.open(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.ok(capturedInputs.some(s => /PRAGMA key = "x'[0-9a-f]{64}'";/.test(s)));
  assert.ok(capturedInputs.some(s => s.includes('PRAGMA cipher_integrity_check;')));
  assert.ok(capturedInputs.some(s => s.includes('PRAGMA integrity_check;')));

  // WAL-consistent encrypted backup via PRAGMA wal_checkpoint(TRUNCATE) + sqlcipher_export
  const simBackup = await simAdapter.exportEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.EXPORT }));
  assert.ok(capturedInputs.some(s => s.includes('PRAGMA wal_checkpoint(TRUNCATE);') && s.includes("SELECT sqlcipher_export('backup');")));
  assert.ok(simBackup.bytes.equals(Buffer.from('SIM_SQLCIPHER_EXPORTED_BACKUP')));

  // Corrupted staged backup rejected BEFORE touching live DB
  simMode = 'corrupt-stage';
  await assert.rejects(
    async () => simAdapter.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }), Buffer.from('BAD_BACKUP')),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  assert.ok((await readFile(simAdapter.dbPath)).equals(liveSentinel), 'live DB must stay untouched when staging fails');

  // Foreign-account staged backup rejected BEFORE touching live DB
  simMode = 'foreign-stage';
  await assert.rejects(
    async () => simAdapter.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }), Buffer.from('FOREIGN_BACKUP')),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );
  assert.ok((await readFile(simAdapter.dbPath)).equals(liveSentinel), 'live DB must stay untouched on cross-account backup');

  // Post-swap integrity fault triggers automatic rollback to original live DB
  simMode = 'ok';
  postSwapFail = true;
  await assert.rejects(
    async () => simAdapter.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }), Buffer.from('POST_SWAP_FAULT_BACKUP')),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  postSwapFail = false;
  assert.ok((await readFile(simAdapter.dbPath)).equals(liveSentinel), 'rollback must restore original live DB on post-swap fault');

  // AbortSignal cancellation before SQLCipher execution
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    async () => simAdapter.getOverview(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }),
      { signal: ac.signal }
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );

  // Wipe requires dedicated WIPE authorization (OVERVIEW token denied)
  await assert.rejects(
    async () => simAdapter.wipe(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_SCOPE_MISMATCH
  );
  const wiped = await simAdapter.wipe(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.WIPE }));
  assert.equal(wiped.wiped, true);
});

// =============================================================================
// 5. REAL NATIVE LINUX/CACHYOS AEAD STORE: STAGING RESTORE, WIPE, PERMS, ADVERSARIAL
// =============================================================================

test('R01.2 native Linux execution: staging backup/restore with rollback, authorized wipe, strict perms & adversarial cases', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-native-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT_A, generateVaultKeyMaterial());
  kp.storeKey(ACCT_B, generateVaultKeyMaterial());

  const authy = makeTestAuthority(VaultPlatform.LINUX);
  t.after(() => authy.destroy());

  const storeA = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_A, keyProvider: kp, authority: authy });
  await storeA.open(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));

  const appendTok = await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND });
  const receipt = await storeA.appendTransaction(appendTok, makeSyntheticEntries(ACCT_A, 'e1'));
  assert.equal(receipt.entriesCount, 2);

  // Zero plaintext on disk + 0700/0600 permissions
  const diskText = (await readFile(storeA.vaultFilePath)).toString('latin1');
  assert.ok(!diskText.includes('Salario Sintetico'));
  assert.ok(!diskText.includes('450000'));
  assert.equal((await stat(storeA.accountDir)).mode & 0o777, 0o700);
  assert.equal((await stat(storeA.vaultFilePath)).mode & 0o777, 0o600);

  // Export valid backup
  const backup = await storeA.exportEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.EXPORT }));
  assert.ok(!backup.bytes.toString('latin1').includes('Salario Sintetico'));

  // 1. Corrupted backup rejected in staging WITHOUT modifying existing live vault!
  const tamperedBackup = Buffer.from(backup.bytes);
  tamperedBackup[tamperedBackup.length - 1] ^= 0x01;
  await assert.rejects(
    async () => storeA.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }), tamperedBackup),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  const ovAfterBadRestore = await storeA.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(ovAfterBadRestore.totalsByCurrency.BRL, 324950);

  // 2. Restore cancelled in beforeSwapHook leaves live vault intact and cleans staging dir
  const cancelRestore = new AbortController();
  await assert.rejects(
    async () => storeA.restoreEncryptedBackup(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }),
      backup.bytes,
      { signal: cancelRestore.signal, beforeSwapHook: async () => { cancelRestore.abort(); } }
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );
  const ovAfterCancelRestore = await storeA.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(ovAfterCancelRestore.totalsByCurrency.BRL, 324950);

  // 3. Cross-account isolation: ACCT_A backup cannot restore into ACCT_B
  const storeB = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_B, keyProvider: kp, authority: authy });
  await assert.rejects(
    async () => storeB.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_B, operation: VaultOperation.RESTORE }), backup.bytes),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );

  // 4. Unsafe permissions (0644 on file, 0755 on dir) fail closed with INSECURE_FILESYSTEM_STATE
  await chmod(storeA.vaultFilePath, 0o644);
  await assert.rejects(
    () => storeA.verifyIntegrity(),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INSECURE_FILESYSTEM_STATE
  );
  await chmod(storeA.vaultFilePath, 0o600);
  await chmod(storeA.accountDir, 0o755);
  await assert.rejects(
    () => storeA.verifyIntegrity(),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INSECURE_FILESYSTEM_STATE
  );
  await chmod(storeA.accountDir, 0o700);

  // 5. Mid-transaction cancellation rolls back cleanly
  const acTx = new AbortController();
  await assert.rejects(
    async () => storeA.appendTransaction(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
      makeSyntheticEntries(ACCT_A, 'cancelled'),
      { signal: acTx.signal, beforeCommitHook: async () => { acTx.abort(); } }
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );
  const ovAfterCancelTx = await storeA.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(ovAfterCancelTx.entryCount, 2);

  // 6. Real concurrency conflict (O_EXCL)
  let entered;
  const enteredP = new Promise(r => { entered = r; });
  let release;
  const releaseP = new Promise(r => { release = r; });
  const tx1 = storeA.appendTransaction(
    await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
    [{
      entryId: 'conc-r01-2-001', accountId: ACCT_A, amountCents: 10000, currency: 'BRL',
      category: 'conc', description: 'Concorrente 1', occurredAtMs: 1765249000000,
    }],
    { beforeCommitHook: async () => { entered(); await releaseP; } }
  );
  await enteredP;
  await assert.rejects(
    async () => storeA.appendTransaction(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
      [{
        entryId: 'conc-r01-2-002', accountId: ACCT_A, amountCents: 20000, currency: 'BRL',
        category: 'conc', description: 'Concorrente 2', occurredAtMs: 1765249100000,
      }]
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.CONCURRENCY_LOCK_CONFLICT
  );
  release();
  await tx1;

  // 7. Crash orphan cleanup + receipt recovery across restart (new authority rejects old token)
  await writeFile(join(storeA.accountDir, 'vault.enc.99999.deadbeef.tmp'), Buffer.from('partial-crash'));
  const preRestartTok = await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW });
  const restartedAuthy = makeTestAuthority(VaultPlatform.LINUX);
  t.after(() => restartedAuthy.destroy());
  const restartedA = new AuthenticatedAeadVaultStore({ rootDir: dir, accountId: ACCT_A, keyProvider: kp, authority: restartedAuthy });
  await assert.rejects(
    () => restartedA.open(preRestartTok),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_STALE_EPOCH
  );
  const reopened = await restartedA.open(await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(reopened.orphansCleaned, 1);
  const rec = await restartedA.recoverReceipt(
    await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.RECOVER_RECEIPT }),
    receipt.operationId
  );
  assert.equal(rec.found, true);

  // 8. Wipe requires dedicated WIPE authorization
  await assert.rejects(
    () => restartedA.wipe(null),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INVALID_AUTHORIZATION
  );
  await assert.rejects(
    async () => restartedA.wipe(await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_SCOPE_MISMATCH
  );
  const wipeRes = await restartedA.wipe(await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.WIPE }));
  assert.equal(wipeRes.wiped, true);
  assert.equal(existsSync(restartedA.accountDir), false);
});

// =============================================================================
// 6. ANDROID KOTLIN PROMOTION CONTRACT (R01.2)
// =============================================================================

test('R01.2 Android promotion: native authority in src/main, SQLCipher + BiometricPrompt authorizer in src/debug, release isolation intact', () => {
  assert.equal(AndroidKeystoreBridgeDescriptor.jsKeyMaterialExposureForbidden, true);
  assert.equal(AndroidKeystoreBridgeDescriptor.plaintextFallbackAllowed, false);

  const mainContract = readFileSync(AndroidKeystoreBridgeDescriptor.kotlinContract, 'utf8');
  assert.match(mainContract, /internal interface NativeVaultStorageContractV1/);
  assert.match(mainContract, /internal class NativeOperationAuthorityV1/);
  assert.match(mainContract, /data class VerifiedOperationGrant/);
  assert.match(mainContract, /AUTHORIZATION_STALE_EPOCH/);
  assert.match(mainContract, /DESTRUCTIVE_AUTHORIZATION_REQUIRED/);
  assert.match(mainContract, /WIPE\("wipe", true\)/);
  assert.doesNotMatch(mainContract, /val\s+hardwareCryptoAuthenticated/);
  assert.doesNotMatch(mainContract, /net\.zetetic|BiometricPrompt|openDatabase/);

  const debugAdapter = readFileSync(AndroidKeystoreBridgeDescriptor.kotlinDebugAdapter, 'utf8');
  assert.match(debugAdapter, /class AndroidSqlCipherVaultAdapterV1/);
  assert.match(debugAdapter, /authority\.verifyAndConsume/);
  assert.match(debugAdapter, /PRAGMA wal_checkpoint\(TRUNCATE\);/);
  assert.match(debugAdapter, /SELECT sqlcipher_export\('backup'\);/);
  assert.match(debugAdapter, /PRAGMA cipher_integrity_check;/);
  assert.match(debugAdapter, /PRAGMA integrity_check;/);
  assert.match(debugAdapter, /override fun wipe\(/);
  assert.match(debugAdapter, /keyBytes\.fill\(0\)/);

  const debugAuthorizer = readFileSync(AndroidKeystoreBridgeDescriptor.kotlinDebugAuthorizer, 'utf8');
  assert.match(debugAuthorizer, /class AndroidKeystoreOperationAuthorizerV1/);
  assert.match(debugAuthorizer, /BIOMETRIC_STRONG/);
  assert.match(debugAuthorizer, /AUTH_BIOMETRIC_STRONG/);
  assert.match(debugAuthorizer, /BiometricPrompt\.CryptoObject/);
  assert.match(debugAuthorizer, /authedCipher\.doFinal/);
  assert.match(debugAuthorizer, /authority\.issueVerifiedGrant/);
  assert.match(debugAuthorizer, /unwrappedKey\?\.fill\(0\)/);
});

// =============================================================================
// 7. REAL NATIVE SQLCIPHER 4 EXECUTION (runs automatically when official sqlcipher is installed)
// =============================================================================

const hasOfficialSqlCipher = (() => {
  const r = spawnSync('sqlcipher', [':memory:', 'PRAGMA cipher_version;'], { encoding: 'utf8', timeout: 3000 });
  return !r.error && r.status === 0 && /^4\.\d+/.test((r.stdout || '').trim());
})();

test('R01.2 native SQLCipher 4 execution (runs full native lifecycle when official sqlcipher is installed; fail-closed probe otherwise)', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'negresco-r01-real-sqlcipher-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = new EphemeralTestKeyProvider();
  t.after(() => kp.clearAll());
  kp.storeKey(ACCT_A, generateVaultKeyMaterial());
  const authy = makeTestAuthority(VaultPlatform.LINUX);
  t.after(() => authy.destroy());

  const adapter = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_A,
    keyProvider: kp,
    authority: authy,
    platform: VaultPlatform.LINUX,
  });
  assert.equal(adapter.capabilities.sqlCipherExecutionMode, ProviderExecutionMode.NATIVE_OS_PROCESS);
  if (!hasOfficialSqlCipher) {
    // Host does not have official sqlcipher installed yet: verify strict fail-closed (never plaintext sqlite3).
    assert.equal(adapter.probeOfficialSqlCipher().available, false);
    await assert.rejects(
      async () => adapter.open(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW })),
      err => err instanceof VaultStorageError && err.code === VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE
    );
    return;
  }
  // 1. Open, encrypted write/read & zero plaintext on disk
  await adapter.open(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  const tx = await adapter.appendTransaction(
    await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
    makeSyntheticEntries(ACCT_A, 'sqlc')
  );
  const ov = await adapter.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(ov.entryCount, 2);
  assert.equal(ov.totalsByCurrency.BRL, 324950);
  const hist = await adapter.getHistory(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.HISTORY }));
  assert.equal(hist.entries.length, 2);

  for (const p of [adapter.dbPath, `${adapter.dbPath}-wal`]) {
    if (!existsSync(p)) continue;
    const rawText = (await readFile(p)).toString('latin1');
    assert.ok(!rawText.includes('SQLite format 3'), `plaintext SQLite header leaked in ${p}`);
    assert.ok(!rawText.includes('Salario Sintetico'), `plaintext description leaked in ${p}`);
    assert.ok(!rawText.includes('Aluguel Sintetico'), `plaintext description leaked in ${p}`);
    assert.ok(!rawText.includes('450000'), `plaintext amount leaked in ${p}`);
  }

  // 2. Strict POSIX 0700/0600 permissions on DB and -wal/-shm sidecars + unsafe 0644 fail-closed
  assert.equal((await stat(adapter.accountDir)).mode & 0o777, 0o700);
  assert.equal((await stat(adapter.dbPath)).mode & 0o777, 0o600);
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${adapter.dbPath}${suffix}`;
    if (existsSync(sidecar)) {
      assert.equal((await stat(sidecar)).mode & 0o777, 0o600, `sidecar ${suffix} must be 0600`);
    }
  }
  const integ = await adapter.verifyIntegrity();
  assert.equal(integ.valid, true);
  assert.equal(integ.posixMode, '0600');

  await chmod(adapter.dbPath, 0o644);
  await assert.rejects(
    () => adapter.verifyIntegrity(),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INSECURE_FILESYSTEM_STATE
  );
  await chmod(adapter.dbPath, 0o600);

  // 3. WAL-consistent exportEncryptedBackup + staging restore (corrupted, foreign-account, cancelled rollback, positive restore)
  const backup = await adapter.exportEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.EXPORT }));
  assert.ok(!backup.bytes.toString('latin1').includes('SQLite format 3'));
  assert.ok(!backup.bytes.toString('latin1').includes('Salario Sintetico'));

  // Append an extra entry so positive restore can prove state rollback to exact backup snapshot
  await adapter.appendTransaction(
    await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
    [{
      entryId: 'sqlc-extra-0003',
      accountId: ACCT_A,
      amountCents: 100000,
      currency: 'BRL',
      category: 'bonus-synthetic',
      description: 'Extra Depois Do Backup',
      occurredAtMs: 1765249900000,
    }]
  );
  const ovWithExtra = await adapter.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal(ovWithExtra.totalsByCurrency.BRL, 424950);

  // Corrupted backup rejected in staging WITHOUT modifying live DB
  const badBackup = Buffer.from(backup.bytes);
  badBackup[badBackup.length - 1] ^= 0x01;
  await assert.rejects(
    async () => adapter.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }), badBackup),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED
  );
  assert.equal((await adapter.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }))).totalsByCurrency.BRL, 424950);

  // Foreign-account backup rejected in staging even if same key is injected (cross-account isolation)
  const keyA = kp.retrieveKey(ACCT_A);
  kp.storeKey(ACCT_B, keyA);
  keyA.fill(0);
  const adapterB = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_B,
    keyProvider: kp,
    authority: authy,
    platform: VaultPlatform.LINUX,
  });
  await assert.rejects(
    async () => adapterB.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_B, operation: VaultOperation.RESTORE }), backup.bytes),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION
  );

  // Cancelled restore in beforeSwapHook leaves live DB untouched
  const cancelRestore = new AbortController();
  await assert.rejects(
    async () => adapter.restoreEncryptedBackup(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }),
      backup.bytes,
      { signal: cancelRestore.signal, beforeSwapHook: async () => { cancelRestore.abort(); } }
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );
  assert.equal((await adapter.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }))).totalsByCurrency.BRL, 424950);

  // Positive restore atomically restores the exact earlier backup snapshot (324950)
  const restored = await adapter.restoreEncryptedBackup(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.RESTORE }), backup.bytes);
  assert.equal(restored.restored, true);
  assert.equal((await adapter.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }))).totalsByCurrency.BRL, 324950);

  // 4. Concurrency lock conflict, AbortSignal cancellation & restart recovery
  await writeFile(adapter.lockFilePath, JSON.stringify({ pid: process.pid, ts: Date.now() }), { mode: 0o600 });
  await assert.rejects(
    async () => adapter.appendTransaction(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
      [{
        entryId: 'sqlc-lock-conflict-1', accountId: ACCT_A, amountCents: 100, currency: 'BRL',
        category: 'conc', description: 'Lock Conflict', occurredAtMs: 1765250000000,
      }]
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.CONCURRENCY_LOCK_CONFLICT
  );
  await rm(adapter.lockFilePath, { force: true });

  const abortTx = new AbortController();
  abortTx.abort();
  await assert.rejects(
    async () => adapter.appendTransaction(
      await authy.issue({ accountId: ACCT_A, operation: VaultOperation.APPEND }),
      [{
        entryId: 'sqlc-cancel-0001', accountId: ACCT_A, amountCents: 500, currency: 'BRL',
        category: 'cancel', description: 'Cancelado', occurredAtMs: 1765250100000,
      }],
      { signal: abortTx.signal }
    ),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_CANCELLED
  );
  assert.equal((await adapter.getOverview(await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }))).entryCount, 2);

  // Simulate process restart: new authority rejects pre-restart token, fresh adapter recovers receipt
  const staleTok = await authy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW });
  const restartedAuthy = makeTestAuthority(VaultPlatform.LINUX);
  t.after(() => restartedAuthy.destroy());
  const restartedAdapter = new SqlCipherNativeVaultAdapter({
    rootDir: dir,
    accountId: ACCT_A,
    keyProvider: kp,
    authority: restartedAuthy,
    platform: VaultPlatform.LINUX,
  });
  await assert.rejects(
    () => restartedAdapter.open(staleTok),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.AUTHORIZATION_STALE_EPOCH
  );
  await restartedAdapter.open(await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW }));
  assert.equal((await restartedAdapter.verifyIntegrity()).valid, true);
  const rec = await restartedAdapter.recoverReceipt(
    await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.RECOVER_RECEIPT }),
    tx.operationId
  );
  assert.equal(rec.found, true);

  // Dedicated WIPE authorization
  await assert.rejects(
    async () => restartedAdapter.wipe(await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.OVERVIEW })),
    err => err instanceof VaultStorageError && err.code === VaultErrorCode.OPERATION_SCOPE_MISMATCH
  );
  const wiped = await restartedAdapter.wipe(await restartedAuthy.issue({ accountId: ACCT_A, operation: VaultOperation.WIPE }));
  assert.equal(wiped.wiped, true);
  assert.equal(existsSync(restartedAdapter.accountDir), false);
});

test('R01.2 native SQLCipher 4 + Linux Secret Service integration (real sqlcipher + secret-tool + gnome-keyring-daemon)', {
  skip: !(hasOfficialSqlCipher && process.platform === 'linux' && existsSync('/usr/bin/secret-tool') && existsSync('/usr/bin/dbus-run-session') && existsSync('/usr/bin/gnome-keyring-daemon')),
}, async t => {
  const isoDir = await mkdtemp(join(tmpdir(), 'negresco-r01-sqlcipher-ss-'));
  t.after(() => rm(isoDir, { recursive: true, force: true }));
  const homeDir = join(isoDir, 'home');
  const runDir = join(isoDir, 'run');
  await mkdir(homeDir, { recursive: true, mode: 0o700 });
  await mkdir(runDir, { recursive: true, mode: 0o700 });

  const childScript = `
    import assert from 'node:assert/strict';
    import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
    import { join } from 'node:path';
    import { tmpdir } from 'node:os';
    import {
      AuthorizationAssurance, NativeOperationAuthority, VaultOperation, VaultPlatform,
    } from './packages/security-core/src/native-vault-storage-contract-v1.mjs';
    import {
      KeyCustodyPresenceAttestor, LinuxSecretServiceKeyProvider, ProviderExecutionMode, generateVaultKeyMaterial,
    } from './packages/security-core/src/adapters/vault-key-providers-v1.mjs';
    import { SqlCipherNativeVaultAdapter } from './packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs';

    const acct = 'acct-cachyos-sqlc-ss';
    const kp = new LinuxSecretServiceKeyProvider();
    assert.equal(kp.executionMode, ProviderExecutionMode.NATIVE_OS_PROCESS);
    const key = generateVaultKeyMaterial();
    kp.storeKey(acct, key);
    key.fill(0);

    const attestor = new KeyCustodyPresenceAttestor({ keyProvider: kp });
    assert.equal(attestor.assurance, AuthorizationAssurance.OS_USER_SESSION_CUSTODY);
    const authority = new NativeOperationAuthority({ platform: VaultPlatform.LINUX, attestor, productionMode: true });

    const vaultDir = mkdtempSync(join(tmpdir(), 'ngf-sqlc-ss-vault-'));
    try {
      const adapter = new SqlCipherNativeVaultAdapter({
        rootDir: vaultDir, accountId: acct, keyProvider: kp, authority, platform: VaultPlatform.LINUX,
      });
      assert.equal(adapter.capabilities.sqlCipherExecutionMode, ProviderExecutionMode.NATIVE_OS_PROCESS);
      await adapter.open(await authority.issue({ accountId: acct, operation: VaultOperation.OVERVIEW }));
      await adapter.appendTransaction(
        await authority.issue({ accountId: acct, operation: VaultOperation.APPEND }),
        [{
          entryId: 'sqlc-ss-entry-001', accountId: acct, amountCents: 77750, currency: 'BRL',
          category: 'native-sqlcipher-ss', description: 'CachyOS SQLCipher SecretService Real', occurredAtMs: 1765240000000,
        }]
      );
      const ov = await adapter.getOverview(await authority.issue({ accountId: acct, operation: VaultOperation.OVERVIEW }));
      assert.equal(ov.totalsByCurrency.BRL, 77750);
      assert.equal((await adapter.verifyIntegrity()).valid, true);
      const disk = readFileSync(adapter.dbPath).toString('latin1');
      assert.ok(!disk.includes('SQLite format 3'));
      assert.ok(!disk.includes('CachyOS SQLCipher SecretService Real'));
    } finally {
      authority.destroy();
      kp.deleteKey(acct);
      rmSync(vaultDir, { recursive: true, force: true });
    }
    assert.equal(existsSync(vaultDir), false);
    console.log('NATIVE_SQLCIPHER_SECRET_SERVICE_OK');
  `;

  const res = spawnSync(
    '/usr/bin/dbus-run-session',
    [
      '--',
      'bash',
      '-c',
      'printf "r01-2-sqlc-ss-unlock" | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; node --input-type=module -e "$NGF_SQLC_SS_SCRIPT"',
    ],
    {
      encoding: 'utf8',
      timeout: 25_000,
      env: {
        ...process.env,
        HOME: homeDir,
        XDG_DATA_HOME: join(homeDir, '.local', 'share'),
        XDG_CONFIG_HOME: join(homeDir, '.config'),
        XDG_RUNTIME_DIR: runDir,
        NGF_SQLC_SS_SCRIPT: childScript,
      },
    }
  );
  assert.equal(res.status, 0, `Native SQLCipher + Secret Service test failed: ${res.stderr}`);
  assert.match(res.stdout, /NATIVE_SQLCIPHER_SECRET_SERVICE_OK/);
});
