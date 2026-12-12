/**
 * Negresco Finance — IndependentRecoveryAuthorityV1 Contract (R02.2 / P0-3 SEC-05K)
 *
 * Pure portable ESM contract (zero node:* imports; standard Web Crypto Ed25519 + SHA-256)
 * designed for Android, Linux, Windows and macOS.
 *
 * Security invariants (fail-closed):
 * - Explicit cryptographic domain separation between EXTERNAL_INDEPENDENT_AUTHORITY
 *   and LOCAL_SCOPED_AUTHORITY. A local-scoped receipt can NEVER pass verification
 *   when EXTERNAL_INDEPENDENT_AUTHORITY (e.g. cross-device recovery) is required.
 * - Strict Compare-And-Swap (CAS) and monotonic anti-rollback over
 *   (accountId, vaultGeneration, checkpointSeq, stateHash). Rejects rollback,
 *   generation regression, replay, sequence gaps and concurrent CAS conflicts.
 * - Fresh 32-byte nonce challenges with Ed25519 signature, monotonic deadline and
 *   single-use consumption.
 * - Chained Ed25519 receipts linked via previousReceiptHash from GENESIS_RECEIPT_HASH
 *   (or a pinned prior receipt), rejecting tampering, untrusted keys or broken chains.
 * - Metadata-only audit events via audit-core/events.mjs (zero secrets or financial data).
 */
import { createAuditEvent } from '../../audit-core/src/events.mjs';

export const RECOVERY_AUTHORITY_SCHEMA_VERSION = 1;
export const GENESIS_RECEIPT_HASH = '0'.repeat(64);

export const RecoveryAuthorityMode = Object.freeze({
  EXTERNAL_INDEPENDENT_AUTHORITY: 'EXTERNAL_INDEPENDENT_AUTHORITY',
  LOCAL_SCOPED_AUTHORITY: 'LOCAL_SCOPED_AUTHORITY',
});

export const ExternalAuthorityBoundaryStatus = Object.freeze({
  EXTERNAL_ANCHOR_QUALIFIED: 'EXTERNAL_ANCHOR_QUALIFIED',
  LOCAL_SCOPED_ONLY_BLOCKED_CROSS_DEVICE: 'LOCAL_SCOPED_ONLY_BLOCKED_CROSS_DEVICE',
  UNQUALIFIED_NO_ANCHOR: 'UNQUALIFIED_NO_ANCHOR',
});

export const RecoverySigningDomain = Object.freeze({
  CHALLENGE_EXTERNAL: 'NEGRESCO_R02_CHALLENGE_EXTERNAL_V1',
  CHALLENGE_LOCAL: 'NEGRESCO_R02_CHALLENGE_LOCAL_V1',
  RECEIPT_EXTERNAL: 'NEGRESCO_R02_RECEIPT_EXTERNAL_V1',
  RECEIPT_LOCAL: 'NEGRESCO_R02_RECEIPT_LOCAL_V1',
});

export const RecoveryCheckpointOperation = Object.freeze({
  CHECKPOINT_COMMIT: 'checkpoint-commit',
  REKEY_ROTATION: 'rekey-rotation',
  CROSS_DEVICE_RECOVERY: 'cross-device-recovery',
  LOCAL_RECOVERY: 'local-recovery',
});

export const RecoveryAuthorityErrorCode = Object.freeze({
  INVALID_ARGUMENT: 'R02_INVALID_ARGUMENT',
  SECRET_FIELD_FORBIDDEN: 'R02_SECRET_FIELD_FORBIDDEN',
  ACCOUNT_ISOLATION_VIOLATION: 'R02_ACCOUNT_ISOLATION_VIOLATION',
  AUTHORITY_MODE_VIOLATION: 'R02_AUTHORITY_MODE_VIOLATION',
  UNTRUSTED_KEY_ID: 'R02_UNTRUSTED_KEY_ID',
  INVALID_SIGNATURE: 'R02_INVALID_SIGNATURE',
  CHALLENGE_EXPIRED: 'R02_CHALLENGE_EXPIRED',
  CHALLENGE_REPLAYED: 'R02_CHALLENGE_REPLAYED',
  CHALLENGE_NOT_FOUND: 'R02_CHALLENGE_NOT_FOUND',
  CHALLENGE_SCOPE_MISMATCH: 'R02_CHALLENGE_SCOPE_MISMATCH',
  ROLLBACK_DETECTED: 'R02_ROLLBACK_DETECTED',
  GENERATION_REGRESSION: 'R02_GENERATION_REGRESSION',
  SEQUENCE_GAP_DETECTED: 'R02_SEQUENCE_GAP_DETECTED',
  CAS_CONFLICT: 'R02_CAS_CONFLICT',
  CHAIN_BROKEN: 'R02_CHAIN_BROKEN',
  CLOCK_SKEW_DETECTED: 'R02_CLOCK_SKEW_DETECTED',
});

const VALID_MODES = new Set(Object.values(RecoveryAuthorityMode));
const VALID_OPERATIONS = new Set(Object.values(RecoveryCheckpointOperation));
const ACCOUNT_ID_RE = /^[a-z0-9][a-z0-9._-]{3,63}$/;
const KEY_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{3,63}$/;
const HEX_64_RE = /^[0-9a-f]{64}$/;
const HEX_128_RE = /^[0-9a-f]{128}$/;

