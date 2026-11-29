package com.negresco.finance.sqlcipher.lab

import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import com.negresco.finance.security.SyntheticFinancialAuthorityClaimLab
import com.negresco.finance.security.SyntheticFinancialAuthoritySessionLab
import com.negresco.finance.security.SyntheticFinancialAuthorityVerdictLab
import java.security.PublicKey
import java.security.Provider
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext

/** Diagnostic only: no authority network, no read or write grant, no balance
 * or checkpoint leaves the biometric wrapper. The caller of this lab must
 * provision the independently trusted fixture account/generation/public key.
 * Generation is not derived from the candidate ledger or receipt count. */
internal object SyntheticFinancialAuthorityDiagnosticLab {
  enum class Result {
    MATCH_SIGNED_FIXTURE_ONLY, HOLD_MISSING_RESPONSE, DENY_RESPONSE
  }
  data class Response(val nonce:ByteArray,val claim:SyntheticFinancialAuthorityClaimLab,val signature:ByteArray)
  internal class Unavailable : IllegalStateException("Synthetic financial authority diagnostic unavailable")

  /** Internal keyed diagnostic, also used by instrumentation. This is NOT
   * an authorization or a capability. No transaction is held over the call
   * to the simulated responder: result describes only the audited snapshot. */
  fun inspectSnapshotFixtureOnly(ledger:SyntheticFinancialLedger,account:String,generation:Long,
    pin:PublicKey?,labVerifierProvider:Provider?=null,
    respond:(String,ByteArray)->Response?):Result {
    require(UUID.fromString(account).toString()==account && generation in 0L..1000L)
    val checkpoint=ledger.checkpointFixtureOnly()
    val expected=SyntheticFinancialAuthorityClaimLab(account,generation,
      checkpoint.rowCount.toInt(),checkpoint.operationCount,checkpoint.sha256)
    val session=SyntheticFinancialAuthoritySessionLab(expected,pin)
    val nonce=session.challengeFixtureOnly() ?: return Result.DENY_RESPONSE
    val response=respond(account,nonce) ?: return Result.HOLD_MISSING_RESPONSE
    val verdict=session.verifyOnceFixtureOnly(response.nonce,response.claim,response.signature,labVerifierProvider)
    if(verdict!=SyntheticFinancialAuthorityVerdictLab.VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY)
      return Result.DENY_RESPONSE
    // Detect a state change during the exchange. This is not a persistent
    // lock or a guarantee against subsequent concurrent writes.
    return if(ledger.checkpointFixtureOnly()==checkpoint) Result.MATCH_SIGNED_FIXTURE_ONLY
      else Result.DENY_RESPONSE
  }

  /** Actual Keystore unwrap, no retained authorization, no raw DB handle
   * returned. The synchronous responder is a bounded local fixture ONLY,
   * never a production network call on Main. */
  suspend fun inspectExistingBiometricFixtureOnly(activity:FragmentActivity,envelope:ByteArray,
    account:String,generation:Long,pin:PublicKey?,
    respond:(String,ByteArray)->Response?):Result {
    require(UUID.fromString(account).toString()==account && generation in 0L..1000L)
    val frame=envelope.copyOf()
    try {
      BiometricSqlCipherKeyEnvelopeLab.validateEnvelopeForLabOnly(frame)
      return withContext(Dispatchers.Main.immediate) {
        coroutineContext.ensureActive()
        if(!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) throw Unavailable()
        val key=BiometricSqlCipherKeyEnvelopeLab.unwrapForLabOnly(activity,frame)
        try {
          coroutineContext.ensureActive()
          if(!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) throw Unavailable()
          SyntheticFinancialLedger.open(activity.applicationContext,key).use { ledger ->
            inspectSnapshotFixtureOnly(ledger,account,generation,pin,respond=respond)
          }
        } finally { key.fill(0) }
      }
    } finally { frame.fill(0) }
  }
}
