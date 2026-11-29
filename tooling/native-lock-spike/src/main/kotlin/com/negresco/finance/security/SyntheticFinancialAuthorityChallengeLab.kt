package com.negresco.finance.security

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.security.MessageDigest
import java.security.PublicKey
import java.security.Provider
import java.security.SecureRandom
import java.security.Signature
import java.util.UUID

/** Immutable synthetic checkpoint claim. No financial data, grants or live authority. */
internal data class SyntheticFinancialAuthorityClaimLab(
  val accountId: String, val generation: Long, val rowCount: Int,
  val operationCount: Int, val sha256: String
) {
  fun valid(): Boolean =
    runCatching { UUID.fromString(accountId).toString()==accountId }.getOrDefault(false) &&
      generation in 0L..1000L && rowCount in 0..1000 &&
      operationCount in 0..rowCount && sha256.matches(Regex("[0-9a-f]{64}"))
}
internal enum class SyntheticFinancialAuthorityVerdictLab {
  VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY,
  DENY_MISSING_PIN, DENY_MALFORMED, DENY_NONCE, DENY_SIGNATURE,
  DENY_CLAIM_MISMATCH, DENY_CONSUMED_OR_EXPIRED
}
internal object SyntheticFinancialAuthorityChallengeLab {
  fun payloadFixtureOnly(claim: SyntheticFinancialAuthorityClaimLab, nonce: ByteArray): ByteArray {
    require(claim.valid() && nonce.size==32)
    val domain="negresco.finance.synthetic.financial.authority.ed25519.v1".toByteArray(Charsets.US_ASCII)
    val account=UUID.fromString(claim.accountId)
    return ByteArrayOutputStream().also { sink ->
      DataOutputStream(sink).use {
        it.writeInt(domain.size)
        it.write(domain)
        it.writeLong(account.mostSignificantBits)
        it.writeLong(account.leastSignificantBits)
        it.writeLong(claim.generation)
        it.writeInt(claim.rowCount)
        it.writeInt(claim.operationCount)
        it.write(claim.sha256.chunked(2).map { hex -> hex.toInt(16).toByte() }.toByteArray())
        it.write(nonce)
      }
    }.toByteArray()
  }
}
/** One-use nonce, bounded lifetime using monotonic JVM clock, pinned key.
 * A valid signature proves only the signed response, never issuer freshness. */
internal class SyntheticFinancialAuthoritySessionLab(
  private val expected: SyntheticFinancialAuthorityClaimLab,
  private val pinnedKey: PublicKey?,
  private val monotonicNanos: () -> Long = System::nanoTime
) {
  private val nonce=ByteArray(32).also { SecureRandom().nextBytes(it) }
  private val started=monotonicNanos()
  private var consumed=false
  private fun expired(): Boolean = (monotonicNanos()-started) !in 0L until 30_000_000_000L
  @Synchronized fun challengeFixtureOnly(): ByteArray? {
    if(consumed) return null
    if(expired()) {
      consumed=true
      nonce.fill(0)
      return null
    }
    return nonce.copyOf()
  }

  @Synchronized fun verifyOnceFixtureOnly(returnedNonce: ByteArray?,
    claim: SyntheticFinancialAuthorityClaimLab?, signature: ByteArray?,
    labVerifierProvider: Provider? = null): SyntheticFinancialAuthorityVerdictLab {
    if(consumed) return SyntheticFinancialAuthorityVerdictLab.DENY_CONSUMED_OR_EXPIRED
    consumed=true
    try {
      if(expired()) return SyntheticFinancialAuthorityVerdictLab.DENY_CONSUMED_OR_EXPIRED
      val pin=pinnedKey ?: return SyntheticFinancialAuthorityVerdictLab.DENY_MISSING_PIN
      if(SyntheticSignedDeviceProofLab.fingerprint(pin)==null)
        return SyntheticFinancialAuthorityVerdictLab.DENY_MISSING_PIN
      if(claim==null || !claim.valid() || !expected.valid())
        return SyntheticFinancialAuthorityVerdictLab.DENY_MALFORMED
      if(returnedNonce?.size!=32 || !MessageDigest.isEqual(nonce,returnedNonce))
        return SyntheticFinancialAuthorityVerdictLab.DENY_NONCE
      if(signature?.size!=64) return SyntheticFinancialAuthorityVerdictLab.DENY_SIGNATURE
      val valid=runCatching {
        // Provider injection is restricted to trusted laboratory callers, never JS.
        val verifier = if (labVerifierProvider == null) Signature.getInstance("Ed25519")
          else Signature.getInstance("Ed25519",labVerifierProvider)
        verifier.run {
          initVerify(pin)
          update(SyntheticFinancialAuthorityChallengeLab.payloadFixtureOnly(claim,nonce))
          verify(signature.copyOf())
        }
      }.getOrDefault(false)
      if(!valid) return SyntheticFinancialAuthorityVerdictLab.DENY_SIGNATURE
      if(claim!=expected) return SyntheticFinancialAuthorityVerdictLab.DENY_CLAIM_MISMATCH
      if(expired()) return SyntheticFinancialAuthorityVerdictLab.DENY_CONSUMED_OR_EXPIRED
      return SyntheticFinancialAuthorityVerdictLab.VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY
    } finally { nonce.fill(0) }
  }
}