const FORBIDDEN_SECRET_KEYS = new Set([
  'rawKey',
  'keyBytes',
  'keyHex',
  'privateKey',
  'secret',
  'password',
  'passphrase',
  'seed',
  'mnemonic',
  'plaintext',
]);

const textEncoder = new TextEncoder();

export class RecoveryAuthorityError extends Error {
  constructor(code, message, details = null) {
    super(`${code}: ${message}`);
    this.name = 'RecoveryAuthorityError';
    this.code = code;
    this.details = details;
  }
}

function getWebCrypto() {
  const wc = globalThis.crypto;
  if (!wc || !wc.subtle || typeof wc.getRandomValues !== 'function') {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.INVALID_ARGUMENT,
      'Standard Web Crypto API (crypto.subtle + getRandomValues) is required'
    );
  }
  return wc;
}

function bytesToHex(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < arr.length; i += 1) {
    out += arr[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex, expectedByteLen) {
  if (typeof hex !== 'string' || hex.length !== expectedByteLen * 2 || !/^[0-9a-f]+$/.test(hex)) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.INVALID_ARGUMENT,
      `Expected ${expectedByteLen * 2}-char lowercase hex string`
    );
  }
  const out = new Uint8Array(expectedByteLen);
  for (let i = 0; i < expectedByteLen; i += 1) {
    out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  return out;
}

function assertNoForbiddenSecrets(obj, context) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SECRET_KEYS.has(key)) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.SECRET_FIELD_FORBIDDEN,
        `Forbidden secret field "${key}" rejected in ${context}`
      );
    }
  }
}

function assertValidAccountId(accountId) {
  if (typeof accountId !== 'string' || !ACCOUNT_ID_RE.test(accountId)) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.ACCOUNT_ISOLATION_VIOLATION,
      'Invalid accountId format'
    );
  }
}

function assertValidKeyId(keyId) {
  if (typeof keyId !== 'string' || !KEY_ID_RE.test(keyId)) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.INVALID_ARGUMENT,
      'Invalid keyId format'
    );
  }
}

function assertValidMode(authorityMode) {
  if (!VALID_MODES.has(authorityMode)) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
      `Unknown authorityMode: ${authorityMode}`
    );
  }
}

function assertValidOperation(operation) {
  if (!VALID_OPERATIONS.has(operation)) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.INVALID_ARGUMENT,
      `Unknown checkpoint operation: ${operation}`
    );
  }
}

function assertHex64(val, label) {
  if (typeof val !== 'string' || !HEX_64_RE.test(val)) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.INVALID_ARGUMENT,
      `${label} must be a 64-char lowercase hex SHA-256/nonce value`
    );
  }
}

