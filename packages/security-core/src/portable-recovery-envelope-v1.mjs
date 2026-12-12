/**
 * Negresco Finance — PortableRecoveryEnvelopeV1 & High-Entropy Recovery Kit (R02.3)
 *
 * Pure portable ESM module (zero node:* imports; standard Web Crypto API:
 * AES-256-GCM, HKDF-SHA256, HMAC-SHA256, SHA-256, Ed25519, getRandomValues).
 * Interoperable across Android, Linux, Windows and macOS without depending on
 * any single device's local keystore.
 *
 * Security invariants (fail-closed):
 * - High-entropy 256-bit recovery kit with SHA-256 integrity checksum; weak or
 *   low-entropy keys are rejected fail-closed (R02_WEAK_RECOVERY_KIT).
 * - Purpose-separated key derivation via HKDF-SHA256 with random 32-byte salt
 *   and domain-bound info (non-extractable AES-256-GCM key + HMAC-SHA256 key-commitment).
 * - Authenticated encryption (AES-256-GCM) with AAD binding schemaVersion,
 *   envelopeId, accountId, vaultGeneration, checkpointSeq, stateHash, kitId and originPlatform.
 * - Domain-separated Ed25519 signed manifest verified against pinned AuthorityTrustRegistry
 *   anchors (preserving EXTERNAL_INDEPENDENT_AUTHORITY vs LOCAL_SCOPED_AUTHORITY separation)
 *   and compatible with R02.2 signed receipts + anti-rollback monotonic counters.
 * - Metadata-only audit events via audit-core/events.mjs (zero secrets/payload in logs/errors).
 */
import { createAuditEvent } from '../../audit-core/src/events.mjs';
import {
  RecoveryAuthorityMode,
  randomNonceHex,
  sha256Hex,
  verifySignedReceipt,
} from './recovery-authority-contract-v1.mjs';

export const PORTABLE_ENVELOPE_SCHEMA_VERSION = 1;
export const RECOVERY_KIT_FORMAT_VERSION = 1;

export const PortablePlatform = Object.freeze({
  ANDROID: 'android',
  LINUX: 'linux',
  WINDOWS: 'windows',
  MACOS: 'macos',
});

export const EnvelopeSigningDomain = Object.freeze({
  MANIFEST_EXTERNAL: 'NEGRESCO_R02_ENVELOPE_MANIFEST_EXTERNAL_V1',
  MANIFEST_LOCAL: 'NEGRESCO_R02_ENVELOPE_MANIFEST_LOCAL_V1',
});

export const PortableEnvelopeErrorCode = Object.freeze({
  INVALID_ARGUMENT: 'R02_ENV_INVALID_ARGUMENT',
  UNSUPPORTED_SCHEMA_VERSION: 'R02_ENV_UNSUPPORTED_SCHEMA_VERSION',
  WEAK_RECOVERY_KIT: 'R02_ENV_WEAK_RECOVERY_KIT',
  INVALID_RECOVERY_KIT_CHECKSUM: 'R02_ENV_INVALID_RECOVERY_KIT_CHECKSUM',
  SECRET_FIELD_FORBIDDEN: 'R02_ENV_SECRET_FIELD_FORBIDDEN',
  ACCOUNT_ISOLATION_VIOLATION: 'R02_ENV_ACCOUNT_ISOLATION_VIOLATION',
  AUTHORITY_MODE_VIOLATION: 'R02_ENV_AUTHORITY_MODE_VIOLATION',
  UNTRUSTED_KEY_ID: 'R02_ENV_UNTRUSTED_KEY_ID',
  INVALID_SIGNATURE: 'R02_ENV_INVALID_SIGNATURE',
  AEAD_AUTHENTICATION_FAILED: 'R02_ENV_AEAD_AUTHENTICATION_FAILED',
  PAYLOAD_HASH_MISMATCH: 'R02_ENV_PAYLOAD_HASH_MISMATCH',
  ROLLBACK_DETECTED: 'R02_ENV_ROLLBACK_DETECTED',
  GENERATION_REGRESSION: 'R02_ENV_GENERATION_REGRESSION',
  ENVELOPE_CORRUPTED: 'R02_ENV_ENVELOPE_CORRUPTED',
  RECEIPT_MISMATCH: 'R02_ENV_RECEIPT_MISMATCH',
});

