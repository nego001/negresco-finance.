/**
 * Negresco Finance — NativeVaultStorageContractV1 (R01.1)
 *
 * Pure portable security contract shared across Android, Linux, Windows and macOS.
 * Reuses KeyPurpose / KeyState / validateKeyManifest from ./key-lifecycle.mjs.
 *
 * Security invariants (fail-closed):
 * - Zero plaintext storage or insecure fallback permitted on any platform.
 * - Per-operation authorization required (single-use operationId, strict accountId
 *   isolation, expiration bound, explicit cancellation check, no raw key bytes in
 *   authorization payloads).
 * - Explicit distinction between contract tests, native OS execution and physical QA;
 *   synthetic/test authentication mechanisms can NEVER satisfy physical QA or release gates.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { KeyPurpose, KeyState, validateKeyManifest } from './key-lifecycle.mjs';

export const VAULT_CONTRACT_SCHEMA_VERSION = 1;

export const VaultPlatform = Object.freeze({
  ANDROID: 'android',
  LINUX: 'linux',
  WINDOWS: 'windows',
  MACOS: 'macos',
});

export const VaultOperation = Object.freeze({
  OVERVIEW: 'overview',
  HISTORY: 'history',
  APPEND: 'append',
  RECOVER_RECEIPT: 'recover-receipt',
  EXPORT: 'export',
  RESTORE: 'restore',
  MIGRATE: 'migrate',
  // R01.2: destructive operation with its own dedicated native authorization.
  WIPE: 'wipe',
});

/** Operations that destroy or replace vault state and need destructive-grade assurance. */
export const DESTRUCTIVE_VAULT_OPERATIONS = Object.freeze(
  new Set([VaultOperation.RESTORE, VaultOperation.MIGRATE, VaultOperation.WIPE])
);

/**
 * Assurance is attached by the authority after a native verification step. It is
 * covered by the authority HMAC and can never be declared by the caller.
 */
export const AuthorizationAssurance = Object.freeze({
  HARDWARE_BIOMETRIC_CRYPTO_OBJECT: 'hardware-biometric-crypto-object',
  OS_USER_PRESENCE_VERIFIED: 'os-user-presence-verified',
  OS_USER_SESSION_CUSTODY: 'os-user-session-custody',
  SYNTHETIC_TEST_ONLY: 'synthetic-test-only',
});

const PRODUCTION_ASSURANCE_NON_DESTRUCTIVE = new Set([
  AuthorizationAssurance.HARDWARE_BIOMETRIC_CRYPTO_OBJECT,
  AuthorizationAssurance.OS_USER_PRESENCE_VERIFIED,
  AuthorizationAssurance.OS_USER_SESSION_CUSTODY,
]);
const PRODUCTION_ASSURANCE_DESTRUCTIVE = new Set([
  AuthorizationAssurance.HARDWARE_BIOMETRIC_CRYPTO_OBJECT,
  AuthorizationAssurance.OS_USER_PRESENCE_VERIFIED,
]);

export const VaultStorageEngine = Object.freeze({
  NATIVE_SQLCIPHER_4: 'native-sqlcipher-4',
  AUTHENTICATED_AEAD_STORE_V1: 'authenticated-aead-store-v1',
});

export const VaultKeyCustodyBackend = Object.freeze({
  ANDROID_KEYSTORE_BIOMETRIC: 'android-keystore-biometric',
  LINUX_SECRET_SERVICE: 'linux-secret-service',
  WINDOWS_DPAPI_CREDENTIAL_MANAGER: 'windows-dpapi-credential-manager',
  MACOS_KEYCHAIN_SERVICES: 'macos-keychain-services',
  EPHEMERAL_TEST_INJECTED_ONLY: 'ephemeral-test-injected-only',
});

export const VaultAuthMechanism = Object.freeze({
  ANDROID_BIOMETRIC_CRYPTO_OBJECT: 'android-biometric-crypto-object',
  LINUX_SECRET_SERVICE_SESSION: 'linux-secret-service-session',
  WINDOWS_DPAPI_CURRENT_USER: 'windows-dpapi-current-user',
  MACOS_KEYCHAIN_AUTH: 'macos-keychain-auth',
  SYNTHETIC_TEST_MECHANISM_ONLY: 'synthetic-test-mechanism-only',
});