function toSafeAuditId(value, fallback = 'r02') {
  const cleaned = String(value || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

function canonicalJson(obj) {
  const keys = Object.keys(obj).sort();
  const normalized = {};
  for (const k of keys) {
    normalized[k] = obj[k];
  }
  return JSON.stringify(normalized);
}

function challengeDomainFor(authorityMode) {
  return authorityMode === RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY
    ? RecoverySigningDomain.CHALLENGE_EXTERNAL
    : RecoverySigningDomain.CHALLENGE_LOCAL;
}

function receiptDomainFor(authorityMode) {
  return authorityMode === RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY
    ? RecoverySigningDomain.RECEIPT_EXTERNAL
    : RecoverySigningDomain.RECEIPT_LOCAL;
}

function challengeSigningPayload(c) {
  return {
    schemaVersion: c.schemaVersion,
    challengeId: c.challengeId,
    accountId: c.accountId,
    operation: c.operation,
    authorityMode: c.authorityMode,
    keyId: c.keyId,
    nonceHex: c.nonceHex,
    expectedGeneration: c.expectedGeneration,
    expectedCheckpointSeq: c.expectedCheckpointSeq,
    issuedAtMs: c.issuedAtMs,
    expiresAtMs: c.expiresAtMs,
  };
}

function receiptSigningPayload(r) {
  return {
    schemaVersion: r.schemaVersion,
    receiptId: r.receiptId,
    accountId: r.accountId,
    operation: r.operation,
    authorityMode: r.authorityMode,
    keyId: r.keyId,
    challengeId: r.challengeId,
    nonceHex: r.nonceHex,
    vaultGeneration: r.vaultGeneration,
    checkpointSeq: r.checkpointSeq,
    stateHash: r.stateHash,
    previousReceiptHash: r.previousReceiptHash,
    issuedAtMs: r.issuedAtMs,
  };
}

function buildDomainPreimage(domain, payloadObj) {
  return textEncoder.encode(`${domain}|${canonicalJson(payloadObj)}`);
}

export async function sha256Hex(input) {
  const wc = getWebCrypto();
  const data = typeof input === 'string' ? textEncoder.encode(input) : input;
  const digest = await wc.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export function randomNonceHex(byteLength = 32) {
  const wc = getWebCrypto();
  const buf = new Uint8Array(byteLength);
  wc.getRandomValues(buf);
  return bytesToHex(buf);
}

/**
 * Computes the deterministic SHA-256 hash of a signed receipt (binding payload + signature).
 */
export async function computeReceiptHash(receipt) {
  if (!receipt || typeof receipt !== 'object' || typeof receipt.signatureHex !== 'string' || !HEX_128_RE.test(receipt.signatureHex)) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_SIGNATURE, 'Signed receipt required to compute receiptHash');
  }
  const canonical = canonicalJson({
    ...receiptSigningPayload(receipt),
    signatureHex: receipt.signatureHex,
  });
  return sha256Hex(`NEGRESCO_R02_RECEIPT_HASH_V1|${canonical}`);
}

/**
 * Generates a standard Web Crypto Ed25519 key pair bound to a keyId and authorityMode.
 */
export async function generateRecoveryAuthorityKeyPair({ keyId, authorityMode } = {}) {
  assertValidKeyId(keyId);
  assertValidMode(authorityMode);
  const wc = getWebCrypto();
  const pair = await wc.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const rawPub = await wc.subtle.exportKey('raw', pair.publicKey);
  const publicKeyHex = bytesToHex(new Uint8Array(rawPub));
  const anchor = Object.freeze({
    schemaVersion: RECOVERY_AUTHORITY_SCHEMA_VERSION,
    keyId,
    authorityMode,
    publicKeyHex,
  });
  return Object.freeze({
    anchor,
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
  });
}

/**
 * Registry of pinned public-key trust anchors.
 * Each anchor is cryptographically bound to a single authorityMode so a local
 * authority key can NEVER masquerade as an external independent authority.
 */
export class AuthorityTrustRegistry {
  #anchors = new Map();

  async registerAnchor(anchor) {
    if (!anchor || typeof anchor !== 'object') {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Trust anchor object required');
    }
    assertNoForbiddenSecrets(anchor, 'TrustedAuthorityAnchor');
    assertValidKeyId(anchor.keyId);
    assertValidMode(anchor.authorityMode);
    assertHex64(anchor.publicKeyHex, 'publicKeyHex');
    if (this.#anchors.has(anchor.keyId)) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.CAS_CONFLICT,
        `Trust anchor keyId already registered: ${anchor.keyId}`
      );
    }
    const wc = getWebCrypto();
    const publicKey = await wc.subtle.importKey(
      'raw',
      hexToBytes(anchor.publicKeyHex, 32),
      'Ed25519',
      false,
      ['verify']
    );
    const frozen = Object.freeze({
      keyId: anchor.keyId,
      authorityMode: anchor.authorityMode,
      publicKeyHex: anchor.publicKeyHex,
      publicKey,
    });
    this.#anchors.set(anchor.keyId, frozen);
    return frozen;
  }

  getAnchor(keyId) {
    const found = this.#anchors.get(keyId);
    if (!found) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.UNTRUSTED_KEY_ID,
        `Untrusted or unpinned authority keyId: ${keyId}`
      );
    }
    return found;
  }

  hasAnchor(keyId) {
    return this.#anchors.has(keyId);
  }

  listAnchors() {
    return Object.freeze([...this.#anchors.values()]);
  }
}

/**
 * R02.5: Explicit fail-closed qualification of the external authority boundary.
 * Distinguishes a pinned local test/process key from a deployed external
 * independent authority service (requires BOTH a pinned EXTERNAL anchor AND
 * deployedEndpointVerified === true).
 */
export function evaluateExternalAuthorityBoundary({
  trustRegistry,
  requiredKeyId = null,
  deployedEndpointVerified = false,
} = {}) {
  if (!trustRegistry || typeof trustRegistry.listAnchors !== 'function') {
    return Object.freeze({
      qualifiedForCrossDevice: false,
      status: ExternalAuthorityBoundaryStatus.UNQUALIFIED_NO_ANCHOR,
      reason: 'TRUST_REGISTRY_MISSING',
      externalAnchorCount: 0,
      localAnchorCount: 0,
    });
  }
  const anchors = trustRegistry.listAnchors();
  const externalAnchors = anchors.filter(a => a.authorityMode === RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY);
  const localAnchors = anchors.filter(a => a.authorityMode === RecoveryAuthorityMode.LOCAL_SCOPED_AUTHORITY);

  if (anchors.length === 0) {
    return Object.freeze({
      qualifiedForCrossDevice: false,
      status: ExternalAuthorityBoundaryStatus.UNQUALIFIED_NO_ANCHOR,
      reason: 'NO_TRUST_ANCHORS_PINNED',
      externalAnchorCount: 0,
      localAnchorCount: 0,
    });
  }
  if (requiredKeyId !== null) {
    const match = anchors.find(a => a.keyId === requiredKeyId);
    if (!match) {
      return Object.freeze({
        qualifiedForCrossDevice: false,
        status: ExternalAuthorityBoundaryStatus.UNQUALIFIED_NO_ANCHOR,
        reason: 'REQUIRED_KEY_ID_NOT_PINNED',
        externalAnchorCount: externalAnchors.length,
        localAnchorCount: localAnchors.length,
      });
    }
    if (match.authorityMode !== RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY) {
      return Object.freeze({
        qualifiedForCrossDevice: false,
        status: ExternalAuthorityBoundaryStatus.LOCAL_SCOPED_ONLY_BLOCKED_CROSS_DEVICE,
        reason: 'REQUIRED_KEY_IS_LOCAL_SCOPED_ONLY',
        externalAnchorCount: externalAnchors.length,
        localAnchorCount: localAnchors.length,
      });
    }
  }
  if (externalAnchors.length === 0) {
    return Object.freeze({
      qualifiedForCrossDevice: false,
      status: ExternalAuthorityBoundaryStatus.LOCAL_SCOPED_ONLY_BLOCKED_CROSS_DEVICE,
      reason: 'ONLY_LOCAL_SCOPED_ANCHORS_PRESENT',
      externalAnchorCount: 0,
      localAnchorCount: localAnchors.length,
    });
  }
  if (deployedEndpointVerified !== true) {
    return Object.freeze({
      qualifiedForCrossDevice: false,
      status: ExternalAuthorityBoundaryStatus.LOCAL_SCOPED_ONLY_BLOCKED_CROSS_DEVICE,
      reason: 'EXTERNAL_SERVICE_ENDPOINT_NOT_PROVISIONED',
      externalAnchorCount: externalAnchors.length,
      localAnchorCount: localAnchors.length,
    });
  }
  return Object.freeze({
    qualifiedForCrossDevice: true,
    status: ExternalAuthorityBoundaryStatus.EXTERNAL_ANCHOR_QUALIFIED,
    reason: 'EXTERNAL_BOUNDARY_QUALIFIED',
    externalAnchorCount: externalAnchors.length,
    localAnchorCount: localAnchors.length,
  });
}

export function assertExternalAuthorityBoundaryReady(opts = {}) {
  const evaluation = evaluateExternalAuthorityBoundary(opts);
  if (!evaluation.qualifiedForCrossDevice) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
      `External authority boundary not qualified (${evaluation.status}: ${evaluation.reason})`,
      evaluation
    );
  }
  return evaluation;
}

