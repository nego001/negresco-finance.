package com.negresco.finance.security

/**
 * R01.1 — NativeVaultStorageContractV1 (Android production-facing contract boundary).
 *
 * Pure Kotlin contract aligned 1:1 with packages/security-core/src/native-vault-storage-contract-v1.mjs
 * and NativeFinancialBridgeCapabilities.Operation.
 *
 * Contains NO SQLCipher/Biometric Gradle dependencies in `implementation` scope and exposes
 * NO JS-callable grant APIs (preserving M164, M170 and M209 release isolation gates until
 * physical QA approval on the exact Android candidate).
 */
internal interface NativeVaultStorageContractV1 {
  enum class ErrorCode {
    INVALID_AUTHORIZATION,
    AUTHORIZATION_EXPIRED,
    AUTHORIZATION_REPLAYED,
    OPERATION_SCOPE_MISMATCH,
    ACCOUNT_ISOLATION_VIOLATION,
    OPERATION_CANCELLED,
    PLAINTEXT_FALLBACK_FORBIDDEN,
    KEY_CUSTODY_UNAVAILABLE,
    INTEGRITY_CORRUPTION_DETECTED,
    TRANSACTION_ABORTED,
    VAULT_LOCKED,
  }

  data class OperationAuthorization(
    val operationId: String,
    val accountId: String,
    val operation: NativeFinancialBridgeCapabilities.Operation,
    val issuedAtMs: Long,
    val expiresAtMs: Long,
    val singleUse: Boolean = true,
    val cancelled: Boolean = false,
    val hardwareCryptoAuthenticated: Boolean,
  ) {
    fun validateFailClosed(
      expectedAccountId: String,
      expectedOperation: NativeFinancialBridgeCapabilities.Operation,
      nowMs: Long,
    ): ErrorCode? = when {
      cancelled -> ErrorCode.OPERATION_CANCELLED
      !singleUse -> ErrorCode.INVALID_AUTHORIZATION
      operationId.length !in 8..128 -> ErrorCode.INVALID_AUTHORIZATION
      accountId != expectedAccountId -> ErrorCode.ACCOUNT_ISOLATION_VIOLATION
      operation != expectedOperation -> ErrorCode.OPERATION_SCOPE_MISMATCH
      !hardwareCryptoAuthenticated -> ErrorCode.INVALID_AUTHORIZATION
      expiresAtMs <= issuedAtMs || (expiresAtMs - issuedAtMs) > 300_000L -> ErrorCode.INVALID_AUTHORIZATION
      nowMs > expiresAtMs || (nowMs + 5_000L) < issuedAtMs -> ErrorCode.AUTHORIZATION_EXPIRED
      else -> null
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
    auth: OperationAuthorization,
    entries: List<LedgerEntry>,
    nowMs: Long,
    isCancelled: () -> Boolean,
  ): Outcome<TransactionReceipt>

  fun overview(auth: OperationAuthorization, nowMs: Long): Outcome<OverviewSnapshot>

  fun recoverReceipt(
    auth: OperationAuthorization,
    targetOperationId: String,
    nowMs: Long,
  ): Outcome<TransactionReceipt?>

  fun verifyCipherIntegrity(): Outcome<Boolean>

  fun lock()
}