export const VaultDurabilityMode = Object.freeze({
  WAL_FULL_SYNC: 'wal-full-sync',
  ATOMIC_RENAME_FSYNC_DIR: 'atomic-rename-fsync-dir',
  WINDOWS_FLUSH_FILE_BUFFERS: 'windows-flush-file-buffers',
  MACOS_F_FULLFSYNC: 'macos-f-fullfsync',
});

export const VaultErrorCode = Object.freeze({
  INVALID_AUTHORIZATION: 'VAULT_INVALID_AUTHORIZATION',
  AUTHORIZATION_EXPIRED: 'VAULT_AUTHORIZATION_EXPIRED',
  AUTHORIZATION_REPLAYED: 'VAULT_AUTHORIZATION_REPLAYED',
  OPERATION_SCOPE_MISMATCH: 'VAULT_OPERATION_SCOPE_MISMATCH',
  ACCOUNT_ISOLATION_VIOLATION: 'VAULT_ACCOUNT_ISOLATION_VIOLATION',
  OPERATION_CANCELLED: 'VAULT_OPERATION_CANCELLED',
  SECRET_FIELD_FORBIDDEN: 'VAULT_SECRET_FIELD_FORBIDDEN',
  PLAINTEXT_FALLBACK_FORBIDDEN: 'VAULT_PLAINTEXT_FALLBACK_FORBIDDEN',
  KEY_CUSTODY_UNAVAILABLE: 'VAULT_KEY_CUSTODY_UNAVAILABLE',
  SQLCIPHER_BINARY_UNAVAILABLE: 'VAULT_SQLCIPHER_BINARY_UNAVAILABLE',
  INTEGRITY_CORRUPTION_DETECTED: 'VAULT_INTEGRITY_CORRUPTION_DETECTED',
  CONCURRENCY_LOCK_CONFLICT: 'VAULT_CONCURRENCY_LOCK_CONFLICT',
  TRANSACTION_ABORTED: 'VAULT_TRANSACTION_ABORTED',
  VAULT_LOCKED: 'VAULT_VAULT_LOCKED',
  UNSUPPORTED_PLATFORM: 'VAULT_UNSUPPORTED_PLATFORM',
  INVALID_RECORD_PAYLOAD: 'VAULT_INVALID_RECORD_PAYLOAD',
  // R01.2 additions
  SELF_DECLARED_PROOF_FORBIDDEN: 'VAULT_SELF_DECLARED_PROOF_FORBIDDEN',
  AUTHORIZATION_NOT_ISSUED: 'VAULT_AUTHORIZATION_NOT_ISSUED',
  AUTHORIZATION_STALE_EPOCH: 'VAULT_AUTHORIZATION_STALE_EPOCH',
  DESTRUCTIVE_AUTHORIZATION_REQUIRED: 'VAULT_DESTRUCTIVE_AUTHORIZATION_REQUIRED',
  INSECURE_FILESYSTEM_STATE: 'VAULT_INSECURE_FILESYSTEM_STATE',
  DURABILITY_FAILURE: 'VAULT_DURABILITY_FAILURE',
  BACKUP_VALIDATION_FAILED: 'VAULT_BACKUP_VALIDATION_FAILED',
});