async function signEd25519(privateKey, domain, payloadObj) {
  const wc = getWebCrypto();
  const preimage = buildDomainPreimage(domain, payloadObj);
  const sig = await wc.subtle.sign('Ed25519', privateKey, preimage);
  return bytesToHex(new Uint8Array(sig));
}

async function verifyEd25519(publicKey, domain, payloadObj, signatureHex) {
  if (typeof signatureHex !== 'string' || !HEX_128_RE.test(signatureHex)) {
    return false;
  }
  const wc = getWebCrypto();
  const preimage = buildDomainPreimage(domain, payloadObj);
  const sigBytes = hexToBytes(signatureHex, 64);
  return wc.subtle.verify('Ed25519', publicKey, sigBytes, preimage);
}

/**
 * Verifies a signed Ed25519 challenge against pinned trust anchors (fail-closed).
 */
export async function verifyRecoveryChallenge({
  challenge,
  trustRegistry,
  expectedAccountId = null,
  expectedOperation = null,
  requireExternalAuthority = false,
  nowMs = Date.now(),
} = {}) {
  if (!challenge || typeof challenge !== 'object') {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Challenge object required');
  }
  assertNoForbiddenSecrets(challenge, 'RecoveryChallengeV1');
  if (challenge.schemaVersion !== RECOVERY_AUTHORITY_SCHEMA_VERSION) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Unsupported challenge schemaVersion');
  }
  assertValidAccountId(challenge.accountId);
  assertValidOperation(challenge.operation);
  assertValidMode(challenge.authorityMode);
  assertValidKeyId(challenge.keyId);
  assertHex64(challenge.nonceHex, 'nonceHex');

  if (expectedAccountId && challenge.accountId !== expectedAccountId) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Challenge accountId mismatch');
  }
  if (expectedOperation && challenge.operation !== expectedOperation) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_SCOPE_MISMATCH, 'Challenge operation mismatch');
  }
  if (!Number.isSafeInteger(challenge.issuedAtMs) || !Number.isSafeInteger(challenge.expiresAtMs) || challenge.expiresAtMs <= challenge.issuedAtMs) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Invalid challenge timestamps');
  }
  if (nowMs > challenge.expiresAtMs || nowMs + 5_000 < challenge.issuedAtMs) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_EXPIRED, 'Challenge expired or clock-skewed');
  }
  if (!trustRegistry || typeof trustRegistry.getAnchor !== 'function') {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.UNTRUSTED_KEY_ID, 'AuthorityTrustRegistry required');
  }
  const anchor = trustRegistry.getAnchor(challenge.keyId);
  if (anchor.authorityMode !== challenge.authorityMode) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
      `Challenge authorityMode (${challenge.authorityMode}) does not match pinned anchor mode (${anchor.authorityMode})`
    );
  }
  const mustBeExternal = requireExternalAuthority || challenge.operation === RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY;
  if (mustBeExternal && anchor.authorityMode !== RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
      'EXTERNAL_INDEPENDENT_AUTHORITY required; LOCAL_SCOPED_AUTHORITY cannot authorize this operation'
    );
  }
  const domain = challengeDomainFor(anchor.authorityMode);
  const ok = await verifyEd25519(anchor.publicKey, domain, challengeSigningPayload(challenge), challenge.signatureHex);
  if (!ok) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_SIGNATURE, 'Challenge Ed25519 signature verification failed');
  }
  return Object.freeze({ verified: true, authorityMode: anchor.authorityMode, keyId: anchor.keyId });
}