const VALID_PLATFORMS = new Set(Object.values(PortablePlatform));
const VALID_MODES = new Set(Object.values(RecoveryAuthorityMode));
const ACCOUNT_ID_RE = /^[a-z0-9][a-z0-9._-]{3,63}$/;
const KEY_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{3,63}$/;
const KIT_ID_RE = /^kit-[0-9a-f]{32}$/;
const ENVELOPE_ID_RE = /^env-[0-9a-f]{32}$/;
const HEX_24_RE = /^[0-9a-f]{24}$/;
const HEX_32_RE = /^[0-9a-f]{32}$/;
const HEX_64_RE = /^[0-9a-f]{64}$/;
const HEX_128_RE = /^[0-9a-f]{128}$/;

const FORBIDDEN_SECRET_KEYS = new Set([
  'rawKey',
  'keyBytes',
  'keyHex',
  'privateKey',
  'secret',
  'secretBytes',
  'recoveryCode',
  'password',
  'passphrase',
  'seed',
  'mnemonic',
  'plaintext',
]);

const textEncoder = new TextEncoder();

export class PortableEnvelopeError extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.name = 'PortableEnvelopeError';
    this.code = code;
  }
}

function getWebCrypto() {
  const wc = globalThis.crypto;
  if (!wc || !wc.subtle || typeof wc.getRandomValues !== 'function') {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.INVALID_ARGUMENT,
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

function hexToBytes(hex, expectedByteLen = null) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(hex)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Malformed lowercase hex encoding');
  }
  const len = hex.length / 2;
  if (expectedByteLen !== null && len !== expectedByteLen) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Unexpected hex byte length');
  }
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  return out;
}

function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function canonicalJson(obj) {
  const keys = Object.keys(obj).sort();
  const normalized = {};
  for (const k of keys) normalized[k] = obj[k];
  return JSON.stringify(normalized);
}

function toSafeAuditId(value, fallback = 'r02_env') {
  const cleaned = String(value || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

function emitAudit(auditSink, type, correlationId, actorId, reasonCode, nowMs) {
  if (typeof auditSink !== 'function') return;
  const ev = createAuditEvent(
    {
      type,
      correlationId: toSafeAuditId(correlationId, 'r02_env'),
      actorId: toSafeAuditId(actorId, 'account'),
      reasonCode: toSafeAuditId(reasonCode, 'UNKNOWN'),
    },
    nowMs
  );
  auditSink(ev);
}

function assertNoForbiddenSecrets(obj, context) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SECRET_KEYS.has(key)) {
      throw new PortableEnvelopeError(
        PortableEnvelopeErrorCode.SECRET_FIELD_FORBIDDEN,
        `Forbidden secret field "${key}" rejected in ${context}`
      );
    }
  }
}

function assertHighEntropyBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT,
      'Recovery kit secret must be exactly 32 bytes (256 bits)'
    );
  }
  const distinct = new Set(bytes);
  if (distinct.size < 16) {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT,
      'Recovery kit rejected: insufficient byte entropy'
    );
  }
}

async function computeKitChecksumHex(kitId, secretBytes) {
  const prefix = textEncoder.encode(`NEGRESCO_R02_KIT_CHK_V1|${kitId}|`);
  const input = concatBytes(prefix, secretBytes);
  try {
    const digest = await sha256Hex(input);
    return digest.slice(0, 8);
  } finally {
    input.fill(0);
  }
}

/**
 * Generates a 256-bit high-entropy recovery kit with an integrity checksum.
 * Returns { formatVersion, kitId, checksumHex, recoveryCode, secretBytes }.
 * Callers must zero secretBytes after use and never log recoveryCode.
 */