export const PLATFORM_SECURITY_PROFILES = Object.freeze({
  [VaultPlatform.ANDROID]: Object.freeze({
    platform: VaultPlatform.ANDROID,
    requiredKeyCustody: VaultKeyCustodyBackend.ANDROID_KEYSTORE_BIOMETRIC,
    preferredStorageEngine: VaultStorageEngine.NATIVE_SQLCIPHER_4,
    durability: VaultDurabilityMode.WAL_FULL_SYNC,
    backupPolicy: 'android:allowBackup=false;dataExtractionRules=deny-all',
    plaintextFallbackAllowed: false,
  }),
  [VaultPlatform.LINUX]: Object.freeze({
    platform: VaultPlatform.LINUX,
    requiredKeyCustody: VaultKeyCustodyBackend.LINUX_SECRET_SERVICE,
    preferredStorageEngine: VaultStorageEngine.NATIVE_SQLCIPHER_4,
    durability: VaultDurabilityMode.ATOMIC_RENAME_FSYNC_DIR,
    backupPolicy: 'explicit-encrypted-backup-only;dir-0700;file-0600',
    plaintextFallbackAllowed: false,
  }),
  [VaultPlatform.WINDOWS]: Object.freeze({
    platform: VaultPlatform.WINDOWS,
    requiredKeyCustody: VaultKeyCustodyBackend.WINDOWS_DPAPI_CREDENTIAL_MANAGER,
    preferredStorageEngine: VaultStorageEngine.NATIVE_SQLCIPHER_4,
    durability: VaultDurabilityMode.WINDOWS_FLUSH_FILE_BUFFERS,
    backupPolicy: 'explicit-encrypted-backup-only;acl-current-user-only',
    plaintextFallbackAllowed: false,
  }),
  [VaultPlatform.MACOS]: Object.freeze({
    platform: VaultPlatform.MACOS,
    requiredKeyCustody: VaultKeyCustodyBackend.MACOS_KEYCHAIN_SERVICES,
    preferredStorageEngine: VaultStorageEngine.NATIVE_SQLCIPHER_4,
    durability: VaultDurabilityMode.MACOS_F_FULLFSYNC,
    backupPolicy: 'explicit-encrypted-backup-only;dir-0700;file-0600;exclude-timemachine',
    plaintextFallbackAllowed: false,
  }),
});

const FORBIDDEN_SECRET_KEYS = new Set([
  'rawKey',
  'keyBytes',
  'keyHex',
  'secret',
  'password',
  'passphrase',
  'seed',
  'mnemonic',
  'plaintext',
  'plaintextKey',
]);

// R01.2: verdict-like fields declared by the caller are never trusted. The old
// `nativeProofDigest` and the Kotlin `hardwareCryptoAuthenticated` flag are
// explicitly rejected instead of being treated as proof.
const SELF_DECLARED_PROOF_FIELDS = new Set([
  'nativeProofDigest',
  'hardwareCryptoAuthenticated',
  'verified',
  'userPresenceVerified',
  'biometricVerified',
  'proofVerified',
]);

const ALLOWED_AUTH_FIELDS = new Set([
  'schemaVersion',
  'operationId',
  'accountId',
  'operation',
  'platform',
  'authMechanism',
  'assurance',
  'issuedAtMs',
  'expiresAtMs',
  'singleUse',
  'cancelled',
  'authorityEpoch',
  'authorityTag',
]);

const VALID_ASSURANCE = new Set(Object.values(AuthorizationAssurance));

const VALID_PLATFORMS = new Set(Object.values(VaultPlatform));
const VALID_OPERATIONS = new Set(Object.values(VaultOperation));
const VALID_AUTH_MECHANISMS = new Set(Object.values(VaultAuthMechanism));
const VALID_STORAGE_ENGINES = new Set(Object.values(VaultStorageEngine));
const VALID_KEY_CUSTODY = new Set(Object.values(VaultKeyCustodyBackend));

const ACCOUNT_ID_RE = /^[a-z0-9][a-z0-9._-]{3,63}$/;
const OPERATION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,127}$/;
const AUTHORITY_TAG_RE = /^[0-9a-f]{64}$/;
const AUTHORITY_EPOCH_RE = /^[0-9a-f]{32}$/;
// Control characters are rejected in free-text ledger fields (log/CLI injection hardening).
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

export class VaultStorageError extends Error {
  constructor(code, message, details = null) {
    super(`${code}: ${message}`);
    this.name = 'VaultStorageError';
    this.code = code;
    this.details = details;
  }
}

export function assertValidAccountId(accountId) {
  if (typeof accountId !== 'string' || !ACCOUNT_ID_RE.test(accountId)) {
    throw new VaultStorageError(
      VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION,
      'Invalid accountId format for vault isolation boundary'
    );
  }
}