/**
 * Verifies a single chained Ed25519 receipt against pinned trust anchors (fail-closed).
 */
export async function verifySignedReceipt({
  receipt,
  trustRegistry,
  expectedAccountId = null,
  expectedPreviousReceiptHash = null,
  minGeneration = 0,
  minCheckpointSeq = 1,
  requireExternalAuthority = false,
} = {}) {
  if (!receipt || typeof receipt !== 'object') {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Receipt object required');
  }
  assertNoForbiddenSecrets(receipt, 'SignedRecoveryReceiptV1');
  if (receipt.schemaVersion !== RECOVERY_AUTHORITY_SCHEMA_VERSION) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Unsupported receipt schemaVersion');
  }
  assertValidAccountId(receipt.accountId);
  assertValidOperation(receipt.operation);
  assertValidMode(receipt.authorityMode);
  assertValidKeyId(receipt.keyId);
  assertHex64(receipt.nonceHex, 'nonceHex');
  assertHex64(receipt.stateHash, 'stateHash');
  assertHex64(receipt.previousReceiptHash, 'previousReceiptHash');
  assertHex64(receipt.receiptHash, 'receiptHash');

  if (!Number.isSafeInteger(receipt.vaultGeneration) || receipt.vaultGeneration < 1) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.GENERATION_REGRESSION, 'vaultGeneration must be >= 1');
  }
  if (!Number.isSafeInteger(receipt.checkpointSeq) || receipt.checkpointSeq < 1) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.ROLLBACK_DETECTED, 'checkpointSeq must be >= 1');
  }
  if (expectedAccountId && receipt.accountId !== expectedAccountId) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Receipt accountId mismatch');
  }
  if (receipt.vaultGeneration < minGeneration) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.GENERATION_REGRESSION, 'Receipt vaultGeneration regressed below minimum');
  }
  if (receipt.checkpointSeq < minCheckpointSeq) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.ROLLBACK_DETECTED, 'Receipt checkpointSeq regressed below minimum');
  }
  if (expectedPreviousReceiptHash && receipt.previousReceiptHash !== expectedPreviousReceiptHash) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHAIN_BROKEN, 'Receipt previousReceiptHash does not match expected chain tip');
  }
  if (!trustRegistry || typeof trustRegistry.getAnchor !== 'function') {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.UNTRUSTED_KEY_ID, 'AuthorityTrustRegistry required');
  }
  const anchor = trustRegistry.getAnchor(receipt.keyId);
  if (anchor.authorityMode !== receipt.authorityMode) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
      `Receipt authorityMode (${receipt.authorityMode}) does not match pinned anchor mode (${anchor.authorityMode})`
    );
  }
  const mustBeExternal = requireExternalAuthority || receipt.operation === RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY;
  if (mustBeExternal && anchor.authorityMode !== RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY) {
    throw new RecoveryAuthorityError(
      RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
      'LOCAL_SCOPED_AUTHORITY receipt cannot satisfy EXTERNAL_INDEPENDENT_AUTHORITY requirement'
    );
  }
  const domain = receiptDomainFor(anchor.authorityMode);
  const sigOk = await verifyEd25519(anchor.publicKey, domain, receiptSigningPayload(receipt), receipt.signatureHex);
  if (!sigOk) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_SIGNATURE, 'Receipt Ed25519 signature verification failed');
  }
  const computedHash = await computeReceiptHash(receipt);
  if (computedHash !== receipt.receiptHash) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHAIN_BROKEN, 'Receipt hash digest mismatch');
  }
  return Object.freeze({
    verified: true,
    receiptHash: computedHash,
    authorityMode: anchor.authorityMode,
    vaultGeneration: receipt.vaultGeneration,
    checkpointSeq: receipt.checkpointSeq,
  });
}

/**
 * Verifies an ordered chain of signed receipts from genesis (or pinned anchor).
 */
export async function verifyReceiptChain({
  receipts,
  trustRegistry,
  expectedAccountId,
  startPreviousReceiptHash = GENESIS_RECEIPT_HASH,
  startGeneration = 0,
  startCheckpointSeq = 0,
  requireExternalAuthority = false,
} = {}) {
  assertValidAccountId(expectedAccountId);
  if (!Array.isArray(receipts) || receipts.length === 0) {
    throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Non-empty receipts array required');
  }
  let prevHash = startPreviousReceiptHash;
  let prevGen = startGeneration;
  let prevSeq = startCheckpointSeq;
  const seenNonces = new Set();

  for (const r of receipts) {
    await verifySignedReceipt({
      receipt: r,
      trustRegistry,
      expectedAccountId,
      expectedPreviousReceiptHash: prevHash,
      minGeneration: Math.max(1, prevGen),
      minCheckpointSeq: prevSeq + 1,
      requireExternalAuthority,
    });
    if (r.checkpointSeq !== prevSeq + 1) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.SEQUENCE_GAP_DETECTED,
        `Expected checkpointSeq ${prevSeq + 1}, got ${r.checkpointSeq}`
      );
    }
    if (r.vaultGeneration < prevGen) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.GENERATION_REGRESSION,
        `Generation regressed from ${prevGen} to ${r.vaultGeneration}`
      );
    }
    if (r.vaultGeneration > prevGen + 1 && prevGen > 0) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.SEQUENCE_GAP_DETECTED,
        `Generation jumped from ${prevGen} to ${r.vaultGeneration}`
      );
    }
    if (seenNonces.has(r.nonceHex)) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_REPLAYED, 'Duplicate nonceHex in receipt chain');
    }
    seenNonces.add(r.nonceHex);
    prevHash = r.receiptHash;
    prevGen = r.vaultGeneration;
    prevSeq = r.checkpointSeq;
  }

  return Object.freeze({
    verified: true,
    length: receipts.length,
    tipGeneration: prevGen,
    tipCheckpointSeq: prevSeq,
    tipReceiptHash: prevHash,
  });
}