export async function generateHighEntropyRecoveryKit() {
  const wc = getWebCrypto();
  const secretBytes = new Uint8Array(32);
  wc.getRandomValues(secretBytes);
  assertHighEntropyBytes(secretBytes);
  const kitId = `kit-${randomNonceHex(16)}`;
  const checksumHex = await computeKitChecksumHex(kitId, secretBytes);
  const hex = bytesToHex(secretBytes);
  const groups = [];
  for (let i = 0; i < 64; i += 8) groups.push(hex.slice(i, i + 8));
  const recoveryCode = `NGFRK1-${kitId}-${groups.join('-')}-${checksumHex}`;
  return Object.freeze({
    formatVersion: RECOVERY_KIT_FORMAT_VERSION,
    kitId,
    checksumHex,
    recoveryCode,
    secretBytes,
  });
}

/**
 * Parses and validates a recovery kit (from recoveryCode string or { kitId, secretBytes }).
 * Never leaks secret bytes in thrown errors.
 */
export async function parseAndValidateRecoveryKit(kitInput) {
  if (typeof kitInput === 'string') {
    const parts = kitInput.trim().toLowerCase().split('-');
    // Format: ngfrk1 - kit - <32hex> - <8hex>x8 - <8hex checksum> => 12 parts
    if (parts.length !== 12 || parts[0] !== 'ngfrk1' || parts[1] !== 'kit') {
      throw new PortableEnvelopeError(
        PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT,
        'Malformed recovery kit format'
      );
    }
    const kitId = `kit-${parts[2]}`;
    if (!KIT_ID_RE.test(kitId)) {
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT, 'Invalid recovery kit identifier');
    }
    const secretHex = parts.slice(3, 11).join('');
    const checksumHex = parts[11];
    if (!HEX_64_RE.test(secretHex) || !/^[0-9a-f]{8}$/.test(checksumHex)) {
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT, 'Malformed recovery kit segments');
    }
    const secretBytes = hexToBytes(secretHex, 32);
    try {
      assertHighEntropyBytes(secretBytes);
      const expectedChk = await computeKitChecksumHex(kitId, secretBytes);
      if (expectedChk !== checksumHex) {
        throw new PortableEnvelopeError(
          PortableEnvelopeErrorCode.INVALID_RECOVERY_KIT_CHECKSUM,
          'Recovery kit checksum mismatch'
        );
      }
      return { kitId, checksumHex, secretBytes };
    } catch (err) {
      secretBytes.fill(0);
      throw err;
    }
  }
  if (kitInput && typeof kitInput === 'object') {
    if (typeof kitInput.recoveryCode === 'string') {
      return parseAndValidateRecoveryKit(kitInput.recoveryCode);
    }
    if (typeof kitInput.kitId === 'string' && kitInput.secretBytes instanceof Uint8Array) {
      if (!KIT_ID_RE.test(kitInput.kitId)) {
        throw new PortableEnvelopeError(PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT, 'Invalid recovery kitId');
      }
      const copy = new Uint8Array(kitInput.secretBytes);
      try {
        assertHighEntropyBytes(copy);
        const checksumHex = await computeKitChecksumHex(kitInput.kitId, copy);
        if (kitInput.checksumHex && kitInput.checksumHex !== checksumHex) {
          throw new PortableEnvelopeError(
            PortableEnvelopeErrorCode.INVALID_RECOVERY_KIT_CHECKSUM,
            'Recovery kit checksum mismatch'
          );
        }
        return { kitId: kitInput.kitId, checksumHex, secretBytes: copy };
      } catch (err) {
        copy.fill(0);
        throw err;
      }
    }
  }
  throw new PortableEnvelopeError(PortableEnvelopeErrorCode.WEAK_RECOVERY_KIT, 'Valid high-entropy recovery kit required');
}

/**
 * Derives non-extractable purpose-separated keys via HKDF-SHA256:
 * - encryptionKey: AES-256-GCM
 * - contextMacKey: HMAC-SHA256 (key commitment over manifest + ciphertext hash)
 */