export function assertValidOperationId(operationId) {
  if (typeof operationId !== 'string' || !OPERATION_ID_RE.test(operationId)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Invalid operationId');
  }
}

export function assertNoSelfDeclaredProof(obj, context = 'OperationAuthorizationV1') {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (SELF_DECLARED_PROOF_FIELDS.has(key)) {
      throw new VaultStorageError(
        VaultErrorCode.SELF_DECLARED_PROOF_FORBIDDEN,
        `Caller-declared proof field "${key}" rejected in ${context}; only native-boundary verification is accepted`
      );
    }
  }
}

export function assertNoForbiddenSecretFields(obj, context = 'payload') {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SECRET_KEYS.has(key)) {
      throw new VaultStorageError(
        VaultErrorCode.SECRET_FIELD_FORBIDDEN,
        `Forbidden secret field "${key}" rejected in ${context}`
      );
    }
  }
}

/**
 * Validates a per-operation authorization descriptor (fail-closed).
 * Never accepts raw cryptographic key material.
 */
export function validateOperationAuthorization(auth, expected, nowMs = Date.now()) {
  if (!auth || typeof auth !== 'object' || Array.isArray(auth)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Authorization object required');
  }
  assertNoForbiddenSecretFields(auth, 'OperationAuthorizationV1');
  assertNoSelfDeclaredProof(auth, 'OperationAuthorizationV1');
  for (const key of Object.keys(auth)) {
    if (!ALLOWED_AUTH_FIELDS.has(key)) {
      throw new VaultStorageError(
        VaultErrorCode.INVALID_AUTHORIZATION,
        `Unexpected authorization field: ${key}`
      );
    }
  }
  if (auth.schemaVersion !== VAULT_CONTRACT_SCHEMA_VERSION) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Unsupported authorization schemaVersion');
  }
  if (typeof auth.operationId !== 'string' || !OPERATION_ID_RE.test(auth.operationId)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Invalid operationId');
  }
  assertValidAccountId(auth.accountId);
  if (!VALID_OPERATIONS.has(auth.operation)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Unknown vault operation');
  }
  if (!VALID_PLATFORMS.has(auth.platform)) {
    throw new VaultStorageError(VaultErrorCode.UNSUPPORTED_PLATFORM, 'Unknown platform');
  }
  if (!VALID_AUTH_MECHANISMS.has(auth.authMechanism)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Unknown authMechanism');
  }
  if (auth.singleUse !== true) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Per-operation authorization must be singleUse=true');
  }
  if (auth.assurance !== undefined && !VALID_ASSURANCE.has(auth.assurance)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Unknown assurance level');
  }
  if (auth.authorityEpoch !== undefined && (typeof auth.authorityEpoch !== 'string' || !AUTHORITY_EPOCH_RE.test(auth.authorityEpoch))) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Malformed authorityEpoch');
  }
  if (auth.authorityTag !== undefined && (typeof auth.authorityTag !== 'string' || !AUTHORITY_TAG_RE.test(auth.authorityTag))) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Malformed authorityTag');
  }
  if (!Number.isSafeInteger(auth.issuedAtMs) || !Number.isSafeInteger(auth.expiresAtMs)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'issuedAtMs and expiresAtMs must be safe integers');
  }
  if (auth.expiresAtMs <= auth.issuedAtMs || auth.expiresAtMs - auth.issuedAtMs > 5 * 60 * 1000) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Authorization TTL must be between 1ms and 300000ms');
  }
  if (auth.cancelled === true) {
    throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Authorization explicitly cancelled');
  }
  if (nowMs > auth.expiresAtMs || nowMs + 5000 < auth.issuedAtMs) {
    throw new VaultStorageError(VaultErrorCode.AUTHORIZATION_EXPIRED, 'Authorization expired or clock-skewed');
  }
  if (expected) {
    if (expected.accountId && auth.accountId !== expected.accountId) {
      throw new VaultStorageError(VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Authorization accountId mismatch');
    }
    if (expected.operation && auth.operation !== expected.operation) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_SCOPE_MISMATCH, 'Authorization operation mismatch');
    }
    if (expected.platform && auth.platform !== expected.platform) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_SCOPE_MISMATCH, 'Authorization platform mismatch');
    }
    if (expected.requireProductionAuth === true && auth.authMechanism === VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY) {
      throw new VaultStorageError(
        VaultErrorCode.INVALID_AUTHORIZATION,
        'Synthetic test authentication mechanism cannot authorize production or physical QA'
      );
    }
  }
  return Object.freeze({ ...auth });
}

