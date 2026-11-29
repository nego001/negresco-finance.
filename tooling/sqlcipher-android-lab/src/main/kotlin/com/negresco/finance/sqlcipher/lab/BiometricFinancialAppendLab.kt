package com.negresco.finance.sqlcipher.lab

import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext

/**
 * Single synthetic financial append after a real per-use strong biometric
 * Keystore decrypt. No cached session, exported key, JS grant or raw DB handle.
 * Only the existing disposable encrypted fixture may be opened.
 */
internal object BiometricFinancialAppendLab {
  internal class Unavailable : IllegalStateException("Synthetic financial operation unavailable")

  suspend fun appendExistingForLabOnly(
    activity: FragmentActivity,
    envelope: ByteArray,
    entries: List<SyntheticFinancialLedger.Entry>
  ): SyntheticFinancialLedger.AppendReceipt =
    withAuthorizedExistingLedger(activity,envelope,entries) { ledger,batch ->
      ledger.appendBatch(batch)
    }

  /** New commit and receipt recovery both require fresh strong authentication.
   * Identity is captured before suspension; no caller-provided authorization. */
  suspend fun appendIdentifiedExistingForLabOnly(
    activity: FragmentActivity,
    envelope: ByteArray,
    operationId: String,
    entries: List<SyntheticFinancialLedger.Entry>
  ): SyntheticFinancialLedger.IdentifiedReceipt {
    require(operationId.length == 36 && operationId.matches(
      Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")))
    return withAuthorizedExistingLedger(activity,envelope,entries) { ledger,batch ->
      ledger.appendIdentifiedBatch(operationId,batch)
    }
  }

  private suspend fun <T> withAuthorizedExistingLedger(
    activity: FragmentActivity,
    envelope: ByteArray,
    entries: List<SyntheticFinancialLedger.Entry>,
    operation: (SyntheticFinancialLedger,List<SyntheticFinancialLedger.Entry>) -> T
  ): T {
    require(entries.size in 1..100)
    val batch = entries.toList()
    require(batch.size in 1..100)
    require(batch.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L })
    require(batch.map { it.id }.toSet().size == batch.size)
    // Capture inputs before suspension. Caller must not concurrently mutate
    // input during the initial copy. Reject malformed frames without a prompt.
    val frame = envelope.copyOf()
    try {
      BiometricSqlCipherKeyEnvelopeLab.validateEnvelopeForLabOnly(frame)
      return withContext(Dispatchers.Main.immediate) {
        coroutineContext.ensureActive()
        if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
          throw Unavailable()
        val key = BiometricSqlCipherKeyEnvelopeLab.unwrapForLabOnly(activity, frame)
        try {
          coroutineContext.ensureActive()
          if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
            throw Unavailable()
          // Intentionally synchronous on Main for this bounded isolated lab.
          // No suspensions between final lifecycle check and native commit.
          // A cancellation after commit can lose the result; never retry blindly.
          SyntheticFinancialLedger.open(activity.applicationContext,key).use { ledger ->
            operation(ledger,batch)
          }
        } finally { key.fill(0) }
      }
    } finally { frame.fill(0) }
  }
}