export async function deriveEnvelopeKeys({ secretBytes, saltBytes, accountId, envelopeId, kitId }) {
  assertHighEntropyBytes(secretBytes);
  if (!(saltBytes instanceof Uint8Array) || saltBytes.length !== 32) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, '32-byte HKDF salt required');
  }
  const wc = getWebCrypto();
  const baseKey = await wc.subtle.importKey('raw', secretBytes, 'HKDF', false, ['deriveKey']);
  const encInfo = textEncoder.encode(`NEGRESCO_R02_ENVELOPE_AES256GCM_V1|${accountId}|${envelopeId}|${kitId}`);
  const macInfo = textEncoder.encode(`NEGRESCO_R02_ENVELOPE_CONTEXT_MAC_V1|${accountId}|${envelopeId}|${kitId}`);
  const encryptionKey = await wc.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: encInfo },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const contextMacKey = await wc.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: macInfo },
    baseKey,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  );
  return { encryptionKey, contextMacKey };
}

function buildCanonicalAadJson({ schemaVersion, envelopeId, accountId, vaultGeneration, checkpointSeq, stateHash, kitId, originPlatform }) {
  return canonicalJson({
    schemaVersion,
    envelopeId,
    accountId,
    vaultGeneration,
    checkpointSeq,
    stateHash,
    kitId,
    originPlatform,
  });
}

function manifestDomainFor(authorityMode) {
  return authorityMode === RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY
    ? EnvelopeSigningDomain.MANIFEST_EXTERNAL
    : EnvelopeSigningDomain.MANIFEST_LOCAL;
}

function buildManifestSigningPreimage(manifest) {
  const domain = manifestDomainFor(manifest.authorityMode);
  return textEncoder.encode(`${domain}|${canonicalJson(manifest)}`);
}

function buildContextMacInput(manifestCore) {
  return textEncoder.encode(`NEGRESCO_R02_CONTEXT_COMMIT_V1|${canonicalJson(manifestCore)}`);
}

/**
 * Seals payloadBytes into an authenticated, signed PortableRecoveryEnvelopeV1
 * decoupled from any device-local key.
 */
