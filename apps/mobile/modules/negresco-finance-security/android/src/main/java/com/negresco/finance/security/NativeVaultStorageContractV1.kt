package com.negresco.finance.security

import java.io.File
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * R01.2 — NativeVaultStorageContractV1 (Android production-facing contract boundary).
 *
 * Pure Kotlin contract aligned 1:1 with packages/security-core/src/native-vault-storage-contract-v1.mjs
 * and NativeFinancialBridgeCapabilities.Operation.
 *
 * R01.2 Hardening:
 * - Removes caller-declared `hardwareCryptoAuthenticated: Boolean` completely.
 * - Replaces it with `NativeOperationAuthorityV1`: per-process random epoch + HMAC-SHA256
 *   + single-use issuance registry + System.nanoTime() monotonic deadline.
 * - Destructive actions (RESTORE, MIGRATE, WIPE) require dedicated native authorization
 *   with HARDWARE_BIOMETRIC_CRYPTO_OBJECT assurance in production mode.
 * - Contains NO SQLCipher/Biometric Gradle dependencies in `implementation` scope and exposes
 *   NO JS-callable grant APIs (preserving M164, M170 and M209 release isolation gates).
 */
internal interface NativeVaultStorageContractV1 {
  enum class ErrorCode {
    INVALID_AUTHORIZATION,
    AUTHORIZATION_EXPIRED,
    AUTHORIZATION_REPLAYED,
    AUTHORIZATION_NOT_ISSUED,
    AUTHORIZATION_STALE_EPOCH,
    DESTRUCTIVE_AUTHORIZATION_REQUIRED,
    OPERATION_SCOPE_MISMATCH,
    ACCOUNT_ISOLATION_VIOLATION,
    OPERATION_CANCELLED,
    PLAINTEXT_FALLBACK_FORBIDDEN,
    KEY_CUSTODY_UNAVAILABLE,
    INTEGRITY_CORRUPTION_DETECTED,
    BACKUP_VALIDATION_FAILED,
    INSECURE_FILESYSTEM_STATE,
    TRANSACTION_ABORTED,
    VAULT_LOCKED,
  }

  enum class VaultAction(val wireId: String, val destructive: Boolean) {
    OVERVIEW("overview", false),
    HISTORY("history", false),
    APPEND("append", false),
    RECOVER_RECEIPT("recover-receipt", false),
    EXPORT("export", false),
    RESTORE("restore", true),
    MIGRATE("migrate", true),
    WIPE("wipe", true);

    companion object {
      fun fromBridgeOperation(op: NativeFinancialBridgeCapabilities.Operation): VaultAction = when (op) {
        NativeFinancialBridgeCapabilities.Operation.OVERVIEW -> OVERVIEW
        NativeFinancialBridgeCapabilities.Operation.HISTORY -> HISTORY
        NativeFinancialBridgeCapabilities.Operation.APPEND -> APPEND
        NativeFinancialBridgeCapabilities.Operation.RECOVER_RECEIPT -> RECOVER_RECEIPT
        NativeFinancialBridgeCapabilities.Operation.EXPORT -> EXPORT
        NativeFinancialBridgeCapabilities.Operation.RESTORE -> RESTORE
        NativeFinancialBridgeCapabilities.Operation.MIGRATE -> MIGRATE
      }
    }
  }

  enum class AssuranceLevel {
    HARDWARE_BIOMETRIC_CRYPTO_OBJECT,
    SYNTHETIC_TEST_ONLY,
  }

  /**
   * Native-boundary-issued single-use grant.
   * Callers cannot self-declare verification: only a grant whose HMAC-SHA256 tag
   * matches the live NativeOperationAuthorityV1 epoch and issuance registry is accepted.
   */
  data class VerifiedOperationGrant internal constructor(
    val operationId: String,
    val accountId: String,
    val action: VaultAction,
    val assurance: AssuranceLevel,
    val issuedAtMs: Long,
    val expiresAtMs: Long,
    val authorityEpoch: String,
    val authorityTag: ByteArray,
  ) {
    override fun equals(other: Any?): Boolean {
      if (this === other) return true
      if (other !is VerifiedOperationGrant) return false
      return operationId == other.operationId &&
        accountId == other.accountId &&
        action == other.action &&
        assurance == other.assurance &&
        issuedAtMs == other.issuedAtMs &&
        expiresAtMs == other.expiresAtMs &&
        authorityEpoch == other.authorityEpoch &&
        authorityTag.contentEquals(other.authorityTag)
    }

    override fun hashCode(): Int {
      var result = operationId.hashCode()
      result = 31 * result + accountId.hashCode()
      result = 31 * result + action.hashCode()
      result = 31 * result + assurance.hashCode()
      result = 31 * result + issuedAtMs.hashCode()
      result = 31 * result + expiresAtMs.hashCode()
      result = 31 * result + authorityEpoch.hashCode()
      result = 31 * result + authorityTag.contentHashCode()
      return result
    }
  }