/**
 * Stateful single-use operation guard enforcing replay denial, scope match,
 * expiration and explicit cancellation (AbortSignal).
 *
 * R01.2 NOTE: structural guard only. It does NOT verify who issued the descriptor
 * and is therefore NOT accepted by vault adapters; adapters require a
 * NativeOperationAuthority (see below).
 */
export class OperationAuthorizationGuard {
  #consumedOperationIds = new Set();

  consume(auth, expected, { nowMs = Date.now(), signal = null } = {}) {
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Operation aborted before authorization check');
    }
    const validated = validateOperationAuthorization(auth, expected, nowMs);
    const replayKey = `${validated.accountId}:${validated.operationId}`;
    if (this.#consumedOperationIds.has(replayKey)) {
      throw new VaultStorageError(
        VaultErrorCode.AUTHORIZATION_REPLAYED,
        `Operation authorization already consumed: ${validated.operationId}`
      );
    }
    this.#consumedOperationIds.add(replayKey);
    return validated;
  }

  hasConsumed(accountId, operationId) {
    return this.#consumedOperationIds.has(`${accountId}:${operationId}`);
  }
}

/**
 * Validates synthetic/real financial ledger entries (integer cents only, no NaN/float drift).
 */
export function validateFinancialEntries(entries, expectedAccountId) {
  assertValidAccountId(expectedAccountId);
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 500) {
    throw new VaultStorageError(
      VaultErrorCode.INVALID_RECORD_PAYLOAD,
      'Entries must be a non-empty array with at most 500 records per atomic transaction'
    );
  }
  const seenIds = new Set();
  const normalized = [];
  for (const item of entries) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Each financial entry must be an object');
    }
    assertNoForbiddenSecretFields(item, 'FinancialEntry');
    if (typeof item.entryId !== 'string' || !OPERATION_ID_RE.test(item.entryId)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Invalid entryId');
    }
    if (seenIds.has(item.entryId)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, `Duplicate entryId in batch: ${item.entryId}`);
    }
    seenIds.add(item.entryId);
    if (item.accountId !== expectedAccountId) {
      throw new VaultStorageError(VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Cross-account entry rejected in batch');
    }
    if (!Number.isSafeInteger(item.amountCents)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'amountCents must be a safe integer');
    }
    if (item.currency !== 'BRL' && item.currency !== 'USD' && item.currency !== 'EUR') {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Unsupported currency code');
    }
    if (typeof item.category !== 'string' || item.category.length < 2 || item.category.length > 48 || CONTROL_CHARS_RE.test(item.category)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Invalid category');
    }
    if (typeof item.description !== 'string' || item.description.length < 1 || item.description.length > 240 || CONTROL_CHARS_RE.test(item.description)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Invalid description');
    }
    if (!Number.isSafeInteger(item.occurredAtMs) || item.occurredAtMs <= 0) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Invalid occurredAtMs');
    }
    normalized.push(Object.freeze({
      entryId: item.entryId,
      accountId: item.accountId,
      amountCents: item.amountCents,
      currency: item.currency,
      category: item.category,
      description: item.description,
      occurredAtMs: item.occurredAtMs,
    }));
  }
  return Object.freeze(normalized);
}

/**
 * Validates adapter capabilities and enforces fail-closed security boundaries.
 */