export async function sealPortableRecoveryEnvelope({
  accountId,
  originPlatform,
  vaultGeneration,
  checkpointSeq,
  stateHash,
  payloadBytes,
  recoveryKit,
  authorityPrivateKey,
  authorityMode,
  authorityKeyId,
  receipt = null,
  nowMs = Date.now(),
  auditSink = null,
} = {}) {
  if (typeof accountId !== 'string' || !ACCOUNT_ID_RE.test(accountId)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Invalid accountId');
  }
  if (!VALID_PLATFORMS.has(originPlatform)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, 'Invalid originPlatform');
  }
  if (!Number.isSafeInteger(vaultGeneration) || vaultGeneration < 1) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.GENERATION_REGRESSION, 'vaultGeneration must be >= 1');
  }
  if (!Number.isSafeInteger(checkpointSeq) || checkpointSeq < 1) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ROLLBACK_DETECTED, 'checkpointSeq must be >= 1');
  }
  if (typeof stateHash !== 'string' || !HEX_64_RE.test(stateHash)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, 'stateHash must be 64-char hex');
  }
  if (!(payloadBytes instanceof Uint8Array) || payloadBytes.length === 0) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, 'Non-empty Uint8Array payloadBytes required');
  }
  if (!VALID_MODES.has(authorityMode)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.AUTHORITY_MODE_VIOLATION, 'Invalid authorityMode');
  }
  if (typeof authorityKeyId !== 'string' || !KEY_ID_RE.test(authorityKeyId)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, 'Invalid authorityKeyId');
  }
  if (!authorityPrivateKey) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, 'Ed25519 authorityPrivateKey required');
  }
  if (receipt !== null) {
    if (
      typeof receipt !== 'object' ||
      receipt.accountId !== accountId ||
      receipt.vaultGeneration !== vaultGeneration ||
      receipt.checkpointSeq !== checkpointSeq ||
      receipt.stateHash !== stateHash ||
      receipt.authorityMode !== authorityMode ||
      receipt.keyId !== authorityKeyId ||
      typeof receipt.receiptHash !== 'string' ||
      !HEX_64_RE.test(receipt.receiptHash)
    ) {
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.RECEIPT_MISMATCH, 'Attached R02.2 receipt does not match envelope metadata');
    }
  }

  const parsedKit = await parseAndValidateRecoveryKit(recoveryKit);
  const wc = getWebCrypto();
  const envelopeId = `env-${randomNonceHex(16)}`;
  const saltBytes = new Uint8Array(32);
  const ivBytes = new Uint8Array(12);
  wc.getRandomValues(saltBytes);
  wc.getRandomValues(ivBytes);

  try {
    const payloadSha256 = await sha256Hex(payloadBytes);
    const aadJson = buildCanonicalAadJson({
      schemaVersion: PORTABLE_ENVELOPE_SCHEMA_VERSION,
      envelopeId,
      accountId,
      vaultGeneration,
      checkpointSeq,
      stateHash,
      kitId: parsedKit.kitId,
      originPlatform,
    });
    const aadBytes = textEncoder.encode(aadJson);

    const { encryptionKey, contextMacKey } = await deriveEnvelopeKeys({
      secretBytes: parsedKit.secretBytes,
      saltBytes,
      accountId,
      envelopeId,
      kitId: parsedKit.kitId,
    });

    const sealedBuf = new Uint8Array(
      await wc.subtle.encrypt(
        { name: 'AES-GCM', iv: ivBytes, additionalData: aadBytes, tagLength: 128 },
        encryptionKey,
        payloadBytes
      )
    );
    const ciphertextBytes = sealedBuf.subarray(0, sealedBuf.length - 16);
    const authTagBytes = sealedBuf.subarray(sealedBuf.length - 16);
    const ciphertextSha256 = await sha256Hex(sealedBuf);

    const manifestCore = {
      schemaVersion: PORTABLE_ENVELOPE_SCHEMA_VERSION,
      envelopeId,
      accountId,
      originPlatform,
      kitId: parsedKit.kitId,
      authorityMode,
      authorityKeyId,
      vaultGeneration,
      checkpointSeq,
      stateHash,
      payloadSha256,
      ciphertextSha256,
      receiptHash: receipt ? receipt.receiptHash : null,
      issuedAtMs: nowMs,
    };
    const contextTagBytes = new Uint8Array(
      await wc.subtle.sign('HMAC', contextMacKey, buildContextMacInput(manifestCore))
    );
    const manifest = Object.freeze({
      ...manifestCore,
      contextTagHex: bytesToHex(contextTagBytes),
    });

    const sigBytes = new Uint8Array(
      await wc.subtle.sign('Ed25519', authorityPrivateKey, buildManifestSigningPreimage(manifest))
    );

    emitAudit(auditSink, 'POLICY_ALLOWED', envelopeId, accountId, 'ENVELOPE_SEALED', nowMs);

    return Object.freeze({
      schemaVersion: PORTABLE_ENVELOPE_SCHEMA_VERSION,
      manifest,
      manifestSignatureHex: bytesToHex(sigBytes),
      aadJson,
      saltHex: bytesToHex(saltBytes),
      ivHex: bytesToHex(ivBytes),
      authTagHex: bytesToHex(authTagBytes),
      ciphertextHex: bytesToHex(ciphertextBytes),
      receipt: receipt ? Object.freeze({ ...receipt }) : null,
    });
  } finally {
    parsedKit.secretBytes.fill(0);
  }
}

/**
 * Verifies envelope manifest, Ed25519 signature, trust anchor authorityMode,
 * AAD consistency, ciphertext digest, optional R02.2 receipt, and anti-rollback floors
 * BEFORE any decryption is attempted.
 */