  data class LedgerEntry(
    val entryId: String,
    val accountId: String,
    val amountCents: Long,
    val currency: String,
    val category: String,
    val description: String,
    val occurredAtMs: Long,
  )

  data class TransactionReceipt(
    val operationId: String,
    val accountId: String,
    val entriesCount: Int,
    val idempotentReplay: Boolean,
    val committedAtMs: Long,
  )

  data class OverviewSnapshot(
    val accountId: String,
    val entryCount: Int,
    val totalsByCurrency: Map<String, Long>,
  )

  sealed interface Outcome<out T> {
    data class Success<T>(val value: T) : Outcome<T>
    data class Denied(val code: ErrorCode, val reason: String) : Outcome<Nothing>
  }

  fun appendAtomic(
    grant: VerifiedOperationGrant,
    entries: List<LedgerEntry>,
    nowMs: Long,
    isCancelled: () -> Boolean,
  ): Outcome<TransactionReceipt>

  fun overview(grant: VerifiedOperationGrant, nowMs: Long): Outcome<OverviewSnapshot>

  fun recoverReceipt(
    grant: VerifiedOperationGrant,
    targetOperationId: String,
    nowMs: Long,
  ): Outcome<TransactionReceipt?>

  fun verifyCipherIntegrity(): Outcome<Boolean>

  fun exportEncryptedBackup(
    grant: VerifiedOperationGrant,
    destinationFile: File,
    nowMs: Long,
  ): Outcome<File>

  fun restoreEncryptedBackup(
    grant: VerifiedOperationGrant,
    backupFile: File,
    nowMs: Long,
    isCancelled: () -> Boolean = { false },
  ): Outcome<Boolean>

  fun wipe(grant: VerifiedOperationGrant, nowMs: Long): Outcome<Boolean>

  fun lock()
}

/**
 * R01.2 — Local per-process native operation authority for Android.
 *
 * Enforces:
 * - Random per-process epoch (invalidates any grant created before restart).
 * - HMAC-SHA256 tag over every grant field with a per-epoch key that never leaves the authority.
 * - Single-use issuance registry (prevents replay and forged tokens).
 * - Monotonic System.nanoTime() deadline (immune to wall-clock rollback).
 * - Production mode rejects SYNTHETIC_TEST_ONLY grants completely.
 */
