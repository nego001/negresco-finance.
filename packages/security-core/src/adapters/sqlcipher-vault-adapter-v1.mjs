/**
 * Negresco Finance — Multiplatform Encrypted Vault Storage Adapters V1 (R01.1, hardened R01.2)
 *
 * Provides two strictly fail-closed, standard-cryptography implementations of
 * NativeVaultStorageContractV1:
 *
 * 1. SqlCipherNativeVaultAdapter:
 *    Targets official SQLCipher 4 (PRAGMA key via Buffer stdin only, WAL, FULL sync,
 *    strict cipher_integrity_check + integrity_check interpretation, atomic transactions,
 *    AbortSignal child-process termination, WAL-consistent encrypted backup via
 *    sqlcipher_export, isolated staging restore with rollback, per-account DB isolation).
 *    FAILS CLOSED (VAULT_SQLCIPHER_BINARY_UNAVAILABLE) if official sqlcipher is
 *    absent on the host — NEVER falls back to plaintext sqlite3.
 *
 * 2. AuthenticatedAeadVaultStore:
 *    Standard NIST AES-256-GCM + RFC 5869 HKDF-SHA256 (via OpenSSL / node:crypto)
 *    transactional file vault for native OS execution (0700 dir, 0600 file, strict
 *    POSIX ownership & permission checks, O_EXCL lock, write->fsync->atomic rename->
 *    dir fsync without silent failures, isolated staging restore with rollback,
 *    crash orphan cleanup, 1-bit tamper detection, AbortSignal rollback,
 *    cross-account isolation). Explicitly reports storageEngine='authenticated-aead-store-v1'
 *    and NEVER claims to be native-sqlcipher-4.
 *
 * R01.2 Hardening:
 * - Both adapters require a NativeOperationAuthority (caller-declared proofs rejected).
 * - Destructive operations (wipe, restore) require dedicated native authorization.
 * - Permissions, ownership, integrity and durability failures are NEVER ignored.
 * - Key material is passed as Buffers (never immutable JS strings) and zeroed in finally.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { chmod, copyFile, mkdir, open as fsOpen, readdir, readFile, rename, rm, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import {
  VAULT_CONTRACT_SCHEMA_VERSION,
  VaultErrorCode,
  VaultOperation,
  VaultPlatform,
  VaultStorageEngine,
  VaultStorageError,
  assertValidAccountId,
  assertValidOperationId,
  assertValidVaultAdapter,
  assertVaultAuthority,
  validateFinancialEntries,
  validateLedgerSnapshot,
} from '../native-vault-storage-contract-v1.mjs';
import { ProviderExecutionMode, hexEncodeToBuffer } from './vault-key-providers-v1.mjs';

const MAGIC = Buffer.from('NGFV1\x00\x01\x00', 'binary'); // 8 bytes
const SALT_LEN = 32;
const NONCE_LEN = 12;
const TAG_LEN = 16;
const HKDF_INFO_VAULT = Buffer.from('negresco-finance-vault-v1-aead', 'utf8');
const HKDF_INFO_BACKUP = Buffer.from('negresco-finance-vault-v1-backup', 'utf8');

const JSON_BEGIN_MARKER = '__NGF_SQLCIPHER_JSON_BEGIN__';
const JSON_END_MARKER = '__NGF_SQLCIPHER_JSON_END__';
const ZERO_HASH_64 = '0'.repeat(64);
const HEX_64_RE = /^[0-9a-f]{64}$/;

function defaultVaultMeta(accountId) {
  return Object.freeze({
    accountId,
    vaultGeneration: 0,
    checkpointSeq: 0,
    stateHash: ZERO_HASH_64,
    lastReceiptHash: ZERO_HASH_64,
    authorityMode: null,
    updatedAtMs: 0,
  });
}

function assertMonotonicVaultMeta(accountId, current, next) {
  if (!next || typeof next !== 'object') {
    throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'vaultMeta object required');
  }
  if (next.accountId !== accountId) {
    throw new VaultStorageError(VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'vaultMeta accountId mismatch');
  }
  if (!Number.isSafeInteger(next.vaultGeneration) || next.vaultGeneration < 1) {
    throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'vaultGeneration must be >= 1');
  }
  if (!Number.isSafeInteger(next.checkpointSeq) || next.checkpointSeq < 1) {
    throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'checkpointSeq must be >= 1');
  }
  if (typeof next.stateHash !== 'string' || !HEX_64_RE.test(next.stateHash)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'vaultMeta.stateHash must be 64-hex');
  }
  if (typeof next.lastReceiptHash !== 'string' || !HEX_64_RE.test(next.lastReceiptHash)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'vaultMeta.lastReceiptHash must be 64-hex');
  }
  if (typeof next.authorityMode !== 'string' || next.authorityMode.length < 4) {
    throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'vaultMeta.authorityMode required');
  }
  if (next.vaultGeneration < current.vaultGeneration) {
    throw new VaultStorageError(
      VaultErrorCode.TRANSACTION_ABORTED,
      `Anti-rollback: vaultGeneration (${next.vaultGeneration}) < current (${current.vaultGeneration})`
    );
  }
  if (next.checkpointSeq <= current.checkpointSeq) {
    throw new VaultStorageError(
      VaultErrorCode.TRANSACTION_ABORTED,
      `Anti-rollback: checkpointSeq (${next.checkpointSeq}) <= current (${current.checkpointSeq})`
    );
  }
}

function detectPlatform(p = process.platform) {
  if (p === 'linux') return VaultPlatform.LINUX;
  if (p === 'win32') return VaultPlatform.WINDOWS;
  if (p === 'darwin') return VaultPlatform.MACOS;
  throw new VaultStorageError(VaultErrorCode.UNSUPPORTED_PLATFORM, `Unsupported host platform: ${p}`);
}

/**
 * Strict POSIX ownership and permission enforcement (fail-closed, never ignored).
 */
async function assertSecurePosixPath(targetPath, { isDir = false, platform = process.platform } = {}) {
  if (platform === 'win32') {
    return { checked: false, posixMode: null, uid: null, note: 'POSIX mode/uid checks apply on Unix; Windows ACL qualification pending on win32 host' };
  }
  let st;
  try {
    st = await stat(targetPath);
  } catch (err) {
    throw new VaultStorageError(
      VaultErrorCode.INSECURE_FILESYSTEM_STATE,
      `Failed to stat vault path: ${err.code || err.message}`
    );
  }
  if (typeof process.getuid === 'function' && st.uid !== process.getuid()) {
    throw new VaultStorageError(
      VaultErrorCode.INSECURE_FILESYSTEM_STATE,
      `Vault path owner mismatch (uid=${st.uid}, expected=${process.getuid()})`
    );
  }
  const mode = st.mode & 0o777;
  if ((mode & 0o077) !== 0) {
    throw new VaultStorageError(
      VaultErrorCode.INSECURE_FILESYSTEM_STATE,
      `Unsafe vault ${isDir ? 'directory' : 'file'} permissions: 0${mode.toString(8)}`
    );
  }
  const expectedMin = isDir ? 0o700 : 0o600;
  if ((mode & expectedMin) !== expectedMin) {
    throw new VaultStorageError(
      VaultErrorCode.INSECURE_FILESYSTEM_STATE,
      `Unexpected vault ${isDir ? 'directory' : 'file'} mode: 0${mode.toString(8)}`
    );
  }
  return { checked: true, posixMode: `0${mode.toString(8)}`, uid: st.uid };
}