export async function verifyPortableRecoveryEnvelopeManifest({
  envelope,
  trustRegistry,
  expectedAccountId = null,
  minGeneration = 1,
  minCheckpointSeq = 1,
  requireExternalAuthority = false,
} = {}) {
  if (!envelope || typeof envelope !== 'object') {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Envelope object required');
  }
  assertNoForbiddenSecrets(envelope, 'PortableRecoveryEnvelopeV1');
  if (envelope.schemaVersion !== PORTABLE_ENVELOPE_SCHEMA_VERSION) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.UNSUPPORTED_SCHEMA_VERSION, 'Unsupported envelope schemaVersion');
  }
  const m = envelope.manifest;
  if (!m || typeof m !== 'object') {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Envelope manifest required');
  }
  assertNoForbiddenSecrets(m, 'PortableRecoveryManifestV1');
  if (m.schemaVersion !== PORTABLE_ENVELOPE_SCHEMA_VERSION) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.UNSUPPORTED_SCHEMA_VERSION, 'Unsupported manifest schemaVersion');
  }
  if (typeof m.envelopeId !== 'string' || !ENVELOPE_ID_RE.test(m.envelopeId)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Invalid envelopeId');
  }
  if (typeof m.accountId !== 'string' || !ACCOUNT_ID_RE.test(m.accountId)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Invalid manifest accountId');
  }
  if (expectedAccountId && m.accountId !== expectedAccountId) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ACCOUNT_ISOLATION_VIOLATION, 'Envelope accountId mismatch');
  }
  if (!VALID_PLATFORMS.has(m.originPlatform) || typeof m.kitId !== 'string' || !KIT_ID_RE.test(m.kitId)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Invalid manifest originPlatform or kitId');
  }
  if (!VALID_MODES.has(m.authorityMode) || typeof m.authorityKeyId !== 'string' || !KEY_ID_RE.test(m.authorityKeyId)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.AUTHORITY_MODE_VIOLATION, 'Invalid manifest authority metadata');
  }
  if (!Number.isSafeInteger(m.vaultGeneration) || m.vaultGeneration < minGeneration) {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.GENERATION_REGRESSION,
      `Envelope vaultGeneration (${m.vaultGeneration}) below minimum (${minGeneration})`
    );
  }
  if (!Number.isSafeInteger(m.checkpointSeq) || m.checkpointSeq < minCheckpointSeq) {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.ROLLBACK_DETECTED,
      `Envelope checkpointSeq (${m.checkpointSeq}) below minimum (${minCheckpointSeq})`
    );
  }
  if (
    typeof m.stateHash !== 'string' || !HEX_64_RE.test(m.stateHash) ||
    typeof m.payloadSha256 !== 'string' || !HEX_64_RE.test(m.payloadSha256) ||
    typeof m.ciphertextSha256 !== 'string' || !HEX_64_RE.test(m.ciphertextSha256) ||
    typeof m.contextTagHex !== 'string' || !HEX_64_RE.test(m.contextTagHex)
  ) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Malformed manifest hashes');
  }
  if (
    typeof envelope.saltHex !== 'string' || !HEX_64_RE.test(envelope.saltHex) ||
    typeof envelope.ivHex !== 'string' || !HEX_24_RE.test(envelope.ivHex) ||
    typeof envelope.authTagHex !== 'string' || !HEX_32_RE.test(envelope.authTagHex) ||
    typeof envelope.ciphertextHex !== 'string' || envelope.ciphertextHex.length === 0 ||
    typeof envelope.manifestSignatureHex !== 'string' || !HEX_128_RE.test(envelope.manifestSignatureHex)
  ) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Malformed envelope cryptographic fields');
  }

  if (!trustRegistry || typeof trustRegistry.getAnchor !== 'function') {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.UNTRUSTED_KEY_ID, 'AuthorityTrustRegistry required');
  }
  let anchor;
  try {
    anchor = trustRegistry.getAnchor(m.authorityKeyId);
  } catch {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.UNTRUSTED_KEY_ID, `Untrusted authorityKeyId: ${m.authorityKeyId}`);
  }
  if (anchor.authorityMode !== m.authorityMode) {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.AUTHORITY_MODE_VIOLATION,
      'Manifest authorityMode does not match pinned trust anchor mode'
    );
  }
  if (requireExternalAuthority && anchor.authorityMode !== RecoveryAuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY) {
    throw new PortableEnvelopeError(
      PortableEnvelopeErrorCode.AUTHORITY_MODE_VIOLATION,
      'EXTERNAL_INDEPENDENT_AUTHORITY required for portable recovery envelope'
    );
  }

  // Verify Ed25519 signature over domain-separated canonical manifest
  const wc = getWebCrypto();
  const sigOk = await wc.subtle.verify(
    'Ed25519',
    anchor.publicKey,
    hexToBytes(envelope.manifestSignatureHex, 64),
    buildManifestSigningPreimage(m)
  );
  if (!sigOk) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_SIGNATURE, 'Manifest Ed25519 signature verification failed');
  }

  // Verify AAD matches canonical manifest binding
  const expectedAadJson = buildCanonicalAadJson({
    schemaVersion: m.schemaVersion,
    envelopeId: m.envelopeId,
    accountId: m.accountId,
    vaultGeneration: m.vaultGeneration,
    checkpointSeq: m.checkpointSeq,
    stateHash: m.stateHash,
    kitId: m.kitId,
    originPlatform: m.originPlatform,
  });
  if (envelope.aadJson !== expectedAadJson) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.ENVELOPE_CORRUPTED, 'Envelope AAD does not match signed manifest');
  }

  // Verify ciphertext + authTag digest matches signed manifest before decrypting
  const ctBytes = hexToBytes(envelope.ciphertextHex);
  const tagBytes = hexToBytes(envelope.authTagHex, 16);
  const sealedBytes = concatBytes(ctBytes, tagBytes);
  const actualCtHash = await sha256Hex(sealedBytes);
  if (actualCtHash !== m.ciphertextSha256) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED, 'Ciphertext/authTag digest mismatch');
  }

  // If R02.2 receipt is attached or referenced, verify it strictly
  if (m.receiptHash !== null || envelope.receipt !== null) {
    if (!envelope.receipt || envelope.receipt.receiptHash !== m.receiptHash) {
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.RECEIPT_MISMATCH, 'Attached receipt missing or hash mismatch');
    }
    try {
      await verifySignedReceipt({
        receipt: envelope.receipt,
        trustRegistry,
        expectedAccountId: m.accountId,
        minGeneration: minGeneration,
        minCheckpointSeq: minCheckpointSeq,
        requireExternalAuthority,
      });
    } catch {
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.RECEIPT_MISMATCH, 'Attached R02.2 signed receipt failed verification');
    }
    if (
      envelope.receipt.vaultGeneration !== m.vaultGeneration ||
      envelope.receipt.checkpointSeq !== m.checkpointSeq ||
      envelope.receipt.stateHash !== m.stateHash
    ) {
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.RECEIPT_MISMATCH, 'Attached receipt counters/stateHash mismatch');
    }
  }

  return Object.freeze({
    verified: true,
    envelopeId: m.envelopeId,
    accountId: m.accountId,
    authorityMode: anchor.authorityMode,
    vaultGeneration: m.vaultGeneration,
    checkpointSeq: m.checkpointSeq,
  });
}

