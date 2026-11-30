package com.negresco.finance.sqlcipher.lab

import android.os.SystemClock
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext

/** One diagnostic attempt, never a session or cryptographic capability. */
internal class FinancialDiagnosticWindowM207(private val nowMillis:()->Long) {
  private val started=nowMillis()
  private val revoked=AtomicBoolean(false)
  fun revoke() { revoked.set(true) }
  fun current():Boolean {
    if((nowMillis()-started) !in 0L until 30_000L) revoked.set(true)
    return !revoked.get()
  }
}

/** Isolated Android lab. Only checks strict integrity against an independently
 * retained synthetic checkpoint. Does not dispatch financial operations,
 * acquire authority, provision keys, return balances or export a key. */
internal object KeystoreFinancialAuthorizationBridgeM207 {
  enum class Decision {
    HOLD_NO_INDEPENDENT_CHECKPOINT, HOLD_OLDER, HOLD_DIVERGENT,
    HOLD_UNCHECKPOINTED_NEWER, HOLD_MATCHED_FIXTURE_NOT_AUTHORITY
  }
  internal class Unavailable : IllegalStateException("Synthetic financial diagnostic unavailable")
  private val busy=AtomicBoolean(false)

  // Internal read-only diagnostic, not evidence of biometric authorization.
  fun inspectStrictFixtureOnly(ledger:SyntheticFinancialLedger,
    retained:SyntheticFinancialCheckpointLab?):Decision {
    if(retained==null) return Decision.HOLD_NO_INDEPENDENT_CHECKPOINT
    val snapshot=ledger.auditFullyIdentifiedFixtureOnly()
    return when(snapshot.checkpoint.compareWithRetainedFixture(retained)) {
      SyntheticFinancialCheckpointLab.Decision.MATCH_FIXTURE_ONLY -> Decision.HOLD_MATCHED_FIXTURE_NOT_AUTHORITY
      SyntheticFinancialCheckpointLab.Decision.DENY_OLDER -> Decision.HOLD_OLDER
      SyntheticFinancialCheckpointLab.Decision.DENY_DIVERGENT -> Decision.HOLD_DIVERGENT
      SyntheticFinancialCheckpointLab.Decision.HOLD_UNCHECKPOINTED_NEWER -> Decision.HOLD_UNCHECKPOINTED_NEWER
      SyntheticFinancialCheckpointLab.Decision.HOLD_NO_INDEPENDENT_CHECKPOINT -> Decision.HOLD_NO_INDEPENDENT_CHECKPOINT
    }
  }

  /** No caller callback or arbitrary operation is accepted. A fresh per-use
   * CryptoObject unwrap is scoped to this fixed diagnostic only. */
  suspend fun inspectExistingFixtureOnly(activity:FragmentActivity,envelope:ByteArray,
    retained:SyntheticFinancialCheckpointLab?):Decision {
    val frame=envelope.copyOf()
    try {
      BiometricSqlCipherKeyEnvelopeLab.validateEnvelopeForLabOnly(frame)
      if(retained==null) return Decision.HOLD_NO_INDEPENDENT_CHECKPOINT
      return withContext(Dispatchers.Main.immediate) {
        coroutineContext.ensureActive()
        if(!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) throw Unavailable()
        if(!busy.compareAndSet(false,true)) throw Unavailable()
        val window=FinancialDiagnosticWindowM207(SystemClock::elapsedRealtime)
        val observer=object:DefaultLifecycleObserver {
          override fun onStop(owner:LifecycleOwner) { window.revoke() }
          override fun onDestroy(owner:LifecycleOwner) { window.revoke() }
        }
        fun requireCurrent() {
          if(!window.current() || !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
            throw Unavailable()
        }
        try {
          activity.lifecycle.addObserver(observer)
          requireCurrent()
          val key=BiometricSqlCipherKeyEnvelopeLab.unwrapForLabOnly(activity,frame)
          try {
            coroutineContext.ensureActive()
            requireCurrent()
            // Bounded synchronous fixture only. No callback or suspension in
            // the keyed scope, and no ledger or proof escapes that scope.
            val decision=SyntheticFinancialLedger.open(activity.applicationContext,key).use { ledger ->
              inspectStrictFixtureOnly(ledger,retained)
            }
            coroutineContext.ensureActive()
            requireCurrent()
            decision
          } finally { key.fill(0) }
        } finally {
          window.revoke()
          try { activity.lifecycle.removeObserver(observer) }
          finally { busy.set(false) }
        }
      }
    } finally { frame.fill(0) }
  }
}