/**
 * IndependentRecoveryAuthorityV1:
 * Enforces monotonic CAS per accountId, single-use 32-byte nonce challenges with
 * monotonic deadlines, and chained Ed25519 signed receipts.
 */
export class IndependentRecoveryAuthorityV1 {
  #authorityMode;
  #keyId;
  #privateKey;
  #publicKeyHex;
  #trustRegistry;
  #monotonicNow;
  #maxChallengeTtlMs;
  #auditSink;
  #accounts = new Map();
  #activeChallenges = new Map();
  #consumedChallenges = new Set();
  #receiptLog = new Map();

  constructor({
    authorityMode,
    keyId,
    privateKey,
    publicKeyHex,
    trustRegistry = null,
    initialState = null,
    monotonicNow = () => globalThis.performance.now(),
    maxChallengeTtlMs = 60_000,
    auditSink = null,
  } = {}) {
    assertValidMode(authorityMode);
    assertValidKeyId(keyId);
    assertHex64(publicKeyHex, 'publicKeyHex');
    if (!privateKey) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Ed25519 privateKey required');
    }
    if (!Number.isSafeInteger(maxChallengeTtlMs) || maxChallengeTtlMs < 1 || maxChallengeTtlMs > 300_000) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'maxChallengeTtlMs out of range');
    }
    this.#authorityMode = authorityMode;
    this.#keyId = keyId;
    this.#privateKey = privateKey;
    this.#publicKeyHex = publicKeyHex;
    this.#trustRegistry = trustRegistry;
    this.#monotonicNow = monotonicNow;
    this.#maxChallengeTtlMs = maxChallengeTtlMs;
    this.#auditSink = typeof auditSink === 'function' ? auditSink : null;

    if (Array.isArray(initialState)) {
      for (const s of initialState) {
        assertValidAccountId(s.accountId);
        assertHex64(s.stateHash, 'initialState.stateHash');
        assertHex64(s.lastReceiptHash, 'initialState.lastReceiptHash');
        if (!Number.isSafeInteger(s.vaultGeneration) || s.vaultGeneration < 1 || !Number.isSafeInteger(s.checkpointSeq) || s.checkpointSeq < 1) {
          throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Invalid initialState monotonic counters');
        }
        this.#accounts.set(s.accountId, Object.freeze({ ...s }));
      }
    }
  }

  get authorityMode() { return this.#authorityMode; }
  get keyId() { return this.#keyId; }
  get publicKeyHex() { return this.#publicKeyHex; }

  getAnchorDescriptor() {
    return Object.freeze({
      schemaVersion: RECOVERY_AUTHORITY_SCHEMA_VERSION,
      keyId: this.#keyId,
      authorityMode: this.#authorityMode,
      publicKeyHex: this.#publicKeyHex,
    });
  }

  getAccountState(accountId) {
    assertValidAccountId(accountId);
    const s = this.#accounts.get(accountId);
    if (!s) {
      return Object.freeze({
        accountId,
        vaultGeneration: 0,
        checkpointSeq: 0,
        stateHash: GENESIS_RECEIPT_HASH,
        lastReceiptHash: GENESIS_RECEIPT_HASH,
        lastIssuedAtMs: 0,
      });
    }
    return s;
  }

  exportMonotonicState() {
    return Object.freeze([...this.#accounts.values()]);
  }

  getReceiptChain(accountId) {
    assertValidAccountId(accountId);
    return Object.freeze([...(this.#receiptLog.get(accountId) || [])]);
  }

  #emitAudit(type, correlationId, actorId, reasonCode, nowMs) {
    if (!this.#auditSink) return;
    const ev = createAuditEvent(
      {
        type,
        correlationId: toSafeAuditId(correlationId, 'r02_auth'),
        actorId: toSafeAuditId(actorId, 'authority'),
        reasonCode: toSafeAuditId(reasonCode, 'UNKNOWN'),
      },
      nowMs
    );
    this.#auditSink(ev);
  }

  async issueChallenge({
    accountId,
    operation,
    expectedGeneration,
    expectedCheckpointSeq,
    ttlMs = 30_000,
    nowMs = Date.now(),
  } = {}) {
    assertValidAccountId(accountId);
    assertValidOperation(operation);
    if (operation === RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY && this.#authorityMode !== RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY) {
      this.#emitAudit('POLICY_DENIED', operation, accountId, 'AUTHORITY_MODE_VIOLATION', nowMs);
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
        'LOCAL_SCOPED_AUTHORITY cannot issue challenges for CROSS_DEVICE_RECOVERY'
      );
    }
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > this.#maxChallengeTtlMs) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Challenge ttlMs out of range');
    }
    if (!Number.isSafeInteger(expectedGeneration) || expectedGeneration < 0 || !Number.isSafeInteger(expectedCheckpointSeq) || expectedCheckpointSeq < 0) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'expectedGeneration and expectedCheckpointSeq must be non-negative integers');
    }

    const cur = this.getAccountState(accountId);
    if (expectedGeneration < cur.vaultGeneration || expectedCheckpointSeq < cur.checkpointSeq) {
      this.#emitAudit('POLICY_DENIED', operation, accountId, 'ROLLBACK_DETECTED', nowMs);
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.ROLLBACK_DETECTED,
        `Challenge expected (${expectedGeneration},${expectedCheckpointSeq}) is behind current (${cur.vaultGeneration},${cur.checkpointSeq})`
      );
    }
    if (expectedGeneration !== cur.vaultGeneration || expectedCheckpointSeq !== cur.checkpointSeq) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.CAS_CONFLICT,
        `Challenge expected (${expectedGeneration},${expectedCheckpointSeq}) does not match current (${cur.vaultGeneration},${cur.checkpointSeq})`
      );
    }

    const challengeId = `chg-${randomNonceHex(16)}`;
    const nonceHex = randomNonceHex(32);
    const payload = {
      schemaVersion: RECOVERY_AUTHORITY_SCHEMA_VERSION,
      challengeId,
      accountId,
      operation,
      authorityMode: this.#authorityMode,
      keyId: this.#keyId,
      nonceHex,
      expectedGeneration,
      expectedCheckpointSeq,
      issuedAtMs: nowMs,
      expiresAtMs: nowMs + ttlMs,
    };
    const domain = challengeDomainFor(this.#authorityMode);
    const signatureHex = await signEd25519(this.#privateKey, domain, payload);
    const signed = Object.freeze({ ...payload, signatureHex });

    this.#activeChallenges.set(challengeId, {
      accountId,
      operation,
      nonceHex,
      expectedGeneration,
      expectedCheckpointSeq,
      monoDeadline: this.#monotonicNow() + ttlMs,
    });
    this.#emitAudit('POLICY_ALLOWED', challengeId, accountId, 'CHALLENGE_ISSUED', nowMs);
    return signed;
  }

  async commitCheckpoint({
    challenge,
    accountId,
    operation,
    expectedGeneration,
    nextGeneration,
    expectedCheckpointSeq,
    nextCheckpointSeq,
    stateHash,
    nowMs = Date.now(),
  } = {}) {
    assertValidAccountId(accountId);
    assertValidOperation(operation);
    assertHex64(stateHash, 'stateHash');
    if (!challenge || typeof challenge !== 'object') {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'Signed challenge required');
    }
    assertNoForbiddenSecrets(challenge, 'RecoveryChallengeV1');

    if (operation === RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY && this.#authorityMode !== RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY) {
      this.#emitAudit('POLICY_DENIED', operation, accountId, 'AUTHORITY_MODE_VIOLATION', nowMs);
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.AUTHORITY_MODE_VIOLATION,
        'LOCAL_SCOPED_AUTHORITY cannot commit CROSS_DEVICE_RECOVERY'
      );
    }

    if (this.#consumedChallenges.has(challenge.challengeId)) {
      this.#emitAudit('POLICY_DENIED', challenge.challengeId, accountId, 'CHALLENGE_REPLAYED', nowMs);
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_REPLAYED, 'Challenge already consumed');
    }
    const active = this.#activeChallenges.get(challenge.challengeId);
    if (!active) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_NOT_FOUND, 'Challenge not issued by this authority');
    }
    if (this.#monotonicNow() > active.monoDeadline || nowMs > challenge.expiresAtMs || nowMs + 5_000 < challenge.issuedAtMs) {
      this.#activeChallenges.delete(challenge.challengeId);
      this.#emitAudit('POLICY_DENIED', challenge.challengeId, accountId, 'CHALLENGE_EXPIRED', nowMs);
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_EXPIRED, 'Challenge expired');
    }
    if (active.accountId !== accountId || challenge.accountId !== accountId) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Challenge accountId mismatch');
    }
    if (active.operation !== operation || challenge.operation !== operation || active.nonceHex !== challenge.nonceHex) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CHALLENGE_SCOPE_MISMATCH, 'Challenge scope/nonce mismatch');
    }

    // Verify challenge Ed25519 signature if a trustRegistry is attached
    if (this.#trustRegistry) {
      await verifyRecoveryChallenge({
        challenge,
        trustRegistry: this.#trustRegistry,
        expectedAccountId: accountId,
        expectedOperation: operation,
        requireExternalAuthority: operation === RecoveryCheckpointOperation.CROSS_DEVICE_RECOVERY,
        nowMs,
      });
    }

    // Consume single-use challenge immediately (no replay even if CAS check fails)
    this.#activeChallenges.delete(challenge.challengeId);
    this.#consumedChallenges.add(challenge.challengeId);

    const cur = this.getAccountState(accountId);
    if (cur.lastIssuedAtMs > 0 && nowMs + 5_000 < cur.lastIssuedAtMs) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.CLOCK_SKEW_DETECTED, 'Commit timestamp regressed past previous receipt');
    }

    // Strict CAS checks
    if (expectedGeneration < cur.vaultGeneration || expectedCheckpointSeq < cur.checkpointSeq) {
      this.#emitAudit('POLICY_DENIED', challenge.challengeId, accountId, 'ROLLBACK_DETECTED', nowMs);
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.ROLLBACK_DETECTED,
        `Rollback attempt: expected (${expectedGeneration},${expectedCheckpointSeq}) < current (${cur.vaultGeneration},${cur.checkpointSeq})`
      );
    }
    if (expectedGeneration !== cur.vaultGeneration || expectedCheckpointSeq !== cur.checkpointSeq) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.CAS_CONFLICT,
        `CAS mismatch: expected (${expectedGeneration},${expectedCheckpointSeq}) != current (${cur.vaultGeneration},${cur.checkpointSeq})`
      );
    }

    // Strict monotonic advancement checks
    if (!Number.isSafeInteger(nextGeneration) || !Number.isSafeInteger(nextCheckpointSeq)) {
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.INVALID_ARGUMENT, 'nextGeneration and nextCheckpointSeq must be safe integers');
    }
    if (nextGeneration < cur.vaultGeneration) {
      this.#emitAudit('POLICY_DENIED', challenge.challengeId, accountId, 'GENERATION_REGRESSION', nowMs);
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.GENERATION_REGRESSION, 'vaultGeneration cannot regress');
    }
    if (nextCheckpointSeq <= cur.checkpointSeq) {
      this.#emitAudit('POLICY_DENIED', challenge.challengeId, accountId, 'ROLLBACK_DETECTED', nowMs);
      throw new RecoveryAuthorityError(RecoveryAuthorityErrorCode.ROLLBACK_DETECTED, 'checkpointSeq must strictly increase');
    }
    if (nextCheckpointSeq !== cur.checkpointSeq + 1) {
      throw new RecoveryAuthorityError(
        RecoveryAuthorityErrorCode.SEQUENCE_GAP_DETECTED,
        `checkpointSeq must advance by exactly +1 (expected ${cur.checkpointSeq + 1}, got ${nextCheckpointSeq})`
      );
    }

    if (operation === RecoveryCheckpointOperation.CHECKPOINT_COMMIT) {
      const requiredGen = cur.vaultGeneration === 0 ? 1 : cur.vaultGeneration;
      if (nextGeneration !== requiredGen) {
        const code = nextGeneration < requiredGen
          ? RecoveryAuthorityErrorCode.GENERATION_REGRESSION
          : RecoveryAuthorityErrorCode.SEQUENCE_GAP_DETECTED;
        throw new RecoveryAuthorityError(code, `CHECKPOINT_COMMIT requires vaultGeneration=${requiredGen}, got ${nextGeneration}`);
      }
    } else {
      // REKEY_ROTATION, CROSS_DEVICE_RECOVERY, LOCAL_RECOVERY must bump generation by exactly +1
      const requiredGen = cur.vaultGeneration + 1;
      if (nextGeneration !== requiredGen) {
        const code = nextGeneration < requiredGen
          ? RecoveryAuthorityErrorCode.GENERATION_REGRESSION
          : RecoveryAuthorityErrorCode.SEQUENCE_GAP_DETECTED;
        throw new RecoveryAuthorityError(code, `${operation} requires vaultGeneration=${requiredGen}, got ${nextGeneration}`);
      }
    }

    const receiptId = `rcpt-${randomNonceHex(16)}`;
    const payload = {
      schemaVersion: RECOVERY_AUTHORITY_SCHEMA_VERSION,
      receiptId,
      accountId,
      operation,
      authorityMode: this.#authorityMode,
      keyId: this.#keyId,
      challengeId: challenge.challengeId,
      nonceHex: challenge.nonceHex,
      vaultGeneration: nextGeneration,
      checkpointSeq: nextCheckpointSeq,
      stateHash,
      previousReceiptHash: cur.lastReceiptHash,
      issuedAtMs: nowMs,
    };
    const domain = receiptDomainFor(this.#authorityMode);
    const signatureHex = await signEd25519(this.#privateKey, domain, payload);
    const unsignedWithSig = { ...payload, signatureHex };
    const receiptHash = await computeReceiptHash(unsignedWithSig);
    const signedReceipt = Object.freeze({ ...unsignedWithSig, receiptHash });

    this.#accounts.set(accountId, Object.freeze({
      accountId,
      vaultGeneration: nextGeneration,
      checkpointSeq: nextCheckpointSeq,
      stateHash,
      lastReceiptHash: receiptHash,
      lastIssuedAtMs: nowMs,
    }));
    const list = this.#receiptLog.get(accountId) || [];
    list.push(signedReceipt);
    this.#receiptLog.set(accountId, list);

    this.#emitAudit('POLICY_ALLOWED', receiptId, accountId, 'RECEIPT_COMMITTED', nowMs);
    return signedReceipt;
  }
}