/**
 * Verifies manifest + signature + anti-rollback, then opens the AES-256-GCM
 * payload using the high-entropy recovery kit.
 */
export async function openPortableRecoveryEnvelope({
  envelope,
  recoveryKit,
  trustRegistry,
  expectedAccountId = null,
  targetPlatform = null,
  minGeneration = 1,
  minCheckpointSeq = 1,
  requireExternalAuthority = false,
  nowMs = Date.now(),
  auditSink = null,
} = {}) {
  if (targetPlatform !== null && !VALID_PLATFORMS.has(targetPlatform)) {
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.INVALID_ARGUMENT, 'Invalid targetPlatform');
  }
  await verifyPortableRecoveryEnvelopeManifest({
    envelope,
    trustRegistry,
    expectedAccountId,
    minGeneration,
    minCheckpointSeq,
    requireExternalAuthority,
  });

  const m = envelope.manifest;
  const parsedKit = await parseAndValidateRecoveryKit(recoveryKit);
  if (parsedKit.kitId !== m.kitId) {
    parsedKit.secretBytes.fill(0);
    emitAudit(auditSink, 'POLICY_DENIED', m.envelopeId, m.accountId, 'KIT_ID_MISMATCH', nowMs);
    throw new PortableEnvelopeError(PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED, 'Recovery kitId does not match envelope');
  }

  const wc = getWebCrypto();
  try {
    const saltBytes = hexToBytes(envelope.saltHex, 32);
    const ivBytes = hexToBytes(envelope.ivHex, 12);
    const ctBytes = hexToBytes(envelope.ciphertextHex);
    const tagBytes = hexToBytes(envelope.authTagHex, 16);
    const sealedBytes = concatBytes(ctBytes, tagBytes);
    const aadBytes = textEncoder.encode(envelope.aadJson);

    const { encryptionKey, contextMacKey } = await deriveEnvelopeKeys({
      secretBytes: parsedKit.secretBytes,
      saltBytes,
      accountId: m.accountId,
      envelopeId: m.envelopeId,
      kitId: m.kitId,
    });

    // Verify HKDF key-commitment tag first
    const manifestCore = {
      schemaVersion: m.schemaVersion,
      envelopeId: m.envelopeId,
      accountId: m.accountId,
      originPlatform: m.originPlatform,
      kitId: m.kitId,
      authorityMode: m.authorityMode,
      authorityKeyId: m.authorityKeyId,
      vaultGeneration: m.vaultGeneration,
      checkpointSeq: m.checkpointSeq,
      stateHash: m.stateHash,
      payloadSha256: m.payloadSha256,
      ciphertextSha256: m.ciphertextSha256,
      receiptHash: m.receiptHash,
      issuedAtMs: m.issuedAtMs,
    };
    const commitOk = await wc.subtle.verify(
      'HMAC',
      contextMacKey,
      hexToBytes(m.contextTagHex, 32),
      buildContextMacInput(manifestCore)
    );
    if (!commitOk) {
      emitAudit(auditSink, 'POLICY_DENIED', m.envelopeId, m.accountId, 'KEY_COMMIT_FAILED', nowMs);
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED, 'Recovery key commitment verification failed');
    }

    let plaintextBytes;
    try {
      plaintextBytes = new Uint8Array(
        await wc.subtle.decrypt(
          { name: 'AES-GCM', iv: ivBytes, additionalData: aadBytes, tagLength: 128 },
          encryptionKey,
          sealedBytes
        )
      );
    } catch {
      emitAudit(auditSink, 'POLICY_DENIED', m.envelopeId, m.accountId, 'AEAD_DECRYPT_FAILED', nowMs);
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.AEAD_AUTHENTICATION_FAILED, 'AES-256-GCM decryption/authentication failed');
    }

    const actualPayloadHash = await sha256Hex(plaintextBytes);
    if (actualPayloadHash !== m.payloadSha256) {
      plaintextBytes.fill(0);
      throw new PortableEnvelopeError(PortableEnvelopeErrorCode.PAYLOAD_HASH_MISMATCH, 'Decrypted payload digest mismatch');
    }

    emitAudit(auditSink, 'POLICY_ALLOWED', m.envelopeId, m.accountId, 'ENVELOPE_OPENED', nowMs);
    return Object.freeze({
      verified: true,
      envelopeId: m.envelopeId,
      accountId: m.accountId,
      originPlatform: m.originPlatform,
      targetPlatform,
      vaultGeneration: m.vaultGeneration,
      checkpointSeq: m.checkpointSeq,
      stateHash: m.stateHash,
      authorityMode: m.authorityMode,
      payloadBytes: plaintextBytes,
    });
  } finally {
    parsedKit.secretBytes.fill(0);
  }
}