async function fsyncDirectoryStrict(dirPath, platform = process.platform) {
  if (platform === 'win32') {
    return { dirFsyncExecuted: false, platform: 'win32', note: 'Windows file FlushFileBuffers used per file; directory fsync requires Win32 qualification' };
  }
  let dh = null;
  try {
    dh = await fsOpen(dirPath, fsConstants.O_RDONLY);
    await dh.sync();
  } catch (err) {
    throw new VaultStorageError(
      VaultErrorCode.DURABILITY_FAILURE,
      `Directory fsync failed: ${err.code || err.message}`
    );
  } finally {
    if (dh) {
      await dh.close().catch(() => {});
    }
  }
  return { dirFsyncExecuted: true, platform };
}

async function ensurePrivateDir(dirPath, platform = process.platform) {
  try {
    await mkdir(dirPath, { recursive: true, mode: 0o700 });
    if (platform !== 'win32') {
      await chmod(dirPath, 0o700);
    }
  } catch (err) {
    throw new VaultStorageError(
      VaultErrorCode.INSECURE_FILESYSTEM_STATE,
      `Failed to enforce private directory permissions: ${err.code || err.message}`
    );
  }
  await assertSecurePosixPath(dirPath, { isDir: true, platform });
}

async function enforcePrivateFileMode(filePath, platform = process.platform) {
  if (platform === 'win32') return;
  try {
    await chmod(filePath, 0o600);
  } catch (err) {
    throw new VaultStorageError(
      VaultErrorCode.INSECURE_FILESYSTEM_STATE,
      `Failed to enforce 0600 file permissions: ${err.code || err.message}`
    );
  }
  await assertSecurePosixPath(filePath, { isDir: false, platform });
}

