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
});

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

const ALLOWED_AUTH_FIELDS = new Set([
  'schemaVersion',
  'operationId',
  'accountId',
  'operation',
  'platform',
  'authMechanism',
  'issuedAtMs',
  'expiresAtMs',
  'singleUse',
  'nativeProofDigest',
  'cancelled',
]);

const VALID_PLATFORMS = new Set(Object.values(VaultPlatform));
const VALID_OPERATIONS = new Set(Object.values(VaultOperation));
const VALID_AUTH_MECHANISMS = new Set(Object.values(VaultAuthMechanism));
const VALID_STORAGE_ENGINES = new Set(Object.values(VaultStorageEngine));
const VALID_KEY_CUSTODY = new Set(Object.values(VaultKeyCustodyBackend));

const ACCOUNT_ID_RE = /^[a-z0-9][a-z0-9._-]{3,63}$/;
const OPERATION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,127}$/;
const PROOF_DIGEST_RE = /^[0-9a-f]{64}$/;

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
  if (typeof auth.nativeProofDigest !== 'string' || !PROOF_DIGEST_RE.test(auth.nativeProofDigest)) {
    throw new VaultStorageError(VaultErrorCode.INVALID_AUTHORIZATION, 'Valid 64-hex nativeProofDigest required');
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
    if (typeof item.category !== 'string' || item.category.length < 2 || item.category.length > 48) {
      throw new VaultStorageError(VaultErrorCode.INVALID_RECORD_PAYLOAD, 'Invalid category');
    }
    if (typeof item.description !== 'string' || item.description.length < 1 || item.description.length > 240) {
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

export { KeyPurpose, KeyState, validateKeyManifest };
