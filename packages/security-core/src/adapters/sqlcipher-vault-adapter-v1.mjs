/**
 * Negresco Finance — Multiplatform Encrypted Vault Storage Adapters V1 (R01.1)
 *
 * Provides two strictly fail-closed, standard-cryptography implementations of
 * NativeVaultStorageContractV1:
 *
 * 1. SqlCipherNativeVaultAdapter:
 *    Targets official SQLCipher 4 (PRAGMA key via stdin only, WAL, FULL sync,
 *    cipher_integrity_check, atomic transactions, per-account DB isolation).
 *    FAILS CLOSED (VAULT_SQLCIPHER_BINARY_UNAVAILABLE) if official sqlcipher is
 *    absent on the host — NEVER falls back to plaintext sqlite3.
 *
 * 2. AuthenticatedAeadVaultStore:
 *    Standard NIST AES-256-GCM + RFC 5869 HKDF-SHA256 (via OpenSSL / node:crypto)
 *    transactional file vault for immediate native OS execution on Linux/CachyOS
 *    (0700 dir, 0600 file, O_EXCL lock, write->fsync->atomic rename->dir fsync,
 *    crash orphan cleanup, 1-bit tamper detection, AbortSignal rollback,
 *    cross-account isolation). Explicitly reports storageEngine='authenticated-aead-store-v1'
 *    and NEVER claims to be native-sqlcipher-4.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { chmod, mkdir, open as fsOpen, readdir, readFile, rename, rm, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  OperationAuthorizationGuard,
  VAULT_CONTRACT_SCHEMA_VERSION,
  VaultErrorCode,
  VaultOperation,
  VaultPlatform,
  VaultStorageEngine,
  VaultStorageError,
  assertValidAccountId,
  assertValidVaultAdapter,
  validateFinancialEntries,
} from '../native-vault-storage-contract-v1.mjs';

const MAGIC = Buffer.from('NGFV1\x00\x01\x00', 'binary'); // 8 bytes
const SALT_LEN = 32;
const NONCE_LEN = 12;
const TAG_LEN = 16;
const HKDF_INFO_VAULT = Buffer.from('negresco-finance-vault-v1-aead', 'utf8');
const HKDF_INFO_BACKUP = Buffer.from('negresco-finance-vault-v1-backup', 'utf8');

function detectPlatform(p = process.platform) {
  if (p === 'linux') return VaultPlatform.LINUX;
  if (p === 'win32') return VaultPlatform.WINDOWS;
  if (p === 'darwin') return VaultPlatform.MACOS;
  throw new VaultStorageError(VaultErrorCode.UNSUPPORTED_PLATFORM, `Unsupported host platform: ${p}`);
}

async function fsyncDirectoryBestEffort(dirPath, platform = process.platform) {
  if (platform === 'win32') {
    // Explicit Windows boundary documented in R00: POSIX dir fsync is unsupported on win32.
    return { dirFsyncExecuted: false, platform: 'win32', note: 'Windows file FlushFileBuffers used per file; directory fsync requires Win32 qualification' };
  }
  const dh = await fsOpen(dirPath, fsConstants.O_RDONLY);
  try {
    await dh.sync();
  } finally {
    await dh.close();
  }
  return { dirFsyncExecuted: true, platform };
}

async function ensurePrivateDir(dirPath, platform = process.platform) {
  await mkdir(dirPath, { recursive: true, mode: 0o700 });
  if (platform !== 'win32') {
    await chmod(dirPath, 0o700);
  }
}

async function atomicWritePrivateFile(filePath, dataBuffer, { platform = process.platform, signal = null } = {}) {
  const dir = dirname(filePath);
  await ensurePrivateDir(dir, platform);
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  let handle = null;
  try {
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before writing temp vault file');
    }
    handle = await fsOpen(tmpPath, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL, 0o600);
    await handle.writeFile(dataBuffer);
    await handle.sync();
    await handle.close();
    handle = null;

    if (signal?.aborted) {
      await unlink(tmpPath).catch(() => {});
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before atomic commit rename');
    }
    if (platform !== 'win32') {
      await chmod(tmpPath, 0o600);
    }
    await rename(tmpPath, filePath);
    await fsyncDirectoryBestEffort(dir, platform);
  } catch (err) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    await unlink(tmpPath).catch(() => {});
    if (err instanceof VaultStorageError) throw err;
    throw new VaultStorageError(VaultErrorCode.TRANSACTION_ABORTED, `Atomic write failed: ${err.message}`);
  }
}

function deriveSubkey(masterKeyBuf, salt, info) {
  return Buffer.from(hkdfSync('sha256', masterKeyBuf, salt, info, 32));
}

function buildAad(accountId, revision, operationId, kind = 'vault') {
  return Buffer.from(
    JSON.stringify({
      v: VAULT_CONTRACT_SCHEMA_VERSION,
      k: kind,
      accountId,
      revision,
      operationId,
    }),
    'utf8'
  );
}

function sealEnvelope(masterKeyBuf, accountId, revision, operationId, payloadObj, kind = 'vault') {
  const salt = randomBytes(SALT_LEN);
  const nonce = randomBytes(NONCE_LEN);
  const info = kind === 'backup' ? HKDF_INFO_BACKUP : HKDF_INFO_VAULT;
  const subkey = deriveSubkey(masterKeyBuf, salt, info);
  const aad = buildAad(accountId, revision, operationId, kind);
  const aadLen = Buffer.alloc(4);
  aadLen.writeUInt32BE(aad.length, 0);
  const plaintext = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  try {
    const cipher = createCipheriv('aes-256-gcm', subkey, nonce);
    cipher.setAAD(aad);
    const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([MAGIC, salt, nonce, aadLen, aad, tag, ct]);
  } finally {
    subkey.fill(0);
    plaintext.fill(0);
  }
}

function openEnvelope(masterKeyBuf, expectedAccountId, fileBytes, expectedKind = 'vault') {
  const minLen = MAGIC.length + SALT_LEN + NONCE_LEN + 4 + TAG_LEN + 2;
  if (!Buffer.isBuffer(fileBytes) || fileBytes.length < minLen) {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Vault file truncated or malformed');
  }
  if (!fileBytes.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Invalid vault magic header');
  }
  let pos = MAGIC.length;
  const salt = fileBytes.subarray(pos, pos + SALT_LEN); pos += SALT_LEN;
  const nonce = fileBytes.subarray(pos, pos + NONCE_LEN); pos += NONCE_LEN;
  const aadLen = fileBytes.readUInt32BE(pos); pos += 4;
  if (aadLen === 0 || aadLen > 4096 || pos + aadLen + TAG_LEN >= fileBytes.length) {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Invalid vault AAD length');
  }
  const aad = fileBytes.subarray(pos, pos + aadLen); pos += aadLen;
  const tag = fileBytes.subarray(pos, pos + TAG_LEN); pos += TAG_LEN;
  const ct = fileBytes.subarray(pos);

  let parsedAad;
  try {
    parsedAad = JSON.parse(aad.toString('utf8'));
  } catch {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Corrupted AAD metadata');
  }
  if (parsedAad.accountId !== expectedAccountId) {
    throw new VaultStorageError(
      VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION,
      'Vault file belongs to a different accountId'
    );
  }
  if (parsedAad.k !== expectedKind) {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Vault envelope kind mismatch');
  }

  const info = expectedKind === 'backup' ? HKDF_INFO_BACKUP : HKDF_INFO_VAULT;
  const subkey = deriveSubkey(masterKeyBuf, salt, info);
  let pt = null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', subkey, nonce);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    const parsed = JSON.parse(pt.toString('utf8'));
    if (!parsed || parsed.accountId !== expectedAccountId || parsed.revision !== parsedAad.revision) {
      throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Payload/AAD state mismatch');
    }
    return { aad: parsedAad, state: parsed };
  } catch (err) {
    if (err instanceof VaultStorageError) throw err;
    throw new VaultStorageError(
      VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
      'AEAD authentication failed (corrupted file, tampered bytes, or wrong key)'
    );
  } finally {
    subkey.fill(0);
    if (pt) pt.fill(0);
  }
}

/**
 * Authenticated AEAD transactional vault store (AES-256-GCM + HKDF-SHA256 via OpenSSL/node:crypto).
 * Provides real native Linux/CachyOS execution today without improvised crypto or plaintext fallback.
 */
