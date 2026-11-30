package com.negresco.finance.sqlcipher.lab

import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.*
import com.negresco.finance.sqlcipher.lab.KeystoreFinancialAuthorizationBridgeM207.Decision as D

@RunWith(AndroidJUnit4::class)
class KeystoreFinancialAuthorizationBridgeM207Test {
  private val ctx get()=InstrumentationRegistry.getInstrumentation().targetContext
  private val file get()=File(ctx.noBackupFilesDir,"negresco_sqlcipher_synthetic_v1.db")
  private fun files()=listOf(file,File(file.path+"-wal"),File(file.path+"-shm"),File(file.path+"-journal"))
  private val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
  private var owned=false
  private val operation="20700000-0000-4000-8000-000000000001"
  private val frame get()=byteArrayOf(0x4e,0x42,0x4b,0x57,0x01)+ByteArray(60)
  private val empty=SyntheticFinancialCheckpointLab(0,0,"00".repeat(32))
  @Before fun cleanStart() { assertTrue(files().none { it.exists() }) }
  @After fun cleanup() {
    try { if(owned) files().forEach { if(it.exists()) assertTrue(it.delete()) } }
    finally { key.fill(0) }
  }
  private fun create():SyntheticFinancialLedger { owned=true;return SyntheticFinancialLedger.create(ctx,key) }
  private fun withActivity(block:(ActivityScenario<SyntheticBiometricTestActivity>,FragmentActivity)->Unit) {
    ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      block(scenario,checkNotNull(activity.get()))
    }
  }
  @Test fun monotonicWindowExpiresAndCannotBeRevivedAfterRevocation() {
    var now=100L
    val w=FinancialDiagnosticWindowM207 { now }
    assertTrue(w.current());now=30_099L;assertTrue(w.current())
    now=30_100L;assertFalse(w.current())
    now=100L;assertFalse(w.current())
    now=30_100L
    val revoked=FinancialDiagnosticWindowM207 { now }
    revoked.revoke();assertFalse(revoked.current())
    now=30_101L;assertFalse(revoked.current())
    val backward=FinancialDiagnosticWindowM207 { now }
    now--;assertFalse(backward.current())
  }
  @Test fun missingCheckpointDoesNotOpenOrProvisionFixture() {
    withActivity { _,activity ->
      assertEquals(D.HOLD_NO_INDEPENDENT_CHECKPOINT,runBlocking {
        KeystoreFinancialAuthorizationBridgeM207.inspectExistingFixtureOnly(activity,frame,null)
      })
    }
    assertFalse(file.exists())
  }
  @Test fun malformedEnvelopeFailsBeforeAnyDatabaseAccess() {
    withActivity { _,activity ->
      val error=runCatching { runBlocking {
        KeystoreFinancialAuthorizationBridgeM207.inspectExistingFixtureOnly(activity,ByteArray(1),empty)
      }}.exceptionOrNull()
      assertTrue(error is BiometricSqlCipherKeyEnvelopeLab.Unavailable)
    }
    assertFalse(file.exists())
  }
  @Test fun stoppedActivityFailsBeforeUnwrap() {
    create().close()
    withActivity { scenario,activity ->
      scenario.moveToState(Lifecycle.State.CREATED)
      val error=runCatching { runBlocking {
        KeystoreFinancialAuthorizationBridgeM207.inspectExistingFixtureOnly(activity,frame,empty)
      }}.exceptionOrNull()
      assertTrue(error is KeystoreFinancialAuthorizationBridgeM207.Unavailable)
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(0L,it.totals().count) }
  }
  @Test fun strictCheckpointClassifiesAllOutcomesWithoutGrant() {
    create().use {
      val before=it.checkpointFixtureOnly()
      it.appendIdentifiedBatch(operation,listOf(SyntheticFinancialLedger.Entry(1,100,SyntheticFinancialLedger.Category.SALARY)))
      val current=it.checkpointFixtureOnly()
      val a=KeystoreFinancialAuthorizationBridgeM207
      assertEquals(D.HOLD_NO_INDEPENDENT_CHECKPOINT,a.inspectStrictFixtureOnly(it,null))
      assertEquals(D.HOLD_MATCHED_FIXTURE_NOT_AUTHORITY,a.inspectStrictFixtureOnly(it,current))
      assertEquals(D.HOLD_UNCHECKPOINTED_NEWER,a.inspectStrictFixtureOnly(it,before))
      assertEquals(D.HOLD_OLDER,a.inspectStrictFixtureOnly(it,current.copy(rowCount=2)))
      val different=current.copy(sha256=(if(current.sha256[0]=='0') "1" else "0")+current.sha256.substring(1))
      assertEquals(D.HOLD_DIVERGENT,a.inspectStrictFixtureOnly(it,different))
      assertEquals(current,it.checkpointFixtureOnly())
    }
  }
  @Test fun legacyUnidentifiedRowsCannotPassStrictDiagnostic() {
    create().use {
      it.appendBatch(listOf(SyntheticFinancialLedger.Entry(1,100,SyntheticFinancialLedger.Category.SALARY)))
      val before=it.checkpointFixtureOnly()
      val error=runCatching {
        KeystoreFinancialAuthorizationBridgeM207.inspectStrictFixtureOnly(it,before)
      }.exceptionOrNull()
      assertTrue(error is SyntheticFinancialLedger.IntegrityViolation)
      assertEquals(before,it.checkpointFixtureOnly())
    }
  }
}