internal class NativeOperationAuthorityV1(
  val productionMode: Boolean = true,
  private val monotonicNanos: () -> Long = { System.nanoTime() },
  private val maxTtlMs: Long = 120_000L,
) {
  private val rng = SecureRandom()
  val epochId: String = ByteArray(16).also { rng.nextBytes(it) }.toHex()
  private val macKey: ByteArray = ByteArray(32).also { rng.nextBytes(it) }
  private var destroyed: Boolean = false

  private data class IssuedRecord(
    val accountId: String,
    val action: NativeVaultStorageContractV1.VaultAction,
    val monoDeadlineNanos: Long,
  )

  private val issued = mutableMapOf<String, IssuedRecord>()
  private val consumed = mutableSetOf<String>()

  @Synchronized
  fun issueVerifiedGrant(
    accountId: String,
    action: NativeVaultStorageContractV1.VaultAction,
    assurance: NativeVaultStorageContractV1.AssuranceLevel,
    nowMs: Long,
    ttlMs: Long = 30_000L,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.VerifiedOperationGrant> {
    if (destroyed) {
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_STALE_EPOCH,
        "Authority destroyed",
      )
    }
    if (accountId.length !in 4..64) {
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.ACCOUNT_ISOLATION_VIOLATION,
        "Invalid accountId",
      )
    }
    if (ttlMs !in 1L..maxTtlMs) {
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION,
        "TTL out of range",
      )
    }
    if (productionMode && assurance != NativeVaultStorageContractV1.AssuranceLevel.HARDWARE_BIOMETRIC_CRYPTO_OBJECT) {
      val code = if (action.destructive) {
        NativeVaultStorageContractV1.ErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED
      } else {
        NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION
      }
      return NativeVaultStorageContractV1.Outcome.Denied(code, "Hardware biometric CryptoObject assurance required")
    }
    val opId = "op-" + ByteArray(16).also { rng.nextBytes(it) }.toHex()
    val expiresAtMs = nowMs + ttlMs
    val tag = computeTag(opId, accountId, action, assurance, nowMs, expiresAtMs, epochId)
    val monoDeadline = monotonicNanos() + ttlMs * 1_000_000L
    issued[opId] = IssuedRecord(accountId, action, monoDeadline)
    return NativeVaultStorageContractV1.Outcome.Success(
      NativeVaultStorageContractV1.VerifiedOperationGrant(
        operationId = opId,
        accountId = accountId,
        action = action,
        assurance = assurance,
        issuedAtMs = nowMs,
        expiresAtMs = expiresAtMs,
        authorityEpoch = epochId,
        authorityTag = tag,
      ),
    )
  }

  @Synchronized
  fun verifyAndConsume(
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    expectedAccountId: String,
    expectedAction: NativeVaultStorageContractV1.VaultAction,
    nowMs: Long,
  ): NativeVaultStorageContractV1.ErrorCode? {
    if (destroyed || grant.authorityEpoch != epochId) {
      return NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_STALE_EPOCH
    }
    if (grant.accountId != expectedAccountId) {
      return NativeVaultStorageContractV1.ErrorCode.ACCOUNT_ISOLATION_VIOLATION
    }
    if (grant.action != expectedAction) {
      return NativeVaultStorageContractV1.ErrorCode.OPERATION_SCOPE_MISMATCH
    }
    if (productionMode && grant.assurance != NativeVaultStorageContractV1.AssuranceLevel.HARDWARE_BIOMETRIC_CRYPTO_OBJECT) {
      return if (expectedAction.destructive) {
        NativeVaultStorageContractV1.ErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED
      } else {
        NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION
      }
    }
    if (grant.expiresAtMs <= grant.issuedAtMs || (grant.expiresAtMs - grant.issuedAtMs) > 300_000L) {
      return NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION
    }
    if (nowMs > grant.expiresAtMs || (nowMs + 5_000L) < grant.issuedAtMs) {
      return NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_EXPIRED
    }
    val expectedTag = computeTag(
      grant.operationId,
      grant.accountId,
      grant.action,
      grant.assurance,
      grant.issuedAtMs,
      grant.expiresAtMs,
      grant.authorityEpoch,
    )
    if (!MessageDigest.isEqual(expectedTag, grant.authorityTag)) {
      return NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION
    }
    val record = issued[grant.operationId]
      ?: return if (consumed.contains(grant.operationId)) {
        NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_REPLAYED
      } else {
        NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_NOT_ISSUED
      }
    if (monotonicNanos() > record.monoDeadlineNanos) {
      issued.remove(grant.operationId)
      return NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_EXPIRED
    }
    if (record.accountId != expectedAccountId || record.action != expectedAction) {
      return NativeVaultStorageContractV1.ErrorCode.OPERATION_SCOPE_MISMATCH
    }
    issued.remove(grant.operationId)
    consumed.add(grant.operationId)
    return null
  }

  @Synchronized
  fun destroy() {
    destroyed = true
    macKey.fill(0)
    issued.clear()
    consumed.clear()
  }

  private fun computeTag(
    operationId: String,
    accountId: String,
    action: NativeVaultStorageContractV1.VaultAction,
    assurance: NativeVaultStorageContractV1.AssuranceLevel,
    issuedAtMs: Long,
    expiresAtMs: Long,
    epoch: String,
  ): ByteArray {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(macKey, "HmacSHA256"))
    val canonical = "$operationId|$accountId|${action.wireId}|${assurance.name}|$issuedAtMs|$expiresAtMs|$epoch"
    return mac.doFinal(canonical.toByteArray(Charsets.UTF_8))
  }

  private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }
}