export class AuthenticatedAeadVaultStore {
  #rootDir;
  #accountId;
  #keyProvider;
  #platform;
  #hostPlatform;
  #guard = new OperationAuthorizationGuard();
  #unlocked = false;
  #requireProductionAuth;

  constructor({
    rootDir,
    accountId,
    keyProvider,
    platform = detectPlatform(),
    hostPlatform = process.platform,
    requireProductionAuth = false,
  }) {
    assertValidAccountId(accountId);
    if (!rootDir || typeof rootDir !== 'string') {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'rootDir required');
    }
    if (!keyProvider || typeof keyProvider.retrieveKey !== 'function') {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Valid keyProvider required');
    }
    this.#rootDir = resolve(rootDir);
    this.#accountId = accountId;
    this.#keyProvider = keyProvider;
    this.#platform = platform;
    this.#hostPlatform = hostPlatform;
    this.#requireProductionAuth = requireProductionAuth;

    this.capabilities = Object.freeze({
      schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
      platform: this.#platform,
      storageEngine: VaultStorageEngine.AUTHENTICATED_AEAD_STORE_V1,
      keyCustodyBackend: keyProvider.backend,
      plaintextFallbackAllowed: false,
      atomicTransactions: true,
      perOperationAuthorization: true,
      accountIsolated: true,
    });
    assertValidVaultAdapter(this);
  }

  get accountDir() {
    return join(this.#rootDir, this.#accountId);
  }

  get vaultFilePath() {
    return join(this.accountDir, 'vault.enc');
  }

  get lockFilePath() {
    return join(this.accountDir, 'vault.lock');
  }

  async #withAccountLock(fn, { signal = null } = {}) {
    await ensurePrivateDir(this.accountDir, this.#hostPlatform);
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before acquiring vault lock');
    }
    let lockHandle = null;
    try {
      lockHandle = await fsOpen(
        this.lockFilePath,
        fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL,
        0o600
      );
      await lockHandle.writeFile(JSON.stringify({ pid: process.pid, ts: Date.now() }));
      await lockHandle.sync();
      await lockHandle.close();
      lockHandle = null;
    } catch (err) {
      if (lockHandle) await lockHandle.close().catch(() => {});
      if (err && err.code === 'EEXIST') {
        throw new VaultStorageError(
          VaultErrorCode.CONCURRENCY_LOCK_CONFLICT,
          `Concurrent write conflict on account ${this.#accountId}`
        );
      }
      throw new VaultStorageError(VaultErrorCode.TRANSACTION_ABORTED, `Lock acquisition failed: ${err.message}`);
    }
    try {
      return await fn();
    } finally {
      await unlink(this.lockFilePath).catch(() => {});
    }
  }

  async #cleanupOrphanTemps() {
    let removed = 0;
    try {
      const files = await readdir(this.accountDir);
      for (const f of files) {
        if (f.endsWith('.tmp')) {
          await unlink(join(this.accountDir, f)).catch(() => {});
          removed += 1;
        }
      }
    } catch {
      // Directory may not exist yet
    }
    return removed;
  }

  #acquireKey() {
    return this.#keyProvider.retrieveKey(this.#accountId);
  }

  async #readState(masterKeyBuf) {
    try {
      const raw = await readFile(this.vaultFilePath);
      return openEnvelope(masterKeyBuf, this.#accountId, raw, 'vault').state;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return {
          schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
          accountId: this.#accountId,
          revision: 0,
          entries: [],
          receipts: {},
        };
      }
      throw err;
    }
  }

  async open(auth, { nowMs = Date.now(), signal = null } = {}) {
    this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.OVERVIEW,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    await ensurePrivateDir(this.accountDir, this.#hostPlatform);
    const orphansRemoved = await this.#cleanupOrphanTemps();
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      if (state.revision === 0) {
        // Initialize empty authenticated vault file on first open (no plaintext)
        const sealed = sealEnvelope(key, this.#accountId, 1, auth.operationId, { ...state, revision: 1 }, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
      }
      this.#unlocked = true;
      return Object.freeze({
        opened: true,
        accountId: this.#accountId,
        revision: Math.max(1, state.revision),
        orphansCleaned: orphansRemoved,
        storageEngine: this.capabilities.storageEngine,
      });
    } finally {
      key.fill(0);
    }
  }

  async appendTransaction(auth, entries, { nowMs = Date.now(), signal = null, beforeCommitHook = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault must be opened before transactions');
    }
    const validatedAuth = this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.APPEND,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    const normalizedEntries = validateFinancialEntries(entries, this.#accountId);

    return this.#withAccountLock(async () => {
      const key = this.#acquireKey();
      try {
        const state = await this.#readState(key);
        const existingReceipt = state.receipts[validatedAuth.operationId];
        if (existingReceipt) {
          return Object.freeze({ ...existingReceipt, idempotentReplay: true });
        }
        const existingIds = new Set(state.entries.map(e => e.entryId));
        for (const e of normalizedEntries) {
          if (existingIds.has(e.entryId)) {
            throw new VaultStorageError(
              VaultErrorCode.TRANSACTION_ABORTED,
              `Duplicate entryId rejected atomically: ${e.entryId}`
            );
          }
        }
        if (typeof beforeCommitHook === 'function') {
          await beforeCommitHook({ signal, operationId: validatedAuth.operationId });
        }
        if (signal?.aborted) {
          throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Transaction cancelled before commit');
        }
        const nextRevision = state.revision + 1;
        const batchDigest = createHash('sha256')
          .update(JSON.stringify(normalizedEntries))
          .digest('hex');
        const receipt = {
          operationId: validatedAuth.operationId,
          accountId: this.#accountId,
          revision: nextRevision,
          entriesCount: normalizedEntries.length,
          batchDigest,
          committedAtMs: nowMs,
        };
        const nextState = {
          schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
          accountId: this.#accountId,
          revision: nextRevision,
          entries: [...state.entries, ...normalizedEntries],
          receipts: { ...state.receipts, [validatedAuth.operationId]: receipt },
        };
        const sealed = sealEnvelope(key, this.#accountId, nextRevision, validatedAuth.operationId, nextState, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
        return Object.freeze({ ...receipt, idempotentReplay: false });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async getOverview(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.OVERVIEW,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      const totalsByCurrency = {};
      for (const e of state.entries) {
        totalsByCurrency[e.currency] = (totalsByCurrency[e.currency] || 0) + e.amountCents;
      }
      return Object.freeze({
        accountId: this.#accountId,
        revision: state.revision,
        entryCount: state.entries.length,
        totalsByCurrency: Object.freeze(totalsByCurrency),
      });
    } finally {
      key.fill(0);
    }
  }

  async getHistory(auth, { limit = 50, offset = 0, nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.HISTORY,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      const slice = state.entries.slice(offset, offset + Math.min(limit, 500));
      return Object.freeze({
        accountId: this.#accountId,
        revision: state.revision,
        total: state.entries.length,
        entries: Object.freeze(slice),
      });
    } finally {
      key.fill(0);
    }
  }

  async recoverReceipt(auth, targetOperationId, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.RECOVER_RECEIPT,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      const rec = state.receipts[targetOperationId] || null;
      return Object.freeze({
        accountId: this.#accountId,
        targetOperationId,
        found: rec !== null,
        receipt: rec ? Object.freeze({ ...rec }) : null,
      });
    } finally {
      key.fill(0);
    }
  }

  async verifyIntegrity() {
    const key = this.#acquireKey();
    try {
      const raw = await readFile(this.vaultFilePath);
      const { aad, state } = openEnvelope(key, this.#accountId, raw, 'vault');
      const st = await stat(this.vaultFilePath);
      const posixMode = this.#hostPlatform === 'win32' ? null : (st.mode & 0o777);
      if (posixMode !== null && (posixMode & 0o077) !== 0) {
        throw new VaultStorageError(
          VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
          `Unsafe vault file permissions: 0${posixMode.toString(8)}`
        );
      }
      return Object.freeze({
        valid: true,
        accountId: this.#accountId,
        revision: state.revision,
        aadRevision: aad.revision,
        entryCount: state.entries.length,
        posixMode: posixMode !== null ? `0${posixMode.toString(8)}` : null,
      });
    } finally {
      key.fill(0);
    }
  }

  async exportEncryptedBackup(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    const validated = this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.EXPORT,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      const blob = sealEnvelope(key, this.#accountId, state.revision, validated.operationId, state, 'backup');
      return Object.freeze({
        accountId: this.#accountId,
        revision: state.revision,
        backupSha256: createHash('sha256').update(blob).digest('hex'),
        bytes: blob,
      });
    } finally {
      key.fill(0);
    }
  }

  async restoreEncryptedBackup(auth, backupBytes, { nowMs = Date.now(), signal = null } = {}) {
    const validated = this.#guard.consume(
      auth,
      {
        accountId: this.#accountId,
        operation: VaultOperation.RESTORE,
        platform: this.#platform,
        requireProductionAuth: this.#requireProductionAuth,
      },
      { nowMs, signal }
    );
    return this.#withAccountLock(async () => {
      const key = this.#acquireKey();
      try {
        const { state } = openEnvelope(key, this.#accountId, backupBytes, 'backup');
        const nextRev = state.revision + 1;
        const restoredState = { ...state, revision: nextRev };
        const sealed = sealEnvelope(key, this.#accountId, nextRev, validated.operationId, restoredState, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
        this.#unlocked = true;
        return Object.freeze({
          restored: true,
          accountId: this.#accountId,
          revision: nextRev,
          entryCount: restoredState.entries.length,
        });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async lock() {
    this.#unlocked = false;
    return Object.freeze({ locked: true, accountId: this.#accountId });
  }

  async wipe() {
    this.#unlocked = false;
    await rm(this.accountDir, { recursive: true, force: true });
    return Object.freeze({ wiped: true, accountId: this.#accountId });
  }
}

/**
 * Official SQLCipher 4 native CLI/engine adapter (Linux, Windows, macOS).
 * Strictly fails closed (VAULT_SQLCIPHER_BINARY_UNAVAILABLE) if official sqlcipher
 * is not present on the host — NEVER falls back to plaintext sqlite3.
 */
export class SqlCipherNativeVaultAdapter {
  #rootDir;
  #accountId;
  #keyProvider;
  #platform;
  #binaryPath;
  #runner;
  #guard = new OperationAuthorizationGuard();
  #unlocked = false;

  constructor({
    rootDir,
    accountId,
    keyProvider,
    platform = detectPlatform(),
    binaryPath = process.platform === 'win32' ? 'sqlcipher.exe' : 'sqlcipher',
    runner = spawnSync,
  }) {
    assertValidAccountId(accountId);
    if (!keyProvider || typeof keyProvider.retrieveKey !== 'function') {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Valid keyProvider required');
    }
    this.#rootDir = resolve(rootDir);
    this.#accountId = accountId;
    this.#keyProvider = keyProvider;
    this.#platform = platform;
    this.#binaryPath = binaryPath;
    this.#runner = runner;
    this.capabilities = Object.freeze({
      schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
      platform: this.#platform,
      storageEngine: VaultStorageEngine.NATIVE_SQLCIPHER_4,
      keyCustodyBackend: keyProvider.backend,
      plaintextFallbackAllowed: false,
      atomicTransactions: true,
      perOperationAuthorization: true,
      accountIsolated: true,
    });
    assertValidVaultAdapter(this);
  }

  get dbPath() {
    return join(this.#rootDir, this.#accountId, 'vault.sqlcipher.db');
  }

  probeOfficialSqlCipher() {
    const res = this.#runner(this.#binaryPath, [':memory:', 'PRAGMA cipher_version;'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    const ver = (res.stdout || '').trim();
    if (res.error || res.status !== 0 || !/^4\.\d+/.test(ver)) {
      return Object.freeze({ available: false, cipherVersion: null });
    }
    return Object.freeze({ available: true, cipherVersion: ver });
  }

  #execSqlCipher(sqlBody, keyBuf) {
    const probe = this.probeOfficialSqlCipher();
    if (!probe.available) {
      throw new VaultStorageError(
        VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE,
        `Official SQLCipher 4 binary unavailable (${this.#binaryPath}); plaintext sqlite3 fallback is strictly forbidden`
      );
    }
    const keyHex = keyBuf.toString('hex');
    const script = [
      '.bail on',
      `PRAGMA key = "x'${keyHex}'";`,
      'PRAGMA cipher_compatibility = 4;',
      'PRAGMA journal_mode = WAL;',
      'PRAGMA synchronous = FULL;',
      'PRAGMA foreign_keys = ON;',
      sqlBody,
      '',
    ].join('\n');
    const res = this.#runner(this.#binaryPath, [this.dbPath], {
      input: script,
      encoding: 'utf8',
      timeout: 15000,
    });
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
        `SQLCipher execution failed (exit=${res.status})`
      );
    }
    return res.stdout || '';
  }

  async open(auth, { nowMs = Date.now(), signal = null } = {}) {
    this.#guard.consume(
      auth,
      { accountId: this.#accountId, operation: VaultOperation.OVERVIEW, platform: this.#platform },
      { nowMs, signal }
    );
    await ensurePrivateDir(dirname(this.dbPath), process.platform);
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      this.#execSqlCipher(
        [
          'BEGIN IMMEDIATE;',
          'CREATE TABLE IF NOT EXISTS ledger_entries (entry_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, occurred_at_ms INTEGER NOT NULL);',
          'CREATE TABLE IF NOT EXISTS operation_receipts (operation_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, entries_count INTEGER NOT NULL, batch_digest TEXT NOT NULL, committed_at_ms INTEGER NOT NULL);',
          'COMMIT;',
          'PRAGMA cipher_integrity_check;',
        ].join('\n'),
        key
      );
      if (process.platform !== 'win32') {
        await chmod(this.dbPath, 0o600).catch(() => {});
      }
      this.#unlocked = true;
      return Object.freeze({ opened: true, accountId: this.#accountId, storageEngine: this.capabilities.storageEngine });
    } finally {
      key.fill(0);
    }
  }

  async appendTransaction(auth, entries, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    const validated = this.#guard.consume(
      auth,
      { accountId: this.#accountId, operation: VaultOperation.APPEND, platform: this.#platform },
      { nowMs, signal }
    );
    const normalized = validateFinancialEntries(entries, this.#accountId);
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const esc = s => String(s).replaceAll("'", "''");
      const batchDigest = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
      const stmts = ['BEGIN IMMEDIATE;'];
      for (const e of normalized) {
        stmts.push(
          `INSERT INTO ledger_entries(entry_id,account_id,amount_cents,currency,category,description,occurred_at_ms) VALUES('${esc(e.entryId)}','${esc(e.accountId)}',${e.amountCents},'${esc(e.currency)}','${esc(e.category)}','${esc(e.description)}',${e.occurredAtMs});`
        );
      }
      stmts.push(
        `INSERT INTO operation_receipts(operation_id,account_id,entries_count,batch_digest,committed_at_ms) VALUES('${esc(validated.operationId)}','${esc(this.#accountId)}',${normalized.length},'${batchDigest}',${nowMs});`,
        'COMMIT;'
      );
      this.#execSqlCipher(stmts.join('\n'), key);
      return Object.freeze({
        operationId: validated.operationId,
        accountId: this.#accountId,
        entriesCount: normalized.length,
        batchDigest,
        committedAtMs: nowMs,
      });
    } finally {
      key.fill(0);
    }
  }

  async getOverview(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#guard.consume(auth, { accountId: this.#accountId, operation: VaultOperation.OVERVIEW, platform: this.#platform }, { nowMs, signal });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const out = this.#execSqlCipher(`.mode json\nSELECT currency, COUNT(*) AS cnt, COALESCE(SUM(amount_cents),0) AS total FROM ledger_entries WHERE account_id='${this.#accountId}' GROUP BY currency;`, key);
      return Object.freeze({ accountId: this.#accountId, rawRows: out.trim() ? JSON.parse(out) : [] });
    } finally {
      key.fill(0);
    }
  }

  async getHistory(auth, { limit = 50, offset = 0, nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#guard.consume(auth, { accountId: this.#accountId, operation: VaultOperation.HISTORY, platform: this.#platform }, { nowMs, signal });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const out = this.#execSqlCipher(`.mode json\nSELECT * FROM ledger_entries WHERE account_id='${this.#accountId}' ORDER BY occurred_at_ms ASC LIMIT ${Math.min(limit, 500)} OFFSET ${Math.max(0, offset)};`, key);
      return Object.freeze({ accountId: this.#accountId, entries: out.trim() ? JSON.parse(out) : [] });
    } finally {
      key.fill(0);
    }
  }

  async recoverReceipt(auth, targetOperationId, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#guard.consume(auth, { accountId: this.#accountId, operation: VaultOperation.RECOVER_RECEIPT, platform: this.#platform }, { nowMs, signal });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const esc = String(targetOperationId).replaceAll("'", "''");
      const out = this.#execSqlCipher(`.mode json\nSELECT * FROM operation_receipts WHERE account_id='${this.#accountId}' AND operation_id='${esc}';`, key);
      const rows = out.trim() ? JSON.parse(out) : [];
      return Object.freeze({ accountId: this.#accountId, targetOperationId, found: rows.length === 1, receipt: rows[0] || null });
    } finally {
      key.fill(0);
    }
  }

  async verifyIntegrity() {
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const out = this.#execSqlCipher('PRAGMA cipher_integrity_check;\nPRAGMA integrity_check;', key);
      return Object.freeze({ valid: out.includes('ok'), output: out.trim() });
    } finally {
      key.fill(0);
    }
  }

  async exportEncryptedBackup(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#guard.consume(auth, { accountId: this.#accountId, operation: VaultOperation.EXPORT, platform: this.#platform }, { nowMs, signal });
    const raw = await readFile(this.dbPath);
    return Object.freeze({ accountId: this.#accountId, backupSha256: createHash('sha256').update(raw).digest('hex'), bytes: raw });
  }

  async restoreEncryptedBackup(auth, backupBytes, { nowMs = Date.now(), signal = null } = {}) {
    this.#guard.consume(auth, { accountId: this.#accountId, operation: VaultOperation.RESTORE, platform: this.#platform }, { nowMs, signal });
    await atomicWritePrivateFile(this.dbPath, backupBytes, { platform: process.platform, signal });
    await this.verifyIntegrity();
    this.#unlocked = true;
    return Object.freeze({ restored: true, accountId: this.#accountId });
  }

  async lock() {
    this.#unlocked = false;
    return Object.freeze({ locked: true, accountId: this.#accountId });
  }

  async wipe() {
    this.#unlocked = false;
    await rm(dirname(this.dbPath), { recursive: true, force: true });
    return Object.freeze({ wiped: true, accountId: this.#accountId });
  }
}