async function enforcePrivateDbSidecars(dbPath, platform = process.platform) {
  if (platform === 'win32') return;
  for (const suffix of ['-wal', '-shm']) {
    const p = `${dbPath}${suffix}`;
    try {
      await stat(p);
    } catch (err) {
      if (err?.code === 'ENOENT') continue;
      throw new VaultStorageError(
        VaultErrorCode.INSECURE_FILESYSTEM_STATE,
        `Failed to stat SQLCipher sidecar ${suffix}: ${err.code || err.message}`
      );
    }
    await enforcePrivateFileMode(p, platform);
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
    try {
      await handle.sync();
    } catch (syncErr) {
      throw new VaultStorageError(VaultErrorCode.DURABILITY_FAILURE, `File fsync failed: ${syncErr.code || syncErr.message}`);
    }
    await handle.close();
    handle = null;

    if (signal?.aborted) {
      await unlink(tmpPath).catch(() => {});
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before atomic commit rename');
    }
    await enforcePrivateFileMode(tmpPath, platform);
    await rename(tmpPath, filePath);
    await fsyncDirectoryStrict(dir, platform);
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

async function acquireExclusiveLock(lockFilePath, accountId, { platform = process.platform, signal = null } = {}) {
  await ensurePrivateDir(dirname(lockFilePath), platform);
  if (signal?.aborted) {
    throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before acquiring vault lock');
  }
  let lockHandle = null;
  try {
    lockHandle = await fsOpen(
      lockFilePath,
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
        `Concurrent write conflict on account ${accountId}`
      );
    }
    throw new VaultStorageError(VaultErrorCode.TRANSACTION_ABORTED, `Lock acquisition failed: ${err.message}`);
  }
  return async () => {
    await unlink(lockFilePath).catch(() => {});
  };
}

/**
 * Authenticated AEAD transactional vault store (AES-256-GCM + HKDF-SHA256 via OpenSSL/node:crypto).
 * Provides real native Linux/CachyOS execution without improvised crypto or plaintext fallback.
 */
export class AuthenticatedAeadVaultStore {
  #rootDir;
  #accountId;
  #keyProvider;
  #authority;
  #platform;
  #hostPlatform;
  #unlocked = false;

  constructor({
    rootDir,
    accountId,
    keyProvider,
    authority,
    platform = detectPlatform(),
    hostPlatform = process.platform,
  }) {
    assertValidAccountId(accountId);
    if (!rootDir || typeof rootDir !== 'string') {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'rootDir required');
    }
    if (!keyProvider || typeof keyProvider.retrieveKey !== 'function') {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Valid keyProvider required');
    }
    this.#authority = assertVaultAuthority(authority);
    this.#rootDir = resolve(rootDir);
    this.#accountId = accountId;
    this.#keyProvider = keyProvider;
    this.#platform = platform;
    this.#hostPlatform = hostPlatform;

    this.capabilities = Object.freeze({
      schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
      platform: this.#platform,
      storageEngine: VaultStorageEngine.AUTHENTICATED_AEAD_STORE_V1,
      keyCustodyBackend: keyProvider.backend,
      keyCustodyExecutionMode: keyProvider.executionMode || ProviderExecutionMode.IN_MEMORY_TEST_ONLY,
      plaintextFallbackAllowed: false,
      atomicTransactions: true,
      perOperationAuthorization: true,
      nativeBoundaryAuthorization: true,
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
    const release = await acquireExclusiveLock(this.lockFilePath, this.#accountId, {
      platform: this.#hostPlatform,
      signal,
    });
    try {
      return await fn();
    } finally {
      await release();
    }
  }

  async #cleanupOrphanTemps() {
    let removed = 0;
    try {
      const files = await readdir(this.accountDir);
      for (const f of files) {
        if (f.endsWith('.tmp') || f.startsWith('restore-stage-')) {
          await rm(join(this.accountDir, f), { recursive: true, force: true }).catch(() => {});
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

  #authorize(auth, operation, { nowMs = Date.now(), signal = null } = {}) {
    return this.#authority.verifyAndConsume(
      auth,
      { accountId: this.#accountId, operation, platform: this.#platform },
      { nowMs, signal }
    );
  }

  async #readState(masterKeyBuf) {
    try {
      await assertSecurePosixPath(this.accountDir, { isDir: true, platform: this.#hostPlatform });
      await assertSecurePosixPath(this.vaultFilePath, { isDir: false, platform: this.#hostPlatform });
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
      if (err instanceof VaultStorageError && err.code === VaultErrorCode.INSECURE_FILESYSTEM_STATE && err.message.includes('ENOENT')) {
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
    const validated = this.#authorize(auth, VaultOperation.OVERVIEW, { nowMs, signal });
    await ensurePrivateDir(this.accountDir, this.#hostPlatform);
    const orphansRemoved = await this.#cleanupOrphanTemps();
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      if (state.revision === 0) {
        const sealed = sealEnvelope(key, this.#accountId, 1, validated.operationId, { ...state, revision: 1 }, 'vault');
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
    const validatedAuth = this.#authorize(auth, VaultOperation.APPEND, { nowMs, signal });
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
    this.#authorize(auth, VaultOperation.OVERVIEW, { nowMs, signal });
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
    this.#authorize(auth, VaultOperation.HISTORY, { nowMs, signal });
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
    assertValidOperationId(targetOperationId);
    this.#authorize(auth, VaultOperation.RECOVER_RECEIPT, { nowMs, signal });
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
    const dirCheck = await assertSecurePosixPath(this.accountDir, { isDir: true, platform: this.#hostPlatform });
    const fileCheck = await assertSecurePosixPath(this.vaultFilePath, { isDir: false, platform: this.#hostPlatform });
    const key = this.#acquireKey();
    try {
      const raw = await readFile(this.vaultFilePath);
      const { aad, state } = openEnvelope(key, this.#accountId, raw, 'vault');
      validateLedgerSnapshot(state, this.#accountId);
      return Object.freeze({
        valid: true,
        accountId: this.#accountId,
        revision: state.revision,
        aadRevision: aad.revision,
        entryCount: state.entries.length,
        posixMode: fileCheck.posixMode,
        dirPosixMode: dirCheck.posixMode,
      });
    } finally {
      key.fill(0);
    }
  }

  async exportEncryptedBackup(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    const validated = this.#authorize(auth, VaultOperation.EXPORT, { nowMs, signal });
    return this.#withAccountLock(async () => {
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
    }, { signal });
  }

  /**
   * R01.2: Validates the backup in isolated temporary storage (decrypt + schema +
   * re-seal + stage file verification) BEFORE replacing the live vault file.
   * If any step fails, the existing vault remains untouched.
   */
  async restoreEncryptedBackup(auth, backupBytes, { nowMs = Date.now(), signal = null, beforeSwapHook = null } = {}) {
    const validated = this.#authorize(auth, VaultOperation.RESTORE, { nowMs, signal });
    if (!Buffer.isBuffer(backupBytes) || backupBytes.length === 0) {
      throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Backup bytes must be a non-empty Buffer');
    }
    return this.#withAccountLock(async () => {
      const stageDir = join(this.accountDir, `restore-stage-${process.pid}-${randomBytes(6).toString('hex')}`);
      const stageVaultPath = join(stageDir, 'staged.enc');
      const key = this.#acquireKey();
      try {
        // 1. Validate backup envelope and full ledger snapshot BEFORE touching live vault.
        const { state } = openEnvelope(key, this.#accountId, backupBytes, 'backup');
        validateLedgerSnapshot(state, this.#accountId);

        if (signal?.aborted) {
          throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Restore cancelled during staging validation');
        }

        // 2. Write and verify re-sealed vault in isolated staging directory first.
        await ensurePrivateDir(stageDir, this.#hostPlatform);
        const nextRev = state.revision + 1;
        const restoredState = { ...state, revision: nextRev };
        const sealed = sealEnvelope(key, this.#accountId, nextRev, validated.operationId, restoredState, 'vault');
        await atomicWritePrivateFile(stageVaultPath, sealed, { platform: this.#hostPlatform, signal });

        // Re-read from staging disk and verify AEAD + snapshot integrity before swap.
        const stagedRaw = await readFile(stageVaultPath);
        const verifiedStage = openEnvelope(key, this.#accountId, stagedRaw, 'vault');
        validateLedgerSnapshot(verifiedStage.state, this.#accountId);

        if (typeof beforeSwapHook === 'function') {
          await beforeSwapHook({ stageVaultPath, signal });
        }
        if (signal?.aborted) {
          throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Restore cancelled before live swap');
        }

        // 3. Atomic swap into live vault path + strict dir fsync.
        await enforcePrivateFileMode(stageVaultPath, this.#hostPlatform);
        await rename(stageVaultPath, this.vaultFilePath);
        await fsyncDirectoryStrict(this.accountDir, this.#hostPlatform);

        this.#unlocked = true;
        return Object.freeze({
          restored: true,
          accountId: this.#accountId,
          revision: nextRev,
          entryCount: restoredState.entries.length,
        });
      } finally {
        key.fill(0);
        await rm(stageDir, { recursive: true, force: true }).catch(() => {});
      }
    }, { signal });
  }

  async getVaultMeta() {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      return state.vaultMeta ? Object.freeze({ ...state.vaultMeta }) : defaultVaultMeta(this.#accountId);
    } finally {
      key.fill(0);
    }
  }

  async getPendingJournal() {
    const key = this.#acquireKey();
    try {
      const state = await this.#readState(key);
      const pending = (state.recoveryJournal || []).find(j => j.phase === 'PREPARED') || null;
      return pending ? Object.freeze({ ...pending }) : null;
    } finally {
      key.fill(0);
    }
  }

  async updateVaultMeta(auth, vaultMeta, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) {
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    }
    const validated = this.#authorize(auth, VaultOperation.APPEND, { nowMs, signal });
    return this.#withAccountLock(async () => {
      const key = this.#acquireKey();
      try {
        const state = await this.#readState(key);
        const cur = state.vaultMeta || defaultVaultMeta(this.#accountId);
        assertMonotonicVaultMeta(this.#accountId, cur, vaultMeta);
        const nextRev = state.revision + 1;
        const nextMeta = Object.freeze({
          accountId: this.#accountId,
          vaultGeneration: vaultMeta.vaultGeneration,
          checkpointSeq: vaultMeta.checkpointSeq,
          stateHash: vaultMeta.stateHash,
          lastReceiptHash: vaultMeta.lastReceiptHash,
          authorityMode: vaultMeta.authorityMode,
          updatedAtMs: nowMs,
        });
        const nextState = { ...state, revision: nextRev, vaultMeta: nextMeta };
        const sealed = sealEnvelope(key, this.#accountId, nextRev, validated.operationId, nextState, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
        return nextMeta;
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async prepareRecoveryJournal(auth, journalEntry, { nowMs = Date.now(), signal = null } = {}) {
    const validated = this.#authorize(auth, VaultOperation.RESTORE, { nowMs, signal });
    if (!journalEntry || typeof journalEntry.journalId !== 'string' || journalEntry.journalId.length < 8) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Valid journalId required');
    }
    return this.#withAccountLock(async () => {
      const key = this.#acquireKey();
      try {
        const state = await this.#readState(key);
        const journal = Array.isArray(state.recoveryJournal) ? [...state.recoveryJournal] : [];
        if (journal.some(j => j.phase === 'PREPARED')) {
          throw new VaultStorageError(
            VaultErrorCode.TRANSACTION_ABORTED,
            'Another PREPARED recovery journal is pending reconciliation'
          );
        }
        const entry = Object.freeze({
          journalId: journalEntry.journalId,
          accountId: this.#accountId,
          phase: 'PREPARED',
          operation: String(journalEntry.operation || 'cross-device-recovery'),
          targetGeneration: journalEntry.targetGeneration,
          targetCheckpointSeq: journalEntry.targetCheckpointSeq,
          targetStateHash: journalEntry.targetStateHash,
          envelopeId: journalEntry.envelopeId || null,
          receiptHash: null,
          updatedAtMs: nowMs,
        });
        journal.push(entry);
        const nextRev = Math.max(1, state.revision + 1);
        const nextState = { ...state, revision: nextRev, recoveryJournal: journal };
        const sealed = sealEnvelope(key, this.#accountId, nextRev, validated.operationId, nextState, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
        return entry;
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async commitRecoveryState(auth, { journalId, entries, vaultMeta, nowMs = Date.now(), signal = null } = {}) {
    const validated = this.#authorize(auth, VaultOperation.RESTORE, { nowMs, signal });
    const normalizedEntries = entries !== undefined
      ? (entries.length === 0 ? [] : validateFinancialEntries(entries, this.#accountId))
      : null;
    return this.#withAccountLock(async () => {
      const key = this.#acquireKey();
      try {
        const state = await this.#readState(key);
        const journal = Array.isArray(state.recoveryJournal) ? [...state.recoveryJournal] : [];
        const idx = journal.findIndex(j => j.journalId === journalId && j.phase === 'PREPARED');
        if (idx < 0) {
          throw new VaultStorageError(VaultErrorCode.TRANSACTION_ABORTED, `No PREPARED recovery journal for ${journalId}`);
        }
        const cur = state.vaultMeta || defaultVaultMeta(this.#accountId);
        assertMonotonicVaultMeta(this.#accountId, cur, vaultMeta);
        const nextMeta = Object.freeze({
          accountId: this.#accountId,
          vaultGeneration: vaultMeta.vaultGeneration,
          checkpointSeq: vaultMeta.checkpointSeq,
          stateHash: vaultMeta.stateHash,
          lastReceiptHash: vaultMeta.lastReceiptHash,
          authorityMode: vaultMeta.authorityMode,
          updatedAtMs: nowMs,
        });
        journal[idx] = Object.freeze({
          ...journal[idx],
          phase: 'COMMITTED',
          receiptHash: vaultMeta.lastReceiptHash,
          updatedAtMs: nowMs,
        });
        const nextRev = Math.max(1, state.revision + 1);
        const nextState = {
          ...state,
          revision: nextRev,
          entries: normalizedEntries !== null ? normalizedEntries : state.entries,
          vaultMeta: nextMeta,
          recoveryJournal: journal,
        };
        const sealed = sealEnvelope(key, this.#accountId, nextRev, validated.operationId, nextState, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
        this.#unlocked = true;
        return Object.freeze({ committed: true, journalId, vaultMeta: nextMeta });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async abortPendingJournal(auth, journalId, { nowMs = Date.now(), signal = null } = {}) {
    const validated = this.#authorize(auth, VaultOperation.RECOVER_RECEIPT, { nowMs, signal });
    return this.#withAccountLock(async () => {
      const key = this.#acquireKey();
      try {
        const state = await this.#readState(key);
        const journal = Array.isArray(state.recoveryJournal) ? [...state.recoveryJournal] : [];
        const idx = journal.findIndex(j => j.journalId === journalId && j.phase === 'PREPARED');
        if (idx < 0) {
          return Object.freeze({ aborted: false, alreadyReconciled: true, journalId });
        }
        journal[idx] = Object.freeze({ ...journal[idx], phase: 'ABORTED', updatedAtMs: nowMs });
        const nextRev = Math.max(1, state.revision + 1);
        const nextState = { ...state, revision: nextRev, recoveryJournal: journal };
        const sealed = sealEnvelope(key, this.#accountId, nextRev, validated.operationId, nextState, 'vault');
        await atomicWritePrivateFile(this.vaultFilePath, sealed, { platform: this.#hostPlatform, signal });
        return Object.freeze({ aborted: true, alreadyReconciled: false, journalId });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async lock() {
    this.#unlocked = false;
    return Object.freeze({ locked: true, accountId: this.#accountId });
  }

  /**
   * R01.2: Destructive wipe requires dedicated native authorization (VaultOperation.WIPE).
   */
  async wipe(auth, { nowMs = Date.now(), signal = null } = {}) {
    this.#authorize(auth, VaultOperation.WIPE, { nowMs, signal });
    const release = await acquireExclusiveLock(this.lockFilePath, this.#accountId, {
      platform: this.#hostPlatform,
      signal,
    });
    try {
      this.#unlocked = false;
      await rm(this.accountDir, { recursive: true, force: true });
      return Object.freeze({ wiped: true, accountId: this.#accountId });
    } finally {
      await release();
    }
  }
}

/**
 * Parses the JSON output emitted strictly between JSON_BEGIN_MARKER and JSON_END_MARKER.
 * Avoids corruption from PRAGMA stdout lines (such as "wal") preceding the query.
 */
export function parseMarkedSqlCipherJson(rawStdout) {
  const text = Buffer.isBuffer(rawStdout) ? rawStdout.toString('utf8') : String(rawStdout || '');
  const startIdx = text.indexOf(JSON_BEGIN_MARKER);
  const endIdx = text.indexOf(JSON_END_MARKER, startIdx >= 0 ? startIdx + JSON_BEGIN_MARKER.length : 0);
  if (startIdx < 0 || endIdx < 0) {
    throw new VaultStorageError(
      VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
      'SQLCipher JSON output markers missing or truncated'
    );
  }
  const body = text.slice(startIdx + JSON_BEGIN_MARKER.length, endIdx).trim();
  if (!body) return [];
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new VaultStorageError(
      VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
      'SQLCipher emitted malformed JSON payload'
    );
  }
  if (!Array.isArray(parsed)) {
    throw new VaultStorageError(
      VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
      'SQLCipher JSON result must be an array'
    );
  }
  return parsed;
}

/**
 * Evaluates SQLCipher 4 PRAGMA cipher_integrity_check (must return 0 rows)
 * and SQLite PRAGMA integrity_check (must return exactly 1 row "ok").
 */
export function evaluateSqlCipherIntegrityResults(cipherRows, sqliteRows) {
  if (!Array.isArray(cipherRows) || !Array.isArray(sqliteRows)) {
    return Object.freeze({ valid: false, reason: 'NON_ARRAY_INTEGRITY_RESULT' });
  }
  if (cipherRows.length !== 0) {
    return Object.freeze({ valid: false, reason: 'CIPHER_INTEGRITY_ERRORS', errorRowCount: cipherRows.length });
  }
  if (sqliteRows.length !== 1) {
    return Object.freeze({ valid: false, reason: 'SQLITE_INTEGRITY_ROW_COUNT', rowCount: sqliteRows.length });
  }
  const firstVal = Object.values(sqliteRows[0] || {})[0];
  if (firstVal !== 'ok') {
    return Object.freeze({ valid: false, reason: 'SQLITE_INTEGRITY_NOT_OK' });
  }
  return Object.freeze({ valid: true, reason: 'OK' });
}

function escapeSqlLiteral(s) {
  return String(s).replaceAll("'", "''");
}

/**
 * Spawns SQLCipher asynchronously with Buffer stdin (never JS string for key)
 * and AbortSignal cancellation (SIGKILL on abort).
 */
function defaultAsyncSpawnRunner(bin, args, { inputBuffer, timeoutMs = 15000, signal = null } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) {
      rejectPromise(new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before spawning SQLCipher'));
      return;
    }
    const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const stdoutChunks = [];
    let settled = false;
    let aborted = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch {}
    }, timeoutMs);

    const onAbort = () => {
      aborted = true;
      try { child.kill('SIGKILL'); } catch {}
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    child.stdout.on('data', chunk => stdoutChunks.push(chunk));
    // Drain stderr without retaining or logging secret-adjacent diagnostics.
    child.stderr.on('data', () => {});

    child.on('error', err => {
      if (settled) return;
      settled = true;
      cleanup();
      resolvePromise({ status: null, error: err, stdout: Buffer.alloc(0), aborted, timedOut });
    });

    child.on('close', code => {
      if (settled) return;
      settled = true;
      cleanup();
      const stdout = Buffer.concat(stdoutChunks);
      resolvePromise({ status: code, error: null, stdout, aborted, timedOut });
    });

    child.stdin.on('error', () => {});
    if (inputBuffer) {
      child.stdin.end(inputBuffer);
    } else {
      child.stdin.end();
    }
  });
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
  #authority;
  #platform;
  #hostPlatform;
  #binaryPath;
  #probeRunner;
  #execRunner;
  #unlocked = false;

  constructor({
    rootDir,
    accountId,
    keyProvider,
    authority,
    platform = detectPlatform(),
    hostPlatform = process.platform,
    binaryPath = process.platform === 'win32' ? 'sqlcipher.exe' : 'sqlcipher',
    runner = null,
    asyncRunner = null,
  }) {
    assertValidAccountId(accountId);
    if (!keyProvider || typeof keyProvider.retrieveKey !== 'function') {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Valid keyProvider required');
    }
    this.#authority = assertVaultAuthority(authority);
    this.#rootDir = resolve(rootDir);
    this.#accountId = accountId;
    this.#keyProvider = keyProvider;
    this.#platform = platform;
    this.#hostPlatform = hostPlatform;
    this.#binaryPath = binaryPath;
    this.#probeRunner = runner || spawnSync;
    this.#execRunner = asyncRunner || (runner
      ? async (bin, args, opts) => {
          if (opts.signal?.aborted) {
            throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before SQLCipher execution');
          }
          const res = runner(bin, args, { input: opts.inputBuffer, timeout: opts.timeoutMs });
          const stdout = Buffer.isBuffer(res?.stdout) ? res.stdout : Buffer.from(String(res?.stdout || ''), 'utf8');
          return { status: res?.status ?? null, error: res?.error ?? null, stdout, aborted: Boolean(opts.signal?.aborted), timedOut: false };
        }
      : defaultAsyncSpawnRunner);

    const isNativeProcess = !runner && !asyncRunner;
    this.capabilities = Object.freeze({
      schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
      platform: this.#platform,
      storageEngine: VaultStorageEngine.NATIVE_SQLCIPHER_4,
      keyCustodyBackend: keyProvider.backend,
      keyCustodyExecutionMode: keyProvider.executionMode || ProviderExecutionMode.IN_MEMORY_TEST_ONLY,
      sqlCipherExecutionMode: isNativeProcess ? ProviderExecutionMode.NATIVE_OS_PROCESS : ProviderExecutionMode.INJECTED_SIMULATION,
      plaintextFallbackAllowed: false,
      atomicTransactions: true,
      perOperationAuthorization: true,
      nativeBoundaryAuthorization: true,
      accountIsolated: true,
    });
    assertValidVaultAdapter(this);
  }

  get accountDir() {
    return join(this.#rootDir, this.#accountId);
  }

  get dbPath() {
    return join(this.accountDir, 'vault.sqlcipher.db');
  }

  get lockFilePath() {
    return join(this.accountDir, 'vault.sqlcipher.lock');
  }

  #authorize(auth, operation, { nowMs = Date.now(), signal = null } = {}) {
    return this.#authority.verifyAndConsume(
      auth,
      { accountId: this.#accountId, operation, platform: this.#platform },
      { nowMs, signal }
    );
  }

  async #withAccountLock(fn, { signal = null } = {}) {
    const release = await acquireExclusiveLock(this.lockFilePath, this.#accountId, {
      platform: this.#hostPlatform,
      signal,
    });
    try {
      return await fn();
    } finally {
      await release();
    }
  }

  probeOfficialSqlCipher() {
    const res = this.#probeRunner(this.#binaryPath, [':memory:', 'PRAGMA cipher_version;'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    const ver = (Buffer.isBuffer(res?.stdout) ? res.stdout.toString('utf8') : String(res?.stdout || '')).trim();
    if (res?.error || res?.status !== 0 || !/^4\.\d+/.test(ver)) {
      return Object.freeze({ available: false, cipherVersion: null });
    }
    return Object.freeze({ available: true, cipherVersion: ver });
  }

  /**
   * Builds SQLCipher stdin as a Buffer (avoiding immutable JS strings containing key hex),
   * runs with AbortSignal support, and zeroes the input Buffer in finally.
   */
  async #execSqlCipher(sqlBody, keyBuf, { targetDbPath = this.dbPath, signal = null, timeoutMs = 15000, extraKeyBindings = null } = {}) {
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before SQLCipher execution');
    }
    const probe = this.probeOfficialSqlCipher();
    if (!probe.available) {
      throw new VaultStorageError(
        VaultErrorCode.SQLCIPHER_BINARY_UNAVAILABLE,
        `Official SQLCipher 4 binary unavailable (${this.#binaryPath}); plaintext sqlite3 fallback is strictly forbidden`
      );
    }

    const keyHexBuf = hexEncodeToBuffer(keyBuf);
    const parts = [
      Buffer.from('.bail on\nPRAGMA key = "x\'', 'ascii'),
      keyHexBuf,
      Buffer.from('\'";\nPRAGMA cipher_compatibility = 4;\nPRAGMA busy_timeout = 5000;\nPRAGMA journal_mode = WAL;\nPRAGMA synchronous = FULL;\nPRAGMA foreign_keys = ON;\n', 'ascii'),
    ];
    if (Array.isArray(extraKeyBindings)) {
      for (const b of extraKeyBindings) parts.push(b);
    } else {
      parts.push(Buffer.from(sqlBody, 'utf8'));
    }
    parts.push(Buffer.from('\n', 'ascii'));
    const inputBuffer = Buffer.concat(parts);
    keyHexBuf.fill(0);
    if (Array.isArray(extraKeyBindings)) {
      for (const b of extraKeyBindings) b.fill(0);
    }

    let res;
    try {
      res = await this.#execRunner(this.#binaryPath, [targetDbPath], { inputBuffer, timeoutMs, signal });
    } finally {
      inputBuffer.fill(0);
    }
    if (res.aborted || signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'SQLCipher operation cancelled');
    }
    if (res.timedOut) {
      throw new VaultStorageError(VaultErrorCode.TRANSACTION_ABORTED, 'SQLCipher operation timed out');
    }
    if (res.error || res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
        `SQLCipher execution failed (exit=${res.status})`
      );
    }
    return res.stdout;
  }

  async #execMarkedJsonQuery(querySql, keyBuf, opts = {}) {
    const body = [
      '.mode json',
      `.print ${JSON_BEGIN_MARKER}`,
      querySql,
      `.print ${JSON_END_MARKER}`,
    ].join('\n');
    const stdout = await this.#execSqlCipher(body, keyBuf, opts);
    return parseMarkedSqlCipherJson(stdout);
  }

  async #verifyDbFileStrict(targetDbPath, keyBuf, { signal = null } = {}) {
    const cipherRows = await this.#execMarkedJsonQuery('PRAGMA cipher_integrity_check;', keyBuf, { targetDbPath, signal });
    const sqliteRows = await this.#execMarkedJsonQuery('PRAGMA integrity_check;', keyBuf, { targetDbPath, signal });
    const evalRes = evaluateSqlCipherIntegrityResults(cipherRows, sqliteRows);
    if (!evalRes.valid) {
      throw new VaultStorageError(
        VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED,
        `SQLCipher integrity verification failed: ${evalRes.reason}`
      );
    }
    return evalRes;
  }

  async open(auth, { nowMs = Date.now(), signal = null } = {}) {
    this.#authorize(auth, VaultOperation.OVERVIEW, { nowMs, signal });
    await ensurePrivateDir(this.accountDir, this.#hostPlatform);
    return this.#withAccountLock(async () => {
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      try {
        await this.#execSqlCipher(
          [
            'BEGIN IMMEDIATE;',
            'CREATE TABLE IF NOT EXISTS ledger_entries (entry_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, occurred_at_ms INTEGER NOT NULL);',
            'CREATE TABLE IF NOT EXISTS operation_receipts (operation_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, entries_count INTEGER NOT NULL, batch_digest TEXT NOT NULL, committed_at_ms INTEGER NOT NULL);',
            'CREATE TABLE IF NOT EXISTS vault_meta (account_id TEXT PRIMARY KEY, vault_generation INTEGER NOT NULL, checkpoint_seq INTEGER NOT NULL, state_hash TEXT NOT NULL, last_receipt_hash TEXT NOT NULL, authority_mode TEXT NOT NULL, updated_at_ms INTEGER NOT NULL);',
            'CREATE TABLE IF NOT EXISTS recovery_journal (journal_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, phase TEXT NOT NULL, operation TEXT NOT NULL, target_generation INTEGER NOT NULL, target_checkpoint_seq INTEGER NOT NULL, target_state_hash TEXT NOT NULL, envelope_id TEXT, receipt_hash TEXT, updated_at_ms INTEGER NOT NULL);',
            'COMMIT;',
          ].join('\n'),
          key,
          { signal }
        );
        await enforcePrivateFileMode(this.dbPath, this.#hostPlatform);
        await enforcePrivateDbSidecars(this.dbPath, this.#hostPlatform);
        await this.#verifyDbFileStrict(this.dbPath, key, { signal });
        this.#unlocked = true;
        return Object.freeze({ opened: true, accountId: this.#accountId, storageEngine: this.capabilities.storageEngine });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async appendTransaction(auth, entries, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    const validated = this.#authorize(auth, VaultOperation.APPEND, { nowMs, signal });
    const normalized = validateFinancialEntries(entries, this.#accountId);
    return this.#withAccountLock(async () => {
      await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      try {
        const batchDigest = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
        const stmts = ['BEGIN IMMEDIATE;'];
        for (const e of normalized) {
          stmts.push(
            `INSERT INTO ledger_entries(entry_id,account_id,amount_cents,currency,category,description,occurred_at_ms) VALUES('${escapeSqlLiteral(e.entryId)}','${escapeSqlLiteral(e.accountId)}',${e.amountCents},'${escapeSqlLiteral(e.currency)}','${escapeSqlLiteral(e.category)}','${escapeSqlLiteral(e.description)}',${e.occurredAtMs});`
          );
        }
        stmts.push(
          `INSERT INTO operation_receipts(operation_id,account_id,entries_count,batch_digest,committed_at_ms) VALUES('${escapeSqlLiteral(validated.operationId)}','${escapeSqlLiteral(this.#accountId)}',${normalized.length},'${batchDigest}',${nowMs});`,
          'COMMIT;'
        );
        await this.#execSqlCipher(stmts.join('\n'), key, { signal });
        await enforcePrivateDbSidecars(this.dbPath, this.#hostPlatform);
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
    }, { signal });
  }

  async getOverview(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#authorize(auth, VaultOperation.OVERVIEW, { nowMs, signal });
    await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const rows = await this.#execMarkedJsonQuery(
        `SELECT currency, COUNT(*) AS cnt, COALESCE(SUM(amount_cents),0) AS total FROM ledger_entries WHERE account_id='${escapeSqlLiteral(this.#accountId)}' GROUP BY currency;`,
        key,
        { signal }
      );
      const totalsByCurrency = {};
      let entryCount = 0;
      for (const r of rows) {
        totalsByCurrency[r.currency] = Number(r.total);
        entryCount += Number(r.cnt);
      }
      return Object.freeze({
        accountId: this.#accountId,
        entryCount,
        totalsByCurrency: Object.freeze(totalsByCurrency),
        rawRows: Object.freeze(rows),
      });
    } finally {
      key.fill(0);
    }
  }

  async getHistory(auth, { limit = 50, offset = 0, nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#authorize(auth, VaultOperation.HISTORY, { nowMs, signal });
    await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
    const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 500));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const entries = await this.#execMarkedJsonQuery(
        `SELECT entry_id, account_id, amount_cents, currency, category, description, occurred_at_ms FROM ledger_entries WHERE account_id='${escapeSqlLiteral(this.#accountId)}' ORDER BY occurred_at_ms ASC LIMIT ${safeLimit} OFFSET ${safeOffset};`,
        key,
        { signal }
      );
      return Object.freeze({ accountId: this.#accountId, entries: Object.freeze(entries) });
    } finally {
      key.fill(0);
    }
  }

  async recoverReceipt(auth, targetOperationId, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    assertValidOperationId(targetOperationId);
    this.#authorize(auth, VaultOperation.RECOVER_RECEIPT, { nowMs, signal });
    await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const rows = await this.#execMarkedJsonQuery(
        `SELECT operation_id, account_id, entries_count, batch_digest, committed_at_ms FROM operation_receipts WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND operation_id='${escapeSqlLiteral(targetOperationId)}';`,
        key,
        { signal }
      );
      return Object.freeze({ accountId: this.#accountId, targetOperationId, found: rows.length === 1, receipt: rows[0] || null });
    } finally {
      key.fill(0);
    }
  }

  async verifyIntegrity({ signal = null } = {}) {
    const dirCheck = await assertSecurePosixPath(this.accountDir, { isDir: true, platform: this.#hostPlatform });
    const fileCheck = await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      await this.#verifyDbFileStrict(this.dbPath, key, { signal });
      return Object.freeze({
        valid: true,
        accountId: this.#accountId,
        posixMode: fileCheck.posixMode,
        dirPosixMode: dirCheck.posixMode,
      });
    } finally {
      key.fill(0);
    }
  }

  /**
   * R01.2: WAL-consistent encrypted SQLCipher backup.
   * Under exclusive account lock: checkpoints WAL (TRUNCATE) and exports an
   * encrypted SQLCipher 4 database via ATTACH ... KEY + sqlcipher_export() into
   * an isolated 0600 staging file, then verifies cipher_integrity_check +
   * integrity_check on the exported file before returning bytes.
   */
  async exportEncryptedBackup(auth, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#authorize(auth, VaultOperation.EXPORT, { nowMs, signal });
    return this.#withAccountLock(async () => {
      await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
      const stageDir = join(this.accountDir, `backup-stage-${process.pid}-${randomBytes(6).toString('hex')}`);
      const exportPath = join(stageDir, 'backup.sqlcipher.db');
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      const exportKeyHex = hexEncodeToBuffer(key);
      try {
        await ensurePrivateDir(stageDir, this.#hostPlatform);
        const bindings = [
          Buffer.from('PRAGMA wal_checkpoint(TRUNCATE);\n', 'ascii'),
          Buffer.from(`ATTACH DATABASE '${escapeSqlLiteral(exportPath)}' AS backup KEY "x'`, 'utf8'),
          Buffer.from(exportKeyHex),
          Buffer.from('\'";\nSELECT sqlcipher_export(\'backup\');\nDETACH DATABASE backup;\n', 'ascii'),
        ];
        await this.#execSqlCipher('', key, { signal, extraKeyBindings: bindings });
        await enforcePrivateFileMode(exportPath, this.#hostPlatform);
        await this.#verifyDbFileStrict(exportPath, key, { signal });
        const raw = await readFile(exportPath);
        return Object.freeze({
          accountId: this.#accountId,
          backupSha256: createHash('sha256').update(raw).digest('hex'),
          bytes: raw,
        });
      } finally {
        exportKeyHex.fill(0);
        key.fill(0);
        await rm(stageDir, { recursive: true, force: true }).catch(() => {});
      }
    }, { signal });
  }

  /**
   * R01.2: Isolated staging restore with safe rollback.
   * 1. Writes backup bytes into an isolated staging dir (0700/0600).
   * 2. Verifies cipher_integrity_check (0 rows), integrity_check ("ok"),
   *    required tables, and account isolation (0 foreign-account rows) on the
   *    STAGING file BEFORE touching the live database.
   * 3. Preserves a rollback copy of the live database until swap + post-swap
   *    verification succeed; automatically restores rollback copy on failure.
   */
  async restoreEncryptedBackup(auth, backupBytes, { nowMs = Date.now(), signal = null, beforeSwapHook = null } = {}) {
    this.#authorize(auth, VaultOperation.RESTORE, { nowMs, signal });
    if (!Buffer.isBuffer(backupBytes) || backupBytes.length === 0) {
      throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Backup bytes must be a non-empty Buffer');
    }
    return this.#withAccountLock(async () => {
      await ensurePrivateDir(this.accountDir, this.#hostPlatform);
      const stageDir = join(this.accountDir, `restore-stage-${process.pid}-${randomBytes(6).toString('hex')}`);
      const stageDbPath = join(stageDir, 'staged.sqlcipher.db');
      const rollbackDbPath = join(stageDir, 'rollback.sqlcipher.db');
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      let hadExistingDb = false;
      let swapped = false;
      try {
        await ensurePrivateDir(stageDir, this.#hostPlatform);
        await atomicWritePrivateFile(stageDbPath, backupBytes, { platform: this.#hostPlatform, signal });

        // Validate staged backup BEFORE touching live DB.
        await this.#verifyDbFileStrict(stageDbPath, key, { signal });

        const tables = await this.#execMarkedJsonQuery(
          "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ledger_entries','operation_receipts') ORDER BY name;",
          key,
          { targetDbPath: stageDbPath, signal }
        );
        if (tables.length !== 2) {
          throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Staged backup missing required ledger tables');
        }
        const foreignRows = await this.#execMarkedJsonQuery(
          `SELECT (SELECT COUNT(*) FROM ledger_entries WHERE account_id != '${escapeSqlLiteral(this.#accountId)}') + (SELECT COUNT(*) FROM operation_receipts WHERE account_id != '${escapeSqlLiteral(this.#accountId)}') AS cnt;`,
          key,
          { targetDbPath: stageDbPath, signal }
        );
        if (Number(foreignRows[0]?.cnt || 0) !== 0) {
          throw new VaultStorageError(VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Staged backup contains foreign accountId rows');
        }

        if (typeof beforeSwapHook === 'function') {
          await beforeSwapHook({ stageDbPath, signal });
        }
        if (signal?.aborted) {
          throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Restore cancelled before live swap');
        }

        // Preserve existing DB for rollback if present.
        try {
          await stat(this.dbPath);
          hadExistingDb = true;
          await copyFile(this.dbPath, rollbackDbPath);
          await enforcePrivateFileMode(rollbackDbPath, this.#hostPlatform);
        } catch (err) {
          if (err?.code !== 'ENOENT') throw err;
        }

        // Remove stale WAL/SHM sidecars of the replaced DB and atomically swap staged DB in.
        await unlink(`${this.dbPath}-wal`).catch(() => {});
        await unlink(`${this.dbPath}-shm`).catch(() => {});
        await enforcePrivateFileMode(stageDbPath, this.#hostPlatform);
        await rename(stageDbPath, this.dbPath);
        swapped = true;
        await fsyncDirectoryStrict(this.accountDir, this.#hostPlatform);

        // Post-swap verification on live path.
        await this.#verifyDbFileStrict(this.dbPath, key, { signal });
        this.#unlocked = true;
        return Object.freeze({ restored: true, accountId: this.#accountId });
      } catch (err) {
        if (swapped && hadExistingDb) {
          await unlink(`${this.dbPath}-wal`).catch(() => {});
          await unlink(`${this.dbPath}-shm`).catch(() => {});
          await rename(rollbackDbPath, this.dbPath).catch(() => {});
          await fsyncDirectoryStrict(this.accountDir, this.#hostPlatform).catch(() => {});
        }
        throw err;
      } finally {
        key.fill(0);
        await rm(stageDir, { recursive: true, force: true }).catch(() => {});
      }
    }, { signal });
  }

  async #readVaultMetaWithKey(key, { signal = null } = {}) {
    const rows = await this.#execMarkedJsonQuery(
      `SELECT account_id, vault_generation, checkpoint_seq, state_hash, last_receipt_hash, authority_mode, updated_at_ms FROM vault_meta WHERE account_id='${escapeSqlLiteral(this.#accountId)}';`,
      key,
      { signal }
    );
    if (rows.length === 0) return defaultVaultMeta(this.#accountId);
    const r = rows[0];
    return Object.freeze({
      accountId: r.account_id,
      vaultGeneration: Number(r.vault_generation),
      checkpointSeq: Number(r.checkpoint_seq),
      stateHash: r.state_hash,
      lastReceiptHash: r.last_receipt_hash,
      authorityMode: r.authority_mode,
      updatedAtMs: Number(r.updated_at_ms),
    });
  }

  async getVaultMeta({ signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      return await this.#readVaultMetaWithKey(key, { signal });
    } finally {
      key.fill(0);
    }
  }

  async getPendingJournal({ signal = null } = {}) {
    await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
    const key = this.#keyProvider.retrieveKey(this.#accountId);
    try {
      const rows = await this.#execMarkedJsonQuery(
        `SELECT journal_id, account_id, phase, operation, target_generation, target_checkpoint_seq, target_state_hash, envelope_id, receipt_hash, updated_at_ms FROM recovery_journal WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND phase='PREPARED' ORDER BY updated_at_ms DESC LIMIT 1;`,
        key,
        { signal }
      );
      if (rows.length === 0) return null;
      const r = rows[0];
      return Object.freeze({
        journalId: r.journal_id,
        accountId: r.account_id,
        phase: r.phase,
        operation: r.operation,
        targetGeneration: Number(r.target_generation),
        targetCheckpointSeq: Number(r.target_checkpoint_seq),
        targetStateHash: r.target_state_hash,
        envelopeId: r.envelope_id || null,
        receiptHash: r.receipt_hash || null,
        updatedAtMs: Number(r.updated_at_ms),
      });
    } finally {
      key.fill(0);
    }
  }

  async updateVaultMeta(auth, vaultMeta, { nowMs = Date.now(), signal = null } = {}) {
    if (!this.#unlocked) throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Vault is locked');
    this.#authorize(auth, VaultOperation.APPEND, { nowMs, signal });
    return this.#withAccountLock(async () => {
      await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      try {
        const cur = await this.#readVaultMetaWithKey(key, { signal });
        assertMonotonicVaultMeta(this.#accountId, cur, vaultMeta);
        await this.#execSqlCipher(
          [
            'BEGIN IMMEDIATE;',
            `INSERT INTO vault_meta(account_id,vault_generation,checkpoint_seq,state_hash,last_receipt_hash,authority_mode,updated_at_ms) VALUES('${escapeSqlLiteral(this.#accountId)}',${vaultMeta.vaultGeneration},${vaultMeta.checkpointSeq},'${escapeSqlLiteral(vaultMeta.stateHash)}','${escapeSqlLiteral(vaultMeta.lastReceiptHash)}','${escapeSqlLiteral(vaultMeta.authorityMode)}',${nowMs}) ON CONFLICT(account_id) DO UPDATE SET vault_generation=excluded.vault_generation, checkpoint_seq=excluded.checkpoint_seq, state_hash=excluded.state_hash, last_receipt_hash=excluded.last_receipt_hash, authority_mode=excluded.authority_mode, updated_at_ms=excluded.updated_at_ms;`,
            'COMMIT;',
          ].join('\n'),
          key,
          { signal }
        );
        await enforcePrivateDbSidecars(this.dbPath, this.#hostPlatform);
        return Object.freeze({
          accountId: this.#accountId,
          vaultGeneration: vaultMeta.vaultGeneration,
          checkpointSeq: vaultMeta.checkpointSeq,
          stateHash: vaultMeta.stateHash,
          lastReceiptHash: vaultMeta.lastReceiptHash,
          authorityMode: vaultMeta.authorityMode,
          updatedAtMs: nowMs,
        });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async prepareRecoveryJournal(auth, journalEntry, { nowMs = Date.now(), signal = null } = {}) {
    this.#authorize(auth, VaultOperation.RESTORE, { nowMs, signal });
    if (!journalEntry || typeof journalEntry.journalId !== 'string' || journalEntry.journalId.length < 8) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Valid journalId required');
    }
    return this.#withAccountLock(async () => {
      await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      try {
        const existing = await this.#execMarkedJsonQuery(
          `SELECT COUNT(*) AS cnt FROM recovery_journal WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND phase='PREPARED';`,
          key,
          { signal }
        );
        if (Number(existing[0]?.cnt || 0) > 0) {
          throw new VaultStorageError(
            VaultErrorCode.TRANSACTION_ABORTED,
            'Another PREPARED recovery journal is pending reconciliation'
          );
        }
        const envSql = journalEntry.envelopeId ? `'${escapeSqlLiteral(journalEntry.envelopeId)}'` : 'NULL';
        await this.#execSqlCipher(
          [
            'BEGIN IMMEDIATE;',
            `INSERT INTO recovery_journal(journal_id,account_id,phase,operation,target_generation,target_checkpoint_seq,target_state_hash,envelope_id,receipt_hash,updated_at_ms) VALUES('${escapeSqlLiteral(journalEntry.journalId)}','${escapeSqlLiteral(this.#accountId)}','PREPARED','${escapeSqlLiteral(journalEntry.operation || 'cross-device-recovery')}',${journalEntry.targetGeneration},${journalEntry.targetCheckpointSeq},'${escapeSqlLiteral(journalEntry.targetStateHash)}',${envSql},NULL,${nowMs});`,
            'COMMIT;',
          ].join('\n'),
          key,
          { signal }
        );
        await enforcePrivateDbSidecars(this.dbPath, this.#hostPlatform);
        return Object.freeze({
          journalId: journalEntry.journalId,
          accountId: this.#accountId,
          phase: 'PREPARED',
          operation: String(journalEntry.operation || 'cross-device-recovery'),
          targetGeneration: journalEntry.targetGeneration,
          targetCheckpointSeq: journalEntry.targetCheckpointSeq,
          targetStateHash: journalEntry.targetStateHash,
          envelopeId: journalEntry.envelopeId || null,
          receiptHash: null,
          updatedAtMs: nowMs,
        });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async commitRecoveryState(auth, { journalId, entries, vaultMeta, nowMs = Date.now(), signal = null } = {}) {
    this.#authorize(auth, VaultOperation.RESTORE, { nowMs, signal });
    const normalizedEntries = entries !== undefined
      ? (entries.length === 0 ? [] : validateFinancialEntries(entries, this.#accountId))
      : null;
    return this.#withAccountLock(async () => {
      await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      try {
        const pending = await this.#execMarkedJsonQuery(
          `SELECT journal_id FROM recovery_journal WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND journal_id='${escapeSqlLiteral(journalId)}' AND phase='PREPARED';`,
          key,
          { signal }
        );
        if (pending.length !== 1) {
          throw new VaultStorageError(VaultErrorCode.TRANSACTION_ABORTED, `No PREPARED recovery journal for ${journalId}`);
        }
        const cur = await this.#readVaultMetaWithKey(key, { signal });
        assertMonotonicVaultMeta(this.#accountId, cur, vaultMeta);
        const stmts = ['BEGIN IMMEDIATE;'];
        if (normalizedEntries !== null) {
          stmts.push(`DELETE FROM ledger_entries WHERE account_id='${escapeSqlLiteral(this.#accountId)}';`);
          for (const e of normalizedEntries) {
            stmts.push(
              `INSERT INTO ledger_entries(entry_id,account_id,amount_cents,currency,category,description,occurred_at_ms) VALUES('${escapeSqlLiteral(e.entryId)}','${escapeSqlLiteral(e.accountId)}',${e.amountCents},'${escapeSqlLiteral(e.currency)}','${escapeSqlLiteral(e.category)}','${escapeSqlLiteral(e.description)}',${e.occurredAtMs});`
            );
          }
        }
        stmts.push(
          `INSERT INTO vault_meta(account_id,vault_generation,checkpoint_seq,state_hash,last_receipt_hash,authority_mode,updated_at_ms) VALUES('${escapeSqlLiteral(this.#accountId)}',${vaultMeta.vaultGeneration},${vaultMeta.checkpointSeq},'${escapeSqlLiteral(vaultMeta.stateHash)}','${escapeSqlLiteral(vaultMeta.lastReceiptHash)}','${escapeSqlLiteral(vaultMeta.authorityMode)}',${nowMs}) ON CONFLICT(account_id) DO UPDATE SET vault_generation=excluded.vault_generation, checkpoint_seq=excluded.checkpoint_seq, state_hash=excluded.state_hash, last_receipt_hash=excluded.last_receipt_hash, authority_mode=excluded.authority_mode, updated_at_ms=excluded.updated_at_ms;`,
          `UPDATE recovery_journal SET phase='COMMITTED', receipt_hash='${escapeSqlLiteral(vaultMeta.lastReceiptHash)}', updated_at_ms=${nowMs} WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND journal_id='${escapeSqlLiteral(journalId)}' AND phase='PREPARED';`,
          'COMMIT;'
        );
        await this.#execSqlCipher(stmts.join('\n'), key, { signal });
        await enforcePrivateDbSidecars(this.dbPath, this.#hostPlatform);
        this.#unlocked = true;
        return Object.freeze({
          committed: true,
          journalId,
          vaultMeta: Object.freeze({
            accountId: this.#accountId,
            vaultGeneration: vaultMeta.vaultGeneration,
            checkpointSeq: vaultMeta.checkpointSeq,
            stateHash: vaultMeta.stateHash,
            lastReceiptHash: vaultMeta.lastReceiptHash,
            authorityMode: vaultMeta.authorityMode,
            updatedAtMs: nowMs,
          }),
        });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async abortPendingJournal(auth, journalId, { nowMs = Date.now(), signal = null } = {}) {
    this.#authorize(auth, VaultOperation.RECOVER_RECEIPT, { nowMs, signal });
    return this.#withAccountLock(async () => {
      await assertSecurePosixPath(this.dbPath, { isDir: false, platform: this.#hostPlatform });
      const key = this.#keyProvider.retrieveKey(this.#accountId);
      try {
        const pending = await this.#execMarkedJsonQuery(
          `SELECT journal_id FROM recovery_journal WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND journal_id='${escapeSqlLiteral(journalId)}' AND phase='PREPARED';`,
          key,
          { signal }
        );
        if (pending.length === 0) {
          return Object.freeze({ aborted: false, alreadyReconciled: true, journalId });
        }
        await this.#execSqlCipher(
          [
            'BEGIN IMMEDIATE;',
            `UPDATE recovery_journal SET phase='ABORTED', updated_at_ms=${nowMs} WHERE account_id='${escapeSqlLiteral(this.#accountId)}' AND journal_id='${escapeSqlLiteral(journalId)}' AND phase='PREPARED';`,
            'COMMIT;',
          ].join('\n'),
          key,
          { signal }
        );
        await enforcePrivateDbSidecars(this.dbPath, this.#hostPlatform);
        return Object.freeze({ aborted: true, alreadyReconciled: false, journalId });
      } finally {
        key.fill(0);
      }
    }, { signal });
  }

  async lock() {
    this.#unlocked = false;
    return Object.freeze({ locked: true, accountId: this.#accountId });
  }

  /**
   * R01.2: Destructive wipe requires dedicated native authorization (VaultOperation.WIPE).
   */
  async wipe(auth, { nowMs = Date.now(), signal = null } = {}) {
    this.#authorize(auth, VaultOperation.WIPE, { nowMs, signal });
    const release = await acquireExclusiveLock(this.lockFilePath, this.#accountId, {
      platform: this.#hostPlatform,
      signal,
    });
    try {
      this.#unlocked = false;
      await rm(this.accountDir, { recursive: true, force: true });
      return Object.freeze({ wiped: true, accountId: this.#accountId });
    } finally {
      await release();
    }
  }
}
