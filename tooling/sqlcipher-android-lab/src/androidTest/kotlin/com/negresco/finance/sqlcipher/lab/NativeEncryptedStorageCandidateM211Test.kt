package com.negresco.finance.sqlcipher.lab

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.SecureRandom
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.*
import com.negresco.finance.sqlcipher.lab.NativeEncryptedStorageCandidateM211.Status as S
import com.negresco.finance.sqlcipher.lab.NativeEncryptedStorageCandidateM211.Stop as Stop

@RunWith(AndroidJUnit4::class)
class NativeEncryptedStorageCandidateM211Test {
  private val ctx get()=InstrumentationRegistry.getInstrumentation().targetContext
  private val root get()=File(ctx.noBackupFilesDir,"negresco_m211_disposable_v1")
  private val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
  private val candidate get()=NativeEncryptedStorageCandidateM211(ctx)
  private var owned=false
  @Before fun cleanStart() { assertFalse(root.exists()) }
  @After fun cleanEnd() {
    try { if(owned && root.exists()) assertTrue(root.deleteRecursively()) }
    finally { key.fill(0) }
  }
  private fun create(stop:Stop=Stop.NONE):S { owned=true;return candidate.provisionExplicitly(key,stop) }
  private fun snapshot()=root.listFiles()!!.associate { it.name to it.readBytes().toList() }
  @Test fun inspectionOfAbsentFixtureDoesNotCreateDirectory() {
    assertEquals(S.EMPTY,candidate.inspectExisting(key))
    assertFalse(root.exists())
  }
  @Test fun encryptedFixtureReopensWithAuthenticatedGeneration() {
    assertEquals(S.VERIFIED_FIXTURE_ONLY,create())
    assertEquals(S.VERIFIED_FIXTURE_ONLY,candidate.inspectExisting(key))
    val header=File(root,"candidate.db").inputStream().use { it.readNBytes(16) }
    assertFalse(header.contentEquals("SQLite format 3\u0000".toByteArray(Charsets.US_ASCII)))
    assertEquals(60L,File(root,"wrapped").length())
    assertEquals(50L,File(root,"state").length())
  }
  @Test fun existingFixtureCannotBeOverwritten() {
    create()
    val before=snapshot()
    assertTrue(runCatching { candidate.provisionExplicitly(key) }.isFailure)
    assertEquals(before,snapshot())
  }
  @Test fun interruptedPhasesPreserveArtifactsWithoutAutomaticResume() {
    for(stop in listOf(Stop.AFTER_PENDING,Stop.AFTER_ENVELOPE,Stop.AFTER_DATABASE)) {
      assertEquals(S.PENDING,create(stop))
      val before=snapshot()
      assertEquals(S.PENDING,candidate.inspectExisting(key))
      assertTrue(runCatching { candidate.provisionExplicitly(key) }.isFailure)
      assertEquals(before,snapshot())
      assertTrue(root.deleteRecursively())
    }
  }
  @Test fun wrongRootSecretCannotAuthenticateMarker() {
    create()
    val wrong=key.copyOf().also { it[0]=(it[0].toInt() xor 1).toByte() }
    try {
      val before=snapshot()
      assertTrue(runCatching { candidate.inspectExisting(wrong) }.isFailure)
      assertEquals(before,snapshot())
    } finally { wrong.fill(0) }
  }
  @Test fun alteredMarkerIsRejectedAndPreserved() {
    create()
    val f=File(root,"state")
    f.writeBytes(f.readBytes().also { it[2]=(it[2].toInt() xor 1).toByte() })
    val before=snapshot()
    assertTrue(runCatching { candidate.inspectExisting(key) }.isFailure)
    assertEquals(before,snapshot())
  }
  @Test fun alteredEnvelopeIsRejectedAndPreserved() {
    create()
    val f=File(root,"wrapped")
    f.writeBytes(f.readBytes().also { it[20]=(it[20].toInt() xor 1).toByte() })
    val before=snapshot()
    assertTrue(runCatching { candidate.inspectExisting(key) }.isFailure)
    assertEquals(before,snapshot())
  }
  @Test fun missingDatabaseDoesNotTriggerRecreation() {
    create()
    val f=File(root,"candidate.db")
    assertTrue(f.delete())
    val before=snapshot()
    assertTrue(runCatching { candidate.inspectExisting(key) }.isFailure)
    assertFalse(f.exists());assertEquals(before,snapshot())
  }
}
