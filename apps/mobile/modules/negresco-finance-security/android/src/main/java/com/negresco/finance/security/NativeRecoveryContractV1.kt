package com.negresco.finance.security

/**
 * R02.5 — Pure Kotlin src/main contract mirror for R02 (Integrity & Recovery / P0-3 SEC-05K).
 *
 * Aligned 1:1 with:
 * - packages/security-core/src/recovery-authority-contract-v1.mjs
 * - packages/security-core/src/portable-recovery-envelope-v1.mjs
 * - packages/app-core/src/vault-domain-service-v1.mjs
 *
 * Preserves 100% of M164, M170 and M209 release isolation gates:
 * - Pure Kotlin standard library only (zero SQLCipher, BiometricPrompt, Keystore,
 *   DataStore or JS-callable grant APIs).
 * - Fail-closed anti-rollback monotonic counters, 2-phase journal reconciliation gate,
 *   and explicit EXTERNAL_INDEPENDENT_AUTHORITY vs LOCAL_SCOPED_AUTHORITY separation.
 */
internal object NativeRecoveryContractV1 {
  const val SCHEMA_VERSION: Int = 1

  enum class AuthorityMode(val wireId: String) {
    EXTERNAL_INDEPENDENT_AUTHORITY("EXTERNAL_INDEPENDENT_AUTHORITY"),
    LOCAL_SCOPED_AUTHORITY("LOCAL_SCOPED_AUTHORITY"),
  }

  enum class RecoveryJournalPhase(val wireId: String) {
    PREPARED("PREPARED"),
    COMMITTED("COMMITTED"),
    ABORTED("ABORTED"),
  }

  enum class RecoveryErrorCode {
    AUTHORITY_MODE_VIOLATION,
    ROLLBACK_DETECTED,
    GENERATION_REGRESSION,
    SEQUENCE_GAP_DETECTED,
    PENDING_PREPARED_JOURNAL,
    ACCOUNT_ISOLATION_VIOLATION,
    UNQUALIFIED_EXTERNAL_BOUNDARY,
  }

  data class VaultMetaSnapshot(
    val accountId: String,
    val vaultGeneration: Long,
    val checkpointSeq: Long,
    val stateHash: String,
    val lastReceiptHash: String,
    val authorityMode: AuthorityMode?,
  )

  data class BoundaryEvaluation(
    val qualifiedForCrossDevice: Boolean,
    val errorCode: RecoveryErrorCode?,
    val reason: String,
  )

  /**
   * Validates a monotonic transition of vault_meta counters (fail-closed).
   * Returns null when valid, or a non-null RecoveryErrorCode on rollback/regression/isolation error.
   */
  fun validateMonotonicTransition(
    current: VaultMetaSnapshot,
    next: VaultMetaSnapshot,
    requireGenerationBump: Boolean = false,
  ): RecoveryErrorCode? = when {
    current.accountId != next.accountId -> RecoveryErrorCode.ACCOUNT_ISOLATION_VIOLATION
    next.vaultGeneration < 1L -> RecoveryErrorCode.GENERATION_REGRESSION
    next.checkpointSeq < 1L -> RecoveryErrorCode.ROLLBACK_DETECTED
    next.vaultGeneration < current.vaultGeneration -> RecoveryErrorCode.GENERATION_REGRESSION
    next.checkpointSeq <= current.checkpointSeq -> RecoveryErrorCode.ROLLBACK_DETECTED
    next.checkpointSeq != current.checkpointSeq + 1L -> RecoveryErrorCode.SEQUENCE_GAP_DETECTED
    requireGenerationBump && next.vaultGeneration != current.vaultGeneration + 1L ->
      if (next.vaultGeneration < current.vaultGeneration + 1L) RecoveryErrorCode.GENERATION_REGRESSION
      else RecoveryErrorCode.SEQUENCE_GAP_DETECTED
    else -> null
  }

  /**
   * Fail-closed gate blocking financial reads/writes whenever an interrupted PREPARED
   * 2-phase recovery journal has not yet been reconciled.
   */
  fun checkPendingJournalGate(pendingPhase: RecoveryJournalPhase?): RecoveryErrorCode? =
    if (pendingPhase == RecoveryJournalPhase.PREPARED) RecoveryErrorCode.PENDING_PREPARED_JOURNAL
    else null

  /**
   * Explicit qualification of the external authority boundary for cross-device recovery.
   * Never treats LOCAL_SCOPED_AUTHORITY or an unprovisioned endpoint as qualified.
   */
  fun evaluateCrossDeviceBoundary(
    authorityMode: AuthorityMode,
    pinnedExternalAnchorPresent: Boolean,
    deployedEndpointVerified: Boolean,
  ): BoundaryEvaluation = when {
    authorityMode != AuthorityMode.EXTERNAL_INDEPENDENT_AUTHORITY -> BoundaryEvaluation(
      qualifiedForCrossDevice = false,
      errorCode = RecoveryErrorCode.AUTHORITY_MODE_VIOLATION,
      reason = "LOCAL_SCOPED_AUTHORITY_CANNOT_AUTHORIZE_CROSS_DEVICE",
    )
    !pinnedExternalAnchorPresent -> BoundaryEvaluation(
      qualifiedForCrossDevice = false,
      errorCode = RecoveryErrorCode.UNQUALIFIED_EXTERNAL_BOUNDARY,
      reason = "EXTERNAL_ANCHOR_NOT_PINNED",
    )
    !deployedEndpointVerified -> BoundaryEvaluation(
      qualifiedForCrossDevice = false,
      errorCode = RecoveryErrorCode.UNQUALIFIED_EXTERNAL_BOUNDARY,
      reason = "EXTERNAL_SERVICE_ENDPOINT_NOT_PROVISIONED",
    )
    else -> BoundaryEvaluation(
      qualifiedForCrossDevice = true,
      errorCode = null,
      reason = "EXTERNAL_BOUNDARY_QUALIFIED",
    )
  }
}