export function assertValidVaultAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object') {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Vault adapter object required');
  }
  const caps = adapter.capabilities;
  if (!caps || typeof caps !== 'object') {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Adapter must expose capabilities');
  }
  if (caps.plaintextFallbackAllowed !== false) {
    throw new VaultStorageError(VaultErrorCode.PLAINTEXT_FALLBACK_FORBIDDEN, 'Adapter must forbid plaintext fallback');
  }
  if (!VALID_PLATFORMS.has(caps.platform)) {
    throw new VaultStorageError(VaultErrorCode.UNSUPPORTED_PLATFORM, 'Adapter platform invalid');
  }
  if (!VALID_STORAGE_ENGINES.has(caps.storageEngine)) {
    throw new VaultStorageError(VaultErrorCode.PLAINTEXT_FALLBACK_FORBIDDEN, 'Adapter storageEngine must be an approved encrypted engine');
  }
  if (!VALID_KEY_CUSTODY.has(caps.keyCustodyBackend)) {
    throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Adapter keyCustodyBackend invalid');
  }
  const requiredMethods = [
    'open',
    'appendTransaction',
    'getOverview',
    'getHistory',
    'recoverReceipt',
    'verifyIntegrity',
    'exportEncryptedBackup',
    'restoreEncryptedBackup',
    'lock',
    'wipe',
  ];
  for (const method of requiredMethods) {
    if (typeof adapter[method] !== 'function') {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, `Adapter missing required method: ${method}`);
    }
  }
  return Object.freeze({ ...caps });
}

/**
 * Validates a complete restored ledger snapshot (any size), including global
 * entryId uniqueness and receipt shapes. Used before a backup may replace state.
 */
export function validateLedgerSnapshot(state, expectedAccountId) {
  assertValidAccountId(expectedAccountId);
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Snapshot must be an object');
  }
  if (state.accountId !== expectedAccountId) {
    throw new VaultStorageError(VaultErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Snapshot accountId mismatch');
  }
  if (!Number.isSafeInteger(state.revision) || state.revision < 1) {
    throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Snapshot revision invalid');
  }
  if (!Array.isArray(state.entries) || !state.receipts || typeof state.receipts !== 'object' || Array.isArray(state.receipts)) {
    throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Snapshot entries/receipts malformed');
  }
  const seen = new Set();
  for (let i = 0; i < state.entries.length; i += 500) {
    const chunk = state.entries.slice(i, i + 500);
    if (chunk.length === 0) break;
    for (const e of validateFinancialEntries(chunk, expectedAccountId)) {
      if (seen.has(e.entryId)) {
        throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Duplicate entryId across snapshot');
      }
      seen.add(e.entryId);
    }
  }
  for (const [opId, r] of Object.entries(state.receipts)) {
    if (!OPERATION_ID_RE.test(opId) || !r || r.operationId !== opId || r.accountId !== expectedAccountId ||
        !Number.isSafeInteger(r.entriesCount) || !Number.isSafeInteger(r.revision) || typeof r.batchDigest !== 'string') {
      throw new VaultStorageError(VaultErrorCode.BACKUP_VALIDATION_FAILED, 'Snapshot receipt malformed');
    }
  }
  return true;
}

// =============================================================================
// R01.2 — Native operation authority (replaces caller-declared proofs)
// =============================================================================

function canonicalAuthorizationBytes(t) {
  // Fixed field order; every field is covered by the authority HMAC.
  return Buffer.from(JSON.stringify([
    t.schemaVersion, t.operationId, t.accountId, t.operation, t.platform,
    t.authMechanism, t.assurance, t.issuedAtMs, t.expiresAtMs, t.singleUse,
    t.authorityEpoch,
  ]), 'utf8');
}

/**
 * Local per-process authority. Tokens are only accepted when:
 *  1. issued by THIS authority instance (in-memory issuance registry, single use),
 *  2. the HMAC over every field verifies with a per-epoch key that never leaves
 *     the authority (no caller can forge, edit or self-declare a proof),
 *  3. the native attestor confirmed the platform verification step at issuance,
 *  4. the monotonic deadline has not elapsed (immune to wall-clock rollback).
 *
 * Replay after restart: every process start creates a new random epoch and key,
 * so tokens minted before a restart fail with AUTHORIZATION_STALE_EPOCH.
 * Cross-device/anti-rollback external authority is R02 scope and NOT implemented here.
 */
