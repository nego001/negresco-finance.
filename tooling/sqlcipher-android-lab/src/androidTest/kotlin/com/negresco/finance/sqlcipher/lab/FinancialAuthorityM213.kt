package com.negresco.finance.sqlcipher.lab

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.security.PublicKey
import java.security.SecureRandom
import java.security.Signature
import org.bouncycastle.jce.provider.BouncyCastleProvider

/** Disposable independent-authority rehearsal. A match is never permission. */
internal object FinancialAuthorityM213 {
  data class Snapshot(val generation:String,val count:Int,val balance:Long,val digest:String) {
    init {
      require(generation.matches(Regex("[0-9a-f]{32}")))
      require(count in 1..1000 && balance in -(count*100_000_000L)..(count*100_000_000L))
      require(digest.matches(Regex("[0-9a-f]{64}")))
    }
  }
  enum class Operation(val wire:Int) { VERIFY_MIGRATION(1), PREPARE_CUTOVER(2) }
  data class Claim(val snapshot:Snapshot,val revision:Long,val operation:Operation) {
    init { require(revision in 1L until Long.MAX_VALUE) }
  }
  enum class Decision { HOLD_MISSING_PIN, HOLD_MISSING_RESPONSE, HOLD_EXPIRED,
    HOLD_INVALID_SIGNATURE, HOLD_STATE_MISMATCH, HOLD_MATCHED_FIXTURE_NOT_AUTHORITY }
  private val provider=BouncyCastleProvider()
  fun message(claim:Claim,nonce:ByteArray):ByteArray {
    require(nonce.size==32)
    val out=ByteArrayOutputStream()
    DataOutputStream(out).use { d ->
      d.writeUTF("negresco.m213.migration.authority.v1")
      d.writeUTF(claim.snapshot.generation)
      d.writeLong(claim.revision)
      d.writeInt(claim.operation.wire)
      d.writeInt(claim.snapshot.count)
      d.writeLong(claim.snapshot.balance)
      d.writeUTF(claim.snapshot.digest)
      d.write(nonce)
    }
    return out.toByteArray()
  }
  /** Expected claim and pinned key must be retained independently of candidate.
   * No lock is held while the disposable authority supplies its signature.
   * Re-audit after the response. This is not an atomic authorization to act. */
  fun inspect(candidate:NativeEncryptedStorageCandidateM211,rootKey:ByteArray,
    expected:Claim,pin:PublicKey?,clock:()->Long=System::nanoTime,
    respond:(ByteArray)->ByteArray?):Decision {
    if(pin==null) return Decision.HOLD_MISSING_PIN
    val initial=candidate.auditMigrationFixture(rootKey)
    if(initial!=expected.snapshot) return Decision.HOLD_STATE_MISMATCH
    val nonce=ByteArray(32).also { SecureRandom().nextBytes(it) }
    val started=clock()
    fun expired()=(clock()-started) !in 0L until 30_000_000_000L
    try {
      val signature=respond(nonce.copyOf())?.copyOf() ?: return Decision.HOLD_MISSING_RESPONSE
      try {
        if(expired()) return Decision.HOLD_EXPIRED
        if(signature.size!=64) return Decision.HOLD_INVALID_SIGNATURE
        val verified=try {
          Signature.getInstance("Ed25519",provider).run {
            initVerify(pin);update(message(expected,nonce));verify(signature)
          }
        } catch(_:Exception) { false }
        if(!verified) return Decision.HOLD_INVALID_SIGNATURE
        if(candidate.auditMigrationFixture(rootKey)!=initial) return Decision.HOLD_STATE_MISMATCH
        if(expired()) return Decision.HOLD_EXPIRED
        return Decision.HOLD_MATCHED_FIXTURE_NOT_AUTHORITY
      } finally { signature.fill(0) }
    } finally { nonce.fill(0) }
  }
}
