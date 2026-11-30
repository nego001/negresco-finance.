package com.negresco.finance.sqlcipher.lab

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.KeyPairGenerator
import java.security.KeyPair
import java.security.SecureRandom
import java.security.Signature
import org.bouncycastle.jce.provider.BouncyCastleProvider
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.*
import com.negresco.finance.sqlcipher.lab.FinancialAuthorityM213 as A
import com.negresco.finance.sqlcipher.lab.SecureFinancialMigrationM212 as M

@RunWith(AndroidJUnit4::class)
class FinancialAuthorityM213Test {
  private val ctx get()=InstrumentationRegistry.getInstrumentation().targetContext
  private val root get()=File(ctx.noBackupFilesDir,"negresco_m211_disposable_v1")
  private val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
  private val candidate get()=NativeEncryptedStorageCandidateM211(ctx)
  private val provider=BouncyCastleProvider()
  private val signer by lazy { KeyPairGenerator.getInstance("Ed25519",provider).generateKeyPair() }
  private val source=listOf(M.Entry(1,100,M.Kind.INCOME),M.Entry(2,30,M.Kind.EXPENSE))
  private var owned=false
  @Before fun cleanStart() { assertFalse(root.exists()) }
  @After fun cleanup() {
    try { if(owned && root.exists()) assertTrue(root.deleteRecursively()) }
    finally { key.fill(0) }
  }
  private fun seed():A.Claim {
    owned=true
    candidate.provisionExplicitly(key)
    candidate.migrateFixture(key,source)
    return A.Claim(candidate.auditMigrationFixture(key),1,A.Operation.VERIFY_MIGRATION)
  }
  private fun sign(claim:A.Claim,nonce:ByteArray,by:KeyPair=signer):ByteArray =
    Signature.getInstance("Ed25519",provider).run {
      initSign(by.private);update(A.message(claim,nonce));sign()
    }
  @Test fun correctIndependentFixtureMatchesWithoutAuthority() {
    val claim=seed()
    assertEquals(A.Decision.HOLD_MATCHED_FIXTURE_NOT_AUTHORITY,
      A.inspect(candidate,key,claim,signer.public) { sign(claim,it) })
    assertEquals(claim.snapshot,candidate.auditMigrationFixture(key))
  }
  @Test fun missingPinAndMissingResponseHold() {
    val claim=seed()
    assertEquals(A.Decision.HOLD_MISSING_PIN,A.inspect(candidate,key,claim,null) { error("unexpected responder") })
    assertEquals(A.Decision.HOLD_MISSING_RESPONSE,A.inspect(candidate,key,claim,signer.public) { null })
  }
  @Test fun wrongSignerAndMalformedSignatureHold() {
    val claim=seed()
    val stranger=KeyPairGenerator.getInstance("Ed25519",provider).generateKeyPair()
    assertEquals(A.Decision.HOLD_INVALID_SIGNATURE,A.inspect(candidate,key,claim,signer.public) { sign(claim,it,stranger) })
    assertEquals(A.Decision.HOLD_INVALID_SIGNATURE,A.inspect(candidate,key,claim,signer.public) { ByteArray(63) })
  }
  @Test fun changedRevisionAndOperationInvalidateSignature() {
    val claim=seed()
    for(wrong in listOf(claim.copy(revision=2),claim.copy(operation=A.Operation.PREPARE_CUTOVER))) {
      assertEquals(A.Decision.HOLD_INVALID_SIGNATURE,A.inspect(candidate,key,claim,signer.public) { sign(wrong,it) })
    }
  }
  @Test fun signatureFromPriorChallengeCannotBeReused() {
    val claim=seed()
    var prior:ByteArray?=null
    assertEquals(A.Decision.HOLD_MATCHED_FIXTURE_NOT_AUTHORITY,A.inspect(candidate,key,claim,signer.public) {
      sign(claim,it).also { signature -> prior=signature.copyOf() }
    })
    assertEquals(A.Decision.HOLD_INVALID_SIGNATURE,A.inspect(candidate,key,claim,signer.public) { checkNotNull(prior) })
  }
  @Test fun expiredAndBackwardClockHold() {
    val claim=seed()
    for(delta in listOf(30_000_000_000L,-1L)) {
      var now=100L
      assertEquals(A.Decision.HOLD_EXPIRED,A.inspect(candidate,key,claim,signer.public,clock={now}) {
        now+=delta;sign(claim,it)
      })
    }
  }
  @Test fun replacedGenerationCannotMatchRetainedClaim() {
    val retained=seed()
    assertTrue(root.deleteRecursively())
    val replacement=seed()
    assertNotEquals(retained.snapshot.generation,replacement.snapshot.generation)
    assertEquals(retained.snapshot.digest,replacement.snapshot.digest)
    assertEquals(A.Decision.HOLD_STATE_MISMATCH,A.inspect(candidate,key,retained,signer.public) { error("unexpected responder") })
  }
  @Test fun replacementDuringResponseFailsFinalAudit() {
    val claim=seed()
    assertEquals(A.Decision.HOLD_STATE_MISMATCH,A.inspect(candidate,key,claim,signer.public) {
      assertTrue(root.deleteRecursively())
      seed()
      sign(claim,it)
    })
  }
  @Test fun missingMigrationAuditCannotCreateTables() {
    owned=true;candidate.provisionExplicitly(key)
    assertTrue(runCatching { candidate.auditMigrationFixture(key) }.isFailure)
    assertEquals(M.Disposition.COPIED,candidate.migrateFixture(key,source).disposition)
  }
}