export class NativeOperationAuthority {
  #epochId;
  #macKey;
  #issued = new Map();
  #consumed = new Map();
  #attestor;
  #platform;
  #productionMode;
  #monotonicNow;
  #maxTtlMs;
  #destroyed = false;

  constructor({
    platform,
    attestor,
    productionMode = false,
    monotonicNow = () => performance.now(),
    maxTtlMs = 120_000,
  } = {}) {
    if (!VALID_PLATFORMS.has(platform)) {
      throw new VaultStorageError(VaultErrorCode.UNSUPPORTED_PLATFORM, 'Authority platform invalid');
    }
    if (!attestor || typeof attestor.attest !== 'function' || !VALID_ASSURANCE.has(attestor.assurance) ||
        !VALID_AUTH_MECHANISMS.has(attestor.authMechanism)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Native attestor required');
    }
    if (productionMode && attestor.assurance === AuthorizationAssurance.SYNTHETIC_TEST_ONLY) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Synthetic attestor cannot back a production authority');
    }
    if (!Number.isSafeInteger(maxTtlMs) || maxTtlMs < 1 || maxTtlMs > 300_000) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'maxTtlMs out of range');
    }
    this.#epochId = randomBytes(16).toString('hex');
    this.#macKey = randomBytes(32);
    this.#attestor = attestor;
    this.#platform = platform;
    this.#productionMode = productionMode === true;
    this.#monotonicNow = monotonicNow;
    this.#maxTtlMs = maxTtlMs;
  }

  get epochId() { return this.#epochId; }
  get productionMode() { return this.#productionMode; }
  get assurance() { return this.#attestor.assurance; }
  get platform() { return this.#platform; }

  #assertAlive() {
    if (this.#destroyed) {
      throw new VaultStorageError(VaultErrorCode.AUTHORIZATION_STALE_EPOCH, 'Authority destroyed');
    }
  }

  #tag(token) {
    return createHmac('sha256', this.#macKey).update(canonicalAuthorizationBytes(token)).digest();
  }

  #assertAssurancePolicy(operation, assurance) {
    if (!this.#productionMode) return;
    const destructive = DESTRUCTIVE_VAULT_OPERATIONS.has(operation);
    const allowed = destructive ? PRODUCTION_ASSURANCE_DESTRUCTIVE : PRODUCTION_ASSURANCE_NON_DESTRUCTIVE;
    if (!allowed.has(assurance)) {
      throw new VaultStorageError(
        destructive ? VaultErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED : VaultErrorCode.INVALID_AUTHORIZATION,
        destructive
          ? `Destructive operation "${operation}" requires hardware biometric or verified OS user presence (got ${assurance})`
          : `Assurance ${assurance} not accepted in production`
      );
    }
  }

  #prune() {
    const mono = this.#monotonicNow();
    for (const [k, v] of this.#issued) if (mono > v.monoDeadline) this.#issued.delete(k);
    for (const [k, deadline] of this.#consumed) if (mono > deadline + 5_000) this.#consumed.delete(k);
  }

  async issue({ accountId, operation, ttlMs = 30_000, signal = null, nowMs = Date.now() } = {}) {
    this.#assertAlive();
    assertValidAccountId(accountId);
    if (!VALID_OPERATIONS.has(operation)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Unknown vault operation');
    }
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > this.#maxTtlMs) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Requested TTL out of range');
    }
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before native attestation');
    }
    const destructive = DESTRUCTIVE_VAULT_OPERATIONS.has(operation);
    // Policy is checked before AND after attestation: no prompt for a request that can never pass.
    this.#assertAssurancePolicy(operation, this.#attestor.assurance);
    const attestation = await this.#attestor.attest({ accountId, operation, destructive, signal });
    if (!attestation || attestation.verified !== true || attestation.assurance !== this.#attestor.assurance) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Native attestation was not verified');
    }
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted after native attestation');
    }
    this.#assertAssurancePolicy(operation, attestation.assurance);
    this.#prune();
    const token = {
      schemaVersion: VAULT_CONTRACT_SCHEMA_VERSION,
      operationId: `op-${randomBytes(16).toString('hex')}`,
      accountId,
      operation,
      platform: this.#platform,
      authMechanism: this.#attestor.authMechanism,
      assurance: attestation.assurance,
      issuedAtMs: nowMs,
      expiresAtMs: nowMs + ttlMs,
      singleUse: true,
      authorityEpoch: this.#epochId,
    };
    const tag = this.#tag(token);
    this.#issued.set(token.operationId, {
      monoDeadline: this.#monotonicNow() + ttlMs,
      accountId,
      operation,
    });
    return Object.freeze({ ...token, cancelled: false, authorityTag: tag.toString('hex') });
  }

  /** Verifies at the native boundary and consumes the single-use authorization. */
  verifyAndConsume(token, expected, { nowMs = Date.now(), signal = null } = {}) {
    this.#assertAlive();
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Operation aborted before authorization check');
    }
    if (!expected || !expected.accountId || !expected.operation) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Expected account and operation scope required');
    }
    const validated = validateOperationAuthorization(token, { ...expected, requireProductionAuth: this.#productionMode }, nowMs);
    if (typeof validated.authorityTag !== 'string' || typeof validated.authorityEpoch !== 'string' || validated.assurance === undefined) {
      throw new VaultStorageError(VaultErrorCode.AUTHORIZATION_NOT_ISSUED, 'Authorization was not issued by a native authority');
    }
    if (validated.authorityEpoch !== this.#epochId) {
      throw new VaultStorageError(
        VaultErrorCode.AUTHORIZATION_STALE_EPOCH,
        'Authorization belongs to another authority epoch (restart or foreign process)'
      );
    }
    const expectedTag = this.#tag(validated);
    const givenTag = Buffer.from(validated.authorityTag, 'hex');
    if (givenTag.length !== expectedTag.length || !timingSafeEqual(givenTag, expectedTag)) {
      throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Authorization tag mismatch (forged or modified)');
    }
    const entry = this.#issued.get(validated.operationId);
    if (!entry) {
      if (this.#consumed.has(validated.operationId)) {
        throw new VaultStorageError(VaultErrorCode.AUTHORIZATION_REPLAYED, `Operation authorization already consumed: ${validated.operationId}`);
      }
      throw new VaultStorageError(VaultErrorCode.AUTHORIZATION_NOT_ISSUED, 'Authorization not in issuance registry');
    }
    const mono = this.#monotonicNow();
    if (mono > entry.monoDeadline) {
      this.#issued.delete(validated.operationId);
      throw new VaultStorageError(VaultErrorCode.AUTHORIZATION_EXPIRED, 'Authorization monotonic deadline elapsed');
    }
    if (entry.accountId !== validated.accountId || entry.operation !== validated.operation) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_SCOPE_MISMATCH, 'Registry scope mismatch');
    }
    this.#assertAssurancePolicy(validated.operation, validated.assurance);
    this.#issued.delete(validated.operationId);
    this.#consumed.set(validated.operationId, entry.monoDeadline);
    return Object.freeze({ ...validated, verified: true });
  }

  destroy() {
    this.#destroyed = true;
    this.#macKey.fill(0);
    this.#issued.clear();
    this.#consumed.clear();
  }
}

/** Test-only attestor: explicitly synthetic, rejected by production authorities. */
export class SyntheticTestAttestor {
  constructor() {
    this.assurance = AuthorizationAssurance.SYNTHETIC_TEST_ONLY;
    this.authMechanism = VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY;
    this.isProductionEvidence = false;
  }

  async attest({ signal = null } = {}) {
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Synthetic attestation aborted');
    }
    return Object.freeze({ verified: true, assurance: this.assurance, evidence: 'synthetic-test-only' });
  }
}

export function assertVaultAuthority(authority) {
  if (!authority || typeof authority.verifyAndConsume !== 'function' || typeof authority.issue !== 'function') {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'NativeOperationAuthority required (caller-declared proofs are not accepted)');
  }
  return authority;
}

export { KeyPurpose, KeyState, validateKeyManifest };
