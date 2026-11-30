package com.negresco.finance.sqlcipher.lab

import android.os.Build
import androidx.biometric.BiometricManager
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.nio.ByteBuffer
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.bouncycastle.jce.provider.BouncyCastleProvider
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import com.negresco.finance.sqlcipher.lab.FinancialAuthorityM213 as A
import com.negresco.finance.sqlcipher.lab.SecureFinancialMigrationM212 as M

/** Manual, disposable instrumentation only. No production or Expo access.
 * Emulator heuristics are screening, not physical/hardware attestation. */
@RunWith(AndroidJUnit4::class)
class IntegratedPhysicalQaM216Test {
  private val ctx get()=InstrumentationRegistry.getInstrumentation().targetContext
  private val root get()=File(ctx.noBackupFilesDir,"negresco_m211_disposable_v1")
  private val candidate get()=NativeEncryptedStorageCandidateM211(ctx)

  private fun prerequisites() {
    assumeTrue("Explicit integrated physical QA opt-in required",
      InstrumentationRegistry.getArguments().getString("negrescoIntegratedPhysicalQa")=="true")
    assertTrue("Android 11 or later required",Build.VERSION.SDK_INT>=30)
    val properties=listOf(Build.FINGERPRINT,Build.MODEL,Build.HARDWARE,Build.PRODUCT)
      .joinToString(" ").lowercase()
    assertFalse("Known emulator signature; physical operator required",
      listOf("generic","emulator","ranchu","goldfish","sdk_gphone").any { properties.contains(it) })
    assertFalse("Existing disposable fixture must be preserved",root.exists())
  }

  private fun activityOf(scenario:ActivityScenario<SyntheticBiometricTestActivity>):SyntheticBiometricTestActivity {
    val ref=AtomicReference<SyntheticBiometricTestActivity>()
    scenario.onActivity { ref.set(it) }
    val activity=checkNotNull(ref.get())
    assertEquals(BiometricManager.BIOMETRIC_SUCCESS,
      BiometricManager.from(activity).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG))
    BiometricCipherAuthorizationLab.provisionForLabOnly(activity)
    return activity
  }

  // Independent expected content from the two fixed synthetic source entries,
  // not the receipt returned by the database.
  private fun expectedDigest():String {
    val md=MessageDigest.getInstance("SHA-256")
    md.update("negresco.m212.synthetic.migration.v1".toByteArray(Charsets.US_ASCII))
    md.update(ByteBuffer.allocate(4).putInt(2).array())
    md.update(ByteBuffer.allocate(17).putLong(1).putLong(100).put(1.toByte()).array())
    md.update(ByteBuffer.allocate(17).putLong(2).putLong(30).put(2.toByte()).array())
    return md.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
  }

  @Test fun manuallyAuthenticateProvisionMigrateAndVerifyIndependentClaim() {
    prerequisites()
    val seed=ByteArray(32).also { SecureRandom().nextBytes(it) }
    val source=listOf(M.Entry(1,100,M.Kind.INCOME),M.Entry(2,30,M.Kind.EXPENSE))
    var owned=false
    try {
      ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
        val activity=activityOf(scenario)
        runBlocking {
          withTimeout(180_000) {
            // Prompt 1: wrap the disposable root secret.
            val frame=BiometricSqlCipherKeyEnvelopeLab.wrapForLabOnly(activity,seed)
            seed.fill(0)
            try {
              // Prompt 2: unwrap for explicit provisioning and migration.
              val first=BiometricSqlCipherKeyEnvelopeLab.unwrapForLabOnly(activity,frame)
              val retained=try {
                scenario.onActivity { assertTrue(it.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
                owned=true
                assertEquals(NativeEncryptedStorageCandidateM211.Status.VERIFIED_FIXTURE_ONLY,
                  candidate.provisionExplicitly(first))
                val receipt=candidate.migrateFixture(first,source)
                assertEquals(M.Disposition.COPIED,receipt.disposition)
                assertEquals(2,receipt.count);assertEquals(70L,receipt.balance)
                assertEquals(expectedDigest(),receipt.digest)
                val observed=candidate.auditMigrationFixture(first)
                assertEquals(A.Snapshot(observed.generation,2,70L,expectedDigest()),observed)
                A.Claim(observed,1,A.Operation.VERIFY_MIGRATION)
              } finally { first.fill(0) }
              // Prompt 3: fresh unwrap for independently signed fixture verification.
              val second=BiometricSqlCipherKeyEnvelopeLab.unwrapForLabOnly(activity,frame)
              try {
                scenario.onActivity { assertTrue(it.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
                val provider=BouncyCastleProvider()
                val signer=KeyPairGenerator.getInstance("Ed25519",provider).generateKeyPair()
                val result=A.inspect(candidate,second,retained,signer.public) { nonce ->
                  Signature.getInstance("Ed25519",provider).run {
                    initSign(signer.private);update(A.message(retained,nonce));sign()
                  }
                }
                assertEquals(A.Decision.HOLD_MATCHED_FIXTURE_NOT_AUTHORITY,result)
                assertEquals(M.Disposition.PREVIOUSLY_COPIED,candidate.migrateFixture(second,source).disposition)
              } finally { second.fill(0) }
            } finally { frame.fill(0) }
          }
        }
      }
    } finally {
      seed.fill(0)
      if(owned && root.exists()) assertTrue(root.deleteRecursively())
    }
  }

  @Test fun manuallyCancelUnwrapBeforeProvisioning() {
    prerequisites()
    val seed=ByteArray(32).also { SecureRandom().nextBytes(it) }
    try {
      ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
        val activity=activityOf(scenario)
        runBlocking {
          withTimeout(120_000) {
            // Operator approves wrap, then selects Cancel on unwrap.
            val frame=BiometricSqlCipherKeyEnvelopeLab.wrapForLabOnly(activity,seed)
            seed.fill(0)
            try {
              val failure=try {
                val unexpected=BiometricSqlCipherKeyEnvelopeLab.unwrapForLabOnly(activity,frame)
                unexpected.fill(0)
                null
              } catch(e:BiometricSqlCipherKeyEnvelopeLab.Unavailable) { e }
              assertNotNull("Expected prompt denial, not successful unwrap",failure)
              assertFalse("Denied unwrap must leave candidate absent",root.exists())
            } finally { frame.fill(0) }
          }
        }
      }
    } finally { seed.fill(0) }
  }
}
