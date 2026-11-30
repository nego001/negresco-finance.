package com.negresco.finance.security

import com.negresco.finance.security.NativeFinancialBridgeCapabilities.Operation

/** JVM-only rehearsal of operation-bound authorization correlation.
 * No biometric proof, key, database, dispatcher or production grant.
 * A complete-looking set of claims must still end in HOLD. */
internal class NativeFinancialAuthorizationM206(
  private val clock: () -> Long = System::nanoTime
) {
  enum class Decision {
    HOLD_SESSION_REVOKED, HOLD_NO_PENDING_ATTEMPT, HOLD_EXPIRED,
    HOLD_ATTEMPT_MISMATCH, HOLD_OPERATION_MISMATCH, HOLD_STRONG_CRYPTO_NOT_PROVEN,
    HOLD_STORAGE_NOT_PROVEN, HOLD_INTEGRITY_NOT_PROVEN, HOLD_CHECKPOINT_NOT_PROVEN,
    HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED
  }
  data class Claims(val crypto: Boolean, val storage: Boolean, val integrity: Boolean, val checkpoint: Boolean)
  internal class Attempt internal constructor(internal val operation: Operation)
  private data class Pending(val attempt: Attempt, val epoch: Long, val started: Long)
  private val lifecycle=NativeLockLifecycleFence()
  private var foreground=false
  private var destroyed=false
  private var pending:Pending?=null
  private var consumedEpoch:Long?=null
  @Synchronized fun foreground() {
    if(destroyed || foreground) return
    foreground=true
    lifecycle.onForeground()
  }
  @Synchronized fun background() {
    foreground=false
    pending=null
    lifecycle.onBackground()
  }
  @Synchronized fun destroy() {
    destroyed=true
    foreground=false
    pending=null
    lifecycle.onDestroyed()
  }
  @Synchronized fun begin(operation:Operation):Attempt? {
    val epoch=lifecycle.beginDiagnosticEpoch() ?: return null
    if(consumedEpoch==epoch || pending!=null) return null
    val attempt=Attempt(operation)
    pending=Pending(attempt,epoch,clock())
    consumedEpoch=epoch
    return attempt
  }
  @Synchronized fun complete(attempt:Attempt?,operation:Operation,claims:Claims):Decision {
    if(lifecycle.beginDiagnosticEpoch()==null) return Decision.HOLD_SESSION_REVOKED
    val expected=pending ?: return Decision.HOLD_NO_PENDING_ATTEMPT
    // Consume before validating any caller-supplied claim.
    pending=null
    if(!lifecycle.isStillDiagnosticEpoch(expected.epoch)) return Decision.HOLD_SESSION_REVOKED
    if(clock()-expected.started !in 0L until 30_000_000_000L) return Decision.HOLD_EXPIRED
    if(attempt!==expected.attempt) return Decision.HOLD_ATTEMPT_MISMATCH
    if(operation!=expected.attempt.operation) return Decision.HOLD_OPERATION_MISMATCH
    if(!claims.crypto) return Decision.HOLD_STRONG_CRYPTO_NOT_PROVEN
    if(!claims.storage) return Decision.HOLD_STORAGE_NOT_PROVEN
    if(!claims.integrity) return Decision.HOLD_INTEGRITY_NOT_PROVEN
    if(!claims.checkpoint) return Decision.HOLD_CHECKPOINT_NOT_PROVEN
    return Decision.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED
  }
}
